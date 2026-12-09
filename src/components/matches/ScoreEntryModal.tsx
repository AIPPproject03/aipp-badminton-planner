import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, History, Minus, Plus, Printer, Save, X } from 'lucide-react';
import { aippApi } from '../../client/api';
import type {
  LanguageCode,
  MatchAuditRecord,
  MatchOutcomeType,
  OperationalMatchRecord,
} from '../../shared/types';
import { Button, InputField, SelectField } from '../ui/Primitives';

interface ScoreEntryModalProps {
  open: boolean;
  match: OperationalMatchRecord | null;
  language: LanguageCode;
  actorName: string;
  onClose: () => void;
  onSaved: (updated: OperationalMatchRecord) => Promise<void> | void;
  onOpenScoresheet?: (match: OperationalMatchRecord) => void;
}

interface EditableGameRow {
  gameNumber: number;
  scoreA: string;
  scoreB: string;
}

function buildInitialGames(match: OperationalMatchRecord): EditableGameRow[] {
  const count = Math.max(1, Math.min(5, match.matchBestOf || 3));
  return Array.from({ length: count }, (_, idx) => {
    const existing = match.games.find((g) => g.gameNumber === idx + 1);
    return {
      gameNumber: idx + 1,
      scoreA: existing ? String(existing.scoreA) : '',
      scoreB: existing ? String(existing.scoreB) : '',
    };
  });
}

