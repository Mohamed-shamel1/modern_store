import { APP_METADATA } from '@modern-store/shared-config';

export const openApiSpecification = {
  openapi: '3.0.3',
  info: {
    title: `${APP_METADATA.brandNameEn} (${APP_METADATA.brandNameAr}) — Local ERP REST API`,
    version: '0.1.0',
    description:
      'Local-first REST API contract for Modern Store Desktop ERP (Phase 00 Foundation). Designed for offline single-PC execution today and centralized multi-client deployment in future releases.',
  },
  servers: [
    {
      url: `http://${APP_METADATA.defaultApiHost}:${APP_METADATA.defaultApiPort}${APP_METADATA.apiBasePath}`,
      description: 'Localhost Desktop API Server (V1 Offline Mode)',
    },
  ],
  paths: {
    '/health': {
      get: {
        summary: 'فحص جاهزية الخادم المحلي وقاعدة البيانات والتخزين',
        operationId: 'getSystemHealth',
        tags: ['System'],
        responses: {
          '200': {
            description: 'Local backend service health snapshot',
          },
        },
      },
    },
  },
} as const;
