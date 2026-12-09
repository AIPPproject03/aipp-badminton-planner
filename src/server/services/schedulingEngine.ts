import type {
  CourtRecord,
  OperationalMatchRecord,
  ScheduleConflictItem,
} from '../../shared/types';

export function timeToMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

export function minutesToTime(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.floor(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function addDaysToIsoDate(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const date = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + days));
  return date.toISOString().slice(0, 10);
}

function getDateTimeEpochMinutes(isoDate: string, hhmm: string): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dayMs = Date.UTC(y, (m || 1) - 1, d || 1);
  return Math.floor(dayMs / 60000) + timeToMinutes(hhmm);
}

function getParticipantKeys(match: OperationalMatchRecord): string[] {
  const keys: string[] = [];
  for (const pid of match.participantAPlayerIds) {
    keys.push(`player:${pid}`);
  }
  for (const pid of match.participantBPlayerIds) {
    keys.push(`player:${pid}`);
  }
  if (match.participantAEntryId && match.participantAPlayerIds.length === 0) {
    keys.push(`entry:${match.participantAEntryId}`);
  }
  if (match.participantBEntryId && match.participantBPlayerIds.length === 0) {
    keys.push(`entry:${match.participantBEntryId}`);
  }
  return Array.from(new Set(keys));
}

function isFinishedStatus(status: OperationalMatchRecord['status']): boolean {
  return status === 'completed' || status === 'walkover' || status === 'retired' || status === 'abandoned';
}

/**
 * Scans all scheduled non-Bye matches across a tournament for:
 * 1. Court double-booking (overlapping time windows on the same court)
 * 2. Player simultaneous overlap (same player in 2 categories or matches at the same time)
 * 3. Player rest-period violations (gap < restPeriodMinutes)
 * 4. Court operating hours / unavailable court violations
 */
export function detectScheduleConflicts(
  matches: OperationalMatchRecord[],
  courts: CourtRecord[],
  restPeriodMinutes: number
): ScheduleConflictItem[] {
  const conflicts: ScheduleConflictItem[] = [];
  const courtById = new Map<number, CourtRecord>(courts.map((c) => [c.id, c]));

  const scheduled = matches.filter(
    (m) => !m.isBye && m.scheduledDate && m.scheduledTime && !isFinishedStatus(m.status)
  );

  interface SlotWindow {
    match: OperationalMatchRecord;
    startAbs: number;
    endAbs: number;
    startLocal: number;
    endLocal: number;
    participants: string[];
  }

  const windows: SlotWindow[] = scheduled.map((match) => {
    const startLocal = timeToMinutes(match.scheduledTime!);
    const dur = Math.max(10, match.estimatedDurationMinutes || 30);
    const startAbs = getDateTimeEpochMinutes(match.scheduledDate!, match.scheduledTime!);
    return {
      match,
      startAbs,
      endAbs: startAbs + dur,
      startLocal,
      endLocal: startLocal + dur,
      participants: getParticipantKeys(match),
    };
  });

  // 1. Court availability & operating hours
  for (const w of windows) {
    if (!w.match.courtId) continue;
    const court = courtById.get(w.match.courtId);
    if (!court) continue;

    if (!court.isEnabled || court.status === 'maintenance') {
      conflicts.push({
        type: 'court_unavailable',
        severity: 'error',
        matchId: w.match.id,
        otherMatchId: null,
        message: `${w.match.categoryCode} M${w.match.matchNumber ?? w.match.matchOrder} assigned to unavailable court ${court.name}.`,
      });
    }

    const openMin = timeToMinutes(court.openTime);
    const closeMin = timeToMinutes(court.closeTime);
    if (w.startLocal < openMin || w.endLocal > closeMin) {
      conflicts.push({
        type: 'court_outside_hours',
        severity: 'warning',
        matchId: w.match.id,
        otherMatchId: null,
        message: `${w.match.categoryCode} M${w.match.matchNumber ?? w.match.matchOrder} (${w.match.scheduledTime}) is outside ${court.name} hours (${court.openTime}–${court.closeTime}).`,
      });
    }
  }

  // 2. Pairwise court overlaps & player overlaps/rest violations
  for (let i = 0; i < windows.length; i += 1) {
    for (let j = i + 1; j < windows.length; j += 1) {
      const a = windows[i];
      const b = windows[j];

      const overlaps = a.startAbs < b.endAbs && b.startAbs < a.endAbs;

      // Court double booking
      if (a.match.courtId && a.match.courtId === b.match.courtId && overlaps) {
        const courtName = a.match.courtName ?? `Court ${a.match.courtNumber ?? a.match.courtId}`;
        conflicts.push({
          type: 'court_overlap',
          severity: 'error',
          matchId: a.match.id,
          otherMatchId: b.match.id,
          message: `Court clash on ${courtName} (${a.match.scheduledDate} ${a.match.scheduledTime}): ${a.match.categoryCode} M${a.match.matchNumber ?? a.match.matchOrder} overlaps ${b.match.categoryCode} M${b.match.matchNumber ?? b.match.matchOrder}.`,
        });
      }

      // Shared player check
      if (a.participants.length > 0 && b.participants.length > 0) {
        const shared = a.participants.some((k) => b.participants.includes(k));
        if (shared) {
          if (overlaps) {
            conflicts.push({
              type: 'player_overlap',
              severity: 'error',
              matchId: a.match.id,
              otherMatchId: b.match.id,
              message: `Player double-booked: ${a.match.categoryCode} M${a.match.matchNumber ?? a.match.matchOrder} (${a.match.scheduledTime}) overlaps ${b.match.categoryCode} M${b.match.matchNumber ?? b.match.matchOrder} (${b.match.scheduledTime}).`,
            });
          } else if (restPeriodMinutes > 0) {
            const gap = Math.max(a.startAbs - b.endAbs, b.startAbs - a.endAbs);
            if (gap < restPeriodMinutes) {
              conflicts.push({
                type: 'player_rest_violation',
                severity: 'warning',
                matchId: a.match.id,
                otherMatchId: b.match.id,
                message: `Rest period violation (${gap}m < ${restPeriodMinutes}m): ${a.match.categoryCode} M${a.match.matchNumber ?? a.match.matchOrder} and ${b.match.categoryCode} M${b.match.matchNumber ?? b.match.matchOrder}.`,
              });
            }
          }
        }
      }
    }
  }

  return conflicts;
}

