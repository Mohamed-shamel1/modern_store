/**
 * Shared application constants, Arabic terminology dictionary, and network defaults.
 */
export const APP_METADATA = {
  brandNameAr: 'مودرن أستور',
  brandSubtitleAr: 'معدات ومستلزمات مغاسل السيارات وضواغط الهواء',
  brandNameEn: 'MODERN STORE',
  defaultCurrency: 'EGP',
  defaultCurrencySymbolAr: 'ج.م',
  defaultLocale: 'ar-EG',
  defaultTimezone: 'Africa/Cairo',
  defaultApiHost: '127.0.0.1',
  defaultApiPort: 4100,
  apiBasePath: '/api/v1',
} as const;

/**
 * Mandatory plain-Arabic UI labels approved by Product Owner (Section 07).
 */
export const APPROVED_ARABIC_TERMS = {
  dashboard: 'الرئيسية',
  newSale: 'بيع جديد',
  addProduct: 'إضافة منتج',
  products: 'المنتجات',
  inventory: 'المخزون',
  stocktaking: 'الجرد',
  purchases: 'المشتريات',
  assembleDevice: 'تجميع جهاز',
  bomTemplates: 'مكونات التجميع',
  maintenanceIntake: 'استلام جهاز للصيانة',
  maintenanceOrders: 'طلبات الصيانة',
  customers: 'العملاء',
  suppliers: 'الموردون',
  expenses: 'المصروفات',
  treasury: 'الخزينة',
  reports: 'التقارير',
  customerReceivables: 'فلوس عند العملاء',
  supplierPayables: 'فلوس للموردين',
  settingsAndBackup: 'الإعدادات والنسخ الاحتياطي',
} as const;
