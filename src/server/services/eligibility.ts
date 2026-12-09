import type {
  EntryType,
  EventType,
  GenderCode,
  GenderRestriction,
  RegistrationStatus,
} from '../../shared/types';

export interface EligibilityPlayerInfo {
  id: number;
  fullName: string;
  gender: GenderCode;
  dateOfBirth: string | null;
}

export interface EligibilityCategoryInfo {
  code: string;
  name: string;
  eventType: EventType;
  genderRestriction: GenderRestriction;
  minAge: number | null;
  maxAge: number | null;
  maxEntries: number;
  drawPublished: boolean;
}

export interface ExistingCategoryEntry {
  id: number;
  playerAId: number | null;
  playerBId: number | null;
  teamId: number | null;
  seedNumber: number | null;
  registrationStatus: RegistrationStatus;
}

export interface EntryEligibilityInput {
  category: EligibilityCategoryInfo;
  tournamentStartDate: string;
  entryType: EntryType;
  playerA: EligibilityPlayerInfo | null;
  playerB: EligibilityPlayerInfo | null;
  teamId: number | null;
  teamRoster: EligibilityPlayerInfo[];
  seedNumber: number | null;
  registrationStatus: RegistrationStatus;
  existingEntries: ExistingCategoryEntry[];
  excludeEntryId?: number;
}

export interface EligibilityResult {
  valid: boolean;
  errors: string[];
}

export function expectedEntryTypeForEvent(eventType: EventType): EntryType | null {
  switch (eventType) {
    case 'MS':
    case 'WS':
      return 'singles';
    case 'MD':
    case 'WD':
    case 'XD':
      return 'doubles';
    case 'MT':
    case 'WT':
    case 'XT':
      return 'team';
    case 'CUSTOM':
      return null;
  }
}

export function calculateAgeOnDate(dobIso: string, referenceIso: string): number | null {
  const dobMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dobIso);
  const refMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(referenceIso);
  if (!dobMatch || !refMatch) return null;

  const dobYear = Number(dobMatch[1]);
  const dobMonth = Number(dobMatch[2]);
  const dobDay = Number(dobMatch[3]);
  const refYear = Number(refMatch[1]);
  const refMonth = Number(refMatch[2]);
  const refDay = Number(refMatch[3]);

  let age = refYear - dobYear;
  if (refMonth < dobMonth || (refMonth === dobMonth && refDay < dobDay)) {
    age -= 1;
  }
  return age;
}

