import { describe, expect, it } from 'vitest';
import { ARABIC_VALIDATION_MESSAGES, fixedUserRoleSchema, pinFormatSchema } from './index.js';

describe('@modern-store/validation Phase 01 schemas', () => {
  it('validates approved two-role model strictly (OWNER | STAFF)', () => {
    expect(fixedUserRoleSchema.safeParse('OWNER').success).toBe(true);
    expect(fixedUserRoleSchema.safeParse('STAFF').success).toBe(true);
    expect(fixedUserRoleSchema.safeParse('CASHIER').success).toBe(false);
    expect(fixedUserRoleSchema.safeParse('SUPER_DYNAMIC_ROLE').success).toBe(false);
  });

  it('validates numeric PIN length with Arabic validation errors', () => {
    expect(pinFormatSchema.safeParse('1234').success).toBe(true);
    expect(pinFormatSchema.safeParse('908172').success).toBe(true);

    const invalid = pinFormatSchema.safeParse('12a');
    expect(invalid.success).toBe(false);
    if (!invalid.success) {
      expect(invalid.error.issues[0]?.message).toBe(ARABIC_VALIDATION_MESSAGES.pinFormat);
    }
  });
});
