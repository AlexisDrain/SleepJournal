// Dreams and Routine notes: read as a list, or (on wide screens) as a month calendar. Wide screens start on
// the calendar; a choice made with the List / Month switch is remembered on this device. Phones always show the list.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

export type ViewMode = 'list' | 'month';
const KEY = 'sleepjournal.readView.v1';

let mode: ViewMode = 'month';
const listeners = new Set<() => void>();
AsyncStorage.getItem(KEY).then((v) => {
  if (v === 'list' || v === 'month') { mode = v; listeners.forEach((l) => l()); }
}, () => {});

export function setViewMode(next: ViewMode) {
  mode = next;
  listeners.forEach((l) => l());
  AsyncStorage.setItem(KEY, next).catch(() => {});
}

export const useViewMode = () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => mode, () => mode);
