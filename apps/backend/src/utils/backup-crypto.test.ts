import { describe, expect, it } from 'vitest';
import { decryptBackupPayload, encryptBackupPayload } from './backup-crypto.js';

describe('Phase 12 Encrypted Backup & Restore Integrity (AES-256-GCM)', () => {
  it('round-trips backup payload with exact SHA-256 verification and never leaks passphrase', () => {
    const raw = Buffer.from(JSON.stringify({ db: 'modern_store_erp', images: 12 }), 'utf8');
    const envelope = encryptBackupPayload(raw, 'ModernStore!2026', {
      schemaVersion: '0.2.0-phase02',
      appVersion: '0.1.0',
    });

    expect(JSON.stringify(envelope)).not.toContain('ModernStore!2026');
    const restored = decryptBackupPayload(envelope, 'ModernStore!2026');
    expect(restored.equals(raw)).toBe(true);
  });

  it('rejects wrong passphrase and tampered ciphertext', () => {
    const raw = Buffer.from('sensitive-db-dump', 'utf8');
    const envelope = encryptBackupPayload(raw, 'CorrectPass99', {
      schemaVersion: '0.2.0-phase02',
      appVersion: '0.1.0',
    });

    expect(() => decryptBackupPayload(envelope, 'WrongPass99')).toThrow();

    const tampered = { ...envelope, plaintextSha256: '0'.repeat(64) };
    expect(() => decryptBackupPayload(tampered, 'CorrectPass99')).toThrow(/Checksum/);
  });
});
