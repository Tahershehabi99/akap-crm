// board.js — companies in lanes by status; drag a card or use its Move menu (BUILD_SPEC 7.4).
import { h } from '../dom.js?v=25847e41b062';
import { BOARD_LANES, CLOSED_STATUSES, STATUSES, STATUS_HELP, companyStatus, customerSummary, nextTask, TIERS } from '../model.js?v=25847e41b062';
import * as O from '../ops.js?v=25847e41b062';
import { tierEl, customerCountsEl, dueEl, agoText, selectEl } from './common.js?v=25847e41b062';

const bf = { owner: '', tier: '', type: '', focus: '', salesOnly: true, showClosed: false, allTiersInNew: false };
const CAP = 50;

export function renderBoard(ctx) {
  const st = ctx.store, s = st.state, today = ctx.today();
  const lanes = bf.showClosed ? [...BOARD_LANES, ...CLOSED_STATUSES] : BOARD_LANES;
  const byLane = new Map(lanes.map((l) => [l, []]));
  for (const c of s.companies.values()) {
    if (c.placeholder) continue;
    if (bf.salesOnly && c.sales_target === false) continue;
    if (bf.owner && c.owner !== bf.owner) continue;
    if (bf.tier && c.tier !== bf.tier) continue;
    if (bf.type && c.type !== bf.type) continue;
    if (bf.focus && c.focus !== bf.focus) continue;
    const st2 = companyStatus(c, st.idx, today);
    if (byLane.has(st2)) byLane.get(st2).push(c);
  }
  const tierRank = (c) => ({ A: 0, B: 1, C: 2 }[c.tier] ?? 3);
  const sortCards = (a, b) => tierRank(a) - tierRank(b) || (st.idx.lastByCompany.get(b.id) || '').localeCompare(st.idx.lastByCompany.get(a.id) || '') || a.name.localeCompare(b.name);

  const move = (c, to) => {
    const ops = O.changeField(s, 'companies', c.id, 'status', to, st.user, new Date().toISOString());
    if (ops.length) { st.dispatch(ops, `${ctx.userName()}: moved ${c.name} to ${to}`); ctx.toast(`${c.name} moved to ${to}`); }
    else if (to === 'In conversation') ctx.toast(`${c.name} shows Gone cold because nobody has been in touch for 60 days. Log a conversation to bring it back.`);
    else ctx.rerender();
  };

  const card = (c) => {
    const t = nextTask(c.id, st.idx);
    const mv = selectEl(STATUSES, '', (v) => v && move(c, v), { label: `Move ${c.name}`, empty: 'Move to…' });
    const el = h('article', { class: 'card', draggable: 'true', dataset: { id: c.id } },
      h('div', { class: 'top' }, h('a', { href: `#/company/${c.id}` }, c.name), tierEl(c.tier, c.tier_source)),
      h('div', { class: 'meta' }, customerCountsEl(customerSummary(c.id, st.idx)),
        h('span', null, `Last contact ${agoText(st.idx.lastByCompany.get(c.id), today)}`),
        t ? h('span', null, t.title, ' ', dueEl(t.due, today)) : null),
      mv);
    el.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/plain', c.id); e.dataTransfer.effectAllowed = 'move'; });
    return el;
  };

  const laneEl = (name) => {
    let cards = byLane.get(name).sort(sortCards);
    let hiddenNote = null;
    if (name === 'Not contacted' && !bf.allTiersInNew && !bf.tier) {
      const ab = cards.filter((c) => c.tier === 'A' || c.tier === 'B');
      if (ab.length < cards.length) hiddenNote = `${cards.length - ab.length} tier C or untiered not shown.`;
      cards = ab;
    }
    const total = cards.length;
    const shown = cards.slice(0, CAP);
    const lane = h('section', { class: 'lane', 'aria-label': name },
      h('h2', null, name, h('span', { class: 'count' }, String(total))),
      h('p', { class: 'explain' }, STATUS_HELP[name]),
      shown.map(card),
      total > CAP ? h('p', { class: 'rest' }, `${total - CAP} more not shown. Use filters or the Companies page.`) : null,
      hiddenNote ? h('p', { class: 'rest' }, hiddenNote) : null);
    lane.addEventListener('dragover', (e) => { e.preventDefault(); lane.classList.add('drop'); });
    lane.addEventListener('dragleave', () => lane.classList.remove('drop'));
    lane.addEventListener('drop', (e) => {
      e.preventDefault();
      lane.classList.remove('drop');
      const c = s.companies.get(e.dataTransfer.getData('text/plain'));
      if (c) move(c, name);
    });
    return lane;
  };

  const set = (k) => (v) => { bf[k] = v; ctx.rerender(); };
  const toggle = (k, label) => {
    const cb = h('input', { type: 'checkbox', checked: bf[k] });
    cb.addEventListener('change', () => { bf[k] = cb.checked; ctx.rerender(); });
    return h('label', { class: 'check' }, cb, label);
  };
  return h('div', null,
    h('div', { class: 'page-head' }, h('div', null, h('h1', null, 'Board'),
      h('p', { class: 'explain' }, 'Companies by relationship status. Drag a card to another lane, or use its Move menu. Each move is recorded on the company.'))),
    h('div', { class: 'filters' },
      selectEl((s.meta.users || []).map((u) => [u.key, u.name]), bf.owner, set('owner'), { label: 'Owner', empty: 'Any owner' }),
      selectEl(TIERS, bf.tier, set('tier'), { label: 'Tier', empty: 'Any tier' }),
      selectEl(s.meta.company_types || [], bf.type, set('type'), { label: 'Type', empty: 'Any type' }),
      selectEl(s.meta.focus || [], bf.focus, set('focus'), { label: 'Focus', empty: 'Any focus' }),
      toggle('salesOnly', 'Sales targets only'), toggle('allTiersInNew', 'All tiers in Not contacted'),
      toggle('showClosed', 'Show Not a fit and Do not contact')),
    h('div', { class: 'board' }, lanes.map(laneEl)));
}
