import { PrismaClient } from '@prisma/client';
import type { DatabaseHealthState } from '@modern-store/shared-types';
import { env } from '../config/env.js';

let prismaInstance: PrismaClient | null = null;

export function getPrismaClient(): PrismaClient | null {
  if (!env.DATABASE_URL || env.DATABASE_URL.trim().length === 0) {
    return null;
  }
  if (!prismaInstance) {
    prismaInstance = new PrismaClient({
      log: env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
    });
  }
  return prismaInstance;
}

export async function probeDatabaseHealth(timeoutMs = 1500): Promise<{
  status: DatabaseHealthState;
  latencyMs: number | null;
  messageAr: string;
}> {
  if (!env.DATABASE_URL || env.DATABASE_URL.trim().length === 0) {
    return {
      status: 'unconfigured',
      latencyMs: null,
      messageAr: 'لم يتم ضبط رابط قاعدة البيانات المحلية (DATABASE_URL) بعد',
    };
  }

  const client = getPrismaClient();
  if (!client) {
    return {
      status: 'unconfigured',
      latencyMs: null,
      messageAr: 'عميل قاعدة البيانات غير مهيأ',
    };
  }

  const startedAt = Date.now();
  try {
    await Promise.race([
      client.$queryRaw`SELECT 1`,
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('DB_HEALTH_TIMEOUT')), timeoutMs),
      ),
    ]);
    return {
      status: 'connected',
      latencyMs: Date.now() - startedAt,
      messageAr: 'قاعدة البيانات المحلية PostgreSQL متصلة وتعمل بنجاح',
    };
  } catch {
    return {
      status: 'unavailable',
      latencyMs: null,
      messageAr:
        'تعذر الاتصال بخدمة PostgreSQL المحلية — تأكد من تشغيل خدمة قاعدة البيانات على الجهاز',
    };
  }
}
