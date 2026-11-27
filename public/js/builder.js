// step-by-step pc builder. STEPS, problems and blocker come from build-rules.js

import { createRig } from './rig3d.js';

const SAVE_KEY = 'partwise.build';
let catalog = [];
let build = {};      // slot -> product
let step = 0;        // STEPS.length means the review screen

const rig = createRig(document.getElementById('rigView'));

function money(n) {
  return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function qty(slot) {
  return STEPS.find(function (s) { return s.slot === slot; }).qty || 1;
}

function total() {
  return Object.keys(build).reduce(function (sum, slot) { return sum + build[slot].price * qty(slot); }, 0);
}

function save() {
  const ids = {};
  Object.keys(build).forEach(function (slot) { ids[slot] = build[slot].id; });
  localStorage.setItem(SAVE_KEY, JSON.stringify(ids));
}

function el(tag, className, textContent) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (textContent !== undefined) node.textContent = textContent;
  return node;
}

function pick(slot, p) {
  build[slot] = p;
  rig.set(slot, p);
  save();
  render();
}

function renderSteps() {
  const list = document.getElementById('stepList');
  list.textContent = '';
  STEPS.concat([{ title: 'Review' }]).forEach(function (s, i) {
    const done = s.slot ? Boolean(build[s.slot]) : false;
    const li = el('li', (i === step ? 'current' : '') + (done ? ' done' : ''));
    const btn = el('button');
    btn.type = 'button';
    if (i === step) btn.setAttribute('aria-current', 'step');
    // can jump to any step up to the first empty one
    btn.disabled = i > firstEmpty();
    const dot = el('span', 'dot');
    if (done) {
      const check = el('i', 'bi bi-check-lg');
      check.setAttribute('aria-hidden', 'true');
      dot.appendChild(check);
    } else {
      dot.textContent = i + 1;
    }
    btn.append(dot, el('span', 'lbl', s.title));
    btn.title = s.slot && build[s.slot] ? s.title + ': ' + build[s.slot].description : s.title;
    btn.addEventListener('click', function () { step = i; render(); });
    li.appendChild(btn);
    list.appendChild(li);
  });
}

function firstEmpty() {
  const i = STEPS.findIndex(function (s) { return !build[s.slot]; });
  return i === -1 ? STEPS.length : i;
}

function thumb(p) {
  const box = el('span', 'part-thumb');
  const img = el('img');
  img.src = p.image || '';
  img.alt = '';
  img.loading = 'lazy';
  box.appendChild(img);
  return box;
}

function optionCard(s, p) {
  const chosen = build[s.slot] && build[s.slot].id === p.id;
  const reason = chosen ? '' : blocker(s.slot, p, build, catalog);
  const btn = el('button', 'list-group-item list-group-item-action d-flex align-items-center gap-3 py-3' + (chosen ? ' active' : ''));
  btn.type = 'button';
  btn.disabled = Boolean(reason);
  btn.setAttribute('role', 'radio');
  btn.setAttribute('aria-checked', String(Boolean(chosen)));
  const info = el('span', 'd-flex flex-column gap-1 flex-grow-1 min-w-0');
  info.appendChild(el('span', 'fw-semibold small lh-sm', p.description));
  // specs as badges instead of one long sentence
  const chips = el('span', 'd-flex flex-wrap gap-1');
  (p.additionalInfo || '').split(';').slice(0, 3).forEach(function (spec) {
    if (spec.trim()) chips.appendChild(el('span', 'badge rounded-pill text-bg-light fw-normal', spec.trim()));
  });
  info.appendChild(chips);
  if (reason) {
    const warn = el('span', 'small fw-semibold text-danger');
    const icon = el('i', 'bi bi-slash-circle me-1');
    icon.setAttribute('aria-hidden', 'true');
    warn.append(icon, reason);
    info.appendChild(warn);
  }
  const side = el('span', 'd-flex flex-column align-items-end gap-1 text-nowrap');
  side.appendChild(el('span', 'fw-bold', money(p.price)));
  if (s.qty) side.appendChild(el('span', 'small', '×' + s.qty));
  const tick = el('i', 'bi ' + (chosen ? 'bi-check-circle-fill' : 'bi-circle') + ' fs-5');
  tick.setAttribute('aria-hidden', 'true');
  side.appendChild(tick);
  btn.append(thumb(p), info, side);
  btn.addEventListener('click', function () { pick(s.slot, p); });
  return btn;
}

