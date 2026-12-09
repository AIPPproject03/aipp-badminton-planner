import React, { useMemo } from 'react';
import { ArrowLeftRight, CalendarClock, Check, ClipboardEdit, Printer } from 'lucide-react';
import type {
  DrawMatchRecord,
  DrawSlotRecord,
  GroupStandingRow,
  LanguageCode,
} from '../../shared/types';

function formatShortDateId(isoDate: string | null): string {
  if (!isoDate) return '';
  const parts = isoDate.slice(0, 10).split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}`;
}

function formatBracketSchedule(
  match: Pick<DrawMatchRecord, 'scheduledDate' | 'scheduledTime' | 'courtNumber' | 'isBye'>,
  lang: LanguageCode
): string | null {
  if (match.isBye) return null;
  const parts: string[] = [];
  if (match.scheduledDate) parts.push(formatShortDateId(match.scheduledDate));
  if (match.scheduledTime) parts.push(match.scheduledTime);
  if (match.courtNumber !== null && match.courtNumber !== undefined) {
    parts.push(lang === 'id' ? `Lap ${match.courtNumber}` : `Ct ${match.courtNumber}`);
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

function localizedRoundHeading(roundLabel: string, lang: LanguageCode): string {
  const isId = lang === 'id';
  const clean = roundLabel.replace(/^(W|L)-/, '');
  const prefix = roundLabel.startsWith('W-')
    ? isId
      ? 'Menang · '
      : 'Winners · '
    : roundLabel.startsWith('L-')
      ? isId
        ? 'Kalah · '
        : 'Losers · '
      : '';

  if (clean === 'GF') return isId ? 'Grand Final' : 'Grand Final';
  if (clean === '3P') return isId ? 'Perebutan Juara 3' : 'Third-Place Playoff';
  if (clean === 'F') return `${prefix}${isId ? 'Final' : 'Final'}`;
  if (clean === 'SF') return `${prefix}${isId ? 'Semifinal' : 'Semifinals'}`;
  if (clean === 'QF') return `${prefix}${isId ? 'Perempat Final' : 'Quarterfinals'}`;
  if (clean.startsWith('R')) {
    const num = clean.slice(1);
    return `${prefix}${isId ? `Babak ${num}` : `Round ${num}`}`;
  }
  return roundLabel;
}

interface MatchSlotRowProps {
  name: string | null;
  club: string;
  seed: number | null;
  isByeSlot: boolean;
  isWinner: boolean;
  slotRecord?: DrawSlotRecord;
  swapMode: boolean;
  selectedSlotId: number | null;
  onSelectSlot?: (slot: DrawSlotRecord) => void;
  tbdLabel: string;
}

function MatchSlotRow({
  name,
  club,
  seed,
  isByeSlot,
  isWinner,
  slotRecord,
  swapMode,
  selectedSlotId,
  onSelectSlot,
  tbdLabel,
}: MatchSlotRowProps) {
  const isSelected = Boolean(slotRecord && selectedSlotId === slotRecord.id);
  const canClick = Boolean(swapMode && slotRecord && onSelectSlot);

  const content = (
    <div
      className={`flex items-center justify-between gap-2 px-3 py-2 text-xs transition-colors ${isSelected
          ? 'bg-[#DCFCE7] ring-2 ring-inset ring-[#15803D]'
          : isWinner
            ? 'bg-[#F0FDF4]'
            : 'bg-white'
        } ${canClick ? 'hover:bg-[#F9FAFB] cursor-pointer' : ''}`}
    >
      <div className="min-w-0 flex items-center gap-2">
        {seed !== null && (
          <span className="font-mono tabular-nums text-[11px] font-semibold text-[#15803D] shrink-0">
            [{seed}]
          </span>
        )}
        <div className="min-w-0">
          <p
            className={`truncate ${isByeSlot
                ? 'italic text-[#9CA3AF] font-normal'
                : name
                  ? isWinner
                    ? 'font-semibold text-[#14532D]'
                    : 'font-medium text-[#111827]'
                  : 'text-[#9CA3AF]'
              }`}
          >
            {isByeSlot ? 'BYE' : name || tbdLabel}
          </p>
          {!isByeSlot && club && (
            <p className="text-[11px] text-[#6B7280] truncate">{club}</p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {canClick && (
          <ArrowLeftRight
            className={`w-3 h-3 ${isSelected ? 'text-[#15803D]' : 'text-[#9CA3AF]'}`}
            aria-hidden="true"
          />
        )}
        {isWinner && !isByeSlot && (
          <Check className="w-3.5 h-3.5 text-[#15803D]" aria-hidden="true" />
        )}
      </div>
    </div>
  );

  if (canClick && slotRecord && onSelectSlot) {
    return (
      <button
        type="button"
        onClick={() => onSelectSlot(slotRecord)}
        aria-pressed={isSelected}
        aria-label={`Slot ${slotRecord.slotNumber}: ${isByeSlot ? 'BYE' : name || tbdLabel}`}
        className="w-full text-left block focus:outline-none focus-visible:ring-2 focus-visible:ring-[#15803D]"
      >
        {content}
      </button>
    );
  }

  return content;
}

interface KnockoutBracketProps {
  title?: string;
  matches: DrawMatchRecord[];
  slots: DrawSlotRecord[];
  thirdPlaceMatch?: DrawMatchRecord | null;
  language: LanguageCode;
  swapMode: boolean;
  selectedSlotId: number | null;
  onSelectSlot?: (slot: DrawSlotRecord) => void;
  onPrintScoresheet?: (matchId: number) => void;
  onEditScore?: (matchId: number) => void;
  compact?: boolean;
}

export function KnockoutBracket({
  title,
  matches,
  slots,
  thirdPlaceMatch,
  language,
  swapMode,
  selectedSlotId,
  onSelectSlot,
  onPrintScoresheet,
  onEditScore,
  compact = false,
}: KnockoutBracketProps) {
  const isId = language === 'id';

  const rounds = useMemo(() => {
    const map = new Map<number, DrawMatchRecord[]>();
    for (const m of matches) {
      if (!map.has(m.roundNumber)) map.set(m.roundNumber, []);
      map.get(m.roundNumber)!.push(m);
    }
    return Array.from(map.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([roundNumber, list]) => ({
        roundNumber,
        label: list[0]?.roundLabel ?? `R${roundNumber}`,
        matches: list.sort((a, b) => a.matchOrder - b.matchOrder),
      }));
  }, [matches]);

  const slotByNumber = useMemo(() => {
    const map = new Map<number, DrawSlotRecord>();
    for (const s of slots) {
      if (s.groupName === 'MAIN') {
        map.set(s.slotNumber, s);
      }
    }
    return map;
  }, [slots]);

  if (rounds.length === 0) return null;

  const baseCardHeight = compact ? 104 : 116;
  const baseGap = compact ? 14 : 20;
  const unitHeight = baseCardHeight + baseGap;
  const firstRoundCount = rounds[0]?.matches.length ?? 1;

  return (
    <div className="space-y-3">
      {title && (
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-[#374151] tracking-[0.01em]">{title}</h3>
        </div>
      )}

      <div className="overflow-x-auto pb-3 print:overflow-visible print:pb-0">
        <div className="inline-flex items-stretch gap-7 min-w-full">
          {rounds.map((round, rIdx) => {
            // For losers brackets where consecutive rounds keep equal match count, compute spacing from actual ratio
            const scaleFactor = Math.max(1, firstRoundCount / round.matches.length);
            const slotBlockHeight = unitHeight * scaleFactor;

            return (
              <div key={round.roundNumber} className="flex flex-col shrink-0 w-[248px]">
                {/* Round Column Header */}
                <div className="flex items-center justify-between pb-2.5 mb-3 border-b border-[#E5E7EB]">
                  <span className="text-xs font-semibold text-[#111827]">
                    {localizedRoundHeading(round.label, language)}
                  </span>
                  <span className="text-[11px] font-mono tabular-nums text-[#6B7280]">
                    {round.matches.length} {isId ? 'laga' : 'matches'}
                  </span>
                </div>

                {/* Matches Column */}
                <div className="flex flex-col">
                  {round.matches.map((m) => {
                    const isFirstRoundMain =
                      rIdx === 0 &&
                      (m.bracketSection === 'main' || m.bracketSection === 'winners');
                    const slotA = isFirstRoundMain
                      ? slotByNumber.get((m.matchOrder - 1) * 2 + 1)
                      : undefined;
                    const slotB = isFirstRoundMain
                      ? slotByNumber.get((m.matchOrder - 1) * 2 + 2)
                      : undefined;

                    const aIsBye = Boolean(slotA?.isBye || (m.isBye && !m.participantAEntryId));
                    const bIsBye = Boolean(slotB?.isBye || (m.isBye && !m.participantBEntryId));
                    const tbd = isId ? 'Menunggu' : 'TBD';

                    return (
                      <div
                        key={m.id}
                        style={{ height: `${slotBlockHeight}px` }}
                        className="relative flex items-center"
                      >
                        <div
                          className={`w-full border rounded-md overflow-hidden bg-white ${m.isBye ? 'border-[#E5E7EB] opacity-80' : 'border-[#D1D5DB]'
                            }`}
                        >
                          {/* Match Top Bar */}
                          <div className="flex items-center justify-between gap-1.5 px-2.5 py-1 bg-[#F9FAFB] border-b border-[#E5E7EB] text-[11px]">
                            <span className="font-mono tabular-nums font-semibold text-[#4B5563] shrink-0">
                              M{m.matchNumber ?? m.matchOrder}
                            </span>
                            <span className="font-mono text-[#6B7280] truncate flex-1 text-right">
                              {m.isBye
                                ? 'BYE'
                                : m.scoreSummary || m.notes || m.roundLabel}
                            </span>
                            {!m.isBye && !swapMode && (onPrintScoresheet || onEditScore) && (
                              <span className="inline-flex items-center gap-0.5 shrink-0 ml-1 print:hidden">
                                {onPrintScoresheet && (
                                  <button
                                    type="button"
                                    onClick={() => onPrintScoresheet(m.id)}
                                    title={isId ? 'Cetak Skorsheet BWF' : 'Print BWF Scoresheet'}
                                    aria-label={
                                      isId
                                        ? `Cetak Skorsheet M${m.matchNumber ?? m.matchOrder}`
                                        : `Print Scoresheet M${m.matchNumber ?? m.matchOrder}`
                                    }
                                    className="p-0.5 text-[#4B5563] hover:text-[#15803D] hover:bg-[#ECFDF5] rounded transition-colors"
                                  >
                                    <Printer className="w-3 h-3" aria-hidden="true" />
                                  </button>
                                )}
                                {onEditScore && m.participantAEntryId && m.participantBEntryId && (
                                  <button
                                    type="button"
                                    onClick={() => onEditScore(m.id)}
                                    title={isId ? 'Input / Edit Skor' : 'Enter / Edit Score'}
                                    aria-label={
                                      isId
                                        ? `Input Skor M${m.matchNumber ?? m.matchOrder}`
                                        : `Enter Score M${m.matchNumber ?? m.matchOrder}`
                                    }
                                    className="p-0.5 text-[#4B5563] hover:text-[#15803D] hover:bg-[#ECFDF5] rounded transition-colors"
                                  >
                                    <ClipboardEdit className="w-3 h-3" aria-hidden="true" />
                                  </button>
                                )}
                              </span>
                            )}
                          </div>

                          {/* Slot A */}
                          <MatchSlotRow
                            name={m.participantAName}
                            club={m.participantAClub}
                            seed={m.participantASeed}
                            isByeSlot={aIsBye}
                            isWinner={Boolean(
                              m.winnerEntryId && m.winnerEntryId === m.participantAEntryId
                            )}
                            slotRecord={slotA}
                            swapMode={swapMode}
                            selectedSlotId={selectedSlotId}
                            onSelectSlot={onSelectSlot}
                            tbdLabel={tbd}
                          />

                          <div className="border-t border-[#F3F4F6]" />

                          {/* Slot B */}
                          <MatchSlotRow
                            name={m.participantBName}
                            club={m.participantBClub}
                            seed={m.participantBSeed}
                            isByeSlot={bIsBye}
                            isWinner={Boolean(
                              m.winnerEntryId && m.winnerEntryId === m.participantBEntryId
                            )}
                            slotRecord={slotB}
                            swapMode={swapMode}
                            selectedSlotId={selectedSlotId}
                            onSelectSlot={onSelectSlot}
                            tbdLabel={tbd}
                          />

                          {!m.isBye && (
                            <div className="flex items-center justify-between gap-1.5 px-2.5 py-1 bg-[#F9FAFB] border-t border-[#E5E7EB] text-[10px]">
                              <span className="inline-flex items-center gap-1 font-mono tabular-nums truncate">
                                <CalendarClock
                                  className="w-3 h-3 text-[#6B7280] shrink-0"
                                  aria-hidden="true"
                                />
                                {formatBracketSchedule(m, language) ? (
                                  <span className="font-semibold text-[#14532D]">
                                    {formatBracketSchedule(m, language)}
                                  </span>
                                ) : (
                                  <span className="text-[#9CA3AF]">
                                    {isId ? 'Jadwal belum diatur' : 'Schedule TBD'}
                                  </span>
                                )}
                              </span>
                            </div>
                          )}
                        </div>

                        {/* Horizontal right connector tick into next round */}
                        {rIdx < rounds.length - 1 && (
                          <div
                            aria-hidden="true"
                            className="w-7 h-px bg-[#D1D5DB] absolute -right-7 top-1/2"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {/* Optional Third-Place Playoff Card */}
          {thirdPlaceMatch && (
            <div className="flex flex-col shrink-0 w-[248px] pl-2 border-l border-dashed border-[#E5E7EB]">
              <div className="flex items-center justify-between pb-2.5 mb-3 border-b border-[#E5E7EB]">
                <span className="text-xs font-semibold text-[#111827]">
                  {localizedRoundHeading('3P', language)}
                </span>
                <span className="text-[11px] font-mono tabular-nums text-[#6B7280]">1</span>
              </div>
              <div className="flex-1 flex items-center">
                <div className="w-full border border-[#D1D5DB] rounded-md overflow-hidden bg-white">
                  <div className="flex items-center justify-between gap-1.5 px-2.5 py-1 bg-[#F9FAFB] border-b border-[#E5E7EB] text-[11px]">
                    <span className="font-mono tabular-nums font-semibold text-[#4B5563] shrink-0">
                      M{thirdPlaceMatch.matchNumber ?? '3P'}
                    </span>
                    <span className="font-mono text-[#6B7280] truncate flex-1 text-right">
                      {thirdPlaceMatch.scoreSummary || (isId ? 'Juara 3' : '3rd Place')}
                    </span>
                    {!swapMode && (onPrintScoresheet || onEditScore) && (
                      <span className="inline-flex items-center gap-0.5 shrink-0 ml-1 print:hidden">
                        {onPrintScoresheet && (
                          <button
                            type="button"
                            onClick={() => onPrintScoresheet(thirdPlaceMatch.id)}
                            title={isId ? 'Cetak Skorsheet BWF' : 'Print BWF Scoresheet'}
                            aria-label={
                              isId
                                ? `Cetak Skorsheet M${thirdPlaceMatch.matchNumber ?? '3P'}`
                                : `Print Scoresheet M${thirdPlaceMatch.matchNumber ?? '3P'}`
                            }
                            className="p-0.5 text-[#4B5563] hover:text-[#15803D] hover:bg-[#ECFDF5] rounded transition-colors"
                          >
                            <Printer className="w-3 h-3" aria-hidden="true" />
                          </button>
                        )}
                        {onEditScore &&
                          thirdPlaceMatch.participantAEntryId &&
                          thirdPlaceMatch.participantBEntryId && (
                            <button
                              type="button"
                              onClick={() => onEditScore(thirdPlaceMatch.id)}
                              title={isId ? 'Input / Edit Skor' : 'Enter / Edit Score'}
                              aria-label={
                                isId
                                  ? `Input Skor M${thirdPlaceMatch.matchNumber ?? '3P'}`
                                  : `Enter Score M${thirdPlaceMatch.matchNumber ?? '3P'}`
                              }
                              className="p-0.5 text-[#4B5563] hover:text-[#15803D] hover:bg-[#ECFDF5] rounded transition-colors"
                            >
                              <ClipboardEdit className="w-3 h-3" aria-hidden="true" />
                            </button>
                          )}
                      </span>
                    )}
                  </div>
                  <MatchSlotRow
                    name={thirdPlaceMatch.participantAName}
                    club={thirdPlaceMatch.participantAClub}
                    seed={thirdPlaceMatch.participantASeed}
                    isByeSlot={false}
                    isWinner={Boolean(
                      thirdPlaceMatch.winnerEntryId &&
                      thirdPlaceMatch.winnerEntryId === thirdPlaceMatch.participantAEntryId
                    )}
                    swapMode={false}
                    selectedSlotId={null}
                    tbdLabel={isId ? 'Kalah SF 1' : 'SF 1 Loser'}
                  />
                  <div className="border-t border-[#F3F4F6]" />
                  <MatchSlotRow
                    name={thirdPlaceMatch.participantBName}
                    club={thirdPlaceMatch.participantBClub}
                    seed={thirdPlaceMatch.participantBSeed}
                    isByeSlot={false}
                    isWinner={Boolean(
                      thirdPlaceMatch.winnerEntryId &&
                      thirdPlaceMatch.winnerEntryId === thirdPlaceMatch.participantBEntryId
                    )}
                    swapMode={false}
                    selectedSlotId={null}
                    tbdLabel={isId ? 'Kalah SF 2' : 'SF 2 Loser'}
                  />
                  <div className="flex items-center justify-between gap-1.5 px-2.5 py-1 bg-[#F9FAFB] border-t border-[#E5E7EB] text-[10px]">
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums truncate">
                      <CalendarClock className="w-3 h-3 text-[#6B7280] shrink-0" aria-hidden="true" />
                      {formatBracketSchedule(thirdPlaceMatch, language) ? (
                        <span className="font-semibold text-[#14532D]">
                          {formatBracketSchedule(thirdPlaceMatch, language)}
                        </span>
                      ) : (
                        <span className="text-[#9CA3AF]">
                          {isId ? 'Jadwal belum diatur' : 'Schedule TBD'}
                        </span>
                      )}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface GroupStageRendererProps {
  slots: DrawSlotRecord[];
  matches: DrawMatchRecord[];
  groupStandings: Record<string, GroupStandingRow[]>;
  qualifiersPerGroup: number;
  isGroupKnockout: boolean;
  language: LanguageCode;
  swapMode: boolean;
  selectedSlotId: number | null;
  onSelectSlot?: (slot: DrawSlotRecord) => void;
  onPrintScoresheet?: (matchId: number) => void;
  onEditScore?: (matchId: number) => void;
}

export function GroupStageRenderer({
  slots,
  matches,
  groupStandings,
  qualifiersPerGroup,
  isGroupKnockout,
  language,
  swapMode,
  selectedSlotId,
  onSelectSlot,
  onPrintScoresheet,
  onEditScore,
}: GroupStageRendererProps) {
  const isId = language === 'id';

  const groups = useMemo(() => {
    const names = Array.from(
      new Set(
        slots
          .filter((s) => s.groupName !== 'MAIN' && s.groupName !== 'KNOCKOUT')
          .map((s) => s.groupName)
      )
    ).sort();

    return names.map((gName) => {
      const groupSlots = slots
        .filter((s) => s.groupName === gName)
        .sort((a, b) => a.slotNumber - b.slotNumber);
      const groupMatches = matches
        .filter((m) => m.bracketSection === 'group' && (m.groupName ?? 'ALL') === gName)
        .sort((a, b) => a.roundNumber - b.roundNumber || a.matchOrder - b.matchOrder);
      const standings = groupStandings[gName] ?? [];
      return { name: gName, slots: groupSlots, matches: groupMatches, standings };
    });
  }, [slots, matches, groupStandings]);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
      {groups.map((group) => {
        const displayTitle =
          group.name === 'ALL'
            ? isId
              ? 'Daftar Peserta & Jadwal Round Robin'
              : 'Round Robin Participants & Fixtures'
            : group.name;

        const rounds = new Map<number, DrawMatchRecord[]>();
        for (const m of group.matches) {
          if (!rounds.has(m.roundNumber)) rounds.set(m.roundNumber, []);
          rounds.get(m.roundNumber)!.push(m);
        }

        return (
          <div
            key={group.name}
            className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden"
          >
            {/* Group Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-[#E5E7EB] bg-[#F9FAFB]">
              <h3 className="text-sm font-semibold text-[#111827]">{displayTitle}</h3>
              <span className="text-xs font-mono tabular-nums text-[#6B7280]">
                {group.slots.length} {isId ? 'peserta' : 'entries'} · {group.matches.length}{' '}
                {isId ? 'laga' : 'matches'}
              </span>
            </div>

            {/* Standings / Slot Assignment Table */}
            <div className="overflow-x-auto border-b border-[#E5E7EB]">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E5E7EB] text-[11px] font-semibold text-[#6B7280]">
                    <th className="py-2 px-4 w-10">#</th>
                    <th className="py-2 px-3">{isId ? 'Peserta' : 'Participant'}</th>
                    <th className="py-2 px-2 text-right font-mono">{isId ? 'Main' : 'P'}</th>
                    <th className="py-2 px-2 text-right font-mono">{isId ? 'M' : 'W'}</th>
                    <th className="py-2 px-4 text-right font-mono">{isId ? 'K' : 'L'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3F4F6]">
                  {group.slots.map((slot, idx) => {
                    const standing = group.standings.find((s) => s.entryId === slot.entryId);
                    const rank = standing?.rank ?? idx + 1;
                    const qualifies = isGroupKnockout && rank <= qualifiersPerGroup;
                    const isSelected = selectedSlotId === slot.id;

                    return (
                      <tr
                        key={slot.id}
                        className={
                          isSelected
                            ? 'bg-[#DCFCE7]'
                            : qualifies
                              ? 'bg-[#F0FDF4]/50'
                              : 'bg-white'
                        }
                      >
                        <td className="py-2.5 px-4 font-mono tabular-nums font-semibold text-[#4B5563]">
                          {slot.slotNumber}
                        </td>
                        <td className="py-2.5 px-3">
                          {swapMode && onSelectSlot ? (
                            <button
                              type="button"
                              onClick={() => onSelectSlot(slot)}
                              aria-pressed={isSelected}
                              className="w-full text-left flex items-center justify-between gap-2 group"
                            >
                              <span className="truncate">
                                {slot.seedNumber !== null && (
                                  <span className="font-mono text-[#15803D] font-semibold mr-1.5">
                                    [{slot.seedNumber}]
                                  </span>
                                )}
                                <span className="font-medium text-[#111827] group-hover:text-[#15803D]">
                                  {slot.displayName || '-'}
                                </span>
                                {slot.clubName && (
                                  <span className="text-[#6B7280] ml-1.5">· {slot.clubName}</span>
                                )}
                              </span>
                              <ArrowLeftRight
                                className={`w-3.5 h-3.5 shrink-0 ${isSelected ? 'text-[#15803D]' : 'text-[#9CA3AF]'
                                  }`}
                                aria-hidden="true"
                              />
                            </button>
                          ) : (
                            <div className="truncate">
                              {slot.seedNumber !== null && (
                                <span className="font-mono text-[#15803D] font-semibold mr-1.5">
                                  [{slot.seedNumber}]
                                </span>
                              )}
                              <span className="font-medium text-[#111827]">
                                {slot.displayName || '-'}
                              </span>
                              {slot.clubName && (
                                <span className="text-[#6B7280] ml-1.5">· {slot.clubName}</span>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#4B5563]">
                          {standing?.played ?? 0}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums font-semibold text-[#15803D]">
                          {standing?.wins ?? 0}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#6B7280]">
                          {standing?.losses ?? 0}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Round-by-Round Match List */}
            <div className="p-4 space-y-3">
              <p className="text-[11px] font-semibold text-[#6B7280]">
                {isId ? 'Daftar Pertandingan per Ronde' : 'Round-by-Round Matchups'}
              </p>
              <div className="space-y-2.5">
                {Array.from(rounds.entries()).map(([rNum, rMatches]) => (
                  <div key={rNum} className="space-y-1">
                    <p className="text-[11px] font-mono font-semibold text-[#374151]">
                      {isId ? `Ronde ${rNum}` : `Round ${rNum}`}
                    </p>
                    <ul className="divide-y divide-[#F3F4F6] border border-[#E5E7EB] rounded-md">
                      {rMatches.map((m) => (
                        <li
                          key={m.id}
                          className="px-3 py-2 text-xs flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0 flex items-center gap-2">
                            <span className="font-mono tabular-nums text-[11px] text-[#6B7280] shrink-0">
                              M{m.matchNumber ?? m.matchOrder}
                            </span>
                            <span className="truncate text-[#111827]">
                              <span
                                className={
                                  m.winnerEntryId === m.participantAEntryId
                                    ? 'font-semibold text-[#15803D]'
                                    : 'font-medium'
                                }
                              >
                                {m.participantAName || 'TBD'}
                              </span>
                              <span className="text-[#9CA3AF] mx-1.5">vs</span>
                              <span
                                className={
                                  m.winnerEntryId === m.participantBEntryId
                                    ? 'font-semibold text-[#15803D]'
                                    : 'font-medium'
                                }
                              >
                                {m.participantBName || 'TBD'}
                              </span>
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {formatBracketSchedule(m, language) && (
                              <span className="font-mono tabular-nums text-[10px] font-semibold text-[#14532D] bg-[#F0FDF4] border border-[#BBF7D0] px-1.5 py-0.5 rounded">
                                {formatBracketSchedule(m, language)}
                              </span>
                            )}
                            <span className="font-mono tabular-nums text-[11px] text-[#6B7280]">
                              {m.scoreSummary || (isId ? 'Terjadwal' : 'Scheduled')}
                            </span>
                            {!swapMode && (onPrintScoresheet || onEditScore) && (
                              <span className="inline-flex items-center gap-0.5 print:hidden">
                                {onPrintScoresheet && (
                                  <button
                                    type="button"
                                    onClick={() => onPrintScoresheet(m.id)}
                                    title={isId ? 'Cetak Skorsheet BWF' : 'Print BWF Scoresheet'}
                                    aria-label={
                                      isId
                                        ? `Cetak Skorsheet M${m.matchNumber ?? m.matchOrder}`
                                        : `Print Scoresheet M${m.matchNumber ?? m.matchOrder}`
                                    }
                                    className="p-1 text-[#4B5563] hover:text-[#15803D] hover:bg-[#ECFDF5] rounded transition-colors"
                                  >
                                    <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                                  </button>
                                )}
                                {onEditScore && m.participantAEntryId && m.participantBEntryId && (
                                  <button
                                    type="button"
                                    onClick={() => onEditScore(m.id)}
                                    title={isId ? 'Input / Edit Skor' : 'Enter / Edit Score'}
                                    aria-label={
                                      isId
                                        ? `Input Skor M${m.matchNumber ?? m.matchOrder}`
                                        : `Enter Score M${m.matchNumber ?? m.matchOrder}`
                                    }
                                    className="p-1 text-[#4B5563] hover:text-[#15803D] hover:bg-[#ECFDF5] rounded transition-colors"
                                  >
                                    <ClipboardEdit className="w-3.5 h-3.5" aria-hidden="true" />
                                  </button>
                                )}
                              </span>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
