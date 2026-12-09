import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateDrawPlan,
  getStandardBracketSeedOrder,
  nextPowerOfTwo,
  type DrawParticipantInput,
} from './drawEngine';

function makeParticipants(count: number, seededCount = 0): DrawParticipantInput[] {
  return Array.from({ length: count }, (_, i) => ({
    entryId: i + 1,
    displayName: `Player ${i + 1}`,
    clubName: `Club ${(i % 4) + 1}`,
    seedNumber: i < seededCount ? i + 1 : null,
  }));
}

test('nextPowerOfTwo and BWF standard bracket seed ordering maintain strict half/quarter separation', () => {
  assert.equal(nextPowerOfTwo(2), 2);
  assert.equal(nextPowerOfTwo(3), 4);
  assert.equal(nextPowerOfTwo(5), 8);
  assert.equal(nextPowerOfTwo(9), 16);

  const order8 = getStandardBracketSeedOrder(8);
  assert.deepEqual(order8, [1, 8, 5, 4, 3, 6, 7, 2]);
  assert.equal(order8[0], 1); // Seed 1 top slot
  assert.equal(order8[7], 2); // Seed 2 bottom slot

  const order16 = getStandardBracketSeedOrder(16);
  assert.equal(order16[0], 1);
  assert.equal(order16[15], 2);
  // Seeds 1-4 must occupy 4 distinct quarters (0..3, 4..7, 8..11, 12..15)
  const quarters = [1, 2, 3, 4].map((seed) => Math.floor(order16.indexOf(seed) / 4));
  assert.equal(new Set(quarters).size, 4);
});

test('Single Elimination handles non-power-of-two entries with Byes opposite top seeds, zero Bye-vs-Bye, auto R2 advance, and 3rd-place playoff', () => {
  const participants = makeParticipants(6, 2); // 6 entries -> draw size 8, 2 byes
  const plan = generateDrawPlan(participants, {
    format: 'single_elimination',
    seedingRule: 'standard',
    groupCount: 1,
    qualifiersPerGroup: 1,
    thirdPlacePlayoff: true,
    randomSeed: 42,
  });

  assert.equal(plan.drawSize, 8);
  assert.equal(plan.byeCount, 2);
  assert.equal(plan.slots.length, 8);

  // Seed 1 at slot 1, Bye at slot 2; Seed 2 at slot 8, Bye at slot 7
  assert.equal(plan.slots[0].entryId, 1);
  assert.equal(plan.slots[1].isBye, true);
  assert.equal(plan.slots[6].isBye, true);
  assert.equal(plan.slots[7].entryId, 2);

  // Zero Bye-vs-Bye pairs in Round 1
  for (let i = 0; i < plan.slots.length; i += 2) {
    assert.notEqual(plan.slots[i].isBye && plan.slots[i + 1].isBye, true);
  }

  // Round 1 bye matches auto-advance Seed 1 & Seed 2 into Round 2 (SF)
  const sfMatches = plan.matches.filter((m) => m.bracketSection === 'main' && m.roundNumber === 2);
  assert.equal(sfMatches.length, 2);
  assert.equal(sfMatches[0].participantAEntryId, 1);
  assert.equal(sfMatches[1].participantBEntryId, 2);

  // Third-place playoff linked to both Semifinal losers
  const thirdPlace = plan.matches.find((m) => m.bracketSection === 'third_place');
  assert.ok(thirdPlace);
  assert.equal(sfMatches[0].loserNextMatchKey, thirdPlace.key);
  assert.equal(sfMatches[0].loserNextMatchSlot, 'A');
  assert.equal(sfMatches[1].loserNextMatchKey, thirdPlace.key);
  assert.equal(sfMatches[1].loserNextMatchSlot, 'B');
});

