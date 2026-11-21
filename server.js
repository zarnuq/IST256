const express = require('express');
const mongoose = require('mongoose');
const path = require('path');
const { randomUUID } = require('crypto');

const text = (min = 1, max = 120) => ({
  type: String,
  required: true,
  trim: true,
  minlength: min,
  maxlength: max
});
const email = { ...text(3, 254), lowercase: true, match: /^\S+@\S+\.\S+$/ };
const identifier = {
  ...text(2, 40),
  unique: true,
  immutable: true,
  match: /^[A-Za-z0-9-]+$/
};
const price = {
  type: Number,
  required: true,
  min: 0.01,
  validate: Number.isFinite
};
const options = { strict: 'throw', versionKey: false };
const itemSchema = new mongoose.Schema(
  {
    id: text(2, 40),
    description: String,
    category: String,
    unit: String,
    price,
    quantity: {
      type: Number,
      required: true,
      min: 1,
      max: 10,
      validate: Number.isInteger
    }
  },
  { ...options, _id: false }
);
const items = {
  type: [itemSchema],
  required: true,
  validate: (v) => Array.isArray(v) && v.length > 0 && v.length <= 100
};
const base = () => ({
  id: identifier,
  date: { type: Date, default: Date.now, immutable: true }
});
const Product = mongoose.model(
  'Product',
  new mongoose.Schema(
    {
      id: identifier,
      description: text(2),
      category: {
        ...text(),
        enum: [
          'CPUs',
          'Graphics Cards',
          'Motherboards',
          'Memory / RAM',
          'Storage',
          'Cases',
          'Power Supplies',
          'Cooling'
        ]
      },
      unit: { ...text(), enum: ['Each', 'Kit', 'Pack'] },
      price,
      additionalInfo: { type: String, maxlength: 200 },
      image: String
    },
    options
  )
);
const Cart = mongoose.model(
  'Cart',
  new mongoose.Schema({ ...base(), items }, options),
  'shoppingcart'
);
const Shipping = mongoose.model(
  'Shipping',
  new mongoose.Schema(
    {
      ...base(),
      fullName: text(2, 60),
      email,
      delivery: {
        ...text(),
        enum: ['Standard shipping', 'Express shipping', 'Store pickup']
      },
      assembly: { type: Boolean, default: false },
      items
    },
    options
  ),
  'shipping'
);
const Billing = mongoose.model(
  'Billing',
  new mongoose.Schema(
    {
      ...base(),
      status: { ...text(), default: 'Payment approved' },
      fullName: text(2, 60),
      address: text(5),
      payment: {
        type: new mongoose.Schema(
          {
            method: text(),
            cardNumber: { ...text(), match: /^\*{12}\d{4}$/ },
            expiration: { ...text(), match: /^(0[1-9]|1[0-2])\/\d{2}$/ }
          },
          { ...options, _id: false }
        ),
        required: true
      },
      items,
      total: {
        type: Number,
        required: true,
        min: 0.01,
        validate: Number.isFinite
      }
    },
    options
  ),
  'billing'
);
const Return = mongoose.model(
  'Return',
  new mongoose.Schema(
    {
      ...base(),
      status: { ...text(), default: 'Pending' },
      fullName: text(2, 60),
      email,
      details: { type: String, maxlength: 2000 },
      items: {
        type: [
          new mongoose.Schema(
            {
              id: text(2, 40),
              name: String,
              price,
              image: String,
              reason: {
                ...text(),
                enum: [
                  'Defective',
                  'Arrived damaged',
                  'Wrong item',
                  'Not compatible',
                  'Changed my mind'
                ]
              },
              condition: {
                ...text(),
                enum: ['New, unopened', 'Opened', 'Used', 'Damaged']
              }
            },
            { ...options, _id: false }
          )
        ],
        required: true,
        validate: (v) => v.length > 0 && v.length <= 100
      }
    },
    options
  ),
  'returns'
);
const models = {
  products: Product,
  cart: Cart,
  shipping: Shipping,
  billing: Billing,
  returns: Return
};
const prefixes = { cart: 'C', shipping: 'S', billing: 'B', returns: 'R' };
const app = express();
app.use(express.json({ limit: '100kb' }));
app.use(express.static(path.join(__dirname, 'public')));
app.get('/api/health', (req, res) => {
  const connected = mongoose.connection.readyState === 1;
  res
    .status(connected ? 200 : 503)
    .json({
      status: connected ? 'ok' : 'unavailable',
      database: connected ? 'connected' : 'disconnected'
    });
});

