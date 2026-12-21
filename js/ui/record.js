// record.js — the company page (7.7) and the person page (7.8).
import { h, mailto } from '../dom.js?v=8eb0859dd4ad';
import { STATUSES, TIERS, companyStatus, personStatus, customerSummary, displayName, fmtDate, userName } from '../model.js?v=8eb0859dd4ad';
import * as O from '../ops.js?v=8eb0859dd4ad';
import { statusEl, tierEl, custEl, customerCountsEl, panel, selectEl, dueEl, agoText } from './common.js?v=8eb0859dd4ad';
import { timelineEl } from './timeline.js?v=8eb0859dd4ad';
import { openLogConversation, openEditPerson, openSetDate } from './dialogs.js?v=8eb0859dd4ad';

function control(label, node) { return h('label', { class: 'field' }, h('span', null, label), node); }

function taskList(ctx, tasks, today) {
  const st = ctx.store;
  if (!tasks.length) return h('p', { class: 'empty' }, 'No open follow-ups. Add one so this does not drift.');
  return h('div', null, tasks.map((t) => h('div', { class: 'task-row' },
    h('span', { class: 'title' }, t.title, h('span', { class: 'explain' }, '  ', userName(st.state, t.owner))),
    dueEl(t.due, today),
    t.due ? null : h('button', { class: 'btn small', type: 'button', onclick: () => openSetDate(ctx, t) }, 'Set date'),
    h('button', { class: 'btn small', type: 'button', onclick: () => st.dispatch(O.completeTask(t.id, st.user, new Date().toISOString()), `${ctx.userName()}: done "${t.title}"`) }, 'Done'))));
}

function background(rows) {
  const items = rows.filter(([, v]) => v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && !v.length));
  if (!items.length) return null;
  return h('details', { class: 'background panel' }, h('summary', null, 'Background from the workbook and sources'),
    h('dl', null, items.flatMap(([k, v]) => [h('dt', null, k), h('dd', null, Array.isArray(v) ? v.join(', ') : String(v))])));
}

