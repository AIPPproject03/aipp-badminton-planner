import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ClipboardEdit,
  Megaphone,
  Play,
  Printer,
  RefreshCw,
} from 'lucide-react';
import { aippApi } from '../../client/api';
import type {
  AppSettings,
  LiveControlOverview,
  NavSectionId,
  OperationalMatchRecord,
  TournamentRecord,
} from '../../shared/types';
import { OfficialScoresheetModal } from '../matches/OfficialScoresheetModal';
import { ScoreEntryModal } from '../matches/ScoreEntryModal';
import { Button, SectionHeader, StatusText, Surface } from '../ui/Primitives';

interface LiveControlViewProps {
  tournaments: TournamentRecord[];
  activeTournamentId: number | null;
  onSelectTournament: (id: number) => void;
  settings: AppSettings;
  onNavigate: (section: NavSectionId) => void;
  onRefreshAll: () => Promise<void>;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

function formatElapsed(startedAt: string | null, nowTick: number): string {
  if (!startedAt) return '00:00';
  const startMs = new Date(startedAt).getTime();
  if (Number.isNaN(startMs)) return '00:00';
  const diffSec = Math.max(0, Math.floor((nowTick - startMs) / 1000));
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function LiveControlView({
  tournaments,
  activeTournamentId,
  onSelectTournament,
  settings,
  onNavigate,
  onRefreshAll,
  onNotify,
}: LiveControlViewProps) {
  const isId = settings.language === 'id';
  const activeTournament = useMemo(
    () => tournaments.find((t) => t.id === activeTournamentId) ?? tournaments[0] ?? null,
    [tournaments, activeTournamentId]
  );

  const [overview, setOverview] = useState<LiveControlOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyMatchId, setBusyMatchId] = useState<number | null>(null);
  const [dispatchCourtByMatch, setDispatchCourtByMatch] = useState<Record<number, string>>({});
  const [scoreModalMatch, setScoreModalMatch] = useState<OperationalMatchRecord | null>(null);
  const [scoresheetMatch, setScoresheetMatch] = useState<OperationalMatchRecord | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, []);

  const loadLiveControl = useCallback(async () => {
    if (!activeTournament) {
      setOverview(null);
      return;
    }
    setLoading(true);
    try {
      const data = await aippApi.getLiveControlOverview(activeTournament.id);
      setOverview(data);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to load live control');
    } finally {
      setLoading(false);
    }
  }, [activeTournament, onNotify]);

  useEffect(() => {
    void loadLiveControl();
  }, [loadLiveControl]);

  const freeCourts = useMemo(
    () =>
      (overview?.courts ?? []).filter(
        (c) => c.court.isEnabled && c.court.status === 'available' && !c.activeMatch
      ),
    [overview]
  );

