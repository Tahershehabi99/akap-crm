// dialogs.js — log a conversation, add a follow-up, add a company or person, edit a person.
import { h } from '../dom.js?v=8eb0859dd4ad';
import { INTERACTION_TYPES, RELATIONSHIP_TYPES, search, displayName } from '../model.js?v=8eb0859dd4ad';
import * as O from '../ops.js?v=8eb0859dd4ad';

function openDialog(title, bodyNodes, { saveLabel, onSave, wide = false }) {
  const msg = h('span', { class: 'msg', role: 'alert' });
  const dlg = h('dialog', { class: wide ? 'wide' : null, 'aria-label': title });
  const form = h('form', { method: 'dialog' },
    h('div', { class: 'd-head' }, h('h2', null, title)),
    h('div', { class: 'd-body' }, bodyNodes),
    h('div', { class: 'd-foot' }, msg,
      h('button', { class: 'btn', type: 'button', onclick: () => dlg.close() }, 'Cancel'),
      h('button', { class: 'btn primary', type: 'submit' }, saveLabel)));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    try {
      msg.textContent = '';
      if (onSave() !== false) dlg.close();
    } catch (err) { msg.textContent = err.message; }
  });
  form.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); form.requestSubmit(); }
  });
  dlg.append(form);
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
  return dlg;
}

function field(label, control) { return h('label', { class: 'field' }, h('span', null, label), control); }

/** Pick a company by typing. Calls onPick(company|null). */
function companyPicker(ctx, initialId, onPick) {
  const wrap = h('div', { class: 'picker' });
  const draw = (c) => {
    if (c) {
      wrap.replaceChildren(h('div', { class: 'chosen' }, c.name,
        h('button', { class: 'btn quiet small', type: 'button', onclick: () => { onPick(null); draw(null); } }, 'Change')));
      return;
    }
    const input = h('input', { type: 'search', placeholder: 'Start typing a company name', 'aria-label': 'Company', autocomplete: 'off' });
    const opts = h('div', { class: 'opts', hidden: true });
    input.addEventListener('input', () => {
      const res = search(ctx.store.state, input.value, 10).companies;
      opts.replaceChildren(...res.map((co) => h('button', { type: 'button', onclick: () => { onPick(co); draw(co); } },
        co.name, co.country ? h('span', { class: 'explain' }, '  ' + co.country) : null)));
      opts.hidden = !res.length;
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !opts.hidden && opts.firstChild) { e.preventDefault(); opts.firstChild.click(); }
    });
    wrap.replaceChildren(input, opts);
    setTimeout(() => input.focus(), 0);
  };
  draw(initialId ? ctx.store.state.companies.get(initialId) : null);
  return wrap;
}

function segmented(options, value, onChange) {
  const wrap = h('div', { class: 'seg', role: 'group' });
  const draw = (v) => wrap.replaceChildren(...options.map((o) => h('button', { type: 'button', 'aria-pressed': String(o === v),
    onclick: () => { onChange(o); draw(o); } }, o)));
  draw(value);
  return wrap;
}

