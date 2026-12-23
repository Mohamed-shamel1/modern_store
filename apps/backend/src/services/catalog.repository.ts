import type {
  AttributeDataType,
  CategoryAttributeDto,
  CategoryDto,
  MeasurementUnit,
  ProductDto,
  ProductType,
} from '@modern-store/shared-types';
import { getPrismaClient } from './database.service.js';
import { DatabaseUnavailableError } from './identity.repository.js';

export interface CreateProductInput {
  internalCode: string;
  nameAr: string;
  nameEn: string | null;
  productType: ProductType;
  categoryId: string;
  unit: MeasurementUnit;
  brand: string | null;
  model: string | null;
  storageNote: string | null;
  purchaseCost: number;
  retailPrice: number;
  wholesalePrice: number | null;
  openingQty: number;
  openingLocationId: string | null;
  minStockAlert: number;
  notes: string | null;
  attributes: Array<{ attributeId: string; valueText: string }>;
  actorId: string;
}

export interface ProductListFilter {
  search?: string;
  categoryId?: string;
  productType?: ProductType;
  includeInactive?: boolean;
}

export interface CatalogRepository {
  listCategories(includeArchived?: boolean): Promise<CategoryDto[]>;
  createCategory(input: {
    code: string;
    nameAr: string;
    nameEn: string | null;
    parentId: string | null;
  }): Promise<CategoryDto>;
  addCategoryAttribute(
    categoryId: string,
    input: {
      key: string;
      labelAr: string;
      dataType: AttributeDataType;
      unitAr: string | null;
      selectOptions: string[] | null;
      isRequired: boolean;
    },
  ): Promise<CategoryAttributeDto | null>;
  archiveCategory(categoryId: string): Promise<CategoryDto | null>;
  listProducts(filter: ProductListFilter): Promise<ProductDto[]>;
  createProduct(input: CreateProductInput): Promise<ProductDto>;
  updateProduct(
    productId: string,
    input: Partial<
      Pick<
        CreateProductInput,
        | 'nameAr'
        | 'nameEn'
        | 'categoryId'
        | 'unit'
        | 'brand'
        | 'model'
        | 'storageNote'
        | 'purchaseCost'
        | 'retailPrice'
        | 'wholesalePrice'
        | 'minStockAlert'
        | 'notes'
      >
    > & { isActive?: boolean },
  ): Promise<ProductDto | null>;
}

/**
 * Strips confidential purchase/inventory cost fields before sending responses to STAFF (OD-03).
 */
export function redactProductCostsForRole(
  product: ProductDto,
  role: 'OWNER' | 'STAFF',
): ProductDto {
  if (role === 'OWNER') {
    return product;
  }
  return {
    ...product,
    purchaseCost: null,
    movingAvgCost: null,
  };
}

function toNum(value: { toNumber: () => number } | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  return typeof value === 'number' ? value : value.toNumber();
}

export class PrismaCatalogRepository implements CatalogRepository {
  private getClient() {
    const client = getPrismaClient();
    if (!client) {
      throw new DatabaseUnavailableError();
    }
    return client;
  }

  async listCategories(includeArchived = false): Promise<CategoryDto[]> {
    const client = this.getClient();
    const rows = await client.category.findMany({
      where: includeArchived ? {} : { isArchived: false },
      orderBy: [{ sortOrder: 'asc' }, { nameAr: 'asc' }],
      include: {
        attributes: {
          orderBy: [{ sortOrder: 'asc' }, { labelAr: 'asc' }],
        },
      },
    });
    return rows.map((cat) => ({
      id: cat.id,
      code: cat.code,
      nameAr: cat.nameAr,
      nameEn: cat.nameEn,
      parentId: cat.parentId,
      sortOrder: cat.sortOrder,
      isArchived: cat.isArchived,
      attributes: cat.attributes.map((attr) => ({
        id: attr.id,
        key: attr.key,
        labelAr: attr.labelAr,
        dataType: attr.dataType,
        unitAr: attr.unitAr,
        selectOptions: Array.isArray(attr.selectOptions) ? (attr.selectOptions as string[]) : null,
        isRequired: attr.isRequired,
        sortOrder: attr.sortOrder,
      })),
    }));
  }

  async createCategory(input: {
    code: string;
    nameAr: string;
    nameEn: string | null;
    parentId: string | null;
  }): Promise<CategoryDto> {
    const client = this.getClient();
    const row = await client.category.create({
      data: input,
      include: { attributes: true },
    });
    return {
      id: row.id,
      code: row.code,
      nameAr: row.nameAr,
      nameEn: row.nameEn,
      parentId: row.parentId,
      sortOrder: row.sortOrder,
      isArchived: row.isArchived,
      attributes: [],
    };
  }

