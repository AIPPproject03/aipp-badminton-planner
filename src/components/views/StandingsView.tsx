import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  Download,
  FileText,
  Medal,
  RefreshCw,
  Search,
  Trophy,
  Users,
} from 'lucide-react';
import { aippApi } from '../../client/api';
import { downloadBinaryFile, downloadTextFile } from '../../client/download';
import {
  buildClubMedalsCsv,
  buildPlayerStatsCsv,
  buildStandingsCsv,
} from '../../client/excelExporter';
import {
  buildCertificateRecipients,
  generateCertificatesPdf,
  generateOfficialReportPdf,
} from '../../client/officialReportsPdf';
import type {
  AppSettings,
  NavSectionId,
  TournamentRecord,
  TournamentStandingsOverview,
} from '../../shared/types';
import { Button, SectionHeader, StatusText, Surface } from '../ui/Primitives';

interface StandingsViewProps {
  tournaments: TournamentRecord[];
  activeTournamentId: number | null;
  onSelectTournament: (id: number) => void;
  settings: AppSettings;
  onNavigate: (section: NavSectionId) => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

type StandingsTab = 'podiums' | 'groups' | 'medals' | 'players';

export function StandingsView({
  tournaments,
  activeTournamentId,
  onSelectTournament,
  settings,
  onNavigate,
  onNotify,
}: StandingsViewProps) {
  const isId = settings.language === 'id';
  const [tab, setTab] = useState<StandingsTab>('podiums');
  const [data, setData] = useState<TournamentStandingsOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyExport, setBusyExport] = useState<string | null>(null);
  const [playerSearch, setPlayerSearch] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');

  const activeTournament = useMemo(
    () => tournaments.find((t) => t.id === activeTournamentId) ?? null,
    [tournaments, activeTournamentId]
  );

  const loadStandings = useCallback(async () => {
    if (!activeTournamentId) {
      setData(null);
      return;
    }
    setLoading(true);
    try {
      const res = await aippApi.getTournamentStandings(activeTournamentId);
      setData(res);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to load standings');
    } finally {
      setLoading(false);
    }
  }, [activeTournamentId, onNotify]);

  useEffect(() => {
    void loadStandings();
  }, [loadStandings]);

  const filteredPodiums = useMemo(() => {
    if (!data) return [];
    if (selectedCategoryId === 'all') return data.podiums;
    return data.podiums.filter((p) => String(p.categoryId) === selectedCategoryId);
  }, [data, selectedCategoryId]);

  const filteredGroups = useMemo(() => {
    if (!data) return [];
    if (selectedCategoryId === 'all') return data.groupStandings;
    return data.groupStandings.filter((g) => String(g.categoryId) === selectedCategoryId);
  }, [data, selectedCategoryId]);

  const filteredPlayers = useMemo(() => {
    if (!data) return [];
    const q = playerSearch.trim().toLowerCase();
    if (!q) return data.playerStats;
    return data.playerStats.filter(
      (p) =>
        p.playerName.toLowerCase().includes(q) ||
        p.clubName.toLowerCase().includes(q) ||
        p.categories.some((c) => c.toLowerCase().includes(q))
    );
  }, [data, playerSearch]);

