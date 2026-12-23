import { describe, expect, it } from 'vitest';
import {
  allocateLandedCosts,
  assertAvailableStock,
  calculateMovingWeightedAverage,
  InsufficientStockError,
} from './inventory-math.js';

describe('Phase 05 Inventory & MWA Costing Math', () => {
  it('calculates Moving Weighted Average accurately across different purchase prices', () => {
    // 10 units @ 100 + 10 units @ 140 => 20 units @ 120
    expect(calculateMovingWeightedAverage(10, 100, 10, 140)).toBe(120);
    // Empty stock receives 5 units @ 250 => 250
    expect(calculateMovingWeightedAverage(0, 0, 5, 250)).toBe(250);
  });

  it('allocates landed transport costs deterministically with exact piastre sum', () => {
    const result = allocateLandedCosts(
      [
        { id: 'l1', netLineTotal: 100, qty: 1 },
        { id: 'l2', netLineTotal: 100, qty: 1 },
        { id: 'l3', netLineTotal: 100, qty: 1 },
      ],
      100,
    );
    const totalAllocated = result.reduce((s, r) => s + r.allocatedLandedCost, 0);
    expect(Math.round(totalAllocated * 100)).toBe(10000);
    expect(result[0]?.effectiveUnitCost).toBeCloseTo(133.33, 2);
    expect(result[2]?.effectiveUnitCost).toBeCloseTo(133.34, 2);
  });

  it('blocks negative available stock considering reserved quantities', () => {
    expect(() => assertAvailableStock('موتور 3 حصان', 5, 2, 4)).toThrowError(
      InsufficientStockError,
    );
    expect(() => assertAvailableStock('موتور 3 حصان', 5, 2, 3)).not.toThrow();
  });
});