  async addCategoryAttribute(
    categoryId: string,
    input: {
      key: string;
      labelAr: string;
      dataType: AttributeDataType;
      unitAr: string | null;
      selectOptions: string[] | null;
      isRequired: boolean;
    },
  ): Promise<CategoryAttributeDto | null> {
    const client = this.getClient();
    const category = await client.category.findUnique({ where: { id: categoryId } });
    if (!category) return null;

    const attr = await client.categoryAttribute.create({
      data: {
        categoryId,
        key: input.key,
        labelAr: input.labelAr,
        dataType: input.dataType,
        unitAr: input.unitAr,
        selectOptions: input.selectOptions ?? undefined,
        isRequired: input.isRequired,
      },
    });
    return {
      id: attr.id,
      key: attr.key,
      labelAr: attr.labelAr,
      dataType: attr.dataType,
      unitAr: attr.unitAr,
      selectOptions: Array.isArray(attr.selectOptions) ? (attr.selectOptions as string[]) : null,
      isRequired: attr.isRequired,
      sortOrder: attr.sortOrder,
    };
  }

  async archiveCategory(categoryId: string): Promise<CategoryDto | null> {
    const client = this.getClient();
    const existing = await client.category.findUnique({ where: { id: categoryId } });
    if (!existing) return null;

    const row = await client.category.update({
      where: { id: categoryId },
      data: { isArchived: true },
      include: { attributes: true },
    });
    return {
      id: row.id,
      code: row.code,
      nameAr: row.nameAr,
      nameEn: row.nameEn,
      parentId: row.parentId,
      sortOrder: row.sortOrder,
      isArchived: row.isArchived,
      attributes: row.attributes.map((attr) => ({
        id: attr.id,
        key: attr.key,
        labelAr: attr.labelAr,
        dataType: attr.dataType,
        unitAr: attr.unitAr,
        selectOptions: Array.isArray(attr.selectOptions) ? (attr.selectOptions as string[]) : null,
        isRequired: attr.isRequired,
        sortOrder: attr.sortOrder,
      })),
    };
  }

