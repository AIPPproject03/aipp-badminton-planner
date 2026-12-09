import type { DateFormatOption, LanguageCode, TimeFormatOption } from './types';

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unitIdx = 0;
  while (value >= 1024 && unitIdx < units.length - 1) {
    value /= 1024;
    unitIdx += 1;
  }
  return `${value.toFixed(value >= 100 ? 0 : 1)} ${units[unitIdx]}`;
}

const MONTHS_SHORT_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const MONTHS_SHORT_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatTimestamp(
  isoString: string | null | undefined,
  dateFormat: DateFormatOption = 'DD/MM/YYYY',
  timeFormat: TimeFormatOption = '24h',
  language: LanguageCode = 'id'
): string {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;

  const day = String(date.getDate()).padStart(2, '0');
  const monthNum = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  const monthShort = (language === 'id' ? MONTHS_SHORT_ID : MONTHS_SHORT_EN)[date.getMonth()];

  let datePart = `${day}/${monthNum}/${year}`;
  if (dateFormat === 'YYYY-MM-DD') {
    datePart = `${year}-${monthNum}-${day}`;
  } else if (dateFormat === 'DD MMM YYYY') {
    datePart = `${day} ${monthShort} ${year}`;
  }

  const hours24 = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, '0');

  let timePart = `${String(hours24).padStart(2, '0')}:${minutes}`;
  if (timeFormat === '12h') {
    const suffix = hours24 >= 12 ? 'PM' : 'AM';
    const hours12 = hours24 % 12 || 12;
    timePart = `${String(hours12).padStart(2, '0')}:${minutes} ${suffix}`;
  }

  return `${datePart} · ${timePart}`;
}
