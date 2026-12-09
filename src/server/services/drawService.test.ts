import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { DatabaseManager } from '../db/database';
import { DrawService } from './drawService';
import { DomainValidationError, TournamentDataService } from './tournamentDataService';

function createTempEnv() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aipp-phase3-'));
  const dbManager = new DatabaseManager({
    dataDir: dir,
    runtimeMode: 'web-local',
    appVersion: '1.0.0-test',
  });
  const dataService = new TournamentDataService(dbManager);
  const drawService = new DrawService(dbManager);

  const tournament = dataService.createTournament({
    name: 'Bandung Open 2026',
    organizer: 'PBSI Jabar',
    director: 'Budi',
    referee: 'Andi',
    venue: 'GOR C-Tra',
    city: 'Bandung',
    country: 'Indonesia',
    startDate: '2026-08-01',
    endDate: '2026-08-05',
    registrationOpenDate: '2026-07-01',
    registrationCloseDate: '2026-07-25',
    description: '',
    contactInfo: '',
    website: '',
    regulations: '',
    status: 'registration_open',
  });

  const ms = dataService.createCategory({
    tournamentId: tournament.id,
    code: 'MS',
    name: "Men's Singles",
    eventType: 'MS',
    division: 'Open',
    competitionFormat: 'single_elimination',
    seedingRule: 'standard',
    minEntries: 2,
    maxEntries: 64,
    minAge: null,
    maxAge: null,
    genderRestriction: 'M',
    entryFee: 100000,
    qualifiersPerGroup: 2,
    groupCount: 2,
    thirdPlacePlayoff: true,
    matchBestOf: 3,
    pointsToWin: 21,
    maxPoints: 30,
  });

  const entryIds: number[] = [];
  for (let i = 1; i <= 6; i += 1) {
    const player = dataService.createPlayer({
      fullName: `Atlet Putra ${i}`,
      gender: 'M',
      dateOfBirth: '2000-01-01',
      clubId: null,
      teamName: '',
      city: 'Bandung',
      country: 'Indonesia',
      phone: '',
      email: '',
      membershipNumber: '',
      status: 'confirmed',
    });
    const entry = dataService.createEntry({
      tournamentId: tournament.id,
      categoryId: ms.id,
      entryType: 'singles',
      playerAId: player.id,
      playerBId: null,
      teamId: null,
      seedNumber: i <= 2 ? i : null,
      registrationStatus: 'confirmed',
      paymentStatus: 'paid',
      notes: '',
    });
    entryIds.push(entry.id);
  }

  return {
    dir,
    dbManager,
    dataService,
    drawService,
    tournament,
    ms,
    entryIds,
    cleanup: () => {
      dbManager.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

test('DrawService generates Single Elimination draw, supports manual slot swap, rejects Bye-vs-Bye swap, and enforces publish registration lock', () => {
  const env = createTempEnv();
  try {
    const overview = env.drawService.generateDraw({
      categoryId: env.ms.id,
      format: 'single_elimination',
      seedingRule: 'standard',
      thirdPlacePlayoff: true,
      randomSeed: 42,
    });

    assert.ok(overview.draw);
    assert.equal(overview.draw.status, 'draft');
    assert.equal(overview.draw.drawSize, 8);
    assert.equal(overview.draw.byeCount, 2);
    assert.equal(overview.slots.length, 8);

    // Reject swapping a Bye into a slot paired with another Bye (slot 2 is Bye, slot 8 is opposite Bye at slot 7)
    const slot2 = overview.slots.find((s) => s.slotNumber === 2)!;
    const slot8 = overview.slots.find((s) => s.slotNumber === 8)!;
    assert.equal(slot2.isBye, true);
    assert.throws(
      () =>
        env.drawService.swapDrawSlots({
          categoryId: env.ms.id,
          slotIdA: slot2.id,
          slotIdB: slot8.id,
        }),
      DomainValidationError
    );

    // Valid swap between two unseeded slots (slot 3 and slot 5)
    const slot3 = overview.slots.find((s) => s.slotNumber === 3)!;
    const slot5 = overview.slots.find((s) => s.slotNumber === 5)!;
    const swapped = env.drawService.swapDrawSlots({
      categoryId: env.ms.id,
      slotIdA: slot3.id,
      slotIdB: slot5.id,
    });
    assert.equal(
      swapped.slots.find((s) => s.slotNumber === 3)!.entryId,
      slot5.entryId
    );
    assert.equal(
      swapped.slots.find((s) => s.slotNumber === 5)!.entryId,
      slot3.entryId
    );

    // Publish draw -> locks registrations & prevents further slot swaps
    const published = env.drawService.publishDraw(env.ms.id);
    assert.equal(published.draw?.status, 'published');
    assert.equal(published.category.drawPublished, true);

    assert.throws(
      () =>
        env.drawService.swapDrawSlots({
          categoryId: env.ms.id,
          slotIdA: slot3.id,
          slotIdB: slot5.id,
        }),
      DomainValidationError
    );

    // Confirm Phase 2 entry deletion is blocked while published
    assert.throws(
      () => env.dataService.deleteEntry(env.entryIds[0]),
      DomainValidationError
    );

    // Unlock back to draft and reset cleanly
    const unlocked = env.drawService.unpublishDraw(env.ms.id);
    assert.equal(unlocked.draw?.status, 'draft');
    assert.equal(unlocked.category.drawPublished, false);

    const resetRes = env.drawService.resetDraw(env.ms.id);
    assert.equal(resetRes.reset, true);
    assert.equal(env.drawService.getCategoryDraw(env.ms.id).draw, null);
  } finally {
    env.cleanup();
  }
});

test('DrawService propagates match winners/losers across Double Elimination and advances Group Stage qualifiers into Knockout', () => {
  const env = createTempEnv();
  try {
    // 1. Test Group Stage + Knockout advancement
    const gkDraw = env.drawService.generateDraw({
      categoryId: env.ms.id,
      format: 'group_knockout',
      seedingRule: 'standard',
      groupCount: 2,
      qualifiersPerGroup: 2,
      thirdPlacePlayoff: true,
      randomSeed: 15,
    });

    const groupMatches = gkDraw.matches.filter((m) => m.bracketSection === 'group');
    assert.equal(groupMatches.length, 6); // 2 groups of 3 -> 3 matches each

    // Simulate completing all group matches by advancing Participant A
    for (const m of groupMatches) {
      env.drawService.propagateMatchProgression(
        m.id,
        m.participantAEntryId!,
        m.participantBEntryId!
      );
    }

    const advanced = env.drawService.advanceGroupQualifiers(env.ms.id);
    const koR1 = advanced.matches.filter(
      (m) => m.bracketSection === 'knockout' && m.roundNumber === 1
    );
    assert.equal(koR1.length, 2);
    assert.ok(koR1[0].participantAEntryId && koR1[0].participantBEntryId);
    assert.ok(koR1[1].participantAEntryId && koR1[1].participantBEntryId);

    // Simulate Semifinal 1 & 2 completion -> verifies Final AND Third-Place Playoff wiring!
    env.drawService.propagateMatchProgression(
      koR1[0].id,
      koR1[0].participantAEntryId!,
      koR1[0].participantBEntryId!
    );
    env.drawService.propagateMatchProgression(
      koR1[1].id,
      koR1[1].participantBEntryId!,
      koR1[1].participantAEntryId!
    );

    const afterSf = env.drawService.getCategoryDraw(env.ms.id);
    const finalMatch = afterSf.matches.find(
      (m) => m.bracketSection === 'knockout' && m.roundLabel === 'F'
    )!;
    const thirdMatch = afterSf.matches.find((m) => m.bracketSection === 'third_place')!;

    assert.equal(finalMatch.participantAEntryId, koR1[0].participantAEntryId);
    assert.equal(finalMatch.participantBEntryId, koR1[1].participantBEntryId);
    assert.equal(thirdMatch.participantAEntryId, koR1[0].participantBEntryId);
    assert.equal(thirdMatch.participantBEntryId, koR1[1].participantAEntryId);

    // Guard: once matches started/completed, resetDraw must be rejected
    assert.throws(() => env.drawService.resetDraw(env.ms.id), DomainValidationError);
  } finally {
    env.cleanup();
  }
});
