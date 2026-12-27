/* core.js - icons, helpers and Python API calls */
const ICONS = {
  home:'<path d="M3 11l9-8 9 8M5 9.5V21h14V9.5M10 21v-6h4v6"/>',
  box:'<path d="M21 8l-9-5-9 5v8l9 5 9-5zM3 8l9 5 9-5M12 13v8"/>',
  layers:'<path d="M12 3l9 5-9 5-9-5zM3 13l9 5 9-5"/>',
  cart:'<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l3 13h11l2-9H6"/>',
  clip:'<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2h6v2M9 11h6M9 15h6"/>',
  users:'<circle cx="9" cy="8" r="4"/><path d="M2 21c0-4 3-6 7-6s7 2 7 6M16 4a4 4 0 010 8M18 15c3 1 4 3 4 6"/>',
  chart:'<path d="M4 20V4M4 20h16M8 16v-5M12 16V7M16 16v-8"/>',
  gear:'<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>',
  store:'<path d="M3 9l2-5h14l2 5M3 9a3 3 0 006 0 3 3 0 006 0 3 3 0 006 0M5 12v9h14v-9M9 21v-5h6v5"/>',
  search:'<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  bell:'<path d="M6 16V10a6 6 0 0112 0v6l2 2H4zM10 21h4"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1 1M18 18l1 1M19 5l-1 1M6 18l-1 1"/>',
  moon:'<path d="M20 14A8 8 0 0110 4a8 8 0 1010 10z"/>',
  menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  edit:'<path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4"/>',
  trash:'<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14"/>',
  rupee:'<path d="M7 4h11M7 9h11M7 4c8 0 8 10 0 10l8 7"/>',
  trend:'<path d="M3 17l6-6 4 4 8-8M15 7h6v6"/>',
  alert:'<path d="M12 3l10 18H2zM12 10v4M12 17v1"/>',
  download:'<path d="M12 3v12M7 11l5 5 5-5M4 21h16"/>',
  upload:'<path d="M12 16V4M7 8l5-5 5 5M4 21h16"/>',
  print:'<path d="M6 9V3h12v6M6 18H3v-8h18v8h-3M7 14h10v7H7z"/>',
  shield:'<path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z"/>',
  phone:'<path d="M5 3h4l2 5-3 2a12 12 0 006 6l2-3 5 2v4a2 2 0 01-2 2A17 17 0 013 5a2 2 0 012-2z"/>'
};
const icon = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;
const $ = (s, el = document) => el.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const round = n => Math.round((n + Number.EPSILON) * 100) / 100;
const money = n => '₹' + round(n || 0).toLocaleString('en-IN');
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const dayKey = d => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`; };
const fmtDate = d => new Date(d).toLocaleString('en-IN', {day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit'});

function totals(items, discountPct, gstPct) {
  const subtotal = round(items.reduce((s, i) => s + i.price * i.qty, 0));
  const discount = round(subtotal * discountPct / 100);
  const gst = round((subtotal - discount) * gstPct / 100);
  return {subtotal, discount, gst, total: round(subtotal - discount + gst)};
}

/* All data comes from the Python backend */
let db = null;
async function api(url, method = 'GET', data) {
  const res = await fetch(url, method === 'GET' ? {} : {method, headers: {'Content-Type': 'application/json'}, body: JSON.stringify(data || {})});
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error || 'Server error');
  return out;
}

const product = id => db.products.find(p => p.id === id);
const custName = id => (db.customers.find(c => c.id === id) || {}).name || 'Walk-in Customer';
const lowStock = () => db.products.filter(p => p.stock <= p.min);

function downloadFile(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], {type}));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function toast(msg, bad) {
  const t = document.createElement('div');
  t.className = 'toast' + (bad ? ' bad' : '');
  t.textContent = (bad ? '⚠️ ' : '✅ ') + msg;
  $('#toasts').append(t);
  setTimeout(() => t.remove(), 3000);
}
