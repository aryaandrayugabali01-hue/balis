# BALIS D1 migrations

## Managed schema

| File | Managed objects |
|---|---|
| `0001_init.sql` | 33 application tables, 9 named indexes, starter curriculum rows |
| `0002_static_assets.sql` | `static_assets` archive table used by the legacy Pages asset mechanism |

The 33 tables in `0001_init.sql` are: `users`, `parent_accounts`, `auth_sessions`, `child_profiles`, `content_categories`, `learning_levels`, `lessons`, `lesson_steps`, `letters`, `syllables`, `vocabulary`, `sentences`, `stories`, `story_questions`, `games`, `game_questions`, `media_assets`, `writing_templates`, `writing_strokes`, `writing_exercises`, `writing_attempts`, `drawing_activities`, `learning_progress`, `reading_progress`, `writing_progress`, `question_attempts`, `learning_sessions`, `rewards`, `child_rewards`, `subscriptions`, `payment_transactions`, `app_settings`, and `admin_activity_logs`.

The 9 named indexes are: `idx_sessions_user`, `idx_sessions_expiry`, `idx_children_parent`, `idx_lessons_pillar_level`, `idx_lessons_status`, `idx_writing_attempts_child`, `idx_question_attempts_child`, `idx_subscriptions_user`, and `idx_admin_logs_created`.

## Foreign-key relationships

| Child column | Parent column | Delete rule |
|---|---|---|
| parent_accounts.user_id | users.id | CASCADE |
| auth_sessions.user_id | users.id | CASCADE |
| child_profiles.parent_user_id | users.id | CASCADE |
| lessons.category_id | content_categories.id | SET NULL |
| lessons.level_id | learning_levels.id | SET NULL |
| lesson_steps.lesson_id | lessons.id | CASCADE |
| story_questions.story_id | stories.id | CASCADE |
| game_questions.game_id | games.id | CASCADE |
| writing_strokes.template_id | writing_templates.id | CASCADE |
| writing_exercises.lesson_id | lessons.id | SET NULL |
| writing_exercises.template_id | writing_templates.id | SET NULL |
| writing_attempts.child_id | child_profiles.id | CASCADE |
| writing_attempts.exercise_id | writing_exercises.id | SET NULL |
| learning_progress.child_id | child_profiles.id | CASCADE |
| reading_progress.child_id | child_profiles.id | CASCADE |
| writing_progress.child_id | child_profiles.id | CASCADE |
| question_attempts.child_id | child_profiles.id | CASCADE |
| question_attempts.game_id | games.id | SET NULL |
| learning_sessions.child_id | child_profiles.id | CASCADE |
| child_rewards.child_id | child_profiles.id | CASCADE |
| child_rewards.reward_id | rewards.id | CASCADE |
| subscriptions.user_id | users.id | CASCADE |
| payment_transactions.user_id | users.id | CASCADE |
| payment_transactions.subscription_id | subscriptions.id | SET NULL |
| admin_activity_logs.admin_user_id | users.id | SET NULL |

`static_assets` uses composite primary key (`path`, `chunk_index`) and has no foreign key. The schema is four non-null columns: `path TEXT`, `chunk_index INTEGER`, `chunk_data TEXT`, `mime_type TEXT`.

## Production baseline adoption

Production was inspected on 31 December 2026. It contained the 33 core tables, `static_assets`, the 9 named indexes and `app_settings.static_assets_loaded=1`; it did not contain `d1_migrations`. Cloudflare's internal `_cf_KV` table is not part of the app schema.

Do not replay `0001_init.sql` on that database: its CREATE TABLE statements and starter seed rows would collide with existing objects. The release pipeline must:
1. Download and verify a complete D1 SQL export (size, SHA-256 and schema statements).
2. Compare `sqlite_master` table and index definitions in production against a freshly migrated staging DB, excluding only Cloudflare's internal `_cf_KV` and Wrangler's `d1_migrations` table.
3. Only when the schema matches and there is no ledger, create the standard Wrangler ledger and record `0001_init.sql` as the baseline.
4. Apply only `0002_static_assets.sql` with Wrangler.
5. Smoke-test the live API.

The one-time baseline SQL is documented in `ops/adopt-existing-production-baseline.sql` and is deliberately outside `migrations/`. The `static_assets_loaded` setting is historical application data, not a migration marker.

## Environment rules

- Local CI: apply migrations against local D1 state only.
- Pages preview: bind `DB` to `balis-staging-db`.
- Production: preserve the existing D1 binding and data; run baseline adoption only after backup integrity and schema compatibility pass.
- No reset, destructive import, drop, or restore is part of this migration plan.
