import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { DatabaseManager } from './database';
import { AppService } from '../services/appService';

function createTempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'aipp-badminton-test-'));
}

test('DatabaseManager initializes SQLite WAL, runs idempotent migrations, and verifies integrity', () => {
  const tmpDir = createTempDir();
  try {
    const dbManager = new DatabaseManager({ dataDir: tmpDir });
    const storage = dbManager.getStorageInfo();

    assert.equal(storage.schemaVersion, 6);
    assert.deepEqual(storage.appliedMigrations, [
      '001_initial_foundation',
      '002_tournament_core_schema',
      '003_phase2_registration_enhancements',
      '004_phase3_draw_competition_engine',
      '005_phase4_match_operations_scoring',
      '006_phase5_analytics_and_finance_indexes',
    ]);
    assert.equal(storage.integrityStatus, 'ok');
    assert.equal(storage.journalMode.toLowerCase(), 'wal');

    const integrity = dbManager.runIntegrityCheck();
    assert.equal(integrity.ok, true);
    assert.deepEqual(integrity.messages, ['ok']);

    dbManager.close();

    // Reopen existing database and confirm migrations are idempotent
    const reopened = new DatabaseManager({ dataDir: tmpDir });
    assert.equal(reopened.getStorageInfo().schemaVersion, 6);
    reopened.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('AppService defaults to Bahasa Indonesia and persists updated settings across database restarts', () => {
  const tmpDir = createTempDir();
  try {
    const dbManager = new DatabaseManager({ dataDir: tmpDir });
    const service = new AppService(dbManager);

    const initial = service.getSettings();
    assert.equal(initial.language, 'id');
    assert.equal(initial.defaultMatchBestOf, 3);
    assert.equal(initial.defaultPointsToWin, 21);
    assert.equal(initial.defaultMaxPoints, 30);

    service.updateSettings({
      ...initial,
      organizationName: 'PBSI Jawa Timur',
      language: 'en',
      defaultCourtCount: 8,
      enableFinancialModule: true,
    });
    dbManager.close();

    // Reopen to confirm true persistent SQLite storage
    const reopenedDb = new DatabaseManager({ dataDir: tmpDir });
    const reopenedService = new AppService(reopenedDb);
    const persisted = reopenedService.getSettings();

    assert.equal(persisted.organizationName, 'PBSI Jawa Timur');
    assert.equal(persisted.language, 'en');
    assert.equal(persisted.defaultCourtCount, 8);
    assert.equal(persisted.enableFinancialModule, true);
    reopenedDb.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Dashboard overview and global search reflect live SQLite records accurately', () => {
  const tmpDir = createTempDir();
  try {
    const dbManager = new DatabaseManager({ dataDir: tmpDir });
    const service = new AppService(dbManager);

    const emptyDash = service.getDashboardOverview();
    assert.equal(emptyDash.metrics.totalTournaments, 0);
    assert.equal(emptyDash.metrics.totalPlayers, 0);

    const conn = dbManager.getConnection();
    const tRes = conn
      .prepare(
        `INSERT INTO tournaments (name, city, start_date, end_date, status)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run('AIPP Open 2026', 'Surabaya', '2026-12-10', '2026-12-14', 'in_progress');
    const tournamentId = Number(tRes.lastInsertRowid);

    conn
      .prepare(`INSERT INTO clubs (name, short_code, city) VALUES (?, ?, ?)`)
      .run('PB Djarum', 'DJR', 'Kudus');
    conn
      .prepare(
        `INSERT INTO players (player_code, full_name, gender, city) VALUES (?, ?, ?, ?)`
      )
      .run('PL-001', 'Anthony Ginting', 'M', 'Cimahi');
    conn
      .prepare(
        `INSERT INTO courts (tournament_id, court_number, name, status) VALUES (?, ?, ?, ?)`
      )
      .run(tournamentId, 1, 'Lapangan 1', 'available');

    const populated = service.getDashboardOverview();
    assert.equal(populated.metrics.totalTournaments, 1);
    assert.equal(populated.metrics.activeTournaments, 1);
    assert.equal(populated.metrics.totalPlayers, 1);
    assert.equal(populated.metrics.totalClubs, 1);
    assert.equal(populated.metrics.availableCourts, 1);

    const searchRes = service.globalSearch({ q: 'Ginting' });
    assert.equal(searchRes.totalCount, 1);
    assert.equal(searchRes.results[0].entityType, 'player');
    assert.equal(searchRes.results[0].title, 'Anthony Ginting');

    // SQL injection payload must be treated safely as a literal search string
    const injectionRes = service.globalSearch({ q: "' OR 1=1 --" });
    assert.equal(injectionRes.totalCount, 0);

    dbManager.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Database backup and restore recovers prior state and rejects invalid filenames', async () => {
  const tmpDir = createTempDir();
  try {
    const dbManager = new DatabaseManager({ dataDir: tmpDir });
    const service = new AppService(dbManager);

    const initial = service.getSettings();
    service.updateSettings({
      ...initial,
      organizationName: 'Organisasi Sebelum Perubahan',
    });

    const backup = await service.createBackup({ reason: 'Unit test snapshot' });
    assert.ok(backup.sizeBytes > 0);
    assert.equal(backup.existsOnDisk, true);

    // Mutate state after backup
    service.updateSettings({
      ...service.getSettings(),
      organizationName: 'Organisasi Setelah Perubahan',
    });
    assert.equal(service.getSettings().organizationName, 'Organisasi Setelah Perubahan');

    // Reject path traversal
    await assert.rejects(() => service.restoreBackup({ filename: '../outside.sqlite' }));

    // Restore from backup
    const restoreRes = await service.restoreBackup({ filename: backup.filename });
    assert.equal(restoreRes.restoredFrom, backup.filename);
    assert.equal(service.getSettings().organizationName, 'Organisasi Sebelum Perubahan');

    dbManager.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
