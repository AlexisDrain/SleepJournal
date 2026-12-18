// A month calendar for reading back (Dreams, Routine notes) on wide screens: one cell per day with
// the beginning of what was written; tap a day to read all of it. Pick the month with ‹ › or the
// list of months that have something.
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { getMondayFirst, useMondayFirst } from '@/lib/localePrefs';
import { monthLabel, monthWeeks, shiftMonth } from '@/lib/month';
import { colors, radius, space } from '@/lib/theme';
import { dayLabel, toDateString } from '@/lib/time';
import { Panel } from './Panel';
import { Button, Chip, Muted } from './ui';

export interface DayText { label?: string; text: string }

export function MonthView({ days, lines, icon }: {
  /** date ("2026-12-13") → what was written that day */
  days: Map<string, DayText[]>;
  /** How many lines of each text a cell shows. */
  lines: number;
  icon: string;
}) {
  const mondayFirst = useMondayFirst();
  const today = toDateString(new Date());
  // Months with something written, newest first; start on the latest one.
  const months = useMemo(() => [...new Set([...days.keys()].map((d) => d.slice(0, 7)))].sort().reverse(), [days]);
  const [month, setMonth] = useState(() => months[0] ?? today.slice(0, 7));
  const [picking, setPicking] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const weeks = monthWeeks(month, mondayFirst);
  const names = weeks[0].map((_, i) => new Date(2026, 10, (getMondayFirst() ? 2 : 1) + i).toLocaleDateString([], { weekday: 'short' }));
  const inMonth = weeks.flat().filter((d): d is string => !!d && days.has(d)).length;

  return (
    <View style={{ gap: space.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.md }}>
        <Button title="‹" small color={colors.chip} textColor={colors.text} onPress={() => setMonth(shiftMonth(month, -1))} />
        <Pressable onPress={() => setPicking(true)} accessibilityLabel="Pick a month">
          <Text style={{ color: colors.text, fontSize: 20, fontWeight: '700', minWidth: 200, textAlign: 'center' }}>{monthLabel(month)} ▾</Text>
        </Pressable>
        <Button title="›" small color={colors.chip} textColor={colors.text} onPress={() => setMonth(shiftMonth(month, 1))} />
        {month !== today.slice(0, 7) && (
          <Button title="This month" small color={colors.chip} textColor={colors.text} onPress={() => setMonth(today.slice(0, 7))} />
        )}
      </View>
      <Text style={{ color: colors.muted, textAlign: 'center' }}>{inMonth ? `${inMonth} day${inMonth === 1 ? '' : 's'} with something written. Click a day to read all of it.` : 'Nothing written this month.'}</Text>

      <View style={{ borderWidth: 1, borderColor: colors.cardBorder, borderRadius: radius, overflow: 'hidden' }}>
        <View style={{ flexDirection: 'row', backgroundColor: colors.card }}>
          {names.map((n) => (
            <Text key={n} style={{ flex: 1, textAlign: 'center', color: colors.muted, fontWeight: '700', paddingVertical: space.sm, fontSize: 12 }}>{n.toUpperCase()}</Text>
          ))}
        </View>
        {weeks.map((week, w) => (
          <View key={w} style={{ flexDirection: 'row', borderTopWidth: 1, borderColor: colors.cardBorder }}>
            {week.map((date, i) => {
              const texts = date ? days.get(date) : undefined;
              return (
                <Pressable key={date ?? `blank${i}`} disabled={!texts} onPress={() => date && setOpen(date)}
                  style={({ hovered }: { hovered?: boolean }) => ({
                    flex: 1, minHeight: 110, padding: space.sm, gap: space.xs, minWidth: 0,
                    borderLeftWidth: i ? 1 : 0, borderColor: colors.cardBorder,
                    backgroundColor: !date ? colors.bg : hovered && texts ? colors.chip : colors.card,
                  })}>
                  {date && (
                    <Text style={{
                      alignSelf: 'flex-start', fontWeight: '700', fontSize: 13, paddingHorizontal: 6, borderRadius: 10, overflow: 'hidden',
                      color: date === today ? colors.bg : colors.muted, backgroundColor: date === today ? colors.night : 'transparent',
                    }}>{Number(date.slice(8))}</Text>
                  )}
                  {texts?.map((t, k) => (
                    <View key={k}>
                      {t.label && <Text numberOfLines={1} style={{ color: colors.muted, fontSize: 11 }}>{t.label}</Text>}
                      <Text numberOfLines={lines} style={{ color: colors.text, fontSize: 13, lineHeight: 18 }}>{t.text}</Text>
                    </View>
                  ))}
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>

      <Panel visible={open !== null} onClose={() => setOpen(null)} maxWidth={720}>
        <Text style={{ color: colors.night, fontWeight: '700', fontSize: 18 }}>{icon} {open && dayLabel(open)}</Text>
        <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ gap: space.md }}>
          {(open ? days.get(open) ?? [] : []).map((t, k) => (
            <View key={k} style={{ gap: 2 }}>
              {t.label && <Muted>{t.label}</Muted>}
              <Text selectable style={{ color: colors.text, fontSize: 16, lineHeight: 24 }}>{t.text}</Text>
            </View>
          ))}
        </ScrollView>
        <Button title="Close" color={colors.chip} textColor={colors.text} onPress={() => setOpen(null)} />
      </Panel>

      <Panel visible={picking} onClose={() => setPicking(false)}>
        <Text style={{ color: colors.text, fontSize: 20, fontWeight: '700' }}>Pick a month</Text>
        {months.length === 0 ? <Muted>Nothing written yet.</Muted> : (
          <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ gap: space.md }}>
            {[...new Set(months.map((m) => m.slice(0, 4)))].map((year) => (
              <View key={year} style={{ gap: space.sm }}>
                <Muted>{year}</Muted>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                  {months.filter((m) => m.startsWith(year)).reverse().map((m) => (
                    <Chip key={m} label={monthLabel(m).replace(/\s*\d{4}$/, '')} selected={m === month} onPress={() => { setMonth(m); setPicking(false); }} />
                  ))}
                </View>
              </View>
            ))}
          </ScrollView>
        )}
      </Panel>
    </View>
  );
}

/** The List / Month switch over the page (wide screens only). */
export function ViewSwitch({ mode, onChange }: { mode: 'list' | 'month'; onChange: (m: 'list' | 'month') => void }) {
  return (
    <View style={{ flexDirection: 'row', gap: space.sm, justifyContent: 'center' }}>
      <Chip label="☰ List" selected={mode === 'list'} onPress={() => onChange('list')} />
      <Chip label="▦ Month" selected={mode === 'month'} onPress={() => onChange('month')} />
    </View>
  );
}
