/**
 * Muthu Maligai — Google Sheet product backend.
 * Bound to the "Muthu Maligai Products" spreadsheet.
 * Sheet "Products" columns: id | name | category | subcategory | description | rating | available | keywords | image
 * GET  -> { ok:true, setupDone:bool, products:[...] }
 * POST { action:"setup", password, products:[...] }        first run only: sets admin password + seeds sheet
 * POST { action:"saveAll", password, products:[...] }      replaces whole catalogue (admin CRUD sync)
 * POST { action:"checkPassword", password }                -> { ok:true }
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

function writeProducts_(products) {
  var sh = sheet_();
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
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
  } finally {
    lock.releaseLock();
  }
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
    products: readProducts_()
  });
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
    return json_({ ok: true, products: readProducts_() });
  }

  if (!saved) return json_({ ok: false, error: 'Setup not done yet.', setupDone: false });
  if (String(body.password || '') !== saved) {
    return json_({ ok: false, error: 'Wrong admin password.' });
  }

  if (body.action === 'checkPassword') return json_({ ok: true });
  if (body.action === 'saveAll') {
    if (!Array.isArray(body.products)) return json_({ ok: false, error: 'products array required.' });
    writeProducts_(body.products);
    return json_({ ok: true, count: body.products.length, products: readProducts_() });
  }
  return json_({ ok: false, error: 'Unknown action.' });
}
