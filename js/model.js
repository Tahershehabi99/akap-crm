// model.js — the CRM's rules as pure functions. No page, no network: tested directly.
// Rules: ClaudeDocs/BUILD_SPEC.md sections 5.6 and 7.1; ADR-007, ADR-008, ADR-012.

export const COLD_AFTER_DAYS = 60;
export const RENEWAL_WINDOW_DAYS = 60;

export const STATUSES = ['Not contacted', 'Contacted', 'In conversation', 'Met', 'Gone cold', 'Not a fit', 'Do not contact'];
export const BOARD_LANES = ['Not contacted', 'Contacted', 'In conversation', 'Met', 'Gone cold'];
export const CLOSED_STATUSES = ['Not a fit', 'Do not contact'];
export const CUSTOMER_STATUSES = ['None', 'Sample', 'Subscriber', 'Lapsed'];
export const TIERS = ['A', 'B', 'C'];
export const INTERACTION_TYPES = ['Call', 'Meeting', 'Conference', 'Email', 'Message', 'Note'];
export const RELATIONSHIP_TYPES = ['Prospect', 'Customer', 'Industry source', 'Partner', 'Other'];

export const STATUS_HELP = {
  'Not contacted': 'Nobody at AKAP has been in touch yet.',
  'Contacted': 'We have written to them; no reply yet.',
  'In conversation': 'They have replied or spoken to us in the last 60 days.',
  'Met': 'We have had a call, meeting or conference chat.',
  'Gone cold': 'They replied once, but nothing for more than 60 days.',
  'Not a fit': 'Declined, or the wrong person or company.',
  'Do not contact': 'Asked not to be contacted. Never chased.',
};

// ---- dates (stored YYYY-MM-DD, shown dd/mm/yyyy) ----------------------------
export function todayISO(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function utc(iso) {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}
export function daysBetween(fromISO, toISO) {
  return Math.round((utc(toISO) - utc(fromISO)) / 86400000);
}
export function addDays(iso, n) {
  const t = new Date(utc(iso) + n * 86400000);
  return t.toISOString().slice(0, 10);
}
export function fmtDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}
export function fmtLongDate(iso) {
  const d = new Date(utc(iso));
  return d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
}

// ---- status rules -------------------------------------------------------------
/** What the interface shows: In conversation with no contact for over 60 days reads Gone cold. */
export function effectiveStatus(stored, lastContact, today) {
  if (stored === 'In conversation' && (!lastContact || daysBetween(lastContact, today) > COLD_AFTER_DAYS)) {
    return 'Gone cold';
  }
  return stored;
}

const ADVANCE_RANK = { 'Not contacted': 0, 'Contacted': 1, 'Gone cold': 2, 'In conversation': 3, 'Met': 4 };

/** Status after logging a conversation. Never moves backwards; never touches Not a fit / Do not contact. */
export function advancedStatus(current, type, direction) {
  if (!(current in ADVANCE_RANK)) return current;
  let target = null;
  if ((type === 'Email' || type === 'Message') && direction === 'Outbound') target = 'Contacted';
  else if (((type === 'Email' || type === 'Message') && direction === 'Inbound') || type === 'Call') target = 'In conversation';
  else if (type === 'Meeting' || type === 'Conference') target = 'Met';
  if (!target) return current;
  return ADVANCE_RANK[target] > ADVANCE_RANK[current] ? target : current;
}

// ---- indexes --------------------------------------------------------------------
/** Everything derived from the records in one pass. Rebuilt after each change. */
export function buildIndex(state) {
  const peopleByCompany = new Map();
  for (const p of state.people.values()) push(peopleByCompany, p.company_id, p);
  const interactionsByCompany = new Map();
  const interactionsByPerson = new Map();
  const lastByCompany = new Map();
  const lastByPerson = new Map();
  const sorted = [...state.interactions.values()].sort(byDateDesc);
  for (const i of sorted) {
    push(interactionsByCompany, i.company_id, i);
    for (const pid of i.person_ids || []) push(interactionsByPerson, pid, i);
    if (i.type === 'System') continue;
    if (!lastByCompany.has(i.company_id)) lastByCompany.set(i.company_id, i.date);
    for (const pid of i.person_ids || []) if (!lastByPerson.has(pid)) lastByPerson.set(pid, i.date);
  }
  const openTasksByCompany = new Map();
  const openTasksByPerson = new Map();
  for (const t of state.tasks.values()) {
    if (t.status !== 'open') continue;
    push(openTasksByCompany, t.company_id, t);
    if (t.person_id) push(openTasksByPerson, t.person_id, t);
  }
  for (const list of openTasksByCompany.values()) list.sort(byDue);
  return { peopleByCompany, interactionsByCompany, interactionsByPerson, lastByCompany, lastByPerson,
    openTasksByCompany, openTasksByPerson, sortedInteractions: sorted };
}
function push(map, key, v) {
  const a = map.get(key);
  if (a) a.push(v); else map.set(key, [v]);
}
export function byDateDesc(a, b) {
  return (b.date || '').localeCompare(a.date || '') || (b.created || '').localeCompare(a.created || '');
}
export function byDue(a, b) {
  if (a.due && b.due) return a.due.localeCompare(b.due);
  if (a.due) return -1;
  if (b.due) return 1;
  return (a.created || '').localeCompare(b.created || '');
}

