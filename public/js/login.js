// login page

const loginForm = document.getElementById('loginForm');
const loginAlert = document.getElementById('formAlert');

// only go back to one of our own pages after logging in (no open redirects)
function nextPage() {
  const next = new URLSearchParams(window.location.search).get('next') || '';
  return /^[a-z]+\.html$/.test(next) ? next : 'index.html';
}

loginForm.addEventListener('submit', function (event) {
  event.preventDefault();
  const email = loginForm.elements.email.value.trim();
  const password = loginForm.elements.password.value;
  if (!email || !password) {
    loginAlert.className = 'alert alert-danger';
    loginAlert.textContent = 'Enter your email and password.';
    return;
  }
  const button = document.getElementById('loginBtn');
  button.disabled = true;
  fetch('/api/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: email, password: password })
  }).then(function (res) {
    return res.json().then(function (data) {
      if (!res.ok) throw new Error(data.errors.join(' '));
      window.location.href = nextPage();
    });
  }).catch(function (err) {
    loginAlert.className = 'alert alert-danger';
    loginAlert.textContent = err.message === 'Failed to fetch' ? 'Could not reach the server.' : err.message;
    loginForm.elements.password.value = '';
    loginForm.elements.password.focus();
    button.disabled = false;
  });
});
