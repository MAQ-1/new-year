/**
 * A Little World: keeps sent worlds in this spreadsheet.
 *
 * Paste this whole file into Extensions > Apps Script, run `setup` once, then deploy it as a web app.
 * Step by step: APPS_SCRIPT_SETUP.md
 *
 * To switch a link off, change its Status from Active to Disabled. Change it back to switch it on again.
 */
var SHEET = 'Messages';
var SECRET = 'GOOGLE_SCRIPT_SECRET';
var ZONE = 'Asia/Kolkata';
var HEADERS = ['ID', 'SenderName', 'ReceiverName', 'Message', 'CreatedAt', 'Status', 'PlanetSeed', 'DrawingData', 'WorldVersion', 'ShareLink', 'PlanetConfig'];
var COL = { id: 0, sender: 1, receiver: 2, message: 3, created: 4, status: 5, seed: 6, drawing: 7, version: 8, link: 9, config: 10 };
var LIMITS = { name: 40, message: 300, strokes: 40, points: 400, body: 40000, grid: 4095 };
/** New letters allowed: per visitor in ten minutes, and from everyone together in an hour. */
var RATE = { visitor: 10, visitorSeconds: 600, everyone: 300, everyoneSeconds: 3600 };

/** Run this once from the editor. It makes the worksheet and, if you have not set a secret yet, creates one. */
function setup() {
  sheet_();
  var p = PropertiesService.getScriptProperties();
  if (!p.getProperty(SECRET)) p.setProperty(SECRET, (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''));
  console.log('Ready. The secret is in Project Settings > Script Properties > ' + SECRET);
}

/** Opening the address in a browser only shows that it is deployed. */
function doGet() { return ContentService.createTextOutput('A Little World is here.'); }

function doPost(e) {
  try {
    var text = e && e.postData && e.postData.contents;
    if (!text || text.length > LIMITS.body) return reply_({ ok: false, code: 'invalid' });
    var req; try { req = JSON.parse(text); } catch (x) { return reply_({ ok: false, code: 'invalid' }); }
    var secret = PropertiesService.getScriptProperties().getProperty(SECRET);
    if (!secret) return reply_({ ok: false, code: 'not_configured' });
    if (!req || !same_(req.secret, secret)) return reply_({ ok: false, code: 'unauthorized' });
    if (req.action === 'create') return reply_(create_(req));
    if (req.action === 'get') return reply_(get_(req.id));
    return reply_({ ok: false, code: 'invalid' });
  } catch (err) {
    // names and messages never reach the log
    var code = err && err.little ? err.little : 'unavailable';
    if (code === 'unavailable' || code === 'sheet_layout') console.error('doPost: ' + code + ' ' + (err && err.name));
    return reply_({ ok: false, code: code });
  }
}

// ---- one new world

function create_(req) {
  var w = check_(req.world);
  if (!/^[A-Za-z0-9-]{16,64}$/.test(req.requestId || '') || !/^[a-f0-9]{8,64}$/.test(req.client || '') || !/^https?:\/\/[^\/\s?#]+$/.test(req.baseUrl || '')) refuse_('invalid');
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(8000)) refuse_('busy');
  try {
    // the same letter sent twice, for instance after a dropped connection, is stored once
    var cache = CacheService.getScriptCache(), key = 'sent:' + req.requestId, before = cache.get(key);
    if (before) return JSON.parse(before);
    limit_(cache, 'v:' + req.client, RATE.visitor, RATE.visitorSeconds);
    limit_(cache, 'all', RATE.everyone, RATE.everyoneSeconds);

    var s = sheet_(), id = newId_(); while (find_(s, id)) id = newId_();
    var link = req.baseUrl + '/w/' + id, row = [];
    row[COL.id] = id; row[COL.sender] = w.senderName; row[COL.receiver] = w.receiverName; row[COL.message] = w.message;
    row[COL.created] = Utilities.formatDate(new Date(), ZONE, "yyyy-MM-dd'T'HH:mm:ssXXX"); row[COL.status] = 'Active';
    row[COL.seed] = w.planetSeed; row[COL.drawing] = JSON.stringify(w.drawingData); row[COL.version] = String(w.worldVersion); row[COL.link] = link; row[COL.config] = JSON.stringify(w.planetConfig);
    write_(s, row);
    var out = { ok: true, id: id, shareUrl: link };
    try { cache.put(key, JSON.stringify(out), 21600); } catch (x) { /* only the retry protection is lost */ }
    return out;
  } finally { lock.releaseLock(); }
}

/**
 * Writes a row as plain text and reads it back. A leading apostrophe tells Sheets "this is text", so a message such as
 * =IMPORTXML(...) is stored as words and never runs. Success is reported only if every cell holds exactly what was sent.
 */
function write_(s, row) {
  var at = s.getLastRow() + 1; if (at > s.getMaxRows()) s.insertRowsAfter(s.getMaxRows(), 50);
  var r = s.getRange(at, 1, 1, row.length);
  var asText = [function () { r.setNumberFormat('General'); return "'"; }, function () { r.setNumberFormat('@'); return ''; }];
  for (var k = 0; k < asText.length; k++) {
    var mark = asText[k]();
    r.setValues([row.map(function (v) { return mark + v; })]); SpreadsheetApp.flush();
    var got = r.getValues()[0], formulas = r.getFormulas()[0];
    if (row.every(function (v, i) { return got[i] === v && !formulas[i]; })) { menu_(s.getRange(at, COL.status + 1)); return; }
    r.clearContent();
  }
  SpreadsheetApp.flush(); refuse_('unavailable');
}
/** The Active / Disabled drop-down. Purely a convenience, so a failure here must not lose a letter. */
function menu_(cell) { try { cell.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['Active', 'Disabled'], true).setAllowInvalid(false).build()); } catch (x) { /* typing still works */ } }

