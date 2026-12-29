/* Saved runs and your own templates, kept in this browser only. */
import { RUN_VERSION } from '../core/sim';
import type { OwnModel, Run, Setup } from '../core/types';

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

/** A small value kept in this browser, or for this visit only when the browser refuses. */
function shelf<T>(key: string, empty: T) {
  let now: T | undefined;
  return {
    get: (): T => { if (now === undefined) try { now = JSON.parse(localStorage.getItem(key) ?? 'null') ?? empty; } catch { now = empty; } return now!; },
    set: (v: T) => { now = v; try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* kept for this visit only */ } },
  };
}
export const { get: myTemplates, set: setMyTemplates } = shelf<Template[]>('self-driving-lab/templates', []);
export const { get: myModels, set: setMyModels } = shelf<OwnModel[]>('self-driving-lab/models', []);
/** Code that was typed but not saved yet, by model. */
export const { get: drafts, set: setDrafts } = shelf<Record<string, { name: string; code: string }>>('self-driving-lab/drafts', {});
/** Give a setup the newest code of the own models it uses. Models that were deleted keep the code they came with. */
export function withOwn(setup: Setup): Setup {
  const { own: before, ...rest } = setup, own: Record<string, OwnModel> = {}, options = { ...setup.options };
  for (const id of [...setup.seeing, setup.deciding]) {
    const m = myModels().find(q => q.id === id) ?? before?.[id];
    if (!m) continue;
    own[id] = m;
    if (options[id]) options[id] = Object.fromEntries(Object.entries(options[id]).filter(([k, v]) => m.options.some(o => o.key === k && v >= o.min && v <= o.max)));
  }
  return { ...rest, options, ...(Object.keys(own).length && { own }) };
}
