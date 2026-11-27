// cart page: only what's in the cart. quantities are edited per line (whole numbers 1-10)

let cart = readCart();
let images = {};      // product id -> image path, from the api (cart lines don't store images)
let removed = null;   // { item, index } for undo

function money(n) {
  return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function save() {
  localStorage.setItem('partwise.cart', JSON.stringify(cart));
  updateCartCount();
}

function validQty(n) {
  return Number.isInteger(n) && n >= 1 && n <= 10;
}

function setQty(i, n, row) {
  if (!validQty(n)) {
    row.find('input').addClass('is-invalid');
    return;
  }
  cart[i].quantity = n;
  save();
  showCart();
}

function removeLine(i) {
  removed = { item: cart[i], index: i };
  cart.splice(i, 1);
  save();
  showCart();
  $('#undoText').text('Removed ' + removed.item.description + '.');
  bootstrap.Toast.getOrCreateInstance('#undoToast').show();
}

// one cart line. .text() so nothing from storage is read as html
function line(item, i) {
  const row = $('<li class="list-group-item d-flex flex-wrap flex-sm-nowrap align-items-center gap-3 py-3">');
  const thumb = $('<div class="part-thumb part-thumb-lg">');
  if (images[item.id]) thumb.append($('<img alt="">').attr('src', images[item.id]));
  else thumb.append('<i class="bi bi-box text-body-secondary" aria-hidden="true"></i>');

  const info = $('<div class="d-flex flex-column flex-grow-1 min-w-0">').append(
    $('<span class="fw-semibold lh-sm">').text(item.description),
    $('<small class="text-body-secondary">').text(item.category + ' · $' + money(item.price) + ' each')
  );

  // input group with bootstrap's own validation feedback
  const qtyId = 'qty-' + i;
  const qty = $('<div class="input-group input-group-sm has-validation qty flex-shrink-0">').append(
    $('<button type="button" class="btn btn-outline-dark" aria-label="Decrease quantity"><i class="bi bi-dash"></i></button>')
      .prop('disabled', item.quantity <= 1).on('click', function () { setQty(i, item.quantity - 1, row); }),
    $('<input type="number" class="form-control text-center fw-bold" min="1" max="10" step="1" inputmode="numeric">')
      .attr({ id: qtyId, 'aria-label': 'Quantity for ' + item.description }).val(item.quantity)
      .on('change', function () { setQty(i, Number(this.value), row); }),
    $('<button type="button" class="btn btn-outline-dark" aria-label="Increase quantity"><i class="bi bi-plus"></i></button>')
      .prop('disabled', item.quantity >= 10).on('click', function () { setQty(i, item.quantity + 1, row); }),
    $('<div class="invalid-feedback">').text('Whole number from 1 to 10.')
  );

  const side = $('<div class="d-flex flex-column align-items-end gap-1 text-nowrap ms-auto cart-price flex-shrink-0">').append(
    $('<strong>').text('$' + money(item.price * item.quantity)),
    $('<button type="button" class="icon-link link-danger small fw-semibold border-0 bg-transparent p-0"><i class="bi bi-trash3" aria-hidden="true"></i> Remove</button>')
      .attr('aria-label', 'Remove ' + item.description).on('click', function () { removeLine(i); })
  );

  return row.append(thumb, info, qty, side);
}

// redraw lines, summary and json
function showCart() {
  let total = 0, count = 0;
  $('#cartItems').empty();
  cart.forEach(function (item, i) {
    total += item.price * item.quantity;
    count += item.quantity;
    $('#cartItems').append(line(item, i));
  });
  const empty = cart.length === 0;
  $('#emptyCart').prop('hidden', !empty);
  $('#cartLayout').prop('hidden', empty);
  $('#itemCount').text(count);
  $('#itemWords').text(count + (count === 1 ? ' item' : ' items'));
  $('#cartSubtotal, #cartTotal').text(money(total));
  $('#checkoutBtn').toggleClass('disabled', empty).attr('aria-disabled', empty);
  $('#jsonView').text(JSON.stringify(cart, null, 2));
}

// ajax post to /api/cart
function saveCart() {
  const btn = $('#saveCart');
  if (!cart.length) {
    $('#saveMessage').attr('class', 'alert alert-danger mt-3 mb-0').text('Your cart is empty. Add a product first.').prop('hidden', false);
    return;
  }
  btn.prop('disabled', true);
  $.ajax({
    url: '/api/cart',
    method: 'POST',
    contentType: 'application/json',
    data: JSON.stringify({ items: cart })
  }).done(function (res) {
    $('#saveMessage').attr('class', 'alert alert-success mt-3 mb-0').text('Cart saved! ' + res.items.length + ' item(s).').prop('hidden', false);
  }).fail(function () {
    $('#saveMessage').attr('class', 'alert alert-danger mt-3 mb-0').text('Could not reach the server. Run "node server.js" first.').prop('hidden', false);
  }).always(function () {
    btn.prop('disabled', false);
  });
}

$(function () {
  showCart();
  $('#saveCart').on('click', saveCart);
  $('#undoBtn').on('click', function () {
    if (!removed) return;
    cart.splice(removed.index, 0, removed.item);
    removed = null;
    bootstrap.Toast.getOrCreateInstance('#undoToast').hide();
    save();
    showCart();
  });

  // product images for the cart lines
  $.getJSON('/api/products', function (data) {
    data.forEach(function (p) { images[p.id] = p.image; });
    showCart();
  });
});
