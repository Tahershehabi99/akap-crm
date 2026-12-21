// lists.js — the Companies and People tables (BUILD_SPEC 7.2, 7.3).
import { h } from '../dom.js?v=8eb0859dd4ad';
import { filterCompanies, filterPeople, companyStatus, personStatus, customerSummary, nextTask, displayName, userName,
  STATUSES, TIERS, CUSTOMER_STATUSES, RELATIONSHIP_TYPES } from '../model.js?v=8eb0859dd4ad';
import { statusEl, tierEl, custEl, customerCountsEl, dataTable, selectEl, countText, agoText, dueEl } from './common.js?v=8eb0859dd4ad';

const cf = { q: '', type: '', focus: '', country: '', tier: '', status: '', owner: '', salesOnly: false, customers: false };
let cSort = { key: 'name', dir: 'asc' };

export function renderCompanies(ctx) {
  const st = ctx.store, s = st.state, today = ctx.today();
  const total = s.companies.size;
  const tableBox = h('div');
  const countEl = h('span', { class: 'count' });
  const users = (s.meta.users || []).map((u) => [u.key, u.name]);
  const countries = [...new Set([...s.companies.values()].map((c) => c.country).filter(Boolean))].sort();

  const draw = () => {
    const r = filterCompanies(s, st.idx, cf, today);
    countEl.textContent = countText(r.length, total, 'companies');
    tableBox.replaceChildren(dataTable({
      rows: r, sort: cSort, onSort: (x) => { cSort = x; draw(); },
      columns: [
        { key: 'name', label: 'Company', class: 'name', sort: (c) => c.name.toLowerCase(), cell: (c) => h('a', { href: `#/company/${c.id}` }, c.name) },
        { key: 'type', label: 'Type', class: 'dim', sort: (c) => c.type || '', cell: (c) => c.type || '' },
        { key: 'country', label: 'Country', class: 'dim', sort: (c) => c.country || '', cell: (c) => c.country || '' },
        { key: 'tier', label: 'Tier', sort: (c) => c.tier || 'Z', cell: (c) => tierEl(c.tier, c.tier_source) },
        { key: 'status', label: 'Status', sort: (c) => STATUSES.indexOf(companyStatus(c, st.idx, today)), cell: (c) => statusEl(companyStatus(c, st.idx, today)) },
        { key: 'cust', label: 'Customers', cell: (c) => customerCountsEl(customerSummary(c.id, st.idx)) },
        { key: 'people', label: 'People', class: 'dim', sort: (c) => (st.idx.peopleByCompany.get(c.id) || []).length, cell: (c) => String((st.idx.peopleByCompany.get(c.id) || []).length) },
        { key: 'last', label: 'Last contact', class: 'dim', sort: (c) => st.idx.lastByCompany.get(c.id) || '', cell: (c) => agoText(st.idx.lastByCompany.get(c.id), today) },
        { key: 'next', label: 'Next follow-up', sort: (c) => (nextTask(c.id, st.idx) || {}).due || '', cell: (c) => { const t = nextTask(c.id, st.idx); return t ? dueEl(t.due, today) : ''; } },
        { key: 'owner', label: 'Owner', class: 'dim', sort: (c) => c.owner, cell: (c) => userName(s, c.owner) },
      ],
    }));
  };
  const set = (k) => (v) => { cf[k] = v; draw(); };
  const q = h('input', { type: 'search', placeholder: 'Filter by name', value: cf.q, 'aria-label': 'Filter by name' });
  q.addEventListener('input', () => { cf.q = q.value; draw(); });
  const toggle = (k, label) => {
    const cb = h('input', { type: 'checkbox', checked: cf[k] });
    cb.addEventListener('change', () => { cf[k] = cb.checked; draw(); });
    return h('label', { class: 'check' }, cb, label);
  };
  draw();
  return h('div', null,
    h('div', { class: 'page-head' }, h('div', null, h('h1', null, 'Companies'),
      h('p', { class: 'explain' }, 'Every company in the CRM. Status shows how the relationship is going; customers come from Wix.')),
    h('button', { class: 'btn', type: 'button', onclick: () => ctx.openAddCompany() }, 'Add company')),
    h('section', { class: 'panel' },
      h('div', { class: 'filters' }, q,
        selectEl(s.meta.company_types || [], cf.type, set('type'), { label: 'Type', empty: 'Any type' }),
        selectEl([...(s.meta.focus || []), ['(none)', 'Focus not set']], cf.focus, set('focus'), { label: 'Focus', empty: 'Any focus' }),
        selectEl(countries, cf.country, set('country'), { label: 'Country', empty: 'Any country' }),
        selectEl([...TIERS, ['(none)', 'No tier']], cf.tier, set('tier'), { label: 'Tier', empty: 'Any tier' }),
        selectEl(STATUSES, cf.status, set('status'), { label: 'Status', empty: 'Any status' }),
        selectEl(users, cf.owner, set('owner'), { label: 'Owner', empty: 'Any owner' }),
        toggle('customers', 'Has customers'), toggle('salesOnly', 'Sales targets only'),
        h('span', { class: 'spacer' }), countEl),
      tableBox));
}

