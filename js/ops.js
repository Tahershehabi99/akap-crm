// ops.js — every edit is a list of small operations that can be re-applied on top of
// someone else's newer save (ADR-011 point 2). Pure: no page, no network.
//
//   { t: 'add', e: 'interactions', r: {...record} }        add a record (skipped if the id exists)
//   { t: 'set', e: 'companies', id, f: 'status', v, by, at } change one field (later save wins)
//   { t: 'meta', f: 'topics', v }                           change a shared list in meta.json

import { advancedStatus, effectiveStatus } from './model.js?v=91c3f9f5f239';

export const ENTITIES = ['companies', 'people', 'interactions', 'tasks'];
const PREFIX = { companies: 'c_', people: 'p_', interactions: 'i_', tasks: 't_' };

export function newId(entity) {
  const chars = '0123456789abcdefghijklmnopqrstuvwxyz';
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return PREFIX[entity] + [...bytes].map((b) => chars[b % 36]).join('');
}

/** The data file an operation touches, so a save writes only what changed. */
export function fileFor(state, op) {
  if (op.t === 'meta') return 'data/meta.json';
  if (op.e === 'interactions') {
    const r = op.t === 'add' ? op.r : state.interactions.get(op.id);
    return `data/interactions/${(r && r.date ? r.date : '0000').slice(0, 4)}.json`;
  }
  return `data/${op.e}.json`;
}

export function applyOp(state, op) {
  if (op.t === 'add') {
    const map = state[op.e];
    if (!map.has(op.r.id)) map.set(op.r.id, { ...op.r });
  } else if (op.t === 'set') {
    const rec = state[op.e].get(op.id);
    if (rec) {
      rec[op.f] = op.v;
      rec.updated = op.at;
      rec.updated_by = op.by;
    }
  } else if (op.t === 'meta') {
    state.meta[op.f] = op.v;
  } else {
    throw new Error('Unknown operation ' + op.t);
  }
  return state;
}

export function applyOps(state, ops) {
  for (const op of ops) applyOp(state, op);
  return state;
}

/** "Update from email now": leaves a request in the data repository, which starts the email and Wix update. */
export function requestUpdate(user, at) {
  return [{ t: 'meta', f: 'update_request', v: { at, by: user } }];
}

// ---- actions: one user action = one list of ops = one save ---------------------------
function stamp(user, at) { return { created: at, updated: at, updated_by: user }; }
function set(e, id, f, v, user, at) { return { t: 'set', e, id, f, v, by: user, at }; }

function systemNote(companyId, personIds, summary, user, at, date) {
  return { t: 'add', e: 'interactions', r: {
    id: newId('interactions'), ...stamp(user, at), date, type: 'System', direction: null,
    company_id: companyId, person_ids: personIds, by: user, summary, topics: [], intel: false,
    link: null, source: 'manual' } };
}

/** Change status, tier or owner by hand, with a line in the timeline's Changes tab. */
export function changeField(state, entity, id, field, value, user, at) {
  const rec = state[entity].get(id);
  if (!rec || rec[field] === value) return [];
  const label = { status: 'Status', tier: 'Tier', owner: 'Owner', sales_target: 'Sales target' }[field];
  const ops = [set(entity, id, field, value, user, at)];
  if (field === 'tier') ops.push(set(entity, id, 'tier_source', value ? 'manual' : null, user, at));
  if (label) {
    const who = entity === 'people' ? `${rec.name || 'General contact'}: ` : '';
    const show = (v) => (v === true ? 'yes' : v === false ? 'no' : v || 'none');
    const companyId = entity === 'companies' ? id : rec.company_id;
    ops.push(systemNote(companyId, entity === 'people' ? [id] : [],
      `${who}${label} changed from ${show(rec[field])} to ${show(value)}.`, user, at, at.slice(0, 10)));
  }
  return ops;
}

/** Plain field edits (name, role, notes...). No timeline line. */
export function editFields(state, entity, id, changes, user, at) {
  const rec = state[entity].get(id);
  if (!rec) return [];
  return Object.entries(changes).filter(([f, v]) => rec[f] !== v).map(([f, v]) => set(entity, id, f, v, user, at));
}

/**
 * Log a conversation (BUILD_SPEC 7.9): the interaction, the automatic status advance on the
 * people named and the company, and an optional follow-up. All in one save.
 */
