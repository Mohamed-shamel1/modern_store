import { Router, type Response } from 'express';
import { changePinRequestSchema, loginRequestSchema } from '@modern-store/validation';
import type { ApiErrorResponse, LoginResponseDto } from '@modern-store/shared-types';
import { type AuthenticatedRequest, createAuthMiddleware } from '../middleware/auth.middleware.js';
import {
  DatabaseUnavailableError,
  type IdentityRepository,
  type SessionStore,
} from '../services/identity.repository.js';
import {
  hashPin,
  PIN_LOCKOUT_DURATION_MS,
  PIN_LOCKOUT_THRESHOLD,
  verifyPin,
} from '../utils/pin-security.js';

function handleDbError(error: unknown, res: Response): void {
  if (error instanceof DatabaseUnavailableError) {
    const payload: ApiErrorResponse = {
      code: 'DATABASE_UNAVAILABLE',
      messageAr: 'قاعدة البيانات المحلية غير متصلة حالياً — يرجى تشغيل PostgreSQL أولاً',
    };
    res.status(503).json(payload);
    return;
  }
  const payload: ApiErrorResponse = {
    code: 'INTERNAL_ERROR',
    messageAr: 'حدث خطأ غير متوقع في الخادم المحلي',
  };
  res.status(500).json(payload);
}

