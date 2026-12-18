// The Notes page: routine text notes, gathered by the day they're from, newest first.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { noteItems, routineNotes } from '@/lib/routineNotes';
import type { Entry, RoutineItem } from '@/lib/types';

const item = (id: number, phase: RoutineItem['phase'], sortOrder: number, kind: RoutineItem['kind'] = 'text') =>
  ({ id, label: `Item ${id}`, phase, kind, sortOrder, archived: false, uid: `u${id}`, updatedAt: '', hiddenSince: null }) as RoutineItem;
const entry = (nightOf: string, routine: Entry['routine']) => ({ nightOf, routine }) as Entry;

test('only text items, in bedtime, morning, anytime order', () => {
  const items = [item(1, 'anytime', 1), item(2, 'bedtime', 2), item(3, 'bedtime', 1), item(4, 'morning', 1, 'check')];
  assert.deepEqual(noteItems(items).map((i) => i.id), [3, 2, 1]);
});

test('notes group by their day; empty notes and ticks without a note are left out', () => {
  const work = item(1, 'anytime', 1), tired = item(2, 'morning', 1), plan = item(3, 'bedtime', 1);
  const days = routineNotes(
    [
      entry('2026-12-13', { 1: 'Shader to HLSL', 2: '?' }),
      entry('2026-12-12', { 1: '  ', 2: 'Slept badly', 3: 'Read' }),
    ],
    [plan, tired, work],
  );
  assert.deepEqual(days.map((d) => [d.date, d.notes.map((n) => n.text)]), [
    ['2026-12-13', ['Slept badly', 'Shader to HLSL']], // the morning after the night of the 12th
    ['2026-12-12', ['Read']],
  ]);
});
