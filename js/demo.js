// demo.js — invented records for trying the app with no key (BUILD_SPEC 4.5). Nothing is saved.
// Demo dates are written relative to an anchor day and shifted so the demo always looks current.
import { daysBetween, addDays, todayISO } from './model.js?v=91c3f9f5f239';

const FILES = ['meta', 'companies', 'people', 'interactions', 'tasks'];
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

function shift(value, days) {
  if (typeof value === 'string') return DATE_ONLY.test(value) ? addDays(value, days) : value;
  if (Array.isArray(value)) return value.map((v) => shift(v, days));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = k === 'data_as_of' || k === 'demo_anchor' ? v : shift(v, days);
    return out;
  }
  return value;
}

export async function loadDemoSnapshot(today = todayISO()) {
  const parts = await Promise.all(FILES.map(async (f) => {
    const res = await fetch(`demo-data/${f}.json`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`Could not load demo data (${f})`);
    return res.json();
  }));
  const [meta, companies, people, interactions, tasks] = parts;
  const days = daysBetween(meta.demo_anchor, today);
  return { head: 'demo', meta, companies: shift(companies, days), people: shift(people, days),
    interactions: shift(interactions, days), tasks: shift(tasks, days), signals: [] };
}
