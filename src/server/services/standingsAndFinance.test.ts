import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { DatabaseManager } from '../db/database';
import { DrawService } from './drawService';
import { MatchOperationsService } from './matchOperationsService';
import { StandingsAndFinanceService, computeBwfStandings } from './standingsAndFinanceService';
import { TournamentDataService } from './tournamentDataService';
import {
  OFFICIAL_REPORT_CATALOG,
  buildCertificateRecipients,
  generateCertificatesPdf,
  generateOfficialReportPdf,
} from '../../client/officialReportsPdf';
import {
  buildFinanceCsv,
  generateTournamentExcelWorkbook,
} from '../../client/excelExporter';

function createTempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'aipp-phase5-test-'));
}

test('computeBwfStandings resolves 2-way tie via Head-to-Head and 3-way tie via Game/Point Diff', () => {
  // 2-way tie: Entry 1 beat Entry 2 directly (21-19, 21-19), both have 1 win,
  // even though Entry 2 has better point diff against Entry 3.
  const twoWayEntries = [
    { entryId: 1, label: 'Player A', clubName: 'Club A', seedNumber: 2 },
    { entryId: 2, label: 'Player B', clubName: 'Club B', seedNumber: 1 },
    { entryId: 3, label: 'Player C', clubName: 'Club C', seedNumber: 3 },
  ];
  const twoWayMatches = [
    // A beats B (1 win each for A & B; C gets 0? Wait, let's give C 0 wins, A & B 1 win, and wait — in 3-player RR if A>B, B>C, C>A that's 3-way tie! Let's use 4 players for clean 2-way tie.)
    {
      participantAEntryId: 1,
      participantBEntryId: 2,
      winnerEntryId: 1,
      status: 'completed',
      games: [
        { scoreA: 21, scoreB: 19 },
        { scoreA: 21, scoreB: 19 },
      ],
    },
    {
      participantAEntryId: 2,
      participantBEntryId: 3,
      winnerEntryId: 2,
      status: 'completed',
      games: [
        { scoreA: 21, scoreB: 5 },
        { scoreA: 21, scoreB: 5 },
      ],
    },
    {
      participantAEntryId: 3,
      participantBEntryId: 1,
      winnerEntryId: 3,
      status: 'completed',
      games: [
        { scoreA: 21, scoreB: 18 },
        { scoreA: 15, scoreB: 21 },
        { scoreA: 21, scoreB: 18 },
      ],
    },
  ];

  // 3-way circular tie (all 1 win):
  // Player A: won 2-0 vs B, lost 1-2 vs C -> Games 3-2 (GD +1)
  // Player B: lost 0-2 vs A, won 2-0 vs C -> Games 2-2 (GD 0)
  // Player C: lost 0-2 vs B, won 2-1 vs A -> Games 2-3 (GD -1)
  const circular = computeBwfStandings(twoWayEntries, twoWayMatches, 2);
  assert.equal(circular[0].entryId, 1);
  assert.equal(circular[0].gameDiff, 1);
  assert.equal(circular[0].qualified, true);
  assert.equal(circular[1].entryId, 2);
  assert.equal(circular[1].gameDiff, 0);
  assert.equal(circular[1].qualified, true);
  assert.equal(circular[2].entryId, 3);
  assert.equal(circular[2].gameDiff, -1);
  assert.equal(circular[2].qualified, false);

  // Clean 2-way tie on Wins (D beats everyone -> 3W; A beats B & C -> 2W? No: D 3W, A & B 1W, C 1W -> make D 0W, C 3W, A & B 1W?
  // 4 entries: C beats A, B, D (3W); A beats B (H2H!) & loses to D? No: C=3W, A=1W (beat B), B=1W (beat D), D=1W -> still 3-way.
  // For exact 2-way tie: C=3W, A=2W (beat B, D), B=1W? No: A=2W (beat B, D), B=2W? Impossible with 4 players for two at 2W unless C=2W too.
  // Exact 2-way tie with 4 players: Winner D=3W, A=1W (beat B), B=1W (beat C), C=1W -> 3-way.
  // Exact 2-way tie with 4 players: A=2W (beat B, C; lost to D? no D=2W then):
  // A beat B, A beat D -> A=2W; B beat C, B beat D -> B=2W; C beat A, C beat D -> C=2W... wait:
  // A beats B (21-19, 21-19), A beats C (21-18, 21-18), B beats C (21-2, 21-2), D beats A, D beats B, D beats C ->
  // Actually: A=2W (beat B, C), B=1W, C=0W, D=3W (no tie).
  // To tie A and B at 1W each with 4 players:
  // D beats A, B, C (D=3W); C beats A (C=2W if C also beat B -> then A & B tied at 0W? Wait if A beats B, A=1W, B=0W).
  // Ah! 2-way tie at 1W each happens when 2 matches are played so far (partial group):
  // A beat B (21-19, 21-19) -> A=1W; B beat C (21-4, 21-4) -> B=1W; C has 0W.
  // A has GD +2 (PD +4), B has GD 0 (PD +30), wait give B 2-0 vs C & A lost 0-2 vs D so both have 1W and B has BETTER GD/PD, yet A beat B H2H!
  const h2hEntries = [
    { entryId: 10, label: 'Alpha', clubName: 'PB Satu', seedNumber: null },
    { entryId: 20, label: 'Beta', clubName: 'PB Dua', seedNumber: null },
    { entryId: 30, label: 'Gamma', clubName: 'PB Tiga', seedNumber: null },
    { entryId: 40, label: 'Delta', clubName: 'PB Empat', seedNumber: null },
  ];
  const h2hMatches = [
    // Delta beats Alpha 2-0 (21-5, 21-5) -> Alpha GD -2, PD -32
    {
      participantAEntryId: 40,
      participantBEntryId: 10,
      winnerEntryId: 40,
      status: 'completed',
      games: [
        { scoreA: 21, scoreB: 5 },
        { scoreA: 21, scoreB: 5 },
      ],
    },
    // Alpha beats Beta 2-1 (21-19, 19-21, 21-19) -> Alpha 1W (GD -1, PD -30), Beta 0W
    {
      participantAEntryId: 10,
      participantBEntryId: 20,
      winnerEntryId: 10,
      status: 'completed',
      games: [
        { scoreA: 21, scoreB: 19 },
        { scoreA: 19, scoreB: 21 },
        { scoreA: 21, scoreB: 19 },
      ],
    },
    // Beta beats Gamma 2-0 (21-4, 21-4) -> Beta 1W (GD +1, PD +32)!
    {
      participantAEntryId: 20,
      participantBEntryId: 30,
      winnerEntryId: 20,
      status: 'completed',
      games: [
        { scoreA: 21, scoreB: 4 },
        { scoreA: 21, scoreB: 4 },
      ],
    },
    // Delta beats Gamma 2-0 -> Delta 2W, Gamma 0W
    {
      participantAEntryId: 40,
      participantBEntryId: 30,
      winnerEntryId: 40,
      status: 'completed',
      games: [
        { scoreA: 21, scoreB: 10 },
        { scoreA: 21, scoreB: 10 },
      ],
    },
  ];

  // Delta = 2W (#1); Alpha & Beta tied at 1W each!
  // Beta has GD +1, PD +32 vs Alpha GD -1, PD -30 — BUT BWF 2-way tie-break gives #2 to Alpha via H2H!
  const h2hResult = computeBwfStandings(h2hEntries, h2hMatches, 2);
  assert.equal(h2hResult[0].entryId, 40);
  assert.equal(h2hResult[1].entryId, 10);
  assert.equal(h2hResult[1].tieBreakNote, 'H2H');
  assert.equal(h2hResult[2].entryId, 20);
  assert.equal(h2hResult[2].tieBreakNote, 'H2H');
  assert.equal(h2hResult[3].entryId, 30);
});

