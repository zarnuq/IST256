// shared cart helpers + the cart number in the navbar

function readCart() {
  return JSON.parse(localStorage.getItem('partwise.cart') || '[]');
}

// adds qty of a product, merging with a line that's already there. returns the new cart
function cartAdd(p, qty) {
  const cart = readCart();
  const item = cart.find(function (x) { return x.id === p.id; });
  if (item) item.quantity += qty;
  else cart.push({ id: p.id, description: p.description, category: p.category, unit: p.unit, price: p.price, quantity: qty });
  localStorage.setItem('partwise.cart', JSON.stringify(cart));
  updateCartCount();
  return cart;
}

function updateCartCount() {
  let count = 0;
  readCart().forEach(function (item) { count += item.quantity; });
  const badge = document.getElementById('cartCount');
  if (!badge) return;
  badge.textContent = count;
  badge.hidden = count === 0;
  badge.parentElement.setAttribute('aria-label', 'Cart, ' + count + ' items');
}

document.addEventListener('DOMContentLoaded', updateCartCount);
