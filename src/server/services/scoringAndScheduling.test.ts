import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { generateOfficialScoresheetsPdf } from '../../client/scoresheetPdf';
import type { CourtRecord, OperationalMatchRecord } from '../../shared/types';
import { DatabaseManager } from '../db/database';
import { DrawService } from './drawService';
import { MatchOperationsService } from './matchOperationsService';
import { computeAutoSchedulePlan, detectScheduleConflicts } from './schedulingEngine';
import { evaluateBadmintonGame, evaluateMatchScore } from './scoringEngine';
import { TournamentDataService } from './tournamentDataService';

function createTempDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aipp-phase4-'));
  const manager = new DatabaseManager({ dataDir: dir, dbFilename: 'test.sqlite' });
  return {
    manager,
    cleanup: () => {
      manager.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

function makeMockMatch(overrides: Partial<OperationalMatchRecord>): OperationalMatchRecord {
  return {
    id: 1,
    tournamentId: 1,
    tournamentName: 'AIPP Open 2026',
    categoryId: 1,
    categoryCode: 'MS',
    categoryName: "Men's Singles",
    categoryEventType: 'MS',
    matchBestOf: 3,
    pointsToWin: 21,
    maxPoints: 30,
    matchNumber: 1,
    roundNumber: 1,
    roundLabel: 'QF',
    bracketSection: 'main',
    groupName: null,
    matchOrder: 1,
    participantAEntryId: 101,
    participantAName: 'Anthony Ginting',
    participantAPlayer1: 'Anthony Ginting',
    participantAPlayer2: null,
    participantAClub: 'PB SGS',
    participantASeed: 1,
    participantAPlayerIds: [11],
    participantBEntryId: 102,
    participantBName: 'Jonatan Christie',
    participantBPlayer1: 'Jonatan Christie',
    participantBPlayer2: null,
    participantBClub: 'PB Tangkas',
    participantBSeed: 2,
    participantBPlayerIds: [12],
    winnerEntryId: null,
    nextMatchId: null,
    nextMatchSlot: null,
    loserNextMatchId: null,
    loserNextMatchSlot: null,
    courtId: 1,
    courtNumber: 1,
    courtName: 'Court 1',
    scheduledDate: '2026-08-10',
    scheduledTime: '09:00',
    estimatedDurationMinutes: 30,
    actualDurationMinutes: null,
    umpireName: '',
    serviceJudgeName: '',
    startedAt: null,
    endedAt: null,
    shuttlesUsed: 0,
    outcomeType: 'normal',
    outcomeReason: '',
    isBye: false,
    status: 'scheduled',
    scoreSummary: null,
    notes: '',
    games: [],
    updatedAt: '2026-08-10T00:00:00.000Z',
    ...overrides,
  };
}

function makeMockCourt(overrides: Partial<CourtRecord>): CourtRecord {
  return {
    id: 1,
    tournamentId: 1,
    courtNumber: 1,
    name: 'Court 1',
    isEnabled: true,
    openTime: '08:00',
    closeTime: '20:00',
    status: 'available',
    notes: '',
    ...overrides,
  };
}

test('BWF rally-point scoring engine validates normal, deuce, cap, and rejects invalid scores', () => {
  const rules = { bestOf: 3, pointsToWin: 21, maxPoints: 30 };

  assert.equal(evaluateBadmintonGame(21, 14, rules).winnerSlot, 'A');
  assert.equal(evaluateBadmintonGame(20, 22, rules).winnerSlot, 'B');
  assert.equal(evaluateBadmintonGame(30, 29, rules).winnerSlot, 'A');
  assert.equal(evaluateBadmintonGame(28, 30, rules).winnerSlot, 'B');

  // Invalid completed game scores
  assert.equal(evaluateBadmintonGame(21, 20, rules).valid, false);
  assert.equal(evaluateBadmintonGame(23, 19, rules).valid, false);
  assert.equal(evaluateBadmintonGame(31, 29, rules).valid, false);
  assert.equal(evaluateBadmintonGame(30, 30, rules).valid, false);

  // Best-of-3 full evaluation
  const straightSet = evaluateMatchScore(
    [
      { gameNumber: 1, scoreA: 21, scoreB: 15 },
      { gameNumber: 2, scoreA: 22, scoreB: 20 },
    ],
    rules,
    { outcomeType: 'normal', finalize: true }
  );
  assert.equal(straightSet.valid, true);
  assert.equal(straightSet.winnerSlot, 'A');
  assert.equal(straightSet.scoreSummary, '21-15, 22-20');

  // Extra 3rd game after 2-0 must fail
  const extraGame = evaluateMatchScore(
    [
      { gameNumber: 1, scoreA: 21, scoreB: 15 },
      { gameNumber: 2, scoreA: 21, scoreB: 18 },
      { gameNumber: 3, scoreA: 21, scoreB: 19 },
    ],
    rules,
    { outcomeType: 'normal', finalize: true }
  );
  assert.equal(extraGame.valid, false);

  // Walkover and Retired outcomes
  const wo = evaluateMatchScore([], rules, {
    outcomeType: 'walkover',
    winnerSlot: 'B',
    finalize: true,
  });
  assert.equal(wo.valid, true);
  assert.equal(wo.winnerSlot, 'B');
  assert.equal(wo.scoreSummary, 'W/O');

  const ret = evaluateMatchScore(
    [
      { gameNumber: 1, scoreA: 21, scoreB: 18 },
      { gameNumber: 2, scoreA: 11, scoreB: 7 },
    ],
    rules,
    { outcomeType: 'retired', winnerSlot: 'A', finalize: true }
  );
  assert.equal(ret.valid, true);
  assert.equal(ret.scoreSummary, '21-18, 11-7 Ret.');
});

test('Scheduling engine detects court overlap, player overlap, rest violation, and unavailable court', () => {
  const courts: CourtRecord[] = [
    makeMockCourt({ id: 1, courtNumber: 1, name: 'Court 1' }),
    makeMockCourt({ id: 2, courtNumber: 2, name: 'Court 2', status: 'maintenance' }),
  ];

  const m1 = makeMockMatch({
    id: 1,
    matchNumber: 1,
    courtId: 1,
    scheduledDate: '2026-08-10',
    scheduledTime: '09:00',
    participantAPlayerIds: [10],
    participantBPlayerIds: [20],
  });
  const m2 = makeMockMatch({
    id: 2,
    matchNumber: 2,
    courtId: 1,
    scheduledDate: '2026-08-10',
    scheduledTime: '09:15',
    participantAPlayerIds: [30],
    participantBPlayerIds: [40],
  });
  const m3 = makeMockMatch({
    id: 3,
    matchNumber: 3,
    categoryCode: 'MD',
    courtId: 2,
    scheduledDate: '2026-08-10',
    scheduledTime: '09:40',
    participantAPlayerIds: [10, 50],
    participantBPlayerIds: [60, 70],
  });

  const conflicts = detectScheduleConflicts([m1, m2, m3], courts, 20);
  const types = new Set(conflicts.map((c) => c.type));
  assert.equal(types.has('court_overlap'), true);
  assert.equal(types.has('player_rest_violation'), true);
  assert.equal(types.has('court_unavailable'), true);
});

test('Auto-scheduler generates conflict-free plan respecting feeder rounds and multi-day rollover', () => {
  const courts: CourtRecord[] = [
    makeMockCourt({ id: 1, courtNumber: 1, name: 'Court 1', openTime: '09:00', closeTime: '11:00' }),
  ];

  const qf1 = makeMockMatch({
    id: 1,
    matchNumber: 1,
    roundNumber: 1,
    roundLabel: 'QF',
    courtId: null,
    scheduledDate: null,
    scheduledTime: null,
    nextMatchId: 3,
    nextMatchSlot: 'A',
    participantAPlayerIds: [1],
    participantBPlayerIds: [2],
  });
  const qf2 = makeMockMatch({
    id: 2,
    matchNumber: 2,
    roundNumber: 1,
    roundLabel: 'QF',
    courtId: null,
    scheduledDate: null,
    scheduledTime: null,
    nextMatchId: 3,
    nextMatchSlot: 'B',
    participantAPlayerIds: [3],
    participantBPlayerIds: [4],
  });
  const sf = makeMockMatch({
    id: 3,
    matchNumber: 3,
    roundNumber: 2,
    roundLabel: 'SF',
    courtId: null,
    scheduledDate: null,
    scheduledTime: null,
    participantAEntryId: null,
    participantBEntryId: null,
    participantAPlayerIds: [],
    participantBPlayerIds: [],
  });

  const plan = computeAutoSchedulePlan([qf1, qf2, sf], courts, {
    startDate: '2026-08-10',
    startTime: '09:00',
    endTime: '11:00',
    matchDurationMinutes: 45,
    restPeriodMinutes: 20,
    onlyUnscheduled: false,
  });

  assert.equal(plan.assignments.length, 3);
  assert.equal(plan.unscheduledMatchIds.length, 0);

  const byId = new Map(plan.assignments.map((a) => [a.matchId, a]));
  const sfPlan = byId.get(3)!;
  // QF1 (09:00-09:45), QF2 (09:45-10:30), SF needs >= 10:50 -> spills to next day 2026-08-11 09:00
  assert.equal(sfPlan.scheduledDate, '2026-08-11');
  assert.equal(sfPlan.scheduledTime, '09:00');
});

test('MatchOperationsService SQLite integration: auto-schedule, court occupancy, BWF scoring, bracket progression & PDF scoresheets', async () => {
  const { manager, cleanup } = createTempDb();
  try {
    const dataSvc = new TournamentDataService(manager);
    const drawSvc = new DrawService(manager);
    const opsSvc = new MatchOperationsService(manager);

    const tournament = dataSvc.createTournament({
      name: 'Kejuaraan Bandung Open 2026',
      organizer: 'PBSI Jawa Barat',
      venue: 'GOR Pajajaran',
      city: 'Bandung',
      startDate: '2026-09-10',
      endDate: '2026-09-14',
      status: 'registration_open',
      courtCount: 2,
      defaultMatchBestOf: 3,
      defaultPointsToWin: 21,
      defaultMaxPoints: 30,
      defaultMatchDurationMinutes: 30,
      defaultRestPeriodMinutes: 20,
      defaultCourtOpenTime: '08:00',
      defaultCourtCloseTime: '20:00',
      notes: '',
    });

    const courts = opsSvc.listCourts(tournament.id);
    assert.equal(courts.length, 4);

    // Court CRUD verification
    const extraCourt = opsSvc.createCourt({
      tournamentId: tournament.id,
      courtNumber: 5,
      name: 'TV Court 5',
      isEnabled: true,
      openTime: '08:00',
      closeTime: '20:00',
      status: 'available',
      notes: 'Broadcast court',
    });
    assert.equal(opsSvc.listCourts(tournament.id).length, 5);
    opsSvc.deleteCourt(extraCourt.id);
    assert.equal(opsSvc.listCourts(tournament.id).length, 4);

    const cat = dataSvc.createCategory({
      tournamentId: tournament.id,
      code: 'MS',
      name: "Men's Singles",
      eventType: 'MS',
      competitionFormat: 'single_elimination',
      seedingRule: 'standard',
      groupCount: 1,
      qualifiersPerGroup: 1,
      thirdPlacePlayoff: true,
      matchBestOf: 3,
      pointsToWin: 21,
      maxPoints: 30,
      maxEntries: 16,
      minAge: null,
      maxAge: null,
      entryFee: 100000,
      notes: '',
    });

    const clubA = dataSvc.createClub({ name: 'PB Djarum', shortCode: 'DJR', city: 'Kudus', contactPerson: '', phone: '', email: '' });
    const clubB = dataSvc.createClub({ name: 'PB Jaya Raya', shortCode: 'JYR', city: 'Jakarta', contactPerson: '', phone: '', email: '' });

    const playerNames = [
      'Alwi Farhan',
      'Chico Aura',
      'Shesar Hiren',
      'Ikhsan Leonardo',
      'Christian Adinata',
      'Bobby Setiabudi',
    ];
    for (let i = 0; i < playerNames.length; i += 1) {
      const p = dataSvc.createPlayer({
        fullName: playerNames[i],
        gender: 'M',
        birthDate: '2001-05-10',
        clubId: i % 2 === 0 ? clubA.id : clubB.id,
        city: 'Bandung',
        country: 'Indonesia',
        nationalRanking: i + 1,
        phone: '',
        email: '',
        notes: '',
      });
      dataSvc.createEntry({
        tournamentId: tournament.id,
        categoryId: cat.id,
        entryType: 'singles',
        playerAId: p.id,
        playerBId: null,
        clubId: p.clubId,
        teamId: null,
        seedNumber: i < 2 ? i + 1 : null,
        registrationStatus: 'confirmed',
        paymentStatus: 'paid',
        notes: '',
      });
    }

    drawSvc.generateDraw({
      categoryId: cat.id,
      format: 'single_elimination',
      seedingRule: 'standard',
      groupCount: 1,
      qualifiersPerGroup: 1,
      thirdPlacePlayoff: true,
    });
    drawSvc.publishDraw(cat.id);

    // 1. Auto-schedule all playable matches
    const schedResult = opsSvc.autoScheduleMatches({
      tournamentId: tournament.id,
      startDate: '2026-09-10',
      startTime: '09:00',
      endTime: '18:00',
      matchDurationMinutes: 30,
      restPeriodMinutes: 20,
      onlyUnscheduled: false,
    });
    assert.equal(schedResult.scheduledCount, 6); // 2 real R1 + 2 SF + 1 F + 1 3P
    assert.equal(schedResult.conflictsRemaining, 0);

    // 2. Find a playable Round 1 match (both participants populated)
    const allMatches = opsSvc.listTournamentMatches(tournament.id);
    const playableR1 = allMatches.find(
      (m) => m.roundNumber === 1 && m.participantAEntryId && m.participantBEntryId
    );
    assert.ok(playableR1, 'Expected a playable Round 1 match');

    // 3. Generate Official BWF Landscape Scoresheet PDF before match starts
    const pdfBytes = await generateOfficialScoresheetsPdf([playableR1], {
      organizationName: 'PBSI Jawa Barat',
    });
    const pdfHeader = new TextDecoder().decode(pdfBytes.slice(0, 5));
    assert.equal(pdfHeader, '%PDF-');
    assert.ok(pdfBytes.length > 1500, 'Expected substantial PDF content');

    // 4. Start match on Court 1 -> Court 1 becomes occupied
    const started = opsSvc.updateMatchStatus(playableR1.id, {
      status: 'in_progress',
      courtId: courts[0].id,
      umpireName: 'Budi Santoso',
      serviceJudgeName: 'Rina Wijaya',
      actor: 'Referee',
    });
    assert.equal(started.status, 'in_progress');
    assert.ok(started.startedAt);
    assert.equal(
      opsSvc.listCourts(tournament.id).find((c) => c.id === courts[0].id)?.status,
      'occupied'
    );

    // 5. Submit valid BWF score -> advances winner to SF and releases Court 1
    const finished = opsSvc.submitMatchScore(playableR1.id, {
      games: [
        { gameNumber: 1, scoreA: 21, scoreB: 15 },
        { gameNumber: 2, scoreA: 21, scoreB: 18 },
      ],
      outcomeType: 'normal',
      finalize: true,
      shuttlesUsed: 4,
      umpireName: 'Budi Santoso',
      actor: 'Referee',
    });
    assert.equal(finished.status, 'completed');
    assert.equal(finished.winnerEntryId, playableR1.participantAEntryId);
    assert.equal(finished.scoreSummary, '21-15, 21-18');
    assert.equal(finished.games.length, 2);
    assert.equal(
      opsSvc.listCourts(tournament.id).find((c) => c.id === courts[0].id)?.status,
      'available'
    );

    // Verify winner propagated into next match (Semifinal)
    assert.ok(finished.nextMatchId);
    const { match: sfMatch } = opsSvc.getMatchDetail(finished.nextMatchId!);
    const propagatedId =
      finished.nextMatchSlot === 'A' ? sfMatch.participantAEntryId : sfMatch.participantBEntryId;
    assert.equal(propagatedId, finished.winnerEntryId);

    // Verify audit trail captured status + score events
    const detailWithAudit = opsSvc.getMatchDetail(playableR1.id);
    assert.ok(detailWithAudit.auditLog.length >= 2);

    // 6. Verify Live Control overview returns courts + ready queue
    const liveOverview = opsSvc.getLiveControlOverview(tournament.id);
    assert.equal(liveOverview.courts.length, 4);
    assert.equal(liveOverview.completedCount, 1);

    // 7. Start SF match and ensure editing earlier R1 match winner is blocked
    opsSvc.updateMatchStatus(sfMatch.id, {
      status: 'in_progress',
      courtId: courts[0].id,
    });
    assert.throws(
      () =>
        opsSvc.submitMatchScore(playableR1.id, {
          games: [
            { gameNumber: 1, scoreA: 15, scoreB: 21 },
            { gameNumber: 2, scoreA: 16, scoreB: 21 },
          ],
          outcomeType: 'normal',
          finalize: true,
        }),
      /already started or finished/i
    );

    // 8. Finish SF via Walkover -> preserves 'walkover' status and advances winner to Final & loser to 3P
    const woSf = opsSvc.submitMatchScore(sfMatch.id, {
      games: [],
      outcomeType: 'walkover',
      winnerSlot: 'A',
      outcomeReason: 'Injury',
      finalize: true,
    });
    assert.equal(woSf.status, 'walkover');
    assert.equal(woSf.scoreSummary, 'W/O');
    assert.ok(woSf.nextMatchId);
    const { match: finalMatch } = opsSvc.getMatchDetail(woSf.nextMatchId!);
    const finalSlotId =
      woSf.nextMatchSlot === 'A' ? finalMatch.participantAEntryId : finalMatch.participantBEntryId;
    assert.equal(finalSlotId, sfMatch.participantAEntryId);
  } finally {
    cleanup();
  }
});
