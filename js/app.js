// app.js — starts the CRM: demo or key screen, the frame, the router, staying fresh.
import { h, clear } from './dom.js?v=91c3f9f5f239';
import { todayISO, search, displayName, userName, signedInUser } from './model.js?v=91c3f9f5f239';
import { createStore, memoryBackend } from './store.js?v=91c3f9f5f239';
import { loadDemoSnapshot } from './demo.js?v=91c3f9f5f239';
import { renderToday } from './ui/today.js?v=91c3f9f5f239';
import { renderCompanies, renderPeople } from './ui/lists.js?v=91c3f9f5f239';
import { renderBoard } from './ui/board.js?v=91c3f9f5f239';
import { renderCompany, renderPerson } from './ui/record.js?v=91c3f9f5f239';
import { renderConversations, renderSettings, renderKeyScreen, renderUnlockScreen, renderWhoScreen, renderLoading } from './ui/pages.js?v=91c3f9f5f239';
import { githubBackend } from './github.js?v=91c3f9f5f239';
import { lockKey, unlockKey, vaultInfo, updateVaultInfo, forgetKey, MIN_PASSCODE } from './keyvault.js?v=91c3f9f5f239';
import { DATA_REPO, DATA_BRANCH, repoFor } from './config.js?v=91c3f9f5f239';
import { BUILD } from './build.js?v=91c3f9f5f239';
import { openLogConversation, openAddTask, openAddCompany, openAddPerson } from './ui/dialogs.js?v=91c3f9f5f239';

const VERSION = '0.5.0 (build step 5)';
const REFRESH_MS = 60_000;
const root = document.getElementById('app');
const demo = new URLSearchParams(location.search).get('demo') === '1';

const NAV = [['#/today', 'Today'], ['#/companies', 'Companies'], ['#/people', 'People'], ['#/board', 'Board'],
  ['#/conversations', 'Conversations'], ['#/settings', 'Settings']];

/** After an update the browser may still hold the previous version for a few minutes. Ask the site which
 *  version is current (never cached) and, if it is newer, reload once at an address the browser has not cached. */
async function ensureLatest() {
  if (BUILD === 'dev') return false;
  let latest;
  try {
    const res = await fetch('version.json', { cache: 'no-store' });
    if (!res.ok) return false;
    latest = (await res.json()).build;
  } catch { return false; }
  if (!latest || latest === BUILD) return false;
  const url = new URL(location.href);
  if (url.searchParams.get('fresh') === latest) return false; // already tried once; carry on rather than loop
  url.searchParams.set('fresh', latest);
  location.replace(url.toString());
  return true;
}

async function start() {
  if (await ensureLatest()) return;
  if (demo) {
    const snapshot = await loadDemoSnapshot();
    const store = createStore(memoryBackend(snapshot), { user: 'taher', storage: null });
    await store.load();
    mount(store, {});
    return;
  }
  if (vaultInfo()) showUnlock();
  else showKeyScreen();
}

// ---- getting in: key screen (first time), passcode (every visit) ---------------------------------
function showKeyScreen(message) {
  root.replaceChildren(renderKeyScreen({
    message, defaultRepo: DATA_REPO,
    onSubmit: async ({ key, passcode, confirm, repo, msg, busy }) => {
      if (passcode !== confirm) { msg.textContent = 'The two passcodes are different.'; return; }
      if (passcode.length < MIN_PASSCODE) { msg.textContent = `Choose a passcode of at least ${MIN_PASSCODE} characters.`; return; }
      if (!/^(github_pat_|ghp_)/.test(key)) { msg.textContent = 'That does not look like a GitHub access key. It starts with github_pat_.'; return; }
      busy(true);
      try {
        const be = githubBackend({ token: key, repo, branch: DATA_BRANCH });
        const u = await be.user();
        await be.head();
        msg.textContent = 'Locking the key with your passcode…';
        await lockKey(key, passcode, { repo, login: u.login });
        await open(key, repo, { ask: true });
      } catch (e) {
        busy(false);
        msg.textContent = e.message || String(e);
      }
    },
  }));
}

function showUnlock(message) {
  const v = vaultInfo();
  const repo = repoFor(v.repo);
  root.replaceChildren(renderUnlockScreen({
    message, login: v.as_name || v.login, repo,
    onSubmit: async ({ passcode, msg, busy }) => {
      busy(true);
      let key;
      try { key = await unlockKey(passcode); } catch (e) { busy(false); msg.textContent = e.message; return; }
      try { await open(key, repo); } catch (e) {
        busy(false);
        if (e.code === 'auth' || e.code === 'forbidden' || e.code === 'notfound') { forgetKey(); showKeyScreen(e.message); return; }
        msg.textContent = e.message || String(e);
      }
    },
    onForget: () => { forgetKey(); showKeyScreen(); },
  }));
}

