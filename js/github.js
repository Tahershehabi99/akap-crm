// github.js — reads and saves the CRM's data files in the private GitHub repository (BUILD_SPEC 4.4).
// One user action = one commit across all the files it touches (Git Data API), never forced,
// so a save made on top of someone else's newer save is refused and retried by the store.

const API = 'https://api.github.com';
const API_VERSION = '2022-11-28';

export class GitHubError extends Error {
  constructor(code, message, status) { super(message); this.code = code; this.status = status; }
}

const MESSAGES = {
  auth: 'GitHub no longer accepts this key: it has expired or was cancelled. To renew it, open your keys on GitHub (link below), choose "AKAP CRM", press Regenerate token, then paste the new key here and choose a passcode.',
  forbidden: 'Your key cannot open the CRM data. Check it was made for the data repository with Contents set to Read and write.',
  notfound: 'The data repository was not found, or your key is not allowed to see it.',
  ratelimit: 'GitHub is limiting requests for a few minutes. Wait a moment and try again.',
  network: 'Could not reach GitHub. Check the internet connection.',
  empty: 'The data repository is empty. The import has not been run yet.',
  notcrm: 'This repository does not hold CRM data (no data/meta.json).',
};

// ---- file format: identical to the Python import (one record per line, sorted by id) ----------
/** JSON the way Python's json.dumps(sort_keys=True, ensure_ascii=False) writes it, so saves change only what changed. */
export function stringifySorted(v) {
  if (v === null || v === undefined) return 'null';
  if (Array.isArray(v)) return '[' + v.map(stringifySorted).join(', ') + ']';
  if (typeof v === 'object') {
    return '{' + Object.keys(v).sort().filter((k) => v[k] !== undefined)
      .map((k) => JSON.stringify(k) + ': ' + stringifySorted(v[k])).join(', ') + '}';
  }
  return JSON.stringify(v);
}

export function dumpRecords(records) {
  const rows = [...records].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  if (!rows.length) return '[]\n';
  return '[\n' + rows.map(stringifySorted).join(',\n') + '\n]\n';
}

/** The full text of one data file, from the state the save will leave behind. */
export function serialiseFile(path, state) {
  if (path === 'data/meta.json') return JSON.stringify(state.meta, null, 2) + '\n';
  if (path === 'data/signals.json') return dumpRecords(state.signals || []);
  const m = path.match(/^data\/(companies|people|tasks)\.json$/);
  if (m) return dumpRecords(state[m[1]].values());
  const y = path.match(/^data\/interactions\/(\d{4})\.json$/);
  if (y) return dumpRecords([...state.interactions.values()].filter((i) => (i.date || '0000').slice(0, 4) === y[1]));
  throw new Error('Unknown data file ' + path);
}

// ---- the backend -------------------------------------------------------------------------------
export function githubBackend({ token, repo, branch = 'main', fetchImpl, onProgress } = {}) {
  const doFetch = fetchImpl || ((...a) => fetch(...a));
  const [owner, name] = String(repo || '').split('/');
  if (!owner || !name) throw new GitHubError('notfound', MESSAGES.notfound);
  const base = `${API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;
  const blobCache = new Map(); // blob sha -> parsed JSON (blobs never change)
  const treeOf = new Map();    // commit sha -> tree sha
  let refEtag = null;
  let lastRefSha = null;

  async function call(method, url, { body, accept, etag } = {}) {
    const headers = { Authorization: `Bearer ${token}`, Accept: accept || 'application/vnd.github+json', 'X-GitHub-Api-Version': API_VERSION };
    if (body) headers['Content-Type'] = 'application/json';
    if (etag) headers['If-None-Match'] = etag;
    let res;
    try {
      res = await doFetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
    } catch {
      throw new GitHubError('network', MESSAGES.network);
    }
    if (res.status === 304) return res;
    if (res.status === 401) throw new GitHubError('auth', MESSAGES.auth, 401);
    if (res.status === 403 || res.status === 429) {
      const limited = res.headers.get('x-ratelimit-remaining') === '0' || res.status === 429;
      throw new GitHubError(limited ? 'ratelimit' : 'forbidden', limited ? MESSAGES.ratelimit : MESSAGES.forbidden, res.status);
    }
    if (res.status === 404) throw new GitHubError('notfound', MESSAGES.notfound, 404);
    if (res.status === 409) throw new GitHubError('empty', MESSAGES.empty, 409);
    if (res.status === 422) return res; // the caller decides (a refused branch update = conflict)
    if (!res.ok) throw new GitHubError('other', `GitHub said ${res.status}.`, res.status);
    return res;
  }
  const json = async (res) => res.json();

  async function user() {
    return json(await call('GET', `${API}/user`));
  }

  async function head() {
    const res = await call('GET', `${base}/git/ref/heads/${encodeURIComponent(branch)}`, { etag: refEtag });
    if (res.status === 304) return lastRefSha;
    if (res.status === 422) throw new GitHubError('notfound', MESSAGES.notfound, 422);
    refEtag = res.headers.get('etag');
    lastRefSha = (await res.json()).object.sha;
    return lastRefSha;
  }

  async function treeSha(commitSha) {
    if (!treeOf.has(commitSha)) treeOf.set(commitSha, (await json(await call('GET', `${base}/git/commits/${commitSha}`))).tree.sha);
    return treeOf.get(commitSha);
  }

  async function load() {
    const sha = await head();
    const tree = await json(await call('GET', `${base}/git/trees/${await treeSha(sha)}?recursive=1`));
    if (tree.truncated) throw new GitHubError('other', 'The data repository has too many files to read in one go.');
    const files = tree.tree.filter((e) => e.type === 'blob' && /^data\/.+\.json$/.test(e.path));
    if (!files.some((f) => f.path === 'data/meta.json')) throw new GitHubError('notcrm', MESSAGES.notcrm);
    let done = 0;
    const read = await Promise.all(files.map(async (f) => {
      if (!blobCache.has(f.sha)) {
        const res = await call('GET', `${base}/git/blobs/${f.sha}`, { accept: 'application/vnd.github.raw+json' });
        blobCache.set(f.sha, JSON.parse(await res.text()));
      }
      done += 1;
      if (onProgress) onProgress(done, files.length);
      return [f.path, blobCache.get(f.sha)];
    }));
    const byPath = new Map(read);
    const interactions = [];
    for (const [p, v] of byPath) if (p.startsWith('data/interactions/')) interactions.push(...v);
    return { head: sha, meta: byPath.get('data/meta.json'), companies: byPath.get('data/companies.json') || [],
      people: byPath.get('data/people.json') || [], tasks: byPath.get('data/tasks.json') || [],
      signals: byPath.get('data/signals.json') || [], interactions };
  }

  async function commit({ message, files, state, base: parent }) {
    const entries = files.map((path) => ({ path, mode: '100644', type: 'blob', content: serialiseFile(path, state) }));
    const tree = await json(await call('POST', `${base}/git/trees`, { body: { base_tree: await treeSha(parent), tree: entries } }));
    const c = await json(await call('POST', `${base}/git/commits`, { body: { message, tree: tree.sha, parents: [parent] } }));
    const res = await call('PATCH', `${base}/git/refs/heads/${encodeURIComponent(branch)}`, { body: { sha: c.sha, force: false } });
    if (res.status === 422) return { conflict: true };
    treeOf.set(c.sha, tree.sha);
    lastRefSha = c.sha;
    refEtag = null;
    return { ok: true, head: c.sha };
  }

  async function headChanged(known) {
    return (await head()) !== known;
  }

  return { user, head, load, commit, headChanged };
}