export function companyStatus(c, idx, today) {
  if (c.placeholder) return null;
  return effectiveStatus(c.status, idx.lastByCompany.get(c.id), today);
}
export function personStatus(p, idx, today) {
  return effectiveStatus(p.status, idx.lastByPerson.get(p.id), today);
}
export function nextTask(companyId, idx) {
  return (idx.openTasksByCompany.get(companyId) || [])[0] || null;
}
export function customerSummary(companyId, idx) {
  const counts = { Subscriber: 0, Sample: 0, Lapsed: 0 };
  for (const p of idx.peopleByCompany.get(companyId) || []) {
    const s = p.customer && p.customer.status;
    if (s in counts) counts[s] += 1;
  }
  return counts;
}

// ---- Today page (BUILD_SPEC 7.1) ---------------------------------------------------
function mine(owner, who) { return !who || owner === who; }
function chaseable(p) { return p.sales_target !== false && p.status !== 'Do not contact' && p.status !== 'Not a fit'; }

/** Latest date the person raised a hand on the Wix site (sample, contact form, unfinished checkout). */
export function raisedHandDate(p) {
  const c = p.customer || {};
  const o = c.other || {};
  const dates = [c.sample_date, ...(o.forms || []).map((f) => f.date), ...(o.checkouts || []).map((x) => x.date)].filter(Boolean);
  if (c.status === 'Sample' && !dates.length) return '0000-00-00';
  return dates.sort().pop() || null;
}

export function todayLists(state, idx, today, who) {
  const tasks = [...state.tasks.values()].filter((t) => t.status === 'open' && mine(t.owner, who));
  const due = tasks.filter((t) => t.due && t.due <= today).sort(byDue);
  const undated = tasks.filter((t) => !t.due).sort(byDue);

  const noNextStep = [...state.companies.values()].filter((c) => {
    if (c.placeholder || c.sales_target === false || !mine(c.owner, who)) return false;
    const s = companyStatus(c, idx, today);
    if (s !== 'In conversation' && s !== 'Met') return false;
    return !(idx.openTasksByCompany.get(c.id) || []).some((t) => t.due);
  }).sort((a, b) => (idx.lastByCompany.get(b.id) || '').localeCompare(idx.lastByCompany.get(a.id) || ''));

  const people = [...state.people.values()].filter((p) => mine(p.owner, who));
  const last = (p) => idx.lastByPerson.get(p.id) || null;

  const renewals = people.filter((p) => p.customer && p.customer.status === 'Subscriber' && p.customer.term_end
    && daysBetween(today, p.customer.term_end) <= RENEWAL_WINDOW_DAYS)
    .sort((a, b) => a.customer.term_end.localeCompare(b.customer.term_end));

  const raisedHands = people.filter((p) => {
    const st = p.customer && p.customer.status;
    if (st === 'Subscriber' || st === 'Lapsed' || !chaseable(p)) return false;
    const d = raisedHandDate(p);
    if (!d) return false;
    const l = last(p);
    return !l || l < d;
  }).sort((a, b) => raisedHandDate(b).localeCompare(raisedHandDate(a)));

  const lapsed = people.filter((p) => p.customer && p.customer.status === 'Lapsed' && chaseable(p)
    && (!last(p) || (p.customer.ended && last(p) < p.customer.ended)))
    .sort((a, b) => (b.customer.ended || '').localeCompare(a.customer.ended || ''));

  const keepInTouch = people.filter((p) => p.keep_in_touch_days && p.status !== 'Do not contact'
    && (!last(p) || daysBetween(last(p), today) > p.keep_in_touch_days))
    .sort((a, b) => (last(a) || '').localeCompare(last(b) || ''));

  const recent = idx.sortedInteractions.filter((i) => i.type !== 'System').slice(0, 10);

  return { due, noNextStep, undated, renewals, raisedHands, lapsed, keepInTouch, recent };
}

// ---- the email and Wix update ------------------------------------------------------
export const UPDATE_LATE_MINUTES = 40;

/** Where the "Update from email now" request stands: idle, running, or late (asked for, but nothing came back). */
export function updateState(meta, nowISO) {
  const last = meta.last_run || null;
  const req = meta.update_request || null;
  if (!req || (last && last.at >= req.at)) return { kind: 'idle', last, req: null };
  const minutes = (Date.parse(nowISO) - Date.parse(req.at)) / 60000;
  return { kind: minutes > UPDATE_LATE_MINUTES ? 'late' : 'running', last, req };
}

