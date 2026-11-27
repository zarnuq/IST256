// start the server first (npm start), then run: npm test

const URL = 'http://localhost:' + (process.env.PORT || 3000) + '/api/';

// each "browser" keeps its own session cookie
function browser() {
  return { cookie: '' };
}
const guest = browser();

async function call(path, method, body, who) {
  who = who || guest;
  const res = await fetch(URL + path, {
    method: method || 'GET',
    headers: { 'Content-Type': 'application/json', Cookie: who.cookie },
    body: body ? JSON.stringify(body) : undefined
  });
  const set = res.headers.getSetCookie().find(function (c) { return c.startsWith('pw_session='); });
  if (set) who.cookie = set.split(';')[0];
  return { status: res.status, data: await res.json(), setCookie: set || '' };
}

function check(name, condition) {
  console.log((condition ? 'PASS ' : 'FAIL ') + name);
}

function member(email) {
  return { fullName: 'Test User', email: email, age: '30', phone: '', address: '1 Main St, State College', password: 'correct horse' };
}

async function main() {
  // products
  const product = { id: 'TEST-1', description: 'Test SSD', category: 'Storage', unit: 'Each', price: 50 };
  await call('products/TEST-1', 'DELETE');
  let r = await call('products', 'POST', product);
  check('create product returns 201', r.status === 201);
  r = await call('products', 'POST', product);
  check('duplicate product id returns 400', r.status === 400);
  r = await call('products', 'POST', { id: 'TEST-2' });
  check('product with missing fields returns 400', r.status === 400);
  r = await call('products/TEST-1', 'PUT', { price: 60 });
  check('update product price', r.data.price === 60);
  r = await call('products/TEST-1', 'PUT', { price: -5 });
  check('negative price returns 400', r.status === 400);
  r = await call('products/TEST-1', 'DELETE');
  check('delete product returns 200', r.status === 200);
  r = await call('products/TEST-1', 'DELETE');
  check('delete missing product returns 404', r.status === 404);

  // accounts
  const a = browser(), b = browser();
  const emailA = 'a' + Date.now() + '@test.com', emailB = 'b' + Date.now() + '@test.com';
  r = await call('signup', 'POST', member(emailA), a);
  check('signup returns 201 and logs in', r.status === 201 && a.cookie !== '');
  check('signup never sends the password hash', !('passwordHash' in r.data));
  check('session cookie is HttpOnly and SameSite', /HttpOnly/.test(r.setCookie) && /SameSite=Lax/.test(r.setCookie));
  const idA = r.data.id;
  r = await call('signup', 'POST', member(emailA));
  check('duplicate email returns 409', r.status === 409);
  r = await call('signup', 'POST', Object.assign(member('x' + emailA), { password: 'short' }));
  check('short password returns 400', r.status === 400);
  r = await call('signup', 'POST', Object.assign(member('y' + emailA), { age: '5' }));
  check('invalid member fields return 400', r.status === 400);
  r = await call('me', 'GET', null, a);
  check('me returns the logged-in member', r.status === 200 && r.data.email === emailA);
  r = await call('logout', 'POST', null, a);
  r = await call('me', 'GET', null, a);
  check('logout ends the session', r.status === 401);
  r = await call('login', 'POST', { email: emailA, password: 'wrong password' }, a);
  check('wrong password returns 401', r.status === 401);
  r = await call('login', 'POST', { email: 'nobody' + emailA, password: 'correct horse' }, a);
  check('unknown email returns the same 401', r.status === 401 && r.data.errors[0] === 'Email or password is incorrect.');
  r = await call('login', 'POST', { email: emailA.toUpperCase(), password: 'correct horse' }, a);
  check('login works (email is case-insensitive)', r.status === 200 && r.data.id === idA);
  r = await call('me', 'GET', null, { cookie: a.cookie.slice(0, -2) + 'xx' });
  check('tampered cookie is rejected', r.status === 401);
  r = await call('users');
  check('member list needs a login', r.status === 401);
  r = await call('users', 'GET', null, a);
  check('member list works when logged in', r.status === 200 && r.data.some(function (u) { return u.id === idA; }));

  r = await call('signup', 'POST', member(emailB), b);
  const idB = r.data.id;
  r = await call('users/' + idA, 'PUT', Object.assign(member(emailA), { fullName: 'Renamed User', role: 'admin' }), a);
  check('edit own account', r.status === 200 && r.data.fullName === 'Renamed User' && r.data.role === 'customer');
  r = await call('users/' + idA, 'PUT', member(emailA), b);
  check("can't edit someone else's account", r.status === 403);
  r = await call('users/' + idA, 'PUT', member(emailB), a);
  check("can't take another member's email", r.status === 409);
  r = await call('users/' + idA, 'DELETE', null, b);
  check("can't delete someone else's account", r.status === 403);

  // returns belong to whoever is logged in
  const ret = { fullName: 'Test User', email: emailA, items: [{ name: 'SSD', reason: 'Defective', condition: 'Used' }] };
  r = await call('returns', 'POST', ret);
  check('return needs a login', r.status === 401);
  r = await call('returns', 'POST', ret, a);
  check('create return returns 201', r.status === 201 && r.data.userId === idA);
  const id = r.data.id;
  r = await call('returns/' + id, 'GET', null, a);
  check('read own return by id', r.data.fullName === 'Test User');
  r = await call('returns', 'GET', null, b);
  check("other member's list doesn't include it", r.status === 200 && !r.data.some(function (x) { return x.id === id; }));
  r = await call('returns/' + id, 'GET', null, b);
  check("other member gets 404 for it", r.status === 404);
  r = await call('returns/' + id, 'DELETE', null, b);
  check("other member can't delete it", r.status === 404);
  r = await call('returns/' + id, 'PUT', { status: 'Approved', userId: idB }, a);
  check('update return status (owner unchanged)', r.data.status === 'Approved' && r.data.userId === idA);
  r = await call('returns', 'POST', { fullName: 'x', email: 'y', items: [] }, a);
  check('return with no items returns 400', r.status === 400);
  r = await call('returns/' + id, 'DELETE', null, a);
  check('delete return returns 200', r.status === 200);
  r = await call('returns/' + id, 'GET', null, a);
  check('deleted return returns 404', r.status === 404);

  // clean up the test accounts
  r = await call('users/' + idB, 'DELETE', null, b);
  check('delete own account and log out', r.status === 200 && (await call('me', 'GET', null, b)).status === 401);
  await call('users/' + idA, 'DELETE', null, a);

  // billing
  const bill = { fullName: 'Test User', address: '1 Main St', payment: { cardNumber: '************1111', expiration: '08/28' }, items: [{ id: 'x' }], total: 10 };
  r = await call('billing', 'POST', bill);
  check('create bill returns 201', r.status === 201);
  const billId = r.data.id;
  r = await call('billing/' + billId, 'PUT', { status: 'Refunded' });
  check('update bill status', r.data.status === 'Refunded');
  r = await call('billing', 'POST', { fullName: 'x' });
  check('bill with missing fields returns 400', r.status === 400);
  r = await call('billing/' + billId, 'DELETE');
  check('delete bill returns 200', r.status === 200);
}

main().catch(function (err) {
  console.log('Could not run tests. Is the server running? ' + err.message);
});
