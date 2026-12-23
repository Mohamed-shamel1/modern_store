import { Router } from 'express';
import type { SystemHealthResponse } from '@modern-store/shared-types';
import { probeDatabaseHealth } from '../services/database.service.js';
import { ensureRuntimeStorageDirectories } from '../services/storage.service.js';

export const healthRouter = Router();

healthRouter.get('/health', async (_req, res) => {
  const dbHealth = await probeDatabaseHealth();

  let storageReady = false;
  try {
    const storage = ensureRuntimeStorageDirectories();
    storageReady = storage.ready;
  } catch {
    storageReady = false;
  }

  const payload: SystemHealthResponse = {
    status: dbHealth.status === 'connected' && storageReady ? 'ok' : 'degraded',
    service: 'modern-store-erp-backend',
    version: '0.1.0',
    phase: 'Phase 12 — Encrypted Backup, Restore & Settings',
    offlineFirst: true,
    locale: 'ar-EG',
    timezone: 'Africa/Cairo',
    currency: 'EGP',
    timestampUtc: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    database: {
      provider: 'postgresql',
      status: dbHealth.status,
      latencyMs: dbHealth.latencyMs,
      messageAr: dbHealth.messageAr,
    },
    storage: {
      runtimeDirConfigured: storageReady,
      messageAr: storageReady
        ? 'مجلدات التخزين المحلي جاهزة ومنفصلة عن ملفات البرنامج'
        : 'تعذر تجهيز مجلدات التخزين المحلي',
    },
  };

  res.status(200).json(payload);
});