// ---- one stored world

function get_(id) {
  if (typeof id !== 'string' || !/^[A-Za-z0-9]{22}$/.test(id)) refuse_('not_found');
  var s = sheet_(), at = find_(s, id); if (!at) refuse_('not_found');
  var v = s.getRange(at, 1, 1, HEADERS.length).getValues()[0];
  if (String(v[COL.status]).trim().toLowerCase() !== 'active') refuse_('not_found');
  return { ok: true, world: { senderName: String(v[COL.sender]), receiverName: String(v[COL.receiver]), message: String(v[COL.message]), planetSeed: String(v[COL.seed]), drawingData: JSON.parse(v[COL.drawing]), planetConfig: JSON.parse(v[COL.config]), worldVersion: Number(v[COL.version]) } };
}
/** Row number of an ID, or 0. */
function find_(s, id) {
  var last = s.getLastRow(); if (last < 2) return 0;
  var c = s.getRange(2, 1, last - 1, 1).createTextFinder(id).matchEntireCell(true).matchCase(true).findNext(); return c ? c.getRow() : 0;
}

// ---- the worksheet

function sheet_() {
  var book = SpreadsheetApp.getActiveSpreadsheet(), s = book.getSheetByName(SHEET) || book.insertSheet(SHEET);
  if (s.getMaxColumns() < HEADERS.length) s.insertColumnsAfter(s.getMaxColumns(), HEADERS.length - s.getMaxColumns());
  var r = s.getRange(1, 1, 1, HEADERS.length), now = r.getValues()[0];
  if (HEADERS.every(function (h, i) { return now[i] === h; })) return s;
  // never write headers over someone's data
  if (s.getLastRow() > 0) refuse_('sheet_layout');
  r.setValues([HEADERS]).setFontWeight('bold'); s.setFrozenRows(1); return s;
}

// ---- checks. The same rules as shared/rules.js in the website

function check_(w) {
  if (!w || typeof w !== 'object') refuse_('invalid');
  var c = w.planetConfig, d = w.drawingData, points = 0;
  if (!words_(w.senderName, LIMITS.name) || !words_(w.receiverName, LIMITS.name) || !words_(w.message, LIMITS.message)) refuse_('invalid');
  if (/[\r\n]/.test(w.senderName + w.receiverName)) refuse_('invalid');
  if (w.worldVersion !== 1 || typeof w.planetSeed !== 'string' || !/^\d{1,10}$/.test(w.planetSeed) || !c || typeof c.portrait !== 'boolean') refuse_('invalid');
  if (!Array.isArray(d) || !d.length || d.length > LIMITS.strokes) refuse_('invalid');
  d.forEach(function (s) {
    if (!Array.isArray(s) || !s.length || s.length % 2) refuse_('invalid'); points += s.length / 2;
    if (!s.every(function (v) { return typeof v === 'number' && v === Math.floor(v) && v >= 0 && v <= LIMITS.grid; })) refuse_('invalid');
  });
  if (points > LIMITS.points) refuse_('invalid');
  return { senderName: w.senderName, receiverName: w.receiverName, message: w.message, planetSeed: w.planetSeed, drawingData: d, planetConfig: { portrait: c.portrait }, worldVersion: 1 };
}
function words_(v, max) { return typeof v === 'string' && v.trim().length > 0 && Array.from(v).length <= max; }

/** Counts within a time window. Runs under the lock, so two letters at once cannot slip past. */
function limit_(cache, key, max, seconds) { var n = Number(cache.get('n:' + key)) || 0; if (n >= max) refuse_('rate'); cache.put('n:' + key, String(n + 1), seconds); }

// ---- small tools

/** 22 random letters and digits, about 130 bits: far too many to guess. */
function newId_() { for (;;) { var id = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Utilities.getUuid())).replace(/[^A-Za-z0-9]/g, '').slice(0, 22); if (id.length === 22) return id; } }
/** Compares fingerprints, so the time taken says nothing about the secret. */
function same_(a, b) { if (typeof a !== 'string' || !a) return false; var h = function (t) { return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, t, Utilities.Charset.UTF_8); }, x = h(a), y = h(b), d = 0; for (var i = 0; i < x.length; i++) d |= x[i] ^ y[i]; return d === 0; }
function refuse_(code) { var e = new Error(code); e.little = code; throw e; }
function reply_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