async function open(key, repo, { ask = false } = {}) {
  const progress = renderLoading();
  root.replaceChildren(progress.el);
  const backend = githubBackend({ token: key, repo, branch: DATA_BRANCH, onProgress: progress.update });
  const [u, first] = await Promise.all([backend.user(), backend.load()]);
  const users = first.meta.users || [];
  let me = signedInUser(users, u.login, (vaultInfo() || {}).as);
  if (!me) throw Object.assign(new Error(`The GitHub account ${u.login} is not one of the CRM's users. Ask Taher to add it.`), { code: 'notuser' });
  const remember = (x) => updateVaultInfo({ as: x.key, as_name: x.name });
  if (ask && users.length > 1) {
    me = await new Promise((resolve) => { root.replaceChildren(renderWhoScreen({ users, onPick: resolve })); });
    remember(me);
  }
  const store = createStore(backend, { user: me.key, storage: sessionStorage });
  await store.load();
  mount(store, {
    forgetKey: () => { forgetKey(); location.reload(); },
    switchUser: (x) => { remember(x); location.reload(); },
    onAuthLost: (m) => { forgetKey(); showKeyScreen(m); },
  });
}

function mount(store, { forgetKey: forget = () => {}, switchUser = null, onAuthLost = () => {} }) {
  const main = h('main', { id: 'main', tabindex: '-1' });
  const saveEl = h('span', { class: 'save-state', role: 'status', 'aria-live': 'polite' });
  const navEl = h('nav', { class: 'nav', 'aria-label': 'Main' });
  let lastVersion = -1;
  let lastRoute = '';

  const ctx = {
    store, demo, version: VERSION,
    today: () => todayISO(),
    userName: () => userName(store.state, store.user),
    go: (hash) => { if (location.hash === hash) render(true); else location.hash = hash; },
    rerender: () => render(true),
    toast,
    openAddTask: (o) => openAddTask(ctx, o),
    openAddCompany: () => openAddCompany(ctx),
    openAddPerson: (o) => openAddPerson(ctx, o),
    forgetKey: forget,
    switchUser,
    exportExcel: null,
  };

  // ---- top bar -------------------------------------------------------------------------
  const searchInput = h('input', { type: 'search', placeholder: 'Search companies, people, emails', 'aria-label': 'Search', autocomplete: 'off' });
  const results = h('div', { class: 'search-results', hidden: true, role: 'listbox' });
  let active = -1;
  const drawResults = () => {
    const r = search(store.state, searchInput.value, 7);
    const links = [];
    const group = (label, items, toLink) => {
      if (!items.length) return [];
      return [h('div', { class: 'group' }, label), ...items.map((x) => { const a = toLink(x); links.push(a); return a; })];
    };
    const nodes = [
      ...group('Companies', r.companies, (c) => h('a', { href: `#/company/${c.id}`, role: 'option' }, c.name,
        c.country ? h('span', { class: 'sub' }, '  ' + c.country) : null)),
      ...group('People', r.people, (p) => h('a', { href: `#/person/${p.id}`, role: 'option' }, displayName(p),
        h('span', { class: 'sub' }, '  ' + [(store.state.companies.get(p.company_id) || {}).name, p.email].filter(Boolean).join(', ')))),
    ];
    if (!nodes.length && searchInput.value.trim().length >= 2) nodes.push(h('div', { class: 'group' }, 'No matches. Add it with Add company or Add person.'));
    results.replaceChildren(...nodes);
    results.hidden = !nodes.length;
    active = -1;
    return links;
  };
  let links = [];
  searchInput.addEventListener('input', () => { links = drawResults(); });
  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!links.length) return;
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + links.length) % links.length;
      links.forEach((a, i) => a.classList.toggle('active', i === active));
    } else if (e.key === 'Enter') {
      const a = links[active >= 0 ? active : 0];
      if (a) { location.hash = a.getAttribute('href'); closeSearch(); }
    } else if (e.key === 'Escape') closeSearch();
  });
  results.addEventListener('click', (e) => { if (e.target.closest('a')) closeSearch(); });
  document.addEventListener('click', (e) => { if (!e.target.closest('.search-wrap')) results.hidden = true; });
  function closeSearch() { results.hidden = true; searchInput.value = ''; searchInput.blur(); }

  const topbar = h('header', { class: 'topbar' },
    h('a', { class: 'logo', href: '#/today', 'aria-label': 'AKAP CRM home' }, h('img', { src: 'assets/akap-logo.png', alt: 'AKAP Energy' })),
    h('div', { class: 'search-wrap' }, searchInput, results),
    h('div', { class: 'right' }, saveEl, h('span', { class: 'who' }, ctx.userName()),
      h('button', { class: 'btn primary', type: 'button', onclick: () => openLogConversation(ctx, currentPrefill()) }, 'Log conversation')));

  const quick = h('div', { class: 'quick' },
    h('button', { class: 'btn', type: 'button', onclick: () => ctx.openAddCompany() }, 'Add company'),
    h('button', { class: 'btn', type: 'button', onclick: () => ctx.openAddPerson(currentPrefill()) }, 'Add person'));

  root.replaceChildren(
    ...(demo ? [h('div', { class: 'banner demo', role: 'note' }, 'Demo data. Nothing here is real and nothing is saved.')] : []),
    topbar,
    h('div', { class: 'layout' }, navEl, main));

  function currentPrefill() {
    const [, kind, id] = location.hash.split('/');
    if (kind === 'company') return { companyId: id };
    if (kind === 'person') {
      const p = store.state.people.get(id);
      return p ? { companyId: p.company_id, personIds: [p.id] } : {};
    }
    return {};
  }

  function drawSave() {
    const s = store.status;
    if (s.kind === 'error' && s.code === 'auth') { onAuthLost(s.reason); return; }
    saveEl.className = 'save-state ' + (s.kind === 'saving' ? 'saving' : s.kind === 'error' ? 'error' : '');
    const label = demo ? 'Demo: not saved' : s.kind === 'saved' ? 'Saved' : s.kind === 'saving' ? 'Saving…' : `Not saved: ${s.reason}`;
    saveEl.replaceChildren(label);
    if (s.kind === 'error') saveEl.append(h('button', { class: 'btn small', type: 'button', onclick: () => store.save() }, 'Try again'));
  }

  function render(force = false) {
    const route = location.hash || '#/today';
    drawSave();
    if (!force && route === lastRoute && store.version === lastVersion) return;
    const sameRoute = route === lastRoute;
    lastRoute = route;
    lastVersion = store.version;
    const [path, query] = route.slice(1).split('?');
    const params = new URLSearchParams(query || '');
    const [, kind, id] = path.split('/');
    navEl.replaceChildren(...NAV.map(([href, label]) => h('a', { href, 'aria-current': href === '#/' + kind ? 'page' : null }, label)), quick);
    const y = window.scrollY;
    let page;
    try {
      page = kind === 'companies' ? renderCompanies(ctx)
        : kind === 'people' ? renderPeople(ctx, params)
          : kind === 'board' ? renderBoard(ctx)
            : kind === 'conversations' ? renderConversations(ctx)
              : kind === 'settings' ? renderSettings(ctx)
                : kind === 'company' ? renderCompany(ctx, id)
                  : kind === 'person' ? renderPerson(ctx, id)
                    : renderToday(ctx);
    } catch (e) {
      console.error(e);
      page = h('div', { class: 'panel' }, h('h1', null, 'Something went wrong on this page'), h('p', null, String(e.message || e)));
    }
    clear(main).append(page);
    if (sameRoute) window.scrollTo(0, y); else { window.scrollTo(0, 0); main.focus({ preventScroll: true }); }
    document.title = `${(NAV.find(([href]) => href === '#/' + kind) || [null, kind === 'company' || kind === 'person' ? 'Record' : 'Today'])[1]} · AKAP CRM`;
  }

  store.subscribe(() => render());
  window.addEventListener('hashchange', () => render(true));
  window.addEventListener('beforeunload', (e) => { if (store.unsaved && !demo) { e.preventDefault(); e.returnValue = ''; } });
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && !e.target.closest('input, textarea, select, dialog')) { e.preventDefault(); searchInput.focus(); }
  });
  setInterval(async () => {
    if (document.visibilityState !== 'visible') return;
    const n = await store.refresh().catch(() => 0);
    if (n) toast('The other user updated some records. You are looking at the latest.');
  }, REFRESH_MS);
  render(true);
}

let toastTimer = null;
function toast(text) {
  let el = document.querySelector('.notice');
  if (!el) { el = h('div', { class: 'notice', role: 'status' }); document.body.append(el); }
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 3200);
}

start().catch((e) => {
  console.error(e);
  root.replaceChildren(h('div', { class: 'keyscreen' }, h('div', { class: 'panel' }, h('h1', null, 'The CRM could not start'), h('p', null, String(e.message || e)))));
});
