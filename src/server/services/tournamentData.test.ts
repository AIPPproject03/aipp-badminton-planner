import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { DatabaseManager } from '../db/database';
import { AppService } from './appService';
import { TournamentDataService } from './tournamentDataService';

function createTempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'aipp-phase2-test-'));
}

test('Tournament lifecycle: create, provision courts, preset categories, duplicate, archive/reopen, and delete dependency guard', () => {
  const tmpDir = createTempDir();
  try {
    const dbManager = new DatabaseManager({ dataDir: tmpDir });
    const service = new TournamentDataService(dbManager);
    const appService = new AppService(dbManager);

    const created = service.createTournament({
      name: 'Surabaya Open 2026',
      organizer: 'PBSI Surabaya',
      director: 'Hendra',
      referee: 'Susanto',
      venue: 'GOR Sudirman',
      city: 'Surabaya',
      country: 'Indonesia',
      startDate: '2026-12-10',
      endDate: '2026-12-14',
      registrationOpenDate: '2026-11-01',
      registrationCloseDate: '2026-12-05',
      description: 'Annual city open',
      contactInfo: '031-123456',
      website: 'https://pbsisurabaya.id',
      regulations: 'BWF Standard',
      status: 'registration_open',
    });

    assert.equal(created.courtCount, 4);
    assert.equal(created.categoryCount, 0);

    const presets = service.createStandardCategories(created.id);
    assert.equal(presets.length, 5);

    const duplicated = service.duplicateTournament(created.id);
    assert.equal(duplicated.status, 'draft');
    assert.equal(duplicated.categoryCount, 5);
    assert.equal(duplicated.courtCount, 4);

    // Archive and reopen
    const archived = service.setTournamentStatus(duplicated.id, 'archived');
    assert.equal(archived.status, 'archived');
    const reopened = service.setTournamentStatus(duplicated.id, 'completed');
    assert.equal(reopened.status, 'completed');

    // Delete empty duplicated tournament succeeds
    assert.deepEqual(service.deleteTournament(duplicated.id), { deleted: true });

    // Dashboard reflects live tournament + court counts
    const dash = appService.getDashboardOverview();
    assert.equal(dash.metrics.totalTournaments, 1);
    assert.equal(dash.metrics.activeTournaments, 1);
    assert.equal(dash.metrics.availableCourts, 4);

    dbManager.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Registration snapshots remain immutable when global player profile is edited later, and draw lock protects entries', () => {
  const tmpDir = createTempDir();
  try {
    const dbManager = new DatabaseManager({ dataDir: tmpDir });
    const service = new TournamentDataService(dbManager);

    const tournament = service.createTournament({
      name: 'Kejuaraan Provinsi 2026',
      organizer: 'PBSI Jatim',
      director: '',
      referee: '',
      venue: 'GOR Kertajaya',
      city: 'Surabaya',
      country: 'Indonesia',
      startDate: '2026-12-15',
      endDate: '2026-12-18',
      registrationOpenDate: null,
      registrationCloseDate: null,
      description: '',
      contactInfo: '',
      website: '',
      regulations: '',
      status: 'registration_open',
    });

    const categories = service.createStandardCategories(tournament.id);
    const msCat = categories.find((c) => c.code === 'MS')!;
    const xdCat = categories.find((c) => c.code === 'XD')!;

    const clubA = service.createClub({
      name: 'PB Djarum',
      shortCode: 'DJR',
      city: 'Kudus',
      country: 'Indonesia',
      contactPerson: '',
      phone: '',
      email: '',
    });

    const clubB = service.createClub({
      name: 'PB Jaya Raya',
      shortCode: 'JR',
      city: 'Jakarta',
      country: 'Indonesia',
      contactPerson: '',
      phone: '',
      email: '',
    });

    const pMale = service.createPlayer({
      fullName: 'Jonatan Christie',
      gender: 'M',
      dateOfBirth: '1997-09-15',
      clubId: clubA.id,
      teamName: '',
      city: 'Jakarta',
      country: 'Indonesia',
      phone: '',
      email: '',
      membershipNumber: 'PBSI-101',
      status: 'confirmed',
    });

    const pFemale = service.createPlayer({
      fullName: 'Putri Kusuma',
      gender: 'F',
      dateOfBirth: '2002-07-20',
      clubId: clubB.id,
      teamName: '',
      city: 'Tangerang',
      country: 'Indonesia',
      phone: '',
      email: '',
      membershipNumber: 'PBSI-102',
      status: 'confirmed',
    });

    // Register Singles
    const msEntry = service.createEntry({
      tournamentId: tournament.id,
      categoryId: msCat.id,
      entryType: 'singles',
      playerAId: pMale.id,
      playerBId: null,
      teamId: null,
      seedNumber: 1,
      registrationStatus: 'confirmed',
      paymentStatus: 'paid',
      notes: '',
    });

    assert.equal(msEntry.displayName, 'Jonatan Christie');
    assert.equal(msEntry.clubNameSnapshot, 'PB Djarum');

    // Duplicate registration in same category must fail
    assert.throws(() => {
      service.createEntry({
        tournamentId: tournament.id,
        categoryId: msCat.id,
        entryType: 'singles',
        playerAId: pMale.id,
        playerBId: null,
        teamId: null,
        seedNumber: null,
        registrationStatus: 'confirmed',
        paymentStatus: 'unpaid',
        notes: '',
      });
    }, /Duplicate registration/);

    // Same player CAN register in another permitted category (XD)
    const xdEntry = service.createEntry({
      tournamentId: tournament.id,
      categoryId: xdCat.id,
      entryType: 'doubles',
      playerAId: pMale.id,
      playerBId: pFemale.id,
      teamId: null,
      seedNumber: 1,
      registrationStatus: 'confirmed',
      paymentStatus: 'paid',
      notes: '',
    });
    assert.equal(xdEntry.displayName, 'Jonatan Christie / Putri Kusuma');
    assert.equal(xdEntry.clubNameSnapshot, 'PB Djarum / PB Jaya Raya');

    // Edit global player profile later -> historical tournament snapshot MUST remain unchanged
    service.updatePlayer(pMale.id, {
      fullName: 'Jonatan C. Updated',
      gender: 'M',
      dateOfBirth: '1997-09-15',
      clubId: clubB.id,
      teamName: '',
      city: 'Bandung',
      country: 'Indonesia',
      phone: '',
      email: '',
      membershipNumber: 'PBSI-101',
      status: 'confirmed',
    });

    const history = service.getPlayerHistory(pMale.id);
    assert.equal(history.length, 2);
    const msHist = history.find((h) => h.categoryCode === 'MS')!;
    assert.equal(msHist.displayNameSnapshot, 'Jonatan Christie');
    assert.equal(msHist.clubNameSnapshot, 'PB Djarum');

    // Tournament with entries cannot be deleted directly
    assert.throws(() => service.deleteTournament(tournament.id), /participant entries/);

    // Simulate draw published -> blocks deletion and non-withdrawal edits
    dbManager.getConnection().prepare('UPDATE categories SET draw_published = 1 WHERE id = ?').run(msCat.id);
    assert.throws(() => service.deleteEntry(msEntry.id), /draw is published/);
    const withdrawn = service.updateEntry(msEntry.id, {
      seedNumber: 1,
      registrationStatus: 'withdrawn',
      paymentStatus: 'paid',
      notes: 'Injury',
    });
    assert.equal(withdrawn.registrationStatus, 'withdrawn');

    dbManager.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('CSV import creates players & clubs, skips duplicates, reports errors, and exports cleanly', () => {
  const tmpDir = createTempDir();
  try {
    const dbManager = new DatabaseManager({ dataDir: tmpDir });
    const service = new TournamentDataService(dbManager);

    const csv = [
      'full_name,gender,date_of_birth,club,city',
      'Fajar Alfian,M,1995-03-07,PB SGS PLN,Bandung',
      'Rian Ardianto,M,1996-02-13,PB Jaya Raya,Yogyakarta',
      'Fajar Alfian,M,1995-03-07,PB SGS PLN,Bandung',
      'Invalid Row,X,1999-01-01,PB Test,Solo',
    ].join('\n');

    const summary = service.importPlayersCsv({ csvText: csv });
    assert.equal(summary.totalRows, 4);
    assert.equal(summary.importedCount, 2);
    assert.equal(summary.skippedDuplicates, 1);
    assert.equal(summary.errors.length, 1);

    assert.equal(service.listPlayers().length, 2);
    assert.equal(service.listClubs().length, 2);

    const exported = service.exportPlayersCsv();
    assert.match(exported, /Fajar Alfian/);
    assert.match(exported, /PB SGS PLN/);

    dbManager.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