  async listProducts(filter: ProductListFilter): Promise<ProductDto[]> {
    const client = this.getClient();
    const search = filter.search?.trim();
    const rows = await client.product.findMany({
      where: {
        ...(filter.includeInactive ? {} : { isActive: true }),
        ...(filter.categoryId ? { categoryId: filter.categoryId } : {}),
        ...(filter.productType ? { productType: filter.productType } : {}),
        ...(search
          ? {
              OR: [
                { nameAr: { contains: search, mode: 'insensitive' } },
                { nameEn: { contains: search, mode: 'insensitive' } },
                { internalCode: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: [{ nameAr: 'asc' }],
      include: {
        category: { select: { nameAr: true } },
        stockBalances: { select: { onHandQty: true, reservedQty: true } },
        attributeValues: {
          include: { attribute: { select: { key: true, labelAr: true, unitAr: true } } },
        },
      },
    });

    return rows.map((p) => {
      const availableQty = p.stockBalances.reduce(
        (sum, b) => sum + (toNum(b.onHandQty) - toNum(b.reservedQty)),
        0,
      );
      return {
        id: p.id,
        internalCode: p.internalCode,
        nameAr: p.nameAr,
        nameEn: p.nameEn,
        productType: p.productType,
        categoryId: p.categoryId,
        categoryNameAr: p.category.nameAr,
        unit: p.unit,
        brand: p.brand,
        model: p.model,
        storageNote: p.storageNote,
        purchaseCost: toNum(p.purchaseCost),
        movingAvgCost: toNum(p.movingAvgCost),
        retailPrice: toNum(p.retailPrice),
        wholesalePrice: p.wholesalePrice === null ? null : toNum(p.wholesalePrice),
        minStockAlert: toNum(p.minStockAlert),
        availableQty,
        isActive: p.isActive,
        notes: p.notes,
        attributes: p.attributeValues.map((av) => ({
          attributeId: av.attributeId,
          key: av.attribute.key,
          labelAr: av.attribute.labelAr,
          unitAr: av.attribute.unitAr,
          valueText: av.valueText,
        })),
      };
    });
  }

  async createProduct(input: CreateProductInput): Promise<ProductDto> {
    const client = this.getClient();

    return client.$transaction(async (tx) => {
      const created = await tx.product.create({
        data: {
          internalCode: input.internalCode,
          nameAr: input.nameAr,
          nameEn: input.nameEn,
          productType: input.productType,
          categoryId: input.categoryId,
          unit: input.unit,
          brand: input.brand,
          model: input.model,
          storageNote: input.storageNote,
          purchaseCost: input.purchaseCost,
          movingAvgCost: input.purchaseCost,
          retailPrice: input.retailPrice,
          wholesalePrice: input.wholesalePrice,
          minStockAlert: input.minStockAlert,
          notes: input.notes,
          attributeValues:
            input.attributes.length > 0
              ? {
                  create: input.attributes.map((a) => ({
                    attributeId: a.attributeId,
                    valueText: a.valueText,
                  })),
                }
              : undefined,
        },
        include: {
          category: { select: { nameAr: true } },
          attributeValues: {
            include: { attribute: { select: { key: true, labelAr: true, unitAr: true } } },
          },
        },
      });

      // Opening stock ALWAYS routes through an immutable OPENING StockMovement (FR-INV-01).
      let availableQty = 0;
      if (input.productType !== 'SERVICE' && input.openingQty > 0) {
        const defaultLocation = input.openingLocationId
          ? { id: input.openingLocationId }
          : await tx.location.findFirst({ where: { isDefault: true }, select: { id: true } });

        if (defaultLocation) {
          const now = new Date();
          await tx.stockBalance.create({
            data: {
              productId: created.id,
              locationId: defaultLocation.id,
              onHandQty: input.openingQty,
              reservedQty: 0,
              damagedQty: 0,
              lastMovementAt: now,
            },
          });

          await tx.stockMovement.create({
            data: {
              productId: created.id,
              locationId: defaultLocation.id,
              movementType: 'OPENING',
              qtyDelta: input.openingQty,
              balanceAfter: input.openingQty,
              unitCost: input.purchaseCost,
              totalCost: Number((input.openingQty * input.purchaseCost).toFixed(2)),
              referenceType: 'PRODUCT_OPENING',
              referenceId: created.id,
              referenceCode: created.internalCode,
              idempotencyKey: `OPENING:${created.id}`,
              reasonAr: 'رصيد افتتاحي عند إنشاء المنتج',
              actorId: input.actorId,
            },
          });
          availableQty = input.openingQty;
        }
      }

      return {
        id: created.id,
        internalCode: created.internalCode,
        nameAr: created.nameAr,
        nameEn: created.nameEn,
        productType: created.productType,
        categoryId: created.categoryId,
        categoryNameAr: created.category.nameAr,
        unit: created.unit,
        brand: created.brand,
        model: created.model,
        storageNote: created.storageNote,
        purchaseCost: toNum(created.purchaseCost),
        movingAvgCost: toNum(created.movingAvgCost),
        retailPrice: toNum(created.retailPrice),
        wholesalePrice: created.wholesalePrice === null ? null : toNum(created.wholesalePrice),
        minStockAlert: toNum(created.minStockAlert),
        availableQty,
        isActive: created.isActive,
        notes: created.notes,
        attributes: created.attributeValues.map((av) => ({
          attributeId: av.attributeId,
          key: av.attribute.key,
          labelAr: av.attribute.labelAr,
          unitAr: av.attribute.unitAr,
          valueText: av.valueText,
        })),
      };
    });
  }

  async updateProduct(
    productId: string,
    input: Partial<
      Pick<
        CreateProductInput,
        | 'nameAr'
        | 'nameEn'
        | 'categoryId'
        | 'unit'
        | 'brand'
        | 'model'
        | 'storageNote'
        | 'purchaseCost'
        | 'retailPrice'
        | 'wholesalePrice'
        | 'minStockAlert'
        | 'notes'
      >
    > & { isActive?: boolean },
  ): Promise<ProductDto | null> {
    const client = this.getClient();
    const existing = await client.product.findUnique({ where: { id: productId } });
    if (!existing) return null;

    // Metadata/price update ONLY — never mutates stock_balances directly (FR-INV-01).
    const p = await client.product.update({
      where: { id: productId },
      data: input,
      include: {
        category: { select: { nameAr: true } },
        stockBalances: { select: { onHandQty: true, reservedQty: true } },
        attributeValues: {
          include: { attribute: { select: { key: true, labelAr: true, unitAr: true } } },
        },
      },
    });

    const availableQty = p.stockBalances.reduce(
      (sum, b) => sum + (toNum(b.onHandQty) - toNum(b.reservedQty)),
      0,
    );

    return {
      id: p.id,
      internalCode: p.internalCode,
      nameAr: p.nameAr,
      nameEn: p.nameEn,
      productType: p.productType,
      categoryId: p.categoryId,
      categoryNameAr: p.category.nameAr,
      unit: p.unit,
      brand: p.brand,
      model: p.model,
      storageNote: p.storageNote,
      purchaseCost: toNum(p.purchaseCost),
      movingAvgCost: toNum(p.movingAvgCost),
      retailPrice: toNum(p.retailPrice),
      wholesalePrice: p.wholesalePrice === null ? null : toNum(p.wholesalePrice),
      minStockAlert: toNum(p.minStockAlert),
      availableQty,
      isActive: p.isActive,
      notes: p.notes,
      attributes: p.attributeValues.map((av) => ({
        attributeId: av.attributeId,
        key: av.attribute.key,
        labelAr: av.attribute.labelAr,
        unitAr: av.attribute.unitAr,
        valueText: av.valueText,
      })),
    };
  }
}
