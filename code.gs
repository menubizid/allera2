/**
 * ============================================================================
 *  ALLERA GROVE SIDOARJO — Backend REST API (Google Apps Script)
 *  Versi: 2.0  |  Arsitektur: SPA (index.html) + REST API + Google Spreadsheet
 *  Developer: Imada Development (Bintang Indonesia Group)
 * ============================================================================
 *
 *  CARA DEPLOY:
 *  1. Buat Google Spreadsheet baru, beri nama "DB_AlleraGrove_Sales".
 *  2. Buka Extensions > Apps Script, salin SELURUH isi file ini ke editor.
 *  3. Simpan (Ctrl+S). Jalankan fungsi setup() sekali untuk membuat sheet & header.
 *  4. Deploy > New deployment > pilih "Web app".
 *       - Execute as: Me
 *       - Who has access: Anyone
 *  5. Salin Web App URL, lalu tempel ke index.html pada konstanta API_URL.
 *
 *  ENDPOINT (semua via POST, Content-Type: text/plain;charset=utf-8, body = JSON):
 *    - submitLead          (publik) simpan formulir survei/konsultasi
 *    - registerAdmin       (terproteksi invite code) buat akun admin
 *    - loginAdmin          (publik) login admin -> token sesi
 *    - getLeads            (admin) baca semua prospek (wajib token)
 *    - updateLeadStatus    (admin) ubah status prospek (wajib token)
 *    - deleteLead          (admin) hapus prospek (wajib token)
 * ============================================================================
 */

/* ----------------------------- KONFIGURASI -------------------------------- */
var CFG = {
  DB_NAME: 'DB_AlleraGrove_Sales',
  INVITE_CODE: 'ALLERA-ADMIN-2026',   // Kode rahasia registrasi admin
  SHEET_LEADS: 'Leads_Survei',
  SHEET_ADMINS: 'Admins',
  TOKEN_DAYS: 30,                      // masa berlaku token (hari)
  RATE_LIMIT_MIN: 12,                  // maksimal submitLead per IP per menit
  ADMIN_FALLBACK_PASS: 'AlleraGrove2026' // password awal superadmin (bisa diubah)
};

/* ------------------------- UTIL: Secret & Token -------------------------- */
function getSecret() {
  var props = PropertiesService.getScriptProperties();
  var s = props.getProperty('AG_TOKEN_SECRET');
  if (!s) {
    s = Utilities.getUuid() + Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid();
    props.setProperty('AG_TOKEN_SECRET', s);
  }
  return s;
}

function signData(data) {
  var raw = Utilities.computeHmacSha256Signature(data, getSecret());
  return Utilities.base64EncodeWebSafe(raw);
}

function createToken(admin) {
  var payload = {
    a: admin.admin_id,
    e: admin.email,
    r: admin.role,
    exp: Date.now() + CFG.TOKEN_DAYS * 24 * 60 * 60 * 1000
  };
  var b64 = Utilities.base64EncodeWebSafe(JSON.stringify(payload));
  return b64 + '.' + signData(b64);
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  var parts = token.split('.');
  if (parts.length !== 2) return null;
  if (signData(parts[0]) !== parts[1]) return null;
  try {
    var decoded = Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString();
    var payload = JSON.parse(decoded);
    if (payload.exp && payload.exp < Date.now()) return null;
    return payload;
  } catch (e) {
    return null;
  }
}

function hashPassword(pass) {
  // SHA-256 (tidak disimpan sebagai plaintext)
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, pass, Utilities.Charset.UTF_8));
}

/* ----------------------------- SPREADSHEET ------------------------------- */
function getSS() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) {
    // Fallback: cari berdasarkan nama (jarang terjadi bila di-deploy terikat)
    var files = DriveApp.getFilesByName(CFG.DB_NAME);
    if (files.hasNext()) {
      ss = SpreadsheetApp.open(files.next());
    }
  }
  return ss;
}

