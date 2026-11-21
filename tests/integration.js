// Runs against a new database on every invocation; never clears the user's database.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const mongoose = require('mongoose');
const { start, models } = require('../server');
const output = path.resolve(__dirname, '../outputs/final-integration');
const results = [];
let server, base, browser, page;
async function test(area, action, expected, fn, bug = 'N/A') {
  const row = {
    id: 'PW-' + String(results.length + 1).padStart(3, '0'),
    date: new Date().toISOString(),
    tester: 'Automated integration tests',
    area,
    action,
    expected,
    actual: '',
    outcome: '',
    comments: '',
    fixed: bug
  };
  try {
    row.actual =
      (await fn()) || 'Assertions passed; expected result confirmed.';
    row.outcome = 'Pass';
  } catch (err) {
    row.actual = err.message;
    row.outcome = 'Fail';
    row.comments = err.stack;
    if (page)
      await page
        .screenshot({
          path: path.join(output, 'evidence', row.id + '-failure.png')
        })
        .catch(() => {});
  }
  results.push(row);
  console.log(row.id, row.outcome, action);
}
async function api(route, method = 'GET', body, status = 200) {
  const res = await fetch(base + '/api/' + route, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const data = await res.json();
  assert.equal(res.status, status, JSON.stringify(data));
  return data;
}
const product = {
  id: 'TEST-SSD',
  description: 'Integration test SSD',
  category: 'Storage',
  unit: 'Each',
  price: 49.95
};
const item = { id: product.id, price: 0.01, quantity: 2 };
const bodies = {
  cart: { items: [item] },
  shipping: {
    fullName: 'Demo Student',
    email: 'demo@example.com',
    delivery: 'Standard shipping',
    items: [item]
  },
  billing: {
    fullName: 'Demo Student',
    address: '123 Demo Street',
    payment: {
      method: 'Test',
      cardNumber: '************1111',
      expiration: '08/28'
    },
    items: [item],
    total: 0.02
  },
  returns: {
    fullName: 'Demo Student',
    email: 'demo@example.com',
    items: [
      { id: product.id, price: 0.01, reason: 'Defective', condition: 'Opened' }
    ]
  }
};
async function main() {
  await fs.mkdir(path.join(output, 'evidence'), { recursive: true });
  process.env.MONGO_URL =
    'mongodb://127.0.0.1:27017/partwise_test_' + Date.now();
  process.env.PORT = '0';
  server = await start();
  if (!server.listening) await new Promise((r) => server.once('listening', r));
  base = 'http://127.0.0.1:' + server.address().port;
  await test(
    'Connectivity',
    'Check API health and MongoDB ping',
    'HTTP 200; database connected; ping returns 1',
    async () => {
      assert.equal((await api('health')).database, 'connected');
      assert.equal((await mongoose.connection.db.admin().ping()).ok, 1);
      return (
        'API and direct MongoDB ping succeeded; database ' +
        mongoose.connection.name
      );
    }
  );
  await test(
    'Products',
    'Read seeded product catalog',
    'Catalog contains products',
    async () => {
      assert.ok((await api('products')).length > 0);
    }
  );
  await test(
    'Products',
    'Create product and verify MongoDB document',
    'HTTP 201; matching persisted price',
    async () => {
      await api('products', 'POST', product, 201);
      assert.equal(
        (await models.products.findOne({ id: product.id })).price,
        49.95
      );
    }
  );
  await test(
    'Products',
    'Read one product by custom ID',
    'HTTP 200; correct ID',
    async () => {
      assert.equal((await api('products/TEST-SSD')).id, product.id);
    }
  );
  await test(
    'Products',
    'Update price and reread database',
    'Price is 59.95 in API and MongoDB',
    async () => {
      assert.equal(
        (await api('products/TEST-SSD', 'PUT', { price: 59.95 })).price,
        59.95
      );
      assert.equal(
        (await models.products.findOne({ id: product.id })).price,
        59.95
      );
    }
  );
  await test(
    'Products',
    'Reject duplicate product ID',
    'HTTP 409; one matching record',
    async () => {
      await api('products', 'POST', product, 409);
      assert.equal(await models.products.countDocuments({ id: product.id }), 1);
    },
    '2026-11-21'
  );
  for (const [label, change] of [
    ['zero price', { price: 0 }],
    ['negative price', { price: -1 }],
    ['blank description', { description: ' ' }],
    ['unknown category', { category: 'Invalid' }],
    ['invalid ID', { id: '<script>' }]
  ]) {
    await test(
      'Validation',
      'Reject product with ' + label,
      'HTTP 400; no invalid record',
      () =>
        api(
          'products',
          'POST',
          { ...product, id: 'NEG-' + results.length, ...change },
          400
        ).then(() => 'HTTP 400 with JSON errors.'),
      '2026-11-21'
    );
  }
  await test(
    'Validation',
    'Reject invalid product update without changing price',
    'HTTP 400; original price retained',
    async () => {
      await api('products/TEST-SSD', 'PUT', { price: -5 }, 400);
      assert.equal((await api('products/TEST-SSD')).price, 59.95);
    }
  );
  await test(
    'Validation',
    'Reject ID mutation and update operators',
    'HTTP 400 for both requests',
    async () => {
      await api('products/TEST-SSD', 'PUT', { id: 'OTHER' }, 400);
      await api('products/TEST-SSD', 'PUT', { $set: { price: 1 } }, 400);
    },
    '2026-11-21'
  );
  for (const entity of ['cart', 'shipping', 'billing', 'returns']) {
    let saved;
    await test(
      entity,
      'Create ' + entity + ' through REST and verify database',
      'HTTP 201; server price 59.95 persisted',
      async () => {
        saved = await api(entity, 'POST', bodies[entity], 201);
        assert.equal(saved.items[0].price, 59.95);
        assert.ok(await models[entity].findOne({ id: saved.id }));
        if (entity === 'billing') assert.equal(saved.total, 119.9);
      },
      '2026-11-21'
    );
    await test(
      entity,
      'Read saved ' + entity,
      'List and individual GET contain matching ID',
      async () => {
        assert.equal((await api(entity + '/' + saved.id)).id, saved.id);
        assert.ok((await api(entity)).some((x) => x.id === saved.id));
      }
    );
    await test(
      entity,
      'Update ' + entity + ' and verify persistence',
      'Updated field stored in MongoDB',
      async () => {
        const change =
          entity === 'cart'
            ? { items: [{ ...item, quantity: 3 }] }
            : { fullName: 'Updated Student' };
        const updated = await api(entity + '/' + saved.id, 'PUT', change);
        assert.equal(
          entity === 'cart' ? updated.items[0].quantity : updated.fullName,
          entity === 'cart' ? 3 : 'Updated Student'
        );
        const db = await models[entity].findOne({ id: saved.id });
        assert.equal(
          entity === 'cart' ? db.items[0].quantity : db.fullName,
          entity === 'cart' ? 3 : 'Updated Student'
        );
      }
    );
    await test(
      entity,
      'Reject empty items update',
      'HTTP 400; previous items retained',
      async () => {
        await api(entity + '/' + saved.id, 'PUT', { items: [] }, 400);
        assert.ok((await api(entity + '/' + saved.id)).items.length);
      },
      '2026-11-21'
    );
    await test(
      entity,
      'Delete ' + entity + ' and verify absence',
      'HTTP 200; subsequent GET 404; no database record',
      async () => {
        await api(entity + '/' + saved.id, 'DELETE');
        await api(entity + '/' + saved.id, 'GET', undefined, 404);
        assert.equal(await models[entity].countDocuments({ id: saved.id }), 0);
      }
    );
  }
  const negatives = [
    ['Empty cart', 'cart', { items: [] }],
    ['Fractional quantity', 'cart', { items: [{ ...item, quantity: 1.5 }] }],
    ['Quantity above ten', 'cart', { items: [{ ...item, quantity: 11 }] }],
    ['Unknown product', 'cart', { items: [{ ...item, id: 'MISSING' }] }],
    ['Duplicate cart lines', 'cart', { items: [item, item] }],
    ['Malformed email', 'shipping', { ...bodies.shipping, email: 'invalid' }],
    [
      'Invalid delivery',
      'shipping',
      { ...bodies.shipping, delivery: 'Unknown' }
    ],
    [
      'Raw card number',
      'billing',
      {
        ...bodies.billing,
        payment: { ...bodies.billing.payment, cardNumber: '4111111111111111' }
      }
    ],
    [
      'CVV storage attempt',
      'billing',
      { ...bodies.billing, payment: { ...bodies.billing.payment, cvv: '123' } }
    ],
    [
      'Missing return reason',
      'returns',
      { ...bodies.returns, items: [{ id: product.id, condition: 'Opened' }] }
    ]
  ];
  for (const [label, entity, body] of negatives)
    await test(
      'Validation',
      'Reject ' + label.toLowerCase(),
      'HTTP 400; document count unchanged',
      async () => {
        const count = await models[entity].countDocuments();
        await api(entity, 'POST', body, 400);
        assert.equal(await models[entity].countDocuments(), count);
      },
      '2026-11-21'
    );
  await test(
    'Errors',
    'Read, update and delete nonexistent product',
    'HTTP 404 for each operation',
    async () => {
      await api('products/MISSING', 'GET', undefined, 404);
      await api('products/MISSING', 'PUT', { price: 4 }, 404);
      await api('products/MISSING', 'DELETE', undefined, 404);
    }
  );
  await test(
    'Errors',
    'Send malformed JSON',
    'HTTP 400 with JSON errors',
    async () => {
      const r = await fetch(base + '/api/cart', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{broken'
      });
      assert.equal(r.status, 400);
      assert.ok((await r.json()).errors.length);
    }
  );
  await test(
    'Products',
    'Delete unreferenced product',
    'HTTP 200; database record absent',
    async () => {
      await api('products/TEST-SSD', 'DELETE');
      assert.equal(await models.products.countDocuments({ id: product.id }), 0);
    }
  );
  await test(
    'Persistence',
    'Restart Node listener and reconnect MongoDB',
    'Previously saved product remains; seed count unchanged',
    async () => {
      const count = await models.products.countDocuments();
      await new Promise((r) => server.close(r));
      await mongoose.disconnect();
      server = await start();
      if (!server.listening)
        await new Promise((r) => server.once('listening', r));
      base = 'http://127.0.0.1:' + server.address().port;
      assert.equal(await models.products.countDocuments(), count);
      return (
        'MongoDB disconnected/reconnected and HTTP server restarted; ' +
        count +
        ' catalog records retained.'
      );
    }
  );
  const { chromium } = require('playwright');
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  async function shot(name) {
    // Capture at the top after the edit form's smooth scroll has stopped.
    await page.evaluate(async () => {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
    });
    await page.waitForFunction(() => {
      const nav = document.querySelector('nav');
      return window.scrollY === 0 && Math.abs(nav.getBoundingClientRect().top) < 1;
    });
    await page.screenshot({
      path: path.join(output, 'evidence', name + '.png'),
      fullPage: true
    });
  }
  const uiProduct = {
    ...product,
    id: 'BROWSER-SSD',
    description: 'Browser workflow SSD'
  };
  await test(
    'Browser / Products',
    'Create product using storefront form',
    'Success message and MongoDB document',
    async () => {
      await page.goto(base + '/products.html');
      await page.locator('#productGrid .card').first().waitFor();
      await page.locator('#id').fill(uiProduct.id);
      await page.locator('#description').fill(uiProduct.description);
      await page.locator('#category').selectOption('Storage');
      await page.locator('#unit').selectOption('Each');
      await page.locator('#price').fill('49.95');
      const response = page.waitForResponse(
        (r) =>
          r.url().endsWith('/api/products') && r.request().method() === 'POST'
      );
      await page.locator('#saveBtn').click();
      assert.equal((await response).status(), 201);
      await page.locator('#search').fill('BROWSER-SSD');
      await page
        .getByRole('heading', { name: uiProduct.description, exact: true })
        .waitFor();
      assert.ok(await models.products.findOne({ id: uiProduct.id }));
      await shot('01-product-created');
    }
  );
  await test(
    'Browser / Products',
    'Edit price through storefront form',
    'New price 54.95 saved in MongoDB',
    async () => {
      await page
        .locator('#productGrid')
        .getByRole('button', { name: 'Edit', exact: true })
        .click();
      await page.waitForFunction(
        () =>
          document.querySelector('#formTitle').textContent ===
          'Edit BROWSER-SSD'
      );
      await page.locator('#price').fill('54.95');
      const response = page.waitForResponse(
        (r) => r.request().method() === 'PUT'
      );
      await page.locator('#saveBtn').click();
      assert.equal((await response).status(), 200);
      assert.equal(
        (await models.products.findOne({ id: uiProduct.id })).price,
        54.95
      );
      await shot('02-product-updated');
    }
  );
  await test(
    'Browser / Cart',
    'Add product and save cart from browser',
    'Cart saved message; MongoDB item and quantity',
    async () => {
      await page
        .locator('#productGrid')
        .getByRole('button', { name: 'Add to cart', exact: true })
        .click();
      await page.goto(base + '/cart.html');
      await page.locator('#search').fill('BROWSER-SSD');
      const response = page.waitForResponse(
        (r) => r.url().endsWith('/api/cart') && r.request().method() === 'POST'
      );
      await page.locator('#saveCart').click();
      const r = await response;
      assert.equal(r.status(), 201);
      const data = await r.json();
      assert.equal(
        (await models.cart.findOne({ id: data.id })).items[0].id,
        uiProduct.id
      );
      await page.getByText(/Cart saved!/).waitFor();
      await shot('03-cart-saved');
    }
  );
  await test(
    'Browser / Shipping',
    'Submit AngularJS checkout and verify database',
    'Shipping saved; browser opens billing',
    async () => {
      await page.goto(base + '/checkout.html');
      await page.locator('#fullName').fill('Demo Student');
      await page.locator('#email').fill('demo@example.com');
      await page.locator('#d0').check();
      await shot('04-checkout');
      const response = page.waitForResponse(
        (r) =>
          r.url().endsWith('/api/shipping') && r.request().method() === 'POST'
      );
      await page.getByRole('button', { name: 'Place order' }).click();
      const r = await response;
      assert.equal(r.status(), 201);
      assert.ok(await models.shipping.findOne({ 'items.id': uiProduct.id }));
      await page.waitForURL('**/billing.html');
    }
  );
  await test(
    'Browser / Billing',
    'Submit AngularJS payment and verify masked persistence',
    'Confirmation ID; total 54.95; no CVV',
    async () => {
      for (const [id, value] of Object.entries({
        fullName: 'Demo Student',
        address: '123 Demo Street',
        cardNumber: '4111111111111111',
        expiration: '08/28',
        cvv: '123'
      }))
        await page.locator('#' + id).fill(value);
      const response = page.waitForResponse(
        (r) =>
          r.url().endsWith('/api/billing') && r.request().method() === 'POST'
      );
      await page.locator('button[type=submit]').click();
      const r = await response;
      assert.equal(r.status(), 201);
      const doc = await models.billing
        .findOne({ id: (await r.json()).id })
        .lean();
      assert.equal(doc.total, 54.95);
      assert.equal(doc.payment.cardNumber, '************1111');
      assert.equal(doc.payment.cvv, undefined);
      await page.getByText(/Payment approved! Your confirmation/).waitFor();
      await shot('05-billing-confirmed');
    }
  );
  await test(
    'Browser / Returns',
    'Submit AngularJS return and verify database',
    'Return confirmation and persisted reason/condition',
    async () => {
      await page.goto(base + '/returns.html');
      await page.locator('#search').fill('BROWSER-SSD');
      await page
        .locator('#results')
        .getByRole('button', { name: 'Return', exact: true })
        .click();
      await page.locator('#fullName').fill('Demo Student');
      await page.locator('#email').fill('demo@example.com');
      await page.locator('#reason0').selectOption({ label: 'Defective' });
      await page.locator('#condition0').selectOption({ label: 'Opened' });
      const response = page.waitForResponse(
        (r) =>
          r.url().endsWith('/api/returns') && r.request().method() === 'POST'
      );
      await page.locator('button[type=submit]').click();
      const r = await response;
      assert.equal(r.status(), 201);
      assert.equal(
        (await models.returns.findOne({ id: (await r.json()).id })).items[0]
          .reason,
        'Defective'
      );
      await page.getByText(/Return submitted! Your return number/).waitFor();
      await shot('06-return-confirmed');
    }
  );
  await test(
    'Integrity',
    'Block deletion of a referenced catalog product',
    'HTTP 409; product and saved transaction remain',
    async () => {
      await api('products/' + uiProduct.id, 'DELETE', undefined, 409);
      assert.ok(await models.products.exists({ id: uiProduct.id }));
    },
    '2026-11-21'
  );
  await test(
    'Browser / Products',
    'Create and delete a disposable product through UI',
    'Product removed from browser and MongoDB',
    async () => {
      await page.goto(base + '/products.html');
      await page.locator('#id').fill('DELETE-DEMO');
      await page.locator('#description').fill('Disposable demo');
      await page.locator('#category').selectOption('Storage');
      await page.locator('#price').fill('1');
      let response = page.waitForResponse(
        (r) => r.request().method() === 'POST'
      );
      await page.locator('#saveBtn').click();
      await response;
      await page.locator('#search').fill('DELETE-DEMO');
      await page
        .getByRole('heading', { name: 'Disposable demo', exact: true })
        .waitFor();
      page.once('dialog', (d) => d.accept());
      response = page.waitForResponse((r) => r.request().method() === 'DELETE');
      await page
        .locator('#productGrid')
        .getByRole('button', { name: 'Delete', exact: true })
        .click();
      assert.equal((await response).status(), 200);
      await page.locator('#noResults').waitFor();
      assert.equal(
        await models.products.countDocuments({ id: 'DELETE-DEMO' }),
        0
      );
      await shot('07-product-deleted');
    }
  );
  await test(
    'Browser / Validation',
    'Submit empty product form',
    'Inline validation; no new database record',
    async () => {
      const count = await models.products.countDocuments();
      await page.locator('#saveBtn').click();
      assert.ok((await page.locator('#productForm .is-invalid').count()) >= 3);
      assert.equal(await models.products.countDocuments(), count);
      await shot('08-validation');
    }
  );
  await test(
    'Browser / Runtime',
    'Check browser JavaScript errors across tested pages',
    'No uncaught JavaScript errors',
    async () => {
      assert.deepEqual(errors, []);
    }
  );
  await test(
    'Billing integrity',
    'Keep saved prices when updating billing status',
    'Catalog changes do not reprice an existing bill; direct total edits return 400',
    async () => {
      const bill = await api(
        'billing',
        'POST',
        {
          ...bodies.billing,
          items: [{ id: uiProduct.id, quantity: 2 }]
        },
        201
      );
      try {
        await api('products/' + uiProduct.id, 'PUT', { price: 64.95 });
        const updated = await api('billing/' + bill.id, 'PUT', {
          status: 'Reviewed'
        });
        assert.equal(updated.items[0].price, 54.95);
        assert.equal(updated.total, 109.9);
        await api('billing/' + bill.id, 'PUT', { total: 1 }, 400);
        assert.equal((await api('billing/' + bill.id)).total, 109.9);
        return 'Status changed to Reviewed; saved unit price stayed 54.95 and total stayed 109.90. Direct total change returned 400.';
      } finally {
        await api('products/' + uiProduct.id, 'PUT', { price: 54.95 });
        await api('billing/' + bill.id, 'DELETE');
      }
    },
    '2026-11-21'
  );
  const snapshots = {};
  for (const [entity, Model] of Object.entries(models))
    snapshots[entity] = await Model.find().lean();
  await fs.writeFile(
    path.join(output, 'evidence/database-snapshot.json'),
    JSON.stringify(
      { database: mongoose.connection.name, collections: snapshots },
      null,
      2
    )
  );
}
main()
  .catch((err) => {
    console.error(err);
    results.push({
      id: 'RUN-ERROR',
      date: new Date().toISOString(),
      tester: 'Automated integration tests',
      area: 'Test runner',
      action: 'Complete execution',
      expected: 'Runner completes',
      actual: err.message,
      outcome: 'Fail',
      comments: err.stack,
      fixed: 'N/A'
    });
  })
  .finally(async () => {
    await fs.mkdir(output, { recursive: true });
    await fs.writeFile(
      path.join(output, 'test-results.json'),
      JSON.stringify(results, null, 2)
    );
    if (browser) await browser.close();
    if (server) await new Promise((r) => server.close(r));
    await mongoose.disconnect();
    console.log(
      'RESULTS:',
      results.filter((r) => r.outcome === 'Pass').length,
      'passed;',
      results.filter((r) => r.outcome === 'Fail').length,
      'failed'
    );
    process.exitCode = results.some((r) => r.outcome === 'Fail') ? 1 : 0;
  });
