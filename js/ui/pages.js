// pages.js — Conversations (the market-intelligence view, 7.5), Settings (7.6) and the key screen (7.10).
import { h } from '../dom.js?v=91c3f9f5f239';
import { filterInteractions, INTERACTION_TYPES, fmtDate, search, displayName } from '../model.js?v=91c3f9f5f239';
import { selectEl, countText } from './common.js?v=91c3f9f5f239';
import { entryEl } from './timeline.js?v=91c3f9f5f239';

const vf = { intelOnly: false, q: '', topic: '', type: '', by: '', companyId: '', personId: '', from: '', to: '' };
const PAGE = 50;

export function renderConversations(ctx) {
  const st = ctx.store, s = st.state;
  const listBox = h('div');
  const countEl = h('span', { class: 'count' });
  const total = [...s.interactions.values()].filter((i) => i.type !== 'System').length;
  const draw = () => {
    const rows = filterInteractions(s, st.idx, vf);
    countEl.textContent = countText(rows.length, total, 'conversations');
    let shown = 0;
    const list = h('div');
    const more = h('button', { class: 'btn quiet small more', type: 'button' });
    const page = () => {
      list.append(...rows.slice(shown, shown + PAGE).map((i) => entryEl(ctx, i, { showCompany: true })));
      shown = Math.min(rows.length, shown + PAGE);
      more.hidden = shown >= rows.length;
      more.textContent = `Show ${Math.min(PAGE, rows.length - shown)} more`;
    };
    more.addEventListener('click', page);
    page();
    listBox.replaceChildren(rows.length ? h('div', null, list, more)
      : h('p', { class: 'empty' }, vf.intelOnly ? 'No intelligence matches. Tick "Useful intelligence" when you log a conversation worth keeping.' : 'No conversations match these filters.'));
  };
  const set = (k) => (v) => { vf[k] = v; draw(); };
  const sw = h('div', { class: 'switch', role: 'group', 'aria-label': 'Which conversations' });
  const drawSwitch = () => sw.replaceChildren(...[[false, 'All'], [true, 'Intelligence only']].map(([v, label]) =>
    h('button', { type: 'button', 'aria-pressed': String(vf.intelOnly === v), onclick: () => { vf.intelOnly = v; drawSwitch(); draw(); } }, label)));
  drawSwitch();
  const q = h('input', { type: 'search', placeholder: 'Search the notes', value: vf.q, 'aria-label': 'Search the notes' });
  q.addEventListener('input', () => { vf.q = q.value; draw(); });
  const from = h('input', { type: 'date', value: vf.from, 'aria-label': 'From' });
  const to = h('input', { type: 'date', value: vf.to, 'aria-label': 'To' });
  from.addEventListener('change', () => { vf.from = from.value; draw(); });
  to.addEventListener('change', () => { vf.to = to.value; draw(); });
  const who = h('input', { type: 'search', placeholder: 'Company or person', 'aria-label': 'Company or person', autocomplete: 'off',
    value: vf.companyId ? (s.companies.get(vf.companyId) || {}).name || '' : vf.personId ? displayName(s.people.get(vf.personId)) : '' });
  const whoList = h('datalist', { id: 'conv-who' });
  who.setAttribute('list', 'conv-who');
  who.addEventListener('input', () => {
    const r = search(s, who.value, 6);
    whoList.replaceChildren(...r.companies.map((c) => h('option', { value: c.name })), ...r.people.map((p) => h('option', { value: displayName(p) + ' <' + (p.email || '') + '>' })));
    const c = r.companies.find((x) => x.name === who.value);
    const p = r.people.find((x) => displayName(x) + ' <' + (x.email || '') + '>' === who.value);
    vf.companyId = c ? c.id : ''; vf.personId = p ? p.id : '';
    if (!who.value) { vf.companyId = ''; vf.personId = ''; }
    draw();
  });
  draw();
  return h('div', null,
    h('div', { class: 'page-head' }, h('div', null, h('h1', null, 'Conversations'),
      h('p', { class: 'explain' }, 'Everything logged, newest first. "Intelligence only" is what people have told AKAP about the market.')), sw),
    h('section', { class: 'panel' },
      h('div', { class: 'filters' }, q, who, whoList,
        selectEl(s.meta.topics || [], vf.topic, set('topic'), { label: 'Topic', empty: 'Any topic' }),
        selectEl(INTERACTION_TYPES, vf.type, set('type'), { label: 'Type', empty: 'Any type' }),
        selectEl((s.meta.users || []).map((u) => [u.key, u.name]), vf.by, set('by'), { label: 'Logged by', empty: 'Anyone' }),
        from, to, h('span', { class: 'spacer' }), countEl),
      listBox));
}

