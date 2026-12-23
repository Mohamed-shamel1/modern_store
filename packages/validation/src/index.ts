import { z } from 'zod';

/**
 * Arabic-first validation message helpers and shared Zod schemas.
 */
export const ARABIC_VALIDATION_MESSAGES = {
  required: 'هذا الحقل مطلوب',
  invalidNumber: 'يرجى إدخال رقم صحيح',
  nonNegative: 'لا يمكن أن تكون القيمة سالبة',
  pinFormat: 'رمز الدخول يجب أن يتكون من 4 إلى 8 أرقام فقط',
  weakBootstrapPin: 'لا يمكن استخدام رمز الدخول الافتراضي 1234 — يرجى اختيار رمز جديد خاص بك',
  pinMismatch: 'رمز الدخول الجديد غير متطابق في الحقلين',
  commissionRange: 'نسبة العمولة يجب أن تكون بين 0% و 100%',
} as const;

export const fixedUserRoleSchema = z.enum(['OWNER', 'STAFF']);

export const pinFormatSchema = z
  .string({ required_error: ARABIC_VALIDATION_MESSAGES.required })
  .regex(/^\d{4,8}$/, ARABIC_VALIDATION_MESSAGES.pinFormat);

export const loginRequestSchema = z.object({
  username: z.string().trim().min(1, ARABIC_VALIDATION_MESSAGES.required),
  pin: pinFormatSchema,
});

export const changePinRequestSchema = z
  .object({
    currentPin: pinFormatSchema,
    newPin: pinFormatSchema.refine((val) => val !== '1234', {
      message: ARABIC_VALIDATION_MESSAGES.weakBootstrapPin,
    }),
    confirmNewPin: pinFormatSchema,
  })
  .refine((data) => data.newPin === data.confirmNewPin, {
    message: ARABIC_VALIDATION_MESSAGES.pinMismatch,
    path: ['confirmNewPin'],
  });

export const createEmployeeSchema = z.object({
  fullName: z.string().trim().min(2, 'اسم الموظف مطلوب (حرفين على الأقل)').max(160),
  jobTitleAr: z.string().trim().max(100).optional().nullable(),
  phone: z.string().trim().max(40).optional().nullable(),
  commissionRatePct: z
    .number({ invalid_type_error: ARABIC_VALIDATION_MESSAGES.invalidNumber })
    .min(0, ARABIC_VALIDATION_MESSAGES.commissionRange)
    .max(100, ARABIC_VALIDATION_MESSAGES.commissionRange)
    .default(0),
  notes: z.string().trim().max(500).optional().nullable(),
});

export const updateEmployeeSchema = createEmployeeSchema.partial().extend({
  isActive: z.boolean().optional(),
});

export const assignLoginAccountSchema = z.object({
  username: z
    .string()
    .trim()
    .min(2, 'اسم المستخدم مطلوب (حرفين على الأقل)')
    .max(60)
    .regex(/^[a-zA-Z0-9._-]+$/, 'اسم المستخدم يقبل أحرف إنجليزية وأرقام فقط'),
  role: fixedUserRoleSchema,
  pin: pinFormatSchema,
  mustChangePin: z.boolean().optional().default(true),
});

export const systemHealthResponseSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  service: z.literal('modern-store-erp-backend'),
  version: z.string(),
  phase: z.string(),
  offlineFirst: z.literal(true),
  locale: z.literal('ar-EG'),
  timezone: z.literal('Africa/Cairo'),
  currency: z.literal('EGP'),
  timestampUtc: z.string(),
  uptimeSeconds: z.number().nonnegative(),
  database: z.object({
    provider: z.literal('postgresql'),
    status: z.enum(['connected', 'unavailable', 'unconfigured']),
    latencyMs: z.number().nullable(),
    messageAr: z.string(),
  }),
  storage: z.object({
    runtimeDirConfigured: z.boolean(),
    messageAr: z.string(),
  }),
});

export const productTypeSchema = z.enum(['READY_GOOD', 'ASSEMBLED_GOOD', 'SPARE_PART', 'SERVICE']);
export const measurementUnitSchema = z.enum(['PIECE', 'SET', 'METER', 'LITER', 'CARTON']);
export const attributeDataTypeSchema = z.enum(['TEXT', 'NUMBER', 'SELECT', 'BOOLEAN']);

