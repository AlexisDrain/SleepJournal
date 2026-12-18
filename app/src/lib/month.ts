// A calendar month as weeks of days, for the Dreams and Routine notes month view.
import { addDays } from './time';

/** "2026-12" → the weeks covering it, Sunday or Monday first; days of other months are null. */
export function monthWeeks(month: string, mondayFirst: boolean): (string | null)[][] {
  const [y, m] = month.split('-').map(Number);
  const first = `${month}-01`;
  const days = new Date(y, m, 0).getDate();
  const lead = (new Date(y, m - 1, 1).getDay() + (mondayFirst ? 6 : 0)) % 7;
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => addDays(first, i))];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
}

/** The month a step away: shiftMonth("2026-12", 1) = "2027-01". */
export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + by, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** "December 2026" */
export const monthLabel = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString([], { month: 'long', year: 'numeric' });
};
