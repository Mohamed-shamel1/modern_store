import request from 'supertest';
import { describe, expect, it } from 'vitest';
import type { EmployeeDto, OperatorCardDto } from '@modern-store/shared-types';
import { createApp } from '../app.js';
import {
  type IdentityRepository,
  type InternalUserRecord,
  SessionStore,
} from '../services/identity.repository.js';
import { hashPin, verifyPin } from '../utils/pin-security.js';

function createInMemoryIdentityRepo(): IdentityRepository {
  const employees: EmployeeDto[] = [
    {
      id: 'emp-owner',
      fullName: 'صاحب المحل',
      jobTitleAr: 'إدارة عليا',
      phone: null,
      commissionRatePct: 0,
      isActive: true,
      notes: null,
      hasLoginAccount: true,
      loginAccount: {
        userId: 'usr-owner',
        username: 'owner',
        role: 'OWNER',
        mustChangePin: true,
        isActive: true,
      },
    },
    {
      id: 'emp-staff',
      fullName: 'موظف تشغيل',
      jobTitleAr: 'مبيعات وصيانة',
      phone: null,
      commissionRatePct: 2,
      isActive: true,
      notes: null,
      hasLoginAccount: true,
      loginAccount: {
        userId: 'usr-staff',
        username: 'staff1',
        role: 'STAFF',
        mustChangePin: false,
        isActive: true,
      },
    },
  ];

  const users: InternalUserRecord[] = [
    {
      id: 'usr-owner',
      employeeId: 'emp-owner',
      username: 'owner',
      displayNameAr: 'صاحب المحل',
      role: 'OWNER',
      pinHash: hashPin('1234'),
      mustChangePin: true,
      failedAttempts: 0,
      lockedUntil: null,
      isActive: true,
    },
    {
      id: 'usr-staff',
      employeeId: 'emp-staff',
      username: 'staff1',
      displayNameAr: 'موظف تشغيل',
      role: 'STAFF',
      pinHash: hashPin('5678'),
      mustChangePin: false,
      failedAttempts: 0,
      lockedUntil: null,
      isActive: true,
    },
  ];

  return {
    async listOperatorCards(): Promise<OperatorCardDto[]> {
      return users.map((u) => ({
        id: u.id,
        username: u.username,
        displayNameAr: u.displayNameAr,
        role: u.role,
        mustChangePin: u.mustChangePin,
        isLocked: u.lockedUntil !== null && u.lockedUntil.getTime() > Date.now(),
        lockedUntilUtc: u.lockedUntil ? u.lockedUntil.toISOString() : null,
      }));
    },
    async findUserByUsername(username) {
      return users.find((u) => u.username === username) ?? null;
    },
    async findUserById(userId) {
      return users.find((u) => u.id === userId) ?? null;
    },
    async updateUserLoginState(userId, data) {
      const user = users.find((u) => u.id === userId)!;
      Object.assign(user, data);
      return user;
    },
    async listEmployees() {
      return employees;
    },
    async createEmployee(data) {
      const emp: EmployeeDto = {
        id: `emp-${employees.length + 1}`,
        fullName: data.fullName,
        jobTitleAr: data.jobTitleAr,
        phone: data.phone,
        commissionRatePct: data.commissionRatePct,
        isActive: true,
        notes: data.notes,
        hasLoginAccount: false,
        loginAccount: null,
      };
      employees.push(emp);
      return emp;
    },
    async updateEmployee(id, data) {
      const emp = employees.find((e) => e.id === id);
      if (!emp) return null;
      Object.assign(emp, data);
      return emp;
    },
    async assignLoginAccount(employeeId, data) {
      const emp = employees.find((e) => e.id === employeeId);
      if (!emp) return null;
      emp.hasLoginAccount = true;
      emp.loginAccount = {
        userId: `usr-${employeeId}`,
        username: data.username,
        role: data.role,
        mustChangePin: data.mustChangePin,
        isActive: true,
      };
      return emp;
    },
    async recordAudit() {
      // no-op for unit test
    },
  };
}

describe('Phase 03 PIN Security, Auth Flow & OWNER/STAFF RBAC', () => {
  it('hashes and verifies PINs using scrypt without storing plaintext', () => {
    const hash = hashPin('9421');
    expect(hash.startsWith('scrypt:')).toBe(true);
    expect(hash.includes('9421')).toBe(false);
    expect(verifyPin('9421', hash)).toBe(true);
    expect(verifyPin('1111', hash)).toBe(false);
  });

  it('forces bootstrap PIN 1234 change before accessing /api/v1/employees', async () => {
    const app = createApp({
      identityRepo: createInMemoryIdentityRepo(),
      sessions: new SessionStore(),
    });

    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ username: 'owner', pin: '1234' })
      .expect(200);

    const token = loginRes.body.token as string;
    expect(loginRes.body.user.mustChangePin).toBe(true);

    // Blocked until PIN changed
    await request(app).get('/api/v1/employees').set('Authorization', `Bearer ${token}`).expect(403);

    // Reject reusing 1234
    await request(app)
      .post('/api/v1/auth/change-pin')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPin: '1234', newPin: '1234', confirmNewPin: '1234' })
      .expect(400);

    // Accept strong new PIN
    await request(app)
      .post('/api/v1/auth/change-pin')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPin: '1234', newPin: '7890', confirmNewPin: '7890' })
      .expect(200);

    // Now OWNER can list & create decoupled employee (without login account)
    const empRes = await request(app)
      .post('/api/v1/employees')
      .set('Authorization', `Bearer ${token}`)
      .send({ fullName: 'أحمد الفني', jobTitleAr: 'فني صيانة ضواغط', commissionRatePct: 2 })
      .expect(201);

    expect(empRes.body.employee.hasLoginAccount).toBe(false);
  });

  it('blocks unauthenticated (401) and STAFF (403) access to OWNER-only endpoints', async () => {
    const app = createApp({
      identityRepo: createInMemoryIdentityRepo(),
      sessions: new SessionStore(),
    });

    await request(app).get('/api/v1/employees').expect(401);

    const staffLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ username: 'staff1', pin: '5678' })
      .expect(200);

    const forbiddenRes = await request(app)
      .get('/api/v1/employees')
      .set('Authorization', `Bearer ${staffLogin.body.token}`)
      .expect(403);

    expect(forbiddenRes.body.code).toBe('FORBIDDEN_ROLE');
  });

  it('locks account temporarily after 5 consecutive failed PIN attempts', async () => {
    const app = createApp({
      identityRepo: createInMemoryIdentityRepo(),
      sessions: new SessionStore(),
    });

    for (let i = 0; i < 4; i++) {
      await request(app)
        .post('/api/v1/auth/login')
        .send({ username: 'staff1', pin: '0000' })
        .expect(401);
    }

    const lockedRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ username: 'staff1', pin: '0000' })
      .expect(429);

    expect(lockedRes.body.code).toBe('ACCOUNT_LOCKED');
  });
});
