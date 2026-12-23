/**
 * Pure Inventory & Costing Arithmetic Helpers (ERP-08, FR-INV-02, FR-PUR-02).
 * Uses integer piastre rounding to prevent IEEE-754 floating-point drift on EGP amounts.
 */

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function roundQty(value: number): number {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

/**
 * Moving Weighted Average (MWA) cost recalculation on incoming receipt.
 */
export function calculateMovingWeightedAverage(
  currentOnHandQty: number,
  currentMwaCost: number,
  receivedQty: number,
  incomingEffectiveUnitCost: number,
): number {
  if (receivedQty <= 0) {
    return roundMoney(currentMwaCost);
  }
  const safeCurrentQty = Math.max(0, currentOnHandQty);
  const totalQty = safeCurrentQty + receivedQty;
  if (totalQty <= 0) {
    return roundMoney(incomingEffectiveUnitCost);
  }
  const totalValue = safeCurrentQty * currentMwaCost + receivedQty * incomingEffectiveUnitCost;
  return roundMoney(totalValue / totalQty);
}

export interface LandedCostInputLine {
  id: string;
  netLineTotal: number;
  qty: number;
}

export interface AllocatedLandedCostLine {
  id: string;
  allocatedLandedCost: number;
  effectiveUnitCost: number;
}

/**
 * Allocates transport / landed purchase costs proportionally by net line subtotal,
 * reconciling rounding remainders on the largest/last line so total matches exactly.
 */
export function allocateLandedCosts(
  lines: LandedCostInputLine[],
  landedCostAmount: number,
): AllocatedLandedCostLine[] {
  if (lines.length === 0) {
    return [];
  }
  const totalBase = lines.reduce((sum, l) => sum + Math.max(0, l.netLineTotal), 0);
  const targetPiastres = Math.round(Math.max(0, landedCostAmount) * 100);

  if (targetPiastres === 0 || totalBase <= 0) {
    return lines.map((l) => ({
      id: l.id,
      allocatedLandedCost: 0,
      effectiveUnitCost: l.qty > 0 ? roundMoney(l.netLineTotal / l.qty) : 0,
    }));
  }

  let distributedPiastres = 0;
  const allocated = lines.map((line, index) => {
    const isLast = index === lines.length - 1;
    const linePiastres = isLast
      ? targetPiastres - distributedPiastres
      : Math.floor((targetPiastres * Math.max(0, line.netLineTotal)) / totalBase);
    distributedPiastres += linePiastres;

    const allocatedCost = linePiastres / 100;
    const effectiveTotal = line.netLineTotal + allocatedCost;
    return {
      id: line.id,
      allocatedLandedCost: roundMoney(allocatedCost),
      effectiveUnitCost: line.qty > 0 ? roundMoney(effectiveTotal / line.qty) : 0,
    };
  });

  return allocated;
}

export class InsufficientStockError extends Error {
  readonly availableQty: number;
  readonly requestedQty: number;

  constructor(itemNameAr: string, availableQty: number, requestedQty: number) {
    super(
      `الرصيد المتاح غير كافٍ للصنف "${itemNameAr}" — المتاح: ${availableQty}، المطلوب: ${requestedQty}`,
    );
    this.availableQty = availableQty;
    this.requestedQty = requestedQty;
  }
}

export function assertAvailableStock(
  itemNameAr: string,
  onHandQty: number,
  reservedQty: number,
  issueQty: number,
): void {
  const available = roundQty(onHandQty - reservedQty);
  if (issueQty > available) {
    throw new InsufficientStockError(itemNameAr, available, issueQty);
  }
}
