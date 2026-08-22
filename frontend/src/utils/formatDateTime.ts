/** Shared date+time formatting: 11.07.2026., 04:24 (dd.mm.yyyy., HH:MM, local time). */

export function formatDateTime(value: number | string | Date): string {
  const d = new Date(value);
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');
  return `${day}.${month}.${d.getFullYear()}., ${hours}:${minutes}`;
}
