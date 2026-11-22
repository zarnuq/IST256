// start the server first (npm start), then run: npm test

const URL = 'http://localhost:3000/api/';

async function call(path, method, body) {
  const res = await fetch(URL + path, {
    method: method || 'GET',
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: res.status, data: await res.json() };
}

function check(name, condition) {
  console.log((condition ? 'PASS ' : 'FAIL ') + name);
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

  // returns
  const ret = { fullName: 'Test User', email: 'a@b.com', items: [{ name: 'SSD', reason: 'Defective', condition: 'Used' }] };
  r = await call('returns', 'POST', ret);
  check('create return returns 201', r.status === 201);
  const id = r.data.id;
  r = await call('returns/' + id);
  check('read return by id', r.data.fullName === 'Test User');
  r = await call('returns/' + id, 'PUT', { status: 'Approved' });
  check('update return status', r.data.status === 'Approved');
  r = await call('returns', 'POST', { fullName: 'x', email: 'y', items: [] });
  check('return with no items returns 400', r.status === 400);
  r = await call('returns/' + id, 'DELETE');
  check('delete return returns 200', r.status === 200);
  r = await call('returns/' + id);
  check('deleted return returns 404', r.status === 404);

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