export const createCategorySchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, 'كود التصنيف مطلوب')
    .max(40)
    .regex(/^[A-Z0-9_]+$/, 'كود التصنيف يقبل أحرف إنجليزية كبيرة وأرقام وشرطة سفلية فقط'),
  nameAr: z.string().trim().min(2, 'اسم التصنيف بالعربية مطلوب').max(120),
  nameEn: z.string().trim().max(120).optional().nullable(),
  parentId: z.string().uuid().optional().nullable(),
});

export const createCategoryAttributeSchema = z.object({
  key: z
    .string()
    .trim()
    .min(2, 'المفتاح الفني للخاصية مطلوب')
    .max(60)
    .regex(/^[a-z0-9_]+$/, 'مفتاح الخاصية يقبل أحرف إنجليزية صغيرة وأرقام وشرطة سفلية'),
  labelAr: z.string().trim().min(2, 'اسم الخاصية بالعربية مطلوب').max(120),
  dataType: attributeDataTypeSchema,
  unitAr: z.string().trim().max(40).optional().nullable(),
  selectOptions: z.array(z.string().trim().min(1)).optional().nullable(),
  isRequired: z.boolean().optional().default(false),
});

export const createProductSchema = z
  .object({
    internalCode: z.string().trim().min(2, 'الكود الداخلي مطلوب').max(60),
    nameAr: z.string().trim().min(2, 'اسم المنتج بالعربية مطلوب').max(200),
    nameEn: z.string().trim().max(200).optional().nullable(),
    productType: productTypeSchema,
    categoryId: z.string().min(1, 'يرجى اختيار التصنيف'),
    unit: measurementUnitSchema.default('PIECE'),
    brand: z.string().trim().max(100).optional().nullable(),
    model: z.string().trim().max(100).optional().nullable(),
    storageNote: z.string().trim().max(120).optional().nullable(),
    purchaseCost: z
      .number({ invalid_type_error: ARABIC_VALIDATION_MESSAGES.invalidNumber })
      .min(0, ARABIC_VALIDATION_MESSAGES.nonNegative)
      .default(0),
    retailPrice: z
      .number({ invalid_type_error: ARABIC_VALIDATION_MESSAGES.invalidNumber })
      .min(0, ARABIC_VALIDATION_MESSAGES.nonNegative),
    wholesalePrice: z
      .number({ invalid_type_error: ARABIC_VALIDATION_MESSAGES.invalidNumber })
      .min(0, ARABIC_VALIDATION_MESSAGES.nonNegative)
      .optional()
      .nullable(),
    openingQty: z
      .number({ invalid_type_error: ARABIC_VALIDATION_MESSAGES.invalidNumber })
      .min(0, ARABIC_VALIDATION_MESSAGES.nonNegative)
      .optional()
      .default(0),
    openingLocationId: z.string().optional().nullable(),
    minStockAlert: z
      .number({ invalid_type_error: ARABIC_VALIDATION_MESSAGES.invalidNumber })
      .min(0, ARABIC_VALIDATION_MESSAGES.nonNegative)
      .optional()
      .default(0),
    notes: z.string().trim().max(500).optional().nullable(),
    attributes: z
      .array(
        z.object({
          attributeId: z.string().min(1),
          valueText: z.string().trim().max(255),
        }),
      )
      .optional()
      .default([]),
  })
  .refine((data) => !(data.productType === 'SERVICE' && data.openingQty > 0), {
    message: 'الخدمات لا تحتوي على كمية مخزون افتتاحية',
    path: ['openingQty'],
  });

export const updateProductSchema = z.object({
  nameAr: z.string().trim().min(2).max(200).optional(),
  nameEn: z.string().trim().max(200).optional().nullable(),
  categoryId: z.string().min(1).optional(),
  unit: measurementUnitSchema.optional(),
  brand: z.string().trim().max(100).optional().nullable(),
  model: z.string().trim().max(100).optional().nullable(),
  storageNote: z.string().trim().max(120).optional().nullable(),
  purchaseCost: z.number().min(0).optional(),
  retailPrice: z.number().min(0).optional(),
  wholesalePrice: z.number().min(0).optional().nullable(),
  minStockAlert: z.number().min(0).optional(),
  isActive: z.boolean().optional(),
  notes: z.string().trim().max(500).optional().nullable(),
});
