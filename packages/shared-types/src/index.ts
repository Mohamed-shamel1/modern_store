/**
 * Shared API & Electron IPC contracts for Modern Store Desktop ERP.
 * All frontend <-> backend communication flows through typed REST contracts.
 */

/**
 * Approved fixed role model (PO Amendment 2026-12-22 — OD-03):
 * - OWNER: Full unrestricted access (partners/admins each hold their own OWNER PIN account).
 * - STAFF: Merged daily operational role (POS/sales, collections, printing, maintenance & assembly).
 *          Blocked from purchase costs, net profit, commission reports, settings, backups,
 *          and final approval of returns/stocktake adjustments.
 */
export type FixedUserRole = 'OWNER' | 'STAFF';

export type DatabaseHealthState = 'connected' | 'unavailable' | 'unconfigured';

export interface SystemHealthResponse {
  status: 'ok' | 'degraded';
  service: 'modern-store-erp-backend';
  version: string;
  phase: string;
  offlineFirst: true;
  locale: 'ar-EG';
  timezone: 'Africa/Cairo';
  currency: 'EGP';
  timestampUtc: string;
  uptimeSeconds: number;
  database: {
    provider: 'postgresql';
    status: DatabaseHealthState;
    latencyMs: number | null;
    messageAr: string;
  };
  storage: {
    runtimeDirConfigured: boolean;
    messageAr: string;
  };
}

export interface ApiErrorResponse {
  code: string;
  messageAr: string;
  details?: Record<string, unknown>;
}

/**
 * Public, safe operator card for PIN login selection (never exposes pinHash).
 */
export interface OperatorCardDto {
  id: string;
  username: string;
  displayNameAr: string;
  role: FixedUserRole;
  mustChangePin: boolean;
  isLocked: boolean;
  lockedUntilUtc: string | null;
}

export interface AuthenticatedUserDto {
  userId: string;
  employeeId: string;
  username: string;
  displayNameAr: string;
  role: FixedUserRole;
  mustChangePin: boolean;
}

export interface LoginResponseDto {
  token: string;
  expiresAtUtc: string;
  user: AuthenticatedUserDto;
}

/**
 * Employee record decoupled from optional PIN login credentials (ERP-03).
 */
export interface EmployeeDto {
  id: string;
  fullName: string;
  jobTitleAr: string | null;
  phone: string | null;
  commissionRatePct: number;
  isActive: boolean;
  notes: string | null;
  hasLoginAccount: boolean;
  loginAccount: {
    userId: string;
    username: string;
    role: FixedUserRole;
    mustChangePin: boolean;
    isActive: boolean;
  } | null;
}

/**
 * Explicit, restricted Electron Preload IPC contract.
 * No unrestricted filesystem, shell, or database access is exposed to the renderer.
 */
export interface DesktopRuntimeInfo {
  appVersion: string;
  platform: string;
  isOfflineReady: true;
  apiBaseUrl: string;
}

export interface ElectronBridgeContract {
  getRuntimeInfo: () => Promise<DesktopRuntimeInfo>;
  checkBackendHealth: () => Promise<SystemHealthResponse>;
}

export type ProductType = 'READY_GOOD' | 'ASSEMBLED_GOOD' | 'SPARE_PART' | 'SERVICE';
export type MeasurementUnit = 'PIECE' | 'SET' | 'METER' | 'LITER' | 'CARTON';
export type AttributeDataType = 'TEXT' | 'NUMBER' | 'SELECT' | 'BOOLEAN';

export interface CategoryAttributeDto {
  id: string;
  key: string;
  labelAr: string;
  dataType: AttributeDataType;
  unitAr: string | null;
  selectOptions: string[] | null;
  isRequired: boolean;
  sortOrder: number;
}

export interface CategoryDto {
  id: string;
  code: string;
  nameAr: string;
  nameEn: string | null;
  parentId: string | null;
  sortOrder: number;
  isArchived: boolean;
  attributes: CategoryAttributeDto[];
}

export interface ProductAttributeValueDto {
  attributeId: string;
  key: string;
  labelAr: string;
  unitAr: string | null;
  valueText: string;
}

/**
 * Product DTO returned by `/api/v1/catalog/products`.
 * `purchaseCost` and `movingAvgCost` are strictly `null` when returned to STAFF (OD-03 / ERP-03).
 */
export interface ProductDto {
  id: string;
  internalCode: string;
  nameAr: string;
  nameEn: string | null;
  productType: ProductType;
  categoryId: string;
  categoryNameAr: string;
  unit: MeasurementUnit;
  brand: string | null;
  model: string | null;
  storageNote: string | null;
  purchaseCost: number | null;
  movingAvgCost: number | null;
  retailPrice: number;
  wholesalePrice: number | null;
  minStockAlert: number;
  availableQty: number;
  isActive: boolean;
  notes: string | null;
  attributes: ProductAttributeValueDto[];
}

/**
 * Single source of truth for allowed operating expense categories (M3).
 * Excludes stock purchases deliberately so goods bought for resale cannot be
 * double-counted against operational profit (FR-REP-03).
 */
export const EXPENSE_CATEGORIES = [
  'إيجار',
  'كهرباء ومياه',
  'مواصلات ونقل',
  'صيانة محل ومعدات',
  'مرتبات وسلف',
  'نثريات',
  'مصروف تشغيل',
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