export function logConversation(state, idx, input, user, at, today) {
  const { companyId, personIds = [], type, date, direction = null, summary, topics = [], intel = false,
    link = null, followUp = null } = input;
  if (!companyId) throw new Error('Choose a company');
  if (!type) throw new Error('Choose a type');
  const ops = [{ t: 'add', e: 'interactions', r: {
    id: newId('interactions'), ...stamp(user, at), date, type,
    direction: type === 'Email' || type === 'Message' ? direction : null,
    company_id: companyId, person_ids: personIds, by: user, summary: summary || '', topics, intel: !!intel,
    link, source: 'manual' } }];

  const advance = (entity, rec, last) => {
    const shown = effectiveStatus(rec.status, last, today);
    const next = advancedStatus(shown, type, direction);
    if (next !== shown && next !== rec.status) {
      ops.push(set(entity, rec.id, 'status', next, user, at));
      const who = entity === 'people' ? `${rec.name || 'General contact'}: ` : '';
      ops.push(systemNote(entity === 'people' ? rec.company_id : rec.id, entity === 'people' ? [rec.id] : [],
        `${who}Status moved from ${shown} to ${next} after ${/^[AEIOU]/.test(type) ? 'an' : 'a'} ${type.toLowerCase()} was logged.`, user, at, date));
    }
  };
  for (const pid of personIds) {
    const p = state.people.get(pid);
    if (p) advance('people', p, idx.lastByPerson.get(pid));
  }
  const c = state.companies.get(companyId);
  if (c && !c.placeholder) advance('companies', c, idx.lastByCompany.get(companyId));

  if (followUp && followUp.title) {
    ops.push(...addTask({ title: followUp.title, due: followUp.due || null, companyId,
      personId: personIds.length === 1 ? personIds[0] : null, owner: followUp.owner || user,
      origin: 'interaction' }, user, at));
  }
  return ops;
}

export function addTask({ title, due = null, companyId, personId = null, owner, origin = 'manual' }, user, at) {
  if (!title || !title.trim()) throw new Error('Write what needs doing');
  return [{ t: 'add', e: 'tasks', r: { id: newId('tasks'), ...stamp(user, at), title: title.trim(), due,
    company_id: companyId, person_id: personId, owner: owner || user, status: 'open', done_at: null, origin } }];
}

export function completeTask(id, user, at) {
  return [set('tasks', id, 'status', 'done', user, at), set('tasks', id, 'done_at', at, user, at)];
}

export function addCompany(fields, user, at) {
  if (!fields.name || !fields.name.trim()) throw new Error('Write the company name');
  const id = newId('companies');
  return { id, ops: [{ t: 'add', e: 'companies', r: {
    id, ...stamp(user, at), name: fields.name.trim(), aka: [], type: fields.type || null, focus: fields.focus || null,
    country: fields.country || null, region: null, public_private: null, parent_group: null, website: fields.website || null,
    sources: ['Added in CRM'], notes: '', blog_note: null, comments: null, source_notes: null,
    status: 'Not contacted', tier: fields.tier || null, tier_source: fields.tier ? 'manual' : null,
    owner: fields.owner || user, sales_target: true, placeholder: false, legacy: {} } }] };
}

export function addPerson(fields, user, at) {
  if (!fields.companyId) throw new Error('Choose a company');
  if (!(fields.name || '').trim() && !(fields.email || '').trim()) throw new Error('Write a name or an email');
  const id = newId('people');
  const types = fields.relationshipTypes && fields.relationshipTypes.length ? fields.relationshipTypes : ['Prospect'];
  return { id, ops: [{ t: 'add', e: 'people', r: {
    id, ...stamp(user, at), company_id: fields.companyId, name: (fields.name || '').trim(), role: fields.role || null,
    email: (fields.email || '').trim() || null, other_emails: [], phone: fields.phone || null, linkedin: fields.linkedin || null,
    sources: ['Added in CRM'], source_notes: null, comments: null, verify: null, relationship_types: types,
    sales_target: !types.every((t) => t === 'Industry source'), status: 'Not contacted',
    customer: { status: 'None', plan: null, complimentary: false, term_end: null, raw: null },
    owner: fields.owner || user, keep_in_touch_days: fields.keepInTouchDays || null, campaigns: [], legacy: {} } }] };
}
