// today.js — the home page: what is due and where the warm leads are (BUILD_SPEC 7.1).
import { h } from '../dom.js?v=91c3f9f5f239';
import { todayLists, fmtDate, fmtLongDate, displayName, raisedHandDate, userName, updateState, updateSummary } from '../model.js?v=91c3f9f5f239';
import { UPDATE_BUTTON } from '../config.js?v=91c3f9f5f239';
import * as O from '../ops.js?v=91c3f9f5f239';
import { panel, shortList, dueEl, agoText, companyLink, personLink, custEl } from './common.js?v=91c3f9f5f239';
import { openLogConversation, openSetDate } from './dialogs.js?v=91c3f9f5f239';

let who = null; // null until first render: defaults to the signed-in user

export function renderToday(ctx) {
  const st = ctx.store;
  const s = st.state;
  const today = ctx.today();
  if (who === null) who = st.user;
  const L = todayLists(s, st.idx, today, who === 'all' ? null : who);
  const co = (id) => s.companies.get(id);

  const switcher = h('div', { class: 'switch', role: 'group', 'aria-label': 'Whose list' },
    [[st.user, 'Me'], ...(s.meta.users || []).filter((u) => u.key !== st.user).map((u) => [u.key, u.name]), ['all', 'Everyone']]
      .map(([k, label]) => h('button', { type: 'button', 'aria-pressed': String(who === k), onclick: () => { who = k; ctx.rerender(); } }, label)));

  const taskRow = (t) => {
    const c = co(t.company_id);
    const p = t.person_id ? s.people.get(t.person_id) : null;
    return h('li', { class: 'row' },
      h('div', { class: 'main' }, h('div', { class: 'title' }, t.title),
        h('div', { class: 'meta' }, companyLink(c), p ? personLink(p) : null,
          who === 'all' ? h('span', null, userName(s, t.owner)) : null)),
      h('div', { class: 'acts' }, dueEl(t.due, today),
        t.due ? null : h('button', { class: 'btn small', type: 'button', onclick: () => openSetDate(ctx, t) }, 'Set date'),
        h('button', { class: 'btn small', type: 'button', onclick: () => openLogConversation(ctx, { companyId: t.company_id, personIds: t.person_id ? [t.person_id] : [], task: t }) }, 'Log'),
        h('button', { class: 'btn small', type: 'button', onclick: () => {
          st.dispatch(O.completeTask(t.id, st.user, new Date().toISOString()), `${ctx.userName()}: done "${t.title}"`);
          ctx.toast('Marked done');
        } }, 'Done')));
  };

  const personRow = (p, detail) => h('li', { class: 'row' },
    h('div', { class: 'main' }, h('div', { class: 'title' }, personLink(p)),
      h('div', { class: 'meta' }, co(p.company_id) && !co(p.company_id).placeholder ? companyLink(co(p.company_id)) : h('span', null, p.email || ''), detail)),
    h('div', { class: 'acts' },
      h('button', { class: 'btn small', type: 'button', onclick: () => openLogConversation(ctx, { companyId: p.company_id, personIds: [p.id] }) }, 'Log')));

  const companyRow = (c) => {
    const last = st.idx.lastByCompany.get(c.id);
    return h('li', { class: 'row' },
      h('div', { class: 'main' }, h('div', { class: 'title' }, companyLink(c)),
        h('div', { class: 'meta' }, h('span', null, `Last contact ${agoText(last, today)}`))),
      h('div', { class: 'acts' },
        h('button', { class: 'btn small', type: 'button', onclick: () => ctx.openAddTask({ companyId: c.id }) }, 'Add follow-up')));
  };

  const recentRow = (i) => {
    const c = co(i.company_id);
    const names = (i.person_ids || []).map((id) => displayName(s.people.get(id))).join(', ');
    return h('li', { class: 'row' },
      h('div', { class: 'main' }, h('div', { class: 'title' }, companyLink(c)),
        h('div', { class: 'meta' }, h('span', null, `${i.type} ${fmtDate(i.date)}`), names ? h('span', null, names) : null,
          h('span', null, `by ${userName(s, i.by)}`), i.intel ? h('span', { class: 'badge intel' }, 'Intelligence') : null)),
      null);
  };

  // the top of the page: one button per list that needs work, most urgent first; a click jumps to that list
  const overdue = L.due.filter((t) => t.due < today).length;
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const jumps = [
    ['due', L.due.length, overdue ? `${plural(L.due.length, 'follow-up', 'follow-ups')} due, ${overdue} overdue` : `${plural(L.due.length, 'follow-up', 'follow-ups')} due today`, overdue ? 'late' : 'urgent'],
    ['raised', L.raisedHands.length, `${plural(L.raisedHands.length, 'raised hand', 'raised hands')} to follow up`, 'warm'],
    ['lapsed', L.lapsed.length, `${plural(L.lapsed.length, 'lapsed subscriber', 'lapsed subscribers')} to win back`, 'warm'],
    ['renewals', L.renewals.length, `${plural(L.renewals.length, 'renewal', 'renewals')} coming up`, 'warm'],
    ['nonext', L.noNextStep.length, `${plural(L.noNextStep.length, 'conversation', 'conversations')} with no next step`, ''],
    ['undated', L.undated.length, `${plural(L.undated.length, 'follow-up needs', 'follow-ups need')} a date`, ''],
    ['kit', L.keepInTouch.length, `${plural(L.keepInTouch.length, 'person', 'people')} to keep in touch with`, ''],
  ].filter(([, n]) => n > 0);
  const jump = (key) => {
    const el = document.getElementById(`today-${key}`);
    if (!el) return;
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const bar = document.querySelector('.topbar');
    const offset = (bar && getComputedStyle(bar).position === 'sticky' ? bar.offsetHeight : 0) + 12;
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - offset, behavior: smooth ? 'smooth' : 'auto' });
    el.classList.remove('flash');
    void el.offsetWidth; // restart the highlight if clicked twice
    el.classList.add('flash');
    clearTimeout(el._flash);
    el._flash = setTimeout(() => el.classList.remove('flash'), 2000);
    const head = el.querySelector('h2');
    if (head) { head.setAttribute('tabindex', '-1'); head.focus({ preventScroll: true }); }
  };
  const sentence = h('p', { class: 'sentence' }, jumps.length ? 'Here is what needs you today.' : 'Nothing needs you today.');
  const jumpBar = jumps.length ? h('div', { class: 'jumps', role: 'group', 'aria-label': 'Jump to a list' },
    jumps.map(([key, , label, tone]) => h('button', { type: 'button', class: ['jump', tone ? 'j-' + tone : null].filter(Boolean).join(' '),
      onclick: () => jump(key) }, label))) : null;

  const asOf = s.meta.data_as_of || {};
  const stale = asOf.last_sweep
    ? h('p', { class: 'banner stale' }, `Customer details (subscribers, renewal dates, sample sign-ups) were last checked against Wix on ${fmtDate(asOf.last_sweep)}. Check Wix before chasing a renewal.`)
    : null;

  // the email and Wix update: when it last ran, what it did, and the button to run it now
  const up = updateState(s.meta, new Date().toISOString());
  const at = (iso) => new Date(iso).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', ' at');
  const notes = (up.last && up.last.notes) || [];
  const updateBar = h('section', { class: 'update-bar', 'aria-label': 'Email and Wix update' },
    h('div', { class: 'main', role: 'status' },
      h('p', null, up.kind === 'running' ? `Reading email and Wix since ${at(up.req.at)}. New entries appear here on their own, usually within 10 minutes.`
        : up.kind === 'late' ? `The update asked for on ${at(up.req.at)} has not come back. Try again, or ask Claude to check the daily update.`
          : up.last ? `Last updated from email and Wix on ${at(up.last.at)}: ${updateSummary(up.last)}.` : 'Email and Wix are read every weekday morning.'),
      notes.length ? h('details', null, h('summary', null, `${notes.length} ${notes.length === 1 ? 'thing' : 'things'} to check`),
        h('ul', null, notes.map((n) => h('li', null, n)))) : null),
    !UPDATE_BUTTON ? null : h('button', { class: 'btn', type: 'button', disabled: up.kind === 'running', onclick: () => {
      st.dispatch(O.requestUpdate(st.user, new Date().toISOString()), `${ctx.userName()}: asked for an update from email`);
      ctx.rerender();
      ctx.toast(ctx.demo ? 'Demo: no email is read' : 'Asked for an update from email and Wix');
    } }, up.kind === 'running' ? 'Updating…' : 'Update from email now'));

  return h('div', null,
    h('div', { class: 'page-head' },
      h('div', { class: 'dayhead' }, h('p', { class: 'date' }, fmtLongDate(today)), sentence, jumpBar),
      switcher),
    updateBar,
    stale,
    h('div', { class: 'today-grid' },
      h('div', { class: 'col' },
        panel({ id: 'today-due', title: 'Follow-ups due', count: L.due.length, explain: 'Due today or overdue, oldest first.',
          body: shortList(L.due, taskRow, { empty: 'No follow-ups due. Good.' }) }),
        panel({ id: 'today-nonext', title: 'Conversations with no next step', count: L.noNextStep.length,
          explain: 'In conversation or met, but no dated follow-up. Add one so they do not go cold.',
          body: shortList(L.noNextStep, companyRow, { empty: 'Every live conversation has a next step.' }) }),
        panel({ id: 'today-undated', title: 'Follow-ups with no date', count: L.undated.length, explain: 'Give each one a date so it comes back to you.',
          body: shortList(L.undated, taskRow, { empty: 'All follow-ups have a date.' }) }),
        panel({ id: 'today-recent', title: 'Recently logged', count: L.recent.length, explain: 'The last 10 conversations, by anyone.',
          body: shortList(L.recent, recentRow, { empty: 'Nothing logged yet. Use Log conversation after your next call.' }) })),
      h('div', { class: 'col' },
        panel({ id: 'today-renewals', title: 'Renewals coming up', count: L.renewals.length, explain: 'Subscribers whose term ends within 60 days, or has passed.',
          body: shortList(L.renewals, (p) => personRow(p, h('span', null, custEl(p.customer),
            ' ', dueEl(p.customer.term_end, today))), { empty: 'No renewals in the next 60 days.' }) }),
        panel({ id: 'today-raised', title: 'Raised hands not yet followed up', count: L.raisedHands.length,
          explain: 'Took a sample, sent a contact form or started a checkout, and nobody has been in touch since.',
          body: shortList(L.raisedHands, (p) => {
            const d = raisedHandDate(p);
            const kind = p.customer.status === 'Sample' ? 'Sample sign-up' : (p.customer.other.checkouts || []).length ? 'Started a checkout' : 'Contact form';
            return personRow(p, h('span', null, `${kind}${d && d !== '0000-00-00' ? ', ' + agoText(d, today) : ''}`));
          }, { empty: 'Everyone who raised a hand has heard from us.' }) }),
        panel({ id: 'today-lapsed', title: 'Lapsed subscribers not yet approached', count: L.lapsed.length,
          explain: 'Their plan ended and nobody has been in touch since.',
          body: shortList(L.lapsed, (p) => personRow(p, h('span', null, `${p.customer.plan || 'Plan'} ended ${p.customer.ended ? fmtDate(p.customer.ended).slice(3) : ''}`)),
            { empty: 'Every lapsed subscriber has been approached.' }) }),
        panel({ id: 'today-kit', title: 'Keep in touch', count: L.keepInTouch.length,
          explain: 'People you chose to stay in touch with, whose interval has run out.',
          body: shortList(L.keepInTouch, (p) => {
            const last = st.idx.lastByPerson.get(p.id);
            return personRow(p, h('span', null, `Every ${p.keep_in_touch_days} days, last ${agoText(last, today)}`));
          }, { empty: 'Nobody is overdue a catch-up.' }) }))));
}

