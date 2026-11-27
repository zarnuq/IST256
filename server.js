// partwise backend (express + mongoose)
// npm install, then node server.js and go to localhost:3000

const express = require('express');
const mongoose = require('mongoose');
const path = require('path');
const crypto = require('crypto');
const { promisify } = require('util');
// the same member rules the signup page uses, so the server checks exactly what the form checks
const { validateMember } = require('./public/js/validate.js');

const scrypt = promisify(crypto.scrypt);

const PORT = process.env.PORT || 3000;
const MONGO_URL = 'mongodb://127.0.0.1:27017/partwise';

const app = express();
app.use(express.json());
// serves everything in public/
app.use(express.static(path.join(__dirname, 'public')));

// schemas

const Product = mongoose.model('Product', new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  description: { type: String, required: true },
  category: { type: String, required: true },
  unit: { type: String, required: true },
  price: { type: Number, required: true, min: 0.01 },
  additionalInfo: String,
  image: String
}));

const Cart = mongoose.model('Cart', new mongoose.Schema({
  id: String,
  items: { type: Array, required: true },
  date: { type: Date, default: Date.now }
}), 'shoppingcart');

const Shipping = mongoose.model('Shipping', new mongoose.Schema({
  id: String,
  fullName: { type: String, required: true },
  email: { type: String, required: true },
  delivery: { type: String, required: true },
  assembly: Boolean,
  items: Array,
  date: { type: Date, default: Date.now }
}), 'shipping');

const Billing = mongoose.model('Billing', new mongoose.Schema({
  id: String,
  status: { type: String, default: 'Payment approved' },
  date: { type: Date, default: Date.now },
  fullName: { type: String, required: true },
  address: { type: String, required: true },
  payment: { method: String, cardNumber: String, expiration: String },
  items: Array,
  total: Number
}), 'billing');

const Return = mongoose.model('Return', new mongoose.Schema({
  id: String,
  userId: { type: String, required: true },
  status: { type: String, default: 'Pending' },
  date: { type: Date, default: Date.now },
  fullName: { type: String, required: true },
  email: { type: String, required: true },
  details: String,
  items: Array
}), 'returns');

const User = mongoose.model('User', new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  fullName: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  phone: String,
  age: { type: Number, required: true, min: 13, max: 120 },
  address: { type: String, required: true },
  role: { type: String, default: 'customer' },
  passwordHash: { type: String, required: true }
}, {
  timestamps: true,
  // the hash never leaves the server, whatever route sends a user
  toJSON: { transform: function (doc, ret) { delete ret.passwordHash; return ret; } }
}), 'users');

// passwords: scrypt with a random salt, stored as salt:hash

async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(password, salt, 64);
  return salt.toString('hex') + ':' + hash.toString('hex');
}

async function checkPassword(password, stored) {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const hash = await scrypt(password, Buffer.from(parts[0], 'hex'), 64);
  return crypto.timingSafeEqual(hash, Buffer.from(parts[1], 'hex'));
}

// checked when the email doesn't exist, so a wrong email takes as long as a wrong password
let DUMMY_HASH = '';
hashPassword(crypto.randomBytes(16).toString('hex')).then(function (h) { DUMMY_HASH = h; });

// sessions: an HttpOnly cookie holding userId.expiry.signature (HMAC-SHA256)
// zq: stateless, so logout only clears the browser's copy and a copied cookie works until it expires.
// express-session with a Mongo store is the upgrade if sessions must be revocable.
// Without SESSION_SECRET set, the key is random per start, so a restart logs everyone out.
const SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_SECONDS = 7 * 24 * 60 * 60;

function sign(value) {
  return crypto.createHmac('sha256', SECRET).update(value).digest('base64url');
}

function cookie(req, value, maxAge) {
  return 'pw_session=' + value + '; HttpOnly; SameSite=Lax; Path=/; Max-Age=' + maxAge + (req.secure ? '; Secure' : '');
}

function startSession(req, res, userId) {
  const value = userId + '.' + (Date.now() + SESSION_SECONDS * 1000);
  res.setHeader('Set-Cookie', cookie(req, value + '.' + sign(value), SESSION_SECONDS));
}

function endSession(req, res) {
  res.setHeader('Set-Cookie', cookie(req, '', 0));
}

function sessionUserId(req) {
  const match = /(?:^|;\s*)pw_session=([^;]+)/.exec(req.headers.cookie || '');
  const parts = match ? match[1].split('.') : [];
  if (parts.length !== 3) return null;
  const expected = Buffer.from(sign(parts[0] + '.' + parts[1]));
  const given = Buffer.from(parts[2]);
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  if (Number(parts[1]) < Date.now()) return null;
  return parts[0];
}

// every api call knows who's asking (req.user, or null)
app.use('/api', async function (req, res, next) {
  const id = sessionUserId(req);
  req.user = id ? await User.findOne({ id: id }) : null;
  next();
});

function requireLogin(req, res, next) {
  if (!req.user) return res.status(401).json({ errors: ['Log in first.'] });
  next();
}

