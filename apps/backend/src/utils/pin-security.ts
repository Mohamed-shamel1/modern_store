import crypto from 'node:crypto';

export const PIN_LOCKOUT_THRESHOLD = 5;
export const PIN_LOCKOUT_DURATION_MS = 5 * 60 * 1000; // 5 minutes
export const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

/**
 * Hashes a numeric PIN using Node built-in `crypto.scryptSync` with random 16-byte salt.
 * Zero native C++ addon risk on Windows desktop builds; zero plaintext PIN storage.
 */
export function hashPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin, salt, 32).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

/**
 * Constant-time PIN verification preventing timing side-channel leaks.
 */
export function verifyPin(pin: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const salt = parts[1];
  const expectedHex = parts[2];
  if (!salt || !expectedHex) {
    return false;
  }

  try {
    const expected = Buffer.from(expectedHex, 'hex');
    const actual = crypto.scryptSync(pin, salt, expected.length);
    if (actual.length !== expected.length) {
      return false;
    }
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('hex');
}