export function renderSettings(ctx) {
  const st = ctx.store, s = st.state;
  const asOf = s.meta.data_as_of || {};
  const verifyCount = [...s.people.values()].filter((p) => p.verify).length;
  const topics = h('textarea', { 'aria-label': 'Topics, one per line' });
  topics.value = (s.meta.topics || []).join('\n');
  const saveTopics = h('button', { class: 'btn small', type: 'button' }, 'Save topics');
  saveTopics.addEventListener('click', () => {
    const list = [...new Set(topics.value.split('\n').map((t) => t.trim()).filter(Boolean))];
    st.dispatch([{ t: 'meta', f: 'topics', v: list }], `${ctx.userName()}: edited topics`);
    ctx.toast('Topics saved');
  });
  return h('div', null,
    h('div', { class: 'page-head' }, h('h1', null, 'Settings')),
    h('section', { class: 'panel' }, h('h2', null, 'Signed in'),
      h('p', { class: 'more' }, ctx.demo ? 'Demo mode, signed in as Taher. Nothing is saved.' : `Signed in as ${ctx.userName()}.`),
      ctx.demo ? h('p', { class: 'more' }, h('a', { href: './' }, 'Leave the demo')) :
        h('div', { class: 'who-choice' },
          ctx.switchUser ? (s.meta.users || []).filter((u) => u.key !== st.user).map((u) =>
            h('button', { class: 'btn', type: 'button', onclick: () => ctx.switchUser(u) }, `Not you? Use this browser as ${u.name}`)) : null,
          h('button', { class: 'btn', type: 'button', onclick: () => ctx.forgetKey() }, 'Forget this key in this browser'))),
    h('section', { class: 'panel' }, h('h2', null, 'How fresh the data is'),
      h('ul', { class: 'rows more' },
        h('li', null, `Customer details last checked against Wix: ${fmtDate(asOf.last_sweep) || 'unknown'}`),
        h('li', null, `Workbook last saved before the import: ${fmtDate(asOf.workbook_saved) || 'unknown'}`),
        h('li', null, `Imported into the CRM: ${fmtDate(asOf.imported) || 'unknown'}`))),
    h('section', { class: 'panel' }, h('h2', null, 'Export'),
      h('p', { class: 'explain' }, 'Download everything as one Excel file: companies, people, conversations and follow-ups.'),
      h('button', { class: 'btn more', type: 'button', disabled: !ctx.exportExcel, onclick: () => ctx.exportExcel && ctx.exportExcel() },
        ctx.exportExcel ? 'Export to Excel' : 'Export to Excel (arrives in build step 6)')),
    h('section', { class: 'panel' }, h('h2', null, 'Conversation topics'),
      h('p', { class: 'explain' }, 'The tags offered when you log a conversation. One per line.'),
      h('div', { class: 'more' }, topics), h('div', { class: 'more' }, saveTopics)),
    h('section', { class: 'panel' }, h('h2', null, 'Needs checking'),
      h('p', { class: 'more' }, `${verifyCount} ${verifyCount === 1 ? 'person has' : 'people have'} a detail flagged to verify before use. `,
        h('a', { href: '#/people?verify=1' }, 'Show them'))),
    h('section', { class: 'panel' }, h('h2', null, 'About'), h('p', { class: 'more explain' }, `AKAP CRM, stage 1, version ${ctx.version}.`)));
}

function gate(children) {
  return h('div', { class: 'keyscreen' }, h('div', { class: 'panel' }, h('img', { src: 'assets/akap-logo.png', alt: 'AKAP Energy' }), children));
}
function busyButton(label, busyLabel) {
  const btn = h('button', { class: 'btn primary', type: 'submit' }, label);
  return { btn, busy: (on) => { btn.disabled = on; btn.textContent = on ? busyLabel : label; } };
}

