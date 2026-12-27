/* views.js - HTML for every page */
const ui = {q: '', cat: 'All', cart: [], discount: 0, customer: '', mode: 'Cash', from: '', to: ''};

const empty = text => `<div class="empty">${icon('box')}<p>${text}</p></div>`;
const btn = (act, label, ic, cls = '', id = '') => `<button class="btn ${cls}" data-act="${act}" data-id="${id}">${ic ? icon(ic) : ''}${label}</button>`;
const stockBadge = p => p.stock <= 0 ? '<span class="badge bad">Out of stock</span>' : p.stock <= p.min ? `<span class="badge warn">Only ${p.stock} left</span>` : `<span class="badge ok">${p.stock} in stock</span>`;
const kpi = (g, ic, label, value, sub) => `<div class="card kpi ${g}"><div class="ico">${icon(ic)}</div><span>${label}</span><strong>${value}</strong><small>${sub}</small></div>`;
const options = (list, sel) => list.map(([v, t]) => `<option value="${esc(v)}" ${v === sel ? 'selected' : ''}>${esc(t)}</option>`).join('');
const customerOptions = sel => options([['', 'Walk-in Customer'], ...db.customers.map(c => [c.id, c.name])], sel);
const profit = s => s.subtotal - s.discount - s.items.reduce((a, i) => a + i.cost * i.qty, 0);
const sum = (list, fn) => list.reduce((a, x) => a + fn(x), 0);

function chips() {
  return `<div class="chips">${['All', ...new Set(db.products.map(p => p.category))].map(c =>
    `<button class="chip ${ui.cat === c ? 'on' : ''}" data-act="cat" data-id="${esc(c)}">${esc(c)}</button>`).join('')}</div>`;
}
const filtered = () => db.products.filter(p => (ui.cat === 'All' || p.category === ui.cat) && (p.name + p.category).toLowerCase().includes(ui.q.toLowerCase()));

const PAGES = {
  dashboard: ['Dashboard', 'home', 'Your shop today at a glance'],
  billing: ['Billing / POS', 'cart', 'Click a product to build a bill'],
  products: ['Products', 'box', 'Manage all your products'],
  stock: ['Stock', 'layers', 'Track every item coming in and going out'],
  orders: ['Orders', 'clip', 'Customer orders from pending to delivery'],
  customers: ['Customers', 'users', 'Your customers and their purchases'],
  reports: ['Sales Reports', 'chart', 'Revenue, profit and best sellers'],
  settings: ['Settings', 'gear', 'Shop details and backup']
};

