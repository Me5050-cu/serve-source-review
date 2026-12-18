// Serve Source site review: live sync into this Google Sheet.
// The review site posts each reviewer's full set of choices here a moment after every change.
// Sheets: "People" (one row per reviewer, with progress and a link to open their review)
//         "Picks"  (one row per choice or note, newest version only)

const SITE = 'https://me5050-cu.github.io/serve-source-review/';
const MAX_BYTES = 200000;
const PEOPLE = ['Name', 'Progress', 'Last update', 'Open their review', 'Reviewer id'];
const PICKS = ['Name', 'Area', 'Item', 'Choice', 'Decision', 'Note', 'Updated', 'Reviewer id'];

function doGet() { return out('Serve Source review sync is running.'); }

function doPost(e) {
  const raw = (e && e.postData && e.postData.contents) || '';
  if (!raw || raw.length > MAX_BYTES) return out('rejected');
  let d;
  try { d = JSON.parse(raw); } catch (err) { return out('rejected'); }
  const id = String(d.id || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 24);
  if (id.length < 8) return out('rejected');
  const who = clean(d.who, 60) || '(no name yet)';
  const when = new Date();
  const link = typeof d.link === 'string' && d.link.indexOf(SITE + '#review=') === 0 && d.link.length < 20000 ? d.link : '';
  const rows = Array.isArray(d.rows) ? d.rows.slice(0, 400) : [];

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const people = tab(ss, 'People', PEOPLE);
    const pv = people.getDataRange().getValues();
    let r = pv.findIndex((row, i) => i > 0 && row[4] === id);
    const prow = [who, clean(d.progress, 40), when, link, id];
    if (r > 0) people.getRange(r + 1, 1, 1, PEOPLE.length).setValues([prow]);
    else people.appendRow(prow);

    const picks = tab(ss, 'Picks', PICKS);
    const kept = picks.getDataRange().getValues().slice(1).filter(row => row[7] !== id);
    const mine = rows.map(x => [who, clean(x.area, 20), clean(x.item, 160), clean(x.choice, 120), clean(x.decision, 40), clean(x.note, 4000), when, id]);
    // values read back from the sheet lose the protective apostrophe, so clean them again before rewriting
    const all = kept.map(row => row.map(v => typeof v === 'string' ? clean(v, 5000) : v)).concat(mine);
    all.sort((a, b) => String(a[0]).localeCompare(String(b[0])));
    if (picks.getLastRow() > 1) picks.getRange(2, 1, picks.getLastRow() - 1, PICKS.length).clearContent();
    if (all.length) picks.getRange(2, 1, all.length, PICKS.length).setValues(all);
    if (all.length) picks.getRange(2, 7, all.length, 1).setNumberFormat('m/d/yyyy h:mm am/pm');
  } finally {
    lock.releaseLock();
  }
  return out('ok');
}

// Run once from the editor to remove rows whose name contains "(delete me)".
function removeTestRows() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ['People', 'Picks'].forEach(n => {
    const sh = ss.getSheetByName(n); if (!sh) return;
    const v = sh.getDataRange().getValues();
    for (let i = v.length - 1; i > 0; i--) if (String(v[i][0]).indexOf('(delete me)') >= 0) sh.deleteRow(i + 1);
  });
}

function tab(ss, name, head) {
  let sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  if (sh.getLastRow() === 0) {
    sh.appendRow(head);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, head.length).setFontWeight('bold');
  }
  return sh;
}

// Plain text only: a leading = + - @ would make Sheets treat a note as a formula.
function clean(v, n) {
  let s = String(v == null ? '' : v).slice(0, n);
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return s;
}

function out(t) { return ContentService.createTextOutput(t); }
