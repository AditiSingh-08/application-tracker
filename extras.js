// Summary cards (tap to filter), company initials and a board view.
const STAGES = ['Applied', 'Assessment', 'Interview', 'Offer', 'Rejected'];
let stage = '', view = 'table';
try { view = localStorage.getItem('view') || 'table'; } catch (e) {}

const stats = el('div', '', 'stats');
$('app').prepend(stats);
const toggle = el('div', '', 'toggle');
const board = el('div', '', 'board');
$('empty').before(toggle);
$('table').after(board);

function initials(name) {
  const i = el('span', name.trim().slice(0, 1).toUpperCase(), 'avatar');
  i.style.background = 'hsl(' + [...name].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 360, 0) + ' 55% 38%)';
  return i;
}

function choice(box, label, active, fn) {
  const b = el('button', '', active ? 'on' : '');
  b.type = 'button';
  b.setAttribute('aria-pressed', active);
  b.append(...label);
  b.onclick = fn;
  box.append(b);
}

function boardCard(r) {
  const card = el('article', '', 'job');
  const head = el('div', '', 'jobhead');
  head.append(initials(r.company), el('strong', r.company));
  const move = el('select');
  move.setAttribute('aria-label', 'Move ' + r.company + ' to another stage');
  STAGES.forEach(s => move.add(new Option(s, s, false, s === r.status)));
  move.onchange = async () => {
    const { error } = await db.from('applications').update({ status: move.value }).eq('id', r.id);
    if (error) say(error.message);
    load();
  };
  card.append(head, el('small', [r.role, r.type].filter(Boolean).join(' · ')), el('small', r.date.split('-').reverse().join('-')), move);
  if (r.resume_path) card.append(button('PDF', () => openResume(r.resume_path)));
  card.append(button('Edit', () => edit(r)));
  return card;
}

const tableRender = render;
render = function () {
  const all = rows;
  stats.replaceChildren();
  ['', ...STAGES].forEach(s => {
    const n = s ? all.filter(r => r.status === s).length : all.length;
    choice(stats, [el('b', String(n)), el('span', s || 'Total')], stage === s, () => { stage = s; render(); });
    stats.lastChild.dataset.status = s || 'Total';
  });
  toggle.replaceChildren();
  ['table', 'board'].forEach(v => choice(toggle, [v === 'table' ? 'Table' : 'Board'], view === v, () => {
    view = v;
    try { localStorage.setItem('view', v); } catch (e) {}
    render();
  }));

  rows = stage ? all.filter(r => r.status === stage) : all;
  tableRender();
  const q = $('search').value.toLowerCase();
  const found = rows.filter(r => [r.company, r.type, r.role, r.email, r.status, r.notes, r.added_by].join(' ').toLowerCase().includes(q));
  rows = all;
  if (all.length && !found.length) $('empty').textContent = 'No matching applications.';

  [...$('list').children].forEach((tr, i) => tr.firstChild.prepend(initials(found[i].company)));
  if (view === 'board') $('table').hidden = true;
  board.hidden = view !== 'board' || !found.length;
  board.replaceChildren(...(stage ? [stage] : STAGES).map(s => {
    const col = el('div', '', 'column');
    const list = found.filter(r => r.status === s);
    col.dataset.status = s;
    col.append(el('h3', s + ' (' + list.length + ')'), ...list.map(boardCard));
    return col;
  }));
};
$('search').oninput = () => render();