/** What the last update did, in words. */
export function updateSummary(last) {
  const n = (k, one, many) => (last[k] ? `${last[k]} ${last[k] === 1 ? one : many}` : null);
  const parts = [n('conversations', 'conversation', 'conversations'), n('followups', 'new follow-up', 'new follow-ups'),
    n('closed', 'follow-up closed', 'follow-ups closed'), n('customers', 'customer change', 'customer changes'),
    n('people', 'new person', 'new people'), n('companies', 'new company', 'new companies')].filter(Boolean);
  return parts.length ? parts.join(', ') : 'nothing new';
}

// ---- search and filters ------------------------------------------------------------
export function norm(s) {
  return (s || '').toString().toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
}

export function search(state, q, limit = 8) {
  const n = norm(q).trim();
  if (n.length < 2) return { companies: [], people: [] };
  const score = (text) => {
    const t = norm(text);
    if (!t) return 0;
    if (t.startsWith(n)) return 3;
    if (t.includes(' ' + n)) return 2;
    return t.includes(n) ? 1 : 0;
  };
  const companies = [];
  for (const c of state.companies.values()) {
    const s = Math.max(score(c.name), ...(c.aka || []).map(score));
    if (s) companies.push([s, c]);
  }
  const people = [];
  for (const p of state.people.values()) {
    const s = Math.max(score(p.name), score(p.email), ...(p.other_emails || []).map(score));
    if (s) people.push([s, p]);
  }
  const top = (arr) => arr.sort((a, b) => b[0] - a[0] || (a[1].name || '').localeCompare(b[1].name || '')).slice(0, limit).map((x) => x[1]);
  return { companies: top(companies), people: top(people) };
}

export function filterCompanies(state, idx, f, today) {
  const q = norm(f.q || '').trim();
  return [...state.companies.values()].filter((c) => {
    if (q && !norm(c.name).includes(q) && !(c.aka || []).some((a) => norm(a).includes(q))) return false;
    if (f.type && c.type !== f.type) return false;
    if (f.focus && (f.focus === '(none)' ? c.focus : c.focus !== f.focus)) return false;
    if (f.country && c.country !== f.country) return false;
    if (f.tier && (f.tier === '(none)' ? c.tier : c.tier !== f.tier)) return false;
    if (f.status && companyStatus(c, idx, today) !== f.status) return false;
    if (f.owner && c.owner !== f.owner) return false;
    if (f.salesOnly && c.sales_target === false) return false;
    if (f.customers) {
      const s = customerSummary(c.id, idx);
      if (!(s.Subscriber + s.Sample + s.Lapsed)) return false;
    }
    return true;
  });
}

export function filterPeople(state, idx, f, today) {
  const q = norm(f.q || '').trim();
  return [...state.people.values()].filter((p) => {
    if (q && !norm(p.name).includes(q) && !norm(p.email).includes(q) && !norm(p.role).includes(q)) {
      const co = state.companies.get(p.company_id);
      if (!co || !norm(co.name).includes(q)) return false;
    }
    if (f.status && personStatus(p, idx, today) !== f.status) return false;
    if (f.customer && (p.customer ? p.customer.status : 'None') !== f.customer) return false;
    if (f.relType && !(p.relationship_types || []).includes(f.relType)) return false;
    if (f.owner && p.owner !== f.owner) return false;
    if (f.verify && !p.verify) return false;
    return true;
  });
}

export function filterInteractions(state, idx, f) {
  const q = norm(f.q || '').trim();
  return idx.sortedInteractions.filter((i) => {
    if (i.type === 'System') return false;
    if (f.intelOnly && !i.intel) return false;
    if (f.topic && !(i.topics || []).includes(f.topic)) return false;
    if (f.type && i.type !== f.type) return false;
    if (f.by && i.by !== f.by) return false;
    if (f.companyId && i.company_id !== f.companyId) return false;
    if (f.personId && !(i.person_ids || []).includes(f.personId)) return false;
    if (f.from && i.date < f.from) return false;
    if (f.to && i.date > f.to) return false;
    if (q && !norm(i.summary).includes(q)) return false;
    return true;
  });
}

export function displayName(p) {
  return p && p.name ? p.name : 'General contact';
}
/** Who is using the CRM: the person chosen in this browser, else the one the key's GitHub account belongs to.
 *  Two people may use keys from one GitHub account, so the account alone does not say who it is. */
export function signedInUser(users, login, chosen) {
  const owner = login && (users || []).find((u) => (u.github_login || '').toLowerCase() === String(login || '').toLowerCase());
  if (!owner) return null; // a key from an account the CRM does not know opens nothing, whatever was chosen
  return users.find((u) => u.key === chosen) || owner;
}

export function userName(state, key) {
  const u = (state.meta.users || []).find((x) => x.key === key);
  return u ? u.name : (key || '');
}
