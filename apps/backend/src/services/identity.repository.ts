import type {
  AuthenticatedUserDto,
  EmployeeDto,
  OperatorCardDto,
} from '@modern-store/shared-types';
import { getPrismaClient } from '../services/database.service.js';
import { generateSessionToken, SESSION_TTL_MS } from '../utils/pin-security.js';

export interface InternalUserRecord {
  id: string;
  employeeId: string;
  username: string;
  displayNameAr: string;
  role: 'OWNER' | 'STAFF';
  pinHash: string;
  mustChangePin: boolean;
  failedAttempts: number;
  lockedUntil: Date | null;
  isActive: boolean;
}

export interface SessionRecord {
  token: string;
  user: AuthenticatedUserDto;
  expiresAt: Date;
}

/**
 * Repository interface enabling clean PostgreSQL Prisma access in production
 * and deterministic isolated testing without mocking global Prisma internals.
 */
export interface IdentityRepository {
  listOperatorCards(): Promise<OperatorCardDto[]>;
  findUserByUsername(username: string): Promise<InternalUserRecord | null>;
  findUserById(userId: string): Promise<InternalUserRecord | null>;
  updateUserLoginState(
    userId: string,
    data: {
      failedAttempts?: number;
      lockedUntil?: Date | null;
      lastLoginAt?: Date;
      pinHash?: string;
      mustChangePin?: boolean;
    },
  ): Promise<InternalUserRecord>;
  listEmployees(): Promise<EmployeeDto[]>;
  createEmployee(data: {
    fullName: string;
    jobTitleAr: string | null;
    phone: string | null;
    commissionRatePct: number;
    notes: string | null;
  }): Promise<EmployeeDto>;
  updateEmployee(
    id: string,
    data: {
      fullName?: string;
      jobTitleAr?: string | null;
      phone?: string | null;
      commissionRatePct?: number;
      notes?: string | null;
      isActive?: boolean;
    },
  ): Promise<EmployeeDto | null>;
  assignLoginAccount(
    employeeId: string,
    data: {
      username: string;
      role: 'OWNER' | 'STAFF';
      pinHash: string;
      mustChangePin: boolean;
    },
  ): Promise<EmployeeDto | null>;
  recordAudit(entry: {
    actorId: string | null;
    action: string;
    entityType: string;
    entityId?: string | null;
    summaryAr: string;
  }): Promise<void>;
}

export class DatabaseUnavailableError extends Error {
  constructor() {
    super('DATABASE_UNAVAILABLE');
  }
}

function mapPrismaEmployee(row: {
  id: string;
  fullName: string;
  jobTitleAr: string | null;
  phone: string | null;
  commissionRatePct: { toNumber: () => number } | number;
  isActive: boolean;
  notes: string | null;
  userAccount: {
    id: string;
    username: string;
    role: 'OWNER' | 'STAFF';
    mustChangePin: boolean;
    isActive: boolean;
  } | null;
}): EmployeeDto {
  const rate =
    typeof row.commissionRatePct === 'number'
      ? row.commissionRatePct
      : row.commissionRatePct.toNumber();

  return {
    id: row.id,
    fullName: row.fullName,
    jobTitleAr: row.jobTitleAr,
    phone: row.phone,
    commissionRatePct: rate,
    isActive: row.isActive,
    notes: row.notes,
    hasLoginAccount: row.userAccount !== null,
    loginAccount: row.userAccount
      ? {
          userId: row.userAccount.id,
          username: row.userAccount.username,
          role: row.userAccount.role,
          mustChangePin: row.userAccount.mustChangePin,
          isActive: row.userAccount.isActive,
        }
      : null,
  };
}

export class PrismaIdentityRepository implements IdentityRepository {
  private getClient() {
    const client = getPrismaClient();
    if (!client) {
      throw new DatabaseUnavailableError();
    }
    return client;
  }

  async listOperatorCards(): Promise<OperatorCardDto[]> {
    const client = this.getClient();
    const now = Date.now();
    const users = await client.userAccount.findMany({
      where: { isActive: true, employee: { isActive: true } },
      orderBy: [{ role: 'asc' }, { displayNameAr: 'asc' }],
      select: {
        id: true,
        username: true,
        displayNameAr: true,
        role: true,
        mustChangePin: true,
        lockedUntil: true,
      },
    });
    return users.map((u) => ({
      id: u.id,
      username: u.username,
      displayNameAr: u.displayNameAr,
      role: u.role,
      mustChangePin: u.mustChangePin,
      isLocked: u.lockedUntil !== null && u.lockedUntil.getTime() > now,
      lockedUntilUtc: u.lockedUntil ? u.lockedUntil.toISOString() : null,
    }));
  }

  async findUserByUsername(username: string): Promise<InternalUserRecord | null> {
    const client = this.getClient();
    return client.userAccount.findUnique({ where: { username } });
  }

  async findUserById(userId: string): Promise<InternalUserRecord | null> {
    const client = this.getClient();
    return client.userAccount.findUnique({ where: { id: userId } });
  }

  async updateUserLoginState(
    userId: string,
    data: {
      failedAttempts?: number;
      lockedUntil?: Date | null;
      lastLoginAt?: Date;
      pinHash?: string;
      mustChangePin?: boolean;
    },
  ): Promise<InternalUserRecord> {
    const client = this.getClient();
    return client.userAccount.update({ where: { id: userId }, data });
  }