/** First time in this browser: paste the key, choose a passcode. */
export function renderKeyScreen({ onSubmit, message, defaultRepo }) {
  const key = h('input', { type: 'password', autocomplete: 'off', 'aria-label': 'Access key', placeholder: 'github_pat_…' });
  const pass = h('input', { type: 'password', autocomplete: 'new-password', 'aria-label': 'Passcode', placeholder: 'At least 8 characters' });
  const confirm = h('input', { type: 'password', autocomplete: 'new-password', 'aria-label': 'Passcode again' });
  const repo = h('input', { type: 'text', value: defaultRepo || '', 'aria-label': 'Data repository' });
  const msg = h('p', { class: 'dnc', role: 'alert' }, message || '');
  const { btn, busy } = busyButton('Unlock the CRM', 'Checking the key…');
  const form = h('form', null,
    h('label', { class: 'field' }, h('span', null, 'Access key'), key),
    h('label', { class: 'field' }, h('span', null, 'Choose a passcode'), pass),
    h('label', { class: 'field' }, h('span', null, 'Type the passcode again'), confirm),
    h('details', null, h('summary', { class: 'explain' }, 'Advanced'),
      h('label', { class: 'field more' }, h('span', null, 'Data repository (owner/name)'), repo)),
    msg, btn);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    msg.textContent = '';
    onSubmit({ key: key.value.trim(), passcode: pass.value, confirm: confirm.value, repo: repo.value.trim(), msg, busy });
  });
  setTimeout(() => key.focus(), 0);
  return gate([
    h('h1', null, 'AKAP CRM'),
    h('p', null, 'The CRM keeps its records in a private GitHub repository. To open it in this browser, paste your personal access key once and choose a passcode.'),
    h('p', null, 'After that you only type the passcode. The key is stored locked with it, in this browser only, and is only ever sent to GitHub. Another browser, computer or phone asks for the key once.'),
    h('p', null, 'Need a new key, or yours has expired? ',
      h('a', { href: 'https://github.com/settings/personal-access-tokens', target: '_blank', rel: 'noopener noreferrer' }, 'Open your keys on GitHub'),
      '. Just looking? ', h('a', { href: '?demo=1' }, 'Try the demo with invented data'), '.'),
    form]);
}

/** Every visit: type the passcode. */
export function renderUnlockScreen({ onSubmit, onForget, message, login }) {
  const pass = h('input', { type: 'password', autocomplete: 'current-password', 'aria-label': 'Passcode' });
  const msg = h('p', { class: 'dnc', role: 'alert' }, message || '');
  const { btn, busy } = busyButton('Unlock', 'Opening…');
  const form = h('form', null, h('label', { class: 'field' }, h('span', null, 'Passcode'), pass), msg, btn);
  form.addEventListener('submit', (e) => { e.preventDefault(); msg.textContent = ''; onSubmit({ passcode: pass.value, msg, busy }); });
  setTimeout(() => pass.focus(), 0);
  return gate([
    h('h1', null, 'AKAP CRM'),
    h('p', null, login ? `Welcome back. Type your passcode to open the CRM as ${login}.` : 'Type your passcode to open the CRM.'),
    form,
    h('p', { class: 'more' }, h('button', { class: 'btn quiet small', type: 'button', onclick: onForget }, 'Forgot the passcode? Forget the key and start again'))]);
}

/** Asked once, after the key is pasted: whose name goes on what is logged in this browser. */
export function renderWhoScreen({ users, onPick }) {
  return gate([
    h('h1', null, 'Who are you?'),
    h('p', null, 'Your name goes on everything you log in this browser. You can change it in Settings.'),
    h('div', { class: 'who-choice' }, users.map((u) => h('button', { class: 'btn primary', type: 'button', onclick: () => onPick(u) }, u.name)))]);
}

export function renderLoading() {
  const line = h('p', null, 'Opening the CRM…');
  return {
    el: gate([h('h1', null, 'AKAP CRM'), line]),
    update: (done, total) => { line.textContent = `Loading the records: ${done} of ${total} files`; },
  };
}