// pulls the member fields out of a request body as trimmed strings, so validateMember can check them
function memberFields(body) {
  const data = {};
  ['fullName', 'email', 'phone', 'age', 'address'].forEach(function (name) {
    data[name] = String(body[name] == null ? '' : body[name]).trim();
  });
  data.email = data.email.toLowerCase();
  return data;
}

// server side validation

function checkCart(c) {
  return (!c.items || c.items.length === 0) ? ['Cart is empty.'] : [];
}

function checkBilling(b) {
  const errors = [];
  if (!b.fullName || !b.address) errors.push('Name and address are required.');
  if (!b.payment || !b.payment.cardNumber || !b.payment.expiration) errors.push('Payment details are required.');
  if (!b.items || b.items.length === 0) errors.push('Cart is empty.');
  return errors;
}

function checkReturn(r) {
  const errors = [];
  if (!r.fullName || !r.email) errors.push('Name and email are required.');
  if (!r.items || r.items.length === 0) errors.push('Pick at least one product to return.');
  (r.items || []).forEach(function (item) {
    if (!item.reason || !item.condition) errors.push(item.name + ' needs a reason and a condition.');
  });
  return errors;
}

// accounts

app.post('/api/signup', async function (req, res) {
  const body = req.body || {};
  const data = memberFields(body);
  const errors = Object.values(validateMember(data));
  if (typeof body.password !== 'string' || body.password.length < 8 || body.password.length > 128) {
    errors.push('Password must be 8 to 128 characters.');
  }
  if (errors.length > 0) return res.status(400).json({ errors: errors });
  if (await User.exists({ email: data.email })) return res.status(409).json({ errors: ['That email is already registered.'] });

  data.age = Number(data.age);
  data.id = 'U-' + crypto.randomUUID();
  data.passwordHash = await hashPassword(body.password);
  const user = await User.create(data);
  startSession(req, res, user.id);
  res.status(201).json(user);
});

app.post('/api/login', async function (req, res) {
  const body = req.body || {};
  const password = typeof body.password === 'string' ? body.password : '';
  const user = await User.findOne({ email: String(body.email || '').trim().toLowerCase() });
  const ok = await checkPassword(password, user ? user.passwordHash : DUMMY_HASH);
  if (!user || !ok) return res.status(401).json({ errors: ['Email or password is incorrect.'] });
  startSession(req, res, user.id);
  res.json(user);
});

app.post('/api/logout', function (req, res) {
  endSession(req, res);
  res.json({ loggedOut: true });
});

app.get('/api/me', requireLogin, function (req, res) {
  res.json(req.user);
});

// members: any logged-in member can see the list, but only change their own account

app.get('/api/users', requireLogin, async function (req, res) {
  res.json(await User.find().sort({ createdAt: 1 }));
});

app.put('/api/users/:id', requireLogin, async function (req, res) {
  if (req.params.id !== req.user.id) return res.status(403).json({ errors: ['You can only edit your own account.'] });
  const data = memberFields(req.body || {});
  const errors = Object.values(validateMember(data));
  if (errors.length > 0) return res.status(400).json({ errors: errors });
  if (await User.exists({ email: data.email, id: { $ne: req.user.id } })) {
    return res.status(409).json({ errors: ['That email is already registered.'] });
  }
  data.age = Number(data.age);
  // only the member fields: role, id and password can't be changed here
  const user = await User.findOneAndUpdate({ id: req.user.id }, data, { returnDocument: 'after', runValidators: true });
  res.json(user);
});

app.delete('/api/users/:id', requireLogin, async function (req, res) {
  if (req.params.id !== req.user.id) return res.status(403).json({ errors: ['You can only delete your own account.'] });
  await User.deleteOne({ id: req.user.id });
  endSession(req, res);
  res.json({ deleted: req.params.id });
});

// products (full crud)

app.get('/api/products', async function (req, res) {
  res.json(await Product.find());
});

app.post('/api/products', async function (req, res) {
  const product = await Product.create(req.body);
  res.status(201).json(product);
});

app.put('/api/products/:id', async function (req, res) {
  const product = await Product.findOneAndUpdate({ id: req.params.id }, req.body, { returnDocument: 'after', runValidators: true });
  if (!product) return res.status(404).json({ errors: ['Product not found.'] });
  res.json(product);
});

app.delete('/api/products/:id', async function (req, res) {
  const product = await Product.findOneAndDelete({ id: req.params.id });
  if (!product) return res.status(404).json({ errors: ['Product not found.'] });
  res.json({ deleted: req.params.id });
});

// billing (full crud)

app.get('/api/billing', async function (req, res) {
  res.json(await Billing.find());
});

app.post('/api/billing', async function (req, res) {
  const errors = checkBilling(req.body);
  if (errors.length > 0) return res.status(400).json({ errors: errors });
  req.body.id = 'B-' + Date.now();
  const bill = await Billing.create(req.body);
  res.status(201).json(bill);
});