// ---- Company page ------------------------------------------------------------------------------
export function renderCompany(ctx, id) {
  const st = ctx.store, s = st.state, today = ctx.today();
  const c = s.companies.get(id);
  if (!c) return h('div', { class: 'panel' }, h('h1', null, 'Company not found'), h('p', null, 'It may have been removed. ', h('a', { href: '#/companies' }, 'Back to Companies')));
  const people = (st.idx.peopleByCompany.get(id) || []).slice().sort((a, b) => displayName(a).localeCompare(displayName(b)));
  const tasks = st.idx.openTasksByCompany.get(id) || [];
  const now = () => new Date().toISOString();
  const change = (field) => (v) => {
    const value = field === 'sales_target' ? v === 'yes' : (v || null);
    st.dispatch(O.changeField(s, 'companies', id, field, value, st.user, now()), `${ctx.userName()}: changed ${field.replace('_', ' ')} of ${c.name}`);
  };
  const shown = companyStatus(c, st.idx, today);

  const notes = h('textarea', { 'aria-label': 'Notes' }, c.notes || '');
  notes.value = c.notes || '';
  const saveNotes = h('button', { class: 'btn small', type: 'button', disabled: true }, 'Save notes');
  notes.addEventListener('input', () => { saveNotes.disabled = notes.value === (c.notes || ''); });
  saveNotes.addEventListener('click', () => {
    st.dispatch(O.editFields(s, 'companies', id, { notes: notes.value }, st.user, now()), `${ctx.userName()}: notes on ${c.name}`);
    ctx.toast('Notes saved');
  });

  const facts = [c.type, c.focus, c.country, c.public_private, c.parent_group ? `Part of ${c.parent_group}` : null].filter(Boolean);
  const personRow = (p) => {
    const dnc = p.status === 'Do not contact';
    return h('div', { class: 'person-row' },
      h('div', null, h('a', { href: `#/person/${p.id}` }, displayName(p)), p.role ? h('div', { class: 'sub' }, p.role) : null),
      h('div', { class: 'sub' },
        dnc ? h('span', { class: 'dnc' }, 'Do not contact') : p.email ? h('a', { href: mailto(p.email) }, p.email) : 'No email',
        p.phone ? h('div', null, p.phone) : null),
      h('div', { class: 'tags' }, statusEl(personStatus(p, st.idx, today)), custEl(p.customer),
        (p.relationship_types || []).filter((t) => t !== 'Prospect' && t !== 'Customer').map((t) => h('span', { class: 'badge' }, t)),
        p.verify ? h('span', { class: 'badge warn', title: p.verify }, 'Check') : null));
  };

  return h('div', null,
    h('div', { class: 'panel' },
      h('div', { class: 'record-head' },
        h('div', null, h('h1', null, c.name),
          h('div', { class: 'facts' }, facts.map((f) => h('span', null, f)),
            c.website ? h('a', { href: c.website, target: '_blank', rel: 'noopener noreferrer' }, c.website) : null),
          c.aka && c.aka.length ? h('p', { class: 'explain' }, 'Also known as ' + c.aka.join(', ')) : null,
          c.placeholder ? h('p', { class: 'explain' }, 'This is a holding place for people who signed up with a personal email and no company. It has no status or tier; open each person instead.') : null),
        h('div', { class: 'chips' }, statusEl(shown), tierEl(c.tier, c.tier_source), customerCountsEl(customerSummary(id, st.idx)))),
      c.placeholder ? null : h('div', { class: 'controls' },
        control('Status', selectEl(STATUSES, c.status, change('status'), { label: 'Status' })),
        control('Tier', selectEl(TIERS, c.tier || '', change('tier'), { label: 'Tier', empty: 'No tier' })),
        control('Owner', selectEl((s.meta.users || []).map((u) => [u.key, u.name]), c.owner, change('owner'), { label: 'Owner' })),
        control('Sales target', selectEl([['yes', 'Yes, a sales target'], ['no', 'No, a source or partner']], c.sales_target === false ? 'no' : 'yes', change('sales_target'), { label: 'Sales target' }))),
      shown !== c.status && !c.placeholder ? h('p', { class: 'explain' }, `Shows as ${shown}: no contact for more than 60 days. Logging a conversation brings it back.`) : null),
    h('div', { class: 'record-grid' },
      h('div', { class: 'col' },
        panel({ title: 'People', count: people.length, actions: h('button', { class: 'btn small', type: 'button', onclick: () => ctx.openAddPerson({ companyId: id }) }, 'Add person'),
          body: people.length ? h('div', null, people.map(personRow)) : h('p', { class: 'empty' }, 'No people on file. Add the first contact.') }),
        panel({ title: 'Timeline', actions: h('button', { class: 'btn small primary', type: 'button', onclick: () => openLogConversation(ctx, { companyId: id }) }, 'Log conversation'),
          body: timelineEl(ctx, st.idx.interactionsByCompany.get(id) || [], { emptyText: 'Nothing logged yet.' }) })),
      h('div', { class: 'col' },
        panel({ title: 'Next steps', count: tasks.length, actions: h('button', { class: 'btn small', type: 'button', onclick: () => ctx.openAddTask({ companyId: id }) }, 'Add'),
          body: taskList(ctx, tasks, today) }),
        panel({ title: 'Last contact', body: h('p', null, agoText(st.idx.lastByCompany.get(id), today)) }),
        panel({ title: 'Notes', body: h('div', null, notes, h('div', { class: 'more' }, saveNotes)) }),
        background([['Sources', c.sources], ['Source notes', c.source_notes], ['Comments', c.comments], ['Why it appeared in the blog', c.blog_note],
          ['Old status column', c.legacy && c.legacy.status_text], ['Wix records (workbook)', c.legacy && c.legacy.wix_status], ['Region', c.region]]))));
}

