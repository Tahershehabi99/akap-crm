// common.js — the pieces every screen shares, so status, tier and customer look the same everywhere.
import { h } from '../dom.js?v=91c3f9f5f239';
import { daysBetween, fmtDate, displayName, STATUS_HELP } from '../model.js?v=91c3f9f5f239';

const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '');

export function statusEl(s) {
  if (!s) return h('span', { class: 'dim' }, '');
  return h('span', { class: ['status', 's-' + slug(s)], title: STATUS_HELP[s] || '' }, s);
}

export function tierEl(tier, source) {
  const t = tier || 'none';
  const title = tier ? `Tier ${tier}${source === 'suggested' ? ' (suggested at import)' : ''}` : 'No tier';
  return h('span', { class: ['tier', 't-' + t], title, 'aria-label': title }, tier || '–');
}

export function custEl(customer) {
  const s = customer && customer.status;
  if (!s || s === 'None') return null;
  const label = s === 'Subscriber' && customer.plan ? `Subscriber, ${customer.plan}` : s === 'Sample' ? 'Sample sign-up' : s;
  return h('span', { class: ['cust', 'c-' + slug(s)] }, label + (customer.complimentary ? ' (free)' : ''));
}

export function customerCountsEl(counts) {
  const parts = [];
  if (counts.Subscriber) parts.push(h('span', { class: 'cust c-subscriber' }, `${counts.Subscriber} subscriber${counts.Subscriber > 1 ? 's' : ''}`));
  if (counts.Sample) parts.push(h('span', { class: 'cust c-sample' }, `${counts.Sample} sample`));
  if (counts.Lapsed) parts.push(h('span', { class: 'cust c-lapsed' }, `${counts.Lapsed} lapsed`));
  return parts.length ? h('span', { class: 'chips' }, parts) : null;
}

/** A due date in words: overdue in deep red, today highlighted. */
export function dueEl(due, today) {
  if (!due) return h('span', { class: 'when' }, 'No date');
  const n = daysBetween(today, due);
  if (n < 0) return h('span', { class: 'when late' }, `${-n} day${n === -1 ? '' : 's'} overdue`);
  if (n === 0) return h('span', { class: 'when today' }, 'Today');
  if (n === 1) return h('span', { class: 'when' }, 'Tomorrow');
  return h('span', { class: 'when' }, fmtDate(due));
}

export function agoText(iso, today) {
  if (!iso) return 'never';
  const n = daysBetween(iso, today);
  if (n <= 0) return 'today';
  if (n === 1) return 'yesterday';
  if (n < 60) return `${n} days ago`;
  return fmtDate(iso);
}

export function companyLink(c) {
  return c ? h('a', { href: `#/company/${c.id}` }, c.name) : h('span', { class: 'dim' }, 'Unknown company');
}
export function personLink(p) {
  return p ? h('a', { href: `#/person/${p.id}` }, displayName(p)) : null;
}

export function panel({ title, count, explain, actions, body, id }) {
  return h('section', { class: 'panel', id, 'aria-label': title },
    h('div', { class: 'panel-head' }, h('h2', null, title),
      count !== undefined ? h('span', { class: 'count' }, String(count)) : null,
      h('span', { class: 'spacer' }), actions || null),
    explain ? h('p', { class: 'explain' }, explain) : null,
    body);
}

/** A short list with "Show all" (BUILD_SPEC 7.1: at most 10 rows). */
export function shortList(items, renderRow, { limit = 10, empty = 'Nothing here.' } = {}) {
  if (!items.length) return h('p', { class: 'empty' }, empty);
  const ul = h('ul', { class: 'rows' });
  const draw = (n) => { ul.replaceChildren(...items.slice(0, n).map(renderRow)); };
  draw(limit);
  if (items.length <= limit) return ul;
  const btn = h('button', { class: 'btn quiet small more', type: 'button' }, `Show all ${items.length}`);
  btn.addEventListener('click', () => {
    const all = btn.dataset.all !== '1';
    draw(all ? items.length : limit);
    btn.dataset.all = all ? '1' : '0';
    btn.textContent = all ? 'Show fewer' : `Show all ${items.length}`;
  });
  return h('div', null, ul, btn);
}

export function selectEl(options, value, onChange, { label, empty } = {}) {
  const sel = h('select', { 'aria-label': label || '' },
    empty !== undefined ? h('option', { value: '' }, empty) : null,
    options.map((o) => {
      const [v, text] = Array.isArray(o) ? o : [o, o];
      return h('option', { value: v, selected: String(v) === String(value ?? '') }, text);
    }));
  sel.addEventListener('change', () => onChange(sel.value));
  return sel;
}

/**
 * A sortable table. columns: [{key, label, sort(row) -> comparable, cell(row) -> node|string, class}]
 * Shows 200 rows at a time.
 */
export function dataTable({ columns, rows, sort, onSort, pageSize = 200, empty = 'Nothing matches these filters.' }) {
  if (!rows.length) return h('p', { class: 'empty' }, empty);
  const col = columns.find((c) => c.key === sort.key) || columns[0];
  const dir = sort.dir === 'desc' ? -1 : 1;
  const sorted = col.sort ? rows.slice().sort((a, b) => {
    const x = col.sort(a), y = col.sort(b);
    if (x === y) return 0;
    if (x === null || x === undefined || x === '') return 1;
    if (y === null || y === undefined || y === '') return -1;
    return (x < y ? -1 : 1) * dir;
  }) : rows;
  const tbody = h('tbody');
  let shown = 0;
  const more = h('button', { class: 'btn quiet small more', type: 'button' });
  const drawMore = () => {
    const next = sorted.slice(shown, shown + pageSize);
    for (const r of next) tbody.append(h('tr', null, columns.map((c) => h('td', { class: c.class || null }, c.cell(r)))));
    shown += next.length;
    more.hidden = shown >= sorted.length;
    more.textContent = `Show ${Math.min(pageSize, sorted.length - shown)} more`;
  };
  more.addEventListener('click', drawMore);
  drawMore();
  const head = h('tr', null, columns.map((c) => h('th', { scope: 'col' }, c.sort
    ? h('button', { type: 'button', 'aria-sort': c.key === sort.key ? (sort.dir === 'desc' ? 'descending' : 'ascending') : null,
      onclick: () => onSort({ key: c.key, dir: c.key === sort.key && sort.dir !== 'desc' ? 'desc' : 'asc' }) }, c.label)
    : c.label)));
  return h('div', null, h('div', { class: 'table-wrap' }, h('table', { class: 'list' }, h('thead', null, head), tbody)), more);
}

export function countText(n, total, noun) {
  const f = (x) => x.toLocaleString('en-GB');
  return n === total ? `${f(total)} ${noun}` : `${f(n)} of ${f(total)} ${noun}`;
}