  const handleDownloadCategoryCertificates = async (categoryId: number, categoryCode: string) => {
    if (!activeTournamentId || !activeTournament) return;
    setBusyExport(`cert-${categoryId}`);
    try {
      const bundle = await aippApi.getTournamentReportBundle(activeTournamentId);
      const recipients = buildCertificateRecipients(bundle, 'winners', categoryId);
      const bytes = await generateCertificatesPdf(recipients, bundle, {
        language: settings.language,
        directorName: settings.certificateSignatoryName || bundle.tournament.director,
        directorTitle: settings.certificateSignatoryTitle || (isId ? 'Direktur Turnamen' : 'Tournament Director'),
      });
      const slug = activeTournament.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      downloadBinaryFile(`sertifikat-${slug}-${categoryCode.toLowerCase()}.pdf`, bytes, 'application/pdf');
      onNotify(
        'success',
        isId
          ? `Sertifikat juara kategori ${categoryCode} berhasil diunduh.`
          : `Winner certificates for ${categoryCode} downloaded.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to generate certificate PDF');
    } finally {
      setBusyExport(null);
    }
  };

  const handleExportPdf = async (reportId: 'winners_podium' | 'group_standings' | 'club_medals' | 'player_statistics') => {
    if (!activeTournamentId || !activeTournament) return;
    setBusyExport(reportId);
    try {
      const bundle = await aippApi.getTournamentReportBundle(activeTournamentId);
      const bytes = await generateOfficialReportPdf(reportId, bundle, {
        language: settings.language,
        categoryId: selectedCategoryId !== 'all' ? Number(selectedCategoryId) : undefined,
      });
      const slug = activeTournament.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      downloadBinaryFile(`${reportId}-${slug}.pdf`, bytes, 'application/pdf');
      onNotify('success', isId ? 'Dokumen PDF berhasil diunduh.' : 'PDF report downloaded.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'PDF export failed');
    } finally {
      setBusyExport(null);
    }
  };

  const handleExportCsv = async (kind: 'standings' | 'medals' | 'players') => {
    if (!activeTournamentId || !activeTournament) return;
    setBusyExport(`csv-${kind}`);
    try {
      const bundle = await aippApi.getTournamentReportBundle(activeTournamentId);
      const slug = activeTournament.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      const content =
        kind === 'standings'
          ? buildStandingsCsv(bundle)
          : kind === 'medals'
            ? buildClubMedalsCsv(bundle)
            : buildPlayerStatsCsv(bundle);
      downloadTextFile(`${kind}-${slug}.csv`, content, 'text/csv;charset=utf-8');
      onNotify('success', isId ? 'File CSV berhasil diunduh.' : 'CSV exported.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'CSV export failed');
    } finally {
      setBusyExport(null);
    }
  };

  if (tournaments.length === 0) {
    return (
      <Surface className="p-8 text-center space-y-3">
        <Trophy className="w-8 h-8 text-[#9CA3AF] mx-auto" />
        <p className="text-sm font-semibold text-[#111827]">
          {isId ? 'Belum ada turnamen terdaftar' : 'No tournaments found'}
        </p>
        <p className="text-xs text-[#6B7280]">
          {isId
            ? 'Buat turnamen dan selesaikan pertandingan untuk melihat podium, klasemen BWF, dan medali klub.'
            : 'Create a tournament and finalize matches to inspect podiums, BWF standings, and club medals.'}
        </p>
        <Button variant="primary" size="sm" onClick={() => onNavigate('tournaments')}>
          {isId ? 'Buka Manajemen Turnamen' : 'Open Tournaments'}
        </Button>
      </Surface>
    );
  }

  return (
    <div className="space-y-5">
      {/* Page Header & Tournament Selector */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#111827] tracking-[-0.02em]">
            {isId ? 'Klasemen, Podium & Statistik Resmi' : 'Official Standings, Podiums & Statistics'}
          </h1>
          <p className="text-xs text-[#6B7280] mt-0.5">
            {isId
              ? 'Perhitungan tie-break resmi BWF (Menang -> Head-to-Head -> Selisih Gim -> Selisih Poin), perolehan medali klub, dan statistik pemain.'
              : 'Official BWF tie-break calculations (Wins -> Head-to-Head -> Game Diff -> Point Diff), club medals, and player stats.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label={isId ? 'Pilih Turnamen' : 'Select Tournament'}
            value={activeTournamentId ?? ''}
            onChange={(e) => onSelectTournament(Number(e.target.value))}
            className="px-3 py-1.5 text-xs font-medium bg-white border border-[#D1D5DB] rounded-md text-[#111827]"
          >
            {tournaments.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <Button variant="secondary" size="sm" onClick={() => void loadStandings()} disabled={loading}>
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{isId ? 'Muat Ulang' : 'Refresh'}</span>
          </Button>
          <Button variant="primary" size="sm" onClick={() => onNavigate('reports')}>
            <FileText className="w-3.5 h-3.5" />
            <span>{isId ? '16 Laporan PDF' : '16 PDF Reports'}</span>
          </Button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Surface className="p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6B7280]">
            {isId ? 'Kategori Selesai' : 'Finalized Categories'}
          </p>
          <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-[#111827]">
            {data ? `${data.summary.finalizedCategories} / ${data.summary.totalCategories}` : '-'}
          </p>
          <p className="text-xs text-[#6B7280] mt-1">
            {isId ? 'Podium resmi terkonfirmasi' : 'Confirmed podium categories'}
          </p>
        </Surface>
        <Surface className="p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6B7280]">
            {isId ? 'Pertandingan Selesai' : 'Matches Completed'}
          </p>
          <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-[#15803D]">
            {data ? `${data.summary.completedMatches} / ${data.summary.totalMatches}` : '-'}
          </p>
          <p className="text-xs text-[#6B7280] mt-1">
            {data && data.summary.totalMatches > 0
              ? `${Math.round((data.summary.completedMatches / data.summary.totalMatches) * 100)}% ${isId ? 'progres laga' : 'completion'}`
              : isId
                ? 'Belum ada bagan laga'
                : 'No draw matches yet'}
          </p>
        </Surface>
        <Surface className="p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6B7280]">
            {isId ? 'Kontingen Klub' : 'Clubs Participating'}
          </p>
          <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-[#111827]">
            {data ? data.clubMedals.length : '-'}
          </p>
          <p className="text-xs text-[#6B7280] mt-1">
            {data
              ? `${data.clubMedals.reduce((s, c) => s + c.totalMedals, 0)} ${isId ? 'total medali didistribusikan' : 'medals awarded'}`
              : '-'}
          </p>
        </Surface>
        <Surface className="p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6B7280]">
            {isId ? 'Konsumsi Shuttlecock' : 'Shuttlecock Usage'}
          </p>
          <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-[#111827]">
            {data ? data.summary.totalShuttlesUsed : '-'}
          </p>
          <p className="text-xs text-[#6B7280] mt-1">
            {data?.summary.avgMatchDurationMinutes
              ? `${isId ? 'Rata-rata durasi' : 'Avg duration'}: ${data.summary.avgMatchDurationMinutes} ${isId ? 'mnt' : 'min'}`
              : isId
                ? 'Durasi terekam otomatis'
                : 'Auto-tracked duration'}
          </p>
        </Surface>
      </div>

      {/* Tab Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E7EB]">
        <div className="flex items-center gap-1 overflow-x-auto">
          {(
            [
              { id: 'podiums', icon: Trophy, label: isId ? 'Podium & Juara' : 'Podiums & Winners' },
              { id: 'groups', icon: Award, label: isId ? 'Klasemen BWF' : 'BWF Group Standings' },
              { id: 'medals', icon: Medal, label: isId ? 'Medali Klub' : 'Club Medals' },
              { id: 'players', icon: BarChart3, label: isId ? 'Statistik Pemain' : 'Player Statistics' },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
                  active
                    ? 'border-[#15803D] text-[#14532D]'
                    : 'border-transparent text-[#6B7280] hover:text-[#111827]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {(tab === 'podiums' || tab === 'groups') && data && data.podiums.length > 0 && (
          <div className="pb-2">
            <select
              aria-label={isId ? 'Filter Kategori' : 'Filter Category'}
              value={selectedCategoryId}
              onChange={(e) => setSelectedCategoryId(e.target.value)}
              className="px-2.5 py-1 text-xs bg-white border border-[#D1D5DB] rounded-md text-[#111827]"
            >
              <option value="all">{isId ? 'Semua Kategori' : 'All Categories'}</option>
              {data.podiums.map((p) => (
                <option key={p.categoryId} value={String(p.categoryId)}>
                  {p.categoryCode} — {p.categoryName}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* TAB 1: PODIUM & JUARA */}
      {tab === 'podiums' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-[#6B7280]">
              {isId
                ? 'Podium dihitung otomatis dari hasil Final, perebutan tempat ke-3, atau semifinalis bersama (standar BWF).'
                : 'Podiums are calculated automatically from Finals, 3rd-place playoffs, or BWF joint-3rd semifinalists.'}
            </p>
            <Button
              variant="secondary"
              size="sm"
              disabled={busyExport !== null}
              onClick={() => void handleExportPdf('winners_podium')}
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isId ? 'Unduh Daftar Juara PDF' : 'Download Winners PDF'}</span>
            </Button>
          </div>

          {filteredPodiums.length === 0 ? (
            <Surface className="p-8 text-center text-xs text-[#6B7280]">
              {isId ? 'Belum ada kategori pada turnamen ini.' : 'No categories found in this tournament.'}
            </Surface>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredPodiums.map((podium) => (
                <Surface key={podium.categoryId} className="overflow-hidden">
                  <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[#E5E7EB] bg-[#F9FAFB]">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[#15803D]">
                          {podium.categoryCode}
                        </span>
                        <h3 className="text-sm font-semibold text-[#111827] truncate">
                          {podium.categoryName}
                        </h3>
                      </div>
                      <p className="text-[11px] text-[#6B7280] mt-0.5 font-mono tabular-nums">
                        {podium.format.replace(/_/g, ' ')} • {podium.completedMatches}/{podium.totalMatches}{' '}
                        {isId ? 'laga selesai' : 'matches done'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <StatusText
                        tone={podium.isFinalized ? 'success' : 'warning'}
                        label={
                          podium.isFinalized
                            ? isId
                              ? 'Selesai'
                              : 'Finalized'
                            : isId
                              ? 'Berlangsung'
                              : 'In Progress'
                        }
                      />
                      {podium.placements.length > 0 && (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={busyExport === `cert-${podium.categoryId}`}
                          onClick={() =>
                            void handleDownloadCategoryCertificates(
                              podium.categoryId,
                              podium.categoryCode
                            )
                          }
                        >
                          <Award className="w-3.5 h-3.5" />
                          <span>{isId ? 'Sertifikat' : 'Cert PDF'}</span>
                        </Button>
                      )}
                    </div>
                  </div>

                  {podium.placements.length === 0 ? (
                    <div className="px-4 py-6 text-center text-xs text-[#6B7280]">
                      {isId
                        ? 'Podium akan muncul otomatis setelah pertandingan Final selesai.'
                        : 'Podium will appear automatically once the Final match is completed.'}
                    </div>
                  ) : (
                    <div className="divide-y divide-[#F3F4F6]">
                      {podium.placements.map((pl) => {
                        const medalColor =
                          pl.medal === 'gold'
                            ? 'text-[#B45309]'
                            : pl.medal === 'silver'
                              ? 'text-[#4B5563]'
                              : 'text-[#9A3412]';
                        const rankText =
                          pl.rankLabel === '1'
                            ? isId
                              ? 'Juara 1 • Emas'
                              : '1st • Gold'
                            : pl.rankLabel === '2'
                              ? isId
                                ? 'Juara 2 • Perak'
                                : '2nd • Silver'
                              : pl.rankLabel === '3'
                                ? isId
                                  ? 'Juara 3 • Perunggu'
                                  : '3rd • Bronze'
                                : isId
                                  ? 'Juara 3 Bersama'
                                  : 'Joint 3rd • Bronze';

                        return (
                          <div
                            key={`${podium.categoryId}-${pl.entryId}-${pl.rankLabel}`}
                            className="flex items-center justify-between gap-3 px-4 py-2.5"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span
                                className={`font-mono tabular-nums text-xs font-bold w-9 shrink-0 ${medalColor}`}
                              >
                                #{pl.rankLabel}
                              </span>
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-[#111827] truncate">
                                  {pl.label}
                                </p>
                                <p className="text-[11px] text-[#6B7280] truncate">
                                  {pl.clubName || 'Independen'}
                                </p>
                              </div>
                            </div>
                            <span className={`text-[11px] font-semibold shrink-0 ${medalColor}`}>
                              {rankText}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </Surface>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: KLASEMEN BWF */}
      {tab === 'groups' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-[#6B7280]">
              {isId
                ? 'Urutan Tie-Break BWF: (1) Menang -> (2) Head-to-Head (2 peserta) -> (3) Selisih Gim (GD) -> (4) Selisih Poin (PD) -> (5) Poin Menang.'
                : 'BWF Tie-Break Hierarchy: (1) Wins -> (2) Head-to-Head (2-way) -> (3) Game Diff (GD) -> (4) Point Diff (PD) -> (5) Points Won.'}
            </p>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={busyExport !== null}
                onClick={() => void handleExportCsv('standings')}
              >
                <Download className="w-3.5 h-3.5" />
                <span>CSV</span>
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={busyExport !== null}
                onClick={() => void handleExportPdf('group_standings')}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>PDF</span>
              </Button>
            </div>
          </div>

          {filteredGroups.length === 0 ? (
            <Surface className="p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-[#111827]">
                {isId ? 'Belum ada tabel klasemen grup / liga' : 'No group or league tables yet'}
              </p>
              <p className="text-xs text-[#6B7280]">
                {isId
                  ? 'Tabel klasemen BWF otomatis terbentuk untuk kategori berformat Round Robin, Liga, atau Fase Grup + Gugur.'
                  : 'BWF standings tables appear automatically for Round Robin, League, or Group + Knockout categories.'}
              </p>
            </Surface>
          ) : (
            filteredGroups.map((tbl) => (
              <Surface key={`${tbl.categoryId}-${tbl.groupName}`} className="overflow-hidden">
                <SectionHeader
                  title={`${tbl.categoryCode} — ${tbl.categoryName} (${tbl.groupName})`}
                  subtitle={
                    tbl.qualifiersCount > 0
                      ? isId
                        ? `Top ${tbl.qualifiersCount} lolos ke babak gugur`
                        : `Top ${tbl.qualifiersCount} qualify to knockout stage`
                      : isId
                        ? 'Klasemen penuh sistem kompetisi'
                        : 'Full competition league table'
                  }
                />
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-[11px] font-semibold uppercase tracking-[0.03em] text-[#6B7280]">
                        <th className="py-2.5 px-3 text-center w-10">#</th>
                        <th className="py-2.5 px-3">{isId ? 'Peserta / Pasangan' : 'Participant'}</th>
                        <th className="py-2.5 px-3">{isId ? 'Klub' : 'Club'}</th>
                        <th className="py-2.5 px-2.5 text-right">M</th>
                        <th className="py-2.5 px-2.5 text-right">W</th>
                        <th className="py-2.5 px-2.5 text-right">L</th>
                        <th className="py-2.5 px-2.5 text-center">{isId ? 'Gim' : 'Games'}</th>
                        <th className="py-2.5 px-2.5 text-right">GD</th>
                        <th className="py-2.5 px-2.5 text-center">{isId ? 'Poin' : 'Points'}</th>
                        <th className="py-2.5 px-2.5 text-right">PD</th>
                        <th className="py-2.5 px-3 text-right">{isId ? 'Status / TB' : 'Status / TB'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F3F4F6] text-xs">
                      {tbl.rows.map((r) => (
                        <tr key={r.entryId} className={r.qualified ? 'bg-[#F0FDF4]/60' : 'hover:bg-[#F9FAFB]'}>
                          <td className="py-2.5 px-3 text-center font-mono tabular-nums font-bold text-[#111827]">
                            {r.rank}
                          </td>
                          <td className="py-2.5 px-3 font-medium text-[#111827]">
                            {r.seedNumber ? (
                              <span className="font-mono text-[#6B7280] mr-1.5">[{r.seedNumber}]</span>
                            ) : null}
                            {r.label}
                          </td>
                          <td className="py-2.5 px-3 text-[#4B5563]">{r.clubName || 'Independen'}</td>
                          <td className="py-2.5 px-2.5 text-right font-mono tabular-nums">{r.played}</td>
                          <td className="py-2.5 px-2.5 text-right font-mono tabular-nums font-bold text-[#15803D]">
                            {r.won}
                          </td>
                          <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-[#6B7280]">
                            {r.lost}
                          </td>
                          <td className="py-2.5 px-2.5 text-center font-mono tabular-nums">
                            {r.gamesWon}-{r.gamesLost}
                          </td>
                          <td
                            className={`py-2.5 px-2.5 text-right font-mono tabular-nums font-medium ${
                              r.gameDiff > 0
                                ? 'text-[#15803D]'
                                : r.gameDiff < 0
                                  ? 'text-[#B91C1C]'
                                  : 'text-[#6B7280]'
                            }`}
                          >
                            {r.gameDiff > 0 ? `+${r.gameDiff}` : r.gameDiff}
                          </td>
                          <td className="py-2.5 px-2.5 text-center font-mono tabular-nums">
                            {r.pointsWon}-{r.pointsLost}
                          </td>
                          <td
                            className={`py-2.5 px-2.5 text-right font-mono tabular-nums font-medium ${
                              r.pointDiff > 0
                                ? 'text-[#15803D]'
                                : r.pointDiff < 0
                                  ? 'text-[#B91C1C]'
                                  : 'text-[#6B7280]'
                            }`}
                          >
                            {r.pointDiff > 0 ? `+${r.pointDiff}` : r.pointDiff}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-[11px]">
                            {r.qualified && (
                              <span className="font-bold text-[#15803D] mr-1.5">
                                {isId ? 'LOLOS' : 'QUAL'}
                              </span>
                            )}
                            {r.tieBreakNote && <span className="text-[#6B7280]">{r.tieBreakNote}</span>}
                            {!r.qualified && !r.tieBreakNote && <span className="text-[#9CA3AF]">-</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Surface>
            ))
          )}
        </div>
      )}

      {/* TAB 3: MEDALI KLUB */}
      {tab === 'medals' && (
        <Surface className="overflow-hidden">
          <SectionHeader
            title={isId ? 'Klasemen Perolehan Medali Klub' : 'Official Club Medal Table'}
            subtitle={
              isId
                ? 'Diurutkan berdasarkan Emas -> Perak -> Perunggu -> Jumlah Kemenangan Laga.'
                : 'Ranked by Gold -> Silver -> Bronze -> Total Match Wins.'
            }
            action={
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={busyExport !== null}
                  onClick={() => void handleExportCsv('medals')}
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>CSV</span>
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={busyExport !== null}
                  onClick={() => void handleExportPdf('club_medals')}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>PDF</span>
                </Button>
              </div>
            }
          />
          {!data || data.clubMedals.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#6B7280]">
              {isId ? 'Belum ada data klub pada turnamen ini.' : 'No club data found for this tournament.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-[11px] font-semibold uppercase tracking-[0.03em] text-[#6B7280]">
                    <th className="py-2.5 px-4 text-center w-12">#</th>
                    <th className="py-2.5 px-4">{isId ? 'Klub / Kontingen' : 'Club / Delegation'}</th>
                    <th className="py-2.5 px-3 text-right text-[#B45309]">{isId ? 'Emas' : 'Gold'}</th>
                    <th className="py-2.5 px-3 text-right text-[#4B5563]">{isId ? 'Perak' : 'Silver'}</th>
                    <th className="py-2.5 px-3 text-right text-[#9A3412]">{isId ? 'Perunggu' : 'Bronze'}</th>
                    <th className="py-2.5 px-3 text-right">{isId ? 'Total' : 'Total'}</th>
                    <th className="py-2.5 px-3 text-right">{isId ? 'Entri' : 'Entries'}</th>
                    <th className="py-2.5 px-4 text-right">{isId ? 'Menang / Main' : 'Won / Played'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3F4F6] text-xs">
                  {data.clubMedals.map((c) => (
                    <tr key={c.clubName} className="hover:bg-[#F9FAFB]">
                      <td className="py-2.5 px-4 text-center font-mono tabular-nums font-bold text-[#111827]">
                        {c.rank}
                      </td>
                      <td className="py-2.5 px-4 font-semibold text-[#111827]">{c.clubName}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-[#B45309]">
                        {c.gold}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#4B5563]">
                        {c.silver}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#9A3412]">
                        {c.bronze}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-[#111827]">
                        {c.totalMedals}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#4B5563]">
                        {c.entriesCount}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#15803D]">
                        {c.matchesWon} / {c.matchesPlayed}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Surface>
      )}

      {/* TAB 4: STATISTIK PEMAIN & UTILISASI LAPANGAN */}
      {tab === 'players' && (
        <div className="space-y-4">
          <Surface className="overflow-hidden">
            <SectionHeader
              title={isId ? 'Statistik Performa Pemain' : 'Player Performance Statistics'}
              subtitle={
                isId
                  ? 'Rekapitulasi individu dari seluruh pertandingan selesai (tunggal & ganda).'
                  : 'Individual performance metrics aggregated across completed singles and doubles matches.'
              }
              action={
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#9CA3AF] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={playerSearch}
                      onChange={(e) => setPlayerSearch(e.target.value)}
                      placeholder={isId ? 'Cari pemain / klub...' : 'Search player / club...'}
                      className="pl-8 pr-3 py-1.5 text-xs bg-white border border-[#D1D5DB] rounded-md text-[#111827] w-48"
                    />
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busyExport !== null}
                    onClick={() => void handleExportCsv('players')}
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>CSV</span>
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busyExport !== null}
                    onClick={() => void handleExportPdf('player_statistics')}
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>PDF</span>
                  </Button>
                </div>
              }
            />

            {filteredPlayers.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#6B7280]">
                <Users className="w-6 h-6 text-[#9CA3AF] mx-auto mb-2" />
                {isId
                  ? 'Statistik pemain akan muncul setelah ada pertandingan yang diselesaikan.'
                  : 'Player statistics populate once matches are completed.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-[11px] font-semibold uppercase tracking-[0.03em] text-[#6B7280]">
                      <th className="py-2.5 px-3 text-right w-10">#</th>
                      <th className="py-2.5 px-3">{isId ? 'Nama Pemain' : 'Player'}</th>
                      <th className="py-2.5 px-3">{isId ? 'Klub' : 'Club'}</th>
                      <th className="py-2.5 px-3">{isId ? 'Kategori' : 'Categories'}</th>
                      <th className="py-2.5 px-2.5 text-right">{isId ? 'Main' : 'P'}</th>
                      <th className="py-2.5 px-2.5 text-center">W-L</th>
                      <th className="py-2.5 px-2.5 text-right">Win%</th>
                      <th className="py-2.5 px-2.5 text-center">{isId ? 'Gim' : 'Games'}</th>
                      <th className="py-2.5 px-2.5 text-center">{isId ? 'Poin' : 'Points'}</th>
                      <th className="py-2.5 px-2.5 text-right">+/-</th>
                      <th className="py-2.5 px-3 text-right">{isId ? 'Avg Durasi' : 'Avg Dur'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F3F4F6] text-xs">
                    {filteredPlayers.map((p, idx) => (
                      <tr key={`${p.playerId ?? p.playerName}-${idx}`} className="hover:bg-[#F9FAFB]">
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#6B7280]">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-[#111827]">{p.playerName}</td>
                        <td className="py-2.5 px-3 text-[#4B5563]">{p.clubName}</td>
                        <td className="py-2.5 px-3 font-mono text-[11px] text-[#374151]">
                          {p.categories.join(', ')}
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-mono tabular-nums">{p.matchesPlayed}</td>
                        <td className="py-2.5 px-2.5 text-center font-mono tabular-nums font-medium">
                          {p.matchesWon}-{p.matchesLost}
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-mono tabular-nums font-bold text-[#15803D]">
                          {p.winRatePct}%
                        </td>
                        <td className="py-2.5 px-2.5 text-center font-mono tabular-nums">
                          {p.gamesWon}-{p.gamesLost}
                        </td>
                        <td className="py-2.5 px-2.5 text-center font-mono tabular-nums">
                          {p.pointsWon}-{p.pointsLost}
                        </td>
                        <td
                          className={`py-2.5 px-2.5 text-right font-mono tabular-nums font-medium ${
                            p.pointDiff > 0
                              ? 'text-[#15803D]'
                              : p.pointDiff < 0
                                ? 'text-[#B91C1C]'
                                : 'text-[#6B7280]'
                          }`}
                        >
                          {p.pointDiff > 0 ? `+${p.pointDiff}` : p.pointDiff}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#6B7280]">
                          {p.avgMatchDurationMinutes ? `${p.avgMatchDurationMinutes} mnt` : '-'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Surface>

          {/* Court Utilization Analytics */}
          {data && data.courtUtilization.length > 0 && (
            <Surface className="overflow-hidden">
              <SectionHeader
                title={isId ? 'Utilisasi Lapangan & Konsumsi Shuttlecock' : 'Court Utilization & Shuttlecocks'}
                subtitle={
                  isId
                    ? 'Distribusi beban pertandingan dan durasi aktif per lapangan.'
                    : 'Match distribution, duration, and shuttlecock usage per court.'
                }
              />
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-[11px] font-semibold uppercase tracking-[0.03em] text-[#6B7280]">
                      <th className="py-2.5 px-4">{isId ? 'Lapangan' : 'Court'}</th>
                      <th className="py-2.5 px-3 text-right">{isId ? 'Ditugaskan' : 'Assigned'}</th>
                      <th className="py-2.5 px-3 text-right">{isId ? 'Selesai' : 'Done'}</th>
                      <th className="py-2.5 px-3 text-right">{isId ? 'Aktif' : 'Live'}</th>
                      <th className="py-2.5 px-3 text-right">{isId ? 'Total Durasi' : 'Total Min'}</th>
                      <th className="py-2.5 px-3 text-right">{isId ? 'Rata-rata' : 'Avg Min'}</th>
                      <th className="py-2.5 px-4 text-right">Shuttlecock</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F3F4F6] text-xs">
                    {data.courtUtilization.map((c) => (
                      <tr key={c.courtId} className="hover:bg-[#F9FAFB]">
                        <td className="py-2.5 px-4 font-semibold text-[#111827]">
                          {c.courtName} <span className="font-mono text-[#6B7280]">(#{c.courtNumber})</span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{c.totalAssigned}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#15803D] font-semibold">
                          {c.completedMatches}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{c.inProgressMatches}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {c.totalDurationMinutes} mnt
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#6B7280]">
                          {c.avgDurationMinutes ? `${c.avgDurationMinutes} mnt` : '-'}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">
                          {c.totalShuttlesUsed}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Surface>
          )}
        </div>
      )}
    </div>
  );
}
