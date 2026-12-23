import { Router, type Response } from 'express';
import {
  assignLoginAccountSchema,
  createEmployeeSchema,
  updateEmployeeSchema,
} from '@modern-store/validation';
import type { ApiErrorResponse } from '@modern-store/shared-types';
import { type AuthenticatedRequest, createAuthMiddleware } from '../middleware/auth.middleware.js';
import {
  DatabaseUnavailableError,
  type IdentityRepository,
  type SessionStore,
} from '../services/identity.repository.js';
import { hashPin } from '../utils/pin-security.js';

function handleError(error: unknown, res: Response): void {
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
    messageAr: 'حدث خطأ أثناء معالجة بيانات الموظف',
  };
  res.status(500).json(payload);
}

/**
 * All employee & login-account administration endpoints are strictly OWNER-only (OD-03).
 */
export function createEmployeesRouter(repo: IdentityRepository, sessions: SessionStore): Router {
  const router = Router();
  const { requireAuth, requireRole } = createAuthMiddleware(sessions);

  router.use(requireAuth(), requireRole('OWNER'));

  router.get('/', async (_req, res) => {
    try {
      const employees = await repo.listEmployees();
      res.status(200).json({ employees });
    } catch (error) {
      handleError(error, res);
    }
  });

  router.post('/', async (req: AuthenticatedRequest, res) => {
    const parsed = createEmployeeSchema.safeParse(req.body);
    if (!parsed.success) {
      const err: ApiErrorResponse = {
        code: 'VALIDATION_ERROR',
        messageAr: parsed.error.issues[0]?.message ?? 'بيانات الموظف غير مكتملة',
      };
      res.status(400).json(err);
      return;
    }

    try {
      const created = await repo.createEmployee({
        fullName: parsed.data.fullName,
        jobTitleAr: parsed.data.jobTitleAr ?? null,
        phone: parsed.data.phone ?? null,
        commissionRatePct: parsed.data.commissionRatePct,
        notes: parsed.data.notes ?? null,
      });

      await repo.recordAudit({
        actorId: req.authUser!.userId,
        action: 'EMPLOYEE_CREATED',
        entityType: 'employees',
        entityId: created.id,
        summaryAr: `تم إضافة الموظف: ${created.fullName}`,
      });

      res.status(201).json({ employee: created });
    } catch (error) {
      handleError(error, res);
    }
  });

  router.patch('/:id', async (req: AuthenticatedRequest, res) => {
    const employeeId = typeof req.params.id === 'string' ? req.params.id : null;
    if (!employeeId) {
      res.status(400).json({ code: 'INVALID_ID', messageAr: 'معرف الموظف غير صحيح' });
      return;
    }

    const parsed = updateEmployeeSchema.safeParse(req.body);
    if (!parsed.success) {
      const err: ApiErrorResponse = {
        code: 'VALIDATION_ERROR',
        messageAr: parsed.error.issues[0]?.message ?? 'بيانات التعديل غير صحيحة',
      };
      res.status(400).json(err);
      return;
    }

    try {
      const updated = await repo.updateEmployee(employeeId, parsed.data);
      if (!updated) {
        const err: ApiErrorResponse = {
          code: 'EMPLOYEE_NOT_FOUND',
          messageAr: 'الموظف غير موجود',
        };
        res.status(404).json(err);
        return;
      }

      await repo.recordAudit({
        actorId: req.authUser!.userId,
        action: 'EMPLOYEE_UPDATED',
        entityType: 'employees',
        entityId: updated.id,
        summaryAr: `تم تحديث بيانات الموظف: ${updated.fullName}`,
      });

      res.status(200).json({ employee: updated });
    } catch (error) {
      handleError(error, res);
    }
  });

  router.post('/:id/login-account', async (req: AuthenticatedRequest, res) => {
    const employeeId = typeof req.params.id === 'string' ? req.params.id : null;
    if (!employeeId) {
      res.status(400).json({ code: 'INVALID_ID', messageAr: 'معرف الموظف غير صحيح' });
      return;
    }

    const parsed = assignLoginAccountSchema.safeParse(req.body);
    if (!parsed.success) {
      const err: ApiErrorResponse = {
        code: 'VALIDATION_ERROR',
        messageAr: parsed.error.issues[0]?.message ?? 'بيانات حساب الدخول غير صحيحة',
      };
      res.status(400).json(err);
      return;
    }

    try {
      const updated = await repo.assignLoginAccount(employeeId, {
        username: parsed.data.username,
        role: parsed.data.role,
        pinHash: hashPin(parsed.data.pin),
        mustChangePin: parsed.data.mustChangePin,
      });
      if (!updated) {
        res.status(404).json({ code: 'EMPLOYEE_NOT_FOUND', messageAr: 'الموظف غير موجود' });
        return;
      }

      await repo.recordAudit({
        actorId: req.authUser!.userId,
        action: 'EMPLOYEE_LOGIN_ASSIGNED',
        entityType: 'user_accounts',
        entityId: updated.loginAccount?.userId ?? null,
        summaryAr: `تم تعيين حساب دخول (${parsed.data.role}) للموظف ${updated.fullName}`,
      });

      res.status(200).json({ employee: updated });
    } catch (error) {
      handleError(error, res);
    }
  });

  router.post('/:id/deactivate', async (req: AuthenticatedRequest, res) => {
    const employeeId = typeof req.params.id === 'string' ? req.params.id : null;
    if (!employeeId) {
      res.status(400).json({ code: 'INVALID_ID', messageAr: 'معرف الموظف غير صحيح' });
      return;
    }

    try {
      const updated = await repo.updateEmployee(employeeId, { isActive: false });
      if (!updated) {
        res.status(404).json({ code: 'EMPLOYEE_NOT_FOUND', messageAr: 'الموظف غير موجود' });
        return;
      }

      await repo.recordAudit({
        actorId: req.authUser!.userId,
        action: 'EMPLOYEE_DEACTIVATED',
        entityType: 'employees',
        entityId: updated.id,
        summaryAr: `تم إيقاف الموظف مع الاحتفاظ بسجلاته التاريخية: ${updated.fullName}`,
      });

      res.status(200).json({ employee: updated });
    } catch (error) {
      handleError(error, res);
    }
  });

  return router;
}