test('Double Elimination generates Winners, Losers, and Grand Final with valid loser drop-down links', () => {
  const participants = makeParticipants(8, 4);
  const plan = generateDrawPlan(participants, {
    format: 'double_elimination',
    seedingRule: 'standard',
    groupCount: 1,
    qualifiersPerGroup: 1,
    thirdPlacePlayoff: false,
    randomSeed: 7,
  });

  const winners = plan.matches.filter((m) => m.bracketSection === 'winners');
  const losers = plan.matches.filter((m) => m.bracketSection === 'losers');
  const gf = plan.matches.filter((m) => m.bracketSection === 'grand_final');

  assert.equal(winners.length, 7); // 4 + 2 + 1
  assert.equal(losers.length, 6); // 2 + 2 + 1 + 1
  assert.equal(gf.length, 1);
  assert.equal(plan.matches.length, 14); // 2*8 - 2

  // Every Winners match drops its loser into a valid Losers match
  const loserKeys = new Set(losers.map((m) => m.key));
  for (const w of winners) {
    assert.ok(w.loserNextMatchKey && loserKeys.has(w.loserNextMatchKey));
  }

  // Winners Final and Losers Final both feed Grand Final
  const wFinal = winners.find((m) => m.roundLabel === 'W-F')!;
  const lFinal = losers.find((m) => m.roundLabel === 'L-F')!;
  assert.equal(wFinal.nextMatchKey, gf[0].key);
  assert.equal(wFinal.nextMatchSlot, 'A');
  assert.equal(lFinal.nextMatchKey, gf[0].key);
  assert.equal(lFinal.nextMatchSlot, 'B');
});

test('Round Robin Circle Method produces exact unique pairings for even and odd participant counts', () => {
  for (const n of [4, 5, 6]) {
    const participants = makeParticipants(n, 2);
    const plan = generateDrawPlan(participants, {
      format: 'round_robin',
      seedingRule: 'standard',
      groupCount: 1,
      qualifiersPerGroup: 1,
      thirdPlacePlayoff: false,
      randomSeed: 123,
    });

    const expectedMatches = (n * (n - 1)) / 2;
    assert.equal(plan.matches.length, expectedMatches);

    // Every pair appears exactly once
    const pairs = new Set<string>();
    const perRoundPlayers = new Map<number, Set<number>>();
    for (const m of plan.matches) {
      assert.ok(m.participantAEntryId && m.participantBEntryId);
      const a = Math.min(m.participantAEntryId, m.participantBEntryId);
      const b = Math.max(m.participantAEntryId, m.participantBEntryId);
      pairs.add(`${a}-${b}`);

      if (!perRoundPlayers.has(m.roundNumber)) perRoundPlayers.set(m.roundNumber, new Set());
      const rSet = perRoundPlayers.get(m.roundNumber)!;
      // No participant plays twice in the same round
      assert.equal(rSet.has(a), false);
      assert.equal(rSet.has(b), false);
      rSet.add(a);
      rSet.add(b);
    }
    assert.equal(pairs.size, expectedMatches);
  }
});

test('Group Stage + Knockout distributes seeds across groups with snake seeding and builds linked Knockout stage', () => {
  const participants = makeParticipants(8, 4);
  const plan = generateDrawPlan(participants, {
    format: 'group_knockout',
    seedingRule: 'standard',
    groupCount: 2,
    qualifiersPerGroup: 2,
    thirdPlacePlayoff: true,
    randomSeed: 99,
  });

  const groupASlots = plan.slots.filter((s) => s.groupName === 'Group A');
  const groupBSlots = plan.slots.filter((s) => s.groupName === 'Group B');
  assert.equal(groupASlots.length, 4);
  assert.equal(groupBSlots.length, 4);

  // Snake seeding: Seed 1 in Group A, Seed 2 in Group B, Seed 3 in Group B, Seed 4 in Group A
  assert.ok(groupASlots.some((s) => s.seedNumber === 1));
  assert.ok(groupBSlots.some((s) => s.seedNumber === 2));
  assert.ok(groupBSlots.some((s) => s.seedNumber === 3));
  assert.ok(groupASlots.some((s) => s.seedNumber === 4));

  const groupMatches = plan.matches.filter((m) => m.bracketSection === 'group');
  const koMatches = plan.matches.filter((m) => m.bracketSection === 'knockout');
  const thirdPlace = plan.matches.filter((m) => m.bracketSection === 'third_place');

  assert.equal(groupMatches.length, 12); // 6 in Group A + 6 in Group B
  assert.equal(koMatches.length, 3); // 2 SF + 1 Final
  assert.equal(thirdPlace.length, 1);
  assert.equal(koMatches[0].notes, '1A vs 2B');
  assert.equal(koMatches[1].notes, '1B vs 2A');
});
