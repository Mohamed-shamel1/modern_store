import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { systemHealthResponseSchema } from '@modern-store/validation';
import { createApp } from '../app.js';

describe('Phase 00 Local Backend Health & OpenAPI Contract', () => {
  const app = createApp();

  it('GET /api/v1/health returns a valid offline-first SystemHealthResponse', async () => {
    const response = await request(app).get('/api/v1/health').expect(200);

    const parsed = systemHealthResponseSchema.safeParse(response.body);
    expect(parsed.success).toBe(true);
    expect(response.body.offlineFirst).toBe(true);
    expect(response.body.currency).toBe('EGP');
    expect(response.body.locale).toBe('ar-EG');
    expect(response.body.storage.runtimeDirConfigured).toBe(true);
  });

  it('GET /api/v1/openapi.json serves local OpenAPI 3.0 specification', async () => {
    const response = await request(app).get('/api/v1/openapi.json').expect(200);
    expect(response.body.openapi).toBe('3.0.3');
    expect(response.body.paths['/health']).toBeDefined();
  });

  it('Unknown routes return standardized Arabic 404 response', async () => {
    const response = await request(app).get('/api/v1/non-existent').expect(404);
    expect(response.body.code).toBe('ROUTE_NOT_FOUND');
    expect(response.body.messageAr).toContain('غير موجود');
  });
});
