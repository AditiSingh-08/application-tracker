const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const $ = id => document.getElementById(id);
const form = $('entry'), f = form.elements;
let rows = [], editing = null, watching = null;

const say = t => $('msg').textContent = t || '';
const today = () => new Date().toLocaleDateString('en-CA');

function show(session) {
  $('login').hidden = !!session;
  $('app').hidden = !session;
  if (session && !watching) {
    watching = db.channel('apps')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'applications' }, load)
      .subscribe();
    reset();
    load();
  }
  if (!session) {
    if (watching) db.removeChannel(watching);
    watching = null; rows = []; $('list').textContent = '';
  }
}

async function load() {
  const { data, error } = await db.from('applications').select('*').order('date', { ascending: false }).order('id', { ascending: false });
  if (error) return say(error.message);
  rows = data;
  const chosen = f.old.value;
  f.old.replaceChildren(new Option('None', ''));
  const seen = new Set();
  rows.forEach(r => {
    if (r.resume_path && !seen.has(r.resume_path)) {
      seen.add(r.resume_path);
      f.old.add(new Option(r.resume_name, r.resume_path));
    }
  });
  f.old.value = seen.has(chosen) ? chosen : '';
  render();
}

function el(tag, text, cls) {
  const n = document.createElement(tag);
  n.textContent = text || '';
  if (cls) n.className = cls;
  return n;
}

function button(text, fn) {
  const b = el('button', text, 'alt');
  b.type = 'button';
  b.onclick = fn;
  return b;
}

function render() {
  const q = $('search').value.toLowerCase();
  const found = rows.filter(r => [r.company, r.type, r.role, r.email, r.status, r.notes, r.added_by].join(' ').toLowerCase().includes(q));
  $('count').textContent = found.length;
  $('empty').hidden = found.length > 0;
  $('empty').textContent = rows.length ? 'No matching applications.' : 'No applications yet. Add your first one above.';
  $('table').hidden = !found.length;
  $('list').replaceChildren(...found.map(r => {
    const tr = el('tr', '', 'item');
    const cell = (label, ...nodes) => {
      const td = el('td');
      td.dataset.label = label;
      const box = el('div');
      box.append(...(nodes.length ? nodes : ['-']));
      td.append(box);
      tr.append(td);
    };
    const text = v => v ? [v] : [];
    const name = [el('strong', r.company)];
    if (r.added_by) name.push(el('small', 'by ' + r.added_by.split('@')[0]));
    cell('Company', ...name);
    cell('Type', ...text(r.type));
    cell('Role', ...text(r.role));
    cell('Email used', ...text(r.email));
    cell('Date', ...text(r.date && r.date.split('-').reverse().join('-')));
    const tag = el('span', r.status, 'tag');
    tag.dataset.status = r.status;
    cell('Status', tag);
    const open = r.resume_path ? button('PDF', () => openResume(r.resume_path)) : null;
    if (open) open.title = r.resume_name;
    cell('Resume', ...(open ? [open] : []));
    cell('Notes', ...text(r.notes));
    cell('Actions', button('Edit', () => edit(r)), button('Delete', () => remove(r)));
    return tr;
  }));
}

async function openResume(path) {
  const tab = window.open('', '_blank');
  const { data, error } = await db.storage.from('resumes').createSignedUrl(path, 300);
  if (error) { if (tab) tab.close(); return say(error.message); }
  if (tab) tab.location = data.signedUrl; else location = data.signedUrl;
}

function reset() {
  form.reset();
  editing = null;
  f.date.value = today();
  $('formTitle').textContent = 'Add application';
  $('cancel').hidden = true;
}

function edit(r) {
  reset();
  editing = r.id;
  ['company', 'type', 'role', 'email', 'date', 'status', 'notes'].forEach(k => f[k].value = r[k] || '');
  f.old.value = r.resume_path || '';
  $('formTitle').textContent = 'Edit application';
  $('cancel').hidden = false;
  form.scrollIntoView();
}

async function remove(r) {
  if (!confirm('Delete the entry for ' + r.company + '?')) return;
  const { error } = await db.from('applications').delete().eq('id', r.id);
  if (error) return say(error.message);
  load();
}

form.onsubmit = async e => {
  e.preventDefault();
  say('');
  $('save').disabled = true;
  try {
    const row = {};
    ['company', 'type', 'role', 'email', 'date', 'status', 'notes'].forEach(k => row[k] = f[k].value.trim());
    const file = f.file.files[0];
    if (file) {
      const path = crypto.randomUUID() + '.pdf';
      const up = await db.storage.from('resumes').upload(path, file, { contentType: 'application/pdf' });
      if (up.error) throw up.error;
      row.resume_path = path;
      row.resume_name = file.name;
    } else {
      row.resume_path = f.old.value || null;
      row.resume_name = f.old.value ? f.old.selectedOptions[0].text : null;
    }
    const table = db.from('applications');
    const { error } = editing ? await table.update(row).eq('id', editing) : await table.insert(row);
    if (error) throw error;
    reset();
    await load();
  } catch (err) {
    say(err.message);
  } finally {
    $('save').disabled = false;
  }
};

$('login').onsubmit = async e => {
  e.preventDefault();
  say('');
  const x = e.target.elements;
  const { error } = await db.auth.signInWithPassword({ email: x.email.value.trim(), password: x.password.value });
  if (error) return say(error.message);
  e.target.reset();
};

$('csv').onclick = () => {
  const keys = ['company', 'type', 'role', 'email', 'date', 'status', 'notes', 'resume_name', 'added_by'];
  const cell = v => {
    let s = String(v || '');
    if (/^[=+\-@]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  };
  const text = [keys, ...rows.map(r => keys.map(k => r[k]))].map(a => a.map(cell).join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + text], { type: 'text/csv' }));
  a.download = 'applications.csv';
  a.click();
};

$('search').oninput = render;
$('cancel').onclick = reset;
$('out').onclick = () => db.auth.signOut();
db.auth.onAuthStateChange((_event, session) => setTimeout(() => show(session)));
