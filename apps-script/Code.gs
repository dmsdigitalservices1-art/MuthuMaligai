/**
 * Muthu Maligai — Google Sheet product backend.
 * Bound to the "Muthu Maligai Products" spreadsheet.
 * Sheet "Products" columns: id | name | category | subcategory | description | rating | available | keywords | image
 * GET  -> { ok:true, setupDone:bool, products:[...], deletedIds:[...] }
 * POST { action:"setup", password, products:[...] }        first run only: sets admin password + seeds sheet
 * POST { action:"saveAll", password, products:[...], deletedIds:[...] }
 *        replaces Products tab + Deleted tab (admin CRUD sync). deletedIds are
 *        tombstones: starter products the owner deleted before they were ever
 *        seeded into the Sheet, so they stay deleted for every customer
 *        without bulk-seeding the remaining starter products.
 * POST { action:"checkPassword", password }                -> { ok:true }
 * POST { action:"stats", password }                        -> dashboard counts (no names/phones)
 * POST { action:"userLogin", name, phone }                 -> { ok:true, user:{name,phone}, list:[...] }
 * POST { action:"saveList", name, phone, list:[...] }      -> { ok:true, count }
 * Customer login is Name + Phone only, NO PIN/password, by owner choice;
 * the phone number identifies the customer. Sheet "Users": phone | name |
 * createdAt | lastLogin. Sheet "Lists": phone | name | productId |
 * productName | qty | bought | updatedAt (owner view: who added what).
 */
var SHEET_NAME = 'Products';
var HEADERS = ['id','name','category','subcategory','description','rating','available','keywords','image'];

function sheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAME);
    sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]);
    sh.setFrozenRows(1);
  }
  return sh;
}

function readProducts_() {
  var sh = sheet_();
  var last = sh.getLastRow();
  if (last < 2) return [];
  var rows = sh.getRange(2, 1, last - 1, HEADERS.length).getValues();
  var out = [];
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    if (!r[0] && !r[1]) continue;
    out.push({
      id: String(r[0]),
      name: String(r[1]),
      category: String(r[2]),
      subcategory: String(r[3]),
      description: String(r[4]),
      rating: Number(r[5]) || 0,
      available: r[6] === true || String(r[6]).toLowerCase() === 'true',
      keywords: String(r[7] || ''),
      image: String(r[8] || '')
    });
  }
  return out;
}

function writeProductsInner_(products) {
  var sh = sheet_();
  var last = sh.getLastRow();
  if (last > 1) sh.getRange(2, 1, last - 1, HEADERS.length).clearContent();
  if (products && products.length) {
    var values = products.map(function (p) {
      return [String(p.id || ''), String(p.name || ''), String(p.category || ''),
        String(p.subcategory || ''), String(p.description || ''),
        Number(p.rating) || 0, p.available !== false,
        String(p.keywords || ''), String(p.image || '')];
    });
    sh.getRange(2, 1, values.length, HEADERS.length).setValues(values);
  }
}

function writeProducts_(products) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { writeProductsInner_(products); } finally { lock.releaseLock(); }
}

var DELETED_SHEET = 'Deleted';
var DELETED_HEADERS = ['id'];

function readDeletedIds_() {
  var sh = tab_(DELETED_SHEET, DELETED_HEADERS);
  var last = sh.getLastRow();
  if (last < 2) return [];
  var rows = sh.getRange(2, 1, last - 1, 1).getValues();
  var out = [], seen = {};
  for (var i = 0; i < rows.length; i++) {
    var id = String(rows[i][0] || '').trim();
    if (id && !seen[id]) { seen[id] = true; out.push(id); }
  }
  return out;
}

function writeDeletedIdsInner_(deletedIds) {
  var sh = tab_(DELETED_SHEET, DELETED_HEADERS);
  var last = sh.getLastRow();
  if (last > 1) sh.getRange(2, 1, last - 1, 1).clearContent();
  var seen = {}, values = [];
  (deletedIds || []).forEach(function (raw) {
    var id = String(raw || '').trim();
    if (id && !seen[id] && values.length < 1000) { seen[id] = true; values.push([id]); }
  });
  if (values.length) sh.getRange(2, 1, values.length, 1).setValues(values);
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  var props = PropertiesService.getScriptProperties();
  return json_({
    ok: true,
    setupDone: !!props.getProperty('ADMIN_PASSWORD'),
    products: readProducts_(),
    deletedIds: readDeletedIds_()
  });
}


