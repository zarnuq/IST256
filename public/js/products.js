// products page (jquery + ajax)

let products = [];
let editingId = null;

// ajax get all products
function loadProducts() {
  $.getJSON('/api/products')
    .done(function (data) {
      products = data;
      render();
    })
    .fail(function () {
      $('#noResults').text('Could not reach the server. Run "node server.js" and open http://localhost:3000.').prop('hidden', false);
    });
}

function serverError(xhr) {
  let message = 'Could not reach the server.';
  if (xhr.responseJSON) message = xhr.responseJSON.errors.join(' ');
  $('#formAlert').text(message).prop('hidden', false);
}

function readProduct() {
  return {
    id: $('#id').val().trim(),
    description: $('#description').val().trim(),
    category: $('#category').val(),
    unit: $('#unit').val(),
    price: $('#price').val().trim(),
    additionalInfo: $('#additionalInfo').val().trim()
  };
}

// returns {field: error message}
function validate(p) {
  const errors = {};
  if (!/^[A-Za-z0-9-]{2,40}$/.test(p.id)) errors.id = 'ID must be 2 to 40 letters, numbers or hyphens.';
  else if (!editingId && products.some(function (x) { return x.id === p.id; })) errors.id = 'That ID is already used.';
  if (p.description.length < 2) errors.description = 'Enter a description.';
  if (!p.category) errors.category = 'Choose a category.';
  if (!p.unit) errors.unit = 'Choose a unit.';
  if (!(Number(p.price) > 0)) errors.price = 'Price must be a number above 0.';
  return errors;
}

function showErrors(errors) {
  $('#productForm [name]').each(function () {
    $(this).toggleClass('is-invalid', Boolean(errors[this.name]))
      .next('.invalid-feedback').text(errors[this.name] || '');
  });
  $('#productForm .is-invalid').first().trigger('focus');
}

// back to add mode
function resetForm() {
  editingId = null;
  $('#productForm')[0].reset();
  $('#id').prop('readonly', false);
  $('#formTitle').text('Add a product');
  $('#saveBtn').text('Add product');
  showErrors({});
}

function startEdit(p) {
  editingId = p.id;
  $('#id').val(p.id);
  $('#description').val(p.description);
  $('#category').val(p.category);
  $('#unit').val(p.unit);
  $('#price').val(p.price);
  $('#additionalInfo').val(p.additionalInfo);
  $('#id').prop('readonly', true);
  $('#formTitle').text('Edit ' + p.id);
  $('#saveBtn').text('Save changes');
  $('#formAlert').prop('hidden', true);
  bootstrap.Collapse.getOrCreateInstance('#catalogAdmin', { toggle: false }).show();
  $('#productForm')[0].scrollIntoView({ behavior: 'smooth' });
}

function addToCart(p, button) {
  cartAdd(p, 1);
  $(button).html('<i class="bi bi-check-lg me-1" aria-hidden="true"></i>Added');
  setTimeout(function () { $(button).html('<i class="bi bi-cart-plus me-1" aria-hidden="true"></i>Add to cart'); }, 1000);
}

// one product card, laid out like bootstrap's album example. using .text() so html doesnt get injected
function card(p) {
  const body = $('<div class="card-body d-flex flex-column">').append(
    $('<div class="d-flex justify-content-between align-items-start gap-2 mb-2">').append(
      $('<span class="badge text-bg-light border">').text(p.category),
      $('<small class="text-body-secondary text-truncate">').text(p.id)
    ),
    $('<h3 class="h6 card-title">').text(p.description),
    $('<p class="card-text small text-body-secondary">').text(p.additionalInfo),
    $('<div class="d-flex align-items-baseline gap-1 mt-auto mb-3">').append(
      $('<span class="product-price fs-5 fw-bold">').text('$' + p.price.toFixed(2)),
      $('<small class="text-body-secondary">').text('/ ' + p.unit)
    ),
    $('<div class="d-flex justify-content-between align-items-center gap-2">').append(
      $('<button type="button" class="btn btn-sm btn-primary"><i class="bi bi-cart-plus me-1" aria-hidden="true"></i>Add to cart</button>').on('click', function () { addToCart(p, this); }),
      $('<div class="btn-group">').append(
      $('<button type="button" class="btn btn-sm btn-outline-secondary" title="Edit"><i class="bi bi-pencil" aria-hidden="true"></i></button>')
        .attr('aria-label', 'Edit ' + p.description).on('click', function () { startEdit(p); }),
      $('<button type="button" class="btn btn-sm btn-outline-danger" title="Delete"><i class="bi bi-trash" aria-hidden="true"></i></button>')
        .attr('aria-label', 'Delete ' + p.description).on('click', function () {
        if (!confirm('Delete ' + p.description + '?')) return;
        $.ajax({ url: '/api/products/' + p.id, method: 'DELETE' })
          .done(function () {
            if (editingId === p.id) resetForm();
            loadProducts();
          })
          .fail(serverError);
      })
      )
    )
  );
  const cardDiv = $('<div class="card h-100 shadow-sm">');
  if (p.image) {
    cardDiv.append($('<img class="card-img-top product-img object-fit-contain p-3 bg-body-tertiary border-bottom" loading="lazy">').attr({ src: p.image, alt: p.description }));
  }
  cardDiv.append(body);
  return $('<div class="col-sm-6 col-lg-4 col-xl-3">').append(cardDiv);
}

// redraw cards + json
function render() {
  const term = $('#search').val().toLowerCase();
  const category = $('#filter').val();
  let count = 0;

  $('#productGrid').empty();
  products.forEach(function (p) {
    if (category && p.category !== category) return;
    if (!(p.id + ' ' + p.description + ' ' + p.additionalInfo).toLowerCase().includes(term)) return;
    $('#productGrid').append(card(p));
    count++;
  });
  $('#noResults').prop('hidden', count > 0);
  $('#productCount').text(products.length);
  $('#jsonView').text(JSON.stringify(products, null, 2));
}

$(function () {
  $('#search, #filter').on('input change', render);
  $('#cancelBtn').on('click', resetForm);

  $('#productForm').on('submit', function (event) {
    event.preventDefault();
    const p = readProduct();
    const errors = validate(p);
    showErrors(errors);
    $('#formAlert').prop('hidden', true);
    if (Object.keys(errors).length) return;

    p.price = Number(p.price);
    const editing = Boolean(editingId);
    // PUT if editing, POST if new
    $.ajax({
      url: editing ? '/api/products/' + editingId : '/api/products',
      method: editing ? 'PUT' : 'POST',
      contentType: 'application/json',
      data: JSON.stringify(p)
    }).done(function () {
      resetForm();
      loadProducts();
      $('#formAlert').text((editing ? 'Updated ' : 'Added ') + p.description + '.').prop('hidden', false);
    }).fail(serverError);
  });

  loadProducts();
});
