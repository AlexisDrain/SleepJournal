// Stats: the essentials of your sleep for a period: averages, a chart of hours asleep, the most
// used tags, and night by night the times, tags and notes. Exportable on its own.
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, FlatList, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { CbtiPanel } from '@/components/CbtiPanel';
import { Panel } from '@/components/Panel';
import { SETTLE_MS, SideScroll } from '@/components/PhoneTabs';
import { Button, Card, Chip, ErrorBox, Muted, styles } from '@/components/ui';
import { exportStats } from '@/db/csv';
import { store } from '@/db/store';
import { onPulled } from '@/db/sync';
import { useHoursMethod } from '@/lib/advanced';
import { useHour24 } from '@/lib/clockFormat';
import { useThemeName } from '@/lib/displayMode';
import { cbtiShown, NO_SOURCES, resolveCbtiSources, withCbti, type CbtiSources, type StatsEntry } from '@/lib/cbti';
import { buildReportHtml, buildReportMarkdown, type ReportGroup } from '@/lib/report';
import { setReportDraft } from '@/lib/reportDraft';
import { formatAfterMidnight, formatAfterNoon, summarize } from '@/lib/stats';
import { colors, radius, space, tints } from '@/lib/theme';
import { loadHiddenStatsColumns, saveHiddenStatsColumns } from '@/lib/statsPrefs';
import { addDays, currentNight, dayLabel, formatClock, formatDuration } from '@/lib/time';
import { usePullToSync } from '@/lib/usePullToSync';
import { page, useWide, WIDE_PAGE, NARROW_PAGE } from '@/lib/useLayout';
import type { Entry, RoutineItem } from '@/lib/types';

const PERIODS: { label: string; nights: number | null }[] = [
  { label: '7 nights', nights: 7 },
  { label: '30 nights', nights: 30 },
  { label: '90 nights', nights: 90 },
  { label: '1 year', nights: 365 },
  { label: 'All', nights: null },
];
const CHART_NIGHTS = 60; // more bars than this get too thin to read
const CHART_HEIGHT = 120;
const ROW_BATCH = 100; // rows a phone draws at a time in the night-by-night table