var USERS_SHEET = 'Users';
var USERS_HEADERS = ['phone','name','createdAt','lastLogin'];
var LISTS_SHEET = 'Lists';
var LISTS_HEADERS = ['phone','name','productId','productName','qty','bought','updatedAt'];

function tab_(name, headers) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, sh.getMaxRows(), 1).setNumberFormat('@'); // phone stays text
  }
  return sh;
}

function normPhone_(raw) {
  var d = String(raw || '').replace(/\D/g, '');
  if (d.length === 12 && d.indexOf('91') === 0) d = d.slice(2);
  return d;
}

function validName_(raw) {
  var n = String(raw || '').trim().slice(0, 60);
  return n;
}

function upsertUser_(name, phone) {
  var sh = tab_(USERS_SHEET, USERS_HEADERS);
  var last = sh.getLastRow();
  var now = new Date();
  if (last > 1) {
    var rows = sh.getRange(2, 1, last - 1, USERS_HEADERS.length).getValues();
    for (var i = 0; i < rows.length; i++) {
      if (normPhone_(rows[i][0]) === phone) {
        sh.getRange(i + 2, 1, 1, USERS_HEADERS.length)
          .setValues([[phone, name, rows[i][2] || now, now]]);
        return;
      }
    }
  }
  sh.appendRow([phone, name, now, now]);
}

function readUserList_(phone) {
  var sh = tab_(LISTS_SHEET, LISTS_HEADERS);
  var last = sh.getLastRow();
  var out = [];
  if (last < 2) return out;
  var rows = sh.getRange(2, 1, last - 1, LISTS_HEADERS.length).getValues();
  for (var i = 0; i < rows.length; i++) {
    if (normPhone_(rows[i][0]) !== phone || !rows[i][2]) continue;
    out.push({
      id: String(rows[i][2]),
      qty: Math.min(99, Math.max(1, Number(rows[i][4]) || 1)),
      bought: rows[i][5] === true || String(rows[i][5]).toLowerCase() === 'true'
    });
  }
  return out;
}

function userLogin_(body) {
  var name = validName_(body.name);
  var phone = normPhone_(body.phone);
  if (!name) return json_({ ok: false, error: 'Please enter your name.' });
  if (phone.length !== 10) return json_({ ok: false, error: 'Please enter a valid 10-digit phone number.' });
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    upsertUser_(name, phone);
    return json_({ ok: true, user: { name: name, phone: phone }, list: readUserList_(phone) });
  } finally {
    lock.releaseLock();
  }
}

function saveUserList_(body) {
  var name = validName_(body.name);
  var phone = normPhone_(body.phone);
  if (!name) return json_({ ok: false, error: 'Please enter your name.' });
  if (phone.length !== 10) return json_({ ok: false, error: 'Please enter a valid 10-digit phone number.' });
  if (!Array.isArray(body.list)) return json_({ ok: false, error: 'list array required.' });
  if (body.list.length > 200) return json_({ ok: false, error: 'List is too large.' });
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    upsertUser_(name, phone);
    var sh = tab_(LISTS_SHEET, LISTS_HEADERS);
    var last = sh.getLastRow();
    var keep = [];
    if (last > 1) {
      var rows = sh.getRange(2, 1, last - 1, LISTS_HEADERS.length).getValues();
      for (var i = 0; i < rows.length; i++) {
        if (normPhone_(rows[i][0]) !== phone) keep.push(rows[i]);
      }
      sh.getRange(2, 1, last - 1, LISTS_HEADERS.length).clearContent();
    }
    var now = new Date();
    var mine = [];
    for (var j = 0; j < body.list.length; j++) {
      var it = body.list[j] || {};
      if (!it.id) continue;
      mine.push([phone, name, String(it.id), String(it.name || ''),
        Math.min(99, Math.max(1, Number(it.qty) || 1)),
        it.bought === true, now]);
    }
    var all = keep.concat(mine);
    if (all.length) sh.getRange(2, 1, all.length, LISTS_HEADERS.length).setValues(all);
    return json_({ ok: true, count: mine.length });
  } finally {
    lock.releaseLock();
  }
}

