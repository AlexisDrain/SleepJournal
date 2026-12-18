// The month view's calendar: weeks of days, starting on Sunday or Monday.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { monthWeeks, shiftMonth } from '@/lib/month';

test('December 2026 starts on a Tuesday', () => {
  const sunday = monthWeeks('2026-12', false);
  assert.deepEqual(sunday[0], [null, null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']);
  assert.equal(sunday.at(-1)!.filter(Boolean).at(-1), '2026-12-31');
  assert.equal(sunday.flat().filter(Boolean).length, 31);
  const monday = monthWeeks('2026-12', true);
  assert.deepEqual(monday[0].slice(0, 2), [null, '2026-12-01']);
  assert.ok(monthWeeks('2026-02', true).every((w) => w.length === 7));
});

test('months step across years', () => {
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
});
