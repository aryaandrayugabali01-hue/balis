import { Hono, type Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { hashPassword, verifyPassword } from './password';

type Bindings = {
  DB: D1Database;
  ASSETS: { fetch(request: Request): Promise<Response> };
  SESSION_TTL_DAYS?: string;
};
type Variables = { user: { id: string; email: string; displayName: string; role: 'parent' | 'admin' } | null };
type Env = { Bindings: Bindings; Variables: Variables };

async function safeJson<T>(request: Request): Promise<T> {
  try { return await request.json() as T; }
  catch { return {} as T; }
}
const app = new Hono<Env>();
const api = new Hono<Env>();

const newId = () => crypto.randomUUID();
const encodeHex = (bytes: Uint8Array) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

async function digest(value: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return encodeHex(new Uint8Array(bytes));
}

async function tooMany(db: D1Database, key: string, max: number, minutes: number) {
  await db.prepare("DELETE FROM auth_attempts WHERE created_at < datetime('now','-1 day')").run();
  await db.prepare("INSERT INTO auth_attempts (key) VALUES (?)").bind(key).run();
  const row = await db.prepare(
    "SELECT COUNT(*) AS total FROM auth_attempts WHERE key=? AND created_at > datetime('now', ?)",
  ).bind(key, `-${minutes} minutes`).first<{ total: number }>();
  return Number(row?.total || 0) > max;
}

function cookieOptions(env: Bindings, requestUrl: string) {
  const ttl = Math.max(1, Number.parseInt(env.SESSION_TTL_DAYS || '30', 10) || 30);
  return { httpOnly: true, secure: new URL(requestUrl).protocol === 'https:', sameSite: 'Lax' as const, path: '/', maxAge: ttl * 24 * 60 * 60 };
}

api.use('*', async (c, next) => {
  c.header('Cache-Control', 'no-store');
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-Frame-Options', 'DENY');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  const token = getCookie(c, 'br_session');
  c.set('user', null);
  if (token) {
    const tokenHash = await digest(token);
    const row = await c.env.DB.prepare(
      `SELECT u.id, u.email, u.display_name AS displayName, u.role
       FROM auth_sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > datetime('now') LIMIT 1`,
    ).bind(tokenHash).first<{ id: string; email: string; displayName: string; role: 'parent' | 'admin' }>();
    if (row) c.set('user', row);
  }
  await next();
});

async function requireUser(c: Context<Env>) {
  const user = c.get('user');
  if (!user) return null;
  return user;
}

async function requireChild(c: Context<Env>, childId: string) {
  const user = await requireUser(c);
  if (!user) return { error: 'Silakan masuk ke akun orang tua.', status: 401 as const };
  const child = await c.env.DB.prepare('SELECT id FROM child_profiles WHERE id = ? AND parent_user_id = ?')
    .bind(childId, user.id).first<{ id: string }>();
  if (!child) return { error: 'Profil anak tidak ditemukan.', status: 404 as const };
  return { user, child };
}

api.get('/health', async (c) => {
  try {
    await c.env.DB.prepare('SELECT 1').first();
    return c.json({ data: { status: 'ok', database: 'connected', app: 'BALIS API' } });
  } catch {
    return c.json({ error: 'Database D1 belum tersedia. Terapkan migrasi terlebih dahulu.' }, 503);
  }
});

api.get('/audio', async (c) => {
  try {
    const rows = await c.env.DB.prepare("SELECT asset_key,public_url FROM media_assets WHERE media_type = 'audio' AND public_url IS NOT NULL").all<{ asset_key: string; public_url: string }>();
    return c.json({ data: Object.fromEntries(rows.results.map((row) => [row.asset_key, row.public_url])) });
  } catch {
    return c.json({ data: {} });
  }
});

api.post('/auth/register', async (c) => {
  const body = await safeJson<{ email?: string; password?: string; displayName?: string; parentConsent?: boolean }>(c.req.raw);
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  const displayName = String(body.displayName || '').trim();
  if (body.parentConsent !== true) return c.json({ error: 'Persetujuan orang tua/wali diperlukan.' }, 400);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return c.json({ error: 'Alamat email belum benar.' }, 400);
  if (password.length < 8 || password.length > 128) return c.json({ error: 'Kata sandi harus 8–128 karakter.' }, 400);
  if (displayName.length < 2 || displayName.length > 60) return c.json({ error: 'Nama orang tua harus 2–60 karakter.' }, 400);
  const registrationKey = `register:${await digest(c.req.header('CF-Connecting-IP') || '?')}`;
  if (await tooMany(c.env.DB, registrationKey, 5, 60)) {
    return c.json({ error: 'Terlalu banyak percobaan. Coba lagi nanti.' }, 429);
  }
  const exists = await c.env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
  if (exists) return c.json({ error: 'Email sudah terdaftar. Silakan masuk.' }, 409);
  const id = newId();
  const role = 'parent' as const;
  const passwordHash = await hashPassword(password);
  await c.env.DB.batch([
    c.env.DB.prepare('INSERT INTO users (id,email,password_hash,display_name,role) VALUES (?,?,?,?,?)').bind(id, email, passwordHash, displayName, role),
    c.env.DB.prepare("INSERT INTO parent_accounts (user_id,display_name,consent_at) VALUES (?,?,datetime('now'))").bind(id, displayName),
  ]);
  const token = encodeHex(crypto.getRandomValues(new Uint8Array(32)));
  const tokenHash = await digest(token);
  const days = Math.max(1, Number.parseInt(c.env.SESSION_TTL_DAYS || '30', 10) || 30);
  await c.env.DB.prepare("INSERT INTO auth_sessions (id,user_id,token_hash,expires_at) VALUES (?,?,?,datetime('now', ?))")
    .bind(newId(), id, tokenHash, `+${days} days`).run();
  setCookie(c, 'br_session', token, cookieOptions(c.env, c.req.url));
  return c.json({ data: { user: { id, email, displayName, role } } }, 201);
});

api.post('/auth/login', async (c) => {
  const body = await safeJson<{ email?: string; password?: string }>(c.req.raw);
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  const loginKey = `login:${await digest(`${c.req.header('CF-Connecting-IP') || '?'}|${email}`)}`;
  if (await tooMany(c.env.DB, loginKey, 5, 15)) {
    return c.json({ error: 'Terlalu banyak percobaan. Coba lagi nanti.' }, 429);
  }
  const row = await c.env.DB.prepare('SELECT id,email,password_hash,display_name,role FROM users WHERE email = ?')
    .bind(email).first<{ id: string; email: string; password_hash: string; display_name: string; role: 'parent' | 'admin' }>();
  if (!row || !(await verifyPassword(password, row.password_hash))) return c.json({ error: 'Email atau kata sandi tidak cocok.' }, 401);
  await c.env.DB.prepare('DELETE FROM auth_attempts WHERE key = ?').bind(loginKey).run();
  const token = encodeHex(crypto.getRandomValues(new Uint8Array(32)));
  const tokenHash = await digest(token);
  const days = Math.max(1, Number.parseInt(c.env.SESSION_TTL_DAYS || '30', 10) || 30);
  await c.env.DB.prepare("INSERT INTO auth_sessions (id,user_id,token_hash,expires_at) VALUES (?,?,?,datetime('now', ?))")
    .bind(newId(), row.id, tokenHash, `+${days} days`).run();
  setCookie(c, 'br_session', token, cookieOptions(c.env, c.req.url));
  return c.json({ data: { user: { id: row.id, email: row.email, displayName: row.display_name, role: row.role } } });
});

api.post('/auth/logout', async (c) => {
  const token = getCookie(c, 'br_session');
  if (token) await c.env.DB.prepare('DELETE FROM auth_sessions WHERE token_hash = ?').bind(await digest(token)).run();
  deleteCookie(c, 'br_session', { path: '/' });
  return c.json({ data: { success: true } });
});

api.get('/auth/me', async (c) => {
  const user = await requireUser(c);
  if (!user) return c.json({ error: 'Belum masuk.' }, 401);
  const children = await c.env.DB.prepare('SELECT id,nickname,avatar,age_band AS ageBand,created_at AS createdAt FROM child_profiles WHERE parent_user_id = ? ORDER BY created_at')
    .bind(user.id).all();
  return c.json({ data: { user, children: children.results } });
});

api.get('/children', async (c) => {
  const user = await requireUser(c);
  if (!user) return c.json({ error: 'Silakan masuk ke akun orang tua.' }, 401);
  const children = await c.env.DB.prepare('SELECT id,nickname,avatar,age_band AS ageBand,created_at AS createdAt FROM child_profiles WHERE parent_user_id = ? ORDER BY created_at')
    .bind(user.id).all();
  return c.json({ data: children.results });
});

api.post('/children', async (c) => {
  const user = await requireUser(c);
  if (!user) return c.json({ error: 'Silakan masuk ke akun orang tua.' }, 401);
  const body = await safeJson<{ nickname?: string; avatar?: string; ageBand?: string }>(c.req.raw);
  const nickname = String(body.nickname || '').trim();
  if (nickname.length < 1 || nickname.length > 24) return c.json({ error: 'Nama panggilan harus 1–24 karakter.' }, 400);
  const count = await c.env.DB.prepare('SELECT COUNT(*) AS total FROM child_profiles WHERE parent_user_id = ?').bind(user.id).first<{ total: number }>();
  const max = await c.env.DB.prepare("SELECT setting_value FROM app_settings WHERE setting_key = 'free_child_profile_limit'").first<{ setting_value: string }>();
  const subscription = await c.env.DB.prepare("SELECT id FROM subscriptions WHERE user_id = ? AND status = 'active' AND ends_at > datetime('now') LIMIT 1").bind(user.id).first();
  if (!subscription && Number(count?.total || 0) >= Number(max?.setting_value || 1)) return c.json({ error: 'Paket gratis memiliki batas satu profil anak.' }, 403);
  const ageBand = body.ageBand ? String(body.ageBand) : null;
  if (ageBand && !['3-4', '5-6', '7-8'].includes(ageBand)) return c.json({ error: 'Kelompok usia belum valid.' }, 400);
  const id = newId();
  const avatar = String(body.avatar || '🐻').slice(0, 12);
  await c.env.DB.prepare('INSERT INTO child_profiles (id,parent_user_id,nickname,avatar,age_band) VALUES (?,?,?,?,?)')
    .bind(id, user.id, nickname, avatar, ageBand).run();
  return c.json({ data: { id, nickname, avatar, ageBand } }, 201);
});

api.get('/progress', async (c) => {
  const childId = c.req.query('childId') || '';
  const access = await requireChild(c, childId);
  if ('error' in access) return c.json({ error: access.error }, access.status);
  const result = await c.env.DB.prepare('SELECT skill_key AS skillKey, mastery, completed_count AS completed FROM learning_progress WHERE child_id = ?')
    .bind(childId).all();
  return c.json({ data: result.results });
});

api.post('/progress', async (c) => {
  const body = await safeJson<{ childId?: string; skillKey?: string; mastery?: number; completed?: number }>(c.req.raw);
  const childId = String(body.childId || '');
  const access = await requireChild(c, childId);
  if ('error' in access) return c.json({ error: access.error }, access.status);
  const validSkills = new Set(['sounds', 'letters', 'syllables', 'words', 'sentences', 'stories', 'motor', 'writeLetters', 'writeSyllables', 'writeWords', 'writeSentences', 'games']);
  if (!validSkills.has(String(body.skillKey))) return c.json({ error: 'Keterampilan tidak dikenal.' }, 400);
  const mastery = Math.round(Number(body.mastery));
  const completedRaw = Number(body.completed ?? 1);
  if (!Number.isFinite(mastery) || mastery < 0 || mastery > 100 || !Number.isFinite(completedRaw)) return c.json({ error: 'Nilai perkembangan tidak valid.' }, 400);
  const completed = Math.max(0, Math.min(10000, Math.round(completedRaw)));
  await c.env.DB.prepare(`INSERT INTO learning_progress (child_id,skill_key,mastery,completed_count,updated_at)
    VALUES (?,?,?,?,datetime('now'))
    ON CONFLICT(child_id,skill_key) DO UPDATE SET mastery = MAX(learning_progress.mastery,excluded.mastery),
    completed_count = learning_progress.completed_count + excluded.completed_count, updated_at = datetime('now')`)
    .bind(childId, body.skillKey, mastery, completed).run();
  const skill = String(body.skillKey);
  const pillar = skill.startsWith('write') || skill === 'motor' ? 'tulis' : 'baca';
  const table = pillar === 'tulis' ? 'writing_progress' : 'reading_progress';
  if (table === 'writing_progress') {
    await c.env.DB.prepare(`INSERT INTO writing_progress (id,child_id,target_type,target,attempt_count,best_score,completed,updated_at)
      VALUES (?,?,?,?,1,?,1,datetime('now'))
      ON CONFLICT(child_id,target_type,target) DO UPDATE SET attempt_count = attempt_count + 1,best_score = MAX(best_score,excluded.best_score),completed = 1,updated_at = datetime('now')`)
      .bind(newId(), childId, skill, 'general', mastery).run();
  } else if (skill !== 'games') {
    await c.env.DB.prepare(`INSERT INTO reading_progress (id,child_id,content_type,content_id,correct_count,attempt_count,mastered,updated_at)
      VALUES (?,?,?,?,1,1,?,datetime('now'))
      ON CONFLICT(child_id,content_type,content_id) DO UPDATE SET correct_count = correct_count + 1,attempt_count = attempt_count + 1,mastered = MAX(mastered,excluded.mastered),updated_at = datetime('now')`)
      .bind(newId(), childId, skill, 'general', mastery >= 80 ? 1 : 0).run();
  }
  return c.json({ data: { saved: true } });
});

api.post('/writing-attempts', async (c) => {
  const body = await safeJson<{ childId?: string; target?: string; score?: number; strokes?: number[][][] }>(c.req.raw);
  const childId = String(body.childId || '');
  const access = await requireChild(c, childId);
  if ('error' in access) return c.json({ error: access.error }, access.status);
  const target = String(body.target || '').trim().slice(0, 24);
  const score = Math.max(0, Math.min(100, Math.round(Number(body.score))));
  if (!target || !Number.isFinite(score)) return c.json({ error: 'Data latihan menulis tidak valid.' }, 400);
  const strokes = Array.isArray(body.strokes) ? body.strokes.slice(0, 80) : [];
  const drawingJson = JSON.stringify({ strokes });
  if (drawingJson.length > 180000) return c.json({ error: 'Data gambar terlalu besar.' }, 413);
  await c.env.DB.prepare(`INSERT INTO writing_attempts (id,child_id,target,trace_score,coverage_score,stroke_order_score,completed,drawing_json)
    VALUES (?,?,?,?,?,?,1,?)`)
    .bind(newId(), childId, target, score, score, 0, drawingJson).run();
  await c.env.DB.prepare(`INSERT INTO writing_progress (id,child_id,target_type,target,attempt_count,best_score,completed,updated_at)
    VALUES (?,?,?,?,1,?,1,datetime('now'))
    ON CONFLICT(child_id,target_type,target) DO UPDATE SET attempt_count = attempt_count + 1,best_score = MAX(best_score,excluded.best_score),completed = 1,updated_at = datetime('now')`)
    .bind(newId(), childId, 'canvas', target, score).run();
  return c.json({ data: { saved: true, score } }, 201);
});

api.get('/admin/lessons', async (c) => {
  const user = await requireUser(c);
  if (!user || user.role !== 'admin') return c.json({ error: 'Akses admin diperlukan.' }, 403);
  const lessons = await c.env.DB.prepare('SELECT id,title,pillar,level_number AS level,status FROM lessons ORDER BY pillar,level_number,sort_order').all();
  return c.json({ data: lessons.results });
});

api.post('/admin/lessons', async (c) => {
  const user = await requireUser(c);
  if (!user || user.role !== 'admin') return c.json({ error: 'Akses admin diperlukan.' }, 403);
  const body = await safeJson<{ title?: string; pillar?: string; level?: number; status?: string }>(c.req.raw);
  const title = String(body.title || '').trim();
  const pillar = String(body.pillar || 'baca');
  const level = Math.round(Number(body.level || 1));
  const status = String(body.status || 'draft');
  if (title.length < 2 || title.length > 100 || !['baca', 'tulis'].includes(pillar) || level < 1 || level > 10 || !['draft', 'published', 'archived'].includes(status)) {
    return c.json({ error: 'Data materi belum valid.' }, 400);
  }
  const id = newId();
  await c.env.DB.prepare('INSERT INTO lessons (id,title,pillar,level_number,status,objective,instruction) VALUES (?,?,?,?,?,?,?)')
    .bind(id, title, pillar, level, status, 'Tujuan belajar dapat dilengkapi di editor konten.', 'Instruksi audio dan langkah aktivitas dapat ditambahkan pada CMS lanjutan.').run();
  await c.env.DB.prepare('INSERT INTO admin_activity_logs (id,admin_user_id,action,entity_type,entity_id) VALUES (?,?,?,?,?)')
    .bind(newId(), user.id, 'lesson.create', 'lesson', id).run();
  return c.json({ data: { id, title, pillar, level, status } }, 201);
});

api.get('/admin/summary', async (c) => {
  const user = await requireUser(c);
  if (!user || user.role !== 'admin') return c.json({ error: 'Akses admin diperlukan.' }, 403);
  const [children, lessons, users, sessions] = await Promise.all([
    c.env.DB.prepare('SELECT COUNT(*) AS total FROM child_profiles').first<{ total: number }>(),
    c.env.DB.prepare('SELECT COUNT(*) AS total FROM lessons').first<{ total: number }>(),
    c.env.DB.prepare('SELECT COUNT(*) AS total FROM users').first<{ total: number }>(),
    c.env.DB.prepare('SELECT COUNT(*) AS total FROM learning_sessions').first<{ total: number }>(),
  ]);
  return c.json({ data: { children: children?.total || 0, lessons: lessons?.total || 0, users: users?.total || 0, sessions: sessions?.total || 0 } });
});

app.route('/api', api);
app.notFound(async (c) => {
  if (c.req.path.startsWith('/api/')) return c.json({ error: 'Endpoint tidak ditemukan.' }, 404);
  if (c.req.method === 'GET' || c.req.method === 'HEAD') {
    const path = c.req.path;
    if (/\.(js|css)$/.test(path)) {
      const compressedUrl = new URL(`${path}.gz`, c.req.url);
      const compressed = await c.env.ASSETS.fetch(new Request(compressedUrl, {
        method: 'GET',
        headers: c.req.raw.headers,
      }));
      if (compressed.ok) {
        const headers = new Headers(compressed.headers);
        headers.set('Content-Type', path.endsWith('.css') ? 'text/css; charset=utf-8' : 'text/javascript; charset=utf-8');
        headers.set('Content-Encoding', 'gzip');
        headers.set('Cache-Control', 'public, max-age=31536000, immutable');
        return new Response(c.req.method === 'HEAD' ? null : compressed.body, { status: 200, headers });
      }
    }
  }
  return c.env.ASSETS.fetch(c.req.raw);
});
app.onError((error, c) => {
  console.error('BALIS API error:', error);
  return c.json({ error: 'Terjadi kesalahan pada server. Coba lagi sebentar.' }, 500);
});

export default app;
