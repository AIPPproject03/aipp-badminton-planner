import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Download,
  GitBranch,
  Lock,
  Printer,
  RefreshCw,
  RotateCcw,
  Shuffle,
  Trophy,
  Unlock,
} from 'lucide-react';
import { aippApi } from '../../client/api';
import { generateBracketSchedulePdf } from '../../client/bracketPdf';
import { downloadBinaryFile } from '../../client/download';
import { generateOfficialScoresheetsPdf } from '../../client/scoresheetPdf';
import type {
  AppSettings,
  CategoryDrawOverview,
  CategoryRecord,
  CompetitionFormat,
  DrawSlotRecord,
  NavSectionId,
  OperationalMatchRecord,
  SeedingRule,
  TournamentDrawSummaryItem,
  TournamentRecord,
} from '../../shared/types';
import { GroupStageRenderer, KnockoutBracket } from '../draws/BracketRenderer';
import { OfficialScoresheetModal } from '../matches/OfficialScoresheetModal';
import { ScoreEntryModal } from '../matches/ScoreEntryModal';
import {
  Button,
  ConfirmDialog,
  InputField,
  SectionHeader,
  SelectField,
  StatusText,
  Surface,
} from '../ui/Primitives';

interface DrawsViewProps {
  tournaments: TournamentRecord[];
  activeTournamentId: number | null;
  onSelectTournament: (id: number) => void;
  categories: CategoryRecord[];
  settings: AppSettings;
  onNavigate: (section: NavSectionId) => void;
  onRefreshAll: () => Promise<void>;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

const FORMAT_LABELS: Record<CompetitionFormat, { id: string; en: string }> = {
  single_elimination: { id: 'Sistem Gugur (Single Elimination)', en: 'Single Elimination' },
  double_elimination: { id: 'Gugur Ganda (Double Elimination)', en: 'Double Elimination' },
  round_robin: { id: 'Setengah Kompetisi (Round Robin)', en: 'Round Robin' },
  group_knockout: { id: 'Fase Grup + Gugur (Group + KO)', en: 'Group Stage + Knockout' },
  league: { id: 'Liga (League)', en: 'League' },
  custom: { id: 'Gugur Kustom', en: 'Custom Knockout' },
};

export function DrawsView({
  tournaments,
  activeTournamentId,
  onSelectTournament,
  categories,
  settings,
  onNavigate,
  onRefreshAll,
  onNotify,
}: DrawsViewProps) {
  const isId = settings.language === 'id';
  const activeTournament = useMemo(
    () => tournaments.find((t) => t.id === activeTournamentId) ?? tournaments[0] ?? null,
    [tournaments, activeTournamentId]
  );

  const [summaries, setSummaries] = useState<TournamentDrawSummaryItem[]>([]);
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(
    categories[0]?.id ?? null
  );
  const [drawOverview, setDrawOverview] = useState<CategoryDrawOverview | null>(null);
  const [loadingDraw, setLoadingDraw] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Configuration state synced to selected category
  const [format, setFormat] = useState<CompetitionFormat>('single_elimination');
  const [seedingRule, setSeedingRule] = useState<SeedingRule>('standard');
  const [groupCount, setGroupCount] = useState<number>(2);
  const [qualifiersPerGroup, setQualifiersPerGroup] = useState<number>(2);
  const [thirdPlacePlayoff, setThirdPlacePlayoff] = useState<boolean>(false);

  // Interactive UI controls
  const [swapMode, setSwapMode] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<DrawSlotRecord | null>(null);
  const [compactBracket, setCompactBracket] = useState(false);
  const [groupKoTab, setGroupKoTab] = useState<'groups' | 'knockout'>('groups');
  const [doubleElimTab, setDoubleElimTab] = useState<'all' | 'winners' | 'losers'>('all');

  // Confirmation dialogs
  const [confirmPublishOpen, setConfirmPublishOpen] = useState(false);
  const [confirmUnpublishOpen, setConfirmUnpublishOpen] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  // Phase 4: Pre-match Official BWF Scoresheet & Quick Score from Bracket
  const [scoresheetMatch, setScoresheetMatch] = useState<OperationalMatchRecord | null>(null);
  const [scoreEntryMatch, setScoreEntryMatch] = useState<OperationalMatchRecord | null>(null);
  const [downloadingBatchPdf, setDownloadingBatchPdf] = useState(false);
  const [downloadingBracketPdf, setDownloadingBracketPdf] = useState(false);

  // Keep selectedCategoryId valid when switching tournaments
  useEffect(() => {
    if (categories.length === 0) {
      setSelectedCategoryId(null);
      setDrawOverview(null);
      return;
    }
    if (!selectedCategoryId || !categories.some((c) => c.id === selectedCategoryId)) {
      setSelectedCategoryId(categories[0].id);
    }
  }, [categories, selectedCategoryId]);

  const loadSummaries = useCallback(async () => {
    if (!activeTournament) {
      setSummaries([]);
      return;
    }
    try {
      const list = await aippApi.listTournamentDraws(activeTournament.id);
      setSummaries(list);
    } catch {
      setSummaries([]);
    }
  }, [activeTournament]);

  const loadCategoryDraw = useCallback(async (catId: number | null) => {
    if (!catId) {
      setDrawOverview(null);
      return;
    }
    setLoadingDraw(true);
    setActionError(null);
    try {
      const data = await aippApi.getCategoryDraw(catId);
      setDrawOverview(data);
      setFormat(data.draw?.format ?? data.category.competitionFormat);
      setSeedingRule(data.draw?.seedingRule ?? data.category.seedingRule);
      setGroupCount(
        data.draw?.format === 'group_knockout'
          ? Math.max(2, data.draw.groupCount)
          : Math.max(2, data.category.groupCount)
      );
      setQualifiersPerGroup(
        data.draw?.format === 'group_knockout'
          ? Math.max(1, data.draw.qualifiersPerGroup)
          : Math.max(2, data.category.qualifiersPerGroup)
      );
      setThirdPlacePlayoff(data.draw?.thirdPlacePlayoff ?? data.category.thirdPlacePlayoff);
      setSwapMode(false);
      setSelectedSlot(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to load draw');
    } finally {
      setLoadingDraw(false);
    }
  }, []);

  useEffect(() => {
    void loadSummaries();
  }, [loadSummaries, categories]);

  useEffect(() => {
    void loadCategoryDraw(selectedCategoryId);
  }, [selectedCategoryId, loadCategoryDraw]);

  const handleGenerateDraw = async () => {
    if (!selectedCategoryId) return;
    setBusy('generate');
    setActionError(null);
    try {
      const updated = await aippApi.generateDraw({
        categoryId: selectedCategoryId,
        format,
        seedingRule,
        groupCount: format === 'group_knockout' ? groupCount : 1,
        qualifiersPerGroup: format === 'group_knockout' ? qualifiersPerGroup : 1,
        thirdPlacePlayoff:
          format === 'single_elimination' || format === 'group_knockout' || format === 'custom'
            ? thirdPlacePlayoff
            : false,
      });
      setDrawOverview(updated);
      setSwapMode(false);
      setSelectedSlot(null);
      await Promise.all([loadSummaries(), onRefreshAll()]);
      onNotify(
        'success',
        isId
          ? `Undian ${updated.category.code} berhasil dibuat (${updated.matches.filter((m) => !m.isBye).length} pertandingan).`
          : `Draw generated for ${updated.category.code} (${updated.matches.filter((m) => !m.isBye).length} matches).`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Draw generation failed';
      setActionError(msg);
      onNotify('error', msg);
    } finally {
      setBusy(null);
    }
  };

  const handleSlotClick = async (slot: DrawSlotRecord) => {
    if (!selectedCategoryId || !swapMode) return;
    if (!selectedSlot) {
      setSelectedSlot(slot);
      return;
    }
    if (selectedSlot.id === slot.id) {
      setSelectedSlot(null);
      return;
    }

    setBusy('swap');
    setActionError(null);
    try {
      const updated = await aippApi.swapDrawSlots({
        categoryId: selectedCategoryId,
        slotIdA: selectedSlot.id,
        slotIdB: slot.id,
      });
      setDrawOverview(updated);
      setSelectedSlot(null);
      await loadSummaries();
      onNotify(
        'success',
        isId
          ? `Slot #${selectedSlot.slotNumber} berhasil ditukar dengan Slot #${slot.slotNumber}.`
          : `Swapped Slot #${selectedSlot.slotNumber} with Slot #${slot.slotNumber}.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Swap failed';
      setActionError(msg);
      setSelectedSlot(null);
    } finally {
      setBusy(null);
    }
  };

  const handlePublish = async () => {
    if (!selectedCategoryId) return;
    setBusy('publish');
    setActionError(null);
    try {
      const updated = await aippApi.publishDraw(selectedCategoryId);
      setDrawOverview(updated);
      setSwapMode(false);
      setSelectedSlot(null);
      setConfirmPublishOpen(false);
      await Promise.all([loadSummaries(), onRefreshAll()]);
      onNotify(
        'success',
        isId
          ? `Undian ${updated.category.code} dipublikasikan dan pendaftaran dikunci.`
          : `Draw for ${updated.category.code} published and registrations locked.`
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Publish failed');
      setConfirmPublishOpen(false);
    } finally {
      setBusy(null);
    }
  };

  const handleUnpublish = async () => {
    if (!selectedCategoryId) return;
    setBusy('unpublish');
    setActionError(null);
    try {
      const updated = await aippApi.unpublishDraw(selectedCategoryId);
      setDrawOverview(updated);
      setConfirmUnpublishOpen(false);
      await Promise.all([loadSummaries(), onRefreshAll()]);
      onNotify(
        'success',
        isId
          ? `Undian ${updated.category.code} dibuka kembali ke status Draft.`
          : `Draw for ${updated.category.code} unlocked to Draft.`
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unlock failed');
      setConfirmUnpublishOpen(false);
    } finally {
      setBusy(null);
    }
  };

  const handleReset = async () => {
    if (!selectedCategoryId) return;
    setBusy('reset');
    setActionError(null);
    try {
      await aippApi.resetDraw(selectedCategoryId);
      setConfirmResetOpen(false);
      await Promise.all([loadCategoryDraw(selectedCategoryId), loadSummaries(), onRefreshAll()]);
      onNotify('success', isId ? 'Draft undian berhasil direset.' : 'Draft draw cleared.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Reset failed');
      setConfirmResetOpen(false);
    } finally {
      setBusy(null);
    }
  };

  const handleAdvanceQualifiers = async () => {
    if (!selectedCategoryId) return;
    setBusy('advance');
    setActionError(null);
    try {
      const updated = await aippApi.advanceGroupQualifiers(selectedCategoryId);
      setDrawOverview(updated);
      setGroupKoTab('knockout');
      await Promise.all([loadSummaries(), onRefreshAll()]);
      onNotify(
        'success',
        isId
          ? 'Juara dan runner-up grup berhasil ditempatkan ke Babak Gugur.'
          : 'Group qualifiers advanced into the Knockout bracket.'
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to advance qualifiers');
    } finally {
      setBusy(null);
    }
  };

  const handleOpenScoresheet = useCallback(
    async (matchId: number) => {
      try {
        const { match } = await aippApi.getMatchDetail(matchId);
        setScoresheetMatch(match);
      } catch (err) {
        onNotify('error', err instanceof Error ? err.message : 'Failed to load scoresheet');
      }
    },
    [onNotify]
  );

  const handleOpenScoreEntry = useCallback(
    async (matchId: number) => {
      try {
        const { match } = await aippApi.getMatchDetail(matchId);
        setScoreEntryMatch(match);
      } catch (err) {
        onNotify('error', err instanceof Error ? err.message : 'Failed to load match score');
      }
    },
    [onNotify]
  );

  const handleDownloadCategoryScoresheets = async () => {
    if (!activeTournament || !selectedCategoryId || !drawOverview) return;
    setDownloadingBatchPdf(true);
    try {
      const opMatches = await aippApi.listMatches(activeTournament.id, {
        categoryId: selectedCategoryId,
      });
      if (opMatches.length === 0) {
        onNotify(
          'error',
          isId
            ? 'Belum ada pertandingan non-BYE pada kategori ini.'
            : 'No playable matches found in this category.'
        );
        return;
      }
      const bytes = await generateOfficialScoresheetsPdf(opMatches, {
        organizationName: settings.organizationName,
      });
      const safeCode = drawOverview.category.code.replace(/[^A-Za-z0-9_-]+/g, '_');
      downloadBinaryFile(`Scoresheets_${safeCode}.pdf`, bytes, 'application/pdf');
      onNotify(
        'success',
        isId
          ? `${opMatches.length} lembar skorsheet BWF (${drawOverview.category.code}) diunduh.`
          : `Downloaded ${opMatches.length} BWF scoresheets (${drawOverview.category.code}).`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'PDF generation failed');
    } finally {
      setDownloadingBatchPdf(false);
    }
  };

  const handleDownloadBracketPdf = async () => {
    if (!activeTournament || !drawOverview || !drawOverview.draw) return;
    setDownloadingBracketPdf(true);
    try {
      const bytes = await generateBracketSchedulePdf(activeTournament, drawOverview, {
        organizationName: settings.organizationName,
        language: settings.language,
      });
      const safeCode = drawOverview.category.code.replace(/[^A-Za-z0-9_-]+/g, '_');
      const safeTournament = activeTournament.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'turnamen';
      downloadBinaryFile(`Skema_Jadwal_${safeCode}_${safeTournament}.pdf`, bytes, 'application/pdf');
      onNotify(
        'success',
        isId
          ? `PDF Skema & Jadwal (${drawOverview.category.code}) berhasil diunduh.`
          : `Downloaded Draw & Schedule PDF (${drawOverview.category.code}).`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to build bracket PDF');
    } finally {
      setDownloadingBracketPdf(false);
    }
  };

  const handlePrintBracket = () => {
    document.body.classList.add('aipp-printing-bracket');
    const cleanup = () => {
      document.body.classList.remove('aipp-printing-bracket');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    window.setTimeout(() => {
      document.body.classList.remove('aipp-printing-bracket');
    }, 1000);
  };

  if (!activeTournament) {
    return (
      <Surface className="p-10 text-center space-y-3 max-w-xl">
        <GitBranch className="w-7 h-7 text-[#9CA3AF] mx-auto" aria-hidden="true" />
        <h1 className="text-base font-semibold text-[#111827]">
          {isId ? 'Belum Ada Turnamen Dipilih' : 'No Tournament Available'}
        </h1>
        <p className="text-xs text-[#6B7280]">
          {isId
            ? 'Buat turnamen dan daftarkan peserta terlebih dahulu sebelum membuat undian pertandingan.'
            : 'Create a tournament and register participants before generating competition draws.'}
        </p>
        <Button variant="primary" size="sm" onClick={() => onNavigate('tournaments')}>
          {isId ? 'Buka Manajemen Turnamen' : 'Go to Tournaments'}
        </Button>
      </Surface>
    );
  }

  if (categories.length === 0) {
    return (
      <Surface className="p-10 text-center space-y-3 max-w-xl">
        <GitBranch className="w-7 h-7 text-[#9CA3AF] mx-auto" aria-hidden="true" />
        <h1 className="text-base font-semibold text-[#111827]">
          {isId ? 'Belum Ada Kategori Pertandingan' : 'No Categories Configured'}
        </h1>
        <p className="text-xs text-[#6B7280]">
          {isId
            ? 'Tambahkan kategori pertandingan (MS, WS, MD, WD, XD) dan daftarkan peserta terlebih dahulu.'
            : 'Add competition categories and register confirmed entries before creating draws.'}
        </p>
        <Button variant="primary" size="sm" onClick={() => onNavigate('categories')}>
          {isId ? 'Konfigurasi Kategori' : 'Configure Categories'}
        </Button>
      </Surface>
    );
  }

  const draw = drawOverview?.draw ?? null;
  const isPublished = draw?.status === 'published';
  const realMatchCount = (drawOverview?.matches ?? []).filter((m) => !m.isBye).length;

  const mainMatches = (drawOverview?.matches ?? []).filter((m) => m.bracketSection === 'main');
  const thirdPlaceMatch =
    (drawOverview?.matches ?? []).find((m) => m.bracketSection === 'third_place') ?? null;
  const winnersMatches = (drawOverview?.matches ?? []).filter(
    (m) => m.bracketSection === 'winners'
  );
  const losersMatches = (drawOverview?.matches ?? []).filter(
    (m) => m.bracketSection === 'losers'
  );
  const grandFinalMatches = (drawOverview?.matches ?? []).filter(
    (m) => m.bracketSection === 'grand_final'
  );
  const knockoutMatches = (drawOverview?.matches ?? []).filter(
    (m) => m.bracketSection === 'knockout'
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="aipp-bracket-print-hide flex flex-wrap items-end justify-between gap-4">
        <div className="flex-1 min-w-[260px] max-w-2xl">
          <h1 className="text-xl font-bold text-[#111827] tracking-[-0.02em]">
            {isId ? 'Undian & Bagan Pertandingan' : 'Draws & Competition Brackets'}
          </h1>
          <p className="text-sm text-[#6B7280] mt-1">
            {isId
              ? 'Mesin undian BWF dengan penempatan unggulan, bye otomatis, pemisahan klub, penukaran slot manual, dan penguncian bagan resmi.'
              : 'BWF-compliant draw engine with standard seeding, automatic byes, club separation, manual slot adjustments, and official draw publishing.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            aria-label={isId ? 'Pilih Turnamen Aktif' : 'Select Active Tournament'}
            value={activeTournament.id}
            onChange={(e) => onSelectTournament(Number(e.target.value))}
            className="px-3 py-1.5 text-xs font-medium bg-white border border-[#D1D5DB] rounded-md text-[#111827]"
          >
            {tournaments.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>

          {draw && (
            <>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void handleDownloadBracketPdf()}
                disabled={downloadingBracketPdf}
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {downloadingBracketPdf
                    ? isId
                      ? 'Menyiapkan PDF...'
                      : 'Building PDF...'
                    : isId
                      ? 'PDF Skema & Jadwal'
                      : 'Draw & Schedule PDF'}
                </span>
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void handleDownloadCategoryScoresheets()}
                disabled={downloadingBatchPdf}
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {downloadingBatchPdf
                    ? isId
                      ? 'Membuat PDF...'
                      : 'Building PDF...'
                    : isId
                      ? 'PDF Skorsheet'
                      : 'Scoresheets PDF'}
                </span>
              </Button>
              <Button variant="secondary" size="sm" onClick={handlePrintBracket}>
                <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isId ? 'Cetak Skema' : 'Print Draw'}</span>
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Category Readiness Selector Strip */}
      <Surface className="aipp-bracket-print-hide">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-[11px] font-semibold text-[#6B7280]">
                <th className="py-2.5 px-5">{isId ? 'Kategori' : 'Category'}</th>
                <th className="py-2.5 px-4">{isId ? 'Format Kompetisi' : 'Format'}</th>
                <th className="py-2.5 px-4 text-right">{isId ? 'Peserta Sah' : 'Confirmed'}</th>
                <th className="py-2.5 px-4 text-right">{isId ? 'Laga' : 'Matches'}</th>
                <th className="py-2.5 px-5 text-right">{isId ? 'Status Undian' : 'Draw Status'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F3F4F6]">
              {(summaries.length > 0
                ? summaries
                : categories.map((c) => ({
                  categoryId: c.id,
                  categoryCode: c.code,
                  categoryName: c.name,
                  eventType: c.eventType,
                  competitionFormat: c.competitionFormat,
                  confirmedEntriesCount: c.confirmedEntryCount,
                  drawStatus: c.drawPublished ? ('published' as const) : ('none' as const),
                  drawSize: 0,
                  byeCount: 0,
                  matchCount: 0,
                  completedMatchCount: 0,
                }))
              ).map((item) => {
                const isSelected = selectedCategoryId === item.categoryId;
                return (
                  <tr
                    key={item.categoryId}
                    className={`transition-colors ${isSelected ? 'bg-[#F0FDF4]/70' : 'hover:bg-[#F9FAFB]'
                      }`}
                  >
                    <td className="py-3 px-5">
                      <button
                        type="button"
                        onClick={() => setSelectedCategoryId(item.categoryId)}
                        className="text-left group flex items-center gap-2"
                      >
                        <span className="font-mono font-semibold text-[#15803D]">
                          {item.categoryCode}
                        </span>
                        <span
                          className={`text-sm ${isSelected
                              ? 'font-semibold text-[#111827]'
                              : 'font-medium text-[#374151] group-hover:text-[#111827]'
                            }`}
                        >
                          {item.categoryName}
                        </span>
                      </button>
                    </td>
                    <td className="py-3 px-4 text-[#4B5563]">
                      {FORMAT_LABELS[item.competitionFormat][isId ? 'id' : 'en']}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#111827]">
                      {item.confirmedEntriesCount}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#374151]">
                      {item.matchCount}
                    </td>
                    <td className="py-3 px-5 text-right">
                      <StatusText
                        tone={
                          item.drawStatus === 'published'
                            ? 'success'
                            : item.drawStatus === 'draft'
                              ? 'warning'
                              : 'neutral'
                        }
                        label={
                          item.drawStatus === 'published'
                            ? isId
                              ? 'Dipublikasi'
                              : 'Published'
                            : item.drawStatus === 'draft'
                              ? 'Draft'
                              : isId
                                ? 'Belum Diundi'
                                : 'Not Drawn'
                        }
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Surface>

      {/* Active Category Draw Controls & Canvas */}
      {loadingDraw || !drawOverview ? (
        <Surface className="p-8 text-center text-xs text-[#6B7280]">
          {isId ? 'Memuat data undian kategori...' : 'Loading category draw...'}
        </Surface>
      ) : (
        <>
          {/* Draw Control Bar */}
          <Surface className="aipp-bracket-print-hide">
            <SectionHeader
              title={`${drawOverview.category.code} — ${drawOverview.category.name}`}
              subtitle={
                isId
                  ? `${drawOverview.confirmedEntriesCount} peserta terkonfirmasi · ${draw
                    ? `Bagan ${draw.drawSize} · ${draw.byeCount} bye · ${realMatchCount} pertandingan`
                    : 'Siap untuk diundi'
                  }`
                  : `${drawOverview.confirmedEntriesCount} confirmed entries · ${draw
                    ? `Draw size ${draw.drawSize} · ${draw.byeCount} byes · ${realMatchCount} matches`
                    : 'Ready to generate draw'
                  }`
              }
              action={
                <div className="flex flex-wrap items-center gap-2">
                  {draw && !isPublished && (
                    <>
                      <Button
                        variant={swapMode ? 'primary' : 'secondary'}
                        size="sm"
                        onClick={() => {
                          setSwapMode((prev) => !prev);
                          setSelectedSlot(null);
                        }}
                        disabled={busy !== null}
                      >
                        <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>
                          {swapMode
                            ? isId
                              ? 'Selesai Tukar Slot'
                              : 'Done Swapping'
                            : isId
                              ? 'Tukar Slot Manual'
                              : 'Manual Swap'}
                        </span>
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setConfirmResetOpen(true)}
                        disabled={busy !== null || drawOverview.hasStartedMatches}
                      >
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{isId ? 'Reset' : 'Reset'}</span>
                      </Button>
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => setConfirmPublishOpen(true)}
                        disabled={busy !== null}
                      >
                        <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{isId ? 'Publikasikan & Kunci' : 'Publish & Lock'}</span>
                      </Button>
                    </>
                  )}

                  {draw && isPublished && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setConfirmUnpublishOpen(true)}
                      disabled={busy !== null || drawOverview.hasStartedMatches}
                    >
                      <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{isId ? 'Buka Kunci Draft' : 'Unlock to Draft'}</span>
                    </Button>
                  )}
                </div>
              }
            />

            {(!isPublished || actionError || swapMode || drawOverview.confirmedEntriesCount < 2) && (
              <div className="p-5 space-y-4">
                {actionError && (
                  <div
                    role="alert"
                    className="px-3.5 py-2.5 text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-md"
                  >
                    {actionError}
                  </div>
                )}

                {swapMode && (
                  <div className="px-3.5 py-2.5 text-xs bg-[#F0FDF4] border border-[#BBF7D0] text-[#14532D] rounded-md flex items-center justify-between gap-3">
                    <span>
                      {selectedSlot
                        ? isId
                          ? `Slot dipilih: ${selectedSlot.groupName} #${selectedSlot.slotNumber} (${selectedSlot.isBye ? 'BYE' : selectedSlot.displayName}). Klik slot tujuan untuk menukar posisi.`
                          : `Selected: ${selectedSlot.groupName} #${selectedSlot.slotNumber} (${selectedSlot.isBye ? 'BYE' : selectedSlot.displayName}). Click a second slot to swap.`
                        : isId
                          ? 'Mode Tukar Slot aktif: klik dua slot peserta/bye pada Babak 1 atau Grup untuk menukar posisi secara manual.'
                          : 'Manual Swap Mode active: click any two Round 1 or Group slots to swap positions.'}
                    </span>
                    {selectedSlot && (
                      <button
                        type="button"
                        onClick={() => setSelectedSlot(null)}
                        className="font-semibold underline shrink-0"
                      >
                        {isId ? 'Batal Pilihan' : 'Clear'}
                      </button>
                    )}
                  </div>
                )}

                {/* Generator Controls (visible when unlocked) */}
                {!isPublished && (
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                    <div className="md:col-span-4">
                      <SelectField
                        label={isId ? 'Format Kompetisi' : 'Competition Format'}
                        value={format}
                        onChange={(e) => {
                          const nextFormat = e.target.value as CompetitionFormat;
                          setFormat(nextFormat);
                          if (nextFormat === 'group_knockout') {
                            setGroupCount((prev) => Math.max(2, prev));
                            setQualifiersPerGroup((prev) => Math.max(2, prev));
                          }
                        }}
                        options={(Object.keys(FORMAT_LABELS) as CompetitionFormat[]).map((k) => ({
                          value: k,
                          label: FORMAT_LABELS[k][isId ? 'id' : 'en'],
                        }))}
                      />
                    </div>
                    <div className="md:col-span-3">
                      <SelectField
                        label={isId ? 'Aturan Seeding' : 'Seeding Rule'}
                        value={seedingRule}
                        onChange={(e) => setSeedingRule(e.target.value as SeedingRule)}
                        options={[
                          {
                            value: 'standard',
                            label: isId ? 'BWF Standar + Pisah Klub' : 'BWF Standard + Club Split',
                          },
                          {
                            value: 'manual',
                            label: isId ? 'Urutan Manual' : 'Manual Order',
                          },
                          {
                            value: 'random',
                            label: isId ? 'Acak Penuh' : 'Full Random',
                          },
                        ]}
                      />
                    </div>

                    {format === 'group_knockout' && (
                      <>
                        <div className="md:col-span-1">
                          <InputField
                            label={isId ? 'Grup' : 'Groups'}
                            type="number"
                            min={2}
                            max={16}
                            value={groupCount}
                            onChange={(e) => setGroupCount(Math.max(1, Number(e.target.value)))}
                          />
                        </div>
                        <div className="md:col-span-1">
                          <InputField
                            label={isId ? 'Lolos' : 'Qual.'}
                            type="number"
                            min={1}
                            max={8}
                            value={qualifiersPerGroup}
                            onChange={(e) =>
                              setQualifiersPerGroup(Math.max(1, Number(e.target.value)))
                            }
                          />
                        </div>
                      </>
                    )}

                    <div
                      className={`flex items-center justify-end gap-2 ${format === 'group_knockout' ? 'md:col-span-3' : 'md:col-span-5'
                        }`}
                    >
                      {(format === 'single_elimination' ||
                        format === 'group_knockout' ||
                        format === 'custom') && (
                          <label className="inline-flex items-center gap-2 text-xs text-[#374151] mr-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={thirdPlacePlayoff}
                              onChange={(e) => setThirdPlacePlayoff(e.target.checked)}
                              className="h-4 w-4 rounded border-[#D1D5DB] text-[#15803D]"
                            />
                            <span>{isId ? 'Juara 3' : '3rd Place'}</span>
                          </label>
                        )}

                      <Button
                        variant="primary"
                        size="sm"
                        onClick={handleGenerateDraw}
                        disabled={busy !== null || drawOverview.confirmedEntriesCount < 2}
                      >
                        {draw ? (
                          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <Shuffle className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>
                          {busy === 'generate'
                            ? isId
                              ? 'Mengundi...'
                              : 'Generating...'
                            : draw
                              ? isId
                                ? 'Undi Ulang Draft'
                                : 'Regenerate Draft'
                              : isId
                                ? 'Buat Undian'
                                : 'Generate Draw'}
                        </span>
                      </Button>
                    </div>
                  </div>
                )}

                {drawOverview.confirmedEntriesCount < 2 && (
                  <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-[#F9FAFB] border border-[#E5E7EB] rounded-md text-xs text-[#4B5563]">
                    <span>
                      {isId
                        ? 'Minimal 2 peserta berstatus Terkonfirmasi diperlukan pada kategori ini sebelum membuat undian.'
                        : 'At least 2 Confirmed entries are required in this category before generating a draw.'}
                    </span>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => onNavigate('participants')}
                    >
                      {isId ? 'Daftarkan Peserta' : 'Register Participants'}
                    </Button>
                  </div>
                )}
              </div>
            )}
          </Surface>

          {/* Rendered Bracket / Group Stage */}
          {draw && (
            <Surface className="aipp-bracket-print-root p-5 space-y-5">
              {/* Official Print-Only Header (for paper/A4 print notice boards) */}
              <div className="hidden print:block border-b-2 border-[#15803D] pb-3 mb-4">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#15803D]">
                      {settings.organizationName || 'AIPP Badminton Planner'} ·{' '}
                      {isId ? 'SKEMA PERTANDINGAN & JADWAL RESMI' : 'OFFICIAL DRAW & MATCH SCHEDULE'}
                    </p>
                    <h2 className="text-lg font-bold text-[#111827] mt-0.5">
                      {drawOverview.category.code} — {drawOverview.category.name}
                    </h2>
                    <p className="text-xs text-[#4B5563]">
                      {activeTournament.name} ·{' '}
                      {[activeTournament.venue, activeTournament.city].filter(Boolean).join(', ') ||
                        '-'}{' '}
                      · {activeTournament.startDate} – {activeTournament.endDate}
                    </p>
                  </div>
                  <div className="text-right text-[11px] font-mono text-[#4B5563]">
                    <p className="font-semibold text-[#111827]">
                      {isPublished
                        ? isId
                          ? 'UNDIAN RESMI'
                          : 'OFFICIAL DRAW'
                        : 'DRAFT'}
                    </p>
                    <p>
                      {FORMAT_LABELS[draw.format][isId ? 'id' : 'en']}
                    </p>
                    <p>
                      {draw.participantCount} {isId ? 'peserta' : 'entries'} · {realMatchCount}{' '}
                      {isId ? 'laga' : 'matches'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Visualization Sub-toolbar */}
              <div className="aipp-bracket-print-hide flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E5E7EB]">
                <div className="flex flex-wrap items-center gap-3">
                  <StatusText
                    tone={isPublished ? 'success' : 'warning'}
                    label={
                      isPublished
                        ? isId
                          ? 'Undian Resmi (Terkunci)'
                          : 'Official Draw (Locked)'
                        : isId
                          ? 'Pratinjau Draft'
                          : 'Draft Preview'
                    }
                  />
                  <span className="text-xs font-mono tabular-nums text-[#6B7280]">
                    {FORMAT_LABELS[draw.format][isId ? 'id' : 'en']} · {draw.participantCount}{' '}
                    {isId ? 'peserta' : 'entries'}
                    {draw.byeCount > 0 ? ` · ${draw.byeCount} BYE` : ''}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {draw.format === 'group_knockout' && (
                    <>
                      <div className="inline-flex items-center gap-1 p-0.5 bg-[#F3F4F6] rounded-md">
                        <button
                          type="button"
                          onClick={() => setGroupKoTab('groups')}
                          className={`px-3 py-1 text-xs font-medium rounded ${groupKoTab === 'groups'
                              ? 'bg-white text-[#111827] shadow-xs'
                              : 'text-[#4B5563]'
                            }`}
                        >
                          {isId ? 'Fase Grup' : 'Group Stage'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setGroupKoTab('knockout')}
                          className={`px-3 py-1 text-xs font-medium rounded ${groupKoTab === 'knockout'
                              ? 'bg-white text-[#111827] shadow-xs'
                              : 'text-[#4B5563]'
                            }`}
                        >
                          {isId ? 'Babak Gugur' : 'Knockout Stage'}
                        </button>
                      </div>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={handleAdvanceQualifiers}
                        disabled={busy !== null}
                      >
                        <Trophy className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>
                          {isId ? 'Majukan Juara Grup' : 'Advance Group Qualifiers'}
                        </span>
                      </Button>
                    </>
                  )}

                  {draw.format === 'double_elimination' && (
                    <div className="inline-flex items-center gap-1 p-0.5 bg-[#F3F4F6] rounded-md">
                      {(
                        [
                          ['all', isId ? 'Semua Bagan' : 'All Brackets'],
                          ['winners', isId ? 'Bagan Menang' : 'Winners'],
                          ['losers', isId ? 'Bagan Kalah' : 'Losers'],
                        ] as const
                      ).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setDoubleElimTab(key)}
                          className={`px-3 py-1 text-xs font-medium rounded ${doubleElimTab === key
                              ? 'bg-white text-[#111827] shadow-xs'
                              : 'text-[#4B5563]'
                            }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  )}

                  {(draw.format === 'single_elimination' ||
                    draw.format === 'double_elimination' ||
                    draw.format === 'custom' ||
                    (draw.format === 'group_knockout' && groupKoTab === 'knockout')) && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setCompactBracket((prev) => !prev)}
                      >
                        {compactBracket
                          ? isId
                            ? 'Tampilan Standar'
                            : 'Standard Density'
                          : isId
                            ? 'Tampilan Ringkas'
                            : 'Compact View'}
                      </Button>
                    )}
                </div>
              </div>

              {/* Single Elimination / Custom */}
              {(draw.format === 'single_elimination' || draw.format === 'custom') && (
                <KnockoutBracket
                  matches={mainMatches}
                  slots={drawOverview.slots}
                  thirdPlaceMatch={thirdPlaceMatch}
                  language={settings.language}
                  swapMode={swapMode}
                  selectedSlotId={selectedSlot?.id ?? null}
                  onSelectSlot={(s) => void handleSlotClick(s)}
                  onPrintScoresheet={(id) => void handleOpenScoresheet(id)}
                  onEditScore={(id) => void handleOpenScoreEntry(id)}
                  compact={compactBracket}
                />
              )}

              {/* Double Elimination */}
              {draw.format === 'double_elimination' && (
                <div className="space-y-8">
                  {(doubleElimTab === 'all' || doubleElimTab === 'winners') && (
                    <KnockoutBracket
                      title={isId ? 'Bagan Menang (Winners Bracket)' : 'Winners Bracket'}
                      matches={winnersMatches}
                      slots={drawOverview.slots}
                      language={settings.language}
                      swapMode={swapMode}
                      selectedSlotId={selectedSlot?.id ?? null}
                      onSelectSlot={(s) => void handleSlotClick(s)}
                      onPrintScoresheet={(id) => void handleOpenScoresheet(id)}
                      onEditScore={(id) => void handleOpenScoreEntry(id)}
                      compact={compactBracket}
                    />
                  )}
                  {(doubleElimTab === 'all' || doubleElimTab === 'losers') &&
                    losersMatches.length > 0 && (
                      <div className="pt-4 border-t border-[#E5E7EB]">
                        <KnockoutBracket
                          title={isId ? 'Bagan Kalah (Losers Bracket)' : 'Losers Bracket'}
                          matches={losersMatches}
                          slots={[]}
                          language={settings.language}
                          swapMode={false}
                          selectedSlotId={null}
                          onPrintScoresheet={(id) => void handleOpenScoresheet(id)}
                          onEditScore={(id) => void handleOpenScoreEntry(id)}
                          compact={compactBracket}
                        />
                      </div>
                    )}
                  {grandFinalMatches.length > 0 && (
                    <div className="pt-4 border-t border-[#E5E7EB]">
                      <KnockoutBracket
                        title={isId ? 'Grand Final' : 'Grand Final'}
                        matches={grandFinalMatches}
                        slots={[]}
                        language={settings.language}
                        swapMode={false}
                        selectedSlotId={null}
                        onPrintScoresheet={(id) => void handleOpenScoresheet(id)}
                        onEditScore={(id) => void handleOpenScoreEntry(id)}
                        compact={compactBracket}
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Round Robin / League */}
              {(draw.format === 'round_robin' || draw.format === 'league') && (
                <GroupStageRenderer
                  slots={drawOverview.slots}
                  matches={drawOverview.matches}
                  groupStandings={drawOverview.groupStandings}
                  qualifiersPerGroup={1}
                  isGroupKnockout={false}
                  language={settings.language}
                  swapMode={swapMode}
                  selectedSlotId={selectedSlot?.id ?? null}
                  onSelectSlot={(s) => void handleSlotClick(s)}
                  onPrintScoresheet={(id) => void handleOpenScoresheet(id)}
                  onEditScore={(id) => void handleOpenScoreEntry(id)}
                />
              )}

              {/* Group Stage + Knockout */}
              {draw.format === 'group_knockout' && (
                <>
                  {groupKoTab === 'groups' ? (
                    <GroupStageRenderer
                      slots={drawOverview.slots}
                      matches={drawOverview.matches}
                      groupStandings={drawOverview.groupStandings}
                      qualifiersPerGroup={draw.qualifiersPerGroup}
                      isGroupKnockout
                      language={settings.language}
                      swapMode={swapMode}
                      selectedSlotId={selectedSlot?.id ?? null}
                      onSelectSlot={(s) => void handleSlotClick(s)}
                      onPrintScoresheet={(id) => void handleOpenScoresheet(id)}
                      onEditScore={(id) => void handleOpenScoreEntry(id)}
                    />
                  ) : (
                    <KnockoutBracket
                      title={
                        isId
                          ? `Babak Gugur (${draw.groupCount} Grup × Top ${draw.qualifiersPerGroup})`
                          : `Knockout Stage (${draw.groupCount} Groups × Top ${draw.qualifiersPerGroup})`
                      }
                      matches={knockoutMatches}
                      slots={[]}
                      thirdPlaceMatch={thirdPlaceMatch}
                      language={settings.language}
                      swapMode={false}
                      selectedSlotId={null}
                      onPrintScoresheet={(id) => void handleOpenScoresheet(id)}
                      onEditScore={(id) => void handleOpenScoreEntry(id)}
                      compact={compactBracket}
                    />
                  )}
                </>
              )}
            </Surface>
          )}
        </>
      )}

      {/* Confirmation Dialogs */}
      <ConfirmDialog
        open={confirmPublishOpen}
        title={isId ? 'Publikasikan & Kunci Undian?' : 'Publish & Lock Draw?'}
        description={
          isId
            ? `Mempublikasikan undian ${drawOverview?.category.code ?? ''} akan mengunci pendaftaran peserta pada kategori ini agar bagan pertandingan tetap valid.`
            : `Publishing the ${drawOverview?.category.code ?? ''} draw will lock participant registration for this category to preserve bracket integrity.`
        }
        confirmLabel={isId ? 'Publikasikan Undian' : 'Publish Draw'}
        cancelLabel={isId ? 'Batal' : 'Cancel'}
        busy={busy === 'publish'}
        onConfirm={handlePublish}
        onCancel={() => setConfirmPublishOpen(false)}
      />

      <ConfirmDialog
        open={confirmUnpublishOpen}
        title={isId ? 'Buka Kunci Undian ke Draft?' : 'Unlock Draw to Draft?'}
        description={
          isId
            ? `Membuka kunci undian ${drawOverview?.category.code ?? ''} memungkinkan penyesuaian slot atau pendaftaran ulang selama belum ada pertandingan yang dimulai.`
            : `Unlocking the ${drawOverview?.category.code ?? ''} draw allows slot swaps or registration updates while no matches have started.`
        }
        confirmLabel={isId ? 'Buka Kunci' : 'Unlock Draft'}
        cancelLabel={isId ? 'Batal' : 'Cancel'}
        busy={busy === 'unpublish'}
        onConfirm={handleUnpublish}
        onCancel={() => setConfirmUnpublishOpen(false)}
      />

      <ConfirmDialog
        open={confirmResetOpen}
        title={isId ? 'Reset Draft Undian?' : 'Reset Draft Draw?'}
        description={
          isId
            ? `Seluruh slot dan jadwal pertandingan draft untuk kategori ${drawOverview?.category.code ?? ''} akan dihapus.`
            : `All draft slots and generated matches for ${drawOverview?.category.code ?? ''} will be removed.`
        }
        confirmLabel={isId ? 'Reset Undian' : 'Reset Draw'}
        cancelLabel={isId ? 'Batal' : 'Cancel'}
        danger
        busy={busy === 'reset'}
        onConfirm={handleReset}
        onCancel={() => setConfirmResetOpen(false)}
      />

      {/* Official BWF Landscape Match Scoresheet Preview & Print/PDF */}
      <OfficialScoresheetModal
        open={scoresheetMatch !== null}
        match={scoresheetMatch}
        organizationName={settings.organizationName}
        language={settings.language}
        onClose={() => setScoresheetMatch(null)}
      />

      {/* Quick Score Entry Modal from Bracket */}
      <ScoreEntryModal
        open={scoreEntryMatch !== null}
        match={scoreEntryMatch}
        language={settings.language}
        actorName={settings.adminName}
        onClose={() => setScoreEntryMatch(null)}
        onOpenScoresheet={(m) => {
          setScoreEntryMatch(null);
          setScoresheetMatch(m);
        }}
        onSaved={async () => {
          setScoreEntryMatch(null);
          await Promise.all([
            loadCategoryDraw(selectedCategoryId),
            loadSummaries(),
            onRefreshAll(),
          ]);
          onNotify(
            'success',
            isId
              ? 'Skor pertandingan disimpan dan bagan diperbarui.'
              : 'Match score saved and bracket updated.'
          );
        }}
      />
    </div>
  );
}
