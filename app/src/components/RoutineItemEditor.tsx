import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { KEEP_TICK, store } from '@/db/store';
import { requestSync } from '@/db/sync';
import { resolveCbtiSources } from '@/lib/cbti';
import type { RoutineItem, RoutinePhase } from '@/lib/types';
import { colors, space } from '@/lib/theme';
import { Panel } from './Panel';
import { Button, Chip, Input, Muted, styles } from './ui';

export const KIND_LABEL: Record<RoutineItem['kind'], string> = {
  check: 'nothing',
  time: '⏱ time',
  number: '# number',
  text: 'Aa note',
};
const ALL_KINDS = Object.keys(KIND_LABEL) as RoutineItem['kind'][];
const PHASE_COLOR: Record<RoutinePhase, string> = { get bedtime() { return colors.night; }, get morning() { return colors.morning; }, get anytime() { return colors.success; } };

/** Bottom sheet to rename a routine item, change what it records, move it, or hide it. */
export function RoutineItemEditor({ item, onClose, onSaved }: {
  item: RoutineItem | null; // null = closed
  onClose: () => void;
  onSaved: () => void;
}) {
  const [label, setLabel] = useState('');
  const [kind, setKind] = useState<RoutineItem['kind']>('check');
  const [phase, setPhase] = useState<RoutinePhase>('bedtime');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The type is fixed for the CBT-I questions (set up in Stats: Stats reads a number out of them),
  // and for any item with answers already: the old answers would show and sync as the new type
  // (a note read as a time, numbers turned into ticks in the Google Sheet), and could be lost.
  const [cbti, setCbti] = useState(false);
  const [answered, setAnswered] = useState(0);
  // Except "nothing" with answers: its ticks can become an empty note or a 0 (see KEEP_TICK).
  const kinds = !item || cbti ? [] : answered === 0 ? ALL_KINDS : item.kind === 'check' ? ALL_KINDS.filter((k) => k === 'check' || KEEP_TICK[k] !== undefined) : [];
  const locked = kinds.length === 0;

  useEffect(() => {
    if (!item) return;
    setCbti(false);
    setAnswered(0);
    store.routine.list().then(resolveCbtiSources).then((s) => setCbti(s.wakes === item.uid || s.awake === item.uid), () => {});
    store.routine.answeredNights(item.id).then(setAnswered, () => {});
    setLabel(item.label);
    setKind(item.kind);
    setPhase(item.phase);
    setError(null);
  }, [item]);

  const run = (patch: Partial<Pick<RoutineItem, 'label' | 'phase' | 'kind' | 'archived'>>) => async () => {
    if (!item) return;
    setBusy(true);
    try {
      await store.routine.update(item.id, patch);
      requestSync(); // the routine list syncs through the Google Sheet, if connected
      onSaved();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const accent = PHASE_COLOR[phase];
  return (
    <Panel visible={item !== null} onClose={onClose}>
          <Text style={{ color: colors.text, fontSize: 20, fontWeight: '700' }}>Edit routine item</Text>
          <Input value={label} onChangeText={setLabel} placeholder="Label" autoFocus={false} />
          <Muted>Checking it off also records:</Muted>
          {cbti ? (
            <Muted>
              {KIND_LABEL[kind]}. <Text style={{ color: colors.morning }}>★</Text> A CBT-I question from Stats, so it stays a number.
            </Muted>
          ) : locked ? (
            <Muted>
              {KIND_LABEL[kind]}. It has answers on {answered} {answered === 1 ? 'night' : 'nights'}, so it stays this way. To record
              something else, add a new item and hide this one: its answers are kept.
            </Muted>
          ) : (
            <View style={styles.chips}>
              {kinds.map((k) => (
                <Chip key={k} label={KIND_LABEL[k]} selected={kind === k} onPress={() => setKind(k)} color={accent} />
              ))}
            </View>
          )}
          <Muted>Part of:</Muted>
          <View style={styles.chips}>
            <Chip label="☾ bedtime" selected={phase === 'bedtime'} onPress={() => setPhase('bedtime')} color={colors.night} />
            <Chip label="☀ morning" selected={phase === 'morning'} onPress={() => setPhase('morning')} color={colors.morning} />
            <Chip label="✓ anytime" selected={phase === 'anytime'} onPress={() => setPhase('anytime')} color={colors.success} />
          </View>
          {item && kind !== item.kind && (
            answered > 0 ? (
              <View style={{ gap: space.xs }}>
                <Muted>Its {answered} past {answered === 1 ? 'tick stays' : 'ticks stay'} ticked{kind === 'text' ? ', with an empty note' : ', as 0'}.</Muted>
                {/* Once it has notes or numbers, its type is fixed: it can't go back to "nothing" or change again. */}
                <Text style={{ color: colors.morning }}>
                  ⚠ Changing the type of the Routine item can only be done once: after saving, it stays {KIND_LABEL[kind]} for good.
                </Text>
              </View>
            ) : <Muted>Past nights keep what they recorded before the change.</Muted>
          )}
          {error && <Text style={{ color: colors.danger }}>{error}</Text>}
          <Button title="Save" busy={busy} color={accent} disabled={!label.trim()}
            onPress={run({ label: label.trim(), kind: locked ? item?.kind : kind, phase })} />
          {/* Another way to change the order, besides dragging ≡ in the list. */}
          <View style={{ flexDirection: 'row', gap: space.md }}>
            {([[-1, '▲ Move up'], [1, '▼ Move down']] as const).map(([dir, title]) => (
              <View key={dir} style={{ flex: 1 }}>
                <Button title={title} small color={colors.chip} textColor={colors.text}
                  onPress={() => item && store.routine.move(item.id, dir).then(() => { requestSync(); onSaved(); }, (e) => setError((e as Error).message))} />
              </View>
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: space.md }}>
            <View style={{ flex: 1 }}>
              <Button title="Hide item" small color={colors.chip} textColor={colors.danger} onPress={run({ archived: true })} />
            </View>
            <View style={{ flex: 1 }}>
              <Button title="Cancel" small color={colors.chip} textColor={colors.text} onPress={onClose} />
            </View>
          </View>
    </Panel>
  );
}