export function createAuthRouter(repo: IdentityRepository, sessions: SessionStore): Router {
  const router = Router();
  const { requireAuth } = createAuthMiddleware(sessions);

  router.get('/operators', async (_req, res) => {
    try {
      const operators = await repo.listOperatorCards();
      res.status(200).json({ operators });
    } catch (error) {
      handleDbError(error, res);
    }
  });

  router.post('/login', async (req, res) => {
    const parsed = loginRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      const err: ApiErrorResponse = {
        code: 'VALIDATION_ERROR',
        messageAr: parsed.error.issues[0]?.message ?? 'بيانات الدخول غير صحيحة',
      };
      res.status(400).json(err);
      return;
    }

    try {
      const user = await repo.findUserByUsername(parsed.data.username);
      if (!user || !user.isActive) {
        const err: ApiErrorResponse = {
          code: 'INVALID_CREDENTIALS',
          messageAr: 'اسم المستخدم أو رمز الدخول غير صحيح',
        };
        res.status(401).json(err);
        return;
      }

      if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
        const minutesLeft = Math.max(
          1,
          Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60_000),
        );
        const err: ApiErrorResponse = {
          code: 'ACCOUNT_LOCKED',
          messageAr: `تم قفل الحساب مؤقتاً بسبب محاولات خاطئة متكررة — حاول بعد ${minutesLeft} دقيقة`,
        };
        res.status(429).json(err);
        return;
      }

      const pinMatches = verifyPin(parsed.data.pin, user.pinHash);
      if (!pinMatches) {
        const nextAttempts = user.failedAttempts + 1;
        const shouldLock = nextAttempts >= PIN_LOCKOUT_THRESHOLD;
        const lockedUntil = shouldLock ? new Date(Date.now() + PIN_LOCKOUT_DURATION_MS) : null;

        await repo.updateUserLoginState(user.id, {
          failedAttempts: shouldLock ? 0 : nextAttempts,
          lockedUntil,
        });

        await repo.recordAudit({
          actorId: user.id,
          action: shouldLock ? 'AUTH_LOCKOUT' : 'AUTH_LOGIN_FAILED',
          entityType: 'user_accounts',
          entityId: user.id,
          summaryAr: shouldLock
            ? `تم قفل حساب ${user.displayNameAr} مؤقتاً بعد ${PIN_LOCKOUT_THRESHOLD} محاولات PIN خاطئة`
            : `محاولة دخول خاطئة لحساب ${user.displayNameAr}`,
        });

        const err: ApiErrorResponse = shouldLock
          ? {
              code: 'ACCOUNT_LOCKED',
              messageAr: 'تم قفل الحساب مؤقتاً لمدة 5 دقائق بسبب 5 محاولات خاطئة متتالية',
            }
          : {
              code: 'INVALID_CREDENTIALS',
              messageAr: `رمز الدخول غير صحيح (المتبقي ${PIN_LOCKOUT_THRESHOLD - nextAttempts} محاولات قبل القفل المؤقت)`,
            };
        res.status(shouldLock ? 429 : 401).json(err);
        return;
      }

      await repo.updateUserLoginState(user.id, {
        failedAttempts: 0,
        lockedUntil: null,
        lastLoginAt: new Date(),
      });

      const session = sessions.create({
        userId: user.id,
        employeeId: user.employeeId,
        username: user.username,
        displayNameAr: user.displayNameAr,
        role: user.role,
        mustChangePin: user.mustChangePin,
      });

      await repo.recordAudit({
        actorId: user.id,
        action: 'AUTH_LOGIN_SUCCESS',
        entityType: 'user_accounts',
        entityId: user.id,
        summaryAr: `تم تسجيل دخول ${user.displayNameAr} (${user.role})`,
      });

      const response: LoginResponseDto = {
        token: session.token,
        expiresAtUtc: session.expiresAt.toISOString(),
        user: session.user,
      };
      res.status(200).json(response);
    } catch (error) {
      handleDbError(error, res);
    }
  });

  router.post(
    '/change-pin',
    requireAuth({ allowMustChangePin: true }),
    async (req: AuthenticatedRequest, res) => {
      const parsed = changePinRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        const err: ApiErrorResponse = {
          code: 'VALIDATION_ERROR',
          messageAr: parsed.error.issues[0]?.message ?? 'بيانات تغيير الرمز غير صحيحة',
        };
        res.status(400).json(err);
        return;
      }

      try {
        const user = await repo.findUserById(req.authUser!.userId);
        if (!user) {
          const err: ApiErrorResponse = {
            code: 'USER_NOT_FOUND',
            messageAr: 'الحساب غير موجود',
          };
          res.status(404).json(err);
          return;
        }

        if (!verifyPin(parsed.data.currentPin, user.pinHash)) {
          const err: ApiErrorResponse = {
            code: 'INVALID_CURRENT_PIN',
            messageAr: 'رمز الدخول الحالي غير صحيح',
          };
          res.status(401).json(err);
          return;
        }

        const updatedHash = hashPin(parsed.data.newPin);
        await repo.updateUserLoginState(user.id, {
          pinHash: updatedHash,
          mustChangePin: false,
          failedAttempts: 0,
          lockedUntil: null,
        });

        const updatedAuthUser = { ...req.authUser!, mustChangePin: false };
        if (req.authToken) {
          sessions.updateUser(req.authToken, updatedAuthUser);
        }
        // S10: Revoke all other active sessions for this user after PIN change
        sessions.revokeAllForUser(user.id, req.authToken);

        await repo.recordAudit({
          actorId: user.id,
          action: 'AUTH_PIN_CHANGED',
          entityType: 'user_accounts',
          entityId: user.id,
          summaryAr: `تم تغيير رمز PIN للحساب ${user.displayNameAr}`,
        });

        res.status(200).json({
          messageAr: 'تم تغيير رمز الدخول بنجاح',
          user: updatedAuthUser,
        });
      } catch (error) {
        handleDbError(error, res);
      }
    },
  );

  router.get('/me', requireAuth({ allowMustChangePin: true }), (req: AuthenticatedRequest, res) => {
    res.status(200).json({ user: req.authUser });
  });

  router.post('/logout', (req: AuthenticatedRequest, res) => {
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith('Bearer ')) {
      sessions.delete(authHeader.slice('Bearer '.length).trim());
    }
    res.status(200).json({ messageAr: 'تم تسجيل الخروج بنجاح' });
  });

  return router;
}
