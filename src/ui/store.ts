/* Saved runs and your own templates, kept in this browser only. */
import { RUN_VERSION } from '../core/sim';
import type { Run, Setup } from '../core/types';

export interface Template { id: string; name: string; about: string; scenario?: string; setup: Setup }

let kept = true;                         // false when the browser refuses storage
const memory = new Map<string, Run>();   // used instead when it does
const ask = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
let db: Promise<IDBDatabase> | null = null;
const open = () => (db ??= new Promise((ok, no) => {
  const r = indexedDB.open('self-driving-lab', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('runs', { keyPath: 'id' });
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); r.onblocked = () => no(new Error('Storage is blocked.'));
}));
async function runs<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>, otherwise: () => T): Promise<T> {
  if (kept) try { return await ask(work((await open()).transaction('runs', mode).objectStore('runs'))); } catch { kept = false; }
  return otherwise();
}
export const storageWorks = () => kept;
export const listRuns = async () => (await runs<Run[]>('readonly', s => s.getAll(), () => [...memory.values()])).filter(r => r.version === RUN_VERSION).sort((a, b) => b.created - a.created);
export async function saveRun(run: Run, name: string): Promise<Run> {
  const saved = { ...structuredClone(run), id: crypto.randomUUID?.() ?? String(Date.now()), name, created: Date.now() };
  await runs<unknown>('readwrite', s => s.put(saved) as IDBRequest<unknown>, () => memory.set(saved.id, saved));
  return saved;
}
export const deleteRun = (id: string) => runs<unknown>('readwrite', s => s.delete(id) as IDBRequest<unknown>, () => memory.delete(id));

const KEY = 'self-driving-lab/templates';
let mine: Template[] | null = null;
export function myTemplates(): Template[] {
  if (!mine) try { mine = JSON.parse(localStorage.getItem(KEY) ?? '[]'); } catch { mine = []; }
  return mine!;
}
export function setMyTemplates(list: Template[]) { mine = list; try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* kept for this visit only */ } }
