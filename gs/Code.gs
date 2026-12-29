/**
 * Nơi lưu trạng thái chung của web giao task.
 * Gắn vào một Google Sheet: Extensions > Apps Script, dán file này, thay KEY và KEY_QL, rồi
 * Deploy > New deployment > Web app, Execute as: Me, Who has access: Anyone.
 */
const KEY = 'THAY_BANG_KEY';
const KEY_QL = 'THAY_BANG_KEY_QUAN_LY'; // chỉ quản lý có, để phân task
const COLS = ['id', 'designer', 'deadline', 'note', 'done', 'by', 'at', 'status'];

function sheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let s = ss.getSheetByName('Trang thai');
  if (!s) {
    s = ss.insertSheet('Trang thai');
    s.getRange(1, 1, s.getMaxRows(), COLS.length).setNumberFormat('@');
    s.getRange(1, 1, 1, COLS.length).setValues([COLS]);
    s.setFrozenRows(1);
  }
  return s;
}
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function doGet(e) {
  if (e.parameter.key !== KEY) return json_({ ok: false, error: 'key' });
  const rows = {};
  sheet_().getDataRange().getValues().slice(1).forEach(r => {
    if (!r[0]) return;
    const o = {};
    COLS.forEach((c, i) => { if (i && r[i] !== '') o[c] = String(r[i]); });
    rows[r[0]] = o;
  });
  return json_({ ok: true, rows: rows });
}

function doPost(e) {
  let q;
  try { q = JSON.parse(e.postData.contents); } catch (x) { return json_({ ok: false, error: 'json' }); }
  if (q.key !== KEY) return json_({ ok: false, error: 'key' });
  if (!/^(NGUOI|I[0-9A-Z]+(\/\w+)?)$/.test(q.id || '') || !q.patch) return json_({ ok: false, error: 'id' });
  if (['designer', 'deadline', 'note', 'status'].some(c => c in q.patch) && q.ql !== KEY_QL) return json_({ ok: false, error: 'quyen' });
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const s = sheet_(), v = s.getDataRange().getValues();
    let i = v.findIndex((r, k) => k && r[0] === q.id);
    const old = i > 0 ? v[i] : [q.id].concat(COLS.slice(1).map(() => ''));
    // chỉ ghi các cột có trong patch, nên hai người sửa hai việc khác nhau không đè nhau
    const row = COLS.map((c, k) => k && Object.prototype.hasOwnProperty.call(q.patch, c) ? String(q.patch[c] == null ? '' : q.patch[c]).slice(0, 2000) : String(old[k]));
    if (i < 1) i = s.getLastRow();
    const g = s.getRange(i + 1, 1, 1, COLS.length);
    g.setNumberFormat('@');
    g.setValues([row]);
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
  return json_({ ok: true });
}
