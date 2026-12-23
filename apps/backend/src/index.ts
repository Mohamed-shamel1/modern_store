import { APP_METADATA } from '@modern-store/shared-config';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { ensureRuntimeStorageDirectories } from './services/storage.service.js';

const storage = ensureRuntimeStorageDirectories();
const app = createApp();

app.listen(env.API_PORT, env.API_HOST, () => {
  console.info(
    `[${APP_METADATA.brandNameEn}] Local backend listening on http://${env.API_HOST}:${env.API_PORT}${APP_METADATA.apiBasePath}`,
  );
  console.info(`[${APP_METADATA.brandNameEn}] Runtime storage directory: ${storage.rootDir}`);
});