export default function StatsScreen() {
  useThemeName(); // redraw when the display changes (dark / light)
  useHour24();
  const wide = useWide();
  const pullControl = usePullToSync();
  const hoursMethod = useHoursMethod();
  const [period, setPeriod] = useState(1);
  const [year, setYear] = useState<string | null>(null); // a calendar year instead of a period
  const [years, setYears] = useState<string[]>([]);
  const [entries, setEntries] = useState<Entry[]>([]); // newest first
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [reading, setReading] = useState<Reading | null>(null); // a note or tags opened in full
  const [hidden, setHidden] = useState<Set<string>>(new Set()); // columns switched off (saved on this device)
  useEffect(() => { loadHiddenStatsColumns().then(setHidden, () => {}); }, []);
  const toggle = (id: string) => {
    const next = new Set(hidden);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setHidden(next);
    saveHiddenStatsColumns(next).catch(() => {});
  };
  // CBT-I: the two Morning routine items that hold its questions (see cbti.ts).
  const [items, setItems] = useState<RoutineItem[]>([]);
  const [sources, setSources] = useState<CbtiSources>(NO_SOURCES);
  const [cbtiOpen, setCbtiOpen] = useState(false);
  const itemOf = (uid: string | null) => (uid ? items.find((i) => i.uid === uid) : undefined);
  const nightsWithCbti = withCbti(entries, items, sources);
  // The CBT-I questions under their own names (as in Routines, renamed or not) and marked ★, here and
  // in the report alike, so a therapist knows them at once; a little wider on phones for the longer
  // names. ("Woke in night" from a wake count imported from another diary stays as it is.)
  const cbtiItem = (id: string) => (id === 'wakes' ? itemOf(sources.wakes) : id === 'awake' ? itemOf(sources.awake) : undefined);
  const named = (c: Col): Col => {
    const item = cbtiItem(c.id);
    return item ? { ...c, label: item.label, cbti: true, width: Math.max(c.width, 140), flex: c.flex + 0.5 } : c;
  };
  const available = COLUMNS.filter((c) =>
    c.id === 'wakes' ? !!itemOf(sources.wakes) || entries.some((e) => e.wakeCount !== null)
      : c.id === 'awake' ? !!itemOf(sources.awake) : true).map(named);
  // The two CBT-I columns export as the routine items they come from.
  const exportsOf = (c: Col) =>
    c.id === 'wakes' && itemOf(sources.wakes) ? [`Morning: ${itemOf(sources.wakes)!.label}`]
      : c.id === 'awake' && itemOf(sources.awake) ? [`Morning: ${itemOf(sources.awake)!.label}`]
      : c.exports;
  const cols = available.filter((c) => !hidden.has(c.id)).map((c) => ({ ...c, exports: exportsOf(c) }));

  const nights = year ? null : PERIODS[period].nights;
  // A year: its nights from Jan 1 to Dec 31. A period: the last N nights up to tonight.
  const from = year ? `${year}-01-01` : nights === null ? undefined : addDays(currentNight(), -(nights - 1));
  const to = year ? `${year}-12-31` : undefined;
  const load = useCallback(async () => {
    setError(null);
    try {
      const [list, ys, its] = await Promise.all([store.listEntries({ from, to, limit: 100_000 }), store.years(), store.routine.list()]);
      setEntries(list);
      setItems(its);
      setSources(await resolveCbtiSources(its));
      setYears(ys);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [from, to, hoursMethod]);
  useEffect(() => void load(), [load]); // a phone can swipe to this page before it's focused
  useFocusEffect(useCallback(() => void load(), [load]));
  useEffect(() => onPulled(() => void load()), [load]);

  // The phone app keeps this page ready beside the others: the chart's bars and the table's rows are
  // left blank, at their full size, until you first arrive and the page has finished sliding in.
  const [drawn, setDrawn] = useState(Platform.OS === 'web' || wide);
  useFocusEffect(useCallback(() => {
    if (drawn) return;
    const t = setTimeout(() => setDrawn(true), SETTLE_MS + 50);
    return () => clearTimeout(t);
  }, [drawn]));

  const exportAs = async (format: 'csv' | 'xlsx') => {
    setExporting(true);
    try {
      await exportStats(format, { from, to }, cols.flatMap((c) => c.exports));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setExporting(false);
    }
  };

  // The report of what's shown (the period, the ticked columns), to hand to a therapist or a doctor:
  // the Report screen previews it and saves it as a PDF, an .html file or Markdown.
  const openReport = () => {
    const period = year ?? (nights ? `Last ${nights} nights` : 'All nights');
    const columns = cols.map((c) => ({ label: c.label, cbti: c.cbti, right: c.right, long: LONG_TEXT.has(c.id), group: COLUMN_GROUP[c.id], text: (e: StatsEntry) => c.cell(e).text }));
    const nightsShown = shown;
    setReportDraft({
      html: (layout, theme) => buildReportHtml(nightsShown, columns, period, new Date(), layout, theme),
      markdown: () => buildReportMarkdown(nightsShown, columns, period),
    });
    router.navigate('/report');
  };

  const s = summarize(nightsWithCbti);
  // The table runs oldest to newest, like the spreadsheet: the latest night is the bottom row.
  const shown = nightsWithCbti.filter((e) => e.hoursAsleep !== null || e.triedSleepAt || e.inBedAt || e.dayStartedAt || e.wokeAt || e.tags.length || e.bedtimeNote || e.morningNote || e.wakes !== null || e.awakeMin !== null).reverse();

  const header = (
    <View style={{ gap: space.md }}>
      {/* Dreams, Routine notes and Sheet belong to Stats. On phones this card is the way to them (the bottom bar
          has no room); wide screens also have them in the menu, and show them side by side. */}
      <Card title="More from your journal">
        <View style={wide ? { flexDirection: 'row', gap: space.md } : { gap: space.md }}>
          <View style={{ flex: wide ? 1 : undefined, gap: space.sm }}>
            <Button title="☁ Dreams" color={colors.chip} textColor={colors.text} onPress={() => router.navigate('/dreams')} />
            <Muted>Every dream you wrote down, to read back.</Muted>
          </View>
          <View style={{ flex: wide ? 1 : undefined, gap: space.sm }}>
            <Button title={'✎\uFE0E Routine notes'} color={colors.chip} textColor={colors.text} onPress={() => router.navigate('/notes')} />
            <Muted>What you wrote in your routine's notes, day by day.</Muted>
          </View>
          <View style={{ flex: wide ? 1 : undefined, gap: space.sm }}>
            <Button title="▦ Sheet" color={colors.chip} textColor={colors.text} onPress={() => router.navigate('/sheet')} />
            <Muted>The whole journal as a spreadsheet.</Muted>
          </View>
        </View>
      </Card>
      {/* The printable report, right under the card, above the nights it's made from. */}
      {/* Phones: across the width. Wide screens: a normal-sized button with its line beside it. */}
      <View style={wide ? { flexDirection: 'row', alignItems: 'center', gap: space.lg } : { gap: space.sm }}>
        <View style={wide ? { width: 240 } : undefined}>
          <Button title="Go to printable report" onPress={openReport} />
        </View>
        <View style={wide ? { flex: 1 } : undefined}>
          <Muted>Your averages, the chart and the night-by-night table below, for the nights chosen here: see it, then save it as a PDF, a web page (.html) or Markdown (.md) to share (with a therapist, say). Dreams stay out.</Muted>
        </View>
      </View>
      <View style={[styles.chips, { justifyContent: 'center' }]}>
        {PERIODS.map((p, i) => <Chip key={p.label} label={p.label} selected={!year && i === period} onPress={() => { setYear(null); setPeriod(i); }} />)}
      </View>
      {/* One button per year with nights, to look back at a whole year on its own. */}
      {years.length > 1 && (
        <View style={[styles.chips, { justifyContent: 'center' }]}>
          {years.map((y) => <Chip key={y} label={y} selected={year === y} color={colors.morning} onPress={() => setYear(y)} />)}
        </View>
      )}
      {error && <ErrorBox message={error} onRetry={load} />}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
        <Tile label="Hours asleep" value={s.avgHours === null ? '—' : `${s.avgHours} h`} note="average" color={colors.success} />
        <Tile label="Tried to sleep" value={s.avgTriedMin === null ? '—' : formatAfterNoon(s.avgTriedMin)} note="average" color={colors.night} />
        <Tile label="Started day" value={s.avgStartedMin === null ? '—' : formatAfterMidnight(s.avgStartedMin)} note="average" color={colors.morning} />
        <Tile label="Nights" value={String(s.nights)} note={year ? `in ${year}` : nights ? `of the last ${nights}` : 'recorded'} color={colors.muted} />
      </View>

      <HoursChart entries={nightsWithCbti} average={s.avgHours} blank={!drawn} />

      {s.tags.length > 0 && (
        <Card title="Tags">
          <View style={styles.chips}>
            {s.tags.map((t) => <Chip key={t.name} label={`${t.name} ×${t.count}`} />)}
          </View>
        </Card>
      )}

      {/* On a phone the two buttons don't fit beside the heading: they wrap under it. */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.md }}>
        <Text style={[styles.cardTitle, { flexGrow: 1, flexBasis: 160 }]}>Night by night</Text>
        <Button title="Export .xlsx (recommended)" small busy={exporting} color={colors.chip} textColor={colors.text} onPress={() => exportAs('xlsx')} />
        <Button title="Export .csv" small busy={exporting} color={colors.chip} textColor={colors.text} onPress={() => exportAs('csv')} />
      </View>
      {/* Each column on or off: on screen and in the export alike. */}
      <View style={styles.chips}>
        {available.map((c) => (
          <Chip key={c.id} label={`${hidden.has(c.id) ? '☐' : '☑'} ${c.cbti ? '★ ' : ''}${c.label}`} selected={!hidden.has(c.id)} onPress={() => toggle(c.id)} />
        ))}
      </View>
      <Muted>Untick a column to hide it here and leave it out of the export and the report. The export has the nights shown.</Muted>
      <Text style={{ color: colors.muted, fontSize: 13 }}>
        Doing CBT-I (therapy for insomnia)?{' '}
        <Text style={{ color: colors.night, textDecorationLine: 'underline' }} accessibilityRole="button" onPress={() => setCbtiOpen(true)}>
          {cbtiShown(items, sources, 'wakes') || cbtiShown(items, sources, 'awake') ? 'Its questions' : 'Add its questions'}
        </Text>
      </Text>
      {shown.length > 0 && (wide ? <TableHeader cols={cols} /> : <SwipeTable entries={shown} cols={cols} onRead={setReading} blank={!drawn} />)}
    </View>
  );

  if (loading) return <View style={styles.screen}><ActivityIndicator color={colors.night} style={{ marginTop: space.xl }} /></View>;

  return (
    <View style={styles.screen}>
      <FlatList
        style={styles.screen}
        contentContainerStyle={[styles.scroll, page(wide ? WIDE_PAGE : NARROW_PAGE)]}
        refreshControl={pullControl}
        // Phones draw the whole table in the header (it scrolls sideways); wide screens list the rows.
        data={wide ? shown : []}
        keyExtractor={(e) => e.nightOf}
        // Wide, with nights: the table's header ends this part and its rows follow right under it.
        ListHeaderComponent={<View style={{ marginBottom: wide && shown.length ? 0 : space.md }}>{header}</View>}
        ListEmptyComponent={shown.length ? undefined : <Muted>{entries.length ? 'No times, tags or notes in this period yet.' : 'No nights in this period yet.'}</Muted>}
        renderItem={({ item, index }) => <NightRow e={item} cols={cols} odd={index % 2 === 1} last={index === shown.length - 1} onRead={setReading} />}
      />
      <CbtiPanel visible={cbtiOpen} onClose={() => setCbtiOpen(false)} onChanged={() => void load()} />
      <Panel visible={reading !== null} onClose={() => setReading(null)}>
        <Text style={{ color: colors.text, fontSize: 20, fontWeight: '700' }}>{reading?.title}</Text>
        <Muted>Night of {reading ? dayLabel(reading.nightOf) : ''}</Muted>
        <ScrollView style={{ flexGrow: 0, flexShrink: 1 }}>
          <Text selectable style={{ color: colors.text, fontSize: 16, lineHeight: 24 }}>{reading?.text}</Text>
        </ScrollView>
        <Button title="Close" small onPress={() => setReading(null)} color={colors.chip} textColor={colors.text} />
      </Panel>
    </View>
  );
}

function Tile({ label, value, note, color }: { label: string; value: string; note: string; color: string }) {
  return (
    <View style={{
      flexGrow: 1, flexBasis: '45%', backgroundColor: colors.card, borderRadius: radius, borderWidth: 1,
      borderColor: colors.cardBorder, borderLeftWidth: 3, borderLeftColor: color, padding: space.md, gap: 2,
    }}>
      <Text style={styles.cardTitle}>{label}</Text>
      <Text style={{ color: colors.text, fontSize: 24, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{value}</Text>
      <Muted>{note}</Muted>
    </View>
  );
}

/** One bar per night (oldest on the left), with a line at the average. */
function HoursChart({ entries, average, blank }: { entries: Entry[]; average: number | null; blank: boolean }) {
  const nights = entries.slice(0, CHART_NIGHTS).reverse();
  const hours = nights.map((e) => e.hoursAsleep);
  const known = hours.filter((h): h is number => h !== null && h > 0);
  if (known.length < 2) return null;
  const top = Math.max(10, Math.ceil(Math.max(...known)));
  const y = (h: number) => (Math.max(0, h) / top) * CHART_HEIGHT;
  return (
    <Card title={`Hours asleep${entries.length > CHART_NIGHTS ? ` · last ${CHART_NIGHTS} nights` : ''}`}>
      <View style={{ height: CHART_HEIGHT, flexDirection: 'row', alignItems: 'flex-end', gap: 2 }}>
        {!blank && hours.map((h, i) => (
          <View key={nights[i].nightOf} style={{
            flex: 1, height: h === null ? 2 : Math.max(2, y(h)), borderRadius: 2,
            backgroundColor: h === null ? colors.cardBorder : h < 0 ? colors.danger : colors.night,
          }} />
        ))}
        {average !== null && (
          <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: y(average), borderTopWidth: 1, borderColor: colors.success }} />
        )}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Muted>{dayLabel(nights[0].nightOf)}</Muted>
        {average !== null && <Text style={{ color: colors.success, fontSize: 12 }}>— average {average} h</Text>}
        <Muted>{dayLabel(nights[nights.length - 1].nightOf)}</Muted>
      </View>
      <Muted>Scale 0 to {top} h. A grey stub is a night without hours asleep; red means the times don't add up.</Muted>
    </Card>
  );
}

// ---------- the night-by-night table ----------
// Wide screens: columns share the width. Phones: columns keep a readable width and the table
// scrolls sideways, with ‹ › arrows showing there's more.

interface Col {
  id: string;
  label: string;
  /** Share of the width on wide screens. */
  flex: number;
  /** Width on phones (px). */
  width: number;
  right?: boolean;
  /** A CBT-I question: marked ★ (see `named`). */
  cbti?: boolean;
  /** The export columns this one stands for. */
  exports: string[];
  cell: (e: StatsEntry) => { text: string; color?: string; bold?: boolean };
}

const NIGHT_COL = { flex: 1.3, width: 104 };
/**
 * Each column's color, on screen and in the report, as its fields are in the Google Sheet: general
 * green, bedtime blue, morning amber (notes cover both check-ins, so they're general).
 */
const COLUMN_GROUP: Record<string, ReportGroup> = {
  hours: 'other', bed: 'bedtime', tried: 'bedtime', latency: 'morning', wakes: 'morning', awake: 'morning',
  woke: 'morning', started: 'morning', tags: 'morning', notes: 'other',
};

const COLUMNS: Col[] = [
  { id: 'hours', label: 'Hours asleep', flex: 0.8, width: 70, right: true, exports: ['Hours asleep'],
    cell: (e) => ({ text: e.hoursAsleep === null ? '—' : String(e.hoursAsleep), bold: true,
      color: e.hoursAsleep === null ? colors.muted : e.hoursAsleep < 0 ? colors.danger : colors.success }) },
  { id: 'bed', label: 'Got in bed', flex: 1, width: 92, exports: ['In bed'],
    cell: (e) => ({ text: e.inBedAt ? formatClock(e.inBedAt) : '—' }) },
  { id: 'tried', label: 'Tried to sleep', flex: 1, width: 92, exports: ['Tried to sleep'],
    cell: (e) => { const t = e.triedSleepAt ?? e.inBedAt; return { text: t ? formatClock(t) : '—' }; } },
  { id: 'latency', label: 'To fall asleep', flex: 0.9, width: 92, exports: ['Minutes to fall asleep'],
    cell: (e) => ({ text: e.sleepLatencyMin === null ? '—' : formatDuration(e.sleepLatencyMin) }) },
  { id: 'wakes', label: 'Woke in night', flex: 0.8, width: 80, right: true, exports: ['Times woke up'],
    cell: (e) => ({ text: e.wakes === null ? '—' : String(e.wakes) }) },
  { id: 'awake', label: 'Awake in night', flex: 0.9, width: 92, exports: [],
    cell: (e) => ({ text: e.awakeMin === null ? '—' : formatDuration(e.awakeMin) }) },
  { id: 'woke', label: 'Woke up', flex: 1, width: 92, exports: ['Woke up'],
    cell: (e) => ({ text: e.wokeAt ? formatClock(e.wokeAt) : '—' }) },
  { id: 'started', label: 'Started day', flex: 1, width: 92, exports: ['Started day'],
    cell: (e) => { const t = e.dayStartedAt ?? e.wokeAt; return { text: t ? formatClock(t) : '—' }; } },
  { id: 'tags', label: 'Tags', flex: 1.4, width: 150, exports: ['Tags'],
    cell: (e) => ({ text: e.tags.join(', '), color: colors.muted }) },
  { id: 'notes', label: 'Notes', flex: 2.6, width: 260, exports: ['Bedtime note', 'Morning note'],
    cell: (e) => ({ text: [e.bedtimeNote, e.morningNote].filter(Boolean).join(' · ') }) },
];

// `color` is read when drawn, so it follows dark / light (a plain value would keep the color at launch).
const cellText = { get color() { return colors.text; }, fontSize: 14, lineHeight: 20 } as const;
const ROW_HEIGHT = cellText.lineHeight + space.sm * 2 + 1; // + 1: the border below it
const shortNight = (nightOf: string) => {
  const [y, m, d] = nightOf.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
};
/** Wide: share the width. Phone: a fixed width. */
const sized = (c: { flex: number; width: number }, fixed: boolean) => (fixed ? { width: c.width } : { flex: c.flex });

/** A cell's own box, in its column's color (as in the Sheet tab): the header's stronger, the rows' paler. */
const cellBox = (id: string, header: boolean) => ({
  backgroundColor: tints[COLUMN_GROUP[id] ?? 'other'][header ? 0 : 1],
  paddingHorizontal: space.sm, paddingVertical: space.sm, alignSelf: 'stretch' as const,
});

function HeaderRow({ cols, fixed }: { cols: Col[]; fixed: boolean }) {
  const h = (key: string, label: string, size: object, right?: boolean, cbti?: boolean) => (
    <View key={key} style={[size, cellBox(key, true)]}>
      <Text style={[styles.cardTitle, { fontSize: 11, color: colors.text, textAlign: right ? 'right' : 'left' }]}>
        {cbti && <Text style={{ color: colors.morning }}>★ </Text>}{label}
      </Text>
    </View>
  );
  return (
    <View style={{ flexDirection: 'row', borderTopLeftRadius: radius, borderTopRightRadius: radius, overflow: 'hidden' }}>
      {h('night', 'Night', sized(NIGHT_COL, fixed))}
      {cols.map((c) => h(c.id, c.label, sized(c, fixed), c.right, c.cbti))}
    </View>
  );
}

function TableHeader({ cols }: { cols: Col[] }) {
  return <View style={{ marginTop: space.sm }}><HeaderRow cols={cols} fixed={false} /></View>;
}

interface Reading { title: string; nightOf: string; text: string }
/** Columns that hold free text: shown on one line, tap to read in full (as in the Sheet tab). */
const LONG_TEXT = new Set(['tags', 'notes']);

function NightRow({ e, cols, odd, last, onRead, fixed = false }: {
  e: StatsEntry; cols: Col[]; odd: boolean; last: boolean; onRead: (r: Reading) => void; fixed?: boolean;
}) {
  return (
    <View style={{
      flexDirection: 'row', alignItems: 'flex-start',
      borderLeftWidth: 1, borderRightWidth: 1, borderBottomWidth: 1, borderColor: colors.cardBorder,
      ...(last ? { borderBottomLeftRadius: radius, borderBottomRightRadius: radius, overflow: 'hidden' as const } : null),
    }}>
      <View style={[sized(NIGHT_COL, fixed), cellBox('night', false)]}>
        <Text numberOfLines={1} style={[cellText, { fontWeight: '600' }]}>{shortNight(e.nightOf)}</Text>
      </View>
      {cols.map((c) => {
        const v = c.cell(e);
        if (LONG_TEXT.has(c.id) && v.text) {
          return (
            <Pressable key={c.id} style={[sized(c, fixed), cellBox(c.id, false)]} onPress={() => onRead({ title: c.label, nightOf: e.nightOf, text: v.text })}
              accessibilityRole="button" accessibilityLabel={`Read ${c.label}`}>
              <Text numberOfLines={1} style={[cellText, {
                textDecorationLine: 'underline', textDecorationColor: colors.muted, ...(v.color ? { color: v.color } : null),
              }]}>{v.text}</Text>
            </Pressable>
          );
        }
        return (
          <View key={c.id} style={[sized(c, fixed), cellBox(c.id, false)]}>
            <Text numberOfLines={1} style={[cellText, {
              textAlign: c.right ? 'right' : 'left', fontVariant: ['tabular-nums'],
              ...(v.color ? { color: v.color } : null), ...(v.bold ? { fontWeight: '700' as const } : null),
            }]}>{v.text}</Text>
          </View>
        );
      })}
    </View>
  );
}

/** Phones: the table at readable column widths, scrolling sideways, with arrows to the hidden columns. */
function SwipeTable({ entries, cols, onRead, blank }: { entries: StatsEntry[]; cols: Col[]; onRead: (r: Reading) => void; blank: boolean }) {
  // A phone draws every row of this table at once, so it shows them a batch at a time: a year or
  // more of nights would otherwise make the tab slow to open. The newest are at the bottom, so it
  // starts with the latest nights and adds earlier ones above them.
  const [limit, setLimit] = useState(ROW_BATCH);
  const rows = entries.slice(Math.max(0, entries.length - limit));
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const [x, setX] = useState(0);
  const [viewW, setViewW] = useState(0);
  const contentW = space.md * 2 + NIGHT_COL.width + cols.reduce((sum, c) => sum + c.width + space.md, 0) + 2;
  const more = { left: x > 8, right: viewW > 0 && x < contentW - viewW - 8 };
  const jump = (dir: 1 | -1) => {
    const next = Math.max(0, Math.min(contentW - viewW, x + dir * Math.max(120, viewW - 120)));
    scroller.current?.scrollTo({ x: next, animated: true });
    setX(next); // don't wait for the scroll event (browsers may skip it while animating)
  };
  return (
    <>
    {entries.length > limit && (
      <View style={{ marginTop: space.sm }}>
        <Button title={`Show ${Math.min(ROW_BATCH, entries.length - limit)} earlier nights (${entries.length - limit} left)`} small
          color={colors.chip} textColor={colors.text} onPress={() => setLimit(limit + ROW_BATCH)} />
      </View>
    )}
    <View style={{ marginTop: space.sm }} onLayout={(e) => setViewW(e.nativeEvent.layout.width)}>
      <SideScroll>
        <ScrollView ref={scroller} horizontal persistentScrollbar scrollEventThrottle={32}
          onScroll={(e) => setX(e.nativeEvent.contentOffset.x)}>
          <View style={{ width: contentW }}>
            <HeaderRow cols={cols} fixed />
            {blank ? <View style={{ height: rows.length * ROW_HEIGHT }} />
              : rows.map((e, i) => <NightRow key={e.nightOf} e={e} cols={cols} fixed odd={i % 2 === 1} last={i === rows.length - 1} onRead={onRead} />)}
          </View>
        </ScrollView>
      </SideScroll>
      {more.left && <Arrow side="left" onPress={() => jump(-1)} />}
      {more.right && <Arrow side="right" onPress={() => jump(1)} />}
    </View>
    </>
  );
}

function Arrow({ side, onPress }: { side: 'left' | 'right'; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={10} accessibilityRole="button"
      accessibilityLabel={side === 'right' ? 'Show more columns to the right' : 'Show columns to the left'}
      style={{
        position: 'absolute', top: 2, [side]: 4, width: 34, height: 34, borderRadius: 17,
        alignItems: 'center', justifyContent: 'center', backgroundColor: colors.night, opacity: 0.95,
        boxShadow: '0 2px 6px rgba(0, 0, 0, 0.4)', elevation: 6,
      }}>
      <Text style={{ color: colors.bg, fontSize: 20, fontWeight: '800', marginTop: -2 }}>{side === 'right' ? '›' : '‹'}</Text>
    </Pressable>
  );
}