  async listEmployees(): Promise<EmployeeDto[]> {
    const client = this.getClient();
    const rows = await client.employee.findMany({
      orderBy: [{ isActive: 'desc' }, { fullName: 'asc' }],
      include: {
        userAccount: {
          select: { id: true, username: true, role: true, mustChangePin: true, isActive: true },
        },
      },
    });
    return rows.map(mapPrismaEmployee);
  }

  async createEmployee(data: {
    fullName: string;
    jobTitleAr: string | null;
    phone: string | null;
    commissionRatePct: number;
    notes: string | null;
  }): Promise<EmployeeDto> {
    const client = this.getClient();
    const row = await client.employee.create({
      data,
      include: {
        userAccount: {
          select: { id: true, username: true, role: true, mustChangePin: true, isActive: true },
        },
      },
    });
    return mapPrismaEmployee(row);
  }

  async updateEmployee(
    id: string,
    data: {
      fullName?: string;
      jobTitleAr?: string | null;
      phone?: string | null;
      commissionRatePct?: number;
      notes?: string | null;
      isActive?: boolean;
    },
  ): Promise<EmployeeDto | null> {
    const client = this.getClient();
    const existing = await client.employee.findUnique({ where: { id } });
    if (!existing) {
      return null;
    }

    const row = await client.$transaction(async (tx) => {
      const updated = await tx.employee.update({
        where: { id },
        data,
        include: {
          userAccount: {
            select: { id: true, username: true, role: true, mustChangePin: true, isActive: true },
          },
        },
      });
      // Deactivating an employee immediately disables their login account while preserving history
      if (data.isActive === false && updated.userAccount) {
        await tx.userAccount.update({
          where: { id: updated.userAccount.id },
          data: { isActive: false },
        });
        updated.userAccount.isActive = false;
      }
      return updated;
    });

    return mapPrismaEmployee(row);
  }

  async assignLoginAccount(
    employeeId: string,
    data: {
      username: string;
      role: 'OWNER' | 'STAFF';
      pinHash: string;
      mustChangePin: boolean;
    },
  ): Promise<EmployeeDto | null> {
    const client = this.getClient();
    const employee = await client.employee.findUnique({ where: { id: employeeId } });
    if (!employee) {
      return null;
    }

    await client.userAccount.upsert({
      where: { employeeId },
      update: {
        username: data.username,
        displayNameAr: employee.fullName,
        role: data.role,
        pinHash: data.pinHash,
        mustChangePin: data.mustChangePin,
        failedAttempts: 0,
        lockedUntil: null,
        isActive: employee.isActive,
      },
      create: {
        employeeId,
        username: data.username,
        displayNameAr: employee.fullName,
        role: data.role,
        pinHash: data.pinHash,
        mustChangePin: data.mustChangePin,
        isActive: employee.isActive,
      },
    });

    const refreshed = await client.employee.findUnique({
      where: { id: employeeId },
      include: {
        userAccount: {
          select: { id: true, username: true, role: true, mustChangePin: true, isActive: true },
        },
      },
    });
    return refreshed ? mapPrismaEmployee(refreshed) : null;
  }

  async recordAudit(entry: {
    actorId: string | null;
    action: string;
    entityType: string;
    entityId?: string | null;
    summaryAr: string;
  }): Promise<void> {
    const client = this.getClient();
    await client.auditLog.create({
      data: {
        actorId: entry.actorId,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId ?? null,
        summaryAr: entry.summaryAr,
      },
    });
  }
}

/**
 * In-memory local session store for single-PC V1.
 * Note: Token lookup expires automatically after SESSION_TTL_MS.
 */
export class SessionStore {
  private sessions = new Map<string, SessionRecord>();

  private pruneExpired(): void {
    const now = Date.now();
    for (const [token, record] of this.sessions.entries()) {
      if (record.expiresAt.getTime() <= now) {
        this.sessions.delete(token);
      }
    }
  }

  create(user: AuthenticatedUserDto): SessionRecord {
    // #37: Prune expired sessions on every login to prevent unbounded Map growth
    this.pruneExpired();
    const token = generateSessionToken();
    const record: SessionRecord = {
      token,
      user,
      expiresAt: new Date(Date.now() + SESSION_TTL_MS),
    };
    this.sessions.set(token, record);
    return record;
  }

  revokeAllForUser(userId: string, exceptToken?: string): number {
    let removed = 0;
    for (const [token, record] of this.sessions.entries()) {
      if (record.user.userId === userId && token !== exceptToken) {
        this.sessions.delete(token);
        removed += 1;
      }
    }
    return removed;
  }

  get(token: string): SessionRecord | null {
    const record = this.sessions.get(token);
    if (!record) {
      return null;
    }
    const now = Date.now();
    if (record.expiresAt.getTime() <= now) {
      this.sessions.delete(token);
      return null;
    }
    // S10: Sliding TTL renewal so an active shop shift (e.g. 09:00–23:00) doesn't hit a hard 12h cliff
    if (record.expiresAt.getTime() - now < SESSION_TTL_MS / 2) {
      record.expiresAt = new Date(now + SESSION_TTL_MS);
    }
    return record;
  }

  updateUser(token: string, user: AuthenticatedUserDto): void {
    const record = this.sessions.get(token);
    if (record) {
      this.sessions.set(token, { ...record, user });
    }
  }

  delete(token: string): void {
    this.sessions.delete(token);
  }
}
