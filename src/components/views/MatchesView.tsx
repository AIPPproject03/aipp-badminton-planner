import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, ClipboardEdit, Play, Printer, Swords } from 'lucide-react';
import { aippApi } from '../../client/api';
import type {
  AppSettings,
  CategoryRecord,
  MatchStatus,
  NavSectionId,
  OperationalMatchRecord,
  TournamentRecord,
} from '../../shared/types';
import { OfficialScoresheetModal } from '../matches/OfficialScoresheetModal';
import { ScoreEntryModal } from '../matches/ScoreEntryModal';
import { Button, SectionHeader, StatusText, Surface } from '../ui/Primitives';

interface MatchesViewProps {
  tournaments: TournamentRecord[];
  activeTournamentId: number | null;
  onSelectTournament: (id: number) => void;
  categories: CategoryRecord[];
  settings: AppSettings;
  onNavigate: (section: NavSectionId) => void;
  onRefreshAll: () => Promise<void>;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

type StatusFilterTab = 'all' | 'ready' | 'live' | 'completed';

const STATUS_META: Record<
  MatchStatus,
  { id: string; en: string; tone: 'neutral' | 'info' | 'warning' | 'success' | 'danger' }
> = {
  scheduled: { id: 'Terjadwal', en: 'Scheduled', tone: 'neutral' },
  called: { id: 'Dipanggil', en: 'Called', tone: 'warning' },
  on_court: { id: 'Di Lapangan', en: 'On Court', tone: 'info' },
  in_progress: { id: 'Berlangsung', en: 'In Progress', tone: 'info' },
  completed: { id: 'Selesai', en: 'Completed', tone: 'success' },
  walkover: { id: 'Walkover', en: 'Walkover', tone: 'success' },
  retired: { id: 'Retired', en: 'Retired', tone: 'warning' },
  abandoned: { id: 'Dihentikan', en: 'Abandoned', tone: 'danger' },
  postponed: { id: 'Ditunda', en: 'Postponed', tone: 'warning' },
};

export function MatchesView({
  tournaments,
  activeTournamentId,
  onSelectTournament,
  categories,
  settings,
  onNavigate,
  onRefreshAll,
  onNotify,
}: MatchesViewProps) {
  const isId = settings.language === 'id';
  const activeTournament = useMemo(
    () => tournaments.find((t) => t.id === activeTournamentId) ?? tournaments[0] ?? null,
    [tournaments, activeTournamentId]
  );

  const [matches, setMatches] = useState<OperationalMatchRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [statusTab, setStatusTab] = useState<StatusFilterTab>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [search, setSearch] = useState('');

  const [scoreModalMatch, setScoreModalMatch] = useState<OperationalMatchRecord | null>(null);
  const [scoresheetMatch, setScoresheetMatch] = useState<OperationalMatchRecord | null>(null);

  const loadMatches = useCallback(async () => {
    if (!activeTournament) {
      setMatches([]);
      return;
    }
    setLoading(true);
    try {
      const list = await aippApi.listMatches(activeTournament.id);
      setMatches(list);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to load matches');
    } finally {
      setLoading(false);
    }
  }, [activeTournament, onNotify]);

  useEffect(() => {
    void loadMatches();
  }, [loadMatches]);

  const counts = useMemo(() => {
    const finished = new Set<MatchStatus>(['completed', 'walkover', 'retired', 'abandoned']);
    const live = new Set<MatchStatus>(['called', 'on_court', 'in_progress']);
    return {
      all: matches.length,
      ready: matches.filter(
        (m) =>
          m.status === 'scheduled' &&
          m.participantAEntryId !== null &&
          m.participantBEntryId !== null
      ).length,
      live: matches.filter((m) => live.has(m.status)).length,
      completed: matches.filter((m) => finished.has(m.status)).length,
    };
  }, [matches]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const finished = new Set<MatchStatus>(['completed', 'walkover', 'retired', 'abandoned']);
    const live = new Set<MatchStatus>(['called', 'on_court', 'in_progress']);

    return matches.filter((m) => {
      if (categoryFilter !== 'all' && String(m.categoryId) !== categoryFilter) return false;
      if (
        statusTab === 'ready' &&
        !(
          m.status === 'scheduled' &&
          m.participantAEntryId !== null &&
          m.participantBEntryId !== null
        )
      ) {
        return false;
      }
      if (statusTab === 'live' && !live.has(m.status)) return false;
      if (statusTab === 'completed' && !finished.has(m.status)) return false;

      if (q) {
        const hay = `${m.categoryCode} M${m.matchNumber ?? m.matchOrder} ${m.roundLabel} ${m.participantAName ?? ''} ${m.participantBName ?? ''} ${m.courtName ?? ''} ${m.scoreSummary ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [matches, categoryFilter, statusTab, search]);

  const handleQuickStart = async (m: OperationalMatchRecord) => {
    try {
      await aippApi.updateMatchStatus(m.id, { status: 'in_progress' });
      await Promise.all([loadMatches(), onRefreshAll()]);
      onNotify(
        'success',
        isId
          ? `Pertandingan ${m.categoryCode} #${m.matchNumber ?? m.matchOrder} dimulai.`
          : `Match ${m.categoryCode} #${m.matchNumber ?? m.matchOrder} started.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to start match');
    }
  };

  if (!activeTournament) {
    return (
      <Surface className="p-10 text-center space-y-3">
        <Swords className="w-8 h-8 text-[#9CA3AF] mx-auto" />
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
            {isId ? 'Pertandingan & Input Skor BWF' : 'Matches & Official BWF Scoring'}
          </h1>
          <p className="text-xs text-[#6B7280] mt-1">
            {isId
              ? 'Validasi skor rally-point 21/30, walkover/retired, kemajuan bagan otomatis, audit skor, dan cetak skorsheet resmi.'
              : 'Official 21/30 rally-point validation, walkover/retired handling, automatic bracket advancement, score audit trail, and official scoresheets.'}
          </p>
        </div>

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
      </div>

      {/* Status Filter Bar & Match Table */}
      <Surface>
        <SectionHeader
          title={isId ? 'Daftar Seluruh Pertandingan' : 'All Tournament Matches'}
          action={
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-0.5 p-0.5 bg-[#F3F4F6] rounded-md">
                {(
                  [
                    ['all', isId ? `Semua (${counts.all})` : `All (${counts.all})`],
                    ['ready', isId ? `Siap Main (${counts.ready})` : `Ready (${counts.ready})`],
                    ['live', isId ? `Berjalan (${counts.live})` : `Live (${counts.live})`],
                    ['completed', isId ? `Selesai (${counts.completed})` : `Done (${counts.completed})`],
                  ] as Array<[StatusFilterTab, string]>
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setStatusTab(key)}
                    className={`px-2.5 py-1 text-xs font-medium rounded ${
                      statusTab === key ? 'bg-white text-[#111827] shadow-xs' : 'text-[#4B5563]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <select
                aria-label={isId ? 'Filter Kategori' : 'Filter Category'}
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="h-8 rounded-md border border-[#D1D5DB] bg-white px-2.5 text-xs"
              >
                <option value="all">{isId ? 'Semua Kategori' : 'All Categories'}</option>
                {categories.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>

              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={isId ? 'Cari pemain / skor...' : 'Search player / score...'}
                className="h-8 w-44 rounded-md border border-[#D1D5DB] bg-white px-2.5 text-xs"
              />
            </div>
          }
        />

        {loading ? (
          <div className="p-8 text-center text-xs text-[#6B7280]">
            {isId ? 'Memuat daftar pertandingan...' : 'Loading matches...'}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <p className="text-xs text-[#6B7280]">
              {matches.length === 0
                ? isId
                  ? 'Belum ada pertandingan. Silakan buat undian terlebih dahulu.'
                  : 'No matches generated yet. Generate a draw first.'
                : isId
                  ? 'Tidak ada pertandingan pada filter ini.'
                  : 'No matches match this filter.'}
            </p>
            {matches.length === 0 && (
              <Button variant="secondary" size="sm" onClick={() => onNavigate('draws')}>
                {isId ? 'Buka Undian & Bagan' : 'Open Draws & Brackets'}
              </Button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-[11px] font-semibold text-[#6B7280]">
                  <th className="py-2.5 px-4">{isId ? 'Laga' : 'Match'}</th>
                  <th className="py-2.5 px-4">{isId ? 'Sisi A vs Sisi B' : 'Participants'}</th>
                  <th className="py-2.5 px-3">{isId ? 'Lapangan & Jam' : 'Court & Time'}</th>
                  <th className="py-2.5 px-3">{isId ? 'Skor Resmi' : 'Official Score'}</th>
                  <th className="py-2.5 px-3">{isId ? 'Status' : 'Status'}</th>
                  <th className="py-2.5 px-4 text-right">{isId ? 'Aksi' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3F4F6]">
                {filtered.map((m) => {
                  const st = STATUS_META[m.status];
                  const canPlay = Boolean(m.participantAEntryId && m.participantBEntryId);
                  const aWon = Boolean(m.winnerEntryId && m.winnerEntryId === m.participantAEntryId);
                  const bWon = Boolean(m.winnerEntryId && m.winnerEntryId === m.participantBEntryId);

                  return (
                    <tr key={m.id} className="hover:bg-[#F9FAFB]">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="font-mono font-semibold text-[#15803D]">
                          {m.categoryCode}
                        </span>{' '}
                        <span className="font-mono text-[#374151]">
                          {m.roundLabel} #{m.matchNumber ?? m.matchOrder}
                        </span>
                        {m.groupName && (
                          <p className="text-[11px] text-[#6B7280]">{m.groupName}</p>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={
                                aWon ? 'font-semibold text-[#14532D]' : 'font-medium text-[#111827]'
                              }
                            >
                              {m.participantASeed ? `[${m.participantASeed}] ` : ''}
                              {m.participantAName || (isId ? 'Menunggu' : 'TBD')}
                            </span>
                            {aWon && <Check className="w-3.5 h-3.5 text-[#15803D]" />}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span
                              className={
                                bWon ? 'font-semibold text-[#14532D]' : 'font-medium text-[#111827]'
                              }
                            >
                              {m.participantBSeed ? `[${m.participantBSeed}] ` : ''}
                              {m.participantBName || (isId ? 'Menunggu' : 'TBD')}
                            </span>
                            {bWon && <Check className="w-3.5 h-3.5 text-[#15803D]" />}
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap text-[#374151]">
                        <p>{m.courtName || '—'}</p>
                        {m.scheduledTime && (
                          <p className="text-[11px] font-mono text-[#6B7280]">
                            {m.scheduledDate} {m.scheduledTime}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span className="font-mono tabular-nums font-semibold text-[#111827]">
                          {m.scoreSummary || '—'}
                        </span>
                        {(m.shuttlesUsed > 0 || m.actualDurationMinutes) && (
                          <p className="text-[11px] font-mono text-[#6B7280]">
                            {m.actualDurationMinutes ? `${m.actualDurationMinutes}m` : ''}
                            {m.actualDurationMinutes && m.shuttlesUsed > 0 ? ' · ' : ''}
                            {m.shuttlesUsed > 0 ? `${m.shuttlesUsed} kok` : ''}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <StatusText tone={st.tone} label={st[isId ? 'id' : 'en']} />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {canPlay && m.status === 'scheduled' && (
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => void handleQuickStart(m)}
                            >
                              <Play className="w-3 h-3" aria-hidden="true" />
                              <span>{isId ? 'Mulai' : 'Start'}</span>
                            </Button>
                          )}
                          <Button
                            variant={m.status === 'completed' ? 'secondary' : 'primary'}
                            size="sm"
                            onClick={() => setScoreModalMatch(m)}
                            disabled={!canPlay}
                          >
                            <ClipboardEdit className="w-3 h-3" aria-hidden="true" />
                            <span>
                              {m.status === 'completed' || m.status === 'walkover' || m.status === 'retired'
                                ? isId
                                  ? 'Edit Skor'
                                  : 'Edit Score'
                                : isId
                                  ? 'Input Skor'
                                  : 'Score'}
                            </span>
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setScoresheetMatch(m)}
                            aria-label={`Cetak skorsheet ${m.categoryCode} M${m.matchNumber ?? m.matchOrder}`}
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
          await Promise.all([loadMatches(), onRefreshAll()]);
          onNotify(
            'success',
            isId
              ? `Skor ${updated.categoryCode} #${updated.matchNumber ?? updated.matchOrder} disimpan (${updated.scoreSummary || updated.status}).`
              : `Saved score for ${updated.categoryCode} #${updated.matchNumber ?? updated.matchOrder}.`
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
