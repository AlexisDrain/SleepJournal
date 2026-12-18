// The notes written in the routine's text items ("Work #1: …"), gathered by day to read back.
import { EMPTY_NOTE } from './routineTick';
import { addDays } from './time';
import type { Entry, RoutineItem } from './types';

export interface DayNotes {
  /** The calendar day the notes are from: "2026-12-13". */
  date: string;
  notes: { item: RoutineItem; text: string }[];
}

const PHASES = { bedtime: 0, morning: 1, anytime: 2 } as const;

/** The items that take a note, in the Routines page's order: bedtime, morning, then anytime. */
export const noteItems = (items: RoutineItem[]) =>
  items.filter((i) => i.kind === 'text').sort((a, b) => PHASES[a.phase] - PHASES[b.phase] || a.sortOrder - b.sortOrder);

/**
 * The day a note is from. Bedtime is the evening the night starts; morning is the day after;
 * anytime notes are stored on the night of their own date (see anytimeDay).
 */
const dayOf = (nightOf: string, item: RoutineItem) => (item.phase === 'morning' ? addDays(nightOf, 1) : nightOf);

/** Every written note of the given items, one group per day, newest day first. */
export function routineNotes(entries: Entry[], items: RoutineItem[]): DayNotes[] {
  const days = new Map<string, DayNotes>();
  for (const e of entries) {
    for (const item of items) {
      const v = e.routine[item.id];
      if (typeof v !== 'string' || v === EMPTY_NOTE || !v.trim()) continue;
      const date = dayOf(e.nightOf, item);
      if (!days.has(date)) days.set(date, { date, notes: [] });
      days.get(date)!.notes.push({ item, text: v });
    }
  }
  // A day gathers notes from two nights (the morning after one, the bedtime of the next): put them in the items' order.
  const order = new Map(items.map((item, i) => [item, i]));
  for (const d of days.values()) d.notes.sort((a, b) => order.get(a.item)! - order.get(b.item)!);
  return [...days.values()].sort((a, b) => b.date.localeCompare(a.date));
}
