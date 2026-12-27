/* app.js - navigation, forms and clicks. Every change goes to the Python API. */
const page = () => PAGES[location.hash.slice(1)] ? location.hash.slice(1) : 'dashboard';

function render() {
  const p = page(), [title, , sub] = PAGES[p];
  $('#pageTitle').textContent = title;
  $('#pageSub').textContent = sub;
  $('#shopName').textContent = db.settings.shop;
  $('#view').innerHTML = VIEWS[p]();
  const low = lowStock().length, pending = db.orders.filter(o => o.status === 'Pending').length;
  const count = {stock: low, orders: pending};
  $('#nav').innerHTML = Object.entries(PAGES).map(([k, [t, ic]]) =>
    `<a href="#${k}" class="${k === p ? 'on' : ''}">${icon(ic)}${t}${count[k] ? `<em>${count[k]}</em>` : ''}</a>`).join('');
  $('#bellDot').hidden = !low;
  document.documentElement.dataset.theme = db.settings.theme;
  $('#themeBtn').innerHTML = icon(db.settings.theme === 'dark' ? 'sun' : 'moon');
}
async function refresh() { db = await api('/api/state'); render(); }

/* Call the API, reload data and show a message. Returns false on error. */
async function send(url, method, data, msg) {
  try {
    const out = await api(url, method, data);
    await refresh();
    if (msg) toast(msg);
    return out;
  } catch (e) { toast(e.message, true); return false; }
}

/* ---------- Modal & forms ---------- */
function openModal(title, body, onSave, saveLabel = 'Save') {
  const m = $('#modal'), box = $('.box', m);
  box.innerHTML = `<h2>${title}</h2><form class="form">${body}<div class="foot full"><button type="button" class="btn" data-act="close">Close</button>${onSave ? `<button class="btn pri">${saveLabel}</button>` : ''}</div></form>`;
  $('form', box).onsubmit = async e => {
    e.preventDefault();
    const submit = $('.btn.pri', e.target);
    if (!onSave || !submit || submit.disabled) return;
    submit.disabled = true;
    if (await onSave(Object.fromEntries(new FormData(e.target))) !== false) m.hidden = true;
    submit.disabled = false;
  };
  m.hidden = false;
  const first = $('input,select', box);
  if (first) first.focus();
}
const field = (label, name, value = '', attrs = '', cls = '') => `<label class="${cls}">${label}<input name="${name}" value="${esc(value)}" ${attrs}></label>`;
const NUM = 'type="number" min="0" step="0.01" required';
const INT = 'type="number" min="0" step="1" required';

function productForm(id) {
  const p = product(id) || {};
  openModal(id ? '✏️ Edit product' : '✨ New product',
    field('Name', 'name', p.name, 'required maxlength="60"', 'full') +
    field('Category', 'category', p.category, 'required maxlength="30"') +
    field('Icon (emoji)', 'emoji', p.emoji || '📦', 'maxlength="4"') +
    field('Selling price ₹', 'price', p.price, NUM) + field('Cost price ₹', 'cost', p.cost, NUM) +
    (id ? '' : field('Opening stock', 'stock', 0, INT)) + field('Low stock alert', 'min', p.min ?? 5, INT),
    f => send(id ? `/api/products/${id}` : '/api/products', id ? 'PUT' : 'POST', f, 'Product saved'));
}

function stockForm(id) {
  const p = product(id);
  openModal(`📦 ${esc(p.name)} (current: ${p.stock})`,
    `<label>Type<select name="type">${options([['in', 'Stock In (received)'], ['out', 'Stock Out (damaged / returned)']])}</select></label>` +
    field('Quantity', 'qty', '', 'type="number" min="1" step="1" required') + field('Reason', 'reason', '', 'placeholder="Received from supplier"', 'full'),
    f => send(`/api/products/${id}/stock`, 'POST', f, 'Stock updated'));
}

function customerForm(id) {
  const c = db.customers.find(x => x.id === id) || {};
  openModal(id ? '✏️ Edit customer' : '🙋 New customer',
    field('Name', 'name', c.name, 'required maxlength="50"', 'full') + field('Phone', 'phone', c.phone, 'type="tel" maxlength="15"') + field('Address', 'address', c.address),
    f => send(id ? `/api/customers/${id}` : '/api/customers', id ? 'PUT' : 'POST', f, 'Customer saved'));
}

function orderForm() {
  if (!db.products.length) return toast('Add a product first', true);
  openModal('🧾 New customer order',
    `<label class="full">Customer<select name="customer">${customerOptions('')}</select></label>` +
    db.products.map(p => `<label>${esc(p.emoji)} ${esc(p.name)} (${p.stock})<input name="q_${p.id}" type="number" min="0" max="${Math.max(p.stock, 0)}" step="1" placeholder="0" ${p.stock <= 0 ? 'disabled' : ''}></label>`).join('') +
    field('Note', 'note', '', 'placeholder="Deliver by evening"', 'full'),
    f => {
      const items = db.products.filter(p => +f['q_' + p.id] > 0).map(p => ({pid: p.id, qty: +f['q_' + p.id]}));
      return send('/api/orders', 'POST', {customer: f.customer, note: f.note, items}, 'Order created and stock reserved');
    }, 'Create order');
}

