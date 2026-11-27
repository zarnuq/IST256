// who's logged in. whenSession resolves to the member (or null); the navbar's account slot
// shows Log in / Join now until we know, then swaps to the member's menu

const whenSession = fetch('/api/me')
  .then(function (res) { return res.ok ? res.json() : null; })
  .catch(function () { return null; });

function logOut() {
  fetch('/api/logout', { method: 'POST' }).then(function () { window.location.href = 'index.html'; });
}

function accountMenu(user) {
  const menu = document.createElement('div');
  menu.className = 'dropdown';
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'btn btn-outline-dark dropdown-toggle';
  toggle.setAttribute('data-bs-toggle', 'dropdown');
  toggle.setAttribute('aria-expanded', 'false');
  const icon = document.createElement('i');
  icon.className = 'bi bi-person-circle me-1';
  icon.setAttribute('aria-hidden', 'true');
  toggle.append(icon, user.fullName.split(' ')[0]);

  const list = document.createElement('ul');
  list.className = 'dropdown-menu dropdown-menu-end';
  const header = document.createElement('li');
  header.innerHTML = '<h6 class="dropdown-header"></h6>';
  header.firstChild.textContent = user.email;
  list.appendChild(header);
  [['members.html', 'bi-people', 'Members'], ['returns.html', 'bi-arrow-return-left', 'My returns']].forEach(function (link) {
    const li = document.createElement('li');
    li.innerHTML = '<a class="dropdown-item" href="' + link[0] + '"><i class="bi ' + link[1] + ' me-2" aria-hidden="true"></i>' + link[2] + '</a>';
    list.appendChild(li);
  });
  const divider = document.createElement('li');
  divider.innerHTML = '<hr class="dropdown-divider">';
  const out = document.createElement('li');
  out.innerHTML = '<button type="button" class="dropdown-item"><i class="bi bi-box-arrow-right me-2" aria-hidden="true"></i>Log out</button>';
  out.firstChild.addEventListener('click', logOut);
  list.append(divider, out);

  menu.append(toggle, list);
  return menu;
}

function onReady(fn) {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn);
  else fn();
}

whenSession.then(function (user) {
  onReady(function () {
    const slot = document.getElementById('accountNav');
    if (user && slot) slot.replaceChildren(accountMenu(user));
  });
});
