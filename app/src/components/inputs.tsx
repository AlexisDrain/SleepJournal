import { useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import type { RoutineItem, RoutinePhase, RoutineValue, Tag } from '@/lib/types';
import { colors, space } from '@/lib/theme';
import { EMPTY_NOTE, isTicked, tickedValue, typedNumber, typedText } from '@/lib/routineTick';
import { addDays, formatDuration, nightLabel, shortDate } from '@/lib/time';
import { SwipeRow } from './SwipeRow';
import { pickedOnNight, TimePicker } from './TimeField';
import { Chip, Input, Muted, styles, TEXT_MAX } from './ui';

/**
 * "‹  Friday night → Saturday morning  ›". Arrows step a night at a time, tapping the date opens the
 * calendar, and "Today" (shown when you're looking at another night) jumps back to what's due now.
 */
export function NightSwitcher({ nightOf, onChange, onOpenCalendar, onToday, arrows = true }: {
  nightOf: string;
  onChange: (n: string) => void;
  onOpenCalendar: () => void;
  onToday: (() => void) | null;
  /** The ‹ › previous/next night arrows. Off while questions are asked one at a time, where they read as Back/Next. */
  arrows?: boolean;
}) {
  const arrow = (days: number, glyph: string, label: string) => (
    <Pressable onPress={() => onChange(addDays(nightOf, days))} hitSlop={12} style={{ padding: space.sm }} accessibilityLabel={label}>
      <Text style={{ color: colors.muted, fontSize: 24 }}>{glyph}</Text>
    </Pressable>
  );
  return (
    <View style={{ marginBottom: space.lg, gap: space.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: arrows ? 'space-between' : 'center' }}>
        {arrows && arrow(-1, '‹', 'Previous night')}
        <Pressable onPress={onOpenCalendar} style={{ alignItems: 'center', flex: 1 }} accessibilityRole="button" accessibilityLabel="Choose a night from the calendar">
          {/* Long ("Wednesday night → Thursday morning"): on a phone it shrinks to stay on one line; in a browser it may wrap. */}
          <Text style={{ color: colors.text, fontSize: 20, fontWeight: '700', textAlign: 'center' }}
            adjustsFontSizeToFit minimumFontScale={0.7} numberOfLines={Platform.OS === 'web' ? undefined : 1}>
            {nightLabel(nightOf)}
          </Text>
          <Muted>{shortDate(nightOf)}  ▾</Muted>
        </Pressable>
        {arrows && arrow(1, '›', 'Next night')}
      </View>
      {onToday && (
        <View style={{ alignItems: 'center' }}>
          <Chip label="↩ Today" onPress={onToday} />
        </View>
      )}
    </View>
  );
}

export const RESTED_LABELS = ['Exhausted', 'Tired', 'Okay', 'Rested', 'Great'];

/** One 1-5 scale for "how did you sleep / how rested are you". */
/** Tapping the chosen number again clears it (value null = nothing chosen). */
export function RestedScale({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', gap: space.xs }}>
        {RESTED_LABELS.map((label, i) => {
          const n = i + 1;
          const selected = n === value;
          return (
            <Pressable key={n} onPress={() => onChange(selected ? null : n)} accessibilityLabel={label}
              accessibilityState={{ selected }}
              style={{
                flex: 1, alignItems: 'center', paddingVertical: space.md, borderRadius: 10,
                backgroundColor: selected ? colors.morning : colors.chip,
                borderWidth: 1, borderColor: selected ? colors.morning : colors.cardBorder,
              }}>
              <Text style={{ fontSize: 18, fontWeight: '700', color: selected ? colors.bg : colors.text }}>{n}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Muted>Exhausted</Muted>
        <Text style={{ color: colors.morning, fontWeight: '600' }}>{value === null ? '' : RESTED_LABELS[value - 1]}</Text>
        <Muted>Well rested</Muted>
      </View>
    </View>
  );
}

const LATENCY_OPTIONS = [15, 30, 45, 60, 90, 120, 180];

const LONG_DEFAULT = 240; // what "3h+" starts at
const LONG_MAX = 12 * 60;

/** Preset durations, plus "3h+" for rough nights with a − / + to say how long. */
export function LatencyPicker({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  const long = value !== null && value > 180;
  const step = (delta: number) => value !== null && onChange(Math.min(LONG_MAX, Math.max(210, value + delta)));
  return (
    <View style={{ gap: space.sm }}>
      <View style={styles.chips}>
        {LATENCY_OPTIONS.map((m) => (
          <Chip key={m} label={m < 60 ? `${m}m` : `${m / 60}h`} selected={value === m} color={colors.morning}
            onPress={() => onChange(value === m ? null : m)} />
        ))}
        <Chip label="3h+" selected={long} color={colors.morning} onPress={() => onChange(long ? null : LONG_DEFAULT)} />
      </View>
      {long && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.lg }}>
          <Chip label="  −  " onPress={() => step(-30)} />
          {/* A fixed width, so "3h 30m" → "4h" doesn't move the + button from under your finger. */}
          <Text style={{ color: colors.morning, fontSize: 17, fontWeight: '600', width: 84, textAlign: 'center' }}>{formatDuration(value)}</Text>
          <Chip label="  +  " onPress={() => step(30)} />
        </View>
      )}
    </View>
  );
}

/** Toggle existing tags, or type a new one. */
export function TagPicker({ all, selected, onChange }: { all: Tag[]; selected: string[]; onChange: (t: string[]) => void }) {
  const [draft, setDraft] = useState('');
  const names = [...new Set([...all.map((t) => t.name), ...selected])].sort();
  const toggle = (name: string) =>
    onChange(selected.includes(name) ? selected.filter((t) => t !== name) : [...selected, name]);
  const add = () => {
    const name = draft.trim().toLowerCase();
    if (name && !selected.includes(name)) onChange([...selected, name]);
    setDraft('');
  };
  return (
    <View style={{ gap: space.md }}>
      <View style={styles.chips}>
        {names.map((n) => (
          <Chip key={n} label={n} selected={selected.includes(n)} onPress={() => toggle(n)} color={colors.morning} />
        ))}
      </View>
      <Input placeholder="+ new tag" value={draft} onChangeText={setDraft} onSubmitEditing={add} returnKeyType="done" />
    </View>
  );
}

/**
 * The routine: one checklist where some items also record something.
 *   check  → just a checkbox
 *   time   → checking it stamps the current time, which you can then adjust
 *   number → checking it saves 0 and shows a number box
 *   text   → checking it saves "?" (an empty note) and shows a text box
 * (see routineTick)
 * Drag a row left to edit or hide the item itself.
 */
export function Routine({ items, values, onChange, nightOf, phase, accent, onEdit, onHide, starred }: {
  items: RoutineItem[];
  values: Record<string, RoutineValue>;
  onChange: (id: number, v: RoutineValue) => void;
  nightOf: string;
  /** Decides which calendar day a "time" item's clock time lands on (see timeOnNight). */
  phase: RoutinePhase;
  accent: string;
  onEdit: (item: RoutineItem) => void;
  onHide: (item: RoutineItem) => void;
  /** Items marked with a yellow star (by uid): the CBT-I questions Stats uses. */
  starred?: ReadonlySet<string>;
}) {
  if (!items.length) return <Muted>Nothing here yet. Add items in the Routines tab.</Muted>;

  return (
    <View>
      {items.map((item) => {
        const v = values[item.id] ?? null;
        const done = isTicked(v);
        const toggle = () => onChange(item.id, done ? null : tickedValue(item.kind, nightOf, phase));
        return (
          <SwipeRow key={item.id} onEdit={() => onEdit(item)} onHide={() => onHide(item)}>
            <View style={{ paddingVertical: space.sm, gap: space.sm }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                <Pressable onPress={toggle} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, flex: 1 }}>
                  <View style={{
                    width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: accent,
                    backgroundColor: done ? accent : 'transparent', alignItems: 'center', justifyContent: 'center',
                  }}>
                    {done && <Text style={{ color: colors.bg, fontWeight: '800' }}>✓</Text>}
                  </View>
                  <Text style={{ color: done ? colors.muted : colors.text, fontSize: 16, flexShrink: 1 }}>
                    {starred?.has(item.uid) && <Text style={{ color: colors.morning }}>★ </Text>}{item.label}
                  </Text>
                </Pressable>
                {/* Only a real time: an item changed to "time" can still hold notes or numbers from before. */}
                {item.kind === 'time' && typeof v === 'string' && !Number.isNaN(new Date(v).getTime()) && (
                  <TimePicker value={new Date(v)} accent={accent}
                    onChange={(d) => onChange(item.id, pickedOnNight(d, nightOf, phase))} />
                )}
                {item.kind === 'number' && done && (
                  <Input style={{ width: 80, textAlign: 'right', paddingVertical: 6 }} keyboardType="decimal-pad"
                    autoFocus={v === 0} value={v === 0 || v === null ? '' : String(v)} placeholder="0"
                    onChangeText={(t) => onChange(item.id, typedNumber(t, v))} />
                )}
              </View>
              {item.kind === 'text' && done && (
                // Wraps onto more lines as it grows (up to the box's most, then it scrolls), starting at one line.
                <Input multiline style={{ minHeight: 0 }} numberOfLines={Platform.OS === 'web' ? 1 : undefined} autoFocus={v === EMPTY_NOTE} value={typeof v === 'string' && v !== EMPTY_NOTE ? v : ''} placeholder={item.label} maxLength={TEXT_MAX}
                  onChangeText={(t) => onChange(item.id, typedText(t))} />
              )}
            </View>
          </SwipeRow>
        );
      })}
    </View>
  );
}