function invoice(id) {
  const s = db.sales.find(x => x.id === id), st = db.settings;
  const html = `<div style="text-align:center"><h3>${esc(st.shop)}</h3><div>${esc(st.address)}</div><div>${esc(st.phone)}</div></div>
    <p style="margin:10px 0">Bill #${s.no} · ${fmtDate(s.date)}<br>${esc(custName(s.customer))} · ${esc(payName(s.mode))}</p>
    <table><tr><th>Item</th><th>Qty</th><th class="num">Amount</th></tr>${s.items.map(i => `<tr><td>${esc(i.name)}</td><td>${i.qty}</td><td class="num">${money(i.price * i.qty)}</td></tr>`).join('')}</table>
    <p style="text-align:right;margin-top:10px">Subtotal ${money(s.subtotal)}<br>Discount ${money(s.discount)}<br>GST ${money(s.gst)}<br><b style="font-size:18px">Total ${money(s.total)}</b></p>
    <p style="text-align:center;margin-top:10px">Thank you! Visit again 🙏</p>`;
  $('#printArea').innerHTML = html;
  openModal('🧾 Invoice', `<div class="full">${html}</div>`, () => { window.print(); return false; }, 'Print / PDF');
}

function csv(name, rows) {
  const cell = v => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s) && isNaN(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
  downloadFile(name, '\ufeff' + rows.map(r => r.map(cell).join(',')).join('\n'), 'text/csv');
  toast('CSV downloaded');
}

/* ---------- Click actions ---------- */
const ACTIONS = {
  close: () => $('#modal').hidden = true,
  cat: id => { ui.cat = id; render(); },
  'product-form': productForm,
  'stock-form': stockForm,
  'customer-form': customerForm,
  'order-form': orderForm,
  invoice,
  'product-del': async id => {
    if (!confirm(`"${product(id).name}" - delete this product?`)) return;
    if (await send(`/api/products/${id}`, 'DELETE', {}, 'Product deleted')) {
      ui.cart = ui.cart.filter(x => x.pid !== id); render();
    }
  },
  'customer-del': async id => {
    if (!confirm('Delete this customer?')) return;
    if (ui.customer === id) ui.customer = '';
    await send(`/api/customers/${id}`, 'DELETE', {}, 'Customer deleted');
  },
  'cart-add': id => {
    const p = product(id), line = ui.cart.find(i => i.pid === id);
    if ((line ? line.qty : 0) >= p.stock) return toast('No more stock available', true);
    if (line) line.qty++; else ui.cart.push({pid: id, name: p.name, price: p.price, cost: p.cost, qty: 1});
    render();
  },
  'cart-qty': (id, el) => {
    const line = ui.cart.find(i => i.pid === id);
    if (+el.dataset.d > 0) return ACTIONS['cart-add'](id);
    if (--line.qty <= 0) ui.cart = ui.cart.filter(i => i !== line);
    render();
  },
  'cart-clear': () => { ui.cart = []; ui.discount = 0; render(); },
  checkout: async () => {
    if (!ui.cart.length) return toast('Cart is empty', true);
    if (ui.busy) return;
    ui.busy = true;
    const out = await send('/api/sales', 'POST', {customer: ui.customer, mode: ui.mode, discount: ui.discount, items: ui.cart.map(i => ({pid: i.pid, qty: i.qty}))}, 'Bill created');
    ui.busy = false;
    if (!out) return;
    Object.assign(ui, {cart: [], discount: 0, customer: '', mode: 'Cash'});
    render();
    invoice(out.id);
  },
  'order-next': id => {
    const o = db.orders.find(x => x.id === id);
    if (o.status === 'Pending') return send(`/api/orders/${id}/pack`, 'POST', {}, `Order #${o.no} packed`);
    openModal(`🚚 Order #${o.no} - deliver`,
      `<label class="full">Payment method<select name="mode">${options((o.customer ? ['Cash', 'UPI', 'Card', 'Udhaar'] : ['Cash', 'UPI', 'Card']).map(x => [x, payName(x)]))}</select></label>`,
      f => send(`/api/orders/${id}/deliver`, 'POST', f, 'Delivered and added to sales'), 'Deliver');
  },
  'order-cancel': async id => {
    const o = db.orders.find(x => x.id === id);
    if (!confirm(`Order #${o.no} - cancel this order?`)) return;
    await send(`/api/orders/${id}/cancel`, 'POST', {}, 'Order cancelled and stock returned');
  },
  'export-products': () => csv('products.csv', [['Name', 'Category', 'Price', 'Cost', 'Stock'], ...db.products.map(p => [p.name, p.category, p.price, p.cost, p.stock])]),
  'export-sales': () => csv('sales.csv', [['Bill', 'Date', 'Customer', 'Items', 'Payment', 'Total'], ...reportSales().map(s => [s.no, dayKey(s.date), custName(s.customer), s.items.map(i => `${i.name} x${i.qty}`).join('; '), payName(s.mode), s.total])]),
  backup: () => location.href = '/api/backup',
  'start-empty': async () => {
    if (!confirm('All products, sales, orders and customers will be deleted. Continue?')) return;
    ui.cart = []; ui.customer = ''; ui.cat = 'All';
    await send('/api/clear', 'POST', {}, 'Now add your own data');
  },
  'reset-demo': async () => {
    if (!confirm('Your current data will be replaced with demo data. Continue?')) return;
    ui.cart = []; ui.customer = ''; ui.cat = 'All';
    await send('/api/demo', 'POST', {}, 'Demo data restored');
  }
};

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (el && !el.disabled) ACTIONS[el.dataset.act](el.dataset.id, el);
  if (e.target.classList.contains('overlay')) e.target.hidden = true;
});

