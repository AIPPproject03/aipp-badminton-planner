import React, { useEffect } from 'react';
import { AlertCircle, CheckCircle2, Clock, Info, X } from 'lucide-react';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md';
}

export function Button({
  variant = 'secondary',
  size = 'md',
  className = '',
  type = 'button',
  children,
  ...props
}: ButtonProps) {
  const base =
    'inline-flex items-center justify-center gap-2 font-medium rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 disabled:opacity-50 disabled:cursor-not-allowed active:translate-y-[0.5px]';
  const sizes = {
    sm: 'min-h-[44px] sm:min-h-[32px] px-3 py-1.5 text-xs',
    md: 'min-h-[44px] sm:min-h-[38px] px-4 py-2 text-sm',
  };
  const variants = {
    primary: 'bg-[#15803D] text-white hover:bg-[#166534] border border-[#14532D]/20 shadow-xs',
    secondary: 'bg-white text-[#111827] hover:bg-[#F3F4F6] border border-[#CBD5E1] shadow-2xs',
    ghost: 'bg-transparent text-[#374151] hover:text-[#111827] hover:bg-[#EEF2F0] border border-transparent',
    danger: 'bg-[#B91C1C] text-white hover:bg-[#991B1B] border border-transparent shadow-xs',
  };

  return (
    <button type={type} className={`${base} ${sizes[size]} ${variants[variant]} ${className}`} {...props}>
      {children}
    </button>
  );
}

interface SurfaceProps {
  children: React.ReactNode;
  className?: string;
  variant?: 'default' | 'elevated' | 'inset';
}

export function Surface({ children, className = '', variant = 'default' }: SurfaceProps) {
  const variantStyles = {
    default: 'bg-white border border-[#E2E8F0] rounded-lg',
    elevated: 'bg-white border border-[#CBD5E1] rounded-lg shadow-sm',
    inset: 'bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg',
  };
  return <section className={`${variantStyles[variant]} ${className}`}>{children}</section>;
}

interface SectionHeaderProps {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}

export function SectionHeader({ title, subtitle, action }: SectionHeaderProps) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4 px-5 py-4 border-b border-[#E5E7EB]">
      <div className="min-w-0">
        <h2 className="text-sm font-semibold text-[#111827] tracking-[-0.01em]">{title}</h2>
        {subtitle && <p className="text-xs text-[#6B7280] mt-0.5">{subtitle}</p>}
      </div>
      {action && <div className="flex items-center gap-2 shrink-0">{action}</div>}
    </div>
  );
}

interface StatusTextProps {
  tone: 'success' | 'warning' | 'danger' | 'info' | 'neutral';
  label: string;
}

export function StatusText({ tone, label }: StatusTextProps) {
  const styles = {
    success: 'text-[#15803D]',
    warning: 'text-[#B45309]',
    danger: 'text-[#B91C1C]',
    info: 'text-[#1D4ED8]',
    neutral: 'text-[#6B7280]',
  };
  const Icon =
    tone === 'success'
      ? CheckCircle2
      : tone === 'warning'
        ? Clock
        : tone === 'danger'
          ? AlertCircle
          : Info;

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${styles[tone]}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

interface InputFieldProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: string;
  error?: string;
}

export function InputField({ label, hint, error, id, className = '', ...props }: InputFieldProps) {
  const inputId = id || `field-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  return (
    <div className="space-y-1.5">
      <label htmlFor={inputId} className="block text-xs font-medium text-[#374151]">
        {label}
      </label>
      <input
        id={inputId}
        className={`w-full px-3 py-2 text-sm bg-white border rounded-md text-[#111827] placeholder:text-[#9CA3AF] transition-colors ${
          error ? 'border-[#B91C1C]' : 'border-[#D1D5DB] focus:border-[#15803D]'
        } ${className}`}
        {...props}
      />
      {hint && !error && <p className="text-xs text-[#6B7280]">{hint}</p>}
      {error && <p className="text-xs text-[#B91C1C]">{error}</p>}
    </div>
  );
}

interface SelectFieldProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  options: Array<{ value: string | number; label: string }>;
  hint?: string;
}

export function SelectField({ label, options, hint, id, className = '', ...props }: SelectFieldProps) {
  const selectId = id || `select-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  return (
    <div className="space-y-1.5">
      <label htmlFor={selectId} className="block text-xs font-medium text-[#374151]">
        {label}
      </label>
      <select
        id={selectId}
        className={`w-full px-3 py-2 text-sm bg-white border border-[#D1D5DB] rounded-md text-[#111827] focus:border-[#15803D] transition-colors ${className}`}
        {...props}
      >
        {options.map((opt) => (
          <option key={String(opt.value)} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      {hint && <p className="text-xs text-[#6B7280]">{hint}</p>}
    </div>
  );
}

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel,
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busy, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="w-full max-w-md bg-white border border-[#E5E7EB] rounded-lg shadow-lg overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#E5E7EB]">
          <h3 id="confirm-dialog-title" className="text-sm font-semibold text-[#111827]">
            {title}
          </h3>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            aria-label={cancelLabel}
            className="p-1 text-[#6B7280] hover:text-[#111827] rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-5 py-4">
          <p className="text-sm text-[#4B5563] leading-relaxed">{description}</p>
        </div>
        <div className="flex items-center justify-end gap-2 px-5 py-3 bg-[#F9FAFB] border-t border-[#E5E7EB]">
          <Button variant="secondary" size="sm" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} size="sm" onClick={onConfirm} disabled={busy}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
