import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';
import { APP_METADATA } from '@modern-store/shared-config';

dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_HOST: z.string().default(APP_METADATA.defaultApiHost),
  API_PORT: z.coerce.number().int().positive().default(APP_METADATA.defaultApiPort),
  CORS_ORIGIN: z.string().default('http://127.0.0.1:5173'),
  DATABASE_URL: z.string().optional(),
  ERP_RUNTIME_DATA_DIR: z.string().optional(),
  APP_TIMEZONE: z.string().default(APP_METADATA.defaultTimezone),
  DEFAULT_CURRENCY: z.string().default(APP_METADATA.defaultCurrency),
});

export type BackendEnv = z.infer<typeof envSchema>;

export const env: BackendEnv = envSchema.parse(process.env);