const pf = { q: '', status: '', customer: '', relType: '', owner: '', verify: false };
let pSort = { key: 'name', dir: 'asc' };

export function renderPeople(ctx, params) {
  const st = ctx.store, s = st.state, today = ctx.today();
  pf.verify = params.get('verify') === '1'; // the address decides, so the filter never sticks by surprise
  const total = s.people.size;
  const tableBox = h('div');
  const countEl = h('span', { class: 'count' });
  const users = (s.meta.users || []).map((u) => [u.key, u.name]);
  const draw = () => {
    const r = filterPeople(s, st.idx, pf, today);
    countEl.textContent = countText(r.length, total, 'people');
    tableBox.replaceChildren(dataTable({
      rows: r, sort: pSort, onSort: (x) => { pSort = x; draw(); },
      columns: [
        { key: 'name', label: 'Name', class: 'name', sort: (p) => displayName(p).toLowerCase(), cell: (p) => h('span', null, h('a', { href: `#/person/${p.id}` }, displayName(p)),
          p.verify ? h('span', { class: 'badge warn', title: p.verify }, ' Check') : null) },
        { key: 'company', label: 'Company', sort: (p) => (s.companies.get(p.company_id) || {}).name || '', cell: (p) => { const c = s.companies.get(p.company_id); return c ? h('a', { href: `#/company/${c.id}` }, c.name) : ''; } },
        { key: 'role', label: 'Role', class: 'dim', sort: (p) => p.role || '', cell: (p) => p.role || '' },
        { key: 'email', label: 'Email', class: 'dim', sort: (p) => p.email || '', cell: (p) => p.email || '' },
        { key: 'status', label: 'Status', sort: (p) => STATUSES.indexOf(personStatus(p, st.idx, today)), cell: (p) => statusEl(personStatus(p, st.idx, today)) },
        { key: 'cust', label: 'Customer', sort: (p) => CUSTOMER_STATUSES.indexOf((p.customer || {}).status || 'None'), cell: (p) => custEl(p.customer) || '' },
        { key: 'last', label: 'Last contact', class: 'dim', sort: (p) => st.idx.lastByPerson.get(p.id) || '', cell: (p) => agoText(st.idx.lastByPerson.get(p.id), today) },
        { key: 'owner', label: 'Owner', class: 'dim', sort: (p) => p.owner, cell: (p) => userName(s, p.owner) },
      ],
    }));
  };
  const set = (k) => (v) => { pf[k] = v; draw(); };
  const q = h('input', { type: 'search', placeholder: 'Filter by name, email, role or company', value: pf.q, 'aria-label': 'Filter people' });
  q.addEventListener('input', () => { pf.q = q.value; draw(); });
  const verify = h('input', { type: 'checkbox', checked: pf.verify });
  verify.addEventListener('change', () => { location.hash = verify.checked ? '#/people?verify=1' : '#/people'; });
  draw();
  return h('div', null,
    h('div', { class: 'page-head' }, h('div', null, h('h1', null, 'People'),
      h('p', { class: 'explain' }, 'Everyone in the CRM. "Check" marks an email or detail flagged to verify before use.')),
    h('button', { class: 'btn', type: 'button', onclick: () => ctx.openAddPerson({}) }, 'Add person')),
    h('section', { class: 'panel' },
      h('div', { class: 'filters' }, q,
        selectEl(STATUSES, pf.status, set('status'), { label: 'Status', empty: 'Any status' }),
        selectEl(CUSTOMER_STATUSES.map((c) => [c, c === 'None' ? 'Not a customer' : c]), pf.customer, set('customer'), { label: 'Customer', empty: 'Any customer status' }),
        selectEl(RELATIONSHIP_TYPES, pf.relType, set('relType'), { label: 'Relationship', empty: 'Any relationship' }),
        selectEl(users, pf.owner, set('owner'), { label: 'Owner', empty: 'Any owner' }),
        h('label', { class: 'check' }, verify, 'Needs checking'),
        h('span', { class: 'spacer' }), countEl),
      tableBox));
}