  const handleTransition = async (
    match: OperationalMatchRecord,
    status: 'called' | 'on_court' | 'in_progress' | 'scheduled',
    courtId?: number | null
  ) => {
    setBusyMatchId(match.id);
    try {
      await aippApi.updateMatchStatus(match.id, {
        status,
        courtId: courtId !== undefined ? courtId : match.courtId,
      });
      await Promise.all([loadLiveControl(), onRefreshAll()]);
      const statusTextMap: Record<'called' | 'on_court' | 'in_progress' | 'scheduled', { id: string; en: string }> = {
        called: { id: 'Dipanggil', en: 'Called' },
        on_court: { id: 'Di Lapangan', en: 'On Court' },
        in_progress: { id: 'Berlangsung', en: 'In Progress' },
        scheduled: { id: 'Terjadwal', en: 'Scheduled' },
      };
      const label = statusTextMap[status][isId ? 'id' : 'en'];
      onNotify(
        'success',
        isId
          ? `Laga ${match.categoryCode} #${match.matchNumber ?? match.matchOrder} diperbarui ke status ${label}.`
          : `Match ${match.categoryCode} #${match.matchNumber ?? match.matchOrder} moved to ${label}.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to update match status');
    } finally {
      setBusyMatchId(null);
    }
  };

  if (!activeTournament) {
    return (
      <Surface className="p-10 text-center space-y-3">
        <Activity className="w-8 h-8 text-[#9CA3AF] mx-auto" />
        <p className="text-sm font-semibold text-[#111827]">
          {isId ? 'Belum Ada Turnamen Aktif' : 'No Active Tournament'}
        </p>
        <Button variant="primary" size="sm" onClick={() => onNavigate('tournaments')}>
          {isId ? 'Buka Turnamen' : 'Go to Tournaments'}
        </Button>
      </Surface>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#111827] tracking-[-0.02em]">
            {isId ? 'Pusat Kontrol Lapangan (Live Control Center)' : 'Live Tournament Control Center'}
          </h1>
          <p className="text-xs text-[#6B7280] mt-1">
            {isId
              ? 'Meja operasional wasit & panitia: panggil pemain, pantau papan lapangan langsung, cetak skorsheet, dan sahkan hasil.'
              : 'Referee & operations desk: call players, monitor live courts, print official scoresheets, and finalize results.'}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <select
            aria-label={isId ? 'Turnamen Aktif' : 'Active Tournament'}
            value={activeTournament.id}
            onChange={(e) => onSelectTournament(Number(e.target.value))}
            className="h-9 rounded-md border border-[#D1D5DB] bg-white px-3 text-xs font-medium text-[#111827]"
          >
            {tournaments.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void loadLiveControl()}
            disabled={loading}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{isId ? 'Segarkan' : 'Refresh'}</span>
          </Button>
        </div>
      </div>

      {/* Live Metrics Strip */}
      {overview && (
        <Surface>
          <div className="grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-[#E5E7EB]">
            <div className="p-4">
              <p className="text-[11px] font-semibold text-[#6B7280] uppercase">
                {isId ? 'Sedang Berlangsung' : 'Live On Court'}
              </p>
              <p className="text-xl font-bold font-mono tabular-nums text-[#15803D] mt-1">
                {overview.inProgressCount}
              </p>
            </div>
            <div className="p-4">
              <p className="text-[11px] font-semibold text-[#6B7280] uppercase">
                {isId ? 'Antrean Siap' : 'Ready Queue'}
              </p>
              <p className="text-xl font-bold font-mono tabular-nums text-[#111827] mt-1">
                {overview.readyQueue.length}
              </p>
            </div>
            <div className="p-4">
              <p className="text-[11px] font-semibold text-[#6B7280] uppercase">
                {isId ? 'Laga Selesai' : 'Completed'}
              </p>
              <p className="text-xl font-bold font-mono tabular-nums text-[#111827] mt-1">
                {overview.completedCount}
              </p>
            </div>
            <div className="p-4">
              <p className="text-[11px] font-semibold text-[#6B7280] uppercase">
                {isId ? 'Lapangan Kosong' : 'Free Courts'}
              </p>
              <p className="text-xl font-bold font-mono tabular-nums text-[#15803D] mt-1">
                {freeCourts.length} / {overview.courts.length}
              </p>
            </div>
            <div className="p-4">
              <p className="text-[11px] font-semibold text-[#6B7280] uppercase">
                {isId ? 'Konflik Jadwal' : 'Conflicts'}
              </p>
              <p
                className={`text-xl font-bold font-mono tabular-nums mt-1 ${
                  overview.conflicts.length > 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
                }`}
              >
                {overview.conflicts.length}
              </p>
            </div>
          </div>
        </Surface>
      )}

      {/* Conflicts shortcut if any */}
      {overview && overview.conflicts.length > 0 && (
        <div className="px-4 py-3 rounded-md border border-[#FECACA] bg-[#FEF2F2] text-xs text-[#991B1B] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              {isId
                ? `Terdapat ${overview.conflicts.length} peringatan/konflik jadwal.`
                : `${overview.conflicts.length} schedule conflict(s) require attention.`}
            </span>
          </div>
          <Button variant="secondary" size="sm" onClick={() => onNavigate('scheduling')}>
            {isId ? 'Periksa Jadwal' : 'Review Schedule'}
          </Button>
        </div>
      )}

      {/* Live Court Board */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#111827]">
            {isId ? 'Papan Status Lapangan' : 'Live Court Board'}
          </h2>
          <span className="text-xs text-[#6B7280]">
            {overview ? `${overview.courts.length} ${isId ? 'lapangan terdaftar' : 'courts registered'}` : ''}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {(overview?.courts ?? []).map(({ court, activeMatch, nextMatch }) => {
            const isOccupied = Boolean(activeMatch && (activeMatch.status === 'in_progress' || activeMatch.status === 'on_court'));
            const isCalled = Boolean(activeMatch && activeMatch.status === 'called');

            return (
              <Surface
                key={court.id}
                className={`flex flex-col justify-between overflow-hidden ${
                  isOccupied
                    ? 'border-[#15803D]/50 ring-1 ring-[#15803D]/15'
                    : court.status === 'maintenance'
                      ? 'opacity-75'
                      : ''
                }`}
              >
                {/* Court Card Header */}
                <div className="px-4 py-3 border-b border-[#E5E7EB] bg-[#F9FAFB] flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-[#111827]">{court.name}</p>
                    <p className="text-[11px] font-mono text-[#6B7280]">
                      {court.openTime}–{court.closeTime}
                      {court.notes ? ` · ${court.notes}` : ''}
                    </p>
                  </div>
                  <StatusText
                    tone={
                      court.status === 'maintenance'
                        ? 'warning'
                        : isOccupied
                          ? 'info'
                          : isCalled
                            ? 'warning'
                            : 'success'
                    }
                    label={
                      court.status === 'maintenance'
                        ? isId
                          ? 'Pemeliharaan'
                          : 'Maintenance'
                        : isOccupied
                          ? isId
                            ? 'Berlangsung'
                            : 'On Court'
                          : isCalled
                            ? isId
                              ? 'Dipanggil'
                              : 'Called'
                            : isId
                              ? 'Tersedia'
                              : 'Available'
                    }
                  />
                </div>

                {/* Court Body */}
                <div className="p-4 flex-1 space-y-3">
                  {activeMatch ? (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono font-semibold text-[#15803D]">
                          {activeMatch.categoryCode} {activeMatch.roundLabel} #
                          {activeMatch.matchNumber ?? activeMatch.matchOrder}
                        </span>
                        {activeMatch.startedAt && (
                          <span className="font-mono tabular-nums text-[11px] text-[#4B5563]">
                            {formatElapsed(activeMatch.startedAt, nowTick)}
                          </span>
                        )}
                      </div>

                      <div className="space-y-1.5 text-xs border border-[#E5E7EB] rounded-md p-3 bg-[#F9FAFB]/60">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#111827] truncate">
                            {activeMatch.participantAName || 'TBD'}
                          </span>
                          <span className="text-[11px] text-[#6B7280] shrink-0">
                            {activeMatch.participantAClub}
                          </span>
                        </div>
                        <div className="border-t border-[#E5E7EB]" />
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#111827] truncate">
                            {activeMatch.participantBName || 'TBD'}
                          </span>
                          <span className="text-[11px] text-[#6B7280] shrink-0">
                            {activeMatch.participantBClub}
                          </span>
                        </div>
                      </div>

                      {activeMatch.scoreSummary && (
                        <p className="text-xs font-mono tabular-nums font-bold text-[#15803D] text-center">
                          {activeMatch.scoreSummary}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        {activeMatch.status !== 'in_progress' && (
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => void handleTransition(activeMatch, 'in_progress', court.id)}
                            disabled={busyMatchId === activeMatch.id}
                          >
                            <Play className="w-3 h-3" aria-hidden="true" />
                            <span>{isId ? 'Mulai Main' : 'Start Match'}</span>
                          </Button>
                        )}
                        <Button
                          variant={activeMatch.status === 'in_progress' ? 'primary' : 'secondary'}
                          size="sm"
                          onClick={() => setScoreModalMatch(activeMatch)}
                        >
                          <ClipboardEdit className="w-3 h-3" aria-hidden="true" />
                          <span>{isId ? 'Input Skor' : 'Score'}</span>
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setScoresheetMatch(activeMatch)}
                          aria-label={`Skorsheet ${court.name}`}
                        >
                          <Printer className="w-3 h-3" aria-hidden="true" />
                          <span>{isId ? 'Skorsheet' : 'Sheet'}</span>
                        </Button>
                      </div>
                    </div>
                  ) : nextMatch ? (
                    <div className="space-y-3">
                      <p className="text-[11px] font-semibold text-[#6B7280] uppercase">
                        {isId ? 'Berikutnya di Lapangan Ini' : 'Next Scheduled Here'}
                      </p>
                      <div className="text-xs space-y-1">
                        <p className="font-mono font-semibold text-[#15803D]">
                          {nextMatch.categoryCode} {nextMatch.roundLabel} #
                          {nextMatch.matchNumber ?? nextMatch.matchOrder}
                          {nextMatch.scheduledTime ? ` · ${nextMatch.scheduledTime}` : ''}
                        </p>
                        <p className="font-medium text-[#111827]">
                          {nextMatch.participantAName} <span className="text-[#9CA3AF]">vs</span>{' '}
                          {nextMatch.participantBName}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => void handleTransition(nextMatch, 'called', court.id)}
                          disabled={busyMatchId === nextMatch.id}
                        >
                          <Megaphone className="w-3 h-3" aria-hidden="true" />
                          <span>{isId ? 'Panggil' : 'Call'}</span>
                        </Button>
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => void handleTransition(nextMatch, 'in_progress', court.id)}
                          disabled={busyMatchId === nextMatch.id}
                        >
                          <Play className="w-3 h-3" aria-hidden="true" />
                          <span>{isId ? 'Mulai' : 'Start'}</span>
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setScoresheetMatch(nextMatch)}
                          aria-label={`Skorsheet ${nextMatch.categoryCode} #${nextMatch.matchNumber ?? nextMatch.matchOrder}`}
                        >
                          <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="py-5 text-center text-xs text-[#9CA3AF]">
                      {isId
                        ? 'Lapangan kosong — pilih laga dari Antrean Siap Tanding di bawah.'
                        : 'Court idle — dispatch a match from the Ready Queue below.'}
                    </div>
                  )}
                </div>
              </Surface>
            );
          })}
        </div>
      </div>

      {/* Ready-to-Call Match Queue */}
      <Surface>
        <SectionHeader
          title={isId ? 'Antrean Siap Tanding (Ready-to-Call Queue)' : 'Ready-to-Call Match Queue'}
          subtitle={
            isId
              ? 'Semua pertandingan dengan kedua peserta sudah tersedia dan siap dipanggil ke lapangan.'
              : 'Matches with both participants confirmed and ready to call onto court.'
          }
        />

        {!overview || overview.readyQueue.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#6B7280]">
            {isId
              ? 'Tidak ada pertandingan dalam antrean siap tanding saat ini.'
              : 'No matches waiting in the ready queue.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-[11px] font-semibold text-[#6B7280]">
                  <th className="py-2.5 px-4">{isId ? 'Laga' : 'Match'}</th>
                  <th className="py-2.5 px-4">{isId ? 'Peserta' : 'Participants'}</th>
                  <th className="py-2.5 px-3">{isId ? 'Jadwal' : 'Schedule'}</th>
                  <th className="py-2.5 px-3">{isId ? 'Tugaskan Lapangan' : 'Dispatch Court'}</th>
                  <th className="py-2.5 px-4 text-right">{isId ? 'Kontrol Cepat' : 'Quick Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3F4F6]">
                {overview.readyQueue.map((m) => {
                  const chosenCourtId =
                    dispatchCourtByMatch[m.id] ??
                    (m.courtId ? String(m.courtId) : freeCourts[0] ? String(freeCourts[0].court.id) : '');

                  return (
                    <tr key={m.id} className="hover:bg-[#F9FAFB]">
                      <td className="py-3 px-4 whitespace-nowrap font-mono">
                        <span className="font-semibold text-[#15803D]">{m.categoryCode}</span>{' '}
                        <span className="text-[#374151]">
                          {m.roundLabel} #{m.matchNumber ?? m.matchOrder}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-medium text-[#111827]">
                        {m.participantAName} <span className="text-[#9CA3AF] font-normal">vs</span>{' '}
                        {m.participantBName}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap font-mono tabular-nums text-[#4B5563]">
                        {m.scheduledTime ? `${m.scheduledDate} ${m.scheduledTime}` : '—'}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <select
                          aria-label={`Pilih lapangan untuk ${m.categoryCode} #${m.matchNumber ?? m.matchOrder}`}
                          value={chosenCourtId}
                          onChange={(e) =>
                            setDispatchCourtByMatch((prev) => ({ ...prev, [m.id]: e.target.value }))
                          }
                          className="h-7 rounded border border-[#D1D5DB] bg-white px-2 text-xs"
                        >
                          <option value="">{isId ? '-- Pilih --' : '-- Select --'}</option>
                          {overview.courts.map((c) => (
                            <option key={c.court.id} value={String(c.court.id)}>
                              {c.court.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() =>
                              void handleTransition(
                                m,
                                'called',
                                chosenCourtId ? Number(chosenCourtId) : null
                              )
                            }
                            disabled={busyMatchId === m.id}
                          >
                            <Megaphone className="w-3 h-3" aria-hidden="true" />
                            <span>{isId ? 'Panggil' : 'Call'}</span>
                          </Button>
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() =>
                              void handleTransition(
                                m,
                                'in_progress',
                                chosenCourtId ? Number(chosenCourtId) : null
                              )
                            }
                            disabled={busyMatchId === m.id}
                          >
                            <Play className="w-3 h-3" aria-hidden="true" />
                            <span>{isId ? 'Mulai' : 'Start'}</span>
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setScoresheetMatch(m)}
                            aria-label={`Cetak skorsheet ${m.categoryCode} #${m.matchNumber ?? m.matchOrder}`}
                          >
                            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Surface>

      {/* Score Entry Modal */}
      <ScoreEntryModal
        open={Boolean(scoreModalMatch)}
        match={scoreModalMatch}
        language={settings.language}
        actorName={settings.adminName}
        onClose={() => setScoreModalMatch(null)}
        onOpenScoresheet={(m) => setScoresheetMatch(m)}
        onSaved={async (updated) => {
          await Promise.all([loadLiveControl(), onRefreshAll()]);
          onNotify(
            'success',
            isId
              ? `Hasil ${updated.categoryCode} #${updated.matchNumber ?? updated.matchOrder} disahkan.`
              : `Finalized ${updated.categoryCode} #${updated.matchNumber ?? updated.matchOrder}.`
          );
        }}
      />

      {/* Official BWF Landscape Scoresheet Modal */}
      <OfficialScoresheetModal
        open={Boolean(scoresheetMatch)}
        match={scoresheetMatch}
        organizationName={settings.organizationName}
        language={settings.language}
        onClose={() => setScoresheetMatch(null)}
      />
    </div>
  );
}
