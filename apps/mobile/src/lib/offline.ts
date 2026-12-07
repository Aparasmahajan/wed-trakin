/**
 * Offline support.
 *  - Knows when the phone is offline (NetInfo → TanStack Query's onlineManager).
 *  - Changes made offline wait in an "outbox" saved on the phone, and are sent in
 *    order when the connection returns. Each carries an Idempotency-Key, so a change
 *    that was sent but whose answer got lost is never applied twice.
 *  - Money is never merged automatically: if someone else changed the same entry
 *    meanwhile (409), the change is kept as "needs review" for a person to decide.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { onlineManager } from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';
import { useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';
import { api, ApiError } from './api';
import { queryClient } from './query';

export const newId = () => Crypto.randomUUID();

// ── online / offline ────────────────────────────────────────────────────────
// On the web, TanStack's own window online/offline listener is the reliable one
if (Platform.OS !== 'web') {
  onlineManager.setEventListener((setOnline) =>
    NetInfo.addEventListener((s) => {
      // isInternetReachable is null while unknown: trust isConnected then
      setOnline(!!s.isConnected && s.isInternetReachable !== false);
    }),
  );
}
export const useOnline = () => useSyncExternalStore(onlineManager.subscribe.bind(onlineManager), () => onlineManager.isOnline(), () => true);

// ── the outbox ──────────────────────────────────────────────────────────────
export interface OutboxItem {
  /** Also the Idempotency-Key */
  id: string;
  weddingId: string;
  method: 'POST' | 'PATCH';
  path: string;
  body: unknown;
  /** What it is, for people: "Add “Halwai advance” to Catering" */
  label: string;
  kind: 'entry' | 'payment' | 'edit';
  /** For showing waiting entries in their section */
  sectionId?: string;
  entryId?: string;
  createdAt: string;
  status: 'waiting' | 'sending' | 'review';
  error?: string;
}

let userKey: string | null = null;
let items: OutboxItem[] = [];
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const save = () => (userKey ? AsyncStorage.setItem(userKey, JSON.stringify(items)) : Promise.resolve());
const set = (next: OutboxItem[]) => {
  items = next;
  emit();
  void save();
};

/** Each account has its own outbox on the phone. Called on login / app start. */
export async function loadOutbox(userId: string | null) {
  userKey = userId ? `shaadi.outbox.${userId}` : null;
  items = userKey ? (JSON.parse((await AsyncStorage.getItem(userKey)) ?? '[]') as OutboxItem[]).map((i) => (i.status === 'sending' ? { ...i, status: 'waiting' } : i)) : [];
  emit();
  void flush();
}

export const useOutbox = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => items,
    () => items,
  );

let flushing = false;
/** Sends waiting changes one by one, oldest first. Stops at the first connection problem. */
export async function flush() {
  if (flushing || !onlineManager.isOnline()) return;
  flushing = true;
  let sentAny = false;
  try {
    for (;;) {
      const next = items.find((i) => i.status === 'waiting');
      if (!next) break;
      set(items.map((i) => (i.id === next.id ? { ...i, status: 'sending' } : i)));
      try {
        await api(next.method, next.path, next.body, { 'idempotency-key': next.id });
        set(items.filter((i) => i.id !== next.id));
        sentAny = true;
      } catch (e) {
        const err = e as ApiError;
        if (err.status === 0 || err.status >= 500 || err.status === 401 || err.status === 429) {
          // Try again later, as is
          set(items.map((i) => (i.id === next.id ? { ...i, status: 'waiting' } : i)));
          break;
        }
        // Refused (conflict, no longer allowed, deleted meanwhile…): a person decides
        set(items.map((i) => (i.id === next.id ? { ...i, status: 'review', error: err.message } : i)));
      }
    }
  } finally {
    flushing = false;
    if (sentAny) void queryClient.invalidateQueries();
  }
}

onlineManager.subscribe((online) => {
  if (online) void flush();
});
AppState.addEventListener('change', (s) => {
  if (s === 'active') void flush();
});
setInterval(() => void flush(), 30_000);

/**
 * Sends a change now if possible; if the phone is offline (or the request can't get
 * through), keeps it in the outbox instead. Other errors are thrown as usual.
 */
export async function sendOrQueue<T>(item: Omit<OutboxItem, 'id' | 'createdAt' | 'status'> & { id?: string }): Promise<{ queued: true } | { queued: false; result: T }> {
  const full: OutboxItem = { ...item, id: item.id ?? newId(), createdAt: new Date().toISOString(), status: 'waiting' };
  // Something older is still waiting: keep the order
  if (onlineManager.isOnline() && !items.some((i) => i.status !== 'review')) {
    try {
      const result = await api<T>(full.method, full.path, full.body, { 'idempotency-key': full.id });
      return { queued: false, result };
    } catch (e) {
      if ((e as ApiError).status !== 0) throw e;
    }
  }
  set([...items, full]);
  void flush();
  return { queued: true };
}

/** "Needs review" → try again. A new key, because the old answer was a refusal. */
export function retry(id: string) {
  set(items.map((i) => (i.id === id ? { ...i, id: newId(), status: 'waiting', error: undefined } : i)));
  void flush();
}
export const discard = (id: string) => set(items.filter((i) => i.id !== id));
