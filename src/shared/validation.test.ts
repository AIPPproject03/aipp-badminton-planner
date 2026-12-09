import test from 'node:test';
import assert from 'node:assert/strict';
import { formatBytes, formatTimestamp } from './formatters';
import { restoreBackupSchema, updateSettingsSchema } from './validation';

const validSettings = {
  organizationName: 'PBSI Kota Surabaya',
  organizationTagline: 'Kejuaraan Resmi Kota',
  organizationLogoDataUrl: null,
  contactEmail: 'panitia@pbsisurabaya.id',
  contactPhone: '031-5551234',
  contactAddress: 'GOR Sudirman, Surabaya',
  adminName: 'Budi Santoso',
  adminRole: 'Ketua Panitia',
  language: 'id' as const,
  dateFormat: 'DD/MM/YYYY' as const,
  timeFormat: '24h' as const,
  currency: 'IDR' as const,
  defaultMatchBestOf: 3,
  defaultPointsToWin: 21,
  defaultMaxPoints: 30,
  defaultMatchDurationMinutes: 30,
  defaultRestPeriodMinutes: 20,
  defaultCourtCount: 6,
  defaultCourtOpenTime: '08:00',
  defaultCourtCloseTime: '20:00',
  enableFinancialModule: false,
  pdfHeaderNote: 'Dokumen Resmi',
  pdfFooterNote: 'AIPP Badminton Planner',
  certificateSignatoryName: 'Budi Santoso',
  certificateSignatoryTitle: 'Ketua Panitia',
};

test('updateSettingsSchema accepts valid badminton configuration', () => {
  const parsed = updateSettingsSchema.parse(validSettings);
  assert.equal(parsed.organizationName, 'PBSI Kota Surabaya');
  assert.equal(parsed.language, 'id');
});

test('updateSettingsSchema rejects maxPoints lower than pointsToWin', () => {
  assert.throws(() => {
    updateSettingsSchema.parse({
      ...validSettings,
      defaultPointsToWin: 21,
      defaultMaxPoints: 20,
    });
  }, /Maximum cap points/);
});

test('updateSettingsSchema rejects court closing time earlier than opening time', () => {
  assert.throws(() => {
    updateSettingsSchema.parse({
      ...validSettings,
      defaultCourtOpenTime: '18:00',
      defaultCourtCloseTime: '08:00',
    });
  }, /Court closing time/);
});

test('updateSettingsSchema rejects invalid logo protocol schemes', () => {
  assert.throws(() => {
    updateSettingsSchema.parse({
      ...validSettings,
      organizationLogoDataUrl: 'javascript:alert(1)',
    });
  }, /Logo must be a valid/);
});

test('restoreBackupSchema rejects path traversal filenames', () => {
  assert.throws(() => restoreBackupSchema.parse({ filename: '../secret.sqlite' }));
  assert.throws(() => restoreBackupSchema.parse({ filename: '../../etc/passwd' }));
  assert.equal(
    restoreBackupSchema.parse({ filename: 'aipp-backup-2026-12-06T10-00-00-000Z.sqlite' }).filename,
    'aipp-backup-2026-12-06T10-00-00-000Z.sqlite'
  );
});

test('formatBytes formats byte sizes cleanly', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(2048), '2.0 KB');
  assert.equal(formatBytes(1024 * 1024 * 2.5), '2.5 MB');
});

test('formatTimestamp supports localized date and time formats', () => {
  const iso = '2026-08-17T14:30:00';
  assert.equal(formatTimestamp(iso, 'YYYY-MM-DD', '24h', 'id'), '2026-08-17 · 14:30');
  assert.equal(formatTimestamp(iso, 'DD MMM YYYY', '12h', 'id'), '17 Agu 2026 · 02:30 PM');
  assert.equal(formatTimestamp(iso, 'DD MMM YYYY', '12h', 'en'), '17 Aug 2026 · 02:30 PM');
});