function setup() {
  var ss = getSS();
  if (!ss) {
    ss = SpreadsheetApp.create(CFG.DB_NAME);
  }
  createLeadsSheet(ss);
  createAdminsSheet(ss);
  // Buat superadmin awal bila belum ada
  var admins = ss.getSheetByName(CFG.SHEET_ADMINS);
  if (admins.getLastRow() <= 1) {
    admins.appendRow([
      'ADM-001',
      'Superadmin Allera',
      'admin@alleragrovesidoarjo.com',
      '087748596134',
      hashPassword(CFG.ADMIN_FALLBACK_PASS),
      'superadmin',
      Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss')
    ]);
  }
  return 'Setup selesai. Spreadsheet: ' + ss.getName() + ' (ID: ' + ss.getId() + ')';
}

function createLeadsSheet(ss) {
  var s = ss.getSheetByName(CFG.SHEET_LEADS);
  if (!s) {
    s = ss.insertSheet(CFG.SHEET_LEADS);
    s.appendRow(['lead_id', 'timestamp', 'nama', 'phone', 'unit', 'kebutuhan', 'domisili', 'pesan', 'sumber', 'status', 'handled_by']);
    s.setFrozenRows(1);
  }
}

function createAdminsSheet(ss) {
  var s = ss.getSheetByName(CFG.SHEET_ADMINS);
  if (!s) {
    s = ss.insertSheet(CFG.SHEET_ADMINS);
    s.appendRow(['admin_id', 'nama', 'email', 'phone', 'password_hash', 'role', 'created_at']);
    s.setFrozenRows(1);
  }
}

/* ------------------------------- HELPERS --------------------------------- */
function normalizePhone(p) {
  if (!p) return '';
  p = String(p).replace(/[^0-9+]/g, '');
  if (p.indexOf('+62') === 0) p = '0' + p.slice(3);
  else if (p.indexOf('62') === 0) p = '0' + p.slice(2);
  if (p.indexOf('08') !== 0) {
    if (p.indexOf('8') === 0) p = '0' + p;
  }
  return p;
}

function isValidPhone(p) {
  p = normalizePhone(p);
  return /^08[0-9]{7,13}$/.test(p);
}

function generateLeadId(sheet) {
  var seq = (sheet.getLastRow() - 1); // baris data (tanpa header)
  var n = (seq + 1);
  var pad = ('000' + n).slice(-3);
  var d = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyyMMdd');
  return 'AG-' + d + '-' + pad;
}

