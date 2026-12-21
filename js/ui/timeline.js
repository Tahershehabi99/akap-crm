// timeline.js — one conversation or change, shown the same way on every page.
import { h } from '../dom.js?v=25847e41b062';
import { fmtDate, displayName, userName } from '../model.js?v=25847e41b062';

export function entryEl(ctx, i, { showCompany = false } = {}) {
  const s = ctx.store.state;
  const names = (i.person_ids || []).map((id) => s.people.get(id)).filter(Boolean);
  const co = s.companies.get(i.company_id);
  const body = h('p', { class: 'body' }, i.summary || (i.type === 'System' ? '' : 'No notes.'));
  const long = (i.summary || '').length > 420 || (i.summary || '').split('\n').length > 5;
  let toggle = null;
  if (long) {
    body.classList.add('clamped');
    toggle = h('button', { class: 'btn quiet small', type: 'button' }, 'Read all');
    toggle.addEventListener('click', () => {
      const open = body.classList.toggle('clamped');
      toggle.textContent = open ? 'Read all' : 'Show less';
    });
  }
  const dir = i.direction ? (i.direction === 'Inbound' ? 'from them' : 'from us') : null;
  return h('article', { class: ['entry', i.type === 'System' ? 'system' : null] },
    h('div', { class: 'head' },
      h('span', { class: 'type' }, i.type === 'System' ? 'Change' : i.type), dir ? h('span', null, dir) : null,
      h('span', null, fmtDate(i.date)),
      showCompany && co ? h('a', { href: `#/company/${co.id}` }, co.name) : null,
      names.length ? h('span', null, 'with ', ...names.flatMap((p, n) => [n ? ', ' : '', h('a', { href: `#/person/${p.id}` }, displayName(p))])) : null,
      h('span', null, `by ${userName(s, i.by)}`),
      (i.topics || []).map((t) => h('span', { class: 'badge' }, t)),
      i.intel ? h('span', { class: 'badge intel' }, 'Intelligence') : null,
      i.source === 'import' ? h('span', { class: 'badge' }, 'From the workbook') : null),
    body, toggle);
}

/** Tabs: All, Conversations, Changes. */
export function timelineEl(ctx, items, { emptyText }) {
  const box = h('div');
  let tab = 'All';
  const tabs = h('div', { class: 'tabs', role: 'tablist' });
  const draw = () => {
    tabs.replaceChildren(...['All', 'Conversations', 'Changes'].map((t) => h('button', { type: 'button', role: 'tab',
      'aria-selected': String(t === tab), onclick: () => { tab = t; draw(); } }, t)));
    const list = items.filter((i) => tab === 'All' || (tab === 'Changes' ? i.type === 'System' : i.type !== 'System'));
    box.replaceChildren(...(list.length ? list.map((i) => entryEl(ctx, i)) : [h('p', { class: 'empty' }, emptyText)]));
  };
  draw();
  return h('div', null, tabs, box);
}
