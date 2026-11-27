// signup page: creates the account in mongodb (POST /api/signup) and logs the new member in

const signupForm = document.getElementById('signupForm');
const formAlert = document.getElementById('formAlert');

// type = success or danger
function showAlert(type, message) {
  formAlert.className = 'alert alert-' + type;
  formAlert.textContent = message;
}

signupForm.addEventListener('submit', function (event) {
  event.preventDefault();
  const data = readForm(signupForm);
  const errors = validateMember(data);
  data.password = signupForm.elements.password.value;
  if (data.password.length < 8) errors.password = 'Password must be at least 8 characters.';
  if (signupForm.elements.confirm.value !== data.password) errors.confirm = "Passwords don't match.";

  showErrors(signupForm, errors);
  if (Object.keys(errors).length > 0) {
    showAlert('danger', 'Please fix the highlighted fields.');
    return;
  }

  fetch('/api/signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  }).then(function (res) {
    return res.json().then(function (body) {
      if (res.status === 409) {
        showErrors(signupForm, { email: body.errors[0] });
        throw new Error('Please fix the highlighted fields.');
      }
      if (!res.ok) throw new Error(body.errors.join(' '));
      showAlert('success', 'Welcome, ' + body.fullName + '! Your account was created.');
      setTimeout(function () { window.location.href = 'members.html'; }, 1200);
    });
  }).catch(function (err) {
    showAlert('danger', err.message === 'Failed to fetch' ? 'Could not reach the server.' : err.message);
  });
});

// clear errors when Clear form is clicked
signupForm.addEventListener('reset', function () {
  showErrors(signupForm, {});
  formAlert.className = '';
  formAlert.textContent = '';
});
