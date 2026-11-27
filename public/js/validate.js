// member form validation

const FIELDS = ['fullName', 'email', 'age', 'phone', 'address'];

function readForm(form) {
  const data = {};
  FIELDS.forEach(function (name) {
    data[name] = form.elements[name].value.trim();
  });
  data.email = data.email.toLowerCase();
  return data;
}

// returns {field: error message}, empty if valid
function validateMember(member) {
  const errors = {};
  // just the digits so (814) 555-1234 works
  const phoneDigits = member.phone.replace(/\D/g, '');

  if (!/^[A-Za-z .'-]{2,60}$/.test(member.fullName)) {
    errors.fullName = 'Name must be 2 to 60 letters (spaces, hyphens and apostrophes are fine).';
  }
  // basic a@b.c check
  if (!/^\S+@\S+\.\S+$/.test(member.email)) {
    errors.email = 'Enter a valid email, like name@example.com.';
  }
  if (!/^\d+$/.test(member.age) || member.age < 13 || member.age > 120) {
    errors.age = 'Age must be a whole number from 13 to 120.';
  }
  // phone is optional
  if (member.phone && (phoneDigits.length < 10 || phoneDigits.length > 15)) {
    errors.phone = 'Phone number must have 10 to 15 digits.';
  }
  if (member.address.length < 5 || member.address.length > 120) {
    errors.address = 'Address must be 5 to 120 characters.';
  }
  return errors;
}

// bootstrap is-invalid + message on every named input, focus first bad field
function showErrors(form, errors) {
  form.querySelectorAll('input[name]').forEach(function (input) {
    input.classList.toggle('is-invalid', Boolean(errors[input.name]));
    input.nextElementSibling.textContent = errors[input.name] || '';
  });
  const firstBad = form.querySelector('.is-invalid');
  if (firstBad) firstBad.focus();
}

if (typeof module !== 'undefined') module.exports = { FIELDS: FIELDS, validateMember: validateMember };
