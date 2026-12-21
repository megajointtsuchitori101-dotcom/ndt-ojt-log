'use strict';
(function () {
const {blank, durationLabel:label, example, fields, methods, parseRows,
  resolveDate, review, statuses, confirmedHours} = globalThis.OjtLedger;
const $ = id => document.getElementById(id);
const descriptions = {
  AMBIGUOUS:'Choose a date below.', DATE:'Correct the date.', METHOD:'Select a listed method.',
  ACTIVITY:'Describe the activity.', STATUS:'Check supervisor confirmation.',
  TIME:'Check the start and end times.', DURATION:'Enter hours from 0.01 to 24 or a time range.',
  MISMATCH:'The time range and hours differ. The total uses the range.',
  DUPLICATE:'Possible duplicate.', NO_TIMES:'Add time ranges to check for overlap.',
  OVERLAP:'The times overlap.'
};
const messages = {
  SIZE:'Keep the pasted log within 32 KB.', ROWS:'Use up to 100 entries.',
  EMPTY:'Enter at least one row.', COLUMNS:'Use all seven columns for each entry.',
  QUOTES:'Close each quoted cell before the next column.',
  CELL:'Check field lengths. Use up to 10 characters for dates, 5 for times or hours and 80 for activities.',
  FORMULA:'Remove formula prefixes from the entries.', CHARACTERS:'Remove control characters from the entries.'
};
const initial = blank();
let entries = [], totals = {}, edit = null, sample = false, dirty = false, printingBlank = false;
function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}
function action(text, fn) {
  const button = el('button', text);
  button.type = 'button';
  button.onclick = fn;
  return button;
}
function failure(err) {
  const code = Object.hasOwn(messages, err.message) ? err.message : 'INVALID';
  console.warn('[ndt-ojt] stage=entry code=' + code);
  $('error').textContent = messages[code] || 'Check the entry and try again.';
}
function writeFields(entry) {
  for (const key of fields) {
    const field = $(key);
    if (field.tagName === 'SELECT') {
      field.querySelector('[data-unrecognized]')?.remove();
      if (![...field.options].some(o => o.value === entry[key])) {
        const option = new Option('Choose', entry[key]);
        option.dataset.unrecognized = '';
        field.add(option);
      }
    }
    field.value = entry[key];
  }
}
function mode(paste) {
  $('single').setAttribute('aria-pressed', String(!paste));
  $('batch').setAttribute('aria-pressed', String(paste));
  $('entry').hidden = paste;
  $('paste').hidden = !paste;
  $('error').textContent = '';
}
function clearEditor() {
  edit = null;
  dirty = false;
  writeFields(initial);
  $('raw').value = '';
  $('error').textContent = '';
  $('cancel').hidden = true;
  $('save').textContent = 'Add entry';
  $('batch').disabled = false;
  mode(false);
}
function changeLog(rows, fictional = sample) {
  entries = rows;
  sample = fictional;
  clearEditor();
  render();
}
function editRow(row) {
  if (dirty && !confirm('Discard the unsaved entry?')) return;
  clearEditor();
  edit = row.index;
  writeFields(row);
  $('save').textContent = 'Save row ' + (edit + 1);
  $('cancel').hidden = false;
  $('batch').disabled = true;
  render();
  $('date').focus();
}
function updateRow(index, patch) {
  entries[index] = {...entries[index], ...patch};
  render();
}
// The ledger walks row pairs in order. Preserve gaps and skip the current row.
function rowReferences(peers) {
  const groups = [];
  for (let i=0; i<peers.length; i++) {
    const first = peers[i];
    while (peers[i+1] === peers[i]+1) i++;
    groups.push(first === peers[i] ? '#' + first : '#' + first + '–#' + peers[i]);
  }
  return groups.join(', ');
}
function issues(row) {
  const text = row.issues.map(key => descriptions[key]).join(' ');
  return text + (row.peers.length ? ' Compare with ' + rowReferences(row.peers) + '.' : '');
}
function period(row) {
  const range = row.start || row.end ? (row.start || '?') + ' – ' + (row.end || '?') : '';
  return [range, row.duration && row.duration + ' h entered'].filter(Boolean).join(' · ');
}
function record(row) {
  const box = el('div', undefined, 'record');
  const title = el('div');
  title.append(el('strong', '#' + (row.index + 1) + ' · ' + (row.method || '?') + ' · ' +
    (row.iso || row.date || 'Missing date')), el('p', row.activity || 'Missing activity'), el('p', period(row)));
  const amount = el('div');
  amount.append(el('strong', row.amount ? label(row.amount) : 'Unknown'), el('p', row.state, 'status ' + row.state));
  const buttons = el('div', undefined, 'actions');
  buttons.append(action('Edit', () => editRow(row)),
    action(row.excluded ? 'Restore' : 'Exclude', () => updateRow(row.index, {excluded:!row.excluded})));
  box.append(title, amount, buttons);
  if (!row.excluded && row.issues.length) box.append(el('p', issues(row), 'issue'));
  if (!row.excluded && row.issues.includes('AMBIGUOUS')) {
    const choices = el('div', undefined, 'choices actions');
    for (const order of ['US','EU']) {
      const date = resolveDate(row.date, order).iso;
      choices.append(action(order + ' ' + date, () => updateRow(row.index, {order})));
    }
    box.append(choices);
  }
  for (const button of box.querySelectorAll('button')) {
    button.setAttribute('aria-label', button.textContent + ' for row ' + (row.index + 1));
  }
  return box;
}
function methodBox(method, group) {
  const box = el('div', undefined, 'method');
  box.dataset.method = method;
  const line = el('div', undefined, 'line');
  line.append(el('h3', method), el('strong', label(group.recorded) + ' logged'));
  const counts = el('div', undefined, 'counts');
  for (const name of ['Confirmed','Pending','Review']) {
    const cell = el('span', name);
    cell.append(el('b', label(group[name.toLowerCase()])));
    counts.append(cell);
  }
  const check = el('label', 'Total on log (optional)', 'line');
  const input = el('input');
  input.inputMode = 'decimal';
  input.autocomplete = 'off';
  input.placeholder = 'Hours';
  input.setAttribute('aria-label', method + ' total on log in hours');
  input.maxLength = 8;
  input.value = totals[method] || '';
  check.append(input);
  const control = el('div');
  function compare() {
    const latest = review(entries, totals);
    const current = latest.groups[method];
    const value = confirmedHours(latest, method);
    control.replaceChildren();
    input.setAttribute('aria-invalid', String(current.mismatch));
    if (current.mismatch) control.append(el('p','Totals differ. Check the original log and use up to two decimal places.','warn'));
    else if (current.blocked) control.append(el('p','Resolve flagged rows before using these hours.','warn'));
    else if (value && !sample && !dirty && edit === null && current.confirmed % 3) {
      const note = current.pending ? ' The log total also includes pending time.' : '';
      control.append(el('p', 'Rounding confirmed time down to two decimal places gives ' +
        value.hundredths / 100 + ' h.' + note));
    }
  }
  input.oninput = () => {
    totals[method] = input.value;
    compare();
  };
  control.setAttribute('aria-live','polite');
  box.append(line, counts, check, control);
  if (group.excluded) box.append(el('p', label(group.excluded) + ' excluded'));
  compare();
  return box;
}
function render() {
  const result = review(entries, totals);
  const n = result.rows.length;
  const count = state => result.rows.filter(row => row.state === state).length;
  $('empty').hidden = !!n;
  $('details').hidden = !n;
  $('print').disabled = !n || dirty || edit !== null;
  $('example').disabled = dirty;
  const practiceOnly = sample && edit === null;
  for (const id of [...fields, 'save']) $(id).disabled = practiceOnly;
  $('import').textContent = n ? 'Replace log' : 'Check rows';
  $('notice').textContent = (sample ? 'Fictional example. Reset to start your own log. ' : '') +
    (n ? n + (n === 1 ? ' entry' : ' entries') + ' · ' + count('review') + ' to review · ' +
      count('pending') + ' pending · ' + count('excluded') + ' excluded. ' : '') +
    (dirty || edit !== null ? 'Finish or cancel your changes before printing.' : '');
  $('records').replaceChildren(...result.rows.map(record));
  $('totals').replaceChildren(...Object.entries(result.groups).map(([m,g]) => methodBox(m,g)));
}

function table(headings, rows) {
  const grid = el('table');
  const head = grid.createTHead().insertRow();
  for (const name of headings) head.append(el('th', name));
  const body = grid.createTBody();
  for (const values of rows) {
    const row = body.insertRow();
    for (const value of values) row.insertCell().textContent = value;
  }
  return grid;
}
function printView() {
  const paper = $('paper');
  const blankSheet = printingBlank || !entries.length;
  paper.replaceChildren(el('h1', blankSheet ? 'NDT on-the-job training log' : 'NDT OJT supervisor review'));
  if (blankSheet) {
    paper.append(el('p','Trainee reference ______________________   Period ______________________'));
    const grid = table(['Date','Method','Start','End','Hours','Activity','Confirmation'],
      Array.from({length:14}, () => Array(7).fill('')));
    grid.className = 'empty';
    paper.append(grid);
  } else {
    const result = review(entries, totals);
    if (sample) paper.append(el('strong','Fictional example'));
    if (dirty || edit !== null) paper.append(el('strong','Only saved entries are included.'));
    paper.append(el('h2','Hours by method'),table(
      ['Method','Confirmed','Pending','Review','Excluded','Logged','On log'],
      Object.entries(result.groups).map(([m,g]) =>
        [m, ...['confirmed','pending','review','excluded','recorded'].map(k => label(g[k])),
          g.mismatch ? 'Check total' : totals[m] || '—'])));
    paper.append(el('p','Logged hours include pending and review entries. Rows without a valid method or duration need review before you can rely on totals.'));
    const entriesTable = table(
      ['Row','Date','Method','Time or hours','Activity','Duration','Status','Review'],
      result.rows.map(r => [r.index+1, r.iso || r.date, r.method, period(r), r.activity,
        r.amount ? label(r.amount) : '?', r.status, r.state === 'review' ? issues(r) : r.state]));
    entriesTable.className = 'entries';
    paper.append(el('h2','Entries'),entriesTable);
  }
  const checks = el('div', undefined, 'checks');
  checks.append(el('h2','Supervisor checklist'));
  for (const text of [
    'Match dates, activities and methods to the original records.',
    'Resolve missing time ranges, duplicates, overlaps and exclusions.',
    'Reconcile method totals and verify each confirmation against the signed log.',
    'Check the employer’s written practice before counting hours as experience.'
  ]) checks.append(el('p', '[   ]  ' + text));
  checks.append(el('p','Review notes ___________________________________________________________'));
  checks.append(el('p','This worksheet does not certify training hours or award certification.'));
  paper.append(checks);
}
function startPrint(asBlank) {
  printingBlank = asBlank;
  printView();
  window.print();
  printingBlank = false;
}
window.addEventListener('beforeprint', printView);
window.addEventListener('afterprint', () => $('paper').replaceChildren());
$('print').onclick = () => startPrint(false);
$('blank').onclick = () => startPrint(true);
for (const [id, values] of Object.entries({method:methods, status:statuses})) {
  const control = el('select');
  control.id = id;
  for (const value of values) control.add(new Option(value[0].toUpperCase()+value.slice(1),value));
  $(id+'-field').append(control);
}
function resetLog() {
  totals = {};
  $('paper').replaceChildren();
  changeLog([], false);
}
$('reset').onclick = () => {
  if ((entries.length || dirty) && !confirm('Clear this log and any unsaved changes?')) return;
  resetLog();
  $('date').focus();
};
$('example').onclick = () => {
  if (entries.length || dirty) return;
  changeLog(parseRows(example), true);
};
$('save').onclick = () => {
  const next = entries.slice();
  const entry = Object.fromEntries(fields.map(k => [k, $(k).value]));
  if (edit === null) next.push(entry);
  else {
    const old = next[edit];
    next[edit] = {...entry, excluded:old.excluded, order:old.date === entry.date ? old.order : undefined};
  }
  try {
    if (Object.keys(initial).every(key => entry[key] === initial[key])) throw new Error('EMPTY');
    review(next);
  } catch (error) { failure(error); return; }
  changeLog(next);
};
$('import').onclick = () => {
  let rows;
  try { rows = parseRows($('raw').value); }
  catch (error) { failure(error); return; }
  if (entries.length && !confirm('Replace all entries and method totals with these rows?')) return;
  totals = {};
  const fixture = parseRows(example);
  const isExample = rows.length === fixture.length &&
    rows.every((r,i) => fields.every(key => r[key] === fixture[i][key]));
  changeLog(rows, isExample);
};
function switchMode(paste) {
  if (dirty && !confirm('Discard the unsaved entry?')) return;
  clearEditor();
  mode(paste);
  render();
}
$('batch').onclick = () => { if ($('paste').hidden) switchMode(true); };
$('single').onclick = () => { if ($('entry').hidden) switchMode(false); };
$('cancel').onclick = () => { clearEditor(); render(); };
document.querySelector('.input').addEventListener('input', () => {
  if (!dirty) {
    dirty = true;
    if (!$('entry').hidden) {
      $('cancel').hidden = false;
      $('cancel').textContent = edit === null ? 'Clear entry' : 'Cancel edit';
    }
    render();
  }
  $('error').textContent = '';
});
window.addEventListener('pagehide', resetLog);
clearEditor();
render();

})();
