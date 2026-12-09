import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileText,
  Pencil,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { aippApi } from '../../client/api';
import { downloadBinaryFile, downloadTextFile } from '../../client/download';
import { buildFinanceCsv } from '../../client/excelExporter';
import { generateOfficialReportPdf } from '../../client/officialReportsPdf';
import type {
  AppSettings,
  EntryFeeStatusRow,
  FinancialOverview,
  FinancialPaymentStatus,
  FinancialRecord,
  FinancialRecordType,
  NavSectionId,
  TournamentRecord,
} from '../../shared/types';
import {
  Button,
  ConfirmDialog,
  InputField,
  SectionHeader,
  SelectField,
  StatusText,
  Surface,
} from '../ui/Primitives';

interface FinanceViewProps {
  tournaments: TournamentRecord[];
  activeTournamentId: number | null;
  onSelectTournament: (id: number) => void;
  settings: AppSettings;
  onNavigate: (section: NavSectionId) => void;
  onRefreshAll: () => Promise<void>;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

type FinanceTab = 'ledger' | 'fees';

function formatIdr(amount: number): string {
  const sign = amount < 0 ? '-' : '';
  const abs = Math.round(Math.abs(amount));
  const formatted = String(abs).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}Rp ${formatted}`;
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function FinanceView({
  tournaments,
  activeTournamentId,
  onSelectTournament,
  settings,
  onNavigate,
  onRefreshAll,
  onNotify,
}: FinanceViewProps) {
  const isId = settings.language === 'id';
  const [tab, setTab] = useState<FinanceTab>('ledger');
  const [data, setData] = useState<FinancialOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState(false);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [feeFilter, setFeeFilter] = useState<'all' | 'unpaid' | 'paid'>('all');

  // Create / Edit Transaction Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<FinancialRecord | null>(null);
  const [formType, setFormType] = useState<FinancialRecordType>('income');
  const [formCategory, setFormCategory] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formAmount, setFormAmount] = useState('');
  const [formMethod, setFormMethod] = useState('transfer');
  const [formStatus, setFormStatus] = useState<FinancialPaymentStatus>('paid');
  const [formDate, setFormDate] = useState(todayIso());

  // Mark Entry Paid Modal
  const [payTarget, setPayTarget] = useState<EntryFeeStatusRow | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('transfer');
  const [payDate, setPayDate] = useState(todayIso());
  const [payNotes, setPayNotes] = useState('');

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<FinancialRecord | null>(null);

  const activeTournament = useMemo(
    () => tournaments.find((t) => t.id === activeTournamentId) ?? null,
    [tournaments, activeTournamentId]
  );

  const loadFinance = useCallback(async () => {
    if (!activeTournamentId) {
      setData(null);
      return;
    }
    setLoading(true);
    try {
      const res = await aippApi.getFinancialOverview(activeTournamentId);
      setData(res);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to load financial data');
    } finally {
      setLoading(false);
    }
  }, [activeTournamentId, onNotify]);

  useEffect(() => {
    void loadFinance();
  }, [loadFinance]);

  const filteredRecords = useMemo(() => {
    if (!data) return [];
    const q = searchQuery.trim().toLowerCase();
    return data.records.filter((r) => {
      if (typeFilter !== 'all' && r.recordType !== typeFilter) return false;
      if (!q) return true;
      return (
        r.categoryLabel.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q) ||
        r.paymentMethod.toLowerCase().includes(q) ||
        r.referenceEntryLabel.toLowerCase().includes(q)
      );
    });
  }, [data, searchQuery, typeFilter]);

  const filteredEntryFees = useMemo(() => {
    if (!data) return [];
    return data.entryFees.filter((e) => {
      if (feeFilter === 'paid') return e.paymentStatus === 'paid';
      if (feeFilter === 'unpaid') return e.paymentStatus === 'unpaid' || e.paymentStatus === 'partial';
      return true;
    });
  }, [data, feeFilter]);

  const openCreateModal = () => {
    setEditingRecord(null);
    setFormType('sponsorship');
    setFormCategory(isId ? 'Sponsor Utama' : 'Main Sponsor');
    setFormDesc('');
    setFormAmount('');
    setFormMethod('transfer');
    setFormStatus('paid');
    setFormDate(todayIso());
    setModalOpen(true);
  };

  const openEditModal = (rec: FinancialRecord) => {
    setEditingRecord(rec);
    setFormType(rec.recordType);
    setFormCategory(rec.categoryLabel);
    setFormDesc(rec.description);
    setFormAmount(String(rec.amount));
    setFormMethod(rec.paymentMethod);
    setFormStatus(rec.paymentStatus);
    setFormDate(rec.recordedDate);
    setModalOpen(true);
  };

  const handleSaveRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTournamentId) return;
    const numericAmount = Number(formAmount);
    if (!Number.isFinite(numericAmount) || numericAmount < 0) {
      onNotify('error', isId ? 'Masukkan nominal angka yang valid.' : 'Please enter a valid non-negative amount.');
      return;
    }

    setBusyAction(true);
    try {
      const payload = {
        tournamentId: activeTournamentId,
        recordType: formType,
        categoryLabel: formCategory.trim(),
        description: formDesc.trim(),
        amount: numericAmount,
        paymentMethod: formMethod,
        paymentStatus: formStatus,
        referenceEntryId: editingRecord?.referenceEntryId ?? null,
        recordedDate: formDate,
      };
      if (editingRecord) {
        await aippApi.updateFinancialRecord(editingRecord.id, payload);
        onNotify('success', isId ? 'Transaksi keuangan diperbarui.' : 'Financial record updated.');
      } else {
        await aippApi.createFinancialRecord(payload);
        onNotify('success', isId ? 'Transaksi keuangan berhasil dicatat.' : 'Financial record saved.');
      }
      setModalOpen(false);
      await loadFinance();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save transaction');
    } finally {
      setBusyAction(false);
    }
  };

  const handleDeleteRecord = async () => {
    if (!deleteTarget) return;
    setBusyAction(true);
    try {
      await aippApi.deleteFinancialRecord(deleteTarget.id);
      setDeleteTarget(null);
      await loadFinance();
      onNotify('success', isId ? 'Transaksi dihapus dari buku kas.' : 'Transaction deleted.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setBusyAction(false);
    }
  };

  const openMarkPaidModal = (row: EntryFeeStatusRow) => {
    setPayTarget(row);
    setPayAmount(String(row.feeAmount));
    setPayMethod('transfer');
    setPayDate(todayIso());
    setPayNotes('');
  };

  const handleConfirmMarkPaid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    const numericAmount = Number(payAmount);
    if (!Number.isFinite(numericAmount) || numericAmount < 0) {
      onNotify('error', isId ? 'Nominal tidak valid.' : 'Invalid amount.');
      return;
    }
    setBusyAction(true);
    try {
      const updated = await aippApi.markEntryPaid(payTarget.entryId, {
        amount: numericAmount,
        paymentMethod: payMethod,
        recordedDate: payDate,
        notes: payNotes.trim() || undefined,
      });
      setData(updated);
      setPayTarget(null);
      await onRefreshAll();
      onNotify(
        'success',
        isId
          ? `Pembayaran ${payTarget.entryLabel} dicatat lunas & masuk buku kas.`
          : `Payment for ${payTarget.entryLabel} recorded in cash ledger.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to record payment');
    } finally {
      setBusyAction(false);
    }
  };

  const handleExportPdf = async () => {
    if (!activeTournamentId || !activeTournament) return;
    setBusyAction(true);
    try {
      const bundle = await aippApi.getTournamentReportBundle(activeTournamentId);
      const bytes = await generateOfficialReportPdf('financial_summary', bundle, {
        language: settings.language,
      });
      const slug = activeTournament.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      downloadBinaryFile(`laporan-keuangan-${slug}.pdf`, bytes, 'application/pdf');
      onNotify('success', isId ? 'Laporan Keuangan PDF berhasil diunduh.' : 'Financial Summary PDF downloaded.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'PDF export failed');
    } finally {
      setBusyAction(false);
    }
  };

  const handleExportCsv = async () => {
    if (!activeTournamentId || !activeTournament) return;
    setBusyAction(true);
    try {
      const bundle = await aippApi.getTournamentReportBundle(activeTournamentId);
      const slug = activeTournament.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      downloadTextFile(`buku-kas-${slug}.csv`, buildFinanceCsv(bundle), 'text/csv;charset=utf-8');
      onNotify('success', isId ? 'Buku kas CSV berhasil diekspor.' : 'Cash ledger CSV exported.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'CSV export failed');
    } finally {
      setBusyAction(false);
    }
  };

  const recordTypeLabel = (type: FinancialRecordType): string => {
    if (isId) {
      switch (type) {
        case 'registration_fee':
          return 'Biaya Registrasi';
        case 'sponsorship':
          return 'Sponsorship';
        case 'income':
          return 'Pemasukan Lain';
        case 'expense':
          return 'Pengeluaran';
      }
    }
    switch (type) {
      case 'registration_fee':
        return 'Registration Fee';
      case 'sponsorship':
        return 'Sponsorship';
      case 'income':
        return 'Other Income';
      case 'expense':
        return 'Expense';
    }
  };

  if (tournaments.length === 0) {
    return (
      <Surface className="p-8 text-center space-y-3">
        <Wallet className="w-8 h-8 text-[#9CA3AF] mx-auto" />
        <p className="text-sm font-semibold text-[#111827]">
          {isId ? 'Belum ada turnamen terdaftar' : 'No tournaments available'}
        </p>
        <Button variant="primary" size="sm" onClick={() => onNavigate('tournaments')}>
          {isId ? 'Buka Manajemen Turnamen' : 'Open Tournaments'}
        </Button>
      </Surface>
    );
  }

  const s = data?.summary;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#111827] tracking-[-0.02em]">
            {isId ? 'Keuangan & Buku Kas Turnamen' : 'Tournament Finance & Cash Ledger'}
          </h1>
          <p className="text-xs text-[#6B7280] mt-0.5">
            {isId
              ? 'Pencatatan biaya pendaftaran peserta, sponsorship, pengeluaran operasional, dan neraca kas real-time.'
              : 'Track registration fees, sponsorships, operational expenses, and live tournament cash balance.'}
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
          <Button variant="secondary" size="sm" onClick={() => void loadFinance()} disabled={loading}>
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </Button>
          <Button variant="secondary" size="sm" disabled={busyAction} onClick={() => void handleExportCsv()}>
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </Button>
          <Button variant="secondary" size="sm" disabled={busyAction} onClick={() => void handleExportPdf()}>
            <FileText className="w-3.5 h-3.5" />
            <span>PDF</span>
          </Button>
          <Button variant="primary" size="sm" onClick={openCreateModal}>
            <Plus className="w-3.5 h-3.5" />
            <span>{isId ? 'Catat Transaksi' : 'Add Transaction'}</span>
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Surface className="p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6B7280]">
            {isId ? 'Total Pemasukan' : 'Total Income'}
          </p>
          <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-[#15803D]">
            {s ? formatIdr(s.totalIncome) : '-'}
          </p>
          <p className="text-[11px] text-[#6B7280] mt-1 font-mono tabular-nums">
            {s
              ? `${isId ? 'Reg' : 'Reg'}: ${formatIdr(s.registrationCollected)} • Sponsor: ${formatIdr(s.sponsorshipIncome)}`
              : '-'}
          </p>
        </Surface>
        <Surface className="p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6B7280]">
            {isId ? 'Total Pengeluaran' : 'Total Expense'}
          </p>
          <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-[#B91C1C]">
            {s ? formatIdr(s.totalExpense) : '-'}
          </p>
          <p className="text-[11px] text-[#6B7280] mt-1 font-mono tabular-nums">
            {s ? `${isId ? 'Tertunda' : 'Pending'}: ${formatIdr(s.pendingPayables)}` : '-'}
          </p>
        </Surface>
        <Surface className="p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6B7280]">
            {isId ? 'Saldo Kas Bersih' : 'Net Cash Balance'}
          </p>
          <p
            className={`mt-1.5 text-xl font-bold font-mono tabular-nums ${
              (s?.netBalance ?? 0) >= 0 ? 'text-[#111827]' : 'text-[#B91C1C]'
            }`}
          >
            {s ? formatIdr(s.netBalance) : '-'}
          </p>
          <p className="text-[11px] text-[#6B7280] mt-1">
            {isId ? 'Pemasukan lunas dikurangi pengeluaran' : 'Paid income minus paid expenses'}
          </p>
        </Surface>
        <Surface className="p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6B7280]">
            {isId ? 'Tunggakan Registrasi' : 'Unpaid Reg Fees'}
          </p>
          <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-[#B45309]">
            {s ? formatIdr(s.registrationOutstanding) : '-'}
          </p>
          <p className="text-[11px] text-[#6B7280] mt-1 font-mono tabular-nums">
            {s ? `${isId ? 'Target' : 'Expected'}: ${formatIdr(s.registrationExpected)}` : '-'}
          </p>
        </Surface>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 border-b border-[#E5E7EB]">
        <button
          type="button"
          onClick={() => setTab('ledger')}
          className={`inline-flex items-center gap-2 px-3.5 py-2.5 text-xs font-semibold border-b-2 transition-colors ${
            tab === 'ledger'
              ? 'border-[#15803D] text-[#14532D]'
              : 'border-transparent text-[#6B7280] hover:text-[#111827]'
          }`}
        >
          <Wallet className="w-3.5 h-3.5" />
          <span>{isId ? 'Buku Kas & Transaksi' : 'Cash Ledger'}</span>
          <span className="font-mono text-[11px] text-[#9CA3AF]">({data?.records.length ?? 0})</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('fees')}
          className={`inline-flex items-center gap-2 px-3.5 py-2.5 text-xs font-semibold border-b-2 transition-colors ${
            tab === 'fees'
              ? 'border-[#15803D] text-[#14532D]'
              : 'border-transparent text-[#6B7280] hover:text-[#111827]'
          }`}
        >
          <Receipt className="w-3.5 h-3.5" />
          <span>{isId ? 'Tagihan Registrasi Peserta' : 'Registration Fees'}</span>
          <span className="font-mono text-[11px] text-[#9CA3AF]">
            ({data?.entryFees.filter((e) => e.paymentStatus !== 'paid' && e.paymentStatus !== 'waived').length ?? 0}{' '}
            {isId ? 'belum' : 'unpaid'})
          </span>
        </button>
      </div>

      {/* TAB 1: CASH LEDGER */}
      {tab === 'ledger' && (
        <Surface className="overflow-hidden">
          <SectionHeader
            title={isId ? 'Buku Kas Turnamen' : 'Tournament Cash Ledger'}
            subtitle={
              isId
                ? 'Seluruh transaksi pemasukan, sponsorship, registrasi, dan pengeluaran operasional.'
                : 'All recorded income, sponsorships, registration payments, and expenses.'
            }
            action={
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#9CA3AF] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={isId ? 'Cari deskripsi...' : 'Search description...'}
                    className="pl-8 pr-3 py-1.5 text-xs bg-white border border-[#D1D5DB] rounded-md text-[#111827] w-44"
                  />
                </div>
                <select
                  aria-label={isId ? 'Filter Jenis Transaksi' : 'Filter Record Type'}
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                  className="px-2.5 py-1.5 text-xs bg-white border border-[#D1D5DB] rounded-md text-[#111827]"
                >
                  <option value="all">{isId ? 'Semua Jenis' : 'All Types'}</option>
                  <option value="registration_fee">{isId ? 'Biaya Registrasi' : 'Registration Fee'}</option>
                  <option value="sponsorship">Sponsorship</option>
                  <option value="income">{isId ? 'Pemasukan Lain' : 'Other Income'}</option>
                  <option value="expense">{isId ? 'Pengeluaran' : 'Expense'}</option>
                </select>
              </div>
            }
          />
          {filteredRecords.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-[#111827]">
                {isId ? 'Belum ada transaksi tercatat' : 'No financial transactions yet'}
              </p>
              <p className="text-xs text-[#6B7280]">
                {isId
                  ? 'Klik "Catat Transaksi" untuk menambah pemasukan/pengeluaran, atau lunasi tagihan pada tab Tagihan Registrasi.'
                  : 'Click "Add Transaction" to record income or expenses, or settle participant fees in the Registration Fees tab.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-[11px] font-semibold uppercase tracking-[0.03em] text-[#6B7280]">
                    <th className="py-2.5 px-4">{isId ? 'Tanggal' : 'Date'}</th>
                    <th className="py-2.5 px-3">{isId ? 'Jenis' : 'Type'}</th>
                    <th className="py-2.5 px-3">{isId ? 'Pos & Deskripsi' : 'Category & Description'}</th>
                    <th className="py-2.5 px-3">{isId ? 'Metode' : 'Method'}</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">{isId ? 'Nominal' : 'Amount'}</th>
                    <th className="py-2.5 px-4 text-right w-24">{isId ? 'Aksi' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3F4F6] text-xs">
                  {filteredRecords.map((r) => (
                    <tr key={r.id} className="hover:bg-[#F9FAFB]">
                      <td className="py-2.5 px-4 font-mono tabular-nums text-[#4B5563] whitespace-nowrap">
                        {r.recordedDate}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-[#111827] whitespace-nowrap">
                        {recordTypeLabel(r.recordType)}
                      </td>
                      <td className="py-2.5 px-3">
                        <p className="font-semibold text-[#111827]">{r.categoryLabel}</p>
                        <p className="text-[11px] text-[#6B7280]">{r.description}</p>
                      </td>
                      <td className="py-2.5 px-3 uppercase font-mono text-[11px] text-[#4B5563]">
                        {r.paymentMethod}
                      </td>
                      <td className="py-2.5 px-3">
                        <StatusText
                          tone={
                            r.paymentStatus === 'paid'
                              ? 'success'
                              : r.paymentStatus === 'pending'
                                ? 'warning'
                                : 'neutral'
                          }
                          label={
                            r.paymentStatus === 'paid'
                              ? isId
                                ? 'Lunas'
                                : 'Paid'
                              : r.paymentStatus === 'pending'
                                ? isId
                                  ? 'Tertunda'
                                  : 'Pending'
                                : isId
                                  ? 'Dibatalkan'
                                  : 'Cancelled'
                          }
                        />
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums font-bold whitespace-nowrap ${
                          r.recordType === 'expense' ? 'text-[#B91C1C]' : 'text-[#15803D]'
                        }`}
                      >
                        {r.recordType === 'expense' ? '-' : '+'}
                        {formatIdr(r.amount)}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            aria-label="Edit"
                            onClick={() => openEditModal(r)}
                            className="p-1.5 text-[#6B7280] hover:text-[#111827] hover:bg-[#F3F4F6] rounded"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label="Delete"
                            onClick={() => setDeleteTarget(r)}
                            className="p-1.5 text-[#6B7280] hover:text-[#B91C1C] hover:bg-[#FEF2F2] rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Surface>
      )}

      {/* TAB 2: REGISTRATION FEES */}
      {tab === 'fees' && (
        <div className="space-y-4">
          {/* Per-Category Fee Summary */}
          {data && data.categoryFeeSummary.length > 0 && (
            <Surface className="overflow-hidden">
              <SectionHeader
                title={isId ? 'Ringkasan Biaya Registrasi per Kategori' : 'Fee Collection by Category'}
              />
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-[11px] font-semibold uppercase tracking-[0.03em] text-[#6B7280]">
                      <th className="py-2.5 px-4">{isId ? 'Kategori' : 'Category'}</th>
                      <th className="py-2.5 px-3 text-right">{isId ? 'Tarif / Entri' : 'Fee'}</th>
                      <th className="py-2.5 px-3 text-right">{isId ? 'Lunas' : 'Paid'}</th>
                      <th className="py-2.5 px-3 text-right">{isId ? 'Belum' : 'Unpaid'}</th>
                      <th className="py-2.5 px-3 text-right">{isId ? 'Target' : 'Expected'}</th>
                      <th className="py-2.5 px-3 text-right">{isId ? 'Terkumpul' : 'Collected'}</th>
                      <th className="py-2.5 px-4 text-right">{isId ? 'Tunggakan' : 'Outstanding'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F3F4F6] text-xs">
                    {data.categoryFeeSummary.map((c) => (
                      <tr key={c.categoryId} className="hover:bg-[#F9FAFB]">
                        <td className="py-2.5 px-4 font-semibold text-[#111827]">
                          <span className="font-mono text-[#15803D] mr-2">{c.categoryCode}</span>
                          {c.categoryName}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {formatIdr(c.feePerEntry)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#15803D] font-semibold">
                          {c.paidEntries}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#B45309] font-semibold">
                          {c.unpaidEntries}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {formatIdr(c.expectedAmount)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#15803D]">
                          {formatIdr(c.collectedAmount)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#B45309] font-semibold">
                          {formatIdr(c.outstandingAmount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Surface>
          )}

          {/* Individual Participant Fee Roster */}
          <Surface className="overflow-hidden">
            <SectionHeader
              title={isId ? 'Daftar Tagihan Peserta' : 'Participant Fee Roster'}
              subtitle={
                isId
                  ? 'Klik "Catat Lunas" untuk menandai pembayaran peserta dan otomatis membukukan pemasukan di Buku Kas.'
                  : 'Click "Mark Paid" to settle an entry and automatically create a linked ledger transaction.'
              }
              action={
                <div className="flex items-center gap-1.5">
                  {(['all', 'unpaid', 'paid'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setFeeFilter(f)}
                      className={`px-2.5 py-1 text-xs font-medium rounded border ${
                        feeFilter === f
                          ? 'bg-[#F0FDF4] border-[#15803D] text-[#14532D]'
                          : 'bg-white border-[#D1D5DB] text-[#4B5563]'
                      }`}
                    >
                      {f === 'all'
                        ? isId
                          ? 'Semua'
                          : 'All'
                        : f === 'unpaid'
                          ? isId
                            ? 'Belum Lunas'
                            : 'Unpaid'
                          : isId
                            ? 'Lunas'
                            : 'Paid'}
                    </button>
                  ))}
                </div>
              }
            />
            {filteredEntryFees.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#6B7280]">
                {isId ? 'Tidak ada entri peserta pada filter ini.' : 'No entries match this filter.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-[11px] font-semibold uppercase tracking-[0.03em] text-[#6B7280]">
                      <th className="py-2.5 px-4">{isId ? 'Kategori' : 'Category'}</th>
                      <th className="py-2.5 px-3">{isId ? 'Peserta / Pasangan' : 'Participant'}</th>
                      <th className="py-2.5 px-3">{isId ? 'Klub' : 'Club'}</th>
                      <th className="py-2.5 px-3 text-right">{isId ? 'Biaya' : 'Fee'}</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-4 text-right">{isId ? 'Aksi' : 'Action'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F3F4F6] text-xs">
                    {filteredEntryFees.map((ef) => (
                      <tr key={ef.entryId} className="hover:bg-[#F9FAFB]">
                        <td className="py-2.5 px-4 font-mono font-bold text-[#15803D]">
                          {ef.categoryCode}
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-[#111827]">{ef.entryLabel}</td>
                        <td className="py-2.5 px-3 text-[#4B5563]">{ef.clubName || 'Independen'}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {formatIdr(ef.feeAmount)}
                        </td>
                        <td className="py-2.5 px-3">
                          <StatusText
                            tone={
                              ef.paymentStatus === 'paid'
                                ? 'success'
                                : ef.paymentStatus === 'waived'
                                  ? 'info'
                                  : 'warning'
                            }
                            label={
                              ef.paymentStatus === 'paid'
                                ? isId
                                  ? 'Lunas'
                                  : 'Paid'
                                : ef.paymentStatus === 'waived'
                                  ? isId
                                    ? 'Bebas Biaya'
                                    : 'Waived'
                                  : isId
                                    ? 'Belum Lunas'
                                    : 'Unpaid'
                            }
                          />
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          {ef.paymentStatus !== 'paid' && ef.paymentStatus !== 'waived' ? (
                            <Button
                              variant="primary"
                              size="sm"
                              onClick={() => openMarkPaidModal(ef)}
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>{isId ? 'Catat Lunas' : 'Mark Paid'}</span>
                            </Button>
                          ) : (
                            <span className="text-[11px] font-mono text-[#6B7280]">
                              {ef.linkedRecordId ? `#TX-${ef.linkedRecordId}` : isId ? 'Tercatat' : 'Settled'}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Surface>
        </div>
      )}

      {/* CREATE / EDIT FINANCIAL RECORD MODAL */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg bg-white border border-[#E5E7EB] rounded-lg shadow-lg overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#E5E7EB]">
              <h3 className="text-sm font-semibold text-[#111827]">
                {editingRecord
                  ? isId
                    ? 'Edit Transaksi Keuangan'
                    : 'Edit Financial Record'
                  : isId
                    ? 'Catat Transaksi Keuangan Baru'
                    : 'Record New Financial Transaction'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-[#6B7280] hover:text-[#111827]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveRecord(e)} className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <SelectField
                  label={isId ? 'Jenis Transaksi' : 'Record Type'}
                  value={formType}
                  onChange={(e) => setFormType(e.target.value as FinancialRecordType)}
                  options={[
                    { value: 'sponsorship', label: 'Sponsorship' },
                    { value: 'registration_fee', label: isId ? 'Biaya Registrasi' : 'Registration Fee' },
                    { value: 'income', label: isId ? 'Pemasukan Lain' : 'Other Income' },
                    { value: 'expense', label: isId ? 'Pengeluaran Operasional' : 'Operational Expense' },
                  ]}
                />
                <InputField
                  label={isId ? 'Tanggal' : 'Date'}
                  type="date"
                  required
                  value={formDate}
                  onChange={(e) => setFormDate(e.target.value)}
                />
              </div>

              <InputField
                label={isId ? 'Kategori Pos' : 'Category Label'}
                required
                placeholder={isId ? 'Misal: Sewa GOR, Shuttlecock, Sponsor Utama' : 'e.g., Venue Rental, Shuttles, Sponsor'}
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value)}
              />

              <InputField
                label={isId ? 'Deskripsi Rinci' : 'Description'}
                required
                placeholder={isId ? 'Keterangan lengkap transaksi...' : 'Detailed transaction description...'}
                value={formDesc}
                onChange={(e) => setFormDesc(e.target.value)}
              />

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <InputField
                  label={isId ? 'Nominal (IDR)' : 'Amount (IDR)'}
                  type="number"
                  min={0}
                  step={1000}
                  required
                  value={formAmount}
                  onChange={(e) => setFormAmount(e.target.value)}
                />
                <SelectField
                  label={isId ? 'Metode' : 'Method'}
                  value={formMethod}
                  onChange={(e) => setFormMethod(e.target.value)}
                  options={[
                    { value: 'transfer', label: 'Transfer Bank' },
                    { value: 'cash', label: isId ? 'Tunai (Cash)' : 'Cash' },
                    { value: 'qris', label: 'QRIS' },
                    { value: 'invoice', label: 'Invoice' },
                  ]}
                />
                <SelectField
                  label="Status"
                  value={formStatus}
                  onChange={(e) => setFormStatus(e.target.value as FinancialPaymentStatus)}
                  options={[
                    { value: 'paid', label: isId ? 'Lunas' : 'Paid' },
                    { value: 'pending', label: isId ? 'Tertunda' : 'Pending' },
                    { value: 'cancelled', label: isId ? 'Batal' : 'Cancelled' },
                  ]}
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E5E7EB]">
                <Button variant="secondary" size="sm" onClick={() => setModalOpen(false)}>
                  {isId ? 'Batal' : 'Cancel'}
                </Button>
                <Button variant="primary" size="sm" type="submit" disabled={busyAction}>
                  {busyAction
                    ? isId
                      ? 'Menyimpan...'
                      : 'Saving...'
                    : isId
                      ? 'Simpan Transaksi'
                      : 'Save Transaction'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MARK ENTRY PAID MODAL */}
      {payTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white border border-[#E5E7EB] rounded-lg shadow-lg overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#E5E7EB]">
              <h3 className="text-sm font-semibold text-[#111827]">
                {isId ? 'Catat Pelunasan Registrasi' : 'Record Registration Payment'}
              </h3>
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="p-1 text-[#6B7280] hover:text-[#111827]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleConfirmMarkPaid(e)} className="p-5 space-y-4">
              <div className="p-3 bg-[#F9FAFB] border border-[#E5E7EB] rounded-md text-xs space-y-0.5">
                <p className="font-semibold text-[#111827]">{payTarget.entryLabel}</p>
                <p className="text-[#6B7280]">
                  {payTarget.categoryCode} — {payTarget.categoryName} • {payTarget.clubName || 'Independen'}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <InputField
                  label={isId ? 'Nominal Diterima (IDR)' : 'Amount Received (IDR)'}
                  type="number"
                  min={0}
                  step={1000}
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                />
                <InputField
                  label={isId ? 'Tanggal Bayar' : 'Payment Date'}
                  type="date"
                  required
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                />
              </div>
              <SelectField
                label={isId ? 'Metode Pembayaran' : 'Payment Method'}
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value)}
                options={[
                  { value: 'transfer', label: 'Transfer Bank' },
                  { value: 'cash', label: isId ? 'Tunai (Cash)' : 'Cash' },
                  { value: 'qris', label: 'QRIS' },
                ]}
              />
              <InputField
                label={isId ? 'Catatan Bukti (Opsional)' : 'Receipt Note (Optional)'}
                placeholder={isId ? 'No. referensi transfer / kwitansi...' : 'Receipt or transfer ref...'}
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
              />
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E5E7EB]">
                <Button variant="secondary" size="sm" onClick={() => setPayTarget(null)}>
                  {isId ? 'Batal' : 'Cancel'}
                </Button>
                <Button variant="primary" size="sm" type="submit" disabled={busyAction}>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{isId ? 'Konfirmasi Lunas' : 'Confirm Paid'}</span>
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        title={isId ? 'Hapus Transaksi Keuangan?' : 'Delete Financial Record?'}
        description={
          deleteTarget
            ? isId
              ? `Transaksi "${deleteTarget.categoryLabel} — ${deleteTarget.description}" (${formatIdr(deleteTarget.amount)}) akan dihapus permanen dari buku kas.`
              : `Transaction "${deleteTarget.categoryLabel} — ${deleteTarget.description}" (${formatIdr(deleteTarget.amount)}) will be permanently deleted.`
            : ''
        }
        confirmLabel={isId ? 'Hapus Transaksi' : 'Delete'}
        cancelLabel={isId ? 'Batal' : 'Cancel'}
        danger
        busy={busyAction}
        onConfirm={() => void handleDeleteRecord()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
