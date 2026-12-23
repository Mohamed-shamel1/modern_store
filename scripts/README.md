# Operational Scripts (`scripts/`)

- `development/sync-fonts.mjs` — Copies bundled Cairo `.woff2` font files and `OFL-LICENSE.txt` into `assets/fonts/cairo/` and `apps/frontend/public/fonts/cairo/`.
- `installation/` — Windows service setup, first-run directory initialization, and NSIS pre-flight checks (Phase 12).
- `migration/` — Pre-upgrade backup verification and `prisma migrate deploy` runner (Phase 02 & Phase 12).
- `backup/` — Encrypted full archive (PostgreSQL dump + runtime images/attachments + manifest checksums) scripts (Phase 12).
- `restore/` — Integrity check, pre-restore snapshot, and clean restoration scripts (Phase 12).