function rateLimited(ip) {
  var props = PropertiesService.getScriptProperties();
  var key = 'RATE_' + ip;
  var raw = props.getProperty(key);
  var now = Date.now();
  var arr = [];
  if (raw) {
    try { arr = JSON.parse(raw); } catch (e) { arr = []; }
  }
  arr = arr.filter(function (t) { return (now - t) < 60000; });
  if (arr.length >= CFG.RATE_LIMIT_MIN) return true;
  arr.push(now);
  props.setProperty(key, JSON.stringify(arr));
  return false;
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function corsPreflight() {
  return jsonOut({ success: true, message: 'ok' });
}

function getClientIp(e) {
  try {
    if (e && e.parameter && e.parameter.ip) return String(e.parameter.ip);
  } catch (_) {}
  return 'unknown';
}

/* --------------------------- ACTION HANDLERS ----------------------------- */
function submitLead(data) {
  // Honeypot anti-spam: bila terisi, balas sukses tapi jangan simpan
  if (data.hp && String(data.hp).length > 0) {
    return { success: true, message: 'OK', lead_id: 'SPAM' };
  }
  var ip = data._ip || 'unknown';
  if (rateLimited(ip)) {
    return { success: false, message: 'Terlalu banyak permintaan. Coba beberapa saat lagi.' };
  }
  var nama = (data.nama || '').toString().trim();
  var phone = normalizePhone(data.phone);
  if (nama.length < 3) return { success: false, message: 'Nama lengkap minimal 3 huruf.' };
  if (!isValidPhone(phone)) return { success: false, message: 'Nomor WhatsApp tidak valid.' };

  var ss = getSS();
  if (!ss) return { success: false, message: 'Database tidak tersedia.' };
  var sheet = ss.getSheetByName(CFG.SHEET_LEADS);
  if (!sheet) { createLeadsSheet(ss); sheet = ss.getSheetByName(CFG.SHEET_LEADS); }

  var id = generateLeadId(sheet);
  var ts = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss');
  var row = [
    id, ts, nama, phone,
    (data.unit || '').toString().trim(),
    (data.kebutuhan || '').toString().trim(),
    (data.domisili || '').toString().trim(),
    (data.pesan || '').toString().trim(),
    (data.sumber || '').toString().trim(),
    'Baru',
    ''
  ];
  sheet.appendRow(row);
  return { success: true, message: 'Data survei berhasil disimpan', lead_id: id };
}

function registerAdmin(data) {
  var invite = (data.invite_code || '').toString().trim();
  if (invite !== CFG.INVITE_CODE) {
    return { success: false, message: 'Kode registrasi rahasia tidak valid.' };
  }
  var nama = (data.nama || '').toString().trim();
  var email = (data.email || '').toString().trim().toLowerCase();
  var phone = normalizePhone(data.phone);
  var pass = (data.password || '').toString();
  if (nama.length < 3) return { success: false, message: 'Nama lengkap minimal 3 huruf.' };
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { success: false, message: 'Email tidak valid.' };
  if (!isValidPhone(phone)) return { success: false, message: 'Nomor WhatsApp tidak valid.' };
  if (pass.length < 6) return { success: false, message: 'Password minimal 6 karakter.' };

  var ss = getSS();
  if (!ss) return { success: false, message: 'Database tidak tersedia.' };
  var sheet = ss.getSheetByName(CFG.SHEET_ADMINS);
  if (!sheet) { createAdminsSheet(ss); sheet = ss.getSheetByName(CFG.SHEET_ADMINS); }

  // Cek email sudah terdaftar?
  var rows = sheet.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][2]).toLowerCase() === email) {
      return { success: false, message: 'Email sudah terdaftar.' };
    }
  }
  var id = 'ADM-' + ('00' + (sheet.getLastRow())).slice(-3);
  var ts = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss');
  sheet.appendRow([id, nama, email, phone, hashPassword(pass), 'marketing', ts]);
  return { success: true, message: 'Akun admin berhasil dibuat. Silakan login.', admin_id: id };
}

function loginAdmin(data) {
  var email = (data.email || '').toString().trim().toLowerCase();
  var pass = (data.password || '').toString();
  if (!email || !pass) return { success: false, message: 'Email dan password wajib diisi.' };

  var ss = getSS();
  if (!ss) return { success: false, message: 'Database tidak tersedia.' };
  var sheet = ss.getSheetByName(CFG.SHEET_ADMINS);
  if (!sheet) return { success: false, message: 'Data admin tidak tersedia.' };

  var rows = sheet.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][2]).toLowerCase() === email) {
      var storedHash = String(rows[i][4]);
      if (storedHash === hashPassword(pass)) {
        var admin = {
          admin_id: rows[i][0],
          nama: rows[i][1],
          email: rows[i][2],
          phone: rows[i][3],
          role: rows[i][5]
        };
        var token = createToken(admin);
        return { success: true, token: token, admin: admin };
      }
      return { success: false, message: 'Password salah.' };
    }
  }
  return { success: false, message: 'Email tidak terdaftar.' };
}

function getLeads(token) {
  var payload = verifyToken(token);
  if (!payload) return { success: false, message: 'Sesi tidak valid atau telah kedaluwarsa.' };
  var ss = getSS();
  if (!ss) return { success: false, message: 'Database tidak tersedia.' };
  var sheet = ss.getSheetByName(CFG.SHEET_LEADS);
  if (!sheet || sheet.getLastRow() < 2) return { success: true, leads: [], admin: payload };

  var rows = sheet.getDataRange().getValues();
  var headers = rows[0];
  var leads = [];
  // Urutkan terbaru di atas (baris terakhir spreadsheet = terbaru)
  for (var i = rows.length - 1; i >= 1; i--) {
    var r = rows[i];
    leads.push({
      lead_id: r[0], timestamp: r[1], nama: r[2], phone: r[3], unit: r[4],
      kebutuhan: r[5], domisili: r[6], pesan: r[7], sumber: r[8], status: r[9], handled_by: r[10]
    });
  }
  return { success: true, leads: leads, admin: payload };
}

