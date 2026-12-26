import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { createAuthMiddleware } from '../middleware/auth.middleware.js';
import { getPrismaClient } from '../services/database.service.js';
import { DatabaseUnavailableError, type SessionStore } from '../services/identity.repository.js';
import type { PrismaSettingsAndReportsRepository } from '../services/reports.repository.js';
import {
  decryptBackupPayload,
  encryptBackupPayload,
  type EncryptedBackupEnvelope,
} from '../utils/backup-crypto.js';

const execFileAsync = promisify(execFile);

function resolvePgDumpBinary(): string | null {
  const candidates = [
    'C:\\Program Files\\PostgreSQL\\18\\bin\\pg_dump.exe',
    'C:\\Program Files\\PostgreSQL\\17\\bin\\pg_dump.exe',
    'C:\\Program Files\\PostgreSQL\\16\\bin\\pg_dump.exe',
    'pg_dump',
  ];
  for (const candidate of candidates) {
    if (candidate === 'pg_dump' || fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function resolvePsqlBinary(): string | null {
  const candidates = [
    'C:\\Program Files\\PostgreSQL\\18\\bin\\psql.exe',
    'C:\\Program Files\\PostgreSQL\\17\\bin\\psql.exe',
    'C:\\Program Files\\PostgreSQL\\16\\bin\\psql.exe',
    'psql',
  ];
  for (const candidate of candidates) {
    if (candidate === 'psql' || fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

const restoreBackupSchema = z.object({
  filePath: z.string().trim().min(3, 'مسار ملف النسخة الاحتياطية مطلوب'),
  passphrase: z.string().min(6, 'كلمة مرور التشفير يجب أن تكون 6 أحرف أو أرقام على الأقل'),
});

const updateSettingsSchema = z.object({
  shopNameAr: z.string().trim().min(2).max(160).optional(),
  shopSubtitleAr: z.string().trim().max(240).nullable().optional(),
  shopNameEn: z.string().trim().max(160).nullable().optional(),
  addressAr: z.string().trim().max(300).nullable().optional(),
  phonePrimary: z.string().trim().max(40).nullable().optional(),
  phoneSecondary: z.string().trim().max(40).nullable().optional(),
  receiptFooterAr: z.string().trim().max(1000).nullable().optional(),
  maintenanceTermsAr: z.string().trim().max(1000).nullable().optional(),
  thermalPrinterName: z.string().trim().max(200).nullable().optional(),
  thermalWidthMm: z.number().int().min(58).max(80).optional(),
  backupDirectory: z.string().trim().max(500).nullable().optional(),
  backupRetentionDays: z.number().int().min(7).max(365).optional(),
  dailyBackupEnabled: z.boolean().optional(),
  autoLockMinutes: z.number().int().min(1).max(120).optional(),
});

const backupNowSchema = z.object({
  passphrase: z.string().min(6, 'كلمة مرور النسخ الاحتياطي يجب أن تكون 6 أحرف أو أرقام على الأقل'),
  targetDirectory: z.string().trim().max(500).optional().nullable(),
});

export function createSettingsRouter(
  repo: PrismaSettingsAndReportsRepository,
  sessions: SessionStore,
): Router {
  const router = Router();
  const { requireAuth, requireRole } = createAuthMiddleware(sessions);

  router.use(requireAuth());

  router.get('/dashboard-summary', async (_req, res) => {
    try {
      const summary = await repo.getLiveDashboardSummary();
      res.status(200).json({ summary });
    } catch (error) {
      if (error instanceof DatabaseUnavailableError) {
        res.status(503).json({
          code: 'DATABASE_UNAVAILABLE',
          messageAr: 'قاعدة البيانات المحلية غير متصلة حالياً',
        });
        return;
      }
      res.status(500).json({ code: 'INTERNAL_ERROR', messageAr: 'تعذر تحميل ملخص لوحة التحكم' });
    }
  });

  router.get('/', requireRole('OWNER'), async (_req, res) => {
    try {
      const settings = await repo.getShopSettings();
      res.status(200).json({ settings });
    } catch (error) {
      if (error instanceof DatabaseUnavailableError) {
        res.status(503).json({
          code: 'DATABASE_UNAVAILABLE',
          messageAr: 'قاعدة البيانات المحلية غير متصلة حالياً',
        });
        return;
      }
      res.status(500).json({ code: 'INTERNAL_ERROR', messageAr: 'تعذر تحميل إعدادات المحل' });
    }
  });

  router.put('/', requireRole('OWNER'), async (req, res) => {
    const parsed = updateSettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        code: 'VALIDATION_ERROR',
        messageAr: parsed.error.issues[0]?.message ?? 'بيانات الإعدادات غير صحيحة',
      });
      return;
    }
    try {
      const settings = await repo.updateShopSettings(parsed.data);
      res.status(200).json({ settings, messageAr: 'تم حفظ إعدادات المحل بنجاح' });
    } catch (error) {
      if (error instanceof DatabaseUnavailableError) {
        res.status(503).json({
          code: 'DATABASE_UNAVAILABLE',
          messageAr: 'قاعدة البيانات المحلية غير متصلة حالياً',
        });
        return;
      }
      res.status(500).json({ code: 'INTERNAL_ERROR', messageAr: 'تعذر حفظ إعدادات المحل' });
    }
  });

  router.get('/backups', requireRole('OWNER'), async (_req, res) => {
    try {
      const prisma = getPrismaClient();
      if (!prisma) {
        throw new DatabaseUnavailableError();
      }
      const rows = await prisma.backupRecord.findMany({
        orderBy: { createdAt: 'desc' },
        take: 30,
      });
      res.status(200).json({
        backups: rows.map((r) => ({
          id: r.id,
          fileName: r.fileName,
          filePath: r.filePath,
          backupType: r.backupType,
          sizeBytes: Number(r.sizeBytes),
          sha256Checksum: r.sha256Checksum,
          createdAt: r.createdAt.toISOString(),
        })),
      });
    } catch (error) {
      if (error instanceof DatabaseUnavailableError) {
        res.status(503).json({
          code: 'DATABASE_UNAVAILABLE',
          messageAr: 'قاعدة البيانات المحلية غير متصلة حالياً',
        });
        return;
      }
      res
        .status(500)
        .json({ code: 'INTERNAL_ERROR', messageAr: 'تعذر تحميل سجل النسخ الاحتياطية' });
    }
  });

  router.post('/backup-now', requireRole('OWNER'), async (req, res) => {
    const parsed = backupNowSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        code: 'VALIDATION_ERROR',
        messageAr: parsed.error.issues[0]?.message ?? 'كلمة مرور النسخ الاحتياطي مطلوبة',
      });
      return;
    }

    const pgDumpBin = resolvePgDumpBinary();
    if (!pgDumpBin || !env.DATABASE_URL) {
      res.status(503).json({
        code: 'PG_DUMP_UNAVAILABLE',
        messageAr: 'أداة pg_dump أو رابط قاعدة البيانات غير متاحين على هذا الجهاز',
      });
      return;
    }

    try {
      const cleanDbUrl = env.DATABASE_URL.replace(/\?schema=public(&|$)/i, (_m, tail) =>
        tail ? '?' : '',
      );
      const { stdout } = await execFileAsync(
        pgDumpBin,
        ['--clean', '--if-exists', '--no-owner', '--no-privileges', '--dbname', cleanDbUrl],
        { maxBuffer: 64 * 1024 * 1024 },
      );

      const envelope = encryptBackupPayload(Buffer.from(stdout, 'utf8'), parsed.data.passphrase, {
        schemaVersion: '0.2.0-phase02',
        appVersion: '0.1.0',
      });
      const serialized = Buffer.from(JSON.stringify(envelope, null, 2), 'utf8');

      const savedSettings = await repo.getShopSettings().catch(() => null);
      const requestedDir =
        parsed.data.targetDirectory?.trim() || savedSettings?.backupDirectory?.trim() || '';
      const defaultDesktopDir = path.join(os.homedir(), 'Desktop', 'ModernStore-Backups');
      const backupsDir = requestedDir ? path.resolve(requestedDir) : defaultDesktopDir;
      fs.mkdirSync(backupsDir, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const fileName = `modern-store-backup-${stamp}.msebkp`;
      const filePath = path.join(backupsDir, fileName);
      fs.writeFileSync(filePath, serialized);

      const prisma = getPrismaClient();
      if (prisma) {
        await prisma.backupRecord.create({
          data: {
            fileName,
            filePath,
            backupType: 'MANUAL_ENCRYPTED',
            sizeBytes: BigInt(serialized.length),
            sha256Checksum: envelope.plaintextSha256,
            schemaVersion: envelope.schemaVersion,
            appVersion: envelope.appVersion,
            isEncrypted: true,
          },
        });

        // OD-07 retention policy: keep last N manual copies (default 30); never prune PRE_UPGRADE / PRE_RESTORE_SAFETY
        const keepCount = savedSettings?.backupRetentionDays ?? 30;
        const manualRows = await prisma.backupRecord.findMany({
          where: { backupType: 'MANUAL_ENCRYPTED' },
          orderBy: { createdAt: 'desc' },
          skip: keepCount,
        });
        for (const old of manualRows) {
          if (fs.existsSync(old.filePath)) {
            try {
              fs.unlinkSync(old.filePath);
            } catch {
              // ignore locked files
            }
          }
          await prisma.backupRecord.delete({ where: { id: old.id } });
        }
      }

      res.status(201).json({
        messageAr: 'تم إنشاء النسخة الاحتياطية المشفّرة بنجاح',
        backup: {
          fileName,
          filePath,
          sizeBytes: serialized.length,
          sha256Checksum: envelope.plaintextSha256,
          createdAt: envelope.createdAtUtc,
        },
      });
    } catch {
      res.status(500).json({
        code: 'BACKUP_FAILED',
        messageAr: 'تعذر إنشاء النسخة الاحتياطية المشفّرة — تأكد من تشغيل PostgreSQL',
      });
    }
  });

  router.post('/restore-backup', requireRole('OWNER'), async (req, res) => {
    const parsed = restoreBackupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        code: 'VALIDATION_ERROR',
        messageAr: parsed.error.issues[0]?.message ?? 'بيانات الاستعادة غير مكتملة',
      });
      return;
    }

    const { filePath, passphrase } = parsed.data;
    if (!fs.existsSync(filePath)) {
      res.status(404).json({
        code: 'BACKUP_FILE_NOT_FOUND',
        messageAr: 'ملف النسخة الاحتياطية غير موجود على هذا المسار',
      });
      return;
    }

    const psqlBin = resolvePsqlBinary();
    const pgDumpBin = resolvePgDumpBinary();
    if (!psqlBin || !pgDumpBin || !env.DATABASE_URL) {
      res.status(503).json({
        code: 'PG_TOOLS_UNAVAILABLE',
        messageAr: 'أدوات PostgreSQL (pg_dump / psql) غير متوفرة للاستعادة',
      });
      return;
    }

    let decryptedSql: Buffer;
    try {
      const rawEnvelope = JSON.parse(fs.readFileSync(filePath, 'utf8')) as EncryptedBackupEnvelope;
      decryptedSql = decryptBackupPayload(rawEnvelope, passphrase);
    } catch {
      res.status(400).json({
        code: 'DECRYPT_FAILED',
        messageAr: 'كلمة مرور التشفير غير صحيحة أو ملف النسخة الاحتياطية تالف',
      });
      return;
    }

    const cleanDbUrl = env.DATABASE_URL.replace(/\?schema=public(&|$)/i, (_m, tail) =>
      tail ? '?' : '',
    );
    const tempSqlPath = path.join(os.tmpdir(), `modern-store-restore-${Date.now()}.sql`);

    try {
      // FR-BKP-02: Automatic pre-restore safety snapshot before overwriting database
      const { stdout: safetyDump } = await execFileAsync(
        pgDumpBin,
        ['--clean', '--if-exists', '--no-owner', '--no-privileges', '--dbname', cleanDbUrl],
        { maxBuffer: 64 * 1024 * 1024 },
      );
      const safetyEnvelope = encryptBackupPayload(Buffer.from(safetyDump, 'utf8'), passphrase, {
        schemaVersion: '0.2.0-phase02',
        appVersion: '0.1.0',
      });
      const safetyDir = path.join(os.homedir(), 'Desktop', 'ModernStore-Backups');
      fs.mkdirSync(safetyDir, { recursive: true });
      const safetyName = `safety-pre-restore-${new Date().toISOString().replace(/[:.]/g, '-')}.msebkp`;
      const safetyPath = path.join(safetyDir, safetyName);
      const safetyBytes = Buffer.from(JSON.stringify(safetyEnvelope, null, 2), 'utf8');
      fs.writeFileSync(safetyPath, safetyBytes);

      const prisma = getPrismaClient();
      if (prisma) {
        await prisma.backupRecord.create({
          data: {
            fileName: safetyName,
            filePath: safetyPath,
            backupType: 'PRE_RESTORE_SAFETY',
            sizeBytes: BigInt(safetyBytes.length),
            sha256Checksum: safetyEnvelope.plaintextSha256,
            schemaVersion: safetyEnvelope.schemaVersion,
            appVersion: safetyEnvelope.appVersion,
            isEncrypted: true,
          },
        });
      }

      fs.writeFileSync(tempSqlPath, decryptedSql);
      await execFileAsync(psqlBin, [
        '--single-transaction',
        '--set=ON_ERROR_STOP=1',
        '--dbname',
        cleanDbUrl,
        '-f',
        tempSqlPath,
      ]);

      res.status(200).json({
        messageAr: 'تمت استعادة النسخة الاحتياطية بنجاح (وتم حفظ نسخة أمان تلقائية قبل الاستعادة)',
        safetyBackupPath: safetyPath,
      });
    } catch {
      res.status(500).json({
        code: 'RESTORE_FAILED',
        messageAr: 'تعذر إتمام استعادة قاعدة البيانات — تم الحفاظ على نسخة الأمان التلقائية',
      });
    } finally {
      if (fs.existsSync(tempSqlPath)) {
        try {
          fs.unlinkSync(tempSqlPath);
        } catch {
          // ignore cleanup errors
        }
      }
    }
  });

  return router;
}
