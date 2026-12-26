import fs from 'node:fs';
import path from 'node:path';
import { Router, type Response } from 'express';
import { z } from 'zod';
import {
  createCategoryAttributeSchema,
  createCategorySchema,
  createProductSchema,
  updateProductSchema,
} from '@modern-store/validation';
import type { ApiErrorResponse, ProductType } from '@modern-store/shared-types';
import { resolveRuntimeDataRoot } from '../services/storage.service.js';
import { type AuthenticatedRequest, createAuthMiddleware } from '../middleware/auth.middleware.js';
import {
  type CatalogRepository,
  redactProductCostsForRole,
} from '../services/catalog.repository.js';
import { getPrismaClient } from '../services/database.service.js';
import { DatabaseUnavailableError, type SessionStore } from '../services/identity.repository.js';

function handleCatalogError(error: unknown, res: Response): void {
  if (error instanceof DatabaseUnavailableError) {
    const err: ApiErrorResponse = {
      code: 'DATABASE_UNAVAILABLE',
      messageAr: 'قاعدة البيانات المحلية غير متصلة حالياً — يرجى تشغيل PostgreSQL أولاً',
    };
    res.status(503).json(err);
    return;
  }
  const err: ApiErrorResponse = {
    code: 'INTERNAL_ERROR',
    messageAr: 'حدث خطأ أثناء معالجة بيانات المنتجات والتصنيفات',
  };
  res.status(500).json(err);
}

