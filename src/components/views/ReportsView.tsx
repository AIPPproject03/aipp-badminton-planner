import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  Download,
  FileSpreadsheet,
  FileText,
  Printer,
  RefreshCw,
} from 'lucide-react';
import { aippApi } from '../../client/api';
import { downloadBinaryFile, downloadTextFile } from '../../client/download';
import {
  buildClubMedalsCsv,
  buildFinanceCsv,
  buildMatchesCsv,
  buildPlayerStatsCsv,
  buildStandingsCsv,
  generateTournamentExcelWorkbook,
} from '../../client/excelExporter';
import {
  OFFICIAL_REPORT_CATALOG,
  buildCertificateRecipients,
  generateCertificatesPdf,
  generateOfficialReportPdf,
  type ReportGroupId,
} from '../../client/officialReportsPdf';
import type {
  AppSettings,
  CertificateRecipient,
  NavSectionId,
  OfficialReportId,
  TournamentRecord,
  TournamentReportBundle,
} from '../../shared/types';
import { Button, InputField, SectionHeader, Surface } from '../ui/Primitives';

interface ReportsViewProps {
  tournaments: TournamentRecord[];
  activeTournamentId: number | null;
  onSelectTournament: (id: number) => void;
  settings: AppSettings;
  onNavigate: (section: NavSectionId) => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

type ReportsTab = 'pdf' | 'spreadsheets' | 'certificates';

const GROUP_LABELS: Record<ReportGroupId, { id: string; en: string }> = {
  administration: { id: 'Administrasi & Peserta', en: 'Administration & Participants' },
  operations: { id: 'Operasional, Bagan & Lapangan', en: 'Operations, Draws & Courts' },
  results: { id: 'Hasil, Klasemen BWF & Statistik', en: 'Results, BWF Standings & Statistics' },
  finance_awards: { id: 'Keuangan & Penghargaan Resmi', en: 'Finance & Official Awards' },
};

export function ReportsView({
  tournaments,
  activeTournamentId,
  onSelectTournament,
  settings,
  onNavigate,
  onNotify,
}: ReportsViewProps) {
  const isId = settings.language === 'id';
  const [tab, setTab] = useState<ReportsTab>('pdf');
  const [bundle, setBundle] = useState<TournamentReportBundle | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Report Filters
  const [filterCategoryId, setFilterCategoryId] = useState<string>('all');
  const [filterDate, setFilterDate] = useState<string>('');

  // Certificates Config
  const [certMode, setCertMode] = useState<'winners' | 'participants'>('winners');
  const [certCategoryId, setCertCategoryId] = useState<string>('all');
  const [directorName, setDirectorName] = useState<string>('');
  const [directorTitle, setDirectorTitle] = useState<string>('');
  const [refereeName, setRefereeName] = useState<string>('');
  const [refereeTitle, setRefereeTitle] = useState<string>('');
  const [issueCity, setIssueCity] = useState<string>('');
  const [issueDate, setIssueDate] = useState<string>('');
  const [previewIdx, setPreviewIdx] = useState<number>(0);

  const loadBundle = useCallback(async () => {
    if (!activeTournamentId) {
      setBundle(null);
      return;
    }
    setLoading(true);
    try {
      const res = await aippApi.getTournamentReportBundle(activeTournamentId);
      setBundle(res);
      setDirectorName(settings.certificateSignatoryName || res.tournament.director || 'Ketua Panitia');
      setDirectorTitle(
        settings.certificateSignatoryTitle || (isId ? 'Direktur Turnamen' : 'Tournament Director')
      );
      setRefereeName(res.tournament.referee || 'Referee Utama');
      setRefereeTitle(isId ? 'Referee Resmi' : 'Chief Referee');
      setIssueCity(res.tournament.city || 'Indonesia');
      setIssueDate(res.tournament.endDate || new Date().toISOString().slice(0, 10));
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to load tournament report data');
    } finally {
      setLoading(false);
    }
  }, [activeTournamentId, isId, onNotify, settings.certificateSignatoryName, settings.certificateSignatoryTitle]);

  useEffect(() => {
    void loadBundle();
  }, [loadBundle]);

  const availableDates = useMemo(() => {
    if (!bundle) return [];
    const set = new Set<string>();
    for (const m of bundle.matches) {
      if (m.scheduledDate) set.add(m.scheduledDate);
    }
    return Array.from(set).sort();
  }, [bundle]);

  const certRecipients = useMemo<CertificateRecipient[]>(() => {
    if (!bundle) return [];
    return buildCertificateRecipients(
      bundle,
      certMode,
      certCategoryId !== 'all' ? Number(certCategoryId) : undefined
    );
  }, [bundle, certMode, certCategoryId]);

  const previewRecipient = certRecipients[previewIdx] ?? certRecipients[0] ?? null;

  const slugName = useMemo(() => {
    const raw = bundle?.tournament.name || 'tournament';
    return raw.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  }, [bundle]);

  const handleGeneratePdf = async (reportId: OfficialReportId) => {
    if (!bundle) return;
    setBusyId(reportId);
    try {
      const bytes = await generateOfficialReportPdf(reportId, bundle, {
        language: settings.language,
        categoryId: filterCategoryId !== 'all' ? Number(filterCategoryId) : undefined,
        scheduledDate: filterDate || undefined,
        certificateOptions: {
          language: settings.language,
          directorName,
          directorTitle,
          refereeName,
          refereeTitle,
          issueCity,
          issueDate,
        },
      });
      downloadBinaryFile(`${reportId}-${slugName}.pdf`, bytes, 'application/pdf');
      onNotify(
        'success',
        isId ? 'Laporan PDF resmi berhasil dibuat & diunduh.' : 'Official PDF report generated.'
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'PDF generation failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleDownloadExcel = async () => {
    if (!bundle) return;
    setBusyId('excel');
    try {
      const bytes = await generateTournamentExcelWorkbook(bundle, settings.language);
      downloadBinaryFile(
        `aipp-workbook-${slugName}.xlsx`,
        bytes,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      onNotify(
        'success',
        isId
          ? 'Workbook Excel (.xlsx) 7 sheet berhasil diunduh.'
          : '7-sheet Excel workbook (.xlsx) downloaded.'
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Excel export failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleDownloadCsv = (kind: 'standings' | 'matches' | 'medals' | 'players' | 'finance') => {
    if (!bundle) return;
    const content =
      kind === 'standings'
        ? buildStandingsCsv(bundle)
        : kind === 'matches'
          ? buildMatchesCsv(bundle)
          : kind === 'medals'
            ? buildClubMedalsCsv(bundle)
            : kind === 'players'
              ? buildPlayerStatsCsv(bundle)
              : buildFinanceCsv(bundle);
    downloadTextFile(`${kind}-${slugName}.csv`, content, 'text/csv;charset=utf-8');
    onNotify('success', isId ? 'File CSV berhasil diekspor.' : 'CSV exported.');
  };

  const handleDownloadCertificates = async (single?: CertificateRecipient) => {
    if (!bundle) return;
    const list = single ? [single] : certRecipients;
    if (list.length === 0) {
      onNotify(
        'error',
        isId
          ? 'Belum ada penerima sertifikat yang tersedia untuk filter ini.'
          : 'No certificate recipients match the selected filter.'
      );
      return;
    }
    setBusyId(single ? `cert-${single.id}` : 'cert-batch');
    try {
      const bytes = await generateCertificatesPdf(list, bundle, {
        language: settings.language,
        directorName,
        directorTitle,
        refereeName,
        refereeTitle,
        issueCity,
        issueDate,
      });
      const filename = single
        ? `sertifikat-${single.recipientName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.pdf`
        : `sertifikat-${certMode}-${slugName}.pdf`;
      downloadBinaryFile(filename, bytes, 'application/pdf');
      onNotify(
        'success',
        isId
          ? `${list.length} halaman sertifikat A4 Landscape berhasil dibuat.`
          : `${list.length} A4 Landscape certificate page(s) generated.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Certificate generation failed');
    } finally {
      setBusyId(null);
    }
  };

  if (tournaments.length === 0) {
    return (
      <Surface className="p-8 text-center space-y-3">
        <FileText className="w-8 h-8 text-[#9CA3AF] mx-auto" />
        <p className="text-sm font-semibold text-[#111827]">
          {isId ? 'Belum ada turnamen untuk dibuatkan laporan' : 'No tournaments available'}
        </p>
        <Button variant="primary" size="sm" onClick={() => onNavigate('tournaments')}>
          {isId ? 'Buka Manajemen Turnamen' : 'Open Tournaments'}
        </Button>
      </Surface>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#111827] tracking-[-0.02em]">
            {isId ? 'Pusat Laporan Resmi, Excel & Sertifikat' : 'Official Reports, Excel & Certificates'}
          </h1>
          <p className="text-xs text-[#6B7280] mt-0.5">
            {isId
              ? '16 laporan PDF standar turnamen, workbook Excel (.xlsx) 7 sheet, CSV aman, dan generator sertifikat A4 Landscape.'
              : '16 official tournament PDF reports, 7-sheet Excel (.xlsx) workbook, safe CSV exports, and A4 Landscape certificates.'}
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
          <Button variant="secondary" size="sm" onClick={() => void loadBundle()} disabled={loading}>
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{isId ? 'Segarkan Data' : 'Refresh Data'}</span>
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={!bundle || busyId === 'excel'}
            onClick={() => void handleDownloadExcel()}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>{isId ? 'Unduh Excel (.xlsx)' : 'Download Excel (.xlsx)'}</span>
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E7EB]">
        <div className="flex items-center gap-1 overflow-x-auto">
          {(
            [
              { id: 'pdf', icon: FileText, label: isId ? '16 Laporan PDF Resmi' : '16 Official PDF Reports' },
              { id: 'spreadsheets', icon: FileSpreadsheet, label: isId ? 'Ekspor Excel (.xlsx) & CSV' : 'Excel (.xlsx) & CSV' },
              { id: 'certificates', icon: Award, label: isId ? 'Sertifikat Resmi (A4)' : 'Official Certificates (A4)' },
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

        {tab === 'pdf' && bundle && (
          <div className="flex flex-wrap items-center gap-2 pb-2">
            <select
              aria-label={isId ? 'Filter Kategori Laporan' : 'Filter Report Category'}
              value={filterCategoryId}
              onChange={(e) => setFilterCategoryId(e.target.value)}
              className="px-2.5 py-1 text-xs bg-white border border-[#D1D5DB] rounded-md text-[#111827]"
            >
              <option value="all">{isId ? 'Semua Kategori' : 'All Categories'}</option>
              {bundle.categories.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.code} — {c.name}
                </option>
              ))}
            </select>
            <select
              aria-label={isId ? 'Filter Tanggal' : 'Filter Date'}
              value={filterDate}
              onChange={(e) => setFilterDate(e.target.value)}
              className="px-2.5 py-1 text-xs bg-white border border-[#D1D5DB] rounded-md text-[#111827]"
            >
              <option value="">{isId ? 'Semua Tanggal' : 'All Dates'}</option>
              {availableDates.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* TAB 1: 16 OFFICIAL PDF REPORTS */}
      {tab === 'pdf' && (
        <div className="space-y-5">
          {(['administration', 'operations', 'results', 'finance_awards'] as ReportGroupId[]).map(
            (groupId) => {
              const items = OFFICIAL_REPORT_CATALOG.filter((r) => r.group === groupId);
              return (
                <Surface key={groupId} className="overflow-hidden">
                  <SectionHeader
                    title={isId ? GROUP_LABELS[groupId].id : GROUP_LABELS[groupId].en}
                    subtitle={`${items.length} ${isId ? 'dokumen resmi siap cetak' : 'print-ready official documents'}`}
                  />
                  <div className="divide-y divide-[#F3F4F6]">
                    {items.map((item) => (
                      <div
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 hover:bg-[#F9FAFB] transition-colors"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2.5">
                            <span className="font-mono text-[11px] font-bold text-[#15803D] shrink-0">
                              {item.code}
                            </span>
                            <h3 className="text-sm font-semibold text-[#111827] truncate">
                              {isId ? item.titleId : item.titleEn}
                            </h3>
                            <span className="text-[11px] font-mono text-[#9CA3AF] shrink-0">
                              A4 {item.orientation === 'landscape' ? 'Landscape' : 'Portrait'}
                            </span>
                          </div>
                          <p className="text-xs text-[#6B7280] mt-0.5">
                            {isId ? item.descriptionId : item.descriptionEn}
                          </p>
                        </div>
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={!bundle || busyId === item.id}
                          onClick={() => void handleGeneratePdf(item.id)}
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>
                            {busyId === item.id
                              ? isId
                                ? 'Membuat...'
                                : 'Generating...'
                              : isId
                                ? 'Unduh PDF'
                                : 'Download PDF'}
                          </span>
                        </Button>
                      </div>
                    ))}
                  </div>
                </Surface>
              );
            }
          )}
        </div>
      )}

      {/* TAB 2: EXCEL (.xlsx) & CSV */}
      {tab === 'spreadsheets' && (
        <div className="space-y-5">
          <Surface className="p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1 max-w-2xl">
              <p className="text-[11px] font-mono font-bold uppercase tracking-[0.04em] text-[#15803D]">
                EXCELJS WORKBOOK (.XLSX)
              </p>
              <h2 className="text-base font-bold text-[#111827]">
                {isId
                  ? 'Paket Workbook Excel Turnamen Lengkap (7 Worksheet)'
                  : 'Complete Tournament Excel Workbook (7 Worksheets)'}
              </h2>
              <p className="text-xs text-[#6B7280] leading-relaxed">
                {isId
                  ? 'Berisi 7 sheet terformat rapi dengan header beku & format rupiah: Ringkasan, Peserta, Jadwal, Hasil Laga, Klasemen & Podium, Medali Klub, dan Keuangan.'
                  : 'Includes 7 styled sheets with frozen headers and number formatting: Summary, Participants, Schedule, Match Results, Standings & Podium, Club Medals, and Finance.'}
              </p>
            </div>
            <Button
              variant="primary"
              size="md"
              disabled={!bundle || busyId === 'excel'}
              onClick={() => void handleDownloadExcel()}
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>
                {busyId === 'excel'
                  ? isId
                    ? 'Menyusun Workbook...'
                    : 'Building Workbook...'
                  : isId
                    ? 'Unduh Workbook (.xlsx)'
                    : 'Download Workbook (.xlsx)'}
              </span>
            </Button>
          </Surface>

          <Surface className="overflow-hidden">
            <SectionHeader
              title={isId ? 'Ekspor Dataset CSV Terpisah (UTF-8)' : 'Individual CSV Datasets (UTF-8)'}
              subtitle={
                isId
                  ? 'Format CSV aman untuk Microsoft Excel, Google Sheets, atau pengolahan data lanjutan.'
                  : 'Formula-safe CSV files ready for Excel, Google Sheets, or external reporting tools.'
              }
            />
            <div className="divide-y divide-[#F3F4F6]">
              {(
                [
                  {
                    kind: 'standings',
                    title: isId ? 'Klasemen Grup & Tie-Break BWF (.csv)' : 'BWF Group Standings (.csv)',
                    desc: isId
                      ? 'Peringkat, menang/kalah, selisih gim, selisih poin, dan status lolos.'
                      : 'Rankings, wins/losses, game diff, point diff, and qualification status.',
                  },
                  {
                    kind: 'matches',
                    title: isId ? 'Jadwal & Hasil Seluruh Pertandingan (.csv)' : 'All Matches & Results (.csv)',
                    desc: isId
                      ? 'Nomor laga, lapangan, waktu, peserta A/B, skor akhir, pemenang, durasi, dan kok.'
                      : 'Match numbers, courts, times, sides A/B, scores, winners, duration, and shuttles.',
                  },
                  {
                    kind: 'medals',
                    title: isId ? 'Klasemen Medali Klub (.csv)' : 'Club Medal Table (.csv)',
                    desc: isId
                      ? 'Perolehan Emas, Perak, Perunggu, jumlah entri, dan rasio menang per klub.'
                      : 'Gold, Silver, Bronze counts, entries, and win totals per club.',
                  },
                  {
                    kind: 'players',
                    title: isId ? 'Statistik Performa Pemain (.csv)' : 'Player Performance Stats (.csv)',
                    desc: isId
                      ? 'Win-rate, gim, selisih poin, dan rata-rata durasi main tiap pemain.'
                      : 'Win rate, games, point diff, and average match duration per player.',
                  },
                  {
                    kind: 'finance',
                    title: isId ? 'Buku Kas & Transaksi Keuangan (.csv)' : 'Financial Cash Ledger (.csv)',
                    desc: isId
                      ? 'Seluruh catatan pemasukan registrasi, sponsor, dan pengeluaran operasional.'
                      : 'All registration fees, sponsorships, income, and expense entries.',
                  },
                ] as const
              ).map((item) => (
                <div
                  key={item.kind}
                  className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 hover:bg-[#F9FAFB]"
                >
                  <div>
                    <p className="text-sm font-semibold text-[#111827]">{item.title}</p>
                    <p className="text-xs text-[#6B7280] mt-0.5">{item.desc}</p>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={!bundle}
                    onClick={() => handleDownloadCsv(item.kind)}
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{isId ? 'Ekspor CSV' : 'Export CSV'}</span>
                  </Button>
                </div>
              ))}
            </div>
          </Surface>
        </div>
      )}

      {/* TAB 3: OFFICIAL CERTIFICATES */}
      {tab === 'certificates' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* Left: Configuration & Recipient List */}
          <div className="xl:col-span-5 space-y-4">
            <Surface className="p-4 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[#111827]">
                  {isId ? 'Konfigurasi Sertifikat' : 'Certificate Configuration'}
                </h2>
                <span className="font-mono text-xs text-[#15803D] font-bold">
                  {certRecipients.length} {isId ? 'penerima' : 'recipients'}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setCertMode('winners');
                    setPreviewIdx(0);
                  }}
                  className={`px-3 py-2 text-xs font-semibold rounded-md border transition-colors ${
                    certMode === 'winners'
                      ? 'bg-[#F0FDF4] border-[#15803D] text-[#14532D]'
                      : 'bg-white border-[#D1D5DB] text-[#4B5563]'
                  }`}
                >
                  {isId ? 'Juara Podium' : 'Podium Winners'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCertMode('participants');
                    setPreviewIdx(0);
                  }}
                  className={`px-3 py-2 text-xs font-semibold rounded-md border transition-colors ${
                    certMode === 'participants'
                      ? 'bg-[#F0FDF4] border-[#15803D] text-[#14532D]'
                      : 'bg-white border-[#D1D5DB] text-[#4B5563]'
                  }`}
                >
                  {isId ? 'Seluruh Peserta' : 'All Participants'}
                </button>
              </div>

              {bundle && (
                <div>
                  <label className="block text-xs font-medium text-[#374151] mb-1">
                    {isId ? 'Filter Kategori' : 'Filter Category'}
                  </label>
                  <select
                    value={certCategoryId}
                    onChange={(e) => {
                      setCertCategoryId(e.target.value);
                      setPreviewIdx(0);
                    }}
                    className="w-full px-3 py-2 text-xs bg-white border border-[#D1D5DB] rounded-md text-[#111827]"
                  >
                    <option value="all">{isId ? 'Semua Kategori' : 'All Categories'}</option>
                    {bundle.categories.map((c) => (
                      <option key={c.id} value={String(c.id)}>
                        {c.code} — {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <InputField
                  label={isId ? 'Penandatangan 1 (Nama)' : 'Signatory 1 (Name)'}
                  value={directorName}
                  onChange={(e) => setDirectorName(e.target.value)}
                />
                <InputField
                  label={isId ? 'Jabatan 1' : 'Title 1'}
                  value={directorTitle}
                  onChange={(e) => setDirectorTitle(e.target.value)}
                />
                <InputField
                  label={isId ? 'Penandatangan 2 (Nama)' : 'Signatory 2 (Name)'}
                  value={refereeName}
                  onChange={(e) => setRefereeName(e.target.value)}
                />
                <InputField
                  label={isId ? 'Jabatan 2' : 'Title 2'}
                  value={refereeTitle}
                  onChange={(e) => setRefereeTitle(e.target.value)}
                />
                <InputField
                  label={isId ? 'Kota Terbit' : 'City'}
                  value={issueCity}
                  onChange={(e) => setIssueCity(e.target.value)}
                />
                <InputField
                  label={isId ? 'Tanggal Terbit' : 'Issue Date'}
                  type="date"
                  value={issueDate}
                  onChange={(e) => setIssueDate(e.target.value)}
                />
              </div>

              <Button
                variant="primary"
                size="md"
                className="w-full"
                disabled={!bundle || certRecipients.length === 0 || busyId === 'cert-batch'}
                onClick={() => void handleDownloadCertificates()}
              >
                <Printer className="w-4 h-4" />
                <span>
                  {busyId === 'cert-batch'
                    ? isId
                      ? 'Menyiapkan PDF...'
                      : 'Generating PDF...'
                    : isId
                      ? `Unduh Semua Sertifikat (${certRecipients.length} Hal. A4)`
                      : `Download All Certificates (${certRecipients.length} A4 Pages)`}
                </span>
              </Button>
            </Surface>

            {/* Recipient List */}
            <Surface className="overflow-hidden">
              <SectionHeader
                title={isId ? 'Daftar Penerima' : 'Recipients'}
                subtitle={isId ? 'Klik nama untuk pratinjau langsung' : 'Click a row to preview live'}
              />
              {certRecipients.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#6B7280]">
                  {certMode === 'winners'
                    ? isId
                      ? 'Belum ada kategori yang menyelesaikan babak Final. Beralih ke "Seluruh Peserta" untuk mencetak sertifikat partisipasi.'
                      : 'No finalized podium winners yet. Switch to "All Participants" to issue participation certificates.'
                    : isId
                      ? 'Belum ada peserta terdaftar.'
                      : 'No participants registered.'}
                </div>
              ) : (
                <div className="max-h-72 overflow-y-auto divide-y divide-[#F3F4F6]">
                  {certRecipients.map((r, idx) => (
                    <div
                      key={r.id}
                      onClick={() => setPreviewIdx(idx)}
                      className={`flex items-center justify-between gap-2 px-4 py-2.5 cursor-pointer transition-colors ${
                        previewRecipient?.id === r.id ? 'bg-[#F0FDF4]' : 'hover:bg-[#F9FAFB]'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#111827] truncate">{r.recipientName}</p>
                        <p className="text-[11px] text-[#6B7280] truncate">
                          {r.categoryCode} • {isId ? r.achievementTitleId : r.achievementTitleEn}
                        </p>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={busyId === `cert-${r.id}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDownloadCertificates(r);
                        }}
                      >
                        <Download className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </Surface>
          </div>

          {/* Right: Live A4 Landscape Preview */}
          <div className="xl:col-span-7">
            <Surface className="p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[#111827]">
                    {isId ? 'Pratinjau Langsung Sertifikat (A4 Landscape)' : 'Live Certificate Preview (A4 Landscape)'}
                  </h2>
                  <p className="text-xs text-[#6B7280]">
                    {isId
                      ? 'Tata letak presisi sesuai dokumen PDF resmi yang akan diunduh.'
                      : 'Exact layout matching the generated official A4 Landscape PDF.'}
                  </p>
                </div>
                {previewRecipient && (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busyId !== null}
                    onClick={() => void handleDownloadCertificates(previewRecipient)}
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{isId ? 'Unduh 1 Lembar PDF' : 'Download Single PDF'}</span>
                  </Button>
                )}
              </div>

              {/* A4 Landscape Frame */}
              <div className="aspect-[1.414/1] w-full bg-white border-[4px] border-[#15803D] p-2.5 shadow-sm">
                <div className="w-full h-full border border-[#C28F17] flex flex-col justify-between text-center px-6 py-5 relative">
                  <div className="absolute top-0 left-0 right-0 h-2.5 bg-[#15803D]" />

                  <div className="pt-3 space-y-1">
                    <p className="text-[10px] font-bold tracking-[0.14em] uppercase text-[#15803D]">
                      {bundle?.organizationName || 'AIPP BADMINTON PLANNER'}
                    </p>
                    <h3 className="text-2xl sm:text-3xl font-serif font-bold tracking-[0.04em] text-[#111827]">
                      {isId ? 'SERTIFIKAT PENGHARGAAN' : 'CERTIFICATE OF ACHIEVEMENT'}
                    </h3>
                    <div className="w-32 h-[2px] bg-[#C28F17] mx-auto" />
                  </div>

                  <div className="space-y-2 my-auto py-2">
                    <p className="text-xs italic font-serif text-[#6B7280]">
                      {isId ? 'Dengan bangga diberikan kepada:' : 'This certificate is proudly presented to:'}
                    </p>
                    <p className="text-xl sm:text-2xl font-serif font-bold text-[#111827] truncate px-2">
                      {previewRecipient?.recipientName || (isId ? 'Nama Penerima' : 'Recipient Name')}
                    </p>
                    <p className="text-[11px] font-semibold tracking-[0.08em] uppercase text-[#6B7280]">
                      {previewRecipient?.clubName || 'PB / KONTINGEN'}
                    </p>

                    <div
                      className={`inline-block px-5 py-1.5 border text-xs font-bold tracking-[0.04em] ${
                        previewRecipient?.type === 'participant'
                          ? 'bg-[#F0FDF4] border-[#15803D] text-[#15803D]'
                          : 'bg-[#FFFBEB] border-[#C28F17] text-[#92400E]'
                      }`}
                    >
                      {previewRecipient
                        ? isId
                          ? previewRecipient.achievementTitleId
                          : previewRecipient.achievementTitleEn
                        : 'JUARA I (MEDALI EMAS)'}
                    </div>

                    <p className="text-xs font-semibold text-[#111827]">
                      {previewRecipient
                        ? `${isId ? 'Kategori' : 'Category'} ${previewRecipient.categoryCode} — ${previewRecipient.categoryName}`
                        : bundle?.tournament.name}
                    </p>
                    <p className="text-[11px] text-[#6B7280]">
                      {bundle
                        ? `${bundle.tournament.name} • ${bundle.tournament.venue || bundle.tournament.city || '-'}`
                        : ''}
                    </p>
                  </div>

                  <div className="space-y-3 pb-1">
                    <p className="text-[10px] text-[#6B7280]">
                      {issueCity}, {issueDate}
                    </p>
                    <div className="grid grid-cols-2 gap-8 max-w-md mx-auto">
                      <div>
                        <div className="border-t border-[#111827] pt-1">
                          <p className="text-[11px] font-bold text-[#111827] truncate">{directorName}</p>
                          <p className="text-[10px] text-[#6B7280] truncate">{directorTitle}</p>
                        </div>
                      </div>
                      <div>
                        <div className="border-t border-[#111827] pt-1">
                          <p className="text-[11px] font-bold text-[#111827] truncate">{refereeName}</p>
                          <p className="text-[10px] text-[#6B7280] truncate">{refereeTitle}</p>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </Surface>
          </div>
        </div>
      )}
    </div>
  );
}
