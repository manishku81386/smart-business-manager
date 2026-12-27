/* extras.js - UPI QR and backup restore. Load this after app.js. */
let pay = {upi_id: '', qr_image: ''};

const loadPayment = async () => { pay = await api('/api/payment'); if (db) render(); };

function qrBox(amount) {
  if (!pay.upi_id && !pay.qr_image) {
    return '<div class="qr-box"><p>No UPI set. Add your UPI ID or QR in <a href="#settings">Settings</a>.</p></div>';
  }
  const src = pay.qr_image || `/api/upi-qr?amount=${amount}&v=${encodeURIComponent(pay.upi_id + db.settings.shop)}`;
  return `<div class="qr-box"><img src="${esc(src)}" alt="UPI QR code">
    <b>Scan and pay ${money(amount)}</b>
    <small>${pay.qr_image ? 'Customer has to type the amount' : esc(pay.upi_id)}</small>
    <small>Check that the money has arrived before giving the goods.</small></div>`;
}

/* ---- Billing: show QR when payment is UPI ---- */
const oldBilling = VIEWS.billing;
VIEWS.billing = () => {
  const html = oldBilling();
  if (ui.mode !== 'UPI' || !ui.cart.length) return html;
  const t = totals(ui.cart, ui.discount, db.settings.gst);
  return html.replace('<div class="foot">', qrBox(t.total) + '<div class="foot">');
};

/* ---- Settings: UPI and restore cards ---- */
const oldSettings = VIEWS.settings;
VIEWS.settings = () => oldSettings() + `
  <div class="grid gh">
    <div class="card"><h3>${icon('phone')} UPI payment</h3>
      <form id="upiForm" class="form">
        <label class="full">UPI ID<input name="upi_id" placeholder="yourname@bank" value="${esc(pay.upi_id)}"></label>
        <label class="full">Or upload your own QR image (optional)<input type="file" id="qrFile" accept="image/png,image/jpeg,image/webp"></label>
        <button class="btn pri full">Save UPI details</button>
      </form>
      ${pay.upi_id || pay.qr_image ? `<div class="qr-box"><img src="${esc(pay.qr_image || '/api/upi-qr?v=' + encodeURIComponent(pay.upi_id + db.settings.shop))}" alt="Your QR"></div>` : ''}
      ${pay.qr_image ? '<button class="btn bad sm" data-act="qr-remove">Remove uploaded QR</button>' : ''}
    </div>
    <div class="card"><h3>${icon('upload')} Restore backup</h3>
      <p style="color:var(--muted);margin-bottom:14px">Choose the <b>shop-backup.db</b> file you downloaded. It replaces all current data.</p>
      <label class="btn">${icon('upload')} Upload backup file<input type="file" id="restoreFile" accept=".db" hidden></label>
    </div>
  </div>`;

const readFile = file => new Promise((done, fail) => {
  const reader = new FileReader();
  reader.onload = () => done(reader.result);
  reader.onerror = fail;
  reader.readAsDataURL(file);
});

async function savePayment(data) {
  if (await send('/api/payment', 'PUT', data, 'UPI details saved')) await loadPayment();
}

ACTIONS['qr-remove'] = () => savePayment({upi_id: pay.upi_id, qr_image: ''});

document.addEventListener('submit', async e => {
  if (e.target.id !== 'upiForm') return;
  e.preventDefault();
  const data = {upi_id: e.target.upi_id.value};
  const file = $('#qrFile').files[0];
  if (file) data.qr_image = await readFile(file);
  savePayment(data);
});

document.addEventListener('change', async e => {
  if (e.target.id === 'mode' && page() === 'billing') render();

  if (e.target.id === 'restoreFile' && e.target.files[0]) {
    const file = e.target.files[0];
    e.target.value = '';
    if (!confirm('Current data will be replaced with this backup. Continue?')) return;
    const data = (await readFile(file)).split(',')[1];
    if (await send('/api/restore', 'POST', {file: data}, 'Backup restored')) {
      ui.cart = []; ui.customer = ''; ui.cat = 'All';
      await loadPayment();
    }
  }

  /* QR inside the "Deliver order" window */
  if (e.target.name === 'mode' && e.target.closest('#modal')) {
    const form = e.target.closest('form');
    const old = $('.qr-box', form);
    if (old) old.remove();
    if (e.target.value === 'UPI') $('.foot', form).insertAdjacentHTML('beforebegin', `<div class="full">${qrBox(ui.dueAmount)}</div>`);
  }
});

const oldNext = ACTIONS['order-next'];
ACTIONS['order-next'] = id => {
  ui.dueAmount = db.orders.find(o => o.id === id).total;
  return oldNext(id);
};

loadPayment().catch(() => toast('Could not load UPI details', true));