import express, { type Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { APP_METADATA } from '@modern-store/shared-config';
import type { ApiErrorResponse } from '@modern-store/shared-types';
import { env } from './config/env.js';
import { openApiSpecification } from './docs/openapi.js';
import { createAssemblyRouter, type AssemblyServicePort } from './routes/assembly.route.js';
import { createAuthRouter } from './routes/auth.route.js';
import { createCatalogRouter } from './routes/catalog.route.js';
import { createEmployeesRouter } from './routes/employees.route.js';
import { healthRouter } from './routes/health.route.js';
import {
  createMaintenanceRouter,
  type MaintenanceServicePort,
} from './routes/maintenance.route.js';
import { createReportsRouter } from './routes/reports.route.js';
import { createReturnsRouter } from './routes/returns.route.js';
import { createSettingsRouter } from './routes/settings.route.js';
import { createTreasuryRouter, type TreasuryServicePort } from './routes/treasury.route.js';
import { createInventoryRouter, type InventoryServicePort } from './routes/inventory.route.js';
import { createSalesRouter, type SalesServicePort } from './routes/sales.route.js';
import { translatePrismaError } from './utils/prisma-errors.js';
import { type CatalogRepository, PrismaCatalogRepository } from './services/catalog.repository.js';
import {
  type IdentityRepository,
  PrismaIdentityRepository,
  SessionStore,
} from './services/identity.repository.js';
import { PrismaAssemblyRepository } from './services/assembly.repository.js';
import { PrismaInventoryRepository } from './services/inventory.repository.js';
import { PrismaMaintenanceRepository } from './services/maintenance.repository.js';
import { PrismaSettingsAndReportsRepository } from './services/reports.repository.js';
import { PrismaSalesRepository } from './services/sales.repository.js';
import { PrismaTreasuryRepository } from './services/treasury.repository.js';

export interface CreateAppOptions {
  identityRepo?: IdentityRepository;
  catalogRepo?: CatalogRepository;
  inventoryStore?: InventoryServicePort;
  salesStore?: SalesServicePort;
  assemblyStore?: AssemblyServicePort;
  maintenanceStore?: MaintenanceServicePort;
  treasuryStore?: TreasuryServicePort;
  sessions?: SessionStore;
}

export function createApp(options?: CreateAppOptions): Express {
  const app = express();
  const identityRepo = options?.identityRepo ?? new PrismaIdentityRepository();
  const catalogRepo = options?.catalogRepo ?? new PrismaCatalogRepository();
  const inventoryStore = options?.inventoryStore ?? new PrismaInventoryRepository();
  const salesStore = options?.salesStore ?? new PrismaSalesRepository();
  const assemblyStore = options?.assemblyStore ?? new PrismaAssemblyRepository();
  const maintenanceStore = options?.maintenanceStore ?? new PrismaMaintenanceRepository();
  const treasuryStore = options?.treasuryStore ?? new PrismaTreasuryRepository();
  const settingsRepo = new PrismaSettingsAndReportsRepository();
  const sessions = options?.sessions ?? new SessionStore();

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: 'same-site' },
    }),
  );

  const allowedOrigins = env.CORS_ORIGIN.split(',').map((origin) => origin.trim());
  app.use(
    cors({
      origin: allowedOrigins,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
      credentials: true,
    }),
  );

  // #38: Tightened JSON body limit (compressed 420px JPEG product images are ~30-60 KB)
  app.use(express.json({ limit: '1mb' }));

  // Local OpenAPI specification & bundled Swagger UI (zero external CDN calls)
  app.get(`${APP_METADATA.apiBasePath}/openapi.json`, (_req, res) => {
    res.status(200).json(openApiSpecification);
  });
  app.use(
    `${APP_METADATA.apiBasePath}/docs`,
    swaggerUi.serve,
    swaggerUi.setup(openApiSpecification, {
      customSiteTitle: 'مودرن أستور — توثيق واجهة البرمجة المحلية',
    }),
  );

  // Foundation, Phase 03 Identity & Phase 04 Catalog Routes
  app.use(APP_METADATA.apiBasePath, healthRouter);
  app.use(`${APP_METADATA.apiBasePath}/auth`, createAuthRouter(identityRepo, sessions));
  app.use(`${APP_METADATA.apiBasePath}/employees`, createEmployeesRouter(identityRepo, sessions));
  app.use(`${APP_METADATA.apiBasePath}/catalog`, createCatalogRouter(catalogRepo, sessions));
  app.use(`${APP_METADATA.apiBasePath}/inventory`, createInventoryRouter(inventoryStore, sessions));
  app.use(`${APP_METADATA.apiBasePath}/sales`, createSalesRouter(salesStore, sessions));
  app.use(`${APP_METADATA.apiBasePath}/assembly`, createAssemblyRouter(assemblyStore, sessions));
  app.use(
    `${APP_METADATA.apiBasePath}/maintenance`,
    createMaintenanceRouter(maintenanceStore, sessions),
  );
  app.use(`${APP_METADATA.apiBasePath}/returns`, createReturnsRouter(sessions));
  app.use(`${APP_METADATA.apiBasePath}/reports`, createReportsRouter(sessions));
  app.use(`${APP_METADATA.apiBasePath}/settings`, createSettingsRouter(settingsRepo, sessions));
  app.use(`${APP_METADATA.apiBasePath}/treasury`, createTreasuryRouter(treasuryStore, sessions));

  // Standardized Arabic 404 handler
  app.use((_req, res) => {
    const errorPayload: ApiErrorResponse = {
      code: 'ROUTE_NOT_FOUND',
      messageAr: 'المسار المطلوب غير موجود في الخادم المحلي',
    };
    res.status(404).json(errorPayload);
  });

  // Global Express error handler (#20): prevents unhandled route errors from crashing backend process
  app.use(
    (err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      if (
        typeof err === 'object' &&
        err !== null &&
        'type' in err &&
        (err as { type?: string }).type === 'entity.too.large'
      ) {
        res.status(413).json({
          code: 'PAYLOAD_TOO_LARGE',
          messageAr: 'حجم البيانات المرسلة أكبر من الحد المسموح (1 ميجابايت)',
        });
        return;
      }
      if (err instanceof SyntaxError && 'body' in err) {
        res.status(400).json({
          code: 'INVALID_JSON',
          messageAr: 'صيغة البيانات المرسلة غير صحيحة',
        });
        return;
      }
      const translated = translatePrismaError(err);
      if (translated) {
        res.status(translated.status).json({
          code: translated.code,
          messageAr: translated.messageAr,
        });
        return;
      }
      console.error('[BACKEND_UNHANDLED_ERROR]', err);
      res.status(500).json({
        code: 'INTERNAL_ERROR',
        messageAr: 'حدث خطأ داخلي في الخادم المحلي — يرجى المحاولة مرة أخرى',
      });
    },
  );

  return app;
}