function renderPicker() {
  const s = STEPS[step];
  document.getElementById('stepNum').textContent = 'Step ' + (step + 1) + ' of ' + STEPS.length;
  document.getElementById('stepTitle').textContent = 'Choose your ' + s.title.toLowerCase();
  document.getElementById('stepHint').textContent = s.hint;
  const list = document.getElementById('options');
  list.textContent = '';
  catalog.filter(function (p) { return p.category === s.category; })
    .sort(function (a, b) { return a.price - b.price; })
    .forEach(function (p) { list.appendChild(optionCard(s, p)); });
  document.getElementById('backBtn').disabled = step === 0;
  const next = document.getElementById('nextBtn');
  next.disabled = !build[s.slot];
  next.innerHTML = (step === STEPS.length - 1 ? 'Review build' : 'Next') + '<i class="bi bi-arrow-right ms-1" aria-hidden="true"></i>';
}

function renderReview() {
  const rows = document.getElementById('reviewRows');
  rows.textContent = '';
  STEPS.forEach(function (s) {
    const p = build[s.slot];
    const li = el('li', 'list-group-item d-flex align-items-center gap-3');
    const info = el('span', 'd-flex flex-column flex-grow-1 min-w-0');
    info.append(el('span', 'small text-body-secondary', s.title),el('span', 'fw-semibold small lh-sm', p.description));
    const price = el('span', 'd-flex flex-column align-items-end text-nowrap');
    price.appendChild(el('span', 'fw-bold', money(p.price * qty(s.slot))));
    if (qty(s.slot) > 1) price.appendChild(el('span', 'small text-body-secondary', qty(s.slot) + ' × ' + money(p.price)));
    li.append(thumb(p), info, price);
    rows.appendChild(li);
  });
  document.getElementById('reviewTotal').textContent = money(total());
  const issues = problems(build);
  const box = document.getElementById('reviewIssues');
  box.hidden = issues.length === 0;
  box.textContent = issues.map(function (x) { return x.message; }).join('. ');
  document.getElementById('addBuild').disabled = issues.length > 0;
}

function render() {
  const reviewing = step === STEPS.length;
  document.getElementById('pickerPane').hidden = reviewing;
  document.getElementById('reviewPane').hidden = !reviewing;
  renderSteps();
  if (reviewing) renderReview();
  else renderPicker();
  document.getElementById('buildTotal').textContent = money(total());
}

document.getElementById('backBtn').addEventListener('click', function () { step--; render(); });
document.getElementById('nextBtn').addEventListener('click', function () { step++; render(); });
document.getElementById('editBuild').addEventListener('click', function () { step = 0; render(); });

document.getElementById('resetBuild').addEventListener('click', function () {
  if (!confirm('Start over with an empty build?')) return;
  build = {};
  rig.clear();
  save();
  step = 0;
  render();
});

document.getElementById('addBuild').addEventListener('click', function () {
  STEPS.forEach(function (s) { cartAdd(build[s.slot], qty(s.slot)); });
  window.location.href = 'cart.html';
});

fetch('/api/products')
  .then(function (res) { return res.json(); })
  .then(function (data) {
    catalog = data;
    // restore the saved build, one part at a time so it assembles on load
    const saved = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}');
    STEPS.forEach(function (s, i) {
      const p = catalog.find(function (x) { return x.id === saved[s.slot]; });
      if (!p) return;
      build[s.slot] = p;
      setTimeout(function () { rig.set(s.slot, p); }, i * 250);
    });
    step = firstEmpty();
    render();
  })
  .catch(function () {
    document.getElementById('options').innerHTML = '<p class="alert alert-danger mb-0">Could not reach the server. Run <code>npm start</code> and reload.</p>';
  });