function updateLeadStatus(data) {
  var payload = verifyToken(data.token);
  if (!payload) return { success: false, message: 'Sesi tidak valid atau telah kedaluwarsa.' };
  var leadId = (data.lead_id || '').toString().trim();
  if (!leadId) return { success: false, message: 'lead_id wajib diisi.' };

  var ss = getSS();
  if (!ss) return { success: false, message: 'Database tidak tersedia.' };
  var sheet = ss.getSheetByName(CFG.SHEET_LEADS);
  if (!sheet) return { success: false, message: 'Data tidak tersedia.' };

  var rows = sheet.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === leadId) {
      sheet.getRange(i + 1, 10).setValue((data.status || '').toString().trim()); // kolom J = status
      sheet.getRange(i + 1, 11).setValue((data.handled_by || payload.e || '').toString().trim()); // kolom K
      return { success: true, message: 'Status diperbarui.' };
    }
  }
  return { success: false, message: 'Prospek tidak ditemukan.' };
}

function deleteLead(data) {
  var payload = verifyToken(data.token);
  if (!payload) return { success: false, message: 'Sesi tidak valid atau telah kedaluwarsa.' };
  if (payload.r !== 'superadmin') {
    // izinkan marketing menghapus juga demi kemudahan, namun bisa dibatasi
  }
  var leadId = (data.lead_id || '').toString().trim();
  if (!leadId) return { success: false, message: 'lead_id wajib diisi.' };

  var ss = getSS();
  if (!ss) return { success: false, message: 'Database tidak tersedia.' };
  var sheet = ss.getSheetByName(CFG.SHEET_LEADS);
  if (!sheet) return { success: false, message: 'Data tidak tersedia.' };

  var rows = sheet.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === leadId) {
      sheet.deleteRow(i + 1);
      return { success: true, message: 'Prospek dihapus.' };
    }
  }
  return { success: false, message: 'Prospek tidak ditemukan.' };
}

/* ------------------------------ ROUTER ----------------------------------- */
function doPost(e) {
  try {
    var data = {};
    if (e && e.postData && e.postData.contents) {
      try { data = JSON.parse(e.postData.contents); } catch (err) { data = {}; }
    }
    data._ip = getClientIp(e);
    var action = data.action;
    var result;
    switch (action) {
      case 'submitLead': result = submitLead(data); break;
      case 'registerAdmin': result = registerAdmin(data); break;
      case 'loginAdmin': result = loginAdmin(data); break;
      case 'getLeads': result = getLeads(data.token); break;
      case 'updateLeadStatus': result = updateLeadStatus(data); break;
      case 'deleteLead': result = deleteLead(data); break;
      default: result = { success: false, message: 'Aksi tidak dikenal: ' + action };
    }
    return jsonOut(result);
  } catch (err) {
    return jsonOut({ success: false, message: 'Server error: ' + err.message });
  }
}

function doGet(e) {
  // Mendukung GET ringan untuk pengujian & getLeads via token (tanpa preflight)
  try {
    var p = (e && e.parameter) ? e.parameter : {};
    var action = p.action;
    if (!action) {
      return jsonOut({
        success: true,
        app: 'Allera Grove Sidoarjo API',
        version: '2.0',
        note: 'Gunakan POST untuk aksi. action yang tersedia: submitLead, registerAdmin, loginAdmin, getLeads, updateLeadStatus, deleteLead.'
      });
    }
    if (action === 'getLeads') {
      return jsonOut(getLeads(p.token));
    }
    if (action === 'setup') {
      return jsonOut({ success: true, message: setup() });
    }
    return jsonOut({ success: false, message: 'Gunakan POST untuk aksi ini.' });
  } catch (err) {
    return jsonOut({ success: false, message: 'Server error: ' + err.message });
  }
}

function doOptions(e) {
  return corsPreflight();
}