app.put('/api/billing/:id', async function (req, res) {
  const bill = await Billing.findOneAndUpdate({ id: req.params.id }, req.body, { returnDocument: 'after', runValidators: true });
  if (!bill) return res.status(404).json({ errors: ['Bill not found.'] });
  res.json(bill);
});

app.delete('/api/billing/:id', async function (req, res) {
  const bill = await Billing.findOneAndDelete({ id: req.params.id });
  if (!bill) return res.status(404).json({ errors: ['Bill not found.'] });
  res.json({ deleted: req.params.id });
});

// cart, shipping and returns just get saved

app.post('/api/cart', async function (req, res) {
  const errors = checkCart(req.body);
  if (errors.length > 0) return res.status(400).json({ errors: errors });
  req.body.id = 'C-' + Date.now();
  const cart = await Cart.create(req.body);
  res.status(201).json(cart);
});

app.post('/api/shipping', async function (req, res) {
  req.body.id = 'S-' + Date.now();
  const order = await Shipping.create(req.body);
  res.status(201).json(order);
});

app.post('/api/returns', requireLogin, async function (req, res) {
  const errors = checkReturn(req.body);
  if (errors.length > 0) return res.status(400).json({ errors: errors });
  req.body.id = 'R-' + Date.now();
  req.body.userId = req.user.id;
  const ret = await Return.create(req.body);
  res.status(201).json(ret);
});

// get, put and delete for cart, shipping and returns

app.get('/api/cart', async function (req, res) {
  res.json(await Cart.find());
});

app.get('/api/cart/:id', async function (req, res) {
  const cart = await Cart.findOne({ id: req.params.id });
  if (!cart) return res.status(404).json({ errors: ['Cart not found.'] });
  res.json(cart);
});

app.put('/api/cart/:id', async function (req, res) {
  const cart = await Cart.findOneAndUpdate({ id: req.params.id }, req.body, { returnDocument: 'after', runValidators: true });
  if (!cart) return res.status(404).json({ errors: ['Cart not found.'] });
  res.json(cart);
});

app.delete('/api/cart/:id', async function (req, res) {
  const cart = await Cart.findOneAndDelete({ id: req.params.id });
  if (!cart) return res.status(404).json({ errors: ['Cart not found.'] });
  res.json({ deleted: req.params.id });
});

app.get('/api/shipping', async function (req, res) {
  res.json(await Shipping.find());
});

app.get('/api/shipping/:id', async function (req, res) {
  const order = await Shipping.findOne({ id: req.params.id });
  if (!order) return res.status(404).json({ errors: ['Order not found.'] });
  res.json(order);
});

app.put('/api/shipping/:id', async function (req, res) {
  const order = await Shipping.findOneAndUpdate({ id: req.params.id }, req.body, { returnDocument: 'after', runValidators: true });
  if (!order) return res.status(404).json({ errors: ['Order not found.'] });
  res.json(order);
});

app.delete('/api/shipping/:id', async function (req, res) {
  const order = await Shipping.findOneAndDelete({ id: req.params.id });
  if (!order) return res.status(404).json({ errors: ['Order not found.'] });
  res.json({ deleted: req.params.id });
});

// returns: each member only ever sees their own. someone else's return id answers 404, so ids don't leak

app.get('/api/returns', requireLogin, async function (req, res) {
  res.json(await Return.find({ userId: req.user.id }).sort({ date: -1 }));
});

app.get('/api/returns/:id', requireLogin, async function (req, res) {
  const ret = await Return.findOne({ id: req.params.id, userId: req.user.id });
  if (!ret) return res.status(404).json({ errors: ['Return not found.'] });
  res.json(ret);
});

app.put('/api/returns/:id', requireLogin, async function (req, res) {
  delete req.body.userId;
  const ret = await Return.findOneAndUpdate({ id: req.params.id, userId: req.user.id }, req.body, { returnDocument: 'after', runValidators: true });
  if (!ret) return res.status(404).json({ errors: ['Return not found.'] });
  res.json(ret);
});

app.delete('/api/returns/:id', requireLogin, async function (req, res) {
  const ret = await Return.findOneAndDelete({ id: req.params.id, userId: req.user.id });
  if (!ret) return res.status(404).json({ errors: ['Return not found.'] });
  res.json({ deleted: req.params.id });
});

// mongoose errors (missing fields, duplicate id) -> 400
app.use(function (err, req, res, next) {
  res.status(400).json({ errors: [err.message] });
});

// load products.json into the db if it's empty
async function seed(Model, file) {
  if (await Model.countDocuments() > 0) return;
  const docs = require('./public/data/' + file);
  await Model.insertMany(docs);
  console.log('Added ' + docs.length + ' documents from ' + file);
}

mongoose.connect(MONGO_URL)
  .then(async function () {
    console.log('Connected to MongoDB at ' + MONGO_URL);
    await seed(Product, 'products.json');
    app.listen(PORT, function () {
      console.log('Partwise running at http://localhost:' + PORT);
    });
  })
  .catch(function (err) {
    console.log('Could not connect to MongoDB. Is it running? ' + err.message);
  });
