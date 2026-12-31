import { useEffect, useMemo, useRef, useState } from 'react';
import { API_URL, STARTER, CATS } from './data.js';

const KEY = 'mm_catalog_v1';
const clone = (v) => JSON.parse(JSON.stringify(v));

function normProducts(arr) {
  return (arr || [])
    .filter((p) => p && p.id && p.name)
    .map((p) => ({
      id: String(p.id),
      name: String(p.name),
      category: String(p.category || 'grocery'),
      subcategory: String(p.subcategory || ''),
      description: String(p.description || ''),
      rating: Number(p.rating) || 0,
      available: p.available === true || String(p.available).toLowerCase() === 'true',
      keywords: String(p.keywords || ''),
      image: String(p.image || ''),
    }));
}

// Same merge as admin.html: starter catalogue, sheet products override by id,
// sheet-only products append, deletedIds (tombstones) excluded everywhere.
function mergeCatalogue(sheetArr, deletedIds) {
  const dead = new Set(deletedIds || []);
  const m = new Map(STARTER.map((p) => [p.id, clone(p)]));
  const extra = [];
  for (const sp of sheetArr || []) {
    if (sp.category === "kids" || ["car-toys","soft-toys","educational","school","baby-care"].includes(sp.subcategory)) continue;
    if (m.has(sp.id)) { const st = m.get(sp.id); m.set(sp.id, sp.image && sp.image.includes("wikimedia.org") ? { ...sp, image: st.image } : sp); }
    else extra.push(sp);
  }
  return [...m.values(), ...extra].filter((p) => !dead.has(p.id));
}

async function apiPost(payload) {
  const r = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload),
  });
  return r.json();
}

export default function App() {
  const [phase, setPhase] = useState('loading'); // loading | login | setup | error | ready
  const [products, setProducts] = useState([]);
  const [sheetIds, setSheetIds] = useState(new Set());
  const [deletedIds, setDeletedIds] = useState(new Set());
  const [sheetProducts, setSheetProducts] = useState([]);
  const [pw, setPw] = useState(() => sessionStorage.getItem('mm_admin_pw') || '');
  const [loginErr, setLoginErr] = useState('');
  const [toast, setToast] = useState('');
  const [saving, setSaving] = useState(false);
  const [shopStatus, setShopStatus] = useState('open');
  const [q, setQ] = useState('');
  const [fcat, setFcat] = useState('');
  const [fsub, setFsub] = useState('');
  const [fstock, setFstock] = useState('');
  const [form, setForm] = useState(null); // null | product draft
  const [dashStats, setDashStats] = useState(null);
  const toastTimer = useRef(null);
  const fileRef = useRef(null);

  function showToast(msg, ms = 3200) {
    setToast(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), ms);
  }

  function persist(list) {
    try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) { /* ignore */ }
  }

  async function init() {
    setPhase('loading');
    try {
      const r = await fetch(API_URL);
      const d = await r.json();
      if (!d || !d.ok) throw new Error('bad response');
      const _st = (d.products || []).find((x) => x && x.id === '__shop_status__'); if (_st) setShopStatus(String(_st.name || 'open').toLowerCase());
      const sheet = normProducts((d.products || []).filter((x) => x && x.id !== '__shop_status__'));
      const dead = new Set((d.deletedIds || []).map(String));
      setSheetProducts(sheet);
      setDeletedIds(dead);
      if (!d.setupDone) { setPhase('setup'); return; }
      const saved = sessionStorage.getItem('mm_admin_pw') || '';
      if (saved) {
        const c = await apiPost({ action: 'checkPassword', password: saved });
        if (c && c.ok) {
          setPw(saved);
          setSheetIds(new Set(sheet.map((p) => p.id)));
          const merged = mergeCatalogue(sheet, dead);
          setProducts(merged); persist(merged);
          setPhase('ready');
          return;
        }
        sessionStorage.removeItem('mm_admin_pw');
        setPw('');
        setLoginErr('Session expired — please login again.');
      }
      setPhase('login');
    } catch (e) {
      setPhase('error');
    }
  }

  useEffect(() => { init(); }, []);

  async function fetchStats(password) {
    try {
      const d = await apiPost({ action: 'stats', password: password || pw });
      if (d && d.ok) setDashStats(d);
    } catch (e) { /* old backend: keep — */ }
  }

  useEffect(() => { if (phase === 'ready') fetchStats(); }, [phase]);


  async function doLogin(e) {
    e.preventDefault();
    setLoginErr('Checking…');
    try {
      const d = await apiPost({ action: 'checkPassword', password: pw });
      if (d && d.ok) {
        sessionStorage.setItem('mm_admin_pw', pw);
        setSheetIds(new Set(sheetProducts.map((p) => p.id)));
        const merged = mergeCatalogue(sheetProducts, deletedIds);
        setProducts(merged); persist(merged);
        setLoginErr('');
        setPhase('ready');
        showToast('Welcome ✓ Catalogue loaded from Google Sheet.');
      } else {
        setLoginErr((d && d.error) || 'Wrong admin password.');
      }
    } catch (err) {
      setLoginErr('Could not reach the Google Sheet. Check internet and try again.');
    }
  }

  function lockAdmin() {
    sessionStorage.removeItem('mm_admin_pw');
    setPw('');
    setPhase('login');
  }

  // Identical sync contract to admin.html: saveAll payload is only the
  // sheetIds products (gradual seeding) plus the full deletedIds list,
  // unless fullCatalogue (import/reset) sends everything.
  async function syncToSheet(successMsg, nextProducts, nextSheetIds, nextDeleted, fullCatalogue = false) {
    persist(nextProducts);
    setSaving(true);
    showToast('Saving to Google Sheet…', 6000);
    const payload = (fullCatalogue ? nextProducts : nextProducts.filter((p) => nextSheetIds.has(p.id))).concat([{ id: '__shop_status__', name: shopStatus, category: 'grocery', subcategory: '', description: '', rating: 0, available: true, keywords: '', image: '' }]);
    try {
      const d = await apiPost({
        action: 'saveAll',
        password: pw,
        products: payload,
        deletedIds: [...nextDeleted],
      });
      if (d && d.ok) {
        setSheetIds(new Set(payload.filter((p) => p.id !== '__shop_status__').map((p) => p.id)));
        showToast(successMsg + ' Saved to Google Sheet ✓ — live website updated for all customers.', 4200);
      } else {
        showToast('⚠️ Saved on this device only — Google Sheet save failed: ' + ((d && d.error) || 'unknown error') + '. Customers will NOT see this change yet.', 7000);
      }
    } catch (e) {
      showToast('⚠️ Saved on this device only — could not reach the Google Sheet. Customers will NOT see this change yet. Check internet and make any small edit to retry.', 7000);
    } finally {
      setSaving(false);
    }
  }

  function changeStatus(v) { setShopStatus(v); setTimeout(() => { /* sync after state set via effect below */ }, 0); syncStatus(v); }
  async function syncStatus(v) { setSaving(true); try { const payload = products.filter((p) => sheetIds.has(p.id)).concat([{ id: '__shop_status__', name: v, category: 'grocery', subcategory: '', description: '', rating: 0, available: true, keywords: '', image: '' }]); const d = await apiPost({ action: 'saveAll', password: pw, products: payload, deletedIds: [...deletedIds] }); showToast(d && d.ok ? 'Shop status: ' + v + ' ✓ Saved — customers see it now.' : '⚠️ Status save failed'); } catch (e) { showToast('⚠️ Could not reach Google Sheet'); } finally { setSaving(false); } }
  function applyChange(nextProducts, nextSheetIds, nextDeleted, msg, full = false) {
    setProducts(nextProducts);
    setSheetIds(nextSheetIds);
    setDeletedIds(nextDeleted);
    syncToSheet(msg, nextProducts, nextSheetIds, nextDeleted, full);
  }

  function saveProduct(e) {
    e.preventDefault();
    const id = form.id || 'p' + Date.now().toString(36);
    const data = {
      id,
      name: form.name.trim(),
      category: form.category,
      subcategory: form.subcategory,
      description: form.description.trim(),
      rating: Math.min(5, Math.max(0, parseFloat(form.rating) || 0)),
      available: form.available === 'true' || form.available === true,
      keywords: form.keywords.trim(),
      image: form.image.trim(),
    };
    const i = products.findIndex((p) => p.id === id);
    const next = i >= 0 ? products.map((p) => (p.id === id ? data : p)) : [data, ...products];
    const nextSheet = new Set(sheetIds); nextSheet.add(id);
    const nextDead = new Set(deletedIds); nextDead.delete(id); // resurrection
    setForm(null);
    applyChange(next, nextSheet, nextDead, i >= 0 ? 'Product updated ✓' : 'Product added ✓');
  }

  function delProduct(p) {
    if (!confirm(`Delete "${p.name}"? This cannot be undone.`)) return;
    const next = products.filter((x) => x.id !== p.id);
    const nextSheet = new Set(sheetIds); nextSheet.delete(p.id);
    const nextDead = new Set(deletedIds); nextDead.add(p.id); // tombstone
    applyChange(next, nextSheet, nextDead, 'Product deleted ✓');
  }

  function toggleStock(p) {
    const next = products.map((x) => (x.id === p.id ? { ...x, available: !x.available } : x));
    const nextSheet = new Set(sheetIds); nextSheet.add(p.id);
    const nextDead = new Set(deletedIds); nextDead.delete(p.id);
    applyChange(next, nextSheet, nextDead, `${p.name}: ${!p.available ? 'Available' : 'Out of Stock'} ✓`);
  }

  const remainingStarter = useMemo(
    () => STARTER.filter((p) => !sheetIds.has(p.id) && products.some((x) => x.id === p.id)),
    [sheetIds, products]
  );

  function addNextBatch() {
    const next = remainingStarter.slice(0, 20);
    if (!next.length) return;
    const nextSheet = new Set(sheetIds);
    next.forEach((p) => nextSheet.add(p.id));
    applyChange(products, nextSheet, deletedIds, `Added ${next.length} products to the Sheet ✓`);
  }

  function exportJSON() {
    const blob = new Blob([JSON.stringify(products, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'muthu-maligai-catalogue.json';
    a.click();
    URL.revokeObjectURL(a.href);
    showToast('Catalogue exported ✓');
  }

  async function importJSON(file) {
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!Array.isArray(data) || !data.length || !data.every((p) => p.id && p.name && p.subcategory && p.image)) throw new Error('bad');
      if (!confirm(`Import ${data.length} products? This replaces the current catalogue on the live website for all customers.`)) return;
      const clean = normProducts(data);
      const ids = new Set(clean.map((p) => p.id));
      // Starter products absent from the import must not reappear.
      const nextDead = new Set(STARTER.filter((p) => !ids.has(p.id)).map((p) => p.id));
      applyChange(clean, ids, nextDead, 'Catalogue imported ✓', true);
    } catch (e) {
      alert('That file is not a valid Muthu Maligai catalogue JSON.');
    }
  }

  function resetCatalog() {
    if (!confirm('Reset to the 80-product starter catalogue? Your changes on the live website will be lost.')) return;
    const next = clone(STARTER);
    applyChange(next, new Set(next.map((p) => p.id)), new Set(), 'Starter catalogue restored ✓', true);
  }

  const rows = products.filter((p) =>
    (!fcat || p.category === fcat) &&
    (!fsub || p.subcategory === fsub) &&
    (!fstock || (fstock === 'in' ? p.available : !p.available)) &&
    (!q || (p.name + ' ' + p.keywords).toLowerCase().includes(q.trim().toLowerCase()))
  );
  const availCount = products.filter((p) => p.available).length;
  const subOptions = Object.entries(CATS).filter(([, c]) => !fcat || c.category === fcat);
  const formSubs = form ? Object.entries(CATS).filter(([, c]) => c.category === form.category) : [];

  return (
    <>
      <header>
        <div className="hin">
          <img src="../icon-192.png" alt="" />
          <div>
            <h1>Muthu Maligai Admin</h1>
            <p>TMS Complex, Near SBI, Dindigul Road, Manapparai</p>
          </div>
          <a href="../index.html">← View Shop</a>
        </div>
      </header>

      <main className="wrap">
        {phase === 'loading' && (
          <div className="gate"><h2>Loading catalogue…</h2><p>Connecting to the Google Sheet.</p></div>
        )}

        {phase === 'error' && (
          <div className="gate">
            <h2>Could not reach the Google Sheet</h2>
            <p>Editing is paused so nothing is lost. Check your internet and try again.</p>
            <button className="btn gold" onClick={init}>↻ Retry</button>
          </div>
        )}

        {phase === 'setup' && (
          <div className="gate">
            <h2>First-Time Setup Needed</h2>
            <p>Admin setup is not done yet. Please open the original admin page once to set the admin password, then come back here.</p>
            <a className="btn gold" href="../admin.html">Open Original Admin</a>
          </div>
        )}

        {phase === 'login' && (
          <form className="gate" onSubmit={doLogin}>
            <h2>Admin Login</h2>
            <p>Enter the shop owner admin password to manage products. Changes save to the Google Sheet and reflect on the live website for all customers.</p>
            <div className="f">
              <label>Admin password</label>
              <input type="password" autoComplete="current-password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} />
            </div>
            {loginErr && <p className="err">{loginErr}</p>}
            <button className="btn gold" type="submit">Login</button>
          </form>
        )}

        {phase === 'ready' && (
          <>
            <div className="note">
              ℹ️ <b>Google Sheet connected:</b> all {products.length} products can be added, edited, deleted and
              stock-toggled here — changes reflect on the <b>live website for all customers</b>. Products enter the
              Sheet gradually (day by day) to stay safe.
            </div>

            <div className="stats">
              <div className="stat"><b>{dashStats ? dashStats.members : '—'}</b><span>👥 Members Logged In</span>{dashStats && <small style={{display:'block',color:'var(--mut)'}}>{dashStats.listMembers} added to My List</small>}</div>
              <div className="stat"><b>{products.length}</b><span>📦 Total Products</span></div>
              <div className="stat"><b>{availCount}</b><span>✅ Available</span></div>
              <div className="stat"><b>{products.length - availCount}</b><span>🔴 Out of Stock</span></div>
              <div className="stat"><b>{dashStats ? dashStats.listItems : '—'}</b><span>🛒 Products Added in My List</span>{dashStats && <small style={{display:'block',color:'var(--mut)'}}>total quantity {dashStats.listQty}</small>}</div>
              <div className="stat"><b>{sheetIds.size}</b><span>In Google Sheet</span><small style={{display:'block',color:'var(--mut)'}}>{remainingStarter.length} remaining to seed</small></div>
            </div>
            <div className="note" style={{display:'flex',gap:10,flexWrap:'wrap',alignItems:'center'}}>
              <span><b>🏆 Top in My List:</b> {dashStats && dashStats.topProducts && dashStats.topProducts.length
                ? dashStats.topProducts.map((x, i) => `${i + 1}. ${x.name} × ${x.count}`).join('  •  ')
                : '—'}</span>
              <button className="btn light small" style={{marginLeft:'auto'}} onClick={() => fetchStats()}>↻ Refresh counts</button>
            </div>

            <div className="bar">
              <input placeholder="Search products…" value={q} onChange={(e) => setQ(e.target.value)} />
              <select value={fcat} onChange={(e) => { setFcat(e.target.value); setFsub(''); }}>
                <option value="">All categories</option>
                <option value="grocery">Grocery</option>
              </select>
              <select value={fsub} onChange={(e) => setFsub(e.target.value)}>
                <option value="">All subcategories</option>
                {subOptions.map(([s, c]) => <option key={s} value={s}>{c.icon} {c.label}</option>)}
              </select>
              <select value={fstock} onChange={(e) => setFstock(e.target.value)}>
                <option value="">All stock</option>
                <option value="in">Available</option>
                <option value="out">Out of Stock</option>
              </select>
              <button className="btn gold" onClick={() => setForm({ id: '', name: '', category: 'grocery', subcategory: 'rice', description: '', rating: 4.5, available: 'true', keywords: '', image: '' })}>+ Add Product</button>
            </div>

            <div className="bar">
              <button className="btn" onClick={exportJSON}>⬇ Export JSON</button>
              <button className="btn light" onClick={() => fileRef.current && fileRef.current.click()}>⬆ Import JSON</button>
              <input ref={fileRef} type="file" accept=".json,application/json" hidden
                onChange={(e) => { importJSON(e.target.files[0]); e.target.value = ''; }} />
              <span style={{ alignSelf: 'center', fontWeight: 700 }}>Shop status:</span>
              <button className={'btn' + (shopStatus === 'open' ? ' gold' : ' light')} onClick={() => changeStatus('open')}>🟢 Open</button>
              <button className={'btn' + (shopStatus === 'lunch' ? ' gold' : ' light')} onClick={() => changeStatus('lunch')}>🟡 Lunch Break</button>
              <button className={'btn' + (shopStatus === 'closed' ? ' gold' : ' light')} onClick={() => changeStatus('closed')}>🔴 Closed</button>
              <button className="btn danger" onClick={resetCatalog}>↺ Reset to Starter Catalogue</button>
              <button className="btn" disabled={!remainingStarter.length || saving} onClick={addNextBatch}>
                {remainingStarter.length
                  ? `Add next ${Math.min(20, remainingStarter.length)} products to Sheet (${remainingStarter.length} remaining)`
                  : 'All products are in the Sheet ✓'}
              </button>
              <span className="count">{rows.length} of {products.length} products{saving ? ' • Saving…' : ''}</span>
              <button className="btn light" onClick={lockAdmin}>🔒 Lock Admin</button>
            </div>

            <div className="tableWrap">
              <table>
                <thead><tr><th>Image</th><th>Product</th><th className="hideM">Category</th><th>Rating</th><th>Stock</th><th>Actions</th></tr></thead>
                <tbody>
                  {rows.map((p) => (
                    <tr key={p.id}>
                      <td><img src={p.image} alt="" loading="lazy" /></td>
                      <td><b>{p.name}</b><br /><span className="mut">{p.description.slice(0, 70)}…</span>
                        {!sheetIds.has(p.id) && <><br /><span className="tag">Not in Sheet yet</span></>}</td>
                      <td className="hideM">{CATS[p.subcategory] ? `${CATS[p.subcategory].icon} ${CATS[p.subcategory].label}` : p.subcategory}<br /><span className="mut">{p.category}</span></td>
                      <td>{p.rating} ★</td>
                      <td>
                        <button className={`badge ${p.available ? '' : 'out'}`} title="Tap to change" onClick={() => toggleStock(p)}>
                          {p.available ? '● Available' : '● Out of Stock'}
                        </button>
                      </td>
                      <td className="actions">
                        <button className="btn light small" onClick={() => setForm({ ...p, available: String(p.available) })}>Edit</button>
                        <button className="btn danger small" onClick={() => delProduct(p)}>Delete</button>
                      </td>
                    </tr>
                  ))}
                  {!rows.length && (
                    <tr><td colSpan="6" className="empty">No products match. Add a product or change the filters.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </main>

      {form && (
        <div className="modal" onClick={(e) => { if (e.target === e.currentTarget) setForm(null); }}>
          <div className="sheet">
            <h2>{form.id ? 'Edit Product' : 'Add Product'}</h2>
            <form onSubmit={saveProduct}>
              <div className="f"><label>Product name *</label>
                <input required placeholder="e.g. Ponni Boiled Rice" value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
              <div className="two">
                <div className="f"><label>Category *</label>
                  <select value={form.category} onChange={(e) => {
                    const cat = e.target.value;
                    const first = Object.entries(CATS).find(([, c]) => c.category === cat);
                    setForm({ ...form, category: cat, subcategory: first ? first[0] : '' });
                  }}>
                    <option value="grocery">Grocery</option>
                  </select></div>
                <div className="f"><label>Subcategory *</label>
                  <select value={form.subcategory} onChange={(e) => setForm({ ...form, subcategory: e.target.value })}>
                    {formSubs.map(([s, c]) => <option key={s} value={s}>{c.icon} {c.label}</option>)}
                  </select></div>
              </div>
              <div className="f"><label>Two-line description *</label>
                <textarea rows="3" required placeholder="Short explanation customers will read on the product card."
                  value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
              <div className="two">
                <div className="f"><label>Rating (0–5) *</label>
                  <input type="number" min="0" max="5" step="0.1" required value={form.rating}
                    onChange={(e) => setForm({ ...form, rating: e.target.value })} /></div>
                <div className="f"><label>Availability *</label>
                  <select value={form.available} onChange={(e) => setForm({ ...form, available: e.target.value })}>
                    <option value="true">Available</option>
                    <option value="false">Out of Stock</option>
                  </select></div>
              </div>
              <div className="f"><label>Search keywords</label>
                <input placeholder="e.g. rice arisi daily cooking" value={form.keywords}
                  onChange={(e) => setForm({ ...form, keywords: e.target.value })} /></div>
              <div className="f"><label>Original product image URL *</label>
                <input required placeholder="https://…" value={form.image}
                  onChange={(e) => setForm({ ...form, image: e.target.value })} />
                {form.image && <img className="preview" src={form.image} alt="Product image preview" />}</div>
              <div className="formBtns">
                <button className="btn gold" type="submit">Save Product</button>
                <button className="btn light" type="button" onClick={() => setForm(null)}>Cancel</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {toast && <div className="toast">{toast}</div>}
    </>
  );
}
