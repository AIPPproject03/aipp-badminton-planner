import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateAgeOnDate,
  formatCsv,
  parseCsvRows,
  validateEntryEligibility,
} from './eligibility';

const malePlayer = {
  id: 1,
  fullName: 'Kevin Sanjaya',
  gender: 'M' as const,
  dateOfBirth: '2000-08-02',
};

const malePlayer2 = {
  id: 2,
  fullName: 'Marcus Gideon',
  gender: 'M' as const,
  dateOfBirth: '1995-03-09',
};

const femalePlayer = {
  id: 3,
  fullName: 'Gregoria Mariska',
  gender: 'F' as const,
  dateOfBirth: '2008-08-11',
};

test('calculateAgeOnDate computes exact age before and after birthday', () => {
  assert.equal(calculateAgeOnDate('2008-08-11', '2026-08-10'), 17);
  assert.equal(calculateAgeOnDate('2008-08-11', '2026-08-11'), 18);
  assert.equal(calculateAgeOnDate('invalid', '2026-08-11'), null);
});

test('validateEntryEligibility rejects wrong gender in Men Singles and enforces Mixed Doubles M+F', () => {
  const msFail = validateEntryEligibility({
    category: {
      code: 'MS',
      name: "Men's Singles",
      eventType: 'MS',
      genderRestriction: 'M',
      minAge: null,
      maxAge: null,
      maxEntries: 32,
      drawPublished: false,
    },
    tournamentStartDate: '2026-12-10',
    entryType: 'singles',
    playerA: femalePlayer,
    playerB: null,
    teamId: null,
    teamRoster: [],
    seedNumber: null,
    registrationStatus: 'confirmed',
    existingEntries: [],
  });
  assert.equal(msFail.valid, false);
  assert.match(msFail.errors[0], /restricted to Male/);

  const xdFailSameGender = validateEntryEligibility({
    category: {
      code: 'XD',
      name: 'Mixed Doubles',
      eventType: 'XD',
      genderRestriction: 'mixed',
      minAge: null,
      maxAge: null,
      maxEntries: 32,
      drawPublished: false,
    },
    tournamentStartDate: '2026-12-10',
    entryType: 'doubles',
    playerA: malePlayer,
    playerB: malePlayer2,
    teamId: null,
    teamRoster: [],
    seedNumber: null,
    registrationStatus: 'confirmed',
    existingEntries: [],
  });
  assert.equal(xdFailSameGender.valid, false);
  assert.match(xdFailSameGender.errors[0], /one Male player and one Female/);

  const xdPass = validateEntryEligibility({
    category: {
      code: 'XD',
      name: 'Mixed Doubles',
      eventType: 'XD',
      genderRestriction: 'mixed',
      minAge: null,
      maxAge: null,
      maxEntries: 32,
      drawPublished: false,
    },
    tournamentStartDate: '2026-12-10',
    entryType: 'doubles',
    playerA: malePlayer,
    playerB: femalePlayer,
    teamId: null,
    teamRoster: [],
    seedNumber: 1,
    registrationStatus: 'confirmed',
    existingEntries: [],
  });
  assert.equal(xdPass.valid, true);
});

test('validateEntryEligibility rejects age violations, self-pairing, duplicates, seed conflicts, and over-capacity', () => {
  // Age max 19 rejects 26-year-old malePlayer
  const ageFail = validateEntryEligibility({
    category: {
      code: 'MS-U19',
      name: 'Junior MS',
      eventType: 'MS',
      genderRestriction: 'M',
      minAge: null,
      maxAge: 19,
      maxEntries: 16,
      drawPublished: false,
    },
    tournamentStartDate: '2026-12-10',
    entryType: 'singles',
    playerA: malePlayer,
    playerB: null,
    teamId: null,
    teamRoster: [],
    seedNumber: null,
    registrationStatus: 'confirmed',
    existingEntries: [],
  });
  assert.equal(ageFail.valid, false);
  assert.match(ageFail.errors[0], /exceeds the maximum age/);

  // Self-pairing in doubles
  const selfPair = validateEntryEligibility({
    category: {
      code: 'MD',
      name: "Men's Doubles",
      eventType: 'MD',
      genderRestriction: 'M',
      minAge: null,
      maxAge: null,
      maxEntries: 16,
      drawPublished: false,
    },
    tournamentStartDate: '2026-12-10',
    entryType: 'doubles',
    playerA: malePlayer,
    playerB: malePlayer,
    teamId: null,
    teamRoster: [],
    seedNumber: null,
    registrationStatus: 'confirmed',
    existingEntries: [],
  });
  assert.equal(selfPair.valid, false);
  assert.match(selfPair.errors[0], /must be different individuals/);

  // Duplicate + seed conflict + max capacity
  const dupAndSeed = validateEntryEligibility({
    category: {
      code: 'MS',
      name: "Men's Singles",
      eventType: 'MS',
      genderRestriction: 'M',
      minAge: null,
      maxAge: null,
      maxEntries: 1,
      drawPublished: false,
    },
    tournamentStartDate: '2026-12-10',
    entryType: 'singles',
    playerA: malePlayer,
    playerB: null,
    teamId: null,
    teamRoster: [],
    seedNumber: 1,
    registrationStatus: 'confirmed',
    existingEntries: [
      {
        id: 10,
        playerAId: 1,
        playerBId: null,
        teamId: null,
        seedNumber: 1,
        registrationStatus: 'confirmed',
      },
    ],
  });
  assert.equal(dupAndSeed.valid, false);
  assert.equal(dupAndSeed.errors.length, 3);
});

test('CSV parser handles BOM, quoted commas, and formatCsv neutralizes spreadsheet formulas', () => {
  const rows = parseCsvRows('\uFEFFfull_name,gender,club\r\n"Budi, Santoso",M,"PB ""Jaya"" Raya"\r\n');
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[1], ['Budi, Santoso', 'M', 'PB "Jaya" Raya']);

  const csvOut = formatCsv(['name', 'note'], [['=CMD()', 'normal']]);
  assert.match(csvOut, /'=CMD\(\)/);
});
