// store.js — the records in memory, the queue of unsaved edits, and saving.
//
// A backend has: load() -> snapshot, commit({ops, message, files, base}) -> {ok, head} or {conflict: true}.
// Demo mode uses an in-memory backend; the GitHub backend arrives in build step 4.

import { applyOps, fileFor } from './ops.js?v=25847e41b062';
import { buildIndex } from './model.js?v=25847e41b062';

const QUEUE_KEY = 'akapcrm.unsaved';
const MAX_RETRIES = 3;

export function stateFromSnapshot(snap) {
  const toMap = (arr) => new Map((arr || []).map((r) => [r.id, r]));
  return {
    meta: structuredClone(snap.meta),
    companies: toMap(structuredClone(snap.companies)),
    people: toMap(structuredClone(snap.people)),
    interactions: toMap(structuredClone(snap.interactions)),
    tasks: toMap(structuredClone(snap.tasks)),
    signals: structuredClone(snap.signals || []),
  };
}

export function createStore(backend, { user, storage = globalThis.sessionStorage } = {}) {
  let snapshot = null;  // last saved state, as loaded
  let state = null;
  let idx = null;
  let queue = [];       // [{ops, message}] not yet saved
  let saving = false;
  let status = { kind: 'saved', reason: '' };
  const listeners = new Set();

  const emit = () => { for (const fn of listeners) fn(); };
  const persistQueue = () => {
    try { storage && storage.setItem(QUEUE_KEY, JSON.stringify(queue)); } catch { /* storage full or blocked */ }
  };
  let version = 0;      // goes up whenever the records change (not when only the save state changes)
  const rebuild = () => {
    state = stateFromSnapshot(snapshot);
    for (const b of queue) applyOps(state, b.ops);
    idx = buildIndex(state);
    version++;
  };

  async function load() {
    snapshot = await backend.load();
    try {
      const saved = storage && JSON.parse(storage.getItem(QUEUE_KEY) || '[]');
      if (Array.isArray(saved) && saved.length) queue = saved;
    } catch { queue = []; }
    rebuild();
    status = queue.length ? { kind: 'unsaved', reason: 'Edits from before a reload are waiting to be saved.' } : { kind: 'saved', reason: '' };
    emit();
    if (queue.length) save();
  }

  function dispatch(ops, message) {
    if (!ops || !ops.length) return;
    queue.push({ ops, message });
    persistQueue();
    applyOps(state, ops);
    idx = buildIndex(state);
    version++;
    status = { kind: 'saving', reason: '' };
    emit();
    save();
  }

  async function save() {
    if (saving || !queue.length) return;
    saving = true;
    status = { kind: 'saving', reason: '' };
    emit();
    try {
      for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
        const batch = queue.slice();
        const ops = batch.flatMap((b) => b.ops);
        // what the saved data will be: the last saved version plus exactly this batch
        const target = applyOps(stateFromSnapshot(snapshot), ops);
        const files = [...new Set(ops.map((op) => fileFor(target, op)))];
        const message = batch.map((b) => b.message).join('; ');
        const res = await backend.commit({ ops, message, files, state: target, base: snapshot.head });
        if (res.ok) {
          // the backend's new head becomes the base; keep anything queued while saving
          snapshot = res.snapshot || snapshotFrom(target, res.head);
          queue = queue.slice(batch.length);
          persistQueue();
          // no rebuild: what is on screen already equals the saved data plus anything still queued,
          // and redrawing would wipe text someone is typing
          status = queue.length ? { kind: 'saving', reason: '' } : { kind: 'saved', reason: '' };
          emit();
          if (!queue.length) return;
          attempt = -1; // more edits arrived while saving: save them too
          continue;
        }
        if (res.conflict) {
          // someone else saved first: take their version, re-apply ours, try again
          snapshot = await backend.load();
          rebuild();
          emit();
          continue;
        }
        throw new Error(res.reason || 'The save was refused.');
      }
      throw new Error('Someone else kept saving at the same moment. Try again.');
    } catch (e) {
      status = { kind: 'error', reason: e.message || String(e), code: e.code || null };
      emit();
    } finally {
      saving = false;
    }
  }

  /** Check for other people's changes (every 60 s while the tab is visible). Returns how many records changed. */
  async function refresh() {
    if (saving || !backend.headChanged) return 0;
    if (!(await backend.headChanged(snapshot.head))) return 0;
    const before = countRecords(snapshot);
    snapshot = await backend.load();
    rebuild();
    emit();
    return Math.abs(countRecords(snapshot) - before) || 1;
  }

  return {
    load, dispatch, save, refresh,
    get state() { return state; },
    get idx() { return idx; },
    get user() { return user; },
    get status() { return status; },
    get version() { return version; },
    get unsaved() { return queue.length; },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
}

function countRecords(s) {
  return ['companies', 'people', 'interactions', 'tasks'].reduce((n, k) => n + (s[k] || []).length, 0);
}

export function snapshotFrom(state, head) {
  return {
    head,
    meta: structuredClone(state.meta),
    companies: structuredClone([...state.companies.values()]),
    people: structuredClone([...state.people.values()]),
    interactions: structuredClone([...state.interactions.values()]),
    tasks: structuredClone([...state.tasks.values()]),
    signals: structuredClone(state.signals),
  };
}

/** Demo backend: loads invented data, keeps edits in memory only. */
export function memoryBackend(initial) {
  let current = { ...initial, head: 'demo-0' };
  let n = 0;
  return {
    async load() { return structuredClone(current); },
    async commit({ state, base }) {
      if (base !== current.head) return { conflict: true };
      current = snapshotFrom(state, `demo-${++n}`);
      return { ok: true, head: current.head, snapshot: structuredClone(current) };
    },
    async headChanged(head) { return head !== current.head; },
    // test hook: simulate the other user saving first
    _external(mutator) { const s = stateFromSnapshot(current); mutator(s); current = snapshotFrom(s, `demo-${++n}`); },
  };
}