export function ScoreEntryModal({
  open,
  match,
  language,
  actorName,
  onClose,
  onSaved,
  onOpenScoresheet,
}: ScoreEntryModalProps) {
  const isId = language === 'id';
  const [games, setGames] = useState<EditableGameRow[]>([]);
  const [outcomeType, setOutcomeType] = useState<MatchOutcomeType>('normal');
  const [winnerSlot, setWinnerSlot] = useState<'A' | 'B' | null>(null);
  const [outcomeReason, setOutcomeReason] = useState('');
  const [shuttlesUsed, setShuttlesUsed] = useState(0);
  const [umpireName, setUmpireName] = useState('');
  const [serviceJudgeName, setServiceJudgeName] = useState('');
  const [actualDuration, setActualDuration] = useState('');
  const [notes, setNotes] = useState('');
  const [auditLog, setAuditLog] = useState<MatchAuditRecord[]>([]);
  const [showAudit, setShowAudit] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !match) return;
    setGames(buildInitialGames(match));
    setOutcomeType(match.outcomeType || 'normal');
    setWinnerSlot(
      match.winnerEntryId === match.participantAEntryId && match.participantAEntryId !== null
        ? 'A'
        : match.winnerEntryId === match.participantBEntryId && match.participantBEntryId !== null
          ? 'B'
          : null
    );
    setOutcomeReason(match.outcomeReason || '');
    setShuttlesUsed(match.shuttlesUsed || 0);
    setUmpireName(match.umpireName || '');
    setServiceJudgeName(match.serviceJudgeName || '');
    setActualDuration(match.actualDurationMinutes !== null ? String(match.actualDurationMinutes) : '');
    setNotes(match.notes || '');
    setError(null);
    setShowAudit(false);

    aippApi
      .getMatchDetail(match.id)
      .then((detail) => setAuditLog(detail.auditLog))
      .catch(() => setAuditLog([]));
  }, [open, match]);

  const parsedGames = useMemo(
    () =>
      games
        .map((g) => ({
          gameNumber: g.gameNumber,
          scoreA: g.scoreA.trim() === '' ? 0 : Math.max(0, Number(g.scoreA) || 0),
          scoreB: g.scoreB.trim() === '' ? 0 : Math.max(0, Number(g.scoreB) || 0),
          hasInput: g.scoreA.trim() !== '' || g.scoreB.trim() !== '',
        }))
        .filter((g) => g.hasInput || g.scoreA > 0 || g.scoreB > 0),
    [games]
  );

  if (!open || !match) return null;

  const updateGamePoint = (gameNumber: number, side: 'A' | 'B', nextVal: string) => {
    setGames((prev) =>
      prev.map((g) =>
        g.gameNumber === gameNumber
          ? {
              ...g,
              scoreA: side === 'A' ? nextVal : g.scoreA,
              scoreB: side === 'B' ? nextVal : g.scoreB,
            }
          : g
      )
    );
  };

  const bumpPoint = (gameNumber: number, side: 'A' | 'B', delta: number) => {
    setGames((prev) =>
      prev.map((g) => {
        if (g.gameNumber !== gameNumber) return g;
        const curr = Number(side === 'A' ? g.scoreA : g.scoreB) || 0;
        const next = Math.max(0, Math.min(match.maxPoints, curr + delta));
        return side === 'A' ? { ...g, scoreA: String(next) } : { ...g, scoreB: String(next) };
      })
    );
  };

  const handleSubmit = async (finalize: boolean) => {
    setSubmitting(true);
    setError(null);
    try {
      const updated = await aippApi.submitMatchScore(match.id, {
        games: parsedGames.map(({ gameNumber, scoreA, scoreB }) => ({
          gameNumber,
          scoreA,
          scoreB,
        })),
        outcomeType,
        winnerSlot,
        outcomeReason,
        shuttlesUsed,
        umpireName,
        serviceJudgeName,
        actualDurationMinutes: actualDuration.trim() ? Number(actualDuration) : null,
        notes,
        finalize,
        actor: actorName || 'Administrator',
      });
      await onSaved(updated);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save match score');
    } finally {
      setSubmitting(false);
    }
  };

  const sideAName = match.participantAName || (isId ? 'Peserta A' : 'Side A');
  const sideBName = match.participantBName || (isId ? 'Peserta B' : 'Side B');

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={isId ? 'Input Skor Pertandingan BWF' : 'Official BWF Match Score Entry'}
    >
      <div className="bg-white rounded-lg border border-[#E5E7EB] w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden shadow-xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E5E7EB] bg-[#F9FAFB] flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[#111827]">
              {isId ? 'Input Skor Pertandingan' : 'Match Score Entry'} · {match.categoryCode}{' '}
              {match.roundLabel} #{match.matchNumber ?? match.matchOrder}
            </h2>
            <p className="text-xs text-[#6B7280] font-mono tabular-nums mt-0.5">
              Best of {match.matchBestOf} · {match.pointsToWin} {isId ? 'poin' : 'pts'} (maks{' '}
              {match.maxPoints})
              {match.courtName ? ` · ${match.courtName}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {onOpenScoresheet && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => onOpenScoresheet(match)}
              >
                <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isId ? 'Skorsheet' : 'Scoresheet'}</span>
              </Button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={isId ? 'Tutup dialog skor' : 'Close score dialog'}
              className="p-1.5 rounded-md text-[#6B7280] hover:text-[#111827] hover:bg-[#E5E7EB]/60"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5">
          {error && (
            <div
              role="alert"
              className="px-3.5 py-2.5 text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-md"
            >
              {error}
            </div>
          )}

          {/* Matchup Banner */}
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 rounded-md border border-[#E5E7EB] bg-white">
              <p className="text-[11px] font-semibold text-[#6B7280] uppercase">
                {isId ? 'Sisi A (Putih)' : 'Side A (White)'}
              </p>
              <p className="text-sm font-semibold text-[#111827] truncate mt-0.5">
                {match.participantASeed ? `[${match.participantASeed}] ` : ''}
                {sideAName}
              </p>
              {match.participantAClub && (
                <p className="text-xs text-[#6B7280] truncate">{match.participantAClub}</p>
              )}
            </div>
            <div className="p-3 rounded-md border border-[#D1D5DB] bg-[#F3F4F6]">
              <p className="text-[11px] font-semibold text-[#6B7280] uppercase">
                {isId ? 'Sisi B (Abu-abu)' : 'Side B (Shaded)'}
              </p>
              <p className="text-sm font-semibold text-[#111827] truncate mt-0.5">
                {match.participantBSeed ? `[${match.participantBSeed}] ` : ''}
                {sideBName}
              </p>
              {match.participantBClub && (
                <p className="text-xs text-[#6B7280] truncate">{match.participantBClub}</p>
              )}
            </div>
          </div>

          {/* Outcome Type */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <SelectField
              label={isId ? 'Jenis Penyelesaian Laga' : 'Match Outcome Type'}
              value={outcomeType}
              onChange={(e) => setOutcomeType(e.target.value as MatchOutcomeType)}
              options={[
                { value: 'normal', label: isId ? 'Normal (Skor BWF Rally Point)' : 'Normal (BWF Rally Point)' },
                { value: 'walkover', label: isId ? 'Walkover (W/O)' : 'Walkover (W/O)' },
                { value: 'retired', label: isId ? 'Mundur Tengah Laga (Retired)' : 'Retired (Ret.)' },
                { value: 'abandoned', label: isId ? 'Dibatalkan / Dihentikan (ABD)' : 'Abandoned (ABD)' },
              ]}
            />

            {(outcomeType === 'walkover' || outcomeType === 'retired') && (
              <SelectField
                label={isId ? 'Pemenang Resmi' : 'Official Winner'}
                value={winnerSlot ?? ''}
                onChange={(e) => setWinnerSlot((e.target.value || null) as 'A' | 'B' | null)}
                options={[
                  { value: '', label: isId ? '-- Pilih Pemenang --' : '-- Select Winner --' },
                  { value: 'A', label: `A: ${sideAName}` },
                  { value: 'B', label: `B: ${sideBName}` },
                ]}
              />
            )}
          </div>

          {outcomeType !== 'normal' && (
            <InputField
              label={isId ? 'Alasan (Cedera / Tidak Hadir / Catatan Wasit)' : 'Reason (Injury / No-show / Referee Note)'}
              value={outcomeReason}
              onChange={(e) => setOutcomeReason(e.target.value)}
              placeholder={isId ? 'Contoh: Cedera pergelangan kaki di Game 2' : 'e.g., Ankle injury in Game 2'}
            />
          )}

          {/* Game-by-Game Score Grid */}
          {outcomeType !== 'walkover' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#374151]">
                  {isId ? 'Skor Per Game (Rally Point)' : 'Game-by-Game Scores (Rally Point)'}
                </span>
                <span className="text-[11px] text-[#6B7280]">
                  {isId
                    ? `Menang ${match.pointsToWin} poin (selisih 2, maks ${match.maxPoints})`
                    : `Win at ${match.pointsToWin} (lead by 2, cap ${match.maxPoints})`}
                </span>
              </div>

              <div className="border border-[#E5E7EB] rounded-md divide-y divide-[#F3F4F6]">
                {games.map((g) => (
                  <div
                    key={g.gameNumber}
                    className="px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                  >
                    <span className="text-xs font-semibold font-mono text-[#374151] w-16">
                      Game {g.gameNumber}
                    </span>

                    {/* Side A Score Control */}
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => bumpPoint(g.gameNumber, 'A', -1)}
                        aria-label={`Kurangi skor A Game ${g.gameNumber}`}
                        className="w-7 h-8 rounded border border-[#D1D5DB] flex items-center justify-center text-[#4B5563] hover:bg-[#F3F4F6]"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <input
                        type="number"
                        min={0}
                        max={match.maxPoints}
                        aria-label={`Skor Sisi A Game ${g.gameNumber}`}
                        value={g.scoreA}
                        onChange={(e) => updateGamePoint(g.gameNumber, 'A', e.target.value)}
                        placeholder="0"
                        className="w-16 h-8 text-center font-mono tabular-nums text-sm font-semibold border border-[#D1D5DB] rounded focus:border-[#15803D] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => bumpPoint(g.gameNumber, 'A', 1)}
                        aria-label={`Tambah skor A Game ${g.gameNumber}`}
                        className="w-7 h-8 rounded border border-[#D1D5DB] flex items-center justify-center text-[#15803D] hover:bg-[#F0FDF4]"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <span className="font-mono font-bold text-[#9CA3AF]">:</span>

                    {/* Side B Score Control */}
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => bumpPoint(g.gameNumber, 'B', -1)}
                        aria-label={`Kurangi skor B Game ${g.gameNumber}`}
                        className="w-7 h-8 rounded border border-[#D1D5DB] flex items-center justify-center text-[#4B5563] hover:bg-[#F3F4F6]"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <input
                        type="number"
                        min={0}
                        max={match.maxPoints}
                        aria-label={`Skor Sisi B Game ${g.gameNumber}`}
                        value={g.scoreB}
                        onChange={(e) => updateGamePoint(g.gameNumber, 'B', e.target.value)}
                        placeholder="0"
                        className="w-16 h-8 text-center font-mono tabular-nums text-sm font-semibold border border-[#D1D5DB] rounded focus:border-[#15803D] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => bumpPoint(g.gameNumber, 'B', 1)}
                        aria-label={`Tambah skor B Game ${g.gameNumber}`}
                        className="w-7 h-8 rounded border border-[#D1D5DB] flex items-center justify-center text-[#15803D] hover:bg-[#F0FDF4]"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Officials & Match Metadata */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
            <InputField
              label={isId ? 'Wasit (Umpire)' : 'Umpire'}
              value={umpireName}
              onChange={(e) => setUmpireName(e.target.value)}
              placeholder="Nama wasit"
            />
            <InputField
              label="Service Judge"
              value={serviceJudgeName}
              onChange={(e) => setServiceJudgeName(e.target.value)}
              placeholder="Hakim servis"
            />
            <InputField
              label={isId ? 'Shuttlecock' : 'Shuttles'}
              type="number"
              min={0}
              max={99}
              value={shuttlesUsed}
              onChange={(e) => setShuttlesUsed(Math.max(0, Number(e.target.value) || 0))}
            />
            <InputField
              label={isId ? 'Durasi (mnt)' : 'Duration (min)'}
              type="number"
              min={0}
              max={480}
              value={actualDuration}
              onChange={(e) => setActualDuration(e.target.value)}
              placeholder={isId ? 'Otomatis' : 'Auto'}
            />
          </div>

          <InputField
            label={isId ? 'Catatan Pertandingan' : 'Match Notes'}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={isId ? 'Opsional...' : 'Optional...'}
          />

          {/* Audit Trail Disclosure */}
          {auditLog.length > 0 && (
            <div className="border-t border-[#E5E7EB] pt-3">
              <button
                type="button"
                onClick={() => setShowAudit((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4B5563] hover:text-[#111827]"
              >
                <History className="w-3.5 h-3.5" />
                <span>
                  {isId
                    ? `Riwayat Audit Skor (${auditLog.length})`
                    : `Score Audit History (${auditLog.length})`}
                </span>
              </button>
              {showAudit && (
                <ul className="mt-2 space-y-1.5 text-[11px] bg-[#F9FAFB] border border-[#E5E7EB] rounded-md p-3 max-h-36 overflow-y-auto font-mono">
                  {auditLog.map((a) => (
                    <li key={a.id} className="text-[#4B5563]">
                      <span className="text-[#111827] font-semibold">{a.action}</span> ·{' '}
                      {a.previousValue || '-'} → {a.newValue} ({a.actor})
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-[#E5E7EB] bg-[#F9FAFB] flex flex-wrap items-center justify-between gap-2">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={submitting}>
            {isId ? 'Batal' : 'Cancel'}
          </Button>
          <div className="flex flex-wrap items-center gap-2">
            {outcomeType === 'normal' && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void handleSubmit(false)}
                disabled={submitting}
              >
                <Save className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isId ? 'Simpan Skor Berjalan' : 'Save Live Score'}</span>
              </Button>
            )}
            <Button
              variant="primary"
              size="sm"
              onClick={() => void handleSubmit(true)}
              disabled={submitting}
            >
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {submitting
                  ? isId
                    ? 'Menyimpan...'
                    : 'Saving...'
                  : isId
                    ? 'Sahkan & Selesaikan Laga'
                    : 'Finalize Match Result'}
              </span>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