const VIEWS = {
  dashboard() {
    const today = db.sales.filter(s => dayKey(s.date) === dayKey(new Date()));
    const days = [...Array(7)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() - 6 + i); return d; });
    const vals = days.map(d => sum(db.sales.filter(s => dayKey(s.date) === dayKey(d)), s => s.total));
    const max = Math.max(...vals, 1);
    const open = db.orders.filter(o => o.status === 'Pending' || o.status === 'Packed');
    const low = lowStock();
    return `
    <div class="grid g4">
      ${kpi('g-a', 'rupee', 'Today’s sales', money(sum(today, s => s.total)), today.length + ' bills')}
      ${kpi('g-b', 'trend', 'Today’s profit', money(sum(today, profit)), 'Excluding GST')}
      ${kpi('g-c', 'clip', 'Open orders', open.length, money(sum(open, o => o.total)) + ' value')}
      ${kpi('g-d', 'box', 'Stock value', money(sum(db.products, p => p.cost * p.stock)), db.products.length + ' products')}
    </div>
    <div class="grid g2">
      <div class="card"><h3>${icon('chart')} Sales in the last 7 days</h3><div class="bars">
        ${days.map((d, i) => `<div class="bar" title="${money(vals[i])}"><i style="height:${vals[i] / max * 80}%"></i>${d.toLocaleDateString('en-IN', {weekday: 'short'})}</div>`).join('')}
      </div></div>
      <div class="card"><h3>${icon('alert')} Low stock <a href="#stock">View all</a></h3>
        ${low.slice(0, 4).map(p => `<div class="row"><span class="ava">${esc(p.emoji)}</span><div><b>${esc(p.name)}</b><small>Minimum ${p.min}</small></div>${stockBadge(p)}</div>`).join('') || empty('All stock levels are fine 🎉')}
      </div>
    </div>
    <div class="card"><h3>${icon('rupee')} Recent sales <a href="#reports">Reports</a></h3>${salesTable([...db.sales].reverse().slice(0, 5))}</div>`;
  },

  products() {
    return `<div class="toolbar"><input class="grow" id="q" placeholder="🔍 Search products..." value="${esc(ui.q)}">
      ${btn('export-products', 'CSV', 'download')}${btn('product-form', 'New Product', 'plus', 'pri')}</div>
    ${chips()}
    <div class="products">${filtered().map(p => `<div class="card prod">
      <div class="emoji">${esc(p.emoji)}</div><h4>${esc(p.name)}</h4><small>${esc(p.category)} · Cost ${money(p.cost)}</small>
      <div class="price"><b>${money(p.price)}</b></div>${stockBadge(p)}
      <div class="actions" style="margin-top:12px">${btn('product-form', 'Edit', 'edit', 'sm', p.id)}${btn('stock-form', 'Stock', 'layers', 'sm', p.id)}<button class="btn sm bad" data-act="product-del" data-id="${p.id}" aria-label="Delete">${icon('trash')}</button></div>
    </div>`).join('')}</div>${filtered().length ? '' : empty('No products found')}`;
  },

  stock() {
    return `<div class="grid g4">
      ${kpi('g-a', 'layers', 'Total units', sum(db.products, p => p.stock), 'All products')}
      ${kpi('g-b', 'alert', 'Low / Out', lowStock().length, 'Needs restock')}
      ${kpi('g-c', 'rupee', 'Cost value', money(sum(db.products, p => p.cost * p.stock)), 'Money invested')}
      ${kpi('g-d', 'trend', 'Sale value', money(sum(db.products, p => p.price * p.stock)), 'If all sold')}
    </div>
    <div class="grid gh">
      <div class="card"><h3>${icon('box')} Current stock</h3>${[...db.products].sort((a, b) => (a.stock - a.min) - (b.stock - b.min)).map(p =>
        `<div class="row"><span class="ava">${esc(p.emoji)}</span><div><b>${esc(p.name)}</b><small>${stockBadge(p)}</small></div>${btn('stock-form', 'Update', 'plus', 'sm', p.id)}</div>`).join('') || empty('Add a product first')}</div>
      <div class="card"><h3>${icon('clip')} Stock history</h3>${db.moves.slice(0, 15).map(m =>
        `<div class="row"><span class="ava">${m.delta > 0 ? '📥' : '📤'}</span><div><b>${esc(m.name)}</b><small>${esc(m.reason)} · ${fmtDate(m.date)}</small></div><span class="badge ${m.delta > 0 ? 'ok' : 'bad'}">${m.delta > 0 ? '+' : ''}${m.delta}</span></div>`).join('') || empty('No entries yet')}</div>
    </div>`;
  },

  billing() {
    const t = totals(ui.cart, ui.discount, db.settings.gst);
    return `<div class="pos"><div>
      <div class="toolbar"><input class="grow" id="q" placeholder="🔍 Search products..." value="${esc(ui.q)}"></div>${chips()}
      <div class="products">${filtered().map(p => `<button class="card prod" data-act="cart-add" data-id="${p.id}" ${p.stock <= 0 ? 'disabled style="opacity:.45"' : ''}>
        <div class="emoji">${esc(p.emoji)}</div><h4>${esc(p.name)}</h4><div class="price"><b>${money(p.price)}</b></div>${stockBadge(p)}</button>`).join('')}</div></div>
      <div class="card cart"><h3>${icon('cart')} Current bill</h3>
        ${ui.cart.map(i => `<div class="row"><div></div><div><b>${esc(i.name)}</b><small>${money(i.price)} × ${i.qty}</small></div>
          <div class="qty"><button data-act="cart-qty" data-id="${i.pid}" data-d="-1" aria-label="Decrease">−</button>${i.qty}<button data-act="cart-qty" data-id="${i.pid}" data-d="1" aria-label="Increase">+</button></div></div>`).join('') || empty('Cart is empty')}
        <div class="form" style="margin:14px 0">
          <label class="full">Customer<select id="cust">${customerOptions(ui.customer)}</select></label>
          <label>Discount %<input id="disc" type="number" min="0" max="100" value="${ui.discount}"></label>
          <label>Payment<select id="mode">${options(['Cash', 'UPI', 'Card', 'Udhaar'].map(x => [x, x === 'Udhaar' ? 'Credit' : x]), ui.mode)}</select></label>
        </div>
        <div class="sum"><span>Subtotal</span><span>${money(t.subtotal)}</span></div>
        <div class="sum"><span>Discount</span><span>- ${money(t.discount)}</span></div>
        <div class="sum"><span>GST ${db.settings.gst}%</span><span>${money(t.gst)}</span></div>
        <div class="sum total"><span>Total</span><span>${money(t.total)}</span></div>
        <div class="foot">${btn('cart-clear', 'Clear', 'trash')}${btn('checkout', 'Create bill', 'print', 'pri')}</div>
      </div></div>`;
  },

  orders() {
    const col = {Pending: '🕒', Packed: '📦', Delivered: '✅', Cancelled: '❌'};
    return `<div class="toolbar"><span class="grow"></span>${btn('order-form', 'New Order', 'plus', 'pri')}</div>
    <div class="board">${Object.entries(col).map(([status, em]) => {
      const list = db.orders.filter(o => o.status === status).reverse();
      return `<div class="card col"><h3><span>${em} ${status}</span><span class="badge">${list.length}</span></h3>
      ${list.map(o => `<div class="order"><b>#${o.no} · ${esc(custName(o.customer))}</b>
        <small>${o.items.map(i => `${esc(i.name)} × ${i.qty}`).join(', ')}</small>
        ${o.note ? `<small>📝 ${esc(o.note)}</small>` : ''}<small>${fmtDate(o.date)}</small><b>${money(o.total)}</b>
        <div class="actions">${status === 'Pending' ? btn('order-next', 'Pack', 'box', 'sm pri', o.id) : ''}${status === 'Packed' ? btn('order-next', 'Deliver', 'trend', 'sm pri', o.id) : ''}${status === 'Pending' || status === 'Packed' ? btn('order-cancel', 'Cancel', '', 'sm bad', o.id) : ''}</div></div>`).join('') || empty('Empty')}</div>`;
    }).join('')}</div>`;
  },

  customers() {
    const list = db.customers.filter(c => (c.name + c.phone).toLowerCase().includes(ui.q.toLowerCase()));
    return `<div class="toolbar"><input class="grow" id="q" placeholder="🔍 Name or phone..." value="${esc(ui.q)}">${btn('customer-form', 'New Customer', 'plus', 'pri')}</div>
    <div class="products">${list.map(c => {
      const bills = db.sales.filter(s => s.customer === c.id);
      return `<div class="card prod"><div class="emoji">${esc(c.name.charAt(0).toUpperCase())}</div><h4>${esc(c.name)}</h4>
        <small>📞 ${esc(c.phone || '-')}<br>📍 ${esc(c.address || '-')}</small>
        <div class="price"><b>${money(sum(bills, s => s.total))}</b><span class="badge">${bills.length} bills</span></div>
        <div class="actions">${btn('customer-form', 'Edit', 'edit', 'sm', c.id)}<button class="btn sm bad" data-act="customer-del" data-id="${c.id}" aria-label="Delete">${icon('trash')}</button></div></div>`;
    }).join('')}</div>${list.length ? '' : empty('No customers found')}`;
  },

  reports() {
    const list = reportSales();
    const top = {};
    list.forEach(s => s.items.forEach(i => top[i.name] = (top[i.name] || 0) + i.qty));
    const best = Object.entries(top).sort((a, b) => b[1] - a[1]).slice(0, 5);
    return `<div class="toolbar"><label>From <input type="date" id="from" value="${ui.from}"></label><label>To <input type="date" id="to" value="${ui.to}"></label><span class="grow"></span>${btn('export-sales', 'Sales CSV', 'download', 'pri')}</div>
    <div class="grid g4">
      ${kpi('g-a', 'rupee', 'Total sales', money(sum(list, s => s.total)), list.length + ' bills')}
      ${kpi('g-b', 'trend', 'Profit', money(sum(list, profit)), 'Sales − cost')}
      ${kpi('g-c', 'cart', 'Average bill', money(list.length ? sum(list, s => s.total) / list.length : 0), 'Per bill')}
      ${kpi('g-d', 'shield', 'GST collected', money(sum(list, s => s.gst)), 'Total tax')}
    </div>
    <div class="grid g2">
      <div class="card"><h3>${icon('clip')} All bills</h3>${salesTable([...list].reverse())}</div>
      <div class="card"><h3>🏆 Best sellers</h3>${best.map(([n, q], i) => `<div class="row"><span class="ava">${['🥇', '🥈', '🥉', '4', '5'][i]}</span><div><b>${esc(n)}</b></div><span class="badge ok">${q} sold</span></div>`).join('') || empty('No data yet')}</div>
    </div>`;
  },

  settings() {
    const s = db.settings;
    return `<div class="grid gh">
      <div class="card"><h3>${icon('store')} Shop details</h3><form id="settingsForm" class="form">
        <label class="full">Shop name<input name="shop" required value="${esc(s.shop)}"></label>
        <label>Phone<input name="phone" value="${esc(s.phone)}"></label>
        <label>GST %<input name="gst" type="number" min="0" max="50" step="0.01" value="${s.gst}"></label>
        <label class="full">Address<input name="address" value="${esc(s.address)}"></label>
        <button class="btn pri full">Save</button></form></div>
      <div class="card"><h3>${icon('shield')} Data backup</h3>
        <p style="color:var(--muted);margin-bottom:14px">Data is stored in the <b>shop.db</b> (SQLite) file. Download a backup every week.</p>
        <div class="actions">${btn('backup', 'Backup', 'download', 'pri')}${btn('start-empty', 'Remove demo data', 'trash', 'bad')}${btn('reset-demo', 'Restore demo data', 'box')}</div></div>
    </div>`;
  }
};

const payName = m => m === 'Udhaar' ? 'Credit' : m;
const reportSales = () => db.sales.filter(s => (!ui.from || dayKey(s.date) >= ui.from) && (!ui.to || dayKey(s.date) <= ui.to));

function salesTable(list) {
  if (!list.length) return empty('No sales yet');
  return `<div class="table-wrap"><table><thead><tr><th>Bill</th><th>Customer</th><th>Date</th><th>Payment</th><th class="num">Total</th><th></th></tr></thead><tbody>
  ${list.map(s => `<tr><td><b>#${s.no}</b></td><td>${esc(custName(s.customer))}</td><td>${fmtDate(s.date)}</td><td><span class="badge ${s.mode === 'Udhaar' ? 'warn' : ''}">${esc(payName(s.mode))}</span></td><td class="num"><b>${money(s.total)}</b></td><td><button class="btn sm" data-act="invoice" data-id="${s.id}" aria-label="Invoice">${icon('print')}</button></td></tr>`).join('')}</tbody></table></div>`;
}