// ---- Person page ----------------------------------------------------------------------------
export function renderPerson(ctx, id) {
  const st = ctx.store, s = st.state, today = ctx.today();
  const p = s.people.get(id);
  if (!p) return h('div', { class: 'panel' }, h('h1', null, 'Person not found'), h('p', null, h('a', { href: '#/people' }, 'Back to People')));
  const c = s.companies.get(p.company_id);
  const now = () => new Date().toISOString();
  const shown = personStatus(p, st.idx, today);
  const dnc = p.status === 'Do not contact';
  const cust = p.customer || {};
  const custLines = [];
  if (cust.status === 'Subscriber') custLines.push(`${cust.plan || 'Plan'}${cust.complimentary ? ' (complimentary)' : ''}${cust.since ? ', since ' + fmtDate(cust.since).slice(3) : ''}${cust.term_end ? ', term ends ' + fmtDate(cust.term_end) : ''}${cust.paused ? ', paused' : ''}`);
  if (cust.status === 'Lapsed') custLines.push(`${cust.plan || 'Plan'}${cust.complimentary ? ' (complimentary)' : ''} ended ${cust.ended ? fmtDate(cust.ended).slice(3) : ''}`);
  if (cust.sample_date) custLines.push(`Sample sign-up ${fmtDate(cust.sample_date)}`);
  for (const f of (cust.other && cust.other.forms) || []) custLines.push(`Contact form${f.label ? ' (' + f.label + ')' : ''}${f.date ? ' ' + fmtDate(f.date) : ''}`);
  for (const x of (cust.other && cust.other.checkouts) || []) custLines.push(`Started a ${x.plan} checkout ${fmtDate(x.date)}, not finished`);

  return h('div', null,
    h('div', { class: 'panel' },
      h('div', { class: 'record-head' },
        h('div', null, h('h1', null, displayName(p)),
          h('div', { class: 'facts' }, p.role ? h('span', null, p.role) : null, c ? h('a', { href: `#/company/${c.id}` }, c.placeholder ? 'No company given' : c.name) : null),
          h('div', { class: 'facts' },
            dnc ? h('span', { class: 'dnc' }, 'Do not contact: email hidden') : p.email ? h('a', { href: mailto(p.email) }, p.email) : h('span', null, 'No email on file'),
            !dnc && (p.other_emails || []).length ? h('span', null, 'Also ' + p.other_emails.join(', ')) : null,
            p.phone ? h('span', null, p.phone) : null,
            p.linkedin ? h('a', { href: p.linkedin, target: '_blank', rel: 'noopener noreferrer' }, 'LinkedIn') : null)),
        h('div', { class: 'chips' }, statusEl(shown), custEl(p.customer))),
      h('div', { class: 'controls' },
        control('Status', selectEl(STATUSES, p.status, (v) => st.dispatch(O.changeField(s, 'people', id, 'status', v, st.user, now()), `${ctx.userName()}: status of ${displayName(p)}`), { label: 'Status' })),
        control('Owner', selectEl((s.meta.users || []).map((u) => [u.key, u.name]), p.owner, (v) => st.dispatch(O.changeField(s, 'people', id, 'owner', v, st.user, now()), `${ctx.userName()}: owner of ${displayName(p)}`), { label: 'Owner' })),
        control('Sales target', selectEl([['yes', 'Yes'], ['no', 'No, a source or partner']], p.sales_target === false ? 'no' : 'yes',
          (v) => st.dispatch(O.changeField(s, 'people', id, 'sales_target', v === 'yes', st.user, now()), `${ctx.userName()}: sales target for ${displayName(p)}`), { label: 'Sales target' })),
        h('div', { class: 'field' }, h('span', null, ' '), h('button', { class: 'btn', type: 'button', onclick: () => openEditPerson(ctx, p) }, 'Edit details'))),
      p.verify ? h('p', { class: 'banner stale' }, 'Needs checking: ', p.verify, '  ',
        h('button', { class: 'btn small', type: 'button', onclick: () => st.dispatch(O.editFields(s, 'people', id, { verify: null }, st.user, now()), `${ctx.userName()}: checked ${displayName(p)}`) }, 'Checked')) : null),
    h('div', { class: 'record-grid' },
      h('div', { class: 'col' },
        panel({ title: 'Timeline', actions: h('button', { class: 'btn small primary', type: 'button', onclick: () => openLogConversation(ctx, { companyId: p.company_id, personIds: [id] }) }, 'Log conversation'),
          body: timelineEl(ctx, st.idx.interactionsByPerson.get(id) || [], { emptyText: 'Nothing logged with this person yet.' }) })),
      h('div', { class: 'col' },
        panel({ title: 'Relationship', body: h('div', null,
          h('div', { class: 'chips' }, (p.relationship_types || []).map((t) => h('span', { class: 'badge' }, t))),
          h('p', { class: 'explain more' }, p.keep_in_touch_days ? `Keep in touch every ${p.keep_in_touch_days} days. Last contact ${agoText(st.idx.lastByPerson.get(id), today)}.` : `Last contact ${agoText(st.idx.lastByPerson.get(id), today)}. No keep-in-touch interval set.`)) }),
        custLines.length ? panel({ title: 'On the AKAP website', explain: 'From Wix, as last checked. Not live.', body: h('ul', { class: 'rows' }, custLines.map((l) => h('li', null, l))) }) : null,
        panel({ title: 'Follow-ups', actions: h('button', { class: 'btn small', type: 'button', onclick: () => ctx.openAddTask({ companyId: p.company_id, personId: id }) }, 'Add'),
          body: taskList(ctx, st.idx.openTasksByPerson.get(id) || [], today) }),
        background([['Sources', p.sources], ['Source notes', p.source_notes], ['Comments', p.comments], ['Campaigns', p.campaigns],
          ['Original Wix status', cust.raw], ['Workbook stage', p.legacy && p.legacy.stage], ['Sweep notes', p.legacy && p.legacy.sweep_notes]]))));
}