export interface AutoScheduleAssignment {
  matchId: number;
  courtId: number;
  scheduledDate: string;
  scheduledTime: string;
  estimatedDurationMinutes: number;
}

export interface AutoScheduleConfig {
  startDate: string;
  startTime: string;
  endTime: string;
  matchDurationMinutes: number;
  restPeriodMinutes: number;
  onlyUnscheduled: boolean;
  categoryIds?: number[];
}

function getStagePriority(m: OperationalMatchRecord): number {
  if (m.bracketSection === 'group') return 10 + m.roundNumber;
  if (m.bracketSection === 'winners' || m.bracketSection === 'main') return 30 + m.roundNumber * 2;
  if (m.bracketSection === 'losers') return 31 + m.roundNumber * 2;
  if (m.bracketSection === 'knockout') return 60 + m.roundNumber * 2;
  if (m.bracketSection === 'third_place') return 90;
  if (m.bracketSection === 'grand_final') return 95;
  return 50 + m.roundNumber;
}

/**
 * Generates a deterministic, conflict-free schedule across enabled courts.
 * Enforces:
 * - Zero court double-booking
 * - Round / feeder-match chronological dependencies
 * - Minimum player rest periods across all categories
 * - Multi-day rollover when daily court capacity is reached
 */
export function computeAutoSchedulePlan(
  allMatches: OperationalMatchRecord[],
  courts: CourtRecord[],
  config: AutoScheduleConfig
): {
  assignments: AutoScheduleAssignment[];
  unscheduledMatchIds: number[];
} {
  const usableCourts = courts
    .filter((c) => c.isEnabled && c.status !== 'maintenance')
    .sort((a, b) => a.courtNumber - b.courtNumber);

  if (usableCourts.length === 0) {
    return {
      assignments: [],
      unscheduledMatchIds: allMatches.filter((m) => !m.isBye && !isFinishedStatus(m.status)).map((m) => m.id),
    };
  }

  const categoryFilter =
    config.categoryIds && config.categoryIds.length > 0 ? new Set(config.categoryIds) : null;

  const targetMatches = allMatches
    .filter((m) => {
      if (m.isBye || isFinishedStatus(m.status)) return false;
      if (m.status === 'on_court' || m.status === 'in_progress') return false;
      if (categoryFilter && !categoryFilter.has(m.categoryId)) return false;
      if (config.onlyUnscheduled && m.courtId && m.scheduledDate && m.scheduledTime) return false;
      return true;
    })
    .sort((a, b) => {
      const stageDiff = getStagePriority(a) - getStagePriority(b);
      if (stageDiff !== 0) return stageDiff;
      if (a.categoryId !== b.categoryId) return a.categoryId - b.categoryId;
      return (a.matchNumber ?? a.matchOrder) - (b.matchNumber ?? b.matchOrder);
    });

  const targetIds = new Set(targetMatches.map((m) => m.id));
  const duration = Math.max(10, config.matchDurationMinutes);
  const rest = Math.max(0, config.restPeriodMinutes);
  const globalStartMin = timeToMinutes(config.startTime);
  const globalEndMin = timeToMinutes(config.endTime);

  // Track occupied intervals per court and per player (using epoch minutes)
  const courtIntervals = new Map<number, Array<{ start: number; end: number }>>();
  const playerIntervals = new Map<string, Array<{ start: number; end: number }>>();
  const matchEndAbs = new Map<number, number>();

  for (const c of usableCourts) {
    courtIntervals.set(c.id, []);
  }

  // Pre-seed already-scheduled matches that we are preserving
  for (const m of allMatches) {
    if (m.isBye || targetIds.has(m.id)) continue;
    if (!m.scheduledDate || !m.scheduledTime) continue;
    const start = getDateTimeEpochMinutes(m.scheduledDate, m.scheduledTime);
    const end = start + Math.max(10, m.estimatedDurationMinutes || duration);
    matchEndAbs.set(m.id, end);
    if (!isFinishedStatus(m.status)) {
      if (m.courtId && courtIntervals.has(m.courtId)) {
        courtIntervals.get(m.courtId)!.push({ start, end });
      }
      for (const pk of getParticipantKeys(m)) {
        if (!playerIntervals.has(pk)) playerIntervals.set(pk, []);
        playerIntervals.get(pk)!.push({ start, end });
      }
    }
  }

  // Build reverse dependency map: matchId -> feeder match IDs that must finish before it
  const feedersByMatch = new Map<number, number[]>();
  for (const m of allMatches) {
    if (m.isBye) continue;
    if (m.nextMatchId) {
      if (!feedersByMatch.has(m.nextMatchId)) feedersByMatch.set(m.nextMatchId, []);
      feedersByMatch.get(m.nextMatchId)!.push(m.id);
    }
    if (m.loserNextMatchId) {
      if (!feedersByMatch.has(m.loserNextMatchId)) feedersByMatch.set(m.loserNextMatchId, []);
      feedersByMatch.get(m.loserNextMatchId)!.push(m.id);
    }
  }

  const assignments: AutoScheduleAssignment[] = [];
  const unscheduledMatchIds: number[] = [];
  const MAX_DAYS = 14;
  const STEP_MINUTES = 5;

  for (const match of targetMatches) {
    const pKeys = getParticipantKeys(match);
    const feeders = feedersByMatch.get(match.id) ?? [];
    let earliestAllowedAbs = getDateTimeEpochMinutes(config.startDate, config.startTime);

    for (const feederId of feeders) {
      const fEnd = matchEndAbs.get(feederId);
      if (fEnd !== undefined) {
        earliestAllowedAbs = Math.max(earliestAllowedAbs, fEnd + rest);
      }
    }

    let placed = false;

    for (let dayOffset = 0; dayOffset < MAX_DAYS && !placed; dayOffset += 1) {
      const dateStr = addDaysToIsoDate(config.startDate, dayOffset);

      for (let localStart = globalStartMin; localStart + duration <= globalEndMin && !placed; localStart += STEP_MINUTES) {
        const startAbs = getDateTimeEpochMinutes(dateStr, minutesToTime(localStart));
        const endAbs = startAbs + duration;
        if (startAbs < earliestAllowedAbs) continue;

        // Check if all known players are free + rested for [startAbs, endAbs]
        let playerBusy = false;
        for (const pk of pKeys) {
          const intervals = playerIntervals.get(pk);
          if (!intervals) continue;
          for (const iv of intervals) {
            if (startAbs < iv.end + rest && iv.start < endAbs + rest) {
              playerBusy = true;
              break;
            }
          }
          if (playerBusy) break;
        }
        if (playerBusy) continue;

        // Find first free usable court whose own open/close hours allow [localStart, localStart + duration]
        for (const court of usableCourts) {
          const cOpen = timeToMinutes(court.openTime);
          const cClose = timeToMinutes(court.closeTime);
          if (localStart < cOpen || localStart + duration > cClose) continue;

          const cBusy = courtIntervals
            .get(court.id)!
            .some((iv) => startAbs < iv.end && iv.start < endAbs);
          if (cBusy) continue;

          // Assign!
          courtIntervals.get(court.id)!.push({ start: startAbs, end: endAbs });
          for (const pk of pKeys) {
            if (!playerIntervals.has(pk)) playerIntervals.set(pk, []);
            playerIntervals.get(pk)!.push({ start: startAbs, end: endAbs });
          }
          matchEndAbs.set(match.id, endAbs);

          assignments.push({
            matchId: match.id,
            courtId: court.id,
            scheduledDate: dateStr,
            scheduledTime: minutesToTime(localStart),
            estimatedDurationMinutes: duration,
          });
          placed = true;
          break;
        }
      }
    }

    if (!placed) {
      unscheduledMatchIds.push(match.id);
    }
  }

  return { assignments, unscheduledMatchIds };
}
