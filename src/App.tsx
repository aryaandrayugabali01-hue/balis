import { useCallback, useEffect, useState, type ReactNode, type FormEvent } from 'react';
import {
  ArrowLeft, ArrowRight, BookOpen, Check, ChevronDown, Clock3, Gamepad2,
  Headphones, Home, LogIn, Menu, Pencil, Plus, ShieldCheck, Sparkles, Star,
  Volume2, X, BookMarked, UserRound, Heart, RotateCcw,
} from 'lucide-react';
import Mascot from './components/Mascot';
import AuthModal from './components/AuthModal';
import WritingCanvas, { type WritingStage } from './components/WritingCanvas';
import { games, initialProgress, letters, skillLabels, stories, syllableRows, wordCards, type SkillKey } from './data/content';
import { registerAudioClip, speak } from './lib/audio';
import { api, type ChildProfile, type ParentUser } from './lib/api';
import { getLocalProgress, recordProgress, syncProgressQueue } from './lib/progress';

type Tab = 'home' | 'read' | 'write' | 'play' | 'stories' | 'parent';
type Mode = 'solo' | 'together';
const avatars = ['🐻','🐱','🐰','🦊','🐼','🐸'];

function Brand() { return <div className="brand-lockup"><div className="brand-mark"><BookOpen size={22} strokeWidth={2.7}/><span>✦</span></div><div><b>BALIS</b><small>Baca • Tulis</small></div></div>; }

function IconTile({ emoji, color = 'lilac', size = 'normal' }: { emoji: string; color?: string; size?: string }) {
  return <div className={`icon-tile ${color} ${size}`} aria-hidden="true">{emoji}</div>;
}

function SectionTitle({ eyebrow, title, description, action }: { eyebrow?: string; title: string; description?: string; action?: ReactNode }) {
  return <div className="section-title"><div>{eyebrow && <span className="eyebrow">{eyebrow}</span>}<h2>{title}</h2>{description && <p>{description}</p>}</div>{action}</div>;
}

function ProgressBar({ value, color = 'purple' }: { value: number; color?: string }) {
  return <div className={`progress-track ${color}`}><span style={{ width: `${Math.max(0, Math.min(100, value))}%` }}/></div>;
}