document.addEventListener('input', e => {
  if (e.target.id !== 'q') return;
  ui.q = e.target.value;
  const at = e.target.selectionStart;
  $('#view').innerHTML = VIEWS[page()]();
  const q = $('#q'); q.focus(); q.setSelectionRange(at, at);
});

document.addEventListener('change', e => {
  const {id, value} = e.target;
  if (id === 'cust') ui.customer = value;
  if (id === 'mode') ui.mode = value;
  if (id === 'disc') { ui.discount = Math.min(100, Math.max(0, +value || 0)); render(); }
  if (id === 'from' || id === 'to') { ui[id] = value; render(); }
});

document.addEventListener('submit', e => {
  if (e.target.id !== 'settingsForm') return;
  e.preventDefault();
  send('/api/settings', 'PUT', Object.fromEntries(new FormData(e.target)), 'Settings saved');
});

/* ---------- Command palette ---------- */
let palItems = [], palSel = 0;
function drawPalette() {
  const q = $('#palInput').value.toLowerCase();
  const all = [
    ...Object.entries(PAGES).map(([k, [t, ic]]) => ({ic: icon(ic), text: t, go: () => location.hash = k})),
    {ic: icon('plus'), text: 'Add new product', go: () => productForm()},
    {ic: icon('plus'), text: 'Create new order', go: orderForm},
    ...db.products.map(p => ({ic: esc(p.emoji), text: p.name, go: () => productForm(p.id)})),
    ...db.customers.map(c => ({ic: '👤', text: c.name, go: () => customerForm(c.id)}))
  ];
  palItems = all.filter(x => x.text.toLowerCase().includes(q)).slice(0, 8);
  palSel = Math.min(palSel, Math.max(palItems.length - 1, 0));
  $('#palList').innerHTML = palItems.map((x, i) => `<button class="${i === palSel ? 'sel' : ''}" data-i="${i}">${x.ic}<span>${esc(x.text)}</span></button>`).join('') || empty('Nothing found');
}
function openPalette() { $('#modal').hidden = true; $('#palette').hidden = false; $('#palInput').value = ''; palSel = 0; drawPalette(); $('#palInput').focus(); }
function runPalette(i) { if (!palItems[i]) return; $('#palette').hidden = true; palItems[i].go(); }

$('#palInput').oninput = () => { palSel = 0; drawPalette(); };
$('#palList').onclick = e => { const b = e.target.closest('[data-i]'); if (b) runPalette(+b.dataset.i); };
$('#cmdBtn').onclick = openPalette;

document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); return openPalette(); }
  if (e.key === 'Escape') { $('#modal').hidden = true; $('#palette').hidden = true; document.body.classList.remove('open'); }
  if (!$('#palette').hidden && ['ArrowDown', 'ArrowUp', 'Enter'].includes(e.key)) {
    e.preventDefault();
    if (e.key === 'Enter') return runPalette(palSel);
    palSel = (palSel + (e.key === 'ArrowDown' ? 1 : -1) + palItems.length) % (palItems.length || 1);
    drawPalette();
  }
});

/* ---------- Start ---------- */
$('#menuBtn').onclick = () => document.body.classList.add('open');
$('#scrim').onclick = () => document.body.classList.remove('open');
$('#themeBtn').onclick = () => send('/api/settings', 'PUT', {theme: db.settings.theme === 'dark' ? 'light' : 'dark'});
$('#bellBtn').onclick = () => location.hash = 'stock';
window.addEventListener('hashchange', () => { if (!db) return; ui.q = ''; ui.cat = 'All'; document.body.classList.remove('open'); render(); scrollTo(0, 0); });
document.querySelectorAll('[data-icon]').forEach(el => el.innerHTML = icon(el.dataset.icon));
refresh().catch(() => toast('Could not connect to the Python server', true));
