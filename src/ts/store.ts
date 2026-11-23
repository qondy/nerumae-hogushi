import {
  collection, doc, onSnapshot, addDoc, updateDoc, deleteDoc, setDoc, serverTimestamp, writeBatch,
} from 'firebase/firestore';
import { db } from './firebase';
import { Item, ItemKind, Night, Settings } from './types';
import { DEFAULT_BEDTIME, MAX_TITLE } from './data';
import { TIME_RE } from './dates';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const int = (v: unknown, min: number, max: number): number =>
  (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : min);
const millis = (v: unknown): number =>
  (v && typeof (v as { toMillis?: unknown }).toMillis === 'function'
    ? (v as { toMillis: () => number }).toMillis() : Date.now());

type OnError = (err: Error) => void;

const userDoc = (uid: string, ...path: string[]) => doc(db, 'users', uid, ...path);
const itemsCol = (uid: string) => collection(db, 'users', uid, 'items');
const nightsCol = (uid: string) => collection(db, 'users', uid, 'nights');

// ============================================================
// 設定
// ============================================================
export function subscribeSettings(uid: string, onData: (s: Settings) => void, onError: OnError): () => void {
  return onSnapshot(userDoc(uid, 'settings', 'main'), (snap) => {
    const bedtime = snap.exists() ? str(snap.data().bedtime) : '';
    onData({ bedtime: TIME_RE.test(bedtime) ? bedtime : DEFAULT_BEDTIME });
  }, onError);
}

export function saveSettings(uid: string, s: Settings): Promise<void> {
  if (!TIME_RE.test(s.bedtime)) return Promise.reject(new Error('invalid bedtime'));
  return setDoc(userDoc(uid, 'settings', 'main'), { bedtime: s.bedtime, updatedAt: serverTimestamp() }, { merge: true });
}

// ============================================================
// 項目
// ============================================================
export interface ItemInput {
  kind: ItemKind;
  title: string;
  seconds: number;
  offsetMin: number;
}

function cleanInput(input: ItemInput): Omit<ItemInput, 'kind'> {
  return {
    title: input.title.trim().slice(0, MAX_TITLE),
    seconds: input.kind === 'care' ? int(input.seconds, 0, 3600) : 0,
    offsetMin: input.kind === 'prep' ? int(input.offsetMin, 0, 720) : 0,
  };
}

export function subscribeItems(uid: string, onData: (items: Item[]) => void, onError: OnError): () => void {
  return onSnapshot(itemsCol(uid), (snap) => {
    const items: Item[] = [];
    snap.forEach((d) => {
      const o = d.data();
      const kind: ItemKind = o.kind === 'prep' ? 'prep' : 'care';
      const title = str(o.title).slice(0, MAX_TITLE);
      if (!title) return;
      items.push({
        id: d.id,
        kind,
        title,
        seconds: kind === 'care' ? int(o.seconds, 0, 3600) : 0,
        offsetMin: kind === 'prep' ? int(o.offsetMin, 0, 720) : 0,
        order: typeof o.order === 'number' && Number.isFinite(o.order) ? o.order : 0,
        createdAt: millis(o.createdAt),
      });
    });
    items.sort((a, b) => a.order - b.order || a.createdAt - b.createdAt);
    onData(items);
  }, onError);
}

export async function createItem(uid: string, input: ItemInput, order: number): Promise<void> {
  const clean = cleanInput(input);
  if (!clean.title) throw new Error('empty title');
  await addDoc(itemsCol(uid), { kind: input.kind, ...clean, order, createdAt: serverTimestamp() });
}

export function updateItem(uid: string, id: string, input: ItemInput): Promise<void> {
  const clean = cleanInput(input);
  if (!clean.title) return Promise.reject(new Error('empty title'));
  return updateDoc(doc(itemsCol(uid), id), clean);
}

export function deleteItem(uid: string, id: string): Promise<void> {
  return deleteDoc(doc(itemsCol(uid), id));
}

/** 並び順をまとめて保存する */
export async function saveOrder(uid: string, ids: string[]): Promise<void> {
  const batch = writeBatch(db);
  ids.forEach((id, i) => batch.update(doc(itemsCol(uid), id), { order: i }));
  await batch.commit();
}

/** テンプレートの項目をまとめて追加する */
export async function addItems(uid: string, inputs: ItemInput[], startOrder: number): Promise<void> {
  const batch = writeBatch(db);
  inputs.forEach((input, i) => {
    const clean = cleanInput(input);
    if (!clean.title) return;
    batch.set(doc(itemsCol(uid)), { kind: input.kind, ...clean, order: startOrder + i, createdAt: serverTimestamp() });
  });
  await batch.commit();
}

// ============================================================
// 夜の記録
// ============================================================
export function emptyNight(key: string): Night {
  return { key, done: {}, complete: false, careDone: 0, careTotal: 0, onset: 0, wake: 0 };
}

export function subscribeNights(uid: string, onData: (nights: Night[]) => void, onError: OnError): () => void {
  return onSnapshot(nightsCol(uid), (snap) => {
    const nights: Night[] = [];
    snap.forEach((d) => {
      if (!DATE_RE.test(d.id)) return;
      const o = d.data();
      const done: Record<string, true> = {};
      if (o.done && typeof o.done === 'object') {
        for (const [k, v] of Object.entries(o.done as Record<string, unknown>)) {
          if (v === true && ID_RE.test(k)) done[k] = true;
        }
      }
      nights.push({
        key: d.id,
        done,
        complete: o.complete === true,
        careDone: int(o.careDone, 0, 999),
        careTotal: int(o.careTotal, 0, 999),
        onset: int(o.onset, 0, 5),
        wake: int(o.wake, 0, 5),
      });
    });
    nights.sort((a, b) => (a.key < b.key ? -1 : 1));
    onData(nights);
  }, onError);
}

export function saveNight(uid: string, n: Night): Promise<void> {
  if (!DATE_RE.test(n.key)) return Promise.reject(new Error('invalid key'));
  const done: Record<string, true> = {};
  Object.keys(n.done).filter((k) => ID_RE.test(k)).slice(0, 100).forEach((k) => { done[k] = true; });
  return setDoc(doc(nightsCol(uid), n.key), {
    done,
    complete: n.complete,
    careDone: int(n.careDone, 0, 999),
    careTotal: int(n.careTotal, 0, 999),
    onset: int(n.onset, 0, 5),
    wake: int(n.wake, 0, 5),
    updatedAt: serverTimestamp(),
  });
}
