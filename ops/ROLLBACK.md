# BALIS code rollback

Rollback restores application code and Pages assets only. It does not restore, reset, or delete D1 data.

## Preferred path

1. Find the last healthy production release artifact in GitHub Actions. The retained artifact is named balis-pages-client-<commit-sha>; the matching release-record artifact includes the Pages deployment ID and commit SHA.
2. Download that exact client artifact from the corresponding successful run into dist/client/. Confirm index.html and _worker.js exist before deployment.
3. Deploy that exact artifact to the production Pages branch:

```sh
npx wrangler pages deploy dist/client \
  --project-name balis \
  --branch main \
  --commit-hash <KNOWN_GOOD_COMMIT_SHA> \
  --commit-message "BALIS code rollback to <KNOWN_GOOD_COMMIT_SHA>"
```

4. Run node scripts/smoke-api.mjs https://balis.pages.dev and verify landing page, BACA, TULIS and games on Android.

## Database boundary

- Never use D1 Time Travel restore as part of a code rollback.
- Keep forward migrations additive and backward-compatible wherever possible.
- If a released code version is incompatible with an applied schema, ship a forward-compatible fix or a separately reviewed migration. A code rollback does not roll back schema.
- Preserve the production D1 binding, rows, sessions, content and asset archive.