test('StandingsAndFinanceService computes podiums, club medals, finance CRUD, atomic markEntryPaid, 16 PDFs, Certificates, and ExcelJS workbook', async () => {
  const tmpDir = createTempDir();
  try {
    const dbManager = new DatabaseManager({ dataDir: tmpDir });
    const dataSvc = new TournamentDataService(dbManager);
    const drawSvc = new DrawService(dbManager);
    const matchOps = new MatchOperationsService(dbManager);
    const sfSvc = new StandingsAndFinanceService(dbManager);

    const tournament = dataSvc.createTournament({
      name: 'Kejuaraan Nasional AIPP 2026',
      organizer: 'PBSI Pusat',
      director: 'Budi Santoso',
      referee: 'Hendra Wijaya',
      venue: 'GOR Istora Senayan',
      city: 'Jakarta',
      country: 'Indonesia',
      startDate: '2026-12-10',
      endDate: '2026-12-14',
      registrationOpenDate: '2026-11-01',
      registrationCloseDate: '2026-12-05',
      description: 'Turnamen resmi pengujian fase 5',
      contactInfo: 'panitia@aipp.id',
      website: '',
      regulations: 'BWF GCR',
      status: 'in_progress',
    });

    const clubA = dataSvc.createClub({
      name: 'PB Djarum',
      shortCode: 'DJR',
      city: 'Kudus',
      country: 'Indonesia',
      contactPerson: 'Manager A',
      phone: '08111',
      email: 'a@club.id',
    });
    const clubB = dataSvc.createClub({
      name: 'PB Jaya Raya',
      shortCode: 'JYR',
      city: 'Jakarta',
      country: 'Indonesia',
      contactPerson: 'Manager B',
      phone: '08222',
      email: 'b@club.id',
    });

    const cat = dataSvc.createCategory({
      tournamentId: tournament.id,
      code: 'MS',
      name: 'Tunggal Putra Dewasa',
      eventType: 'MS',
      division: 'Senior',
      competitionFormat: 'single_elimination',
      seedingRule: 'standard',
      minEntries: 2,
      maxEntries: 16,
      minAge: null,
      maxAge: null,
      genderRestriction: 'M',
      entryFee: 150000,
      qualifiersPerGroup: 2,
      groupCount: 1,
      thirdPlacePlayoff: false,
      matchBestOf: 3,
      pointsToWin: 21,
      maxPoints: 30,
    });

    const p1 = dataSvc.createPlayer({
      fullName: 'Anthony Ginting',
      gender: 'M',
      dateOfBirth: '1996-10-20',
      clubId: clubA.id,
      teamName: '',
      city: 'Kudus',
      country: 'Indonesia',
      phone: '',
      email: '',
      membershipNumber: 'P-1',
      status: 'confirmed',
    });
    const p2 = dataSvc.createPlayer({
      fullName: 'Jonatan Christie',
      gender: 'M',
      dateOfBirth: '1997-09-15',
      clubId: clubB.id,
      teamName: '',
      city: 'Jakarta',
      country: 'Indonesia',
      phone: '',
      email: '',
      membershipNumber: 'P-2',
      status: 'confirmed',
    });
    const p3 = dataSvc.createPlayer({
      fullName: 'Chico Aura',
      gender: 'M',
      dateOfBirth: '1998-06-15',
      clubId: clubA.id,
      teamName: '',
      city: 'Kudus',
      country: 'Indonesia',
      phone: '',
      email: '',
      membershipNumber: 'P-3',
      status: 'confirmed',
    });
    const p4 = dataSvc.createPlayer({
      fullName: 'Alwi Farhan',
      gender: 'M',
      dateOfBirth: '2005-05-12',
      clubId: clubB.id,
      teamName: '',
      city: 'Jakarta',
      country: 'Indonesia',
      phone: '',
      email: '',
      membershipNumber: 'P-4',
      status: 'confirmed',
    });

    const e1 = dataSvc.createEntry({
      tournamentId: tournament.id,
      categoryId: cat.id,
      entryType: 'singles',
      playerAId: p1.id,
      playerBId: null,
      teamId: null,
      seedNumber: 1,
      registrationStatus: 'confirmed',
      paymentStatus: 'unpaid',
      notes: '',
    });
    const e2 = dataSvc.createEntry({
      tournamentId: tournament.id,
      categoryId: cat.id,
      entryType: 'singles',
      playerAId: p2.id,
      playerBId: null,
      teamId: null,
      seedNumber: 2,
      registrationStatus: 'confirmed',
      paymentStatus: 'paid',
      notes: '',
    });
    dataSvc.createEntry({
      tournamentId: tournament.id,
      categoryId: cat.id,
      entryType: 'singles',
      playerAId: p3.id,
      playerBId: null,
      teamId: null,
      seedNumber: null,
      registrationStatus: 'confirmed',
      paymentStatus: 'unpaid',
      notes: '',
    });
    dataSvc.createEntry({
      tournamentId: tournament.id,
      categoryId: cat.id,
      entryType: 'singles',
      playerAId: p4.id,
      playerBId: null,
      teamId: null,
      seedNumber: null,
      registrationStatus: 'confirmed',
      paymentStatus: 'unpaid',
      notes: '',
    });

    // Generate & publish draw, use auto-provisioned Court #1, complete Semifinals + Final
    const court1 = matchOps.listCourts(tournament.id)[0];
    assert.ok(court1);

    drawSvc.generateDraw({ categoryId: cat.id, seedingRule: 'standard', thirdPlacePlayoff: false });
    drawSvc.publishDraw(cat.id);

    const matchesR1 = matchOps
      .listTournamentMatches(tournament.id, { categoryId: cat.id, includeByes: false })
      .filter((m) => m.roundNumber === 1);
    assert.equal(matchesR1.length, 2);

    for (const m of matchesR1) {
      matchOps.updateMatchSchedule(m.id, {
        courtId: court1.id,
        scheduledDate: '2026-12-10',
        scheduledTime: '09:00',
      });
      matchOps.submitMatchScore(m.id, {
        games: [
          { gameNumber: 1, scoreA: 21, scoreB: 15 },
          { gameNumber: 2, scoreA: 21, scoreB: 17 },
        ],
        outcomeType: 'normal',
        shuttlesUsed: 4,
        actualDurationMinutes: 35,
        finalize: true,
      });
    }

    const finalMatch = matchOps
      .listTournamentMatches(tournament.id, { categoryId: cat.id, includeByes: false })
      .find((m) => m.roundNumber === 2)!;
    assert.ok(finalMatch.participantAEntryId && finalMatch.participantBEntryId);

    matchOps.updateMatchSchedule(finalMatch.id, {
      courtId: court1.id,
      scheduledDate: '2026-12-10',
      scheduledTime: '14:00',
    });
    matchOps.submitMatchScore(finalMatch.id, {
      games: [
        { gameNumber: 1, scoreA: 21, scoreB: 18 },
        { gameNumber: 2, scoreA: 21, scoreB: 16 },
      ],
      outcomeType: 'normal',
      shuttlesUsed: 5,
      actualDurationMinutes: 42,
      finalize: true,
    });

    // 1. Verify Standings, Podiums (Gold + Silver + 2 Joint Bronze), Medals, Stats & Court Utilization
    const standings = sfSvc.getTournamentStandings(tournament.id);
    assert.equal(standings.summary.finalizedCategories, 1);
    assert.equal(standings.summary.completedMatches, 3);
    assert.equal(standings.summary.totalShuttlesUsed, 13);
    assert.equal(standings.podiums[0].isFinalized, true);
    assert.equal(standings.podiums[0].placements.length, 4); // 1 Gold, 1 Silver, 2 Joint 3-4 Bronze
    assert.equal(standings.podiums[0].placements[0].medal, 'gold');
    assert.equal(standings.podiums[0].placements[1].medal, 'silver');
    assert.equal(standings.podiums[0].placements[2].rankLabel, '3-4');
    assert.equal(standings.podiums[0].placements[3].rankLabel, '3-4');
    assert.equal(standings.clubMedals.length, 2);
    assert.equal(standings.playerStats.length, 4);
    assert.equal(standings.courtUtilization[0].totalShuttlesUsed, 13);

    // 2. Verify Financial CRUD + Atomic markEntryPaid
    const sponsorRec = sfSvc.createFinancialRecord({
      tournamentId: tournament.id,
      recordType: 'sponsorship',
      categoryLabel: 'Sponsor Utama',
      description: '=SUM(A1) PT Garuda Shuttle',
      amount: 5000000,
      paymentMethod: 'transfer',
      paymentStatus: 'paid',
      recordedDate: '2026-12-08',
    });
    assert.equal(sponsorRec.amount, 5000000);

    const expenseRec = sfSvc.createFinancialRecord({
      tournamentId: tournament.id,
      recordType: 'expense',
      categoryLabel: 'Sewa GOR',
      description: 'Sewa gedung 4 hari',
      amount: 2000000,
      paymentMethod: 'transfer',
      paymentStatus: 'paid',
      recordedDate: '2026-12-09',
    });

    const updatedExp = sfSvc.updateFinancialRecord(expenseRec.id, {
      tournamentId: tournament.id,
      recordType: 'expense',
      categoryLabel: 'Sewa GOR',
      description: 'Sewa gedung 4 hari (diskon)',
      amount: 1750000,
      paymentMethod: 'transfer',
      paymentStatus: 'paid',
      recordedDate: '2026-12-09',
    });
    assert.equal(updatedExp.amount, 1750000);

    // Atomically mark Entry 1 paid (Rp 150.000) -> updates entry AND inserts registration_fee ledger row
    const finAfterPay = sfSvc.markEntryPaid(e1.id, {
      paymentMethod: 'qris',
      recordedDate: '2026-12-09',
      notes: 'QR-9988',
    });
    assert.equal(finAfterPay.summary.registrationCollected, 150000);
    assert.equal(finAfterPay.summary.sponsorshipIncome, 5000000);
    assert.equal(finAfterPay.summary.totalIncome, 5150000);
    assert.equal(finAfterPay.summary.totalExpense, 1750000);
    assert.equal(finAfterPay.summary.netBalance, 3400000);
    assert.equal(finAfterPay.entryFees.find((f) => f.entryId === e1.id)?.paymentStatus, 'paid');
    assert.equal(finAfterPay.entryFees.find((f) => f.entryId === e2.id)?.paymentStatus, 'paid');

    // 3. Verify Unified Report Bundle + ALL 16 Official PDF Reports + Certificates + ExcelJS Workbook + Formula-Safe CSV
    const bundle = sfSvc.getTournamentReportBundle(tournament.id);
    assert.equal(OFFICIAL_REPORT_CATALOG.length, 16);

    for (const item of OFFICIAL_REPORT_CATALOG) {
      const pdfBytes = await generateOfficialReportPdf(item.id, bundle, { language: 'id' });
      assert.ok(pdfBytes.length > 500, `PDF ${item.id} should be non-empty`);
      const header = Buffer.from(pdfBytes.slice(0, 5)).toString('ascii');
      assert.equal(header, '%PDF-', `Report ${item.id} must produce valid PDF header`);
    }

    const recipients = buildCertificateRecipients(bundle, 'winners');
    assert.equal(recipients.length, 4);
    const certPdf = await generateCertificatesPdf(recipients, bundle, { language: 'id' });
    assert.equal(Buffer.from(certPdf.slice(0, 5)).toString('ascii'), '%PDF-');

    const xlsxBytes = await generateTournamentExcelWorkbook(bundle, 'id');
    assert.ok(xlsxBytes.length > 2000, 'Excel workbook should be valid non-empty zip');
    assert.equal(xlsxBytes[0], 0x50); // 'P'
    assert.equal(xlsxBytes[1], 0x4b); // 'K'

    // CSV formula injection defense: '=SUM(A1) PT Garuda Shuttle' must be prefixed with apostrophe
    const financeCsv = buildFinanceCsv(bundle);
    assert.ok(financeCsv.includes("'=SUM(A1) PT Garuda Shuttle"));

    // Delete financial record cleanly
    sfSvc.deleteFinancialRecord(sponsorRec.id);
    const finAfterDel = sfSvc.getFinancialOverview(tournament.id);
    assert.equal(finAfterDel.summary.sponsorshipIncome, 0);

    dbManager.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
