// members page
const memberRows = document.getElementById('memberRows');
const memberCount = document.getElementById('memberCount');
const searchInput = document.getElementById('searchInput');
const jsonView = document.getElementById('jsonView');

// textContent not innerHTML so nobody can inject html
function addCell(row, text) {
  const cell = document.createElement('td');
  cell.textContent = text;
  row.appendChild(cell);
}

function makeButton(label, style, onClick) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn btn-sm ' + style;
  button.textContent = label;
  button.addEventListener('click', onClick);
  return button;
}

let members = [];
let me = null;

function render() {
  const search = searchInput.value.toLowerCase();
  const shown = members.filter(function (m) {
    return (m.fullName + ' ' + m.email + ' ' + m.phone + ' ' + m.address).toLowerCase().includes(search);
  });

  memberCount.textContent = members.length;
  jsonView.textContent = JSON.stringify(members, null, 2);
  memberRows.textContent = '';

  if (shown.length === 0) {
    const row = memberRows.insertRow();
    addCell(row, members.length === 0 ? 'No members yet.' : 'No members match your search.');
    row.cells[0].colSpan = 9;
    return;
  }

  shown.forEach(function (m, index) {
    const mine = m.id === me.id;
    const row = memberRows.insertRow();
    if (mine) row.className = 'table-primary';
    addCell(row, index + 1);
    addCell(row, m.fullName + (mine ? ' (you)' : ''));
    addCell(row, m.email);
    addCell(row, m.phone || '-');
    addCell(row, m.age);
    addCell(row, m.address);
    addCell(row, m.role);
    addCell(row, new Date(m.createdAt).toLocaleDateString());

    // members can only edit or delete their own account (the server enforces it too)
    const actions = document.createElement('td');
    actions.className = 'text-end text-nowrap';
    if (mine) {
      actions.append(
        makeButton('Edit', 'btn-primary me-1', function () { openEdit(m); }),
        makeButton('Delete', 'btn-outline-danger', function () { removeAccount(m); })
      );
    } else {
      actions.textContent = '-';
    }
    row.appendChild(actions);
  });
}

function load() {
  fetch('/api/users').then(function (res) { return res.json(); }).then(function (data) {
    members = data;
    render();
  });
}

searchInput.addEventListener('input', render);

// edit modal
const editForm = document.getElementById('editForm');
const editModal = new bootstrap.Modal(document.getElementById('editModal'));

function openEdit(member) {
  FIELDS.forEach(function (name) {
    editForm.elements[name].value = member[name];
  });
  showErrors(editForm, {});
  editModal.show();
}

function removeAccount(member) {
  if (!confirm('Delete your account, ' + member.fullName + '? This logs you out.')) return;
  fetch('/api/users/' + member.id, { method: 'DELETE' }).then(function () {
    window.location.href = 'index.html';
  });
}

editForm.addEventListener('submit', function (event) {
  event.preventDefault();
  const data = readForm(editForm);
  const errors = validateMember(data);
  showErrors(editForm, errors);
  if (Object.keys(errors).length > 0) return;

  fetch('/api/users/' + me.id, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  }).then(function (res) {
    return res.json().then(function (body) {
      if (res.status === 409) return showErrors(editForm, { email: body.errors[0] });
      if (!res.ok) return alert(body.errors.join(' '));
      editModal.hide();
      load();
    });
  });
});

whenSession.then(function (user) {
  me = user;
  document.getElementById('membersGate').classList.toggle('d-none', Boolean(user));
  document.getElementById('membersCard').classList.toggle('d-none', !user);
  if (user) load();
});