function invalid(message) {
  const error = new Error(message);
  error.status = 400;
  throw error;
}
// Prices and descriptions come from MongoDB, never from the browser's cart.
async function normalizeItems(data, isReturn) {
  if (!Array.isArray(data.items) || !data.items.length)
    invalid('Select at least one product.');
  const seen = new Set();
  for (const item of data.items) {
    if (!item || typeof item.id !== 'string' || seen.has(item.id))
      invalid('Each item needs a unique product ID.');
    seen.add(item.id);
    const product = await Product.findOne({ id: item.id });
    if (!product) invalid('Product not found: ' + item.id);
    item.price = product.price;
    if (isReturn) item.name = product.description;
    else
      Object.assign(item, {
        description: product.description,
        category: product.category,
        unit: product.unit
      });
  }
  return (
    data.items.reduce(
      (cents, item) =>
        cents + Math.round(item.price * 100) * (isReturn ? 1 : item.quantity),
      0
    ) / 100
  );
}

for (const [entity, Model] of Object.entries(models)) {
  const url = '/api/' + entity;
  app.get(url, async (req, res) => res.json(await Model.find()));
  app.get(url + '/:id', async (req, res) => {
    const doc = await Model.findOne({ id: req.params.id });
    if (!doc) return res.status(404).json({ errors: ['Record not found.'] });
    res.json(doc);
  });
  app.post(url, async (req, res) => {
    if (!req.body || Array.isArray(req.body) || typeof req.body !== 'object')
      invalid('A JSON object is required.');
    const data = { ...req.body };
    if (entity !== 'products') {
      if ('id' in data || 'date' in data)
        invalid('ID and date are assigned by the server.');
      data.id = prefixes[entity] + '-' + randomUUID();
      const total = await normalizeItems(data, entity === 'returns');
      if (entity === 'billing') data.total = total;
    }
    res.status(201).json(await Model.create(data));
  });
  app.put(url + '/:id', async (req, res) => {
    const data = req.body;
    if (
      !data ||
      Array.isArray(data) ||
      typeof data !== 'object' ||
      !Object.keys(data).length
    )
      invalid('Provide fields to update.');
    if (
      Object.keys(data).some(
        (k) =>
          k.startsWith('$') ||
          k.includes('.') ||
          ['_id', 'date', '__v'].includes(k)
      )
    )
      invalid('Unsupported update field.');
    if ('id' in data && data.id !== req.params.id)
      invalid('Record ID cannot be changed.');
    const doc = await Model.findOne({ id: req.params.id });
    if (!doc) return res.status(404).json({ errors: ['Record not found.'] });
    doc.set(data);
    if (entity !== 'products' && 'items' in data) {
      const normalized = doc.toObject();
      const total = await normalizeItems(normalized, entity === 'returns');
      doc.items = normalized.items;
      if (entity === 'billing') doc.total = total;
    }
    if (entity === 'billing' && !('items' in data) && 'total' in data) {
      invalid('The total is calculated from the items.');
    }
    res.json(await doc.save());
  });
  app.delete(url + '/:id', async (req, res) => {
    // Preserve references in saved transaction snapshots.
    if (entity === 'products') {
      for (const dependency of [Cart, Shipping, Billing, Return]) {
        if (await dependency.exists({ 'items.id': req.params.id }))
          return res
            .status(409)
            .json({
              errors: ['Product is referenced by a saved transaction.']
            });
      }
    }
    const doc = await Model.findOneAndDelete({ id: req.params.id });
    if (!doc) return res.status(404).json({ errors: ['Record not found.'] });
    res.json({ deleted: req.params.id });
  });
}
app.use('/api', (req, res) =>
  res.status(404).json({ errors: ['API route not found.'] })
);
app.use((err, req, res, next) => {
  let status = err.status || 500;
  if (err.code === 11000) status = 409;
  if (['ValidationError', 'CastError', 'StrictModeError'].includes(err.name))
    status = 400;
  let message = status < 500 ? err.message : 'Unable to complete the request.';
  if (err.code === 11000) message = 'That ID is already used.';
  if (status >= 500) console.error(err);
  res.status(status).json({ errors: [message] });
});
async function start() {
  await mongoose.connect(
    process.env.MONGO_URL || 'mongodb://127.0.0.1:27017/partwise',
    { serverSelectionTimeoutMS: 5000 }
  );
  await Promise.all(Object.values(models).map((Model) => Model.init()));
  if ((await Product.countDocuments()) === 0)
    await Product.insertMany(require('./public/data/products.json'));
  console.log('Connected to MongoDB (' + mongoose.connection.name + ')');
  const server = app.listen(Number(process.env.PORT || 3000), '127.0.0.1', () =>
    console.log('Partwise running at http://localhost:' + server.address().port)
  );
  return server;
}
if (require.main === module)
  start().catch((err) => {
    console.error('Startup failed: ' + err.message);
    process.exitCode = 1;
  });
module.exports = { app, start, models };