function stats_() {
  var users = tab_(USERS_SHEET, USERS_HEADERS);
  var memberPhones = {};
  var uLast = users.getLastRow();
  if (uLast > 1) {
    var uRows = users.getRange(2, 1, uLast - 1, 1).getValues();
    for (var i = 0; i < uRows.length; i++) {
      var ph = normPhone_(uRows[i][0]);
      if (ph) memberPhones[ph] = true;
    }
  }
  var lists = tab_(LISTS_SHEET, LISTS_HEADERS);
  var listPhones = {}, byProduct = {};
  var listItems = 0, listQty = 0;
  var lLast = lists.getLastRow();
  if (lLast > 1) {
    var lRows = lists.getRange(2, 1, lLast - 1, LISTS_HEADERS.length).getValues();
    for (var j = 0; j < lRows.length; j++) {
      if (!lRows[j][2]) continue;
      var qty = Math.min(99, Math.max(1, Number(lRows[j][4]) || 1));
      listItems++; listQty += qty;
      var lp = normPhone_(lRows[j][0]);
      if (lp) listPhones[lp] = true;
      var nm = String(lRows[j][3] || lRows[j][2]).replace(/\s*\[[^\]]*\]\s*$/, '');
      byProduct[nm] = (byProduct[nm] || 0) + qty;
    }
  }
  var top = Object.keys(byProduct).map(function (k) { return { name: k, count: byProduct[k] }; })
    .sort(function (a, b) { return b.count - a.count; }).slice(0, 5);
  return json_({ ok: true, members: Object.keys(memberPhones).length,
    listItems: listItems, listQty: listQty,
    listMembers: Object.keys(listPhones).length, topProducts: top });
}

function doPost(e) {
  var body = {};
  try { body = JSON.parse(e.postData.contents || '{}'); } catch (err) {}
  var props = PropertiesService.getScriptProperties();
  var saved = props.getProperty('ADMIN_PASSWORD');

  if (body.action === 'setup') {
    if (saved) return json_({ ok: false, error: 'Setup already done. Use the admin password.' });
    if (!body.password || String(body.password).length < 4) {
      return json_({ ok: false, error: 'Password must be at least 4 characters.' });
    }
    props.setProperty('ADMIN_PASSWORD', String(body.password));
    if (body.products && body.products.length && readProducts_().length === 0) {
      writeProducts_(body.products);
    }
    return json_({ ok: true, products: readProducts_(), deletedIds: readDeletedIds_() });
  }

  // Customer login/list: Name + Phone only (no PIN, owner choice). No admin password.
  if (body.action === 'userLogin') return userLogin_(body);
  if (body.action === 'saveList') return saveUserList_(body);

  if (!saved) return json_({ ok: false, error: 'Setup not done yet.', setupDone: false });
  if (String(body.password || '') !== saved) {
    return json_({ ok: false, error: 'Wrong admin password.' });
  }

  if (body.action === 'checkPassword') return json_({ ok: true });
  if (body.action === 'stats') return stats_();
  if (body.action === 'saveAll') {
    if (!Array.isArray(body.products)) return json_({ ok: false, error: 'products array required.' });
    var lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      writeProductsInner_(body.products);
      // Tombstones replace the Deleted tab when sent; absent = leave as-is
      // (older admin versions that do not know about deletedIds).
      if (Array.isArray(body.deletedIds)) writeDeletedIdsInner_(body.deletedIds);
    } finally {
      lock.releaseLock();
    }
    return json_({ ok: true, count: body.products.length, products: readProducts_(), deletedIds: readDeletedIds_() });
  }
  return json_({ ok: false, error: 'Unknown action.' });
}
