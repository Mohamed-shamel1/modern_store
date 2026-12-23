import { roundMoney, roundQty } from './inventory-math.js';

export class InvalidReturnQuantityError extends Error {
  constructor(maxReturnable: number, requested: number) {
    super(
      `كمية المرتجع غير صالحة — الحد الأقصى المتاح للإرجاع هو ${maxReturnable} (المطلوب: ${requested})`,
    );
  }
}

export interface PartialReturnReversalInput {
  soldQty: number;
  alreadyReturnedQty: number;
  returnQty: number;
  originalNetBaseTotal: number;
  originalAllocatedSurcharge: number;
  originalCustomerLineTotal: number;
}

export interface PartialReturnReversalResult {
  newReturnedQty: number;
  reversedBaseAmt: number;
  reversedCommissionAmt: number;
  refundCustomerAmt: number;
}

/**
 * Linked partial/full sales return reversal using immutable original line snapshots (ERP-23).
 * Ensures returning 50% of (1,000 + 2% = 1,020) reverses exactly (500 + 10 = 510).
 */
export function calculatePartialReturnReversal(
  input: PartialReturnReversalInput,
): PartialReturnReversalResult {
  const maxReturnable = roundQty(input.soldQty - input.alreadyReturnedQty);
  if (input.returnQty <= 0 || input.returnQty > maxReturnable) {
    throw new InvalidReturnQuantityError(maxReturnable, input.returnQty);
  }

  const ratio = input.returnQty / input.soldQty;
  const reversedBaseAmt = roundMoney(input.originalNetBaseTotal * ratio);
  const reversedCommissionAmt = roundMoney(input.originalAllocatedSurcharge * ratio);
  const refundCustomerAmt = roundMoney(reversedBaseAmt + reversedCommissionAmt);

  return {
    newReturnedQty: roundQty(input.alreadyReturnedQty + input.returnQty),
    reversedBaseAmt,
    reversedCommissionAmt,
    refundCustomerAmt,
  };
}

/**
 * Credit-sale commission payout eligibility rule (OD-04):
 * Commission accrues as PENDING_COLLECTION at invoice confirmation and becomes
 * ELIGIBLE_PAYABLE proportionally as cash/wallet payments are collected.
 */
export function calculateEligibleCommissionOnCollection(params: {
  customerPayable: number;
  totalCollected: number;
  netAccruedCommission: number;
}): { eligibleAmount: number; status: 'PENDING_COLLECTION' | 'ELIGIBLE_PAYABLE' } {
  if (params.customerPayable <= 0 || params.totalCollected <= 0) {
    return { eligibleAmount: 0, status: 'PENDING_COLLECTION' };
  }
  const collectedRatio = Math.min(1, params.totalCollected / params.customerPayable);
  const eligibleAmount = roundMoney(params.netAccruedCommission * collectedRatio);
  return {
    eligibleAmount,
    status: eligibleAmount > 0 ? 'ELIGIBLE_PAYABLE' : 'PENDING_COLLECTION',
  };
}
