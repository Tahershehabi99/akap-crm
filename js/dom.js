// dom.js — the only way the app builds the page. Record content always goes in as text,
// never as HTML (BUILD_SPEC hard rule 5).

const BLOCKED = new Set(['innerHTML', 'outerHTML', 'srcdoc', 'style']);

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v === null || v === undefined || v === false) continue;
      if (BLOCKED.has(k)) throw new Error(`h(): ${k} is not allowed`);
      if (k === 'class') el.className = Array.isArray(v) ? v.filter(Boolean).join(' ') : v;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (k === 'value' || k === 'checked' || k === 'selected' || k === 'disabled' || k === 'open') el[k] = v;
      else if (k === 'href' || k === 'src') el.setAttribute(k, safeUrl(v));
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  append(el, children);
  return el;
}

export function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false || c === '') continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
}

/** Only web, mail and in-app links. Anything else (javascript:, data:) becomes a dead link. */
export function safeUrl(u) {
  // browsers ignore tabs, line breaks and spaces inside a scheme ("java\nscript:"), so remove them first
  const s = String(u || '').replace(/[\u0000- \u007f-\u009f]/g, '');
  if (!s) return '#';
  if (/^(https?:|mailto:)/i.test(s)) return s;
  if (/^[a-z][a-z0-9+.-]*:/i.test(s) || s.startsWith('//') || s.startsWith('\\')) return '#'; // any other scheme
  if (/^[#?]/.test(s) || s.startsWith('./') || s.startsWith('/')) return s;
  const first = s.split('/')[0];
  if (/^[\w-]+(\.[\w-]+)*\.[a-z]{2,}$/i.test(first)) return 'https://' + s; // a bare web address from a record
  return s; // a path inside the app, such as assets/akap-logo.png
}

export function mailto(email, subject) {
  return 'mailto:' + encodeURIComponent(email).replace(/%40/g, '@') + (subject ? '?subject=' + encodeURIComponent(subject) : '');
}
