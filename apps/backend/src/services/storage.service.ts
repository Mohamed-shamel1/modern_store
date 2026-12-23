import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { env } from '../config/env.js';

export const RUNTIME_SUBDIRECTORIES = [
  'product-images',
  'customer-devices',
  'maintenance-attachments',
  'generated-documents',
  'settings',
  'logs',
  'backups',
] as const;

export type RuntimeSubdirectory = (typeof RUNTIME_SUBDIRECTORIES)[number];

/**
 * Resolves the persistent runtime data directory outside installed application files.
 * - Production Windows default: %LOCALAPPDATA%\ModernStoreERP\runtime-data
 * - Development default: <repo-root>/runtime-data (git-ignored)
 */
export function resolveRuntimeDataRoot(): string {
  if (env.ERP_RUNTIME_DATA_DIR && env.ERP_RUNTIME_DATA_DIR.trim().length > 0) {
    return path.resolve(env.ERP_RUNTIME_DATA_DIR);
  }

  if (env.NODE_ENV === 'production') {
    const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    return path.join(localAppData, 'ModernStoreERP', 'runtime-data');
  }

  return path.resolve(process.cwd(), 'runtime-data');
}

export function ensureRuntimeStorageDirectories(): {
  rootDir: string;
  ready: boolean;
} {
  const rootDir = resolveRuntimeDataRoot();
  fs.mkdirSync(rootDir, { recursive: true });
  for (const sub of RUNTIME_SUBDIRECTORIES) {
    fs.mkdirSync(path.join(rootDir, sub), { recursive: true });
  }
  return { rootDir, ready: true };
}
