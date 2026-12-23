/**
 * Copies locally bundled Cairo font files and SIL Open Font License (OFL 1.1)
 * from node_modules/@fontsource/cairo into:
 *   1. assets/fonts/cairo/ (canonical font archive & license)
 *   2. apps/frontend/public/fonts/cairo/ (offline static access for HTML/thermal print templates)
 *
 * Ensures zero runtime CDN dependencies for Arabic/Latin typography.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');
const fontsourceDir = path.join(repoRoot, 'node_modules', '@fontsource', 'cairo');
const fontFilesDir = path.join(fontsourceDir, 'files');

const targets = [
  path.join(repoRoot, 'assets', 'fonts', 'cairo'),
  path.join(repoRoot, 'apps', 'frontend', 'public', 'fonts', 'cairo'),
];

if (!fs.existsSync(fontFilesDir)) {
  console.error('[sync-fonts] @fontsource/cairo not found. Run npm install first.');
  process.exit(1);
}

const wantedWeights = ['400', '500', '600', '700'];
const copiedFiles = [];

for (const targetDir of targets) {
  fs.mkdirSync(targetDir, { recursive: true });

  const licenseSrc = path.join(fontsourceDir, 'LICENSE');
  if (fs.existsSync(licenseSrc)) {
    fs.copyFileSync(licenseSrc, path.join(targetDir, 'OFL-LICENSE.txt'));
  }

  for (const file of fs.readdirSync(fontFilesDir)) {
    const isArabicOrLatin = file.includes('arabic') || file.includes('latin-');
    const matchesWeight = wantedWeights.some((w) => file.includes(`-${w}-normal`));
    const isWoff2 = file.endsWith('.woff2');

    if (isArabicOrLatin && matchesWeight && isWoff2) {
      fs.copyFileSync(path.join(fontFilesDir, file), path.join(targetDir, file));
      if (targetDir.includes(path.join('assets', 'fonts'))) {
        copiedFiles.push(file);
      }
    }
  }
}

console.info(
  `[sync-fonts] Synced ${copiedFiles.length} Cairo WOFF2 font files + OFL-LICENSE.txt offline.`,
);
