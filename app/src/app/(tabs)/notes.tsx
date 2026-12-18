// Routine notes: what you wrote in the routine's note items ("Work #1: …"), day by day, newest
// first, to read back like a log. Pick one item to read only its notes, or search by word.
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, ScrollView, Text, View } from 'react-native';
import { MonthView, ViewSwitch } from '@/components/MonthView';
import { Chip, ErrorBox, Input, Muted, styles } from '@/components/ui';
import { store } from '@/db/store';
import { onPulled } from '@/db/sync';
import { usePullToSync } from '@/lib/usePullToSync';
import { useThemeName } from '@/lib/displayMode';
import { noteItems, routineNotes, type DayNotes } from '@/lib/routineNotes';
import { colors, space } from '@/lib/theme';
import { dayLabel } from '@/lib/time';
import { NARROW_PAGE, page, useWide } from '@/lib/useLayout';
import { setViewMode, useViewMode } from '@/lib/viewMode';
import type { RoutineItem } from '@/lib/types';

export default function RoutineNotesScreen() {
  const pullControl = usePullToSync();
  useThemeName(); // redraw when the display changes (dark / light)
  const [days, setDays] = useState<DayNotes[]>([]);
  const [items, setItems] = useState<RoutineItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [only, setOnly] = useState<number | null>(null); // an item's id, or null for all of them
  const wide = useWide();
  const mode = useViewMode();

  const load = useCallback(async () => {
    setError(null);
    try {
      const [entries, all] = await Promise.all([store.listEntries({ limit: 100_000 }), store.routine.list()]);
      const found = routineNotes(entries, noteItems(all));
      setDays(found);
      // Only the items with something written, hidden ones included: their old notes are still worth reading.
      const used = new Set(found.flatMap((d) => d.notes.map((n) => n.item.id)));
      setItems(noteItems(all).filter((i) => used.has(i.id)));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);
  useFocusEffect(useCallback(() => void load(), [load]));
  useEffect(() => onPulled(() => void load()), [load]);

  const words = query.trim().toLowerCase();
  const shown = useMemo(() => days
    .map((d) => ({ ...d, notes: d.notes.filter((n) => (only === null || n.item.id === only) && (!words || n.text.toLowerCase().includes(words))) }))
    .filter((d) => d.notes.length), [days, only, words]);
  const count = (list: DayNotes[]) => list.reduce((n, d) => n + d.notes.length, 0);

  if (loading) return <View style={styles.screen}><ActivityIndicator color={colors.night} style={{ marginTop: space.xl }} /></View>;

  const labels = only === null && items.length > 1;
  const header = (
        <View style={{ gap: space.md }}>
          {wide && <ViewSwitch mode={mode} onChange={setViewMode} />}
          {error && <ErrorBox message={error} onRetry={load} />}
          <Muted>
            {days.length === 0
              ? 'No notes yet. In the Routines tab, give an item the "Aa note" kind, and what you write in it on the Journal shows up here.'
              : `${count(shown)} note${count(shown) === 1 ? '' : 's'} on ${shown.length} day${shown.length === 1 ? '' : 's'}${words ? ` with “${query.trim()}”` : ''}.`}
          </Muted>
          {days.length > 0 && (
            <>
              {items.length > 1 && (
                <View style={styles.chips}>
                  <Chip label="All" selected={only === null} onPress={() => setOnly(null)} />
                  {items.map((i) => <Chip key={i.id} label={i.label} selected={only === i.id} onPress={() => setOnly(i.id)} />)}
                </View>
              )}
              <Input placeholder="Search your notes" value={query} onChangeText={setQuery} autoCorrect={false} />
            </>
          )}
        </View>
  );

  // Wide screens can read it as a month calendar, across the whole width.
  if (wide && mode === 'month') {
    const byDay = new Map(shown.map((d) => [d.date, d.notes.map((n) => ({ label: labels ? n.item.label : undefined, text: n.text }))]));
    return (
      <ScrollView style={styles.screen} contentContainerStyle={[styles.scroll, { gap: space.lg }]} refreshControl={pullControl} keyboardShouldPersistTaps="handled">
        <View style={page(NARROW_PAGE)}>{header}</View>
        <MonthView days={byDay} lines={3} icon="✎" />
      </ScrollView>
    );
  }

  return (
    <FlatList
      style={styles.screen}
      contentContainerStyle={[styles.scroll, page(NARROW_PAGE), { gap: space.md }]}
      data={shown}
      keyExtractor={(d) => d.date}
      keyboardShouldPersistTaps="handled"
      refreshControl={pullControl}
      ListHeaderComponent={header}
      renderItem={({ item }) => <DayCard day={item} labels={labels} />}
    />
  );
}

function DayCard({ day, labels }: { day: DayNotes; labels: boolean }) {
  return (
    <View style={[styles.card, { marginBottom: 0, gap: space.sm }]}>
      <Text style={{ color: colors.night, fontWeight: '700' }}>{dayLabel(day.date)}</Text>
      {day.notes.map((n) => (
        <View key={n.item.id} style={{ gap: 2 }}>
          {labels && <Muted>{n.item.label}</Muted>}
          <Text selectable style={{ color: colors.text, fontSize: 16, lineHeight: 24 }}>{n.text}</Text>
        </View>
      ))}
    </View>
  );
}