export function createCatalogRouter(repo: CatalogRepository, sessions: SessionStore): Router {
  const router = Router();
  const { requireAuth, requireRole } = createAuthMiddleware(sessions);

  router.get('/products/:id/image', async (req, res) => {
    const productId = typeof req.params.id === 'string' ? req.params.id : '';
    if (!/^[0-9a-f-]{36}$/i.test(productId)) {
      res.status(404).json({ code: 'IMAGE_NOT_FOUND', messageAr: 'الصورة غير موجودة' });
      return;
    }
    const imagesDir = path.join(resolveRuntimeDataRoot(), 'product-images');
    for (const ext of ['jpg', 'png', 'webp']) {
      const candidate = path.join(imagesDir, `${productId}.${ext}`);
      if (fs.existsSync(candidate)) {
        res.sendFile(candidate);
        return;
      }
    }
    res.status(404).json({ code: 'IMAGE_NOT_FOUND', messageAr: 'لا توجد صورة محفوظة لهذا المنتج' });
  });

  router.use(requireAuth());

  // Categories (readable by OWNER & STAFF; writable by OWNER only)
  router.get('/categories', async (req, res) => {
    try {
      const includeArchived = req.query.includeArchived === 'true';
      const categories = await repo.listCategories(includeArchived);
      res.status(200).json({ categories });
    } catch (error) {
      handleCatalogError(error, res);
    }
  });

  router.post('/categories', requireRole('OWNER'), async (req, res) => {
    const parsed = createCategorySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        code: 'VALIDATION_ERROR',
        messageAr: parsed.error.issues[0]?.message ?? 'بيانات التصنيف غير صحيحة',
      });
      return;
    }
    try {
      const category = await repo.createCategory({
        code: parsed.data.code,
        nameAr: parsed.data.nameAr,
        nameEn: parsed.data.nameEn ?? null,
        parentId: parsed.data.parentId ?? null,
      });
      res.status(201).json({ category });
    } catch (error) {
      handleCatalogError(error, res);
    }
  });

  router.post('/categories/:id/attributes', requireRole('OWNER'), async (req, res) => {
    const categoryId = typeof req.params.id === 'string' ? req.params.id : null;
    if (!categoryId) {
      res.status(400).json({ code: 'INVALID_ID', messageAr: 'معرف التصنيف غير صحيح' });
      return;
    }
    const parsed = createCategoryAttributeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        code: 'VALIDATION_ERROR',
        messageAr: parsed.error.issues[0]?.message ?? 'بيانات الخاصية غير صحيحة',
      });
      return;
    }
    try {
      const attribute = await repo.addCategoryAttribute(categoryId, {
        key: parsed.data.key,
        labelAr: parsed.data.labelAr,
        dataType: parsed.data.dataType,
        unitAr: parsed.data.unitAr ?? null,
        selectOptions: parsed.data.selectOptions ?? null,
        isRequired: parsed.data.isRequired,
      });
      if (!attribute) {
        res.status(404).json({ code: 'CATEGORY_NOT_FOUND', messageAr: 'التصنيف غير موجود' });
        return;
      }
      res.status(201).json({ attribute });
    } catch (error) {
      handleCatalogError(error, res);
    }
  });

  router.post('/categories/:id/archive', requireRole('OWNER'), async (req, res) => {
    const categoryId = typeof req.params.id === 'string' ? req.params.id : null;
    if (!categoryId) {
      res.status(400).json({ code: 'INVALID_ID', messageAr: 'معرف التصنيف غير صحيح' });
      return;
    }
    try {
      const category = await repo.archiveCategory(categoryId);
      if (!category) {
        res.status(404).json({ code: 'CATEGORY_NOT_FOUND', messageAr: 'التصنيف غير موجود' });
        return;
      }
      res.status(200).json({ category });
    } catch (error) {
      handleCatalogError(error, res);
    }
  });

  // Products (purchaseCost/movingAvgCost strictly redacted for STAFF)
  router.get('/products', async (req: AuthenticatedRequest, res) => {
    try {
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const categoryId =
        typeof req.query.categoryId === 'string' ? req.query.categoryId : undefined;
      const productType =
        typeof req.query.productType === 'string'
          ? (req.query.productType as ProductType)
          : undefined;
      const includeInactive = req.query.includeInactive === 'true';

      const products = await repo.listProducts({
        search,
        categoryId,
        productType,
        includeInactive,
      });
      const role = req.authUser!.role;
      res.status(200).json({
        products: products.map((p) => redactProductCostsForRole(p, role)),
      });
    } catch (error) {
      handleCatalogError(error, res);
    }
  });

  router.post('/products', requireRole('OWNER'), async (req: AuthenticatedRequest, res) => {
    const parsed = createProductSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        code: 'VALIDATION_ERROR',
        messageAr: parsed.error.issues[0]?.message ?? 'بيانات المنتج غير صحيحة',
      });
      return;
    }
    try {
      const product = await repo.createProduct({
        internalCode: parsed.data.internalCode,
        nameAr: parsed.data.nameAr,
        nameEn: parsed.data.nameEn ?? null,
        productType: parsed.data.productType,
        categoryId: parsed.data.categoryId,
        unit: parsed.data.unit,
        brand: parsed.data.brand ?? null,
        model: parsed.data.model ?? null,
        storageNote: parsed.data.storageNote ?? null,
        purchaseCost: parsed.data.purchaseCost,
        retailPrice: parsed.data.retailPrice,
        wholesalePrice: parsed.data.wholesalePrice ?? null,
        openingQty: parsed.data.openingQty,
        openingLocationId: parsed.data.openingLocationId ?? null,
        minStockAlert: parsed.data.minStockAlert,
        notes: parsed.data.notes ?? null,
        attributes: parsed.data.attributes,
        actorId: req.authUser!.userId,
      });
      res.status(201).json({ product });
    } catch (error) {
      handleCatalogError(error, res);
    }
  });

  router.patch('/products/:id', requireRole('OWNER'), async (req, res) => {
    const productId = typeof req.params.id === 'string' ? req.params.id : null;
    if (!productId) {
      res.status(400).json({ code: 'INVALID_ID', messageAr: 'معرف المنتج غير صحيح' });
      return;
    }
    const parsed = updateProductSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        code: 'VALIDATION_ERROR',
        messageAr: parsed.error.issues[0]?.message ?? 'بيانات التعديل غير صحيحة',
      });
      return;
    }
    try {
      const product = await repo.updateProduct(productId, parsed.data);
      if (!product) {
        res.status(404).json({ code: 'PRODUCT_NOT_FOUND', messageAr: 'المنتج غير موجود' });
        return;
      }
      res.status(200).json({ product });
    } catch (error) {
      handleCatalogError(error, res);
    }
  });

  // N1: Persist product images on disk in runtime-data/product-images + PostgreSQL product_images
  const uploadImageSchema = z.object({
    dataUrl: z
      .string()
      .min(20)
      .refine((v) => /^data:image\/(jpeg|jpg|png|webp);base64,/i.test(v), {
        message: 'يجب أن تكون الصورة بصيغة JPG أو PNG أو WebP',
      }),
  });

  router.post('/products/:id/image', requireRole('OWNER'), async (req, res) => {
    const productId = typeof req.params.id === 'string' ? req.params.id : '';
    if (!/^[0-9a-f-]{36}$/i.test(productId)) {
      res.status(400).json({ code: 'INVALID_ID', messageAr: 'معرف المنتج غير صحيح' });
      return;
    }
    const parsed = uploadImageSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        code: 'VALIDATION_ERROR',
        messageAr: parsed.error.issues[0]?.message ?? 'بيانات الصورة غير صحيحة',
      });
      return;
    }
    try {
      const match = /^data:image\/(jpeg|jpg|png|webp);base64,(.+)$/i.exec(parsed.data.dataUrl);
      if (!match?.[2]) {
        res.status(400).json({ code: 'INVALID_IMAGE', messageAr: 'تعذر قراءة الصورة' });
        return;
      }
      const ext =
        match[1]?.toLowerCase() === 'png'
          ? 'png'
          : match[1]?.toLowerCase() === 'webp'
            ? 'webp'
            : 'jpg';
      const imagesDir = path.join(resolveRuntimeDataRoot(), 'product-images');
      fs.mkdirSync(imagesDir, { recursive: true });
      const fileName = `${productId}.${ext}`;
      const absPath = path.join(imagesDir, fileName);
      const buffer = Buffer.from(match[2], 'base64');
      fs.writeFileSync(absPath, buffer);

      const prisma = getPrismaClient();
      if (prisma) {
        await prisma.productImage.deleteMany({ where: { productId } });
        await prisma.productImage.create({
          data: {
            productId,
            relativePath: `product-images/${fileName}`,
            isPrimary: true,
          },
        });
      }

      res.status(200).json({
        saved: true,
        relativePath: `product-images/${fileName}`,
        sizeBytes: buffer.length,
      });
    } catch (error) {
      handleCatalogError(error, res);
    }
  });

  return router;
}
