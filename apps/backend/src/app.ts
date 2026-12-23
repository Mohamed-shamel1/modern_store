import express, { type Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { APP_METADATA } from '@modern-store/shared-config';
import type { ApiErrorResponse } from '@modern-store/shared-types';
import { env } from './config/env.js';
import { openApiSpecification } from './docs/openapi.js';
import { createAssemblyRouter, createMemoryAssemblyStore } from './routes/assembly.route.js';
import { createAuthRouter } from './routes/auth.route.js';
import { createCatalogRouter } from './routes/catalog.route.js';
import { createEmployeesRouter } from './routes/employees.route.js';
import { healthRouter } from './routes/health.route.js';
import {
  createMaintenanceRouter,
  createMemoryMaintenanceStore,
} from './routes/maintenance.route.js';
import { createReportsRouter } from './routes/reports.route.js';
import { createReturnsRouter } from './routes/returns.route.js';
import { createMemoryTreasuryStore, createTreasuryRouter } from './routes/treasury.route.js';
import {
  createInventoryRouter,
  createMemoryInventoryStore,
  type InventoryServicePort,
} from './routes/inventory.route.js';
import {
  createMemorySalesStore,
  createSalesRouter,
  type SalesServicePort,
} from './routes/sales.route.js';
import { type CatalogRepository, PrismaCatalogRepository } from './services/catalog.repository.js';
import {
  type IdentityRepository,
  PrismaIdentityRepository,
  SessionStore,
} from './services/identity.repository.js';

export interface CreateAppOptions {
  identityRepo?: IdentityRepository;
  catalogRepo?: CatalogRepository;
  inventoryStore?: InventoryServicePort;
  salesStore?: SalesServicePort;
  assemblyStore?: ReturnType<typeof createMemoryAssemblyStore>;
  maintenanceStore?: ReturnType<typeof createMemoryMaintenanceStore>;
  treasuryStore?: ReturnType<typeof createMemoryTreasuryStore>;
  sessions?: SessionStore;
}

export function createApp(options?: CreateAppOptions): Express {
  const app = express();
  const identityRepo = options?.identityRepo ?? new PrismaIdentityRepository();
  const catalogRepo = options?.catalogRepo ?? new PrismaCatalogRepository();
  const inventoryStore = options?.inventoryStore ?? createMemoryInventoryStore();
  const salesStore = options?.salesStore ?? createMemorySalesStore();
  const assemblyStore = options?.assemblyStore ?? createMemoryAssemblyStore();
  const maintenanceStore = options?.maintenanceStore ?? createMemoryMaintenanceStore();
  const treasuryStore = options?.treasuryStore ?? createMemoryTreasuryStore();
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

  app.use(express.json({ limit: '5mb' }));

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
  app.use(`${APP_METADATA.apiBasePath}/treasury`, createTreasuryRouter(treasuryStore, sessions));

  // Standardized Arabic 404 handler
  app.use((_req, res) => {
    const errorPayload: ApiErrorResponse = {
      code: 'ROUTE_NOT_FOUND',
      messageAr: 'المسار المطلوب غير موجود في الخادم المحلي',
    };
    res.status(404).json(errorPayload);
  });

  return app;
}
