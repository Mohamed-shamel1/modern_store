import request from 'supertest';
import { describe, expect, it } from 'vitest';
import type { CategoryDto, ProductDto } from '@modern-store/shared-types';
import { createApp } from '../app.js';
import type { CatalogRepository } from '../services/catalog.repository.js';
import { SessionStore } from '../services/identity.repository.js';

function createInMemoryCatalogFixture() {
  const categories: CategoryDto[] = [
    {
      id: 'cat-1',
      code: 'CAT_SPARES_MECH',
      nameAr: 'قطع غيار ميكانيكية للضواغط',
      nameEn: 'Compressor Mechanical Spares',
      parentId: null,
      sortOrder: 1,
      isArchived: false,
      attributes: [],
    },
  ];
  const products: ProductDto[] = [];
  const openingMovements: Array<{ productId: string; type: 'OPENING'; qty: number }> = [];

  const catalogRepo: CatalogRepository = {
    async listCategories() {
      return categories;
    },
    async createCategory(input) {
      const cat: CategoryDto = {
        id: `cat-${categories.length + 1}`,
        code: input.code,
        nameAr: input.nameAr,
        nameEn: input.nameEn,
        parentId: input.parentId,
        sortOrder: categories.length + 1,
        isArchived: false,
        attributes: [],
      };
      categories.push(cat);
      return cat;
    },
    async addCategoryAttribute(categoryId, input) {
      const cat = categories.find((c) => c.id === categoryId);
      if (!cat) return null;
      const attr = {
        id: `attr-${cat.attributes.length + 1}`,
        key: input.key,
        labelAr: input.labelAr,
        dataType: input.dataType,
        unitAr: input.unitAr,
        selectOptions: input.selectOptions,
        isRequired: input.isRequired,
        sortOrder: cat.attributes.length + 1,
      };
      cat.attributes.push(attr);
      return attr;
    },
    async archiveCategory(categoryId) {
      const cat = categories.find((c) => c.id === categoryId);
      if (!cat) return null;
      cat.isArchived = true;
      return cat;
    },
    async listProducts() {
      return products;
    },
    async createProduct(input) {
      const id = `prd-${products.length + 1}`;
      const product: ProductDto = {
        id,
        internalCode: input.internalCode,
        nameAr: input.nameAr,
        nameEn: input.nameEn,
        productType: input.productType,
        categoryId: input.categoryId,
        categoryNameAr: categories.find((c) => c.id === input.categoryId)?.nameAr ?? '',
        unit: input.unit,
        brand: input.brand,
        model: input.model,
        storageNote: input.storageNote,
        purchaseCost: input.purchaseCost,
        movingAvgCost: input.purchaseCost,
        retailPrice: input.retailPrice,
        wholesalePrice: input.wholesalePrice,
        minStockAlert: input.minStockAlert,
        availableQty: input.productType === 'SERVICE' ? 0 : input.openingQty,
        isActive: true,
        notes: input.notes,
        attributes: [],
      };
      products.push(product);
      if (input.productType !== 'SERVICE' && input.openingQty > 0) {
        openingMovements.push({ productId: id, type: 'OPENING', qty: input.openingQty });
      }
      return product;
    },
    async updateProduct(productId, input) {
      const p = products.find((item) => item.id === productId);
      if (!p) return null;
      Object.assign(p, input);
      // Note: availableQty is intentionally untouched!
      return p;
    },
  };

  const sessions = new SessionStore();
  const ownerToken = sessions.create({
    userId: 'u-owner',
    employeeId: 'e-owner',
    username: 'owner',
    displayNameAr: 'صاحب المحل',
    role: 'OWNER',
    mustChangePin: false,
  }).token;
  const staffToken = sessions.create({
    userId: 'u-staff',
    employeeId: 'e-staff',
    username: 'staff1',
    displayNameAr: 'موظف تشغيل',
    role: 'STAFF',
    mustChangePin: false,
  }).token;

  return {
    app: createApp({ catalogRepo, sessions }),
    ownerToken,
    staffToken,
    openingMovements,
  };
}

describe('Phase 04 Catalog API: Opening Stock Ledger & STAFF Cost Redaction', () => {
  it('posts OPENING movement on product creation, preserves stock on metadata edit, and redacts cost for STAFF', async () => {
    const { app, ownerToken, staffToken, openingMovements } = createInMemoryCatalogFixture();

    // STAFF blocked from creating products
    await request(app)
      .post('/api/v1/catalog/products')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        internalCode: 'PRD-X',
        nameAr: 'محاولة غير مصرح بها',
        productType: 'SPARE_PART',
        categoryId: 'cat-1',
        retailPrice: 100,
      })
      .expect(403);

    // Reject SERVICE with openingQty > 0
    await request(app)
      .post('/api/v1/catalog/products')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        internalCode: 'SRV-001',
        nameAr: 'مصنعية صيانة كمبروسر',
        productType: 'SERVICE',
        categoryId: 'cat-1',
        retailPrice: 250,
        openingQty: 3,
      })
      .expect(400);

    // OWNER creates spare part with opening stock = 5
    const createRes = await request(app)
      .post('/api/v1/catalog/products')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        internalCode: 'PRD-0001',
        nameAr: 'طقم جوانات رأس كمبروسر',
        productType: 'SPARE_PART',
        categoryId: 'cat-1',
        unit: 'SET',
        purchaseCost: 120,
        retailPrice: 200,
        openingQty: 5,
      })
      .expect(201);

    expect(createRes.body.product.availableQty).toBe(5);
    expect(openingMovements).toHaveLength(1);
    expect(openingMovements[0]).toEqual({ productId: 'prd-1', type: 'OPENING', qty: 5 });

    // Editing product price never overwrites stock balance
    const editRes = await request(app)
      .patch('/api/v1/catalog/products/prd-1')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ retailPrice: 220 })
      .expect(200);
    expect(editRes.body.product.availableQty).toBe(5);
    expect(editRes.body.product.retailPrice).toBe(220);

    // OWNER sees purchase cost
    const ownerList = await request(app)
      .get('/api/v1/catalog/products')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(ownerList.body.products[0].purchaseCost).toBe(120);

    // STAFF sees retail price & availability, NEVER purchaseCost or movingAvgCost
    const staffList = await request(app)
      .get('/api/v1/catalog/products')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(200);
    expect(staffList.body.products[0].purchaseCost).toBeNull();
    expect(staffList.body.products[0].movingAvgCost).toBeNull();
    expect(staffList.body.products[0].retailPrice).toBe(220);
  });
});