// ---- Log conversation (BUILD_SPEC 7.9) -----------------------------------------------------
export function openLogConversation(ctx, { companyId = null, personIds = [], task = null } = {}) {
  const st = ctx.store;
  const today = ctx.today();
  const v = { companyId, personIds: new Set(personIds), type: 'Call', direction: 'Outbound', topics: new Set() };

  const peopleBox = h('div', { class: 'people-pick' });
  const drawPeople = () => {
    const ppl = v.companyId ? (st.idx.peopleByCompany.get(v.companyId) || []) : [];
    if (!v.companyId) { peopleBox.replaceChildren(h('p', { class: 'explain' }, 'Choose a company first.')); return; }
    if (!ppl.length) { peopleBox.replaceChildren(h('p', { class: 'explain' }, 'No people on file at this company. You can still log it against the company.')); return; }
    peopleBox.replaceChildren(...ppl.slice().sort((a, b) => displayName(a).localeCompare(displayName(b))).map((p) => {
      const cb = h('input', { type: 'checkbox', checked: v.personIds.has(p.id) });
      cb.addEventListener('change', () => (cb.checked ? v.personIds.add(p.id) : v.personIds.delete(p.id)));
      return h('label', { class: 'check' }, cb, displayName(p), p.role ? h('span', { class: 'explain' }, p.role) : null);
    }));
  };
  drawPeople();

  const dirWrap = h('div', null, field('Direction', segmented(['Outbound', 'Inbound'], v.direction, (d) => { v.direction = d; })));
  const showDir = () => { dirWrap.hidden = !(v.type === 'Email' || v.type === 'Message'); };
  showDir();
  const date = h('input', { type: 'date', value: today, max: today });
  const notes = h('textarea', { class: 'notes-box', placeholder: 'Paste or type your notes. No structure needed.' });
  const topics = h('div', { class: 'seg' }, (st.state.meta.topics || []).map((t) => {
    const b = h('button', { type: 'button', 'aria-pressed': 'false' }, t);
    b.addEventListener('click', () => {
      const on = !v.topics.has(t);
      on ? v.topics.add(t) : v.topics.delete(t);
      b.setAttribute('aria-pressed', String(on));
    });
    return b;
  }));
  const intel = h('input', { type: 'checkbox' });
  const fuTitle = h('input', { type: 'text', placeholder: 'For example: send the sample report' });
  const fuDate = h('input', { type: 'date', value: '' });
  // Logged from a follow-up: that follow-up is normally what this conversation dealt with.
  const closeTask = task ? h('input', { type: 'checkbox', checked: true }) : null;

  openDialog('Log a conversation', [
    field('Company', companyPicker(ctx, companyId, (c) => { v.companyId = c ? c.id : null; v.personIds.clear(); drawPeople(); })),
    field('Who with (optional)', peopleBox),
    h('div', { class: 'grid2' },
      field('Type', segmented(INTERACTION_TYPES, v.type, (t) => { v.type = t; showDir(); })),
      field('Date', date)),
    dirWrap,
    field('Notes', notes),
    field('Topics (optional)', topics),
    h('label', { class: 'check' }, intel, 'Useful intelligence: show it in the market-intelligence view'),
    closeTask ? h('label', { class: 'check' }, closeTask, `Mark "${task.title}" done`) : null,
    h('div', { class: 'grid2' }, field('Next follow-up (optional)', fuTitle), field('Follow-up date', fuDate)),
  ].filter(Boolean), {
    saveLabel: 'Save conversation',
    onSave: () => {
      if (!v.companyId) throw new Error('Choose a company.');
      if (!date.value) throw new Error('Choose a date.');
      if (date.value > today) throw new Error('The date cannot be in the future.');
      const at = new Date().toISOString();
      const ops = O.logConversation(st.state, st.idx, {
        companyId: v.companyId, personIds: [...v.personIds], type: v.type, date: date.value,
        direction: v.direction, summary: notes.value.trim(), topics: [...v.topics], intel: intel.checked,
        followUp: fuTitle.value.trim() ? { title: fuTitle.value, due: fuDate.value || null } : null,
      }, st.user, at, today);
      if (closeTask && closeTask.checked) ops.push(...O.completeTask(task.id, st.user, at));
      const co = st.state.companies.get(v.companyId);
      st.dispatch(ops, `${ctx.userName()}: logged ${v.type.toLowerCase()} with ${co.name}`);
      ctx.toast('Conversation saved');
    },
  });
}

// ---- Follow-up -------------------------------------------------------------------------------
export function openAddTask(ctx, { companyId, personId = null } = {}) {
  const st = ctx.store;
  let cid = companyId;
  const title = h('input', { type: 'text', placeholder: 'What needs doing' });
  const due = h('input', { type: 'date' });
  const owner = h('select', null, (st.state.meta.users || []).map((u) => h('option', { value: u.key, selected: u.key === st.user }, u.name)));
  openDialog('Add a follow-up', [
    companyId ? null : field('Company', companyPicker(ctx, null, (c) => { cid = c ? c.id : null; })),
    field('Follow-up', title), h('div', { class: 'grid2' }, field('Due date', due), field('Whose', owner)),
  ], {
    saveLabel: 'Add follow-up',
    onSave: () => {
      if (!cid) throw new Error('Choose a company.');
      const ops = O.addTask({ title: title.value, due: due.value || null, companyId: cid, personId, owner: owner.value },
        st.user, new Date().toISOString());
      st.dispatch(ops, `${ctx.userName()}: added a follow-up for ${st.state.companies.get(cid).name}`);
    },
  });
  setTimeout(() => title.focus(), 0);
}

export function openSetDate(ctx, task) {
  const st = ctx.store;
  const due = h('input', { type: 'date', value: task.due || '' });
  openDialog('Set a date', [h('p', null, task.title), field('Due date', due)], {
    saveLabel: 'Set date',
    onSave: () => {
      if (!due.value) throw new Error('Choose a date.');
      st.dispatch(O.editFields(st.state, 'tasks', task.id, { due: due.value }, st.user, new Date().toISOString()),
        `${ctx.userName()}: dated a follow-up`);
    },
  });
}

