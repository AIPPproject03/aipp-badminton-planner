import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Database,
  HardDriveDownload,
  RotateCcw,
  Save,
  ShieldCheck,
} from 'lucide-react';
import { formatBytes, formatTimestamp } from '../../shared/formatters';
import { getTranslations } from '../../shared/i18n';
import type {
  AppSettings,
  BackupRecord,
  DatabaseStorageInfo,
  IntegrityCheckResult,
  SettingsTabId,
  UpdateSettingsPayload,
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

interface SettingsViewProps {
  settings: AppSettings;
  storage: DatabaseStorageInfo;
  backups: BackupRecord[];
  initialTab?: SettingsTabId;
  onSaveSettings: (payload: UpdateSettingsPayload) => Promise<void>;
  onCreateBackup: (reason: string) => Promise<void>;
  onRestoreBackup: (filename: string) => Promise<void>;
  onRunIntegrityCheck: () => Promise<IntegrityCheckResult>;
}

function toPayload(s: AppSettings): UpdateSettingsPayload {
  return {
    organizationName: s.organizationName,
    organizationTagline: s.organizationTagline,
    organizationLogoDataUrl: s.organizationLogoDataUrl,
    contactEmail: s.contactEmail,
    contactPhone: s.contactPhone,
    contactAddress: s.contactAddress,
    adminName: s.adminName,
    adminRole: s.adminRole,
    language: s.language,
    dateFormat: s.dateFormat,
    timeFormat: s.timeFormat,
    currency: s.currency,
    defaultMatchBestOf: s.defaultMatchBestOf,
    defaultPointsToWin: s.defaultPointsToWin,
    defaultMaxPoints: s.defaultMaxPoints,
    defaultMatchDurationMinutes: s.defaultMatchDurationMinutes,
    defaultRestPeriodMinutes: s.defaultRestPeriodMinutes,
    defaultCourtCount: s.defaultCourtCount,
    defaultCourtOpenTime: s.defaultCourtOpenTime,
    defaultCourtCloseTime: s.defaultCourtCloseTime,
    enableFinancialModule: s.enableFinancialModule,
    pdfHeaderNote: s.pdfHeaderNote,
    pdfFooterNote: s.pdfFooterNote,
    certificateSignatoryName: s.certificateSignatoryName,
    certificateSignatoryTitle: s.certificateSignatoryTitle,
  };
}

export function SettingsView({
  settings,
  storage,
  backups,
  initialTab = 'general',
  onSaveSettings,
  onCreateBackup,
  onRestoreBackup,
  onRunIntegrityCheck,
}: SettingsViewProps) {
  const [activeTab, setActiveTab] = useState<SettingsTabId>(initialTab);
  const [form, setForm] = useState<UpdateSettingsPayload>(() => toPayload(settings));
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );
  const [backupReason, setBackupReason] = useState('');
  const [creatingBackup, setCreatingBackup] = useState(false);
  const [checkingIntegrity, setCheckingIntegrity] = useState(false);
  const [integrityResult, setIntegrityResult] = useState<IntegrityCheckResult | null>(null);
  const [restoreTarget, setRestoreTarget] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);

  const t = getTranslations(settings.language);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setForm(toPayload(settings));
  }, [settings]);

  const isDirty = JSON.stringify(form) !== JSON.stringify(toPayload(settings));

  const updateField = <K extends keyof UpdateSettingsPayload>(
    key: K,
    value: UpdateSettingsPayload[K]
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setFeedback(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      await onSaveSettings(form);
      setFeedback({ type: 'success', message: t.settings.savedNotice });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : t.settings.errorNotice,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleBackupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingBackup(true);
    setFeedback(null);
    try {
      await onCreateBackup(backupReason.trim() || 'Manual backup');
      setBackupReason('');
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Backup failed',
      });
    } finally {
      setCreatingBackup(false);
    }
  };

  const handleIntegrityCheck = async () => {
    setCheckingIntegrity(true);
    setFeedback(null);
    try {
      const result = await onRunIntegrityCheck();
      setIntegrityResult(result);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Integrity check failed',
      });
    } finally {
      setCheckingIntegrity(false);
    }
  };

  const handleConfirmRestore = async () => {
    if (!restoreTarget) return;
    setRestoring(true);
    setFeedback(null);
    try {
      await onRestoreBackup(restoreTarget);
      setRestoreTarget(null);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Restore failed',
      });
    } finally {
      setRestoring(false);
    }
  };

  const tabs: Array<{ id: SettingsTabId; label: string }> = [
    { id: 'general', label: t.settings.tabs.general },
    { id: 'regulations', label: t.settings.tabs.regulations },
    { id: 'localization', label: t.settings.tabs.localization },
    { id: 'database', label: t.settings.tabs.database },
  ];

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div>
        <h1 className="text-xl font-bold text-[#111827] tracking-[-0.02em]">
          {t.settings.title}
        </h1>
        <p className="text-sm text-[#6B7280] mt-1">{t.settings.subtitle}</p>
      </div>

      {/* Segmented Tab Controls */}
      <div
        role="tablist"
        aria-label={t.settings.title}
        className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#F3F4F6] border border-[#E5E7EB] rounded-lg"
      >
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              role="tab"
              type="button"
              aria-selected={active}
              onClick={() => {
                setActiveTab(tab.id);
                setFeedback(null);
              }}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                active
                  ? 'bg-white text-[#111827] shadow-xs'
                  : 'text-[#4B5563] hover:text-[#111827]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Inline Feedback Banner */}
      {feedback && (
        <div
          role="status"
          className={`px-4 py-3 text-xs font-medium rounded-md border flex items-center gap-2 ${
            feedback.type === 'success'
              ? 'bg-[#F0FDF4] text-[#14532D] border-[#BBF7D0]'
              : 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Form-based Settings Tabs */}
      {activeTab !== 'database' ? (
        <form onSubmit={handleSubmit}>
          <Surface>
            <SectionHeader
              title={tabs.find((tab) => tab.id === activeTab)?.label || ''}
              action={
                <div className="flex items-center gap-2">
                  {isDirty && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setForm(toPayload(settings));
                        setFeedback(null);
                      }}
                      disabled={saving}
                    >
                      {t.settings.resetButton}
                    </Button>
                  )}
                  <Button type="submit" variant="primary" size="sm" disabled={saving || !isDirty}>
                    <Save className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{saving ? t.settings.saving : t.settings.saveButton}</span>
                  </Button>
                </div>
              }
            />

            <div className="p-6 space-y-6">
              {activeTab === 'general' && (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <InputField
                      label={t.settings.fields.organizationName}
                      value={form.organizationName}
                      onChange={(e) => updateField('organizationName', e.target.value)}
                      required
                    />
                    <InputField
                      label={t.settings.fields.organizationTagline}
                      value={form.organizationTagline}
                      onChange={(e) => updateField('organizationTagline', e.target.value)}
                    />
                    <InputField
                      label={t.settings.fields.contactEmail}
                      type="email"
                      value={form.contactEmail}
                      onChange={(e) => updateField('contactEmail', e.target.value)}
                    />
                    <InputField
                      label={t.settings.fields.contactPhone}
                      value={form.contactPhone}
                      onChange={(e) => updateField('contactPhone', e.target.value)}
                    />
                  </div>
                  <InputField
                    label={t.settings.fields.contactAddress}
                    value={form.contactAddress}
                    onChange={(e) => updateField('contactAddress', e.target.value)}
                  />
                  <div className="pt-4 border-t border-[#E5E7EB] grid grid-cols-1 md:grid-cols-2 gap-5">
                    <InputField
                      label={t.settings.fields.adminName}
                      value={form.adminName}
                      onChange={(e) => updateField('adminName', e.target.value)}
                      required
                    />
                    <InputField
                      label={t.settings.fields.adminRole}
                      value={form.adminRole}
                      onChange={(e) => updateField('adminRole', e.target.value)}
                      required
                    />
                  </div>
                  <div className="pt-4 border-t border-[#E5E7EB] grid grid-cols-1 md:grid-cols-2 gap-5">
                    <InputField
                      label={t.settings.fields.pdfHeaderNote}
                      value={form.pdfHeaderNote}
                      onChange={(e) => updateField('pdfHeaderNote', e.target.value)}
                    />
                    <InputField
                      label={t.settings.fields.pdfFooterNote}
                      value={form.pdfFooterNote}
                      onChange={(e) => updateField('pdfFooterNote', e.target.value)}
                    />
                    <InputField
                      label={t.settings.fields.certificateSignatoryName}
                      value={form.certificateSignatoryName}
                      onChange={(e) => updateField('certificateSignatoryName', e.target.value)}
                    />
                    <InputField
                      label={t.settings.fields.certificateSignatoryTitle}
                      value={form.certificateSignatoryTitle}
                      onChange={(e) => updateField('certificateSignatoryTitle', e.target.value)}
                    />
                  </div>
                </>
              )}

              {activeTab === 'regulations' && (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                    <SelectField
                      label={t.settings.fields.defaultMatchBestOf}
                      value={form.defaultMatchBestOf}
                      onChange={(e) => updateField('defaultMatchBestOf', Number(e.target.value))}
                      options={[
                        { value: 1, label: 'Best of 1 (Single Game)' },
                        { value: 3, label: 'Best of 3 (Standar BWF)' },
                        { value: 5, label: 'Best of 5 (Format Alternatif)' },
                      ]}
                    />
                    <InputField
                      label={t.settings.fields.defaultPointsToWin}
                      type="number"
                      min={11}
                      max={31}
                      value={form.defaultPointsToWin}
                      onChange={(e) => updateField('defaultPointsToWin', Number(e.target.value))}
                    />
                    <InputField
                      label={t.settings.fields.defaultMaxPoints}
                      type="number"
                      min={15}
                      max={50}
                      value={form.defaultMaxPoints}
                      onChange={(e) => updateField('defaultMaxPoints', Number(e.target.value))}
                    />
                  </div>
                  <div className="pt-4 border-t border-[#E5E7EB] grid grid-cols-1 md:grid-cols-3 gap-5">
                    <InputField
                      label={t.settings.fields.defaultMatchDurationMinutes}
                      type="number"
                      min={10}
                      max={180}
                      value={form.defaultMatchDurationMinutes}
                      onChange={(e) =>
                        updateField('defaultMatchDurationMinutes', Number(e.target.value))
                      }
                    />
                    <InputField
                      label={t.settings.fields.defaultRestPeriodMinutes}
                      type="number"
                      min={5}
                      max={120}
                      value={form.defaultRestPeriodMinutes}
                      onChange={(e) =>
                        updateField('defaultRestPeriodMinutes', Number(e.target.value))
                      }
                    />
                    <InputField
                      label={t.settings.fields.defaultCourtCount}
                      type="number"
                      min={1}
                      max={40}
                      value={form.defaultCourtCount}
                      onChange={(e) => updateField('defaultCourtCount', Number(e.target.value))}
                    />
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <InputField
                      label={t.settings.fields.defaultCourtOpenTime}
                      type="time"
                      value={form.defaultCourtOpenTime}
                      onChange={(e) => updateField('defaultCourtOpenTime', e.target.value)}
                    />
                    <InputField
                      label={t.settings.fields.defaultCourtCloseTime}
                      type="time"
                      value={form.defaultCourtCloseTime}
                      onChange={(e) => updateField('defaultCourtCloseTime', e.target.value)}
                    />
                  </div>
                </>
              )}

              {activeTab === 'localization' && (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <SelectField
                      label={t.settings.fields.language}
                      value={form.language}
                      onChange={(e) =>
                        updateField('language', e.target.value as UpdateSettingsPayload['language'])
                      }
                      options={[
                        { value: 'id', label: 'Bahasa Indonesia (Default)' },
                        { value: 'en', label: 'English' },
                      ]}
                    />
                    <SelectField
                      label={t.settings.fields.currency}
                      value={form.currency}
                      onChange={(e) =>
                        updateField('currency', e.target.value as UpdateSettingsPayload['currency'])
                      }
                      options={[
                        { value: 'IDR', label: 'IDR — Rupiah Indonesia (Rp)' },
                        { value: 'USD', label: 'USD — US Dollar ($)' },
                        { value: 'MYR', label: 'MYR — Malaysian Ringgit (RM)' },
                        { value: 'SGD', label: 'SGD — Singapore Dollar (S$)' },
                      ]}
                    />
                    <SelectField
                      label={t.settings.fields.dateFormat}
                      value={form.dateFormat}
                      onChange={(e) =>
                        updateField(
                          'dateFormat',
                          e.target.value as UpdateSettingsPayload['dateFormat']
                        )
                      }
                      options={[
                        { value: 'DD/MM/YYYY', label: 'DD/MM/YYYY (06/12/2026)' },
                        { value: 'DD MMM YYYY', label: 'DD MMM YYYY (06 Des 2026)' },
                        { value: 'YYYY-MM-DD', label: 'YYYY-MM-DD (2026-12-06)' },
                      ]}
                    />
                    <SelectField
                      label={t.settings.fields.timeFormat}
                      value={form.timeFormat}
                      onChange={(e) =>
                        updateField(
                          'timeFormat',
                          e.target.value as UpdateSettingsPayload['timeFormat']
                        )
                      }
                      options={[
                        { value: '24h', label: '24-hour (14:30)' },
                        { value: '12h', label: '12-hour (02:30 PM)' },
                      ]}
                    />
                  </div>

                  <div className="pt-4 border-t border-[#E5E7EB]">
                    <label className="flex items-start gap-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.enableFinancialModule}
                        onChange={(e) => updateField('enableFinancialModule', e.target.checked)}
                        className="mt-1 h-4 w-4 rounded border-[#D1D5DB] text-[#15803D] focus:ring-[#15803D]"
                      />
                      <div>
                        <span className="text-sm font-medium text-[#111827] block">
                          {t.settings.fields.enableFinancialModule}
                        </span>
                        <span className="text-xs text-[#6B7280]">
                          {t.settings.fields.enableFinancialHelp}
                        </span>
                      </div>
                    </label>
                  </div>
                </>
              )}
            </div>
          </Surface>
        </form>
      ) : (
        /* Database Security, Diagnostics, Backup & Restore */
        <div className="space-y-6">
          <Surface>
            <SectionHeader
              title={t.settings.tabs.database}
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleIntegrityCheck}
                  disabled={checkingIntegrity}
                >
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {checkingIntegrity
                      ? t.settings.databasePanel.integrityRunning
                      : t.settings.databasePanel.integrityButton}
                  </span>
                </Button>
              }
            />
            <div className="p-6 space-y-6">
              <dl className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-4 text-xs">
                <div className="md:col-span-2 lg:col-span-3 pb-3 border-b border-[#F3F4F6]">
                  <dt className="text-[#6B7280] mb-1">{t.settings.databasePanel.locationLabel}</dt>
                  <dd className="font-mono text-[#111827] break-all bg-[#F9FAFB] px-3 py-2 rounded border border-[#E5E7EB]">
                    {storage.dbPath}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#6B7280]">{t.settings.databasePanel.sizeLabel}</dt>
                  <dd className="mt-1 font-mono tabular-nums text-sm font-semibold text-[#111827]">
                    {formatBytes(storage.dbSizeBytes)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#6B7280]">{t.settings.databasePanel.versionLabel}</dt>
                  <dd className="mt-1 font-mono tabular-nums text-sm font-semibold text-[#111827]">
                    v{storage.schemaVersion} ({storage.appliedMigrations.join(', ')})
                  </dd>
                </div>
                <div>
                  <dt className="text-[#6B7280]">{t.settings.databasePanel.appVersionLabel}</dt>
                  <dd className="mt-1 font-mono tabular-nums text-sm font-semibold text-[#111827]">
                    v{storage.appVersion} · {storage.runtimeMode}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#6B7280]">{t.settings.databasePanel.lastBackupLabel}</dt>
                  <dd className="mt-1 font-mono tabular-nums text-sm font-semibold text-[#111827]">
                    {storage.lastBackupAt
                      ? formatTimestamp(
                          storage.lastBackupAt,
                          settings.dateFormat,
                          settings.timeFormat,
                          settings.language
                        )
                      : t.dashboard.storage.never}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#6B7280]">{t.dashboard.storage.integrity}</dt>
                  <dd className="mt-1">
                    <StatusText
                      tone={storage.integrityStatus === 'ok' ? 'success' : 'warning'}
                      label={
                        integrityResult
                          ? `${integrityResult.messages.join(', ').toUpperCase()} (${formatTimestamp(
                              integrityResult.checkedAt,
                              settings.dateFormat,
                              settings.timeFormat,
                              settings.language
                            )})`
                          : storage.integrityStatus === 'ok'
                            ? t.dashboard.storage.verified
                            : t.dashboard.storage.unchecked
                      }
                    />
                  </dd>
                </div>
              </dl>

              {/* Create Manual Backup Form */}
              <form
                onSubmit={handleBackupSubmit}
                className="pt-5 border-t border-[#E5E7EB] flex flex-col sm:flex-row items-stretch sm:items-end gap-3"
              >
                <div className="flex-1">
                  <InputField
                    label={
                      settings.language === 'id'
                        ? 'Buat Cadangan Manual Baru'
                        : 'Create New Manual Backup'
                    }
                    placeholder={t.settings.databasePanel.backupReasonPlaceholder}
                    value={backupReason}
                    onChange={(e) => setBackupReason(e.target.value)}
                  />
                </div>
                <Button type="submit" variant="primary" disabled={creatingBackup}>
                  <HardDriveDownload className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {creatingBackup
                      ? t.settings.databasePanel.creatingBackup
                      : t.settings.databasePanel.createBackupButton}
                  </span>
                </Button>
              </form>
            </div>
          </Surface>

          {/* Backup History Table */}
          <Surface>
            <SectionHeader
              title={t.settings.databasePanel.backupHistoryTitle}
              subtitle={`${backups.length} ${settings.language === 'id' ? 'arsip tersimpan' : 'saved snapshots'}`}
            />
            {backups.length === 0 ? (
              <div className="p-8 text-center">
                <Database className="w-6 h-6 text-[#9CA3AF] mx-auto mb-2" aria-hidden="true" />
                <p className="text-xs text-[#6B7280]">{t.settings.databasePanel.backupEmpty}</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-[11px] font-semibold text-[#6B7280]">
                      <th className="py-2.5 px-5">{t.settings.databasePanel.columns.filename}</th>
                      <th className="py-2.5 px-4">{t.settings.databasePanel.columns.reason}</th>
                      <th className="py-2.5 px-4 text-right">
                        {t.settings.databasePanel.columns.size}
                      </th>
                      <th className="py-2.5 px-4">{t.settings.databasePanel.columns.createdAt}</th>
                      <th className="py-2.5 px-5 text-right">
                        {t.settings.databasePanel.columns.actions}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F3F4F6]">
                    {backups.map((b) => (
                      <tr key={b.id} className="hover:bg-[#F9FAFB]">
                        <td className="py-3 px-5 font-mono text-[#111827]">{b.filename}</td>
                        <td className="py-3 px-4 text-[#4B5563]">{b.reason}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#111827]">
                          {formatBytes(b.sizeBytes)}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-[#6B7280]">
                          {formatTimestamp(
                            b.createdAt,
                            settings.dateFormat,
                            settings.timeFormat,
                            settings.language
                          )}
                        </td>
                        <td className="py-3 px-5 text-right">
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={!b.existsOnDisk}
                            onClick={() => setRestoreTarget(b.filename)}
                          >
                            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{t.settings.databasePanel.restoreButton}</span>
                          </Button>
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

      <ConfirmDialog
        open={restoreTarget !== null}
        title={t.settings.databasePanel.restoreConfirmTitle}
        description={`${t.settings.databasePanel.restoreConfirmBody} (${restoreTarget ?? ''})`}
        confirmLabel={t.settings.databasePanel.confirmRestore}
        cancelLabel={t.settings.databasePanel.cancel}
        danger
        busy={restoring}
        onConfirm={handleConfirmRestore}
        onCancel={() => setRestoreTarget(null)}
      />
    </div>
  );
}
