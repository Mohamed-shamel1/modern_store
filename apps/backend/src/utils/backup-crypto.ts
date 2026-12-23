import crypto from 'node:crypto';

export interface EncryptedBackupEnvelope {
  format: 'MODERN_STORE_ERP_BACKUP_V1';
  schemaVersion: string;
  appVersion: string;
  createdAtUtc: string;
  algorithm: 'aes-256-gcm';
  saltHex: string;
  ivHex: string;
  authTagHex: string;
  plaintextSha256: string;
  ciphertextBase64: string;
}

/**
 * Encrypts a JSON/archive payload using AES-256-GCM + scrypt key derivation
 * for offline encrypted backups (ERP-18, FR-BKP-01, OD-07).
 * Never stores the recovery passphrase inside the archive.
 */
export function encryptBackupPayload(
  payload: Buffer,
  passphrase: string,
  meta: { schemaVersion: string; appVersion: string },
): EncryptedBackupEnvelope {
  if (!passphrase || passphrase.length < 6) {
    throw new Error('كلمة مرور النسخ الاحتياطي يجب أن تكون 6 أحرف أو أرقام على الأقل');
  }

  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.scryptSync(passphrase, salt, 32);
  const plaintextSha256 = crypto.createHash('sha256').update(payload).digest('hex');

  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(payload), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    format: 'MODERN_STORE_ERP_BACKUP_V1',
    schemaVersion: meta.schemaVersion,
    appVersion: meta.appVersion,
    createdAtUtc: new Date().toISOString(),
    algorithm: 'aes-256-gcm',
    saltHex: salt.toString('hex'),
    ivHex: iv.toString('hex'),
    authTagHex: authTag.toString('hex'),
    plaintextSha256,
    ciphertextBase64: encrypted.toString('base64'),
  };
}

/**
 * Decrypts and integrity-verifies an encrypted backup envelope (FR-BKP-02).
 * Throws if passphrase is incorrect, auth tag fails, or SHA-256 checksum mismatches.
 */
export function decryptBackupPayload(
  envelope: EncryptedBackupEnvelope,
  passphrase: string,
): Buffer {
  if (envelope.format !== 'MODERN_STORE_ERP_BACKUP_V1' || envelope.algorithm !== 'aes-256-gcm') {
    throw new Error('صيغة ملف النسخة الاحتياطية غير مدعومة');
  }

  const salt = Buffer.from(envelope.saltHex, 'hex');
  const iv = Buffer.from(envelope.ivHex, 'hex');
  const authTag = Buffer.from(envelope.authTagHex, 'hex');
  const ciphertext = Buffer.from(envelope.ciphertextBase64, 'base64');
  const key = crypto.scryptSync(passphrase, salt, 32);

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  const actualSha256 = crypto.createHash('sha256').update(decrypted).digest('hex');
  if (actualSha256 !== envelope.plaintextSha256) {
    throw new Error('فشل التحقق من سلامة النسخة الاحتياطية (Checksum mismatch)');
  }

  return decrypted;
}