function App() {
  const [tab, setTab] = useState<Tab>('home');
  const [mode, setMode] = useState<Mode>('solo');
  const [showAuth, setShowAuth] = useState(false);
  const [user, setUser] = useState<ParentUser | null>(null);
  const [child, setChild] = useState<ChildProfile | null>(null);
  const [children, setChildren] = useState<ChildProfile[]>([]);
  const [childName, setChildName] = useState('Penjelajah');
  const [showChildForm, setShowChildForm] = useState(false);
  const [newChildName, setNewChildName] = useState('');
  const [newChildAvatar, setNewChildAvatar] = useState('🐻');
  const [progress, setProgress] = useState<Record<SkillKey, number>>(() => ({ ...initialProgress, ...getLocalProgress() }));
  const [starCount, setStarCount] = useState(0);
  const [activeGame, setActiveGame] = useState<string | null>(null);
  const [activeStory, setActiveStory] = useState<string | null>(null);
  const [storyPage, setStoryPage] = useState(0);
  const [storyAnswer, setStoryAnswer] = useState('');
  const [health, setHealth] = useState<'connected' | 'offline' | 'checking'>('checking');
  const [toast, setToast] = useState('');
  const [mobileMenu, setMobileMenu] = useState(false);
  const [hasEntered, setHasEntered] = useState(() => (localStorage.getItem('balis-entered') === 'true' || localStorage.getItem('bacaria-entered') === 'true'));

  useEffect(() => {
    let mounted = true;
    api.health().then(() => mounted && setHealth('connected')).catch(() => mounted && setHealth('offline'));
    api.audioClips().then((clips) => Object.entries(clips).forEach(([key, url]) => registerAudioClip(key, url))).catch(() => undefined);
    api.me().then((result) => {
      if (!mounted) return;
      setUser(result.user); setChildren(result.children);
      if (result.children[0]) { setChild(result.children[0]); setChildName(result.children[0].nickname); }
    }).catch(() => undefined);
    void syncProgressQueue();
    const online = () => { void syncProgressQueue(); api.health().then(() => setHealth('connected')).catch(() => setHealth('offline')); };
    window.addEventListener('online', online);
    return () => { mounted = false; window.removeEventListener('online', online); };
  }, []);

  useEffect(() => {
    const scope = child?.id || 'guest';
    setProgress({ ...initialProgress, ...getLocalProgress(scope) });
    if (!user || !child?.id || child.id === 'guest-profile') return;
    api.progress(child.id).then((rows) => {
      const restored = Object.fromEntries(rows.map((row) => [row.skillKey, row.mastery])) as Partial<Record<SkillKey, number>>;
      setProgress((current) => ({ ...current, ...restored }));
    }).catch(() => undefined);
  }, [user?.id, child?.id]);

  const updateProgress = useCallback(async (skill: SkillKey, mastery: number, completed = 1, reward = true) => {
    setProgress((current) => ({ ...current, [skill]: Math.max(current[skill], mastery) }));
    await recordProgress(user ? (child?.id || null) : null, skill, mastery, completed, child?.id || 'guest');
    if (reward) {
      setStarCount((count) => count + 1);
      setToast('Satu bintang baru untukmu! ⭐');
      window.setTimeout(() => setToast(''), 2600);
    }
  }, [child?.id, user?.id]);

  function handleAuth(nextUser: ParentUser) {
    setUser(nextUser);
    api.me().then((result) => {
      setChildren(result.children);
      if (result.children[0]) { setChild(result.children[0]); setChildName(result.children[0].nickname); }
      else setShowChildForm(true);
    }).catch(() => undefined);
    setTab('parent');
  }

  async function createChild() {
    if (!newChildName.trim()) return;
    try {
      const created = user
        ? await api.addChild({ nickname: newChildName.trim(), avatar: newChildAvatar })
        : { id: 'guest-profile', nickname: newChildName.trim(), avatar: newChildAvatar };
      setChildren((current) => [...current, created]); setChild(created); setChildName(created.nickname); setNewChildName(''); setShowChildForm(false);
      setToast(`Profil ${created.nickname} siap bermain!`); window.setTimeout(() => setToast(''), 2600);
    } catch (error) { setToast(error instanceof Error ? error.message : 'Profil belum bisa disimpan.'); window.setTimeout(() => setToast(''), 3200); }
  }

  async function logout() {
    try { await api.logout(); } catch { /* offline sign-out is local */ }
    setUser(null); setChild(null); setChildren([]); setTab('home');
  }

  function enterApp() { localStorage.setItem('balis-entered', 'true'); localStorage.removeItem('bacaria-entered'); setHasEntered(true); }

  const currentGame = games.find((item) => item.id === activeGame);
  const currentStory = stories.find((item) => item.id === activeStory);
  const completedCount = Object.values(progress).filter((value) => value >= 60).length;
  const readProgress = Math.round((progress.sounds + progress.letters + progress.syllables + progress.words + progress.sentences + progress.stories) / 6);
  const writeProgress = Math.round((progress.motor + progress.writeLetters + progress.writeSyllables + progress.writeWords + progress.writeSentences) / 5);

  const navItems = [
    { id: 'home' as Tab, label: 'Beranda', icon: Home },
    { id: 'read' as Tab, label: 'Baca', icon: BookOpen },
    { id: 'write' as Tab, label: 'Tulis', icon: Pencil },
    { id: 'play' as Tab, label: 'Latihan seru', icon: Gamepad2 },
    { id: 'stories' as Tab, label: 'Cerita', icon: BookMarked },
  ];

  if (!hasEntered) return <LandingPage onStart={enterApp} onParent={() => { enterApp(); setShowAuth(true); }} />;

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileMenu ? 'sidebar-open' : ''}`}>
        <Brand />
        <div className="sidebar-section-label">MENU UTAMA</div>
        <nav className="side-nav" aria-label="Navigasi utama">
          {navItems.map((item) => {
            const Icon = item.icon;
            return <button key={item.id} onClick={() => { setTab(item.id); setMobileMenu(false); setActiveGame(null); }} className={`nav-item ${tab === item.id ? 'selected' : ''}`}><Icon size={20}/><span>{item.label}</span>{item.id === 'play' && <i className="nav-new">NEW</i>}</button>;
          })}
        </nav>
        <div className="sidebar-journey">
          <div className="journey-spark">✦</div>
          <span className="eyebrow">PETUALANGANMU</span>
          <b>Taman Huruf</b>
          <p>Terus kumpulkan bintang untuk membuka tempat baru.</p>
          <div className="journey-progress"><span style={{ width: `${Math.min(100, completedCount * 12)}%` }}/></div>
          <small>{Math.min(100, completedCount * 12)}% perjalanan</small>
        </div>
        <button className={`parent-link ${tab === 'parent' ? 'selected' : ''}`} onClick={() => { setTab('parent'); setMobileMenu(false); }}><div className="parent-link-icon"><UserRound size={18}/></div><span><b>Area Orang Tua</b><small>Pantau perkembangan</small></span><ArrowRight size={16}/></button>
        <div className="sidebar-bottom"><div className={`connection-dot ${health}`}/><span>{health === 'connected' ? 'Tersambung' : health === 'offline' ? 'Mode offline' : 'Memeriksa koneksi'}</span><span className="version">v0.1 MVP</span></div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <button className="mobile-menu-button" onClick={() => setMobileMenu(!mobileMenu)} aria-label="Buka menu"><Menu size={21}/></button>
          <div className="breadcrumb"><span>Ruang belajar</span><ChevronDown size={14}/><b>{navItems.find((item) => item.id === tab)?.label || (tab === 'parent' ? 'Orang Tua' : 'Beranda')}</b></div>
          <div className="topbar-actions">
            <div className="star-pill"><span>⭐</span><b>{starCount}</b><small>bintang</small></div>
            <button className="profile-button" onClick={() => user ? setTab('parent') : setShowAuth(true)}>
              <span className="profile-avatar">{child?.avatar || '🐻'}</span><span className="profile-copy"><b>{childName}</b><small>{user ? 'Akun tersimpan' : 'Mode tamu'}</small></span><ChevronDown size={15}/>
            </button>
          </div>
        </header>

        <div className="page-content">
          {tab === 'home' && <HomePage mode={mode} setMode={setMode} childName={childName} setTab={setTab} progress={progress} onPlay={() => setActiveGame('find')} starCount={starCount} readProgress={readProgress} writeProgress={writeProgress} playProgress={Math.round(progress.games)} />}
          {tab === 'read' && <ReadPage onLearn={() => speak('Ayo belajar huruf bersama Piko!')} onComplete={() => void updateProgress('letters', 65)} />}
          {tab === 'write' && <WritePage onComplete={(attempt) => { if (attempt.score >= 12) { if (user && child) void api.saveWritingAttempt({ childId: child.id, ...attempt }); void updateProgress('writeLetters', Math.max(25, attempt.score), 1); } }} />}
          {tab === 'play' && <PlayPage onSelect={setActiveGame} />}
          {tab === 'stories' && <StoriesPage onOpen={(id) => { setActiveStory(id); setStoryPage(0); setStoryAnswer(''); }} />}
          {tab === 'parent' && user?.role === 'admin' ? <AdminPage/> : null}
          {tab === 'parent' && user?.role !== 'admin' && <ParentPage user={user} childName={childName} children={children} child={child} progress={progress} showChildForm={showChildForm} setShowChildForm={setShowChildForm} newChildName={newChildName} setNewChildName={setNewChildName} newChildAvatar={newChildAvatar} setNewChildAvatar={setNewChildAvatar} createChild={createChild} setShowAuth={setShowAuth} logout={logout} readProgress={readProgress} writeProgress={writeProgress} playProgress={Math.round(progress.games)} />}
        </div>
      </main>
      <nav className="mobile-bottom-nav" aria-label="Navigasi bawah">
        {navItems.slice(0, 5).map((item) => { const Icon = item.icon; return <button key={item.id} className={tab === item.id ? 'active' : ''} onClick={() => { setTab(item.id); setActiveGame(null); }}><Icon size={19}/><span>{item.label}</span></button>; })}
      </nav>

      {activeGame && currentGame && <GameModal game={currentGame} onClose={() => setActiveGame(null)} onComplete={(skill, score, attempt) => { if (user && child && attempt) void api.saveWritingAttempt({ childId: child.id, ...attempt }); void updateProgress(skill, score); void updateProgress('games', Math.min(100, progress.games + (100 / games.length)), 1, false); setActiveGame(null); }} />}
      {currentStory && <StoryModal story={currentStory} page={storyPage} setPage={setStoryPage} answer={storyAnswer} setAnswer={setStoryAnswer} onClose={() => setActiveStory(null)} onComplete={() => { void updateProgress('stories', 58); setActiveStory(null); }} />}
      {showAuth && <AuthModal onClose={() => setShowAuth(false)} onAuth={handleAuth}/>}
      {toast && <div className="toast-message"><Sparkles size={18}/>{toast}</div>}
    </div>
  );
}


function LandingPage({ onStart, onParent }: { onStart: () => void; onParent: () => void }) {
  return <div className="landing-shell">
    <nav className="landing-nav"><Brand/><div className="landing-nav-right"><span>Untuk penjelajah kecil usia 3–8 tahun</span><button onClick={onParent}><UserRound size={17}/> Area orang tua</button></div></nav>
    <main>
      <section className="landing-hero">
        <div className="landing-copy"><span className="landing-kicker"><Sparkles size={15}/> RUANG BACA & TULIS</span><h1>Baca seru.<br/><em>Tulis hebat!</em></h1><p>BALIS membantu anak mengenal bunyi dan huruf, membaca kata, lalu berlatih menulis dengan jari. Piko menemani setiap langkah.</p>
          <div className="landing-actions"><button className="landing-start" onClick={onStart}>Mulai petualangan <ArrowRight size={19}/></button><button className="landing-parent" onClick={onParent}>Masuk orang tua</button></div>
          <div className="landing-promises"><span><Check size={15}/> Bisa bermain sendiri</span><span><Headphones size={15}/> Petunjuk bersuara</span><span><Heart size={15}/> Tanpa tekanan</span></div>
        </div>
        <div className="landing-stage"><div className="landing-sun"/><div className="landing-cloud cloud-left"/><div className="landing-cloud cloud-right"/><div className="landing-letter landing-letter-a">A</div><div className="landing-letter landing-letter-b">B</div><div className="landing-star">✦</div><div className="landing-mascot"><Mascot/></div><div className="landing-speech">Hai, teman! Yuk belajar! <span>💬</span></div><div className="landing-ground"/></div>
      </section>
      <section className="landing-pillars"><div className="landing-section-heading"><span>DUA KEMAMPUAN UTAMA</span><h2>Baca dan tulis tumbuh bersama.</h2></div><div className="landing-pillar-grid"><article className="landing-pillar read-pillar"><span>📚</span><div><b>BACA</b><small>Bunyi, huruf, suku kata, kata, kalimat, dan cerita.</small></div></article><article className="landing-pillar write-pillar"><span>✍️</span><div><b>TULIS</b><small>Pola, huruf, suku kata, kata, dan kalimat dengan jari.</small></div></article></div><div className="landing-play-note"><span>🎮</span><div><b>Belajar lewat permainan</b><small>Game singkat membantu anak mengingat dan mempraktikkan BACA serta TULIS.</small></div></div></section>
      <section className="landing-modes"><div><span>DUA CARA BELAJAR</span><h2>Belajar bersama,<br/>atau mandiri dengan Piko.</h2></div><div className="landing-mode-cards"><article><span>👨‍👩‍👧</span><b>Belajar bersama orang tua</b><small>Pilih materi Baca atau Tulis, dampingi latihan, dan lihat kemajuan anak.</small></article><article><span>🐻</span><b>Anak belajar sendiri</b><small>Dengarkan instruksi, lihat contoh, lalu sentuh dan coba bersama Piko.</small></article></div></section>
    </main>
    <footer className="landing-footer"><Brand/><span>Belajar pelan-pelan, tumbuh bersama. 💜</span></footer>
  </div>;
}

function HomePage({ mode, setMode, childName, setTab, progress, onPlay, starCount, readProgress, writeProgress, playProgress }: {
  mode: Mode; setMode: (mode: Mode) => void; childName: string; setTab: (tab: Tab) => void; progress: Record<SkillKey, number>; onPlay: () => void; starCount: number; readProgress: number; writeProgress: number; playProgress: number;
}) {
  return <div className="home-page">
    <div className="welcome-row"><div><span className="eyebrow hello-eyebrow">RABU CERIA, PENJELAJAH! ✨</span><h1>Halo, {childName}! <span className="wave-hand">👋</span></h1><p>Hari ini kita punya petualangan baru. Siap belajar sambil bermain?</p></div><div className="mode-switch" aria-label="Pilih cara bermain"><button className={mode === 'solo' ? 'active' : ''} onClick={() => setMode('solo')}><span>🧒</span> Aku sendiri</button><button className={mode === 'together' ? 'active' : ''} onClick={() => setMode('together')}><span>👨‍👧</span> Bareng orang tua</button></div></div>

    <section className="hero-card">
      <div className="hero-copy"><div className="hero-kicker"><Sparkles size={14}/> MISI HARI INI</div><h2>{mode === 'solo' ? <>Ayo jelajahi<br/><span>dunia huruf!</span></> : <>Belajar seru<br/><span>bersama, yuk!</span></>}</h2><p>{mode === 'solo' ? 'Piko akan menemanimu. Dengarkan petunjuknya dan ikuti setiap tantangan!' : 'Temani si kecil mengenal huruf, menulis, dan menemukan cerita baru.'}</p><button className="hero-cta" onClick={() => setTab('read')}>Mulai petualangan <ArrowRight size={18}/></button><div className="hero-proof"><div className="avatar-stack"><span>🐻</span><span>🐰</span><span>🦊</span></div><small>Belajar jadi lebih seru!</small></div></div>
      <div className="hero-art"><div className="hero-cloud cloud-one"/><div className="hero-cloud cloud-two"/><div className="hero-sun"/><div className="floating-letter letter-a">A</div><div className="floating-letter letter-b">B</div><div className="floating-star star-one">✦</div><div className="floating-star star-two">✧</div><Mascot/><div className="speech-bubble">Hai, teman!<br/>Yuk belajar! 💜</div></div>
      <div className="hero-bottom-tag"><span>🌱</span> Level 1 · Taman Huruf</div>
    </section>

    <div className="pillar-heading"><div><span className="eyebrow">PILIH KEMAMPUAN</span><h2>Mau belajar apa hari ini?</h2></div><span className="tiny-badge">2 kemampuan utama</span></div>
    <div className="pillar-grid">
      <button className="pillar-card read-card" onClick={() => setTab('read')}><div className="pillar-top"><div className="pillar-emoji">📚</div><span className="pillar-arrow"><ArrowUpRight/></span></div><span className="pillar-label">KEMAMPUAN 01</span><h3>BACA</h3><p>Kenali huruf, rangkai kata, dan baca cerita seru.</p><div className="pillar-footer"><div className="pillar-progress"><ProgressBar value={readProgress} color="purple"/><small>{readProgress}% perjalanan</small></div><span className="pillar-go"><ArrowRight size={16}/></span></div></button>
      <button className="pillar-card write-card" onClick={() => setTab('write')}><div className="pillar-top"><div className="pillar-emoji">✏️</div><span className="pillar-arrow"><ArrowUpRight/></span></div><span className="pillar-label">KEMAMPUAN 02</span><h3>TULIS</h3><p>Latih jari, ikuti jejak, dan tulis huruf sendiri.</p><div className="pillar-footer"><div className="pillar-progress"><ProgressBar value={writeProgress} color="green"/><small>{writeProgress}% perjalanan</small></div><span className="pillar-go"><ArrowRight size={16}/></span></div></button>
      
    </div>

    <div className="home-lower-grid">
      <section className="continue-card"><div className="continue-heading"><div><span className="eyebrow">LANJUTKAN PERJALANAN</span><h3>Satu langkah lagi! 🌈</h3></div><button className="text-action" onClick={() => setTab('read')}>Lihat semua <ArrowRight size={15}/></button></div><div className="continue-item"><IconTile emoji="🔤" color="lavender"/><div className="continue-copy"><b>Mengenal huruf A–Z</b><small>Yuk kenali 26 teman huruf!</small><ProgressBar value={progress.letters} color="purple"/></div><span className="continue-percent">{progress.letters}%</span><button className="round-play" onClick={() => setTab('read')} aria-label="Lanjut belajar huruf"><ArrowRight size={18}/></button></div><div className="continue-item"><IconTile emoji="✍️" color="mint"/><div className="continue-copy"><b>Jejak huruf A</b><small>Latihan menulis dengan jari</small><ProgressBar value={progress.writeLetters} color="green"/></div><span className="continue-percent">{progress.writeLetters}%</span><button className="round-play" onClick={() => setTab('write')} aria-label="Lanjut latihan menulis"><ArrowRight size={18}/></button></div></section>
      <section className="daily-card"><div className="daily-confetti">✦</div><span className="eyebrow">LATIHAN PENGUATAN</span><div className="daily-number">{Math.min(3, Math.floor(starCount / 5))}<small>/ 3</small></div><h3>Permainan penguat</h3><p>Mainkan tantangan singkat untuk menguatkan kemampuan Baca dan Tulis.</p><div className="daily-game-progress"><ProgressBar value={playProgress} color="orange"/><small>{playProgress}% latihan permainan selesai</small></div><div className="daily-stars"><span className={starCount >= 5 ? 'earned' : ''}>★</span><span className={starCount >= 10 ? 'earned' : ''}>★</span><span className={starCount >= 15 ? 'earned' : ''}>★</span></div><button className="daily-link" onClick={onPlay}>Lihat permainan <ArrowRight size={15}/></button></section>
    </div>
  </div>;
}

function ArrowUpRight() { return <ArrowRight size={17}/>; }

function ReadPage({ onLearn, onComplete }: { onLearn: () => void; onComplete: () => void }) {
  const [section, setSection] = useState<'letters' | 'syllables' | 'words'>('letters');
  const [chosenLetter, setChosenLetter] = useState('A');
  const letter = letters.find((item) => item.letter === chosenLetter) || letters[0];
  return <div className="inner-page"><SectionTitle eyebrow="PETUALANGAN BACA" title="Yuk, kenali dunia huruf!" description="Dengarkan, lihat, lalu coba sendiri. Piko siap menemanimu." action={<div className="level-pill">🌱 Level 1 · Taman Huruf</div>}/>
    <div className="read-hero"><div><span className="eyebrow">MISI PERTAMA</span><h2>Setiap huruf punya<br/><span>suara dan cerita.</span></h2><p>Sentuh huruf untuk mendengar bunyinya. Cari huruf yang kamu suka!</p><button className="primary-button" onClick={() => { onLearn(); speak(`Huruf ${letter.letter}. ${letter.letter} untuk ${letter.word.toLowerCase()}.`); }}>Dengarkan petunjuk <Volume2 size={17}/></button></div><div className="read-hero-art"><div className="big-letter">A</div><span className="letter-orbit o1">🐔</span><span className="letter-orbit o2">✨</span><span className="letter-orbit o3">🌼</span></div></div>
    <div className="learning-tabs"><button className={section === 'letters' ? 'active' : ''} onClick={() => setSection('letters')}>Huruf A–Z <span>26</span></button><button className={section === 'syllables' ? 'active' : ''} onClick={() => setSection('syllables')}>Suku kata <span>30</span></button><button className={section === 'words' ? 'active' : ''} onClick={() => setSection('words')}>Kata <span>12</span></button></div>
    {section === 'letters' && <div className="learning-content"><div className="letters-panel"><div className="panel-heading"><h3>Teman-teman huruf</h3><small>Pilih satu huruf, yuk!</small></div><div className="letter-grid">{letters.map((item) => <button key={item.letter} className={`letter-card ${chosenLetter === item.letter ? 'active' : ''}`} onClick={() => { setChosenLetter(item.letter); speak(`Huruf ${item.letter}. ${item.letter} untuk ${item.word.toLowerCase()}.`); }}><b>{item.letter}</b><small>{item.lower}</small></button>)}</div></div><div className="letter-detail"><div className="detail-top"><span className="eyebrow">KITA KENAL LEBIH DEKAT</span><button className="audio-round" onClick={() => speak(`Huruf ${letter.letter}. ${letter.letter} untuk ${letter.word.toLowerCase()}.`)} aria-label="Dengarkan huruf"><Volume2 size={19}/></button></div><div className="detail-letter">{letter.letter}</div><div className="detail-lower">Huruf kecil: <b>{letter.lower}</b></div><div className="example-object"><span>{letter.emoji}</span><div><small>{letter.letter} untuk</small><b>{letter.word}</b></div></div><button className="practice-button" onClick={onComplete}>Aku sudah kenal huruf ini <Check size={17}/></button><p className="detail-tip">💡 Sentuh ikon suara untuk mendengar contoh pengucapan.</p></div></div>}
    {section === 'syllables' && <div className="syllable-panel"><div className="panel-heading"><h3>Ayo tepuk suku kata!</h3><small>Dengarkan dan ucapkan bersama Piko.</small></div>{syllableRows.map((row, index) => <div className="syllable-row" key={row[0]}><span className="syllable-row-label">{['B','C','D','M','P','S'][index]}</span>{row.map((syllable) => <button key={syllable} className="syllable-chip" onClick={() => speak(syllable)}>{syllable}<Volume2 size={13}/></button>)}</div>)}<button className="practice-button" onClick={() => speak('Hebat! Sekarang coba gabungkan suku kata menjadi kata.')}>Dengarkan semuanya <Volume2 size={16}/></button></div>}
    {section === 'words' && <div className="word-learning-grid">{wordCards.slice(0,8).map((item) => <button className="word-learning-card" key={item.plain} onClick={() => speak(item.plain)}><span>{item.emoji}</span><b>{item.word}</b><small>{item.clue}</small><Volume2 size={16}/></button>)}</div>}
    <div className="read-next-banner"><span>🎈</span><div><b>Sudah siap tantangan?</b><small>Uji kemampuanmu lewat permainan huruf.</small></div><button onClick={() => speak('Ayo bermain cari huruf!')}>Ayo coba <ArrowRight size={16}/></button></div>
  </div>;
}

function WritePage({ onComplete }: { onComplete: (attempt: { target: string; score: number; strokes: number[][][] }) => void }) {
  const [target, setTarget] = useState('A');
  const [stage, setStage] = useState<WritingStage>('Ikuti');
  const writingStages: WritingStage[] = ['Lihat', 'Dengarkan', 'Ikuti', 'Mandiri'];
  return <div className="inner-page"><SectionTitle eyebrow="PETUALANGAN TULIS" title="Jari kecil, karya hebat!" description="Latih gerakan jari, ikuti jejak, lalu tulis huruf dengan caramu." action={<div className="level-pill mint-pill">✏️ Studio Menulis</div>}/>
    <div className="write-intro"><div><span className="eyebrow">LANGKAH BELAJAR</span><h2>Lihat. Ikuti. <span>Jadi bisa!</span></h2><p>Tak perlu terburu-buru. Setiap goresan adalah kemajuan.</p></div><div className="write-stage-list">{writingStages.map((item, index) => <button key={item} className={stage === item ? 'active' : ''} onClick={() => { setStage(item); speak(['Lihat contoh hurufnya.','Dengarkan cara menulis.','Ikuti garis putus-putus.','Sekarang coba sendiri.'][index]); }}><span>{index + 1}</span>{item}</button>)}</div></div>
    <div className="studio-layout"><div className="studio-side"><div className="studio-side-title"><div className="studio-icon">🖍️</div><div><b>Pilih huruf</b><small>Mulai dari yang mudah</small></div></div><div className="studio-letter-picker">{['A','B','C','M','S'].map((item) => <button key={item} className={target === item ? 'active' : ''} onClick={() => setTarget(item)}>{item}</button>)}</div><div className="studio-tip-card"><span>🐻</span><b>Tips dari Piko</b><p>Pelan-pelan saja, ya! Mulai dari titik ungu dan ikuti jalannya.</p><button onClick={() => speak('Pelan-pelan saja, ya. Mulai dari titik ungu dan ikuti jalannya.')}>Dengarkan tips <Volume2 size={14}/></button></div><div className="studio-level-note"><Star size={16} fill="currentColor"/><span>Latihan ini bisa diulang kapan saja.</span></div></div><WritingCanvas target={target} stage={stage} onComplete={onComplete}/></div>
  </div>;
}

function PlayPage({ onSelect }: { onSelect: (id: string) => void }) {
  const [filter, setFilter] = useState<'semua' | 'baca' | 'tulis'>('semua');
  const filtered = games.filter((game) => filter === 'semua' || game.pillar === filter);
  return <div className="inner-page"><SectionTitle eyebrow="ARENA BERMAIN" title="Main sambil makin pintar!" description="Setiap permainan punya misi berbeda. Pilih yang paling kamu suka." action={<div className="level-pill yellow-pill">🎮 12 permainan</div>}/>
    <div className="play-feature"><div><span className="eyebrow">TANTANGAN SERU</span><h2>Siap jadi<br/><span>penjelajah kata?</span></h2><p>Kumpulkan bintang dari setiap misi yang kamu selesaikan.</p><button onClick={() => onSelect('find')}>Mulai tantangan <ArrowRight size={17}/></button></div><div className="play-feature-art"><span>🎯</span><b>⭐</b><i>✦</i></div></div>
    <div className="game-filter"><div><h3>Pilih permainan</h3><small>Belajar sambil tertawa!</small></div><div className="filter-pills"><button className={filter === 'semua' ? 'active' : ''} onClick={() => setFilter('semua')}>Semua</button><button className={filter === 'baca' ? 'active' : ''} onClick={() => setFilter('baca')}>📚 Baca</button><button className={filter === 'tulis' ? 'active' : ''} onClick={() => setFilter('tulis')}>✏️ Tulis</button></div></div>
    <div className="games-grid">{filtered.map((game) => <button key={game.id} className="game-card" onClick={() => onSelect(game.id)}><div className={`game-art ${game.color}`}><span>{game.emoji}</span><i>✦</i></div><div className="game-card-copy"><span className="game-label">{game.pillar === 'baca' ? 'BACA' : 'TULIS'} · {game.level}</span><b>{game.title}</b><small>{game.description}</small><div className="game-card-foot"><span><Clock3 size={13}/>{game.duration}</span><i><ArrowRight size={16}/></i></div></div></button>)}</div>
  </div>;
}

function StoriesPage({ onOpen }: { onOpen: (id: string) => void }) {
  return <div className="inner-page"><SectionTitle eyebrow="NEGERI CERITA" title="Ada cerita untukmu!" description="Dengarkan kisah, sentuh kata, dan temukan jawabannya." action={<div className="level-pill pink-pill">📖 3 cerita gratis</div>}/><div className="story-feature"><div><span className="eyebrow">CERITA PILIHAN PIKO</span><h2>Setiap cerita punya<br/><span>kejutan kecil.</span></h2><p>Baca bersama orang tua atau dengarkan narasi sambil melihat gambar.</p><button onClick={() => onOpen('cat')}>Baca cerita Mimi <ArrowRight size={17}/></button></div><div className="story-feature-art"><span>🐱</span><span>🌷</span><span>🦋</span><i>✦</i></div></div><div className="stories-grid">{stories.map((story, index) => <button key={story.id} className={`story-card story-${index}`} onClick={() => onOpen(story.id)}><div className="story-cover"><span>{story.emoji}</span><i>✧</i></div><div className="story-card-copy"><b>{story.title}</b><small>{story.level}</small><div><span><Clock3 size={13}/>{story.minutes}</span><span><Headphones size={13}/>Audio tersedia</span></div></div><ArrowRight size={18}/></button>)}</div></div>;
}

function ParentPage({ user, childName, children, child, progress, showChildForm, setShowChildForm, newChildName, setNewChildName, newChildAvatar, setNewChildAvatar, createChild, setShowAuth, logout, readProgress, writeProgress, playProgress }: {
  user: ParentUser | null; childName: string; children: ChildProfile[]; child: ChildProfile | null; progress: Record<SkillKey, number>; showChildForm: boolean; setShowChildForm: (value: boolean) => void; newChildName: string; setNewChildName: (value: string) => void; newChildAvatar: string; setNewChildAvatar: (value: string) => void; createChild: () => void; setShowAuth: (value: boolean) => void; logout: () => void; readProgress: number; writeProgress: number; playProgress: number;
}) {
  return <div className="inner-page parent-page"><SectionTitle eyebrow="RUANG ORANG TUA" title="Tumbuh bersama, setiap hari." description="Pantau perkembangan si kecil dan temukan latihan berikutnya." action={user ? <button className="outline-button" onClick={logout}>Keluar akun</button> : <button className="primary-button" onClick={() => setShowAuth(true)}><LogIn size={16}/> Masuk / Daftar</button>}/>
    {!user && <div className="parent-signin-banner"><div className="parent-signin-icon"><ShieldCheck size={30}/></div><div><b>Hubungkan akun orang tua</b><p>Perkembangan di perangkat ini tersimpan sementara. Masuk untuk menyimpan progress anak di D1 dan membukanya dari perangkat lain.</p></div><button onClick={() => setShowAuth(true)}>Simpan progress <ArrowRight size={16}/></button></div>}
    <div className="parent-summary-grid"><div className="summary-card child-summary"><div className="summary-card-top"><span className="eyebrow">PROFIL ANAK</span><span className="summary-icon">🧒</span></div><div className="child-profile-big"><span>{child?.avatar || '🐻'}</span><div><b>{child?.nickname || childName}</b><small>{user ? 'Profil tersimpan' : 'Profil perangkat ini'}</small></div></div><button className="summary-link" onClick={() => setShowChildForm(true)}>Tambah profil anak <Plus size={15}/></button></div><div className="summary-card"><span className="eyebrow">KEMAJUAN BACA</span><div className="summary-big-number purple-text">{readProgress}<small>%</small></div><ProgressBar value={readProgress} color="purple"/><p>Kenal huruf, suku kata, dan kata.</p></div><div className="summary-card"><span className="eyebrow">KEMAJUAN TULIS</span><div className="summary-big-number green-text">{writeProgress}<small>%</small></div><ProgressBar value={writeProgress} color="green"/><p>Motorik dan latihan menulis.</p></div><div className="summary-card"><span className="eyebrow">LATIHAN PENGUATAN</span><div className="summary-big-number orange-text">{playProgress}<small>%</small></div><ProgressBar value={playProgress} color="orange"/><p>Permainan edukatif yang diselesaikan.</p></div></div>
    {showChildForm && <div className="add-child-card"><div className="add-child-head"><div><b>Tambah profil anak</b><small>Satu akun orang tua dapat mengelola profil anak.</small></div><button onClick={() => setShowChildForm(false)} aria-label="Tutup"><X size={19}/></button></div><div className="avatar-picker">{avatars.map((avatar) => <button key={avatar} className={newChildAvatar === avatar ? 'active' : ''} onClick={() => setNewChildAvatar(avatar)}>{avatar}</button>)}</div><div className="add-child-controls"><input value={newChildName} onChange={(event) => setNewChildName(event.target.value)} placeholder="Nama panggilan anak" maxLength={24}/><button className="primary-button" onClick={createChild} disabled={!newChildName.trim()}>Simpan profil <Check size={16}/></button></div></div>}
    {children.length > 0 && <div className="child-list-row"><span>Profil tersimpan</span>{children.map((item) => <span className="child-chip" key={item.id}>{item.avatar} {item.nickname}</span>)}</div>}
    <section className="parent-report"><div className="report-heading"><div><span className="eyebrow">RINGKASAN KEMAMPUAN</span><h3>Perkembangan belajar</h3></div><span className="report-range">Semua waktu</span></div><div className="report-columns"><div className="report-col"><h4>📚 Membaca</h4>{(['sounds','letters','syllables','words','sentences','stories'] as SkillKey[]).map((key) => <div className="skill-row" key={key}><span>{skillLabels[key]}</span><b>{progress[key]}%</b><ProgressBar value={progress[key]} color="purple"/></div>)}</div><div className="report-col"><h4>✏️ Menulis</h4>{(['motor','writeLetters','writeSyllables','writeWords','writeSentences'] as SkillKey[]).map((key) => <div className="skill-row" key={key}><span>{skillLabels[key]}</span><b>{progress[key]}%</b><ProgressBar value={progress[key]} color="green"/></div>)}</div><div className="report-col"><h4>🎮 Latihan seru</h4><div className="skill-row"><span>{skillLabels.games}</span><b>{playProgress}%</b><ProgressBar value={playProgress} color="orange"/></div></div></div></section>
    <div className="parent-note"><Heart size={18}/><span>Setiap anak punya ritme belajar sendiri. Rayakan usahanya, bukan hanya hasilnya.</span></div>
  </div>;
}

function AdminPage() {
  const [lessons, setLessons] = useState<Array<{ id: string; title: string; pillar: string; level: number; status: string }>>([]);
  const [title, setTitle] = useState('');
  const [pillar, setPillar] = useState('baca');
  const [level, setLevel] = useState('1');
  const [status, setStatus] = useState('draft');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api.adminLessons().then(setLessons).catch((err) => setError(err instanceof Error ? err.message : 'Gagal memuat materi.')), []);
  useEffect(() => { void load(); }, [load]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setBusy(true);
    try { await api.createLesson({ title, pillar, level: Number(level), status }); setTitle(''); await load(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Materi belum dapat disimpan.'); }
    finally { setBusy(false); }
  }
  return <div className="inner-page parent-page"><SectionTitle eyebrow="ADMIN BALIS" title="Kelola materi belajar" description="Buat dan periksa materi kurikulum melalui CMS dasar." action={<div className="level-pill"><ShieldCheck size={13}/> Admin aktif</div>}/>
    <div className="admin-cms-grid"><form className="admin-create-card" onSubmit={submit}><span className="eyebrow">TAMBAH MATERI</span><h3>Materi baru</h3><label>Judul<input value={title} onChange={(e) => setTitle(e.target.value)} required minLength={2} maxLength={100} placeholder="Contoh: Mengenal huruf A"/></label><div className="admin-field-row"><label>Kemampuan<select value={pillar} onChange={(e) => setPillar(e.target.value)}><option value="baca">Baca</option><option value="tulis">Tulis</option></select></label><label>Level<select value={level} onChange={(e) => setLevel(e.target.value)}>{[1,2,3,4,5,6,7].map((v) => <option key={v}>{v}</option>)}</select></label></div><label>Status<select value={status} onChange={(e) => setStatus(e.target.value)}><option value="draft">Draft</option><option value="published">Terbit</option></select></label>{error && <small className="admin-error">{error}</small>}<button className="primary-button full-width" disabled={busy}>{busy ? 'Menyimpan...' : 'Simpan materi'} <Plus size={15}/></button><p>Konten baru tersimpan di D1. Editor audio, ilustrasi, dan urutan aktivitas menjadi pekerjaan CMS lanjutan.</p></form><section className="admin-list-card"><div className="report-heading"><div><span className="eyebrow">KONTEN DATABASE</span><h3>Daftar materi</h3></div><span className="report-range">{lessons.length} materi</span></div>{lessons.length ? lessons.map((lesson) => <div className="admin-lesson-row" key={lesson.id}><span className="admin-lesson-icon">{lesson.pillar === 'baca' ? '📚' : '✏️'}</span><div><b>{lesson.title}</b><small>{lesson.pillar.toUpperCase()} · Level {lesson.level}</small></div><span className={`status-pill ${lesson.status}`}>{lesson.status === 'published' ? 'Terbit' : lesson.status === 'archived' ? 'Arsip' : 'Draft'}</span></div>) : <div className="admin-empty">Belum ada materi. Tambahkan materi pertama di formulir ini.</div>}</section></div>
  </div>;
}

function GameModal({ game, onClose, onComplete }: { game: typeof games[number]; onClose: () => void; onComplete: (skill: SkillKey, score: number, attempt?: { target: string; score: number; strokes: number[][][] }) => void }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<'correct' | 'retry' | null>(null);
  const [done, setDone] = useState(false);
  const [catchLevel, setCatchLevel] = useState(1);
  const [colorChoice, setColorChoice] = useState('ungu');
  const [matchPicture, setMatchPicture] = useState('');
  const [writingAttempt, setWritingAttempt] = useState<{ target: string; score: number; strokes: number[][][] } | null>(null);
  const target = game.kind === 'syllable' ? 'BUKU' : game.kind === 'sentence' ? 'IBU MEMASAK' : game.kind === 'missing' ? 'BOLA' : game.kind === 'build' ? 'BOLA' : game.kind === 'trace' ? 'A' : game.kind === 'draw' ? 'B' : game.kind === 'wordwrite' ? 'SAPI' : game.kind === 'catch' ? 'B' : game.kind === 'find' ? 'A' : 'BOLA';
  const catchTargets = ['A', 'B', 'M'];
  const activeTarget = game.kind === 'catch' ? catchTargets[catchLevel - 1] : target;
  const options = game.kind === 'listen' ? ['📘 BUKU','⚽ BOLA','👕 BAJU'] : game.kind === 'match' ? ['📘 BUKU','⚽ BOLA','🍚 NASI'] : game.kind === 'find' ? ['M','A','B','S','O','D'] : game.kind === 'catch' ? (catchLevel === 1 ? ['A','I','U','B','M','S'] : catchLevel === 2 ? ['B','D','P','M','S','A'] : ['M','N','W','B','A','S']) : game.kind === 'missing' ? ['O','P','K','M'] : game.kind === 'build' ? ['B','O','L','A','E','U'] : game.kind === 'syllable' ? ['BU','KU','BO','LA'] : game.kind === 'sentence' ? ['MEMASAK','IBU','SUSU','ADIK'] : ['merah','biru','kuning','ungu'];
  const skill: SkillKey = game.pillar === 'tulis' ? (game.kind === 'wordwrite' ? 'writeWords' : game.kind === 'trace' || game.kind === 'draw' ? 'writeLetters' : 'motor') : game.kind === 'syllable' ? 'syllables' : game.kind === 'listen' || game.kind === 'find' || game.kind === 'catch' ? 'letters' : game.kind === 'sentence' ? 'sentences' : 'words';
  const instruction = game.kind === 'catch' ? `Tangkap huruf ${activeTarget} di antara teman-temannya. Tingkat ${catchLevel} dari 3.` : game.kind === 'listen' ? 'Dengarkan kata BOLA, lalu pilih gambar yang cocok.' : game.kind === 'find' ? 'Piko mencari huruf A. Sentuh huruf A, ya!' : game.kind === 'match' ? 'Temukan gambar yang cocok dengan kata BOLA.' : game.kind === 'syllable' ? 'Susun BU lalu KU untuk membentuk BUKU.' : game.kind === 'build' ? 'Pilih huruf berurutan untuk membentuk BOLA.' : game.kind === 'missing' ? 'Kata ini B_LA. Huruf apa yang hilang?' : game.kind === 'sentence' ? 'Susun kata IBU lalu MEMASAK.' : game.kind === 'trace' ? 'Ikuti jejak huruf A dengan jarimu.' : game.kind === 'draw' ? 'Coba buat bentuk huruf B dengan jarimu.' : game.kind === 'wordwrite' ? 'Tulis huruf awal dari kata SAPI. Mulai dengan huruf S.' : 'Pilih warna kesukaanmu untuk menghias huruf!';
  const isOrder = game.kind === 'build' || game.kind === 'syllable' || game.kind === 'sentence';
  function check(value?: string) {
    const next = value ? [...selected, value] : selected;
    setSelected(next);
    let correct = false;
    if (game.kind === 'listen') correct = value === '⚽ BOLA';
    else if (game.kind === 'match') correct = matchPicture === '⚽' && value === 'BOLA';
    else if (game.kind === 'find' || game.kind === 'catch') correct = value === activeTarget;
    else if (game.kind === 'missing') correct = value === 'O';
    else if (game.kind === 'build') correct = next.join('') === 'BOLA' && next.length === 4;
    else if (game.kind === 'syllable') correct = next.join('-') === 'BU-KU' && next.length === 2;
    else if (game.kind === 'sentence') correct = next.join(' ') === 'IBU MEMASAK' && next.length === 2;
    else if (game.kind === 'color') { setColorChoice(value || 'ungu'); correct = Boolean(value); }
    if (correct) {
      setFeedback('correct');
      if (game.kind === 'catch') {
        window.setTimeout(() => {
          if (catchLevel >= 3) setDone(true);
          else { setCatchLevel((level) => level + 1); setSelected([]); setFeedback(null); }
        }, 750);
      } else window.setTimeout(() => setDone(true), 750);
    }
    else if (!isOrder && game.kind !== 'color') setFeedback('retry');
    else if (isOrder && next.length >= (game.kind === 'sentence' ? 2 : game.kind === 'syllable' ? 2 : 4)) { setFeedback('retry'); setSelected([]); }
    else setFeedback(null);
  }
  function choose(value: string) {
    if (feedback === 'correct' || done) return;
    setFeedback(null);
    if (isOrder) check(value); else check(value);
  }
  const writingGame = game.kind === 'trace' || game.kind === 'draw' || game.kind === 'wordwrite';
  return <div className="modal-backdrop game-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><div className="game-modal" role="dialog" aria-modal="true" aria-label={game.title}>
    <div className="game-modal-head"><div className="game-modal-title"><IconTile emoji={game.emoji} color={game.color}/><div><span className="eyebrow">MISI SERU</span><b>{game.title}</b></div></div><button className="modal-close" onClick={onClose} aria-label="Tutup permainan"><X size={20}/></button></div>
    <div className="game-progress-line"><span style={{ width: done ? '100%' : game.kind === 'catch' ? `${Math.round(((catchLevel - 1 + (feedback === 'correct' ? 1 : 0)) / 3) * 100)}%` : feedback === 'correct' ? '80%' : '38%' }}/></div>
    {!done ? <><div className="game-instruction"><span className="piko-mini">🐻</span><div><b>{instruction}</b><button onClick={() => speak(instruction)}><Volume2 size={15}/> Dengarkan</button></div></div>
      {game.kind === 'catch' && <div className="catch-level-indicator" role="status">TINGKAT {catchLevel} / 3</div>}
      {writingGame ? (
        <div className="game-writing">
          <WritingCanvas target={game.kind === 'wordwrite' ? 'S' : target} onComplete={(attempt) => {
            setWritingAttempt(attempt);
            if (attempt.score >= 12) { setFeedback('correct'); setTimeout(() => setDone(true), 500); }
            else setFeedback('retry');
          }}/>
        </div>
      ) : game.kind === 'color' ? (
        <div className="game-choice-grid colors-choice">
          {options.map((value) => <button key={value} className={colorChoice === value ? 'chosen' : ''} onClick={() => choose(value)}>
            <span style={{ background: ({ merah: '#f28b7a', biru: '#79b5ee', kuning: '#f4cc64', ungu: '#9883ec' } as Record<string, string>)[value] }}/>{value}
          </button>)}
        </div>
      ) : game.kind === 'match' ? (
        <div className="pair-match-area">
          <div><span className="eyebrow">1 · PILIH GAMBAR</span><div className="pair-images">
            {['⚽', '📘', '🍚'].map((emoji) => <button key={emoji} className={matchPicture === emoji ? 'chosen' : ''} onClick={() => { setMatchPicture(emoji); setFeedback(null); }} aria-label={`Pilih gambar ${emoji}`}>{emoji}</button>)}
          </div></div>
          <div><span className="eyebrow">2 · PASANGKAN KATANYA</span><div className="pair-words">
            {['BOLA', 'BUKU', 'NASI'].map((word) => <button key={word} onClick={() => choose(word)} disabled={feedback === 'correct'}>{word}</button>)}
          </div></div>
        </div>
      ) : (
        <div className={`game-choice-grid ${isOrder ? 'order-choices' : ''}`}>
          {options.map((value, index) => <button key={`${value}-${index}`} className={`${selected.includes(value) ? 'chosen' : ''} ${feedback === 'retry' && value === '⚽ BOLA' ? 'hint-pulse' : ''}`} onClick={() => choose(value)} disabled={!isOrder && feedback === 'correct'}>
            {game.kind === 'build' || game.kind === 'find' || game.kind === 'catch' || game.kind === 'syllable' || game.kind === 'sentence' ? <b>{value}</b> : <span>{value}</span>}
          </button>)}
        </div>
      )}
      {feedback === 'retry' && <div className="game-feedback retry"><span>💛</span> Hampir benar! Coba lagi, ya.</div>}
      {feedback === 'correct' && <div className="game-feedback success"><span>🎉</span> Hebat! Kamu berhasil!</div>}
      {isOrder && selected.length > 0 && <button className="reset-selection" onClick={() => { setSelected([]); setFeedback(null); }}><RotateCcw size={14}/> Ulang susunan</button>}
      <div className="game-modal-foot"><span>🌟 Tidak ada jawaban yang mengurangi bintang.</span><button onClick={() => { setSelected([]); setFeedback(null); speak(instruction); }}><RotateCcw size={15}/> Ulangi</button></div>
    </> : <div className="game-complete"><div className="complete-burst">🎉</div><span className="eyebrow">MISI SELESAI</span><h2>Kamu hebat!</h2><p>Piko bangga dengan usahamu. Satu langkah lagi menuju petualangan baru!</p><div className="earned-star">⭐ <b>+1 bintang</b></div><button className="primary-button" onClick={() => onComplete(skill, game.pillar === 'tulis' ? (writingAttempt?.score || 0) : 62, writingAttempt || undefined)}>Simpan hasil & lanjut <ArrowRight size={17}/></button></div>}
  </div></div>;
}

function StoryModal({ story, page, setPage, answer, setAnswer, onClose, onComplete }: { story: typeof stories[number]; page: number; setPage: (value: number) => void; answer: string; setAnswer: (value: string) => void; onClose: () => void; onComplete: () => void }) {
  const [showQuestion, setShowQuestion] = useState(false);
  const [answerFeedback, setAnswerFeedback] = useState('');
  const last = page === story.pages.length - 1;
  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><div className="story-modal" role="dialog" aria-modal="true" aria-label={story.title}><div className="story-modal-head"><span>📖 {story.title}</span><button className="modal-close" onClick={onClose} aria-label="Tutup cerita"><X size={20}/></button></div><div className="story-page-art"><span>{story.emoji}</span><i>🌼</i><b>✦</b></div><div className="story-page-copy"><span className="eyebrow">HALAMAN {page + 1} DARI {story.pages.length}</span><h2>{story.pages[page]}</h2><button className="story-audio" onClick={() => speak(story.pages[page])}><Volume2 size={16}/> Dengarkan kalimat</button></div><div className="story-page-dots">{story.pages.map((_, index) => <span key={index} className={index === page ? 'active' : ''}/>)}</div>{showQuestion ? <div className="story-question"><b>{story.question}</b><div>{story.answers.map((item) => <button key={item} className={answer === item ? 'selected' : ''} onClick={() => setAnswer(item)}>{item}</button>)}</div><button className="primary-button" disabled={!answer} onClick={() => answer === story.correct ? onComplete() : setAnswerFeedback('Belum tepat. Coba ingat lagi cerita tadi, ya!')}>{answer === story.correct ? 'Selesai membaca' : 'Periksa jawaban'} <ArrowRight size={16}/></button>{answerFeedback && <small>{answerFeedback}</small>}</div> : <div className="story-modal-foot"><button className="outline-button" disabled={page === 0} onClick={() => setPage(page - 1)}><ArrowLeft size={15}/> Sebelumnya</button><button className="primary-button" onClick={() => last ? setShowQuestion(true) : setPage(page + 1)}>{last ? 'Jawab pertanyaan' : 'Lanjut cerita'} <ArrowRight size={15}/></button></div>}</div></div>;
}

export default App;