export function validateEntryEligibility(input: EntryEligibilityInput): EligibilityResult {
  const errors: string[] = [];
  const { category, entryType, playerA, playerB, teamId, teamRoster } = input;

  if (category.drawPublished && !input.excludeEntryId) {
    errors.push(
      `Draw for category ${category.code} is already published. New registrations are locked.`
    );
  }

  const expectedType = expectedEntryTypeForEvent(category.eventType);
  if (expectedType && expectedType !== entryType) {
    errors.push(
      `Category ${category.code} (${category.eventType}) requires a ${expectedType} entry, not ${entryType}.`
    );
  }

  // Participant presence validation
  const playersToValidate: EligibilityPlayerInfo[] = [];

  if (entryType === 'singles') {
    if (!playerA) {
      errors.push('Singles registration requires selecting a player.');
    } else {
      playersToValidate.push(playerA);
    }
  } else if (entryType === 'doubles') {
    if (!playerA || !playerB) {
      errors.push('Doubles registration requires both Player A and Player B.');
    } else {
      if (playerA.id === playerB.id) {
        errors.push('Player A and Player B in a doubles pair must be different individuals.');
      }
      playersToValidate.push(playerA, playerB);
    }
  } else if (entryType === 'team') {
    if (!teamId) {
      errors.push('Team registration requires selecting a registered team.');
    } else {
      playersToValidate.push(...teamRoster);
    }
  }

  // Gender restriction checks
  if (category.genderRestriction === 'M') {
    for (const p of playersToValidate) {
      if (p.gender !== 'M') {
        errors.push(`Player "${p.fullName}" is ineligible: ${category.code} is restricted to Male players.`);
      }
    }
  } else if (category.genderRestriction === 'F') {
    for (const p of playersToValidate) {
      if (p.gender !== 'F') {
        errors.push(`Player "${p.fullName}" is ineligible: ${category.code} is restricted to Female players.`);
      }
    }
  } else if (category.genderRestriction === 'mixed') {
    if (entryType === 'doubles' && playerA && playerB) {
      const genders = new Set([playerA.gender, playerB.gender]);
      if (!genders.has('M') || !genders.has('F')) {
        errors.push(
          `Mixed Doubles (${category.code}) requires one Male player and one Female player.`
        );
      }
    } else if (entryType === 'team' && teamRoster.length > 0) {
      const genders = new Set(teamRoster.map((p) => p.gender));
      if (!genders.has('M') || !genders.has('F')) {
        errors.push(
          `Mixed Team (${category.code}) roster must include both Male and Female players.`
        );
      }
    }
  }

  // Age restriction checks
  if (category.minAge !== null || category.maxAge !== null) {
    for (const p of playersToValidate) {
      if (!p.dateOfBirth) {
        errors.push(
          `Player "${p.fullName}" is missing a date of birth required for age-restricted category ${category.code}.`
        );
        continue;
      }
      const age = calculateAgeOnDate(p.dateOfBirth, input.tournamentStartDate);
      if (age === null) {
        errors.push(`Invalid date of birth for player "${p.fullName}".`);
        continue;
      }
      if (category.minAge !== null && age < category.minAge) {
        errors.push(
          `Player "${p.fullName}" (age ${age}) is below the minimum age (${category.minAge}) for ${category.code}.`
        );
      }
      if (category.maxAge !== null && age > category.maxAge) {
        errors.push(
          `Player "${p.fullName}" (age ${age}) exceeds the maximum age (${category.maxAge}) for ${category.code}.`
        );
      }
    }
  }

  // Active entries (excluding rejected / withdrawn and self on updates)
  const activeExisting = input.existingEntries.filter(
    (e) =>
      e.id !== input.excludeEntryId &&
      e.registrationStatus !== 'rejected' &&
      e.registrationStatus !== 'withdrawn'
  );

  // Duplicate participant detection within the same category
  if (input.registrationStatus !== 'rejected' && input.registrationStatus !== 'withdrawn') {
    const existingPlayerIds = new Set<number>();
    const existingTeamIds = new Set<number>();
    for (const existing of activeExisting) {
      if (existing.playerAId) existingPlayerIds.add(existing.playerAId);
      if (existing.playerBId) existingPlayerIds.add(existing.playerBId);
      if (existing.teamId) existingTeamIds.add(existing.teamId);
    }

    if (entryType === 'singles' && playerA && existingPlayerIds.has(playerA.id)) {
      errors.push(`Duplicate registration: "${playerA.fullName}" is already registered in ${category.code}.`);
    }
    if (entryType === 'doubles') {
      if (playerA && existingPlayerIds.has(playerA.id)) {
        errors.push(`Duplicate registration: "${playerA.fullName}" is already registered in ${category.code}.`);
      }
      if (playerB && existingPlayerIds.has(playerB.id)) {
        errors.push(`Duplicate registration: "${playerB.fullName}" is already registered in ${category.code}.`);
      }
    }
    if (entryType === 'team' && teamId && existingTeamIds.has(teamId)) {
      errors.push(`Duplicate registration: this team is already registered in ${category.code}.`);
    }
  }

  // Seed uniqueness check within the category
  if (input.seedNumber !== null) {
    const seedConflict = activeExisting.find((e) => e.seedNumber === input.seedNumber);
    if (seedConflict) {
      errors.push(`Seed #${input.seedNumber} is already assigned to another entry in ${category.code}.`);
    }
  }

  // Capacity check for confirmed entries
  if (input.registrationStatus === 'confirmed') {
    const confirmedCount = activeExisting.filter((e) => e.registrationStatus === 'confirmed').length;
    if (confirmedCount >= category.maxEntries) {
      errors.push(
        `Category ${category.code} has reached maximum confirmed capacity (${category.maxEntries}). Register as Waitlisted instead.`
      );
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

// --- RFC 4180 CSV Utilities ---

export function parseCsvRows(csvText: string): string[][] {
  const cleaned = csvText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentField.trim());
      currentField = '';
    } else if (ch === '\r' && next === '\n') {
      currentRow.push(currentField.trim());
      if (currentRow.some((cell) => cell.length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      currentRow.push(currentField.trim());
      if (currentRow.some((cell) => cell.length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = '';
    } else {
      currentField += ch;
    }
  }

  currentRow.push(currentField.trim());
  if (currentRow.some((cell) => cell.length > 0)) {
    rows.push(currentRow);
  }

  return rows;
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  // Prevent CSV spreadsheet formula injection when opened in Excel
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

export function formatCsv(headers: string[], rows: Array<Array<string | number | null | undefined>>): string {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  return lines.join('\r\n');
}
