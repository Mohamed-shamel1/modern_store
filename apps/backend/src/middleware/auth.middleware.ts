import type { NextFunction, Request, Response } from 'express';
import type {
  ApiErrorResponse,
  AuthenticatedUserDto,
  FixedUserRole,
} from '@modern-store/shared-types';
import type { SessionStore } from '../services/identity.repository.js';

export interface AuthenticatedRequest extends Request {
  authUser?: AuthenticatedUserDto;
  authToken?: string;
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return null;
  }
  const token = header.slice('Bearer '.length).trim();
  return token.length > 0 ? token : null;
}

export function createAuthMiddleware(sessions: SessionStore) {
  function requireAuth(options?: { allowMustChangePin?: boolean }) {
    return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
      const token = extractBearerToken(req);
      if (!token) {
        const err: ApiErrorResponse = {
          code: 'UNAUTHORIZED',
          messageAr: 'يرجى تسجيل الدخول برمز PIN أولاً للمتابعة',
        };
        res.status(401).json(err);
        return;
      }

      const session = sessions.get(token);
      if (!session) {
        const err: ApiErrorResponse = {
          code: 'SESSION_EXPIRED',
          messageAr: 'انتهت صلاحية الجلسة — يرجى تسجيل الدخول مرة أخرى',
        };
        res.status(401).json(err);
        return;
      }

      if (session.user.mustChangePin && !options?.allowMustChangePin) {
        const err: ApiErrorResponse = {
          code: 'MUST_CHANGE_PIN',
          messageAr: 'يجب تغيير رمز الدخول الافتراضي (1234) قبل استخدام النظام',
        };
        res.status(403).json(err);
        return;
      }

      req.authUser = session.user;
      req.authToken = token;
      next();
    };
  }

  function requireRole(...allowedRoles: FixedUserRole[]) {
    return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
      if (!req.authUser) {
        const err: ApiErrorResponse = {
          code: 'UNAUTHORIZED',
          messageAr: 'يرجى تسجيل الدخول أولاً',
        };
        res.status(401).json(err);
        return;
      }

      if (!allowedRoles.includes(req.authUser.role)) {
        const err: ApiErrorResponse = {
          code: 'FORBIDDEN_ROLE',
          messageAr: 'هذه العملية متاحة لصاحب المحل (OWNER) فقط',
        };
        res.status(403).json(err);
        return;
      }

      next();
    };
  }

  return { requireAuth, requireRole };
}