// ---- Company and person ----------------------------------------------------------------------
export function openAddCompany(ctx) {
  const st = ctx.store;
  const name = h('input', { type: 'text' });
  const type = h('select', null, h('option', { value: '' }, 'Not set'), (st.state.meta.company_types || []).map((t) => h('option', { value: t }, t)));
  const focus = h('select', null, h('option', { value: '' }, 'Not set'), ['Helium', 'Natural Hydrogen', 'Both'].map((t) => h('option', { value: t }, t)));
  const country = h('input', { type: 'text' });
  const website = h('input', { type: 'text', placeholder: 'example.com' });
  const tier = h('select', null, h('option', { value: '' }, 'No tier'), ['A', 'B', 'C'].map((t) => h('option', { value: t }, t)));
  openDialog('Add a company', [
    field('Company name', name), h('div', { class: 'grid2' }, field('Type', type), field('Helium or hydrogen', focus)),
    h('div', { class: 'grid2' }, field('Country', country), field('Tier', tier)), field('Website', website),
  ], {
    saveLabel: 'Add company',
    onSave: () => {
      const clash = [...st.state.companies.values()].find((c) => c.name.toLowerCase() === name.value.trim().toLowerCase());
      if (clash) throw new Error(`${clash.name} is already in the CRM.`);
      const { id, ops } = O.addCompany({ name: name.value, type: type.value, focus: focus.value, country: country.value.trim(),
        website: website.value.trim(), tier: tier.value }, st.user, new Date().toISOString());
      st.dispatch(ops, `${ctx.userName()}: added company ${name.value.trim()}`);
      ctx.go(`#/company/${id}`);
    },
  });
  setTimeout(() => name.focus(), 0);
}

export function openAddPerson(ctx, { companyId = null } = {}) {
  const st = ctx.store;
  let cid = companyId;
  const name = h('input', { type: 'text' });
  const role = h('input', { type: 'text' });
  const email = h('input', { type: 'email' });
  const phone = h('input', { type: 'text' });
  const types = new Set(['Prospect']);
  const typeSeg = h('div', { class: 'seg' }, RELATIONSHIP_TYPES.map((t) => {
    const b = h('button', { type: 'button', 'aria-pressed': String(types.has(t)) }, t);
    b.addEventListener('click', () => { types.has(t) ? types.delete(t) : types.add(t); b.setAttribute('aria-pressed', String(types.has(t))); });
    return b;
  }));
  openDialog('Add a person', [
    field('Company', companyPicker(ctx, companyId, (c) => { cid = c ? c.id : null; })),
    h('div', { class: 'grid2' }, field('Name', name), field('Role', role)),
    h('div', { class: 'grid2' }, field('Email', email), field('Phone', phone)),
    field('Relationship', typeSeg),
  ], {
    saveLabel: 'Add person',
    onSave: () => {
      const e = email.value.trim().toLowerCase();
      if (e) {
        const clash = [...st.state.people.values()].find((p) => (p.email || '').toLowerCase() === e);
        if (clash) throw new Error(`${e} already belongs to ${displayName(clash)}.`);
      }
      const { id, ops } = O.addPerson({ companyId: cid, name: name.value, role: role.value.trim() || null, email: email.value,
        phone: phone.value.trim() || null, relationshipTypes: [...types] }, st.user, new Date().toISOString());
      st.dispatch(ops, `${ctx.userName()}: added ${name.value.trim() || email.value.trim()}`);
      ctx.go(`#/person/${id}`);
    },
  });
}

export function openEditPerson(ctx, person) {
  const st = ctx.store;
  const inputs = {
    name: h('input', { type: 'text', value: person.name || '' }),
    role: h('input', { type: 'text', value: person.role || '' }),
    email: h('input', { type: 'email', value: person.email || '' }),
    phone: h('input', { type: 'text', value: person.phone || '' }),
    linkedin: h('input', { type: 'text', value: person.linkedin || '' }),
  };
  const kit = h('input', { type: 'number', min: '0', step: '1', value: person.keep_in_touch_days || '', placeholder: 'For example 90' });
  const types = new Set(person.relationship_types || []);
  const typeSeg = h('div', { class: 'seg' }, RELATIONSHIP_TYPES.map((t) => {
    const b = h('button', { type: 'button', 'aria-pressed': String(types.has(t)) }, t);
    b.addEventListener('click', () => { types.has(t) ? types.delete(t) : types.add(t); b.setAttribute('aria-pressed', String(types.has(t))); });
    return b;
  }));
  openDialog('Edit person', [
    h('div', { class: 'grid2' }, field('Name', inputs.name), field('Role', inputs.role)),
    h('div', { class: 'grid2' }, field('Email', inputs.email), field('Phone', inputs.phone)),
    field('LinkedIn', inputs.linkedin), field('Relationship', typeSeg),
    field('Keep in touch every (days)', kit),
  ], {
    saveLabel: 'Save changes',
    onSave: () => {
      const changes = {};
      for (const [k, el] of Object.entries(inputs)) changes[k] = el.value.trim() || (k === 'name' ? '' : null);
      if (!changes.name && !changes.email) throw new Error('Keep a name or an email.');
      changes.relationship_types = RELATIONSHIP_TYPES.filter((t) => types.has(t));
      if (!changes.relationship_types.length) changes.relationship_types = ['Other'];
      changes.keep_in_touch_days = kit.value ? Math.max(1, parseInt(kit.value, 10)) : null;
      const ops = O.editFields(st.state, 'people', person.id, changes, st.user, new Date().toISOString())
        .filter((op) => JSON.stringify(person[op.f]) !== JSON.stringify(op.v));
      st.dispatch(ops, `${ctx.userName()}: edited ${changes.name || changes.email}`);
    },
  });
}

