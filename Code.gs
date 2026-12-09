/**
 * ALLERA GROVE SIDOARJO — REST API Google Apps Script
 * Database: Google Spreadsheet dengan 7 sheet. Jalankan setupDatabase() satu kali.
 * Frontend: index.html (SPA), endpoint: /exec?action=...
 */

const APP_VERSION = '2.0.0';
const SHEET_NAMES = {
  PROPERTIES: 'Properties',
  LEADS: 'Leads',
  SURVEYS: 'Surveys',
  SALES: 'Sales',
  NOTIFICATIONS: 'Notifications',
  ADMINS: 'Admins',
  SETTINGS: 'Settings'
};
const HEADERS = {
  Properties: ['id', 'name', 'type_code', 'price', 'price_label', 'bedrooms', 'bathrooms', 'building_area', 'land_area', 'badge', 'status', 'specs_json', 'main_image', 'floorplan_image', 'gallery_json', 'views_count', 'updated_at'],
  Leads: ['id', 'full_name', 'whatsapp', 'property_id', 'property_name', 'status', 'source', 'notes', 'created_at', 'updated_at'],
  Surveys: ['id', 'lead_id', 'customer_name', 'whatsapp', 'property_name', 'survey_date', 'time_slot', 'status', 'message', 'created_at'],
  Sales: ['id', 'lead_id', 'property_id', 'unit_block', 'deal_amount', 'payment_method', 'closing_date', 'month_key'],
  Notifications: ['id', 'category', 'title', 'description', 'is_read', 'created_at'],
  Admins: ['id', 'name', 'role', 'email', 'password_hash', 'phone', 'location', 'avatar_url', 'active_token'],
  Settings: ['key', 'value', 'updated_at']
};
const ASSET_ROOT = 'https://allera-grove.com/wp-content/uploads/2026/12/';
const DEFAULT_PROPERTY_IMAGE = ASSET_ROOT + 'render-magnolia-36-72.webp';
const ALLOWED_SETTINGS = [
  'whatsapp_number', 'kpr_interest_rate', 'office_hours', 'company_email',
  'office_address', 'developer_name', 'social_youtube', 'social_instagram',
  'social_facebook', 'office_map_url'
];
const VALID_LEAD_STATUSES = ['Baru', 'Proses', 'Survey', 'Closing'];
const VALID_SURVEY_STATUSES = ['Menunggu', 'Selesai', 'Batal'];
const VALID_PROPERTY_STATUSES = ['Aktif', 'Nonaktif'];

/** Instance spreadsheet aktif. Script idealnya dibuat dari Extensions > Apps Script. */
function getDB_() {
  var active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) return active;
  var id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (id) return SpreadsheetApp.openById(id);
  throw new Error('Spreadsheet belum terhubung. Buka Apps Script dari Google Spreadsheet lalu jalankan setupDatabase().');
}

function jsonResponse_(status, message, data) {
  var payload = {
    status: status,
    success: status === 'success',
    message: message || '',
    data: data === undefined ? null : data,
    timestamp: new Date().toISOString()
  };
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(ContentService.MimeType.JSON);
}

function sanitize_(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  var text = String(value).trim();
  // Prefix teks berbahaya agar Google Sheets tidak mengeksekusi formula.
  if (/^[=+\-@]/.test(text)) text = "'" + text;
  return text;
}

function text_(value, maxLength) {
  var result = String(value === null || value === undefined ? '' : value).trim();
  if (maxLength && result.length > maxLength) result = result.slice(0, maxLength);
  return sanitize_(result);
}

function sha256_(value) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(value), Utilities.Charset.UTF_8);
  return bytes.map(function (byte) {
    var hex = (byte < 0 ? byte + 256 : byte).toString(16);
    return hex.length === 1 ? '0' + hex : hex;
  }).join('');
}

// Email menjadi salt deterministik supaya hash lama tetap bisa dimigrasikan saat login.
function hashPassword_(plain, email) {
  return sha256_(String(email || '').trim().toLowerCase() + '|' + String(plain));
}

function makeId_(prefix) {
  return prefix + '-' + Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyyMMddHHmmss') + '-' + Utilities.getUuid().replace(/-/g, '').slice(0, 6).toUpperCase();
}

function ensureSheet_(sheetName) {
  var headers = HEADERS[sheetName];
  if (!headers) throw new Error('Nama sheet tidak dikenal: ' + sheetName);
  var ss = getDB_();
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) sheet = ss.insertSheet(sheetName);
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#004120').setFontColor('#FFFFFF');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function readSheetObjects_(sheetName) {
  var sheet = ensureSheet_(sheetName);
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow <= 1 || lastCol < 1) return [];
  var values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  var headers = values[0].map(function (cell) { return String(cell || '').trim(); });
  var result = [];
  for (var rowIndex = 1; rowIndex < values.length; rowIndex++) {
    var row = values[rowIndex];
    var item = {};
    var hasValue = false;
    headers.forEach(function (key, colIndex) {
      if (!key) return;
      var value = row[colIndex];
      if (value instanceof Date) value = value.toISOString();
      if (value !== '' && value !== null && value !== undefined) hasValue = true;
      item[key] = value;
    });
    if (hasValue) result.push(item);
  }
  return result;
}

function writeSheetObjects_(sheetName, objects) {
  var sheet = ensureSheet_(sheetName);
  var headers = HEADERS[sheetName];
  var rows = [headers];
  (objects || []).forEach(function (obj) {
    var row = headers.map(function (key) {
      var value = obj && obj[key] !== undefined && obj[key] !== null ? obj[key] : '';
      if (value instanceof Date) value = value.toISOString();
      return sanitize_(value);
    });
    rows.push(row);
  });
  sheet.clearContents();
  sheet.getRange(1, 1, rows.length, headers.length).setValues(rows);
  sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#004120').setFontColor('#FFFFFF');
  sheet.setFrozenRows(1);
}

function normalizePhone_(value) {
  var phone = String(value || '').replace(/[^0-9]/g, '');
  if (phone.indexOf('0062') === 0) phone = phone.slice(2);
  if (phone.indexOf('62') === 0) phone = '0' + phone.slice(2);
  return phone;
}

function validPhone_(phone) {
  return /^0[0-9]{9,13}$/.test(String(phone || ''));
}

function validDate_(value) {
  var text = String(value || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  var date = new Date(text + 'T00:00:00Z');
  return !isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text;
}

function safeImageUrl_(value, fallback) {
  var url = String(value || '').trim();
  return /^https:\/\/[a-z0-9.-]+(?:\:[0-9]+)?(?:\/|$)/i.test(url) ? url : (fallback || DEFAULT_PROPERTY_IMAGE);
}

function parseJsonArray_(value, fieldName) {
  if (Array.isArray(value)) return value;
  if (value === '' || value === null || value === undefined) return [];
  try {
    var parsed = JSON.parse(String(value));
    if (!Array.isArray(parsed)) throw new Error();
    return parsed;
  } catch (err) {
    throw new Error(fieldName + ' harus berupa daftar JSON yang valid.');
  }
}

function priceLabel_(price) {
  var amount = Number(price) || 0;
  if (amount >= 1000000000) return 'Rp' + (amount / 1000000000).toFixed(1).replace('.', ',') + ' Miliar';
  return 'Rp' + Math.round(amount / 1000000).toLocaleString('id-ID') + ' Juta';
}

function publicAdmin_(admin) {
  if (!admin) return null;
  return {
    id: admin.id, name: admin.name, role: admin.role, email: admin.email,
    phone: admin.phone, location: admin.location, avatar_url: admin.avatar_url
  };
}

function verifyAdminToken_(token) {
  if (!token || String(token).length < 16) return null;
  var admins = readSheetObjects_(SHEET_NAMES.ADMINS);
  for (var i = 0; i < admins.length; i++) {
    if (String(admins[i].active_token || '') === String(token)) return admins[i];
  }
  return null;
}

function addNotification_(category, title, description) {
  var list = readSheetObjects_(SHEET_NAMES.NOTIFICATIONS);
  list.unshift({
    id: makeId_('NTF'), category: category || 'Sistem', title: title || 'Info sistem',
    description: description || '', is_read: false, created_at: new Date().toISOString()
  });
  writeSheetObjects_(SHEET_NAMES.NOTIFICATIONS, list);
}

function settingsMap_(rows) {
  var result = {};
  (rows || []).forEach(function (row) { result[String(row.key || '')] = String(row.value === undefined ? '' : row.value); });
  return result;
}

function seedProperties_() {
  var now = new Date().toISOString();
  var gallery36 = [
    { url: ASSET_ROOT + 'render-magnolia-36-72.webp', caption: 'Tampak depan Magnolia 36/72 dengan fasad modern, carport, dan taman depan.' },
    { url: ASSET_ROOT + 'spesifikasi-magnolia-36-72.webp', caption: 'Denah dan spesifikasi ruang Magnolia 36/72.' },
    { url: ASSET_ROOT + 'allera-grove-deretan.webp', caption: 'Deretan rumah Allera Grove dengan lingkungan tertata.' },
    { url: ASSET_ROOT + 'allera-grove-tampak-udara.webp', caption: 'Tampak udara kawasan hunian Allera Grove Sidoarjo.' },
    { url: ASSET_ROOT + 'allera-grove-clubhouse.webp', caption: 'Clubhouse sebagai ruang berkumpul penghuni.' },
    { url: ASSET_ROOT + 'fasilitas-area-hijau.webp', caption: 'Ruang hijau untuk berjalan santai dan beraktivitas.' }
  ];
  return [
    {
      id: 'PROP-001', name: 'Magnolia 36/72', type_code: '36/72', price: 300000000, price_label: 'Rp300 Juta',
      bedrooms: 2, bathrooms: 1, building_area: 36, land_area: 72, badge: 'Promo', status: 'Aktif',
      specs_json: JSON.stringify(['Sertifikat Hak Milik (SHM)', 'DP 0% dan UTJ Rp1 juta', 'Ruang tamu lega dengan pencahayaan alami', 'Dapur modern dan area servis', '2 kamar tidur nyaman, 1 kamar mandi', 'Taman depan dan carport']),
      main_image: ASSET_ROOT + 'render-magnolia-36-72.webp', floorplan_image: ASSET_ROOT + 'spesifikasi-magnolia-36-72.webp',
      gallery_json: JSON.stringify(gallery36), views_count: 0, updated_at: now
    },
    {
      id: 'PROP-002', name: 'Magnolia 40/72', type_code: '40/72', price: 325000000, price_label: 'Rp325 Juta',
      bedrooms: 2, bathrooms: 1, building_area: 40, land_area: 72, badge: 'Pilihan Keluarga', status: 'Aktif',
      specs_json: JSON.stringify(['Sertifikat Hak Milik (SHM)', 'DP 0% dan UTJ Rp1 juta', 'Area ruang keluarga lebih lapang', 'Dapur modern dengan area servis', '2 kamar tidur dan 1 kamar mandi', 'Taman belakang untuk ruang tumbuh keluarga']),
      main_image: ASSET_ROOT + 'allera-grove-deretan.webp', floorplan_image: ASSET_ROOT + 'spesifikasi-magnolia-40-72.webp',
      gallery_json: JSON.stringify([
        { url: ASSET_ROOT + 'allera-grove-deretan.webp', caption: 'Fasad dan deretan unit rumah Allera Grove.' },
        { url: ASSET_ROOT + 'spesifikasi-magnolia-40-72.webp', caption: 'Denah dan spesifikasi bangunan Magnolia 40/72.' },
        { url: ASSET_ROOT + 'fasilitas-boulevard-12-meter.webp', caption: 'Boulevard utama kawasan selebar 12 meter.' },
        { url: ASSET_ROOT + 'fasilitas-area-hijau.webp', caption: 'Area hijau sebagai ruang terbuka penghuni.' }
      ]), views_count: 0, updated_at: now
    },
    {
      id: 'PROP-003', name: 'Camelia 45/72', type_code: '45/72', price: 365000000, price_label: 'Rp365 Juta',
      bedrooms: 3, bathrooms: 2, building_area: 45, land_area: 72, badge: '3 Kamar Tidur', status: 'Aktif',
      specs_json: JSON.stringify(['Sertifikat Hak Milik (SHM)', 'DP 0% dan UTJ Rp1 juta', '3 kamar tidur dan 2 kamar mandi', 'Tata ruang efisien untuk keluarga', 'Dapur modern dan area servis', 'Carport serta taman depan']),
      main_image: ASSET_ROOT + 'allera-grove-deretan.webp', floorplan_image: ASSET_ROOT + 'spesifikasi-camelia-45-72.webp',
      gallery_json: JSON.stringify([
        { url: ASSET_ROOT + 'allera-grove-deretan.webp', caption: 'Fasad rumah modern dalam lingkungan Allera Grove.' },
        { url: ASSET_ROOT + 'spesifikasi-camelia-45-72.webp', caption: 'Denah dan spesifikasi Camelia 45/72 dengan 3 kamar tidur.' },
        { url: ASSET_ROOT + 'allera-grove-tampak-udara.webp', caption: 'Tata kawasan Allera Grove dari tampak udara.' },
        { url: ASSET_ROOT + 'allera-grove-kids-playground.webp', caption: 'Kids playground sebagai ruang bermain anak.' }
      ]), views_count: 0, updated_at: now
    }
  ];
}

/** Jalankan satu kali dari editor Apps Script yang terikat ke spreadsheet. Tidak menghapus data lama. */
function setupDatabase() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) {
    var savedId = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
    if (savedId) ss = SpreadsheetApp.openById(savedId);
  }
  if (!ss) throw new Error('Buat/buka Google Spreadsheet lalu pilih Extensions > Apps Script agar script terikat ke database.');
  PropertiesService.getScriptProperties().setProperty('SPREADSHEET_ID', ss.getId());
  Object.keys(HEADERS).forEach(function (sheetName) { ensureSheet_(sheetName); });
  var now = new Date().toISOString();

  if (readSheetObjects_(SHEET_NAMES.PROPERTIES).length === 0) writeSheetObjects_(SHEET_NAMES.PROPERTIES, seedProperties_());
  if (readSheetObjects_(SHEET_NAMES.LEADS).length === 0) writeSheetObjects_(SHEET_NAMES.LEADS, []);
  if (readSheetObjects_(SHEET_NAMES.SURVEYS).length === 0) writeSheetObjects_(SHEET_NAMES.SURVEYS, []);
  if (readSheetObjects_(SHEET_NAMES.SALES).length === 0) writeSheetObjects_(SHEET_NAMES.SALES, []);
  if (readSheetObjects_(SHEET_NAMES.NOTIFICATIONS).length === 0) {
    writeSheetObjects_(SHEET_NAMES.NOTIFICATIONS, [{
      id: makeId_('NTF'), category: 'Sistem', title: 'Database siap digunakan',
      description: 'Tujuh sheet Allera Grove berhasil disiapkan.', is_read: false, created_at: now
    }]);
  }
  if (readSheetObjects_(SHEET_NAMES.ADMINS).length === 0) {
    var email = 'idewebs@gmail.com';
    writeSheetObjects_(SHEET_NAMES.ADMINS, [{
      id: 'ADM-001', name: 'Budi Santoso', role: 'Administrator', email: email,
      password_hash: hashPassword_('admin2026', email), phone: '087748596134',
      location: 'Allera Grove Sidoarjo', avatar_url: ASSET_ROOT + 'allera-grove-icon.webp', active_token: ''
    }]);
  }
  if (readSheetObjects_(SHEET_NAMES.SETTINGS).length === 0) {
    writeSheetObjects_(SHEET_NAMES.SETTINGS, [
      { key: 'whatsapp_number', value: '6287748596134', updated_at: now },
      { key: 'kpr_interest_rate', value: '0.085', updated_at: now },
      { key: 'office_hours', value: 'Setiap Hari 08.00–17.00 WIB', updated_at: now },
      { key: 'company_email', value: 'info@allera-grove.com', updated_at: now },
      { key: 'office_address', value: 'Allera Grove, Sidoarjo, Jawa Timur', updated_at: now },
      { key: 'developer_name', value: 'PT Imada Bintang Indonesia', updated_at: now },
      { key: 'social_youtube', value: '', updated_at: now },
      { key: 'social_instagram', value: '', updated_at: now },
      { key: 'social_facebook', value: '', updated_at: now },
      { key: 'office_map_url', value: '', updated_at: now }
    ]);
  }
  return 'Database Allera Grove siap. Sheet: Properties, Leads, Surveys, Sales, Notifications, Admins, Settings.';
}

function publicSettings_(settings) {
  var allowed = ['whatsapp_number', 'kpr_interest_rate', 'office_hours', 'company_email', 'office_address', 'developer_name', 'social_youtube', 'social_instagram', 'social_facebook', 'office_map_url'];
  var result = {};
  allowed.forEach(function (key) { if (settings[key] !== undefined) result[key] = settings[key]; });
  return result;
}

function monthKey_(value) {
  var text = String(value || '');
  return /^\d{4}-\d{2}$/.test(text) ? text : text.slice(0, 7);
}

function sortNewest_(items, key) {
  return items.slice().sort(function (a, b) {
    return String(b[key] || '').localeCompare(String(a[key] || ''));
  });
}

function dashboardStats_(period) {
  var leads = readSheetObjects_(SHEET_NAMES.LEADS);
  var sales = readSheetObjects_(SHEET_NAMES.SALES);
  var surveys = readSheetObjects_(SHEET_NAMES.SURVEYS);
  var now = new Date();
  var today = Utilities.formatDate(now, 'Asia/Jakarta', 'yyyy-MM-dd');
  var month = today.slice(0, 7);
  var periodKey = period || 'month';
  var periodLeads = leads;
  var weekStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
  var weekStartKey = Utilities.formatDate(weekStart, 'Asia/Jakarta', 'yyyy-MM-dd');
  if (periodKey === 'today') periodLeads = leads.filter(function (l) { return String(l.created_at || '').slice(0, 10) === today; });
  if (periodKey === 'week') periodLeads = leads.filter(function (l) { return String(l.created_at || '').slice(0, 10) >= weekStartKey; });
  if (periodKey === 'month') periodLeads = leads.filter(function (l) { return String(l.created_at || '').slice(0, 7) === month; });

  var chart = [];
  for (var i = 5; i >= 0; i--) {
    var date = new Date(now.getFullYear(), now.getMonth() - i, 1);
    var key = Utilities.formatDate(date, 'Asia/Jakarta', 'yyyy-MM');
    var monthSales = sales.filter(function (sale) { return monthKey_(sale.month_key || sale.closing_date) === key; });
    chart.push({
      month: key, label: Utilities.formatDate(date, 'Asia/Jakarta', 'MMM'),
      revenue: monthSales.reduce(function (sum, sale) { return sum + (Number(sale.deal_amount) || 0); }, 0),
      units: monthSales.length
    });
  }
  var activities = [];
  leads.forEach(function (lead) {
    activities.push({ kind: 'lead', title: 'Prospek baru', description: lead.full_name + ' · ' + (lead.property_name || 'Belum memilih unit'), created_at: lead.created_at, status: lead.status });
  });
  surveys.forEach(function (survey) {
    activities.push({ kind: 'survey', title: 'Jadwal survey', description: survey.customer_name + ' · ' + (survey.property_name || 'Allera Grove'), created_at: survey.created_at, status: survey.status });
  });
  activities = sortNewest_(activities, 'created_at').slice(0, 6);
  return {
    period: periodKey,
    total_leads: leads.length,
    new_leads: periodLeads.length,
    units_sold: sales.length,
    survey_count: surveys.length,
    pending_surveys: surveys.filter(function (survey) { return survey.status === 'Menunggu'; }).length,
    revenue: sales.reduce(function (sum, sale) { return sum + (Number(sale.deal_amount) || 0); }, 0),
    chart: chart,
    activities: activities
  };
}

function salesReport_(params) {
  var sales = readSheetObjects_(SHEET_NAMES.SALES);
  var leads = readSheetObjects_(SHEET_NAMES.LEADS);
  var period = params.period || 'monthly';
  var month = params.month || Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM');
  var year = params.year || month.slice(0, 4);
  var filtered = sales.filter(function (sale) {
    var key = monthKey_(sale.month_key || sale.closing_date);
    if (period === 'yearly') return key.slice(0, 4) === year;
    if (period === 'custom' && params.from && params.to) {
      var day = String(sale.closing_date || '').slice(0, 10);
      return day >= params.from && day <= params.to;
    }
    return key === month;
  });
  var now = new Date();
  var chart = [];
  for (var i = 5; i >= 0; i--) {
    var date = new Date(now.getFullYear(), now.getMonth() - i, 1);
    var key = Utilities.formatDate(date, 'Asia/Jakarta', 'yyyy-MM');
    var group = sales.filter(function (sale) { return monthKey_(sale.month_key || sale.closing_date) === key; });
    chart.push({ month: key, label: Utilities.formatDate(date, 'Asia/Jakarta', 'MMM'), revenue: group.reduce(function (sum, sale) { return sum + (Number(sale.deal_amount) || 0); }, 0), units: group.length });
  }
  var totalLeads = leads.length;
  return {
    period: period, month: month, year: year, total_leads: totalLeads,
    total_sales: filtered.reduce(function (sum, sale) { return sum + (Number(sale.deal_amount) || 0); }, 0),
    units_sold: filtered.length,
    conversion_rate: totalLeads ? Math.round((filtered.length / totalLeads) * 1000) / 10 : 0,
    chart: chart, items: sortNewest_(filtered, 'closing_date')
  };
}

/** REST GET. Tanpa action, Apps Script menyajikan index.html. */
function doGet(e) {
  var params = e && e.parameter ? e.parameter : {};
  var action = String(params.action || '').trim();
  if (!action) {
    return HtmlService.createHtmlOutputFromFile('index')
      .setTitle('Allera Grove Sidoarjo — Rumah Nyaman, Investasi Masa Depan')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
      .addMetaTag('viewport', 'width=device-width, initial-scale=1.0');
  }
  try {
    if (action === 'health') return jsonResponse_('success', 'Allera Grove API aktif.', { version: APP_VERSION });

    if (action === 'initCustomerApp') {
      var properties = readSheetObjects_(SHEET_NAMES.PROPERTIES).filter(function (p) { return String(p.status) === 'Aktif'; });
      var settings = settingsMap_(readSheetObjects_(SHEET_NAMES.SETTINGS));
      return jsonResponse_('success', 'Data awal aplikasi berhasil dimuat.', { properties: properties, settings: publicSettings_(settings), version: APP_VERSION });
    }

    if (action === 'getProperties') {
      var status = params.status || 'Aktif';
      var tokenAdmin = null;
      if (status !== 'Aktif') {
        tokenAdmin = verifyAdminToken_(params.token);
        if (!tokenAdmin) return jsonResponse_('error', 'Akses admin diperlukan untuk melihat unit nonaktif.', null);
      }
      var allProperties = readSheetObjects_(SHEET_NAMES.PROPERTIES);
      var leadData = status === 'Aktif' ? [] : readSheetObjects_(SHEET_NAMES.LEADS);
      var type = params.type || 'Semua';
      var propertyList = allProperties.map(function (p) {
        p.leads_count = leadData.filter(function (lead) { return String(lead.property_id) === String(p.id) || String(lead.property_name) === String(p.name); }).length;
        return p;
      }).filter(function (p) {
        return (status === 'Semua' || String(p.status) === status) && (type === 'Semua' || String(p.type_code) === type);
      });
      return jsonResponse_('success', 'Daftar properti berhasil diambil.', propertyList);
    }

    if (action === 'getPropertyDetail') {
      var detailId = String(params.id || '');
      var allForDetail = readSheetObjects_(SHEET_NAMES.PROPERTIES);
      var target = allForDetail.filter(function (p) { return String(p.id) === detailId; })[0];
      if (!target) return jsonResponse_('error', 'Properti tidak ditemukan.', null);
      if (String(target.status) !== 'Aktif' && !verifyAdminToken_(params.token)) return jsonResponse_('error', 'Properti ini tidak tersedia.', null);
      // Hit view secara terkunci agar nilai tidak saling menimpa pada request bersamaan.
      var viewLock = LockService.getScriptLock();
      var locked = false;
      try {
        viewLock.waitLock(5000); locked = true;
        var sheet = ensureSheet_(SHEET_NAMES.PROPERTIES);
        var rows = sheet.getDataRange().getValues();
        var headers = rows[0].map(function (v) { return String(v); });
        var idCol = headers.indexOf('id');
        var viewCol = headers.indexOf('views_count');
        for (var r = 1; r < rows.length; r++) {
          if (String(rows[r][idCol]) === detailId) {
            target.views_count = (Number(rows[r][viewCol]) || 0) + 1;
            sheet.getRange(r + 1, viewCol + 1).setValue(target.views_count);
            break;
          }
        }
      } catch (viewErr) {
        // Detail tetap dapat dibaca jika penghitung sedang sibuk.
      } finally {
        if (locked) viewLock.releaseLock();
      }
      return jsonResponse_('success', 'Detail properti ditemukan.', target);
    }

    var admin = verifyAdminToken_(params.token);
    var protectedGet = ['getAdminState', 'getDashboardStats', 'getLeads', 'getSurveys', 'getSalesReport', 'getNotifications', 'exportBackup'];
    if (protectedGet.indexOf(action) !== -1 && !admin) return jsonResponse_('error', 'Sesi admin tidak valid atau telah berakhir. Silakan login kembali.', null);

    if (action === 'getAdminState') {
      var admins = readSheetObjects_(SHEET_NAMES.ADMINS).map(publicAdmin_);
      var state = {
        properties: readSheetObjects_(SHEET_NAMES.PROPERTIES),
        leads: sortNewest_(readSheetObjects_(SHEET_NAMES.LEADS), 'created_at'),
        surveys: sortNewest_(readSheetObjects_(SHEET_NAMES.SURVEYS), 'survey_date'),
        sales: sortNewest_(readSheetObjects_(SHEET_NAMES.SALES), 'closing_date'),
        notifications: sortNewest_(readSheetObjects_(SHEET_NAMES.NOTIFICATIONS), 'created_at'),
        admins: admins,
        settings: settingsMap_(readSheetObjects_(SHEET_NAMES.SETTINGS)),
        profile: publicAdmin_(admin)
      };
      return jsonResponse_('success', 'Data panel admin berhasil dimuat.', state);
    }

    if (action === 'getDashboardStats') return jsonResponse_('success', 'Ringkasan dashboard berhasil dimuat.', dashboardStats_(params.period || 'month'));

    if (action === 'getLeads') {
      var leads = readSheetObjects_(SHEET_NAMES.LEADS);
      if (params.status && params.status !== 'Semua') leads = leads.filter(function (lead) { return String(lead.status) === String(params.status); });
      if (params.search) {
        var query = String(params.search).toLowerCase();
        leads = leads.filter(function (lead) { return [lead.full_name, lead.whatsapp, lead.property_name, lead.status].join(' ').toLowerCase().indexOf(query) !== -1; });
      }
      return jsonResponse_('success', 'Data prospek berhasil diambil.', sortNewest_(leads, 'created_at'));
    }

    if (action === 'getSurveys') {
      var surveys = readSheetObjects_(SHEET_NAMES.SURVEYS);
      if (params.date) surveys = surveys.filter(function (survey) { return String(survey.survey_date).slice(0, 10) === String(params.date); });
      else if (params.month) surveys = surveys.filter(function (survey) { return String(survey.survey_date).slice(0, 7) === String(params.month); });
      return jsonResponse_('success', 'Jadwal survey berhasil diambil.', sortNewest_(surveys, 'survey_date'));
    }

    if (action === 'getSalesReport') return jsonResponse_('success', 'Laporan penjualan berhasil dihitung.', salesReport_(params));

    if (action === 'getNotifications') {
      var notifications = readSheetObjects_(SHEET_NAMES.NOTIFICATIONS);
      if (params.category && params.category !== 'Semua') notifications = notifications.filter(function (item) { return String(item.category) === String(params.category); });
      return jsonResponse_('success', 'Notifikasi berhasil diambil.', sortNewest_(notifications, 'created_at'));
    }

    if (action === 'exportBackup') {
      var backup = { app: 'Allera Grove', version: APP_VERSION, exported_at: new Date().toISOString(), sheets: {} };
      Object.keys(HEADERS).forEach(function (name) {
        var items = readSheetObjects_(name);
        if (name === SHEET_NAMES.ADMINS) items = items.map(function (item) { item.active_token = ''; return item; });
        backup.sheets[name] = items;
      });
      return jsonResponse_('success', 'Backup database berhasil dibuat.', backup);
    }

    return jsonResponse_('error', 'Aksi GET tidak dikenal: ' + action, null);
  } catch (err) {
    return jsonResponse_('error', err && err.message ? err.message : String(err), null);
  }
}

function propertyByIdOrName_(properties, id, name) {
  for (var i = 0; i < properties.length; i++) {
    if ((id && String(properties[i].id) === String(id)) || (name && String(properties[i].name) === String(name))) return properties[i];
  }
  return null;
}

function createSaleForLead_(lead, payload, sales, properties, now) {
  var exists = sales.some(function (sale) { return String(sale.lead_id) === String(lead.id); });
  if (exists) return sales;
  var property = propertyByIdOrName_(properties, lead.property_id, lead.property_name);
  var closeDate = String(payload.closing_date || now.slice(0, 10)).slice(0, 10);
  sales.unshift({
    id: makeId_('SLS'), lead_id: lead.id, property_id: property ? property.id : (lead.property_id || ''),
    unit_block: text_(payload.unit_block || 'Belum ditentukan', 80),
    deal_amount: Number(payload.deal_amount) > 0 ? Number(payload.deal_amount) : (property ? Number(property.price) : 0),
    payment_method: text_(payload.payment_method || 'KPR', 40),
    closing_date: validDate_(closeDate) ? closeDate : now.slice(0, 10),
    month_key: (validDate_(closeDate) ? closeDate : now.slice(0, 10)).slice(0, 7)
  });
  return sales;
}

function saveProperty_(payload, currentAdmin, now) {
  var properties = readSheetObjects_(SHEET_NAMES.PROPERTIES);
  var id = text_(payload.id || '', 80);
  var editing = Boolean(id);
  var index = editing ? properties.findIndex(function (item) { return String(item.id) === id; }) : -1;
  if (editing && index < 0) throw new Error('Properti yang akan diperbarui tidak ditemukan.');
  var name = text_(payload.name, 100);
  if (!name) throw new Error('Nama tipe rumah wajib diisi.');
  var price = Number(payload.price);
  if (!isFinite(price) || price < 10000000) throw new Error('Harga properti harus diisi dengan angka yang valid.');
  var status = String(payload.status || 'Aktif');
  if (VALID_PROPERTY_STATUSES.indexOf(status) < 0) throw new Error('Status properti tidak valid.');
  var specs = parseJsonArray_(payload.specs_json !== undefined ? payload.specs_json : payload.specs, 'Spesifikasi');
  var gallery = parseJsonArray_(payload.gallery_json !== undefined ? payload.gallery_json : payload.gallery, 'Galeri');
  var prop = {
    id: editing ? id : makeId_('PROP'), name: name,
    type_code: text_(payload.type_code || '36/72', 30), price: price,
    price_label: text_(payload.price_label || priceLabel_(price), 50),
    bedrooms: Math.max(0, Number(payload.bedrooms) || 0), bathrooms: Math.max(0, Number(payload.bathrooms) || 0),
    building_area: Math.max(0, Number(payload.building_area) || 0), land_area: Math.max(0, Number(payload.land_area) || 0),
    badge: text_(payload.badge || '', 50), status: status,
    specs_json: JSON.stringify(specs.map(function (item) { return text_(item, 240); }).filter(Boolean)),
    main_image: safeImageUrl_(payload.main_image, DEFAULT_PROPERTY_IMAGE),
    floorplan_image: safeImageUrl_(payload.floorplan_image, ASSET_ROOT + 'spesifikasi-magnolia-36-72.webp'),
    gallery_json: JSON.stringify(gallery.slice(0, 8).map(function (item) {
      if (typeof item === 'string') return { url: safeImageUrl_(item, DEFAULT_PROPERTY_IMAGE), caption: name + ' — Galeri properti Allera Grove.' };
      return { url: safeImageUrl_(item && item.url, DEFAULT_PROPERTY_IMAGE), caption: text_(item && item.caption || name, 180) };
    })),
    views_count: editing ? (Number(properties[index].views_count) || 0) : 0,
    updated_at: now
  };
  if (editing) properties[index] = prop;
  else properties.unshift(prop);
  writeSheetObjects_(SHEET_NAMES.PROPERTIES, properties);
  addNotification_('Sistem', editing ? 'Properti diperbarui' : 'Properti baru ditambahkan', prop.name + ' · ' + (currentAdmin.name || 'Admin'));
  return prop;
}

function saveLead_(payload, action, currentAdmin, now) {
  var leads = readSheetObjects_(SHEET_NAMES.LEADS);
  var editing = Boolean(payload.id) && action !== 'createLead';
  var index = editing ? leads.findIndex(function (item) { return String(item.id) === String(payload.id); }) : -1;
  if (editing && index < 0) throw new Error('Data prospek tidak ditemukan.');
  var fullName = text_(payload.full_name !== undefined ? payload.full_name : (editing ? leads[index].full_name : ''), 100);
  if (!fullName) throw new Error('Nama lengkap wajib diisi.');
  var whatsapp = normalizePhone_(payload.whatsapp !== undefined ? payload.whatsapp : (editing ? leads[index].whatsapp : ''));
  if (!validPhone_(whatsapp)) throw new Error('Nomor WhatsApp tidak valid. Gunakan nomor Indonesia, contoh 081234567890.');
  var properties = readSheetObjects_(SHEET_NAMES.PROPERTIES);
  var old = editing ? leads[index] : {};
  var property = propertyByIdOrName_(properties, payload.property_id || old.property_id, payload.property_name || old.property_name);
  var status = String(payload.status !== undefined ? payload.status : (editing ? old.status : 'Baru'));
  if (VALID_LEAD_STATUSES.indexOf(status) < 0) throw new Error('Status prospek tidak valid.');
  var lead = {
    id: editing ? String(old.id) : makeId_('LEAD'), full_name: fullName, whatsapp: whatsapp,
    property_id: property ? property.id : text_(payload.property_id || old.property_id || '', 80),
    property_name: property ? property.name : text_(payload.property_name || old.property_name || '', 100),
    status: status,
    source: text_(payload.source !== undefined ? payload.source : (editing ? old.source : 'Admin Input'), 60),
    notes: text_(payload.notes !== undefined ? payload.notes : (editing ? old.notes : ''), 1000),
    created_at: editing ? old.created_at : now, updated_at: now
  };
  var previousStatus = editing ? String(old.status) : '';
  if (editing) leads[index] = lead;
  else leads.unshift(lead);
  writeSheetObjects_(SHEET_NAMES.LEADS, leads);
  if ((!editing || previousStatus !== 'Closing') && lead.status === 'Closing') {
    var sales = readSheetObjects_(SHEET_NAMES.SALES);
    sales = createSaleForLead_(lead, payload, sales, properties, now);
    writeSheetObjects_(SHEET_NAMES.SALES, sales);
    addNotification_('Leads', 'Closing berhasil dicatat', lead.full_name + ' · ' + lead.property_name);
  } else if (!editing) {
    addNotification_('Leads', 'Prospek baru ditambahkan', lead.full_name + ' · ' + (lead.property_name || 'Belum memilih unit'));
  }
  return lead;
}

function saveSurvey_(payload, currentAdmin, now, isPublic) {
  var surveys = readSheetObjects_(SHEET_NAMES.SURVEYS);
  var id = text_(payload.id || '', 80);
  var editing = Boolean(id);
  var index = editing ? surveys.findIndex(function (item) { return String(item.id) === id; }) : -1;
  if (editing && index < 0) throw new Error('Jadwal survey tidak ditemukan.');
  var previous = editing ? surveys[index] : {};
  var customerName = text_(payload.customer_name || payload.full_name || previous.customer_name, 100);
  if (!customerName) throw new Error('Nama lengkap wajib diisi.');
  var whatsapp = normalizePhone_(payload.whatsapp !== undefined ? payload.whatsapp : previous.whatsapp);
  if (!validPhone_(whatsapp)) throw new Error('Nomor WhatsApp tidak valid.');
  var surveyDate = String(payload.survey_date || previous.survey_date || '').slice(0, 10);
  if (!validDate_(surveyDate)) throw new Error('Pilih tanggal survey yang valid.');
  var surveyStatus = String(payload.status || previous.status || 'Menunggu');
  if (VALID_SURVEY_STATUSES.indexOf(surveyStatus) < 0) throw new Error('Status jadwal survey tidak valid.');
  var properties = readSheetObjects_(SHEET_NAMES.PROPERTIES);
  var property = propertyByIdOrName_(properties, payload.property_id || '', payload.property_name || previous.property_name || '');
  var survey = {
    id: editing ? id : makeId_('SRV'), lead_id: text_(payload.lead_id || previous.lead_id || '', 80),
    customer_name: customerName, whatsapp: whatsapp,
    property_name: property ? property.name : text_(payload.property_name || previous.property_name || 'Allera Grove', 100),
    survey_date: surveyDate, time_slot: text_(payload.time_slot || previous.time_slot || '09:00 - 10:00', 40),
    status: surveyStatus, message: text_(payload.message !== undefined ? payload.message : (payload.notes !== undefined ? payload.notes : previous.message), 1000),
    created_at: editing ? previous.created_at : now
  };
  if (editing) surveys[index] = survey;
  else surveys.unshift(survey);
  writeSheetObjects_(SHEET_NAMES.SURVEYS, surveys);
  if (!editing) addNotification_('Survei', 'Jadwal survey baru', survey.customer_name + ' · ' + survey.survey_date + ' · ' + survey.property_name);
  return survey;
}

function saveSale_(payload, now) {
  var sales = readSheetObjects_(SHEET_NAMES.SALES);
  var id = text_(payload.id || '', 80);
  var editing = Boolean(id);
  var index = editing ? sales.findIndex(function (item) { return String(item.id) === id; }) : -1;
  if (editing && index < 0) throw new Error('Transaksi penjualan tidak ditemukan.');
  var dealAmount = Number(payload.deal_amount);
  if (!isFinite(dealAmount) || dealAmount <= 0) throw new Error('Nilai transaksi harus lebih besar dari nol.');
  var closingDate = String(payload.closing_date || now.slice(0, 10)).slice(0, 10);
  if (!validDate_(closingDate)) throw new Error('Tanggal transaksi tidak valid.');
  var sale = {
    id: editing ? id : makeId_('SLS'), lead_id: text_(payload.lead_id || '', 80),
    property_id: text_(payload.property_id || '', 80), unit_block: text_(payload.unit_block || '', 80),
    deal_amount: dealAmount, payment_method: text_(payload.payment_method || 'KPR', 40),
    closing_date: closingDate, month_key: closingDate.slice(0, 7)
  };
  if (editing) sales[index] = sale; else sales.unshift(sale);
  writeSheetObjects_(SHEET_NAMES.SALES, sales);
  return sale;
}

/** REST POST. Semua operasi tulis dilindungi LockService. */
function doPost(e) {
  var lock = LockService.getScriptLock();
  var locked = false;
  try {
    lock.waitLock(10000);
    locked = true;
    var rawBody = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    var body = JSON.parse(rawBody);
    var action = String(body.action || '').trim();
    var payload = body.payload || {};
    var token = body.token || '';
    var now = new Date().toISOString();

    // Aksi publik: lead dari WhatsApp, survey, dan login admin.
    if (action === 'submitSurvey' || action === 'submitLeadWA') {
      var fullName = text_(payload.full_name || payload.customer_name, 100);
      if (!fullName) return jsonResponse_('error', 'Nama lengkap wajib diisi.', null);
      var phone = normalizePhone_(payload.whatsapp);
      if (!validPhone_(phone)) return jsonResponse_('error', 'Nomor WhatsApp tidak valid. Contoh: 081234567890.', null);
      var properties = readSheetObjects_(SHEET_NAMES.PROPERTIES);
      var matched = propertyByIdOrName_(properties, payload.property_id, payload.property_name);
      var requestedSurveyDate = '';
      if (action === 'submitSurvey') {
        requestedSurveyDate = String(payload.survey_date || '').slice(0, 10);
        if (!validDate_(requestedSurveyDate)) return jsonResponse_('error', 'Pilih tanggal survey yang valid.', null);
        var jakartaToday = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');
        if (requestedSurveyDate < jakartaToday) return jsonResponse_('error', 'Tanggal survey tidak dapat berada di masa lalu.', null);
      }
      var lead = {
        id: makeId_('LEAD'), full_name: fullName, whatsapp: phone,
        property_id: matched ? matched.id : text_(payload.property_id || '', 80),
        property_name: matched ? matched.name : text_(payload.property_name || 'Belum memilih unit', 100),
        status: 'Baru', source: action === 'submitSurvey' ? 'App Survey' : 'WhatsApp Popup',
        notes: text_(payload.message || payload.notes || payload.interest || '', 1000), created_at: now, updated_at: now
      };
      var leads = readSheetObjects_(SHEET_NAMES.LEADS);
      leads.unshift(lead);
      writeSheetObjects_(SHEET_NAMES.LEADS, leads);
      var survey = null;
      if (action === 'submitSurvey') {
        survey = {
          id: makeId_('SRV'), lead_id: lead.id, customer_name: fullName, whatsapp: phone,
          property_name: lead.property_name, survey_date: requestedSurveyDate,
          time_slot: text_(payload.time_slot || '09:00 - 10:00', 40), status: 'Menunggu',
          message: text_(payload.message || '', 1000), created_at: now
        };
        var surveys = readSheetObjects_(SHEET_NAMES.SURVEYS);
        surveys.unshift(survey);
        writeSheetObjects_(SHEET_NAMES.SURVEYS, surveys);
        addNotification_('Survei', 'Jadwal survey baru', fullName + ' · ' + requestedSurveyDate + ' · ' + lead.property_name);
      } else {
        addNotification_('Leads', 'Prospek WhatsApp baru', fullName + ' · ' + lead.property_name);
      }
      return jsonResponse_('success', 'Data berhasil disimpan.', { lead: lead, survey: survey });
    }

    if (action === 'adminLogin') {
      var email = String(payload.email || '').trim().toLowerCase();
      var password = String(payload.password || '');
      if (!email || !password) return jsonResponse_('error', 'Email dan kata sandi wajib diisi.', null);
      var admins = readSheetObjects_(SHEET_NAMES.ADMINS);
      var logged = null;
      for (var a = 0; a < admins.length; a++) {
        var dbEmail = String(admins[a].email || '').trim().toLowerCase();
        var storedHash = String(admins[a].password_hash || '');
        var saltedHash = hashPassword_(password, dbEmail);
        var legacyHash = sha256_(password);
        if (dbEmail === email && (storedHash === saltedHash || storedHash === legacyHash || storedHash === password)) {
          var newToken = 'AG-' + Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '').slice(0, 8);
          admins[a].password_hash = saltedHash;
          admins[a].active_token = newToken;
          logged = publicAdmin_(admins[a]);
          logged.token = newToken;
          break;
        }
      }
      if (!logged) return jsonResponse_('error', 'Email atau kata sandi tidak sesuai.', null);
      writeSheetObjects_(SHEET_NAMES.ADMINS, admins);
      return jsonResponse_('success', 'Login berhasil.', logged);
    }

    var currentAdmin = verifyAdminToken_(token);
    if (!currentAdmin) return jsonResponse_('error', 'Akses ditolak. Sesi admin tidak valid atau telah berakhir.', null);

    if (action === 'adminLogout') {
      var logoutAdmins = readSheetObjects_(SHEET_NAMES.ADMINS);
      logoutAdmins.forEach(function (item) { if (String(item.id) === String(currentAdmin.id)) item.active_token = ''; });
      writeSheetObjects_(SHEET_NAMES.ADMINS, logoutAdmins);
      return jsonResponse_('success', 'Logout berhasil.', null);
    }

    if (action === 'saveProperty') return jsonResponse_('success', 'Data properti berhasil disimpan.', saveProperty_(payload, currentAdmin, now));

    if (action === 'deleteProperty') {
      var propertyId = String(payload.id || '');
      var propertiesToDelete = readSheetObjects_(SHEET_NAMES.PROPERTIES);
      var deleteIndex = propertiesToDelete.findIndex(function (item) { return String(item.id) === propertyId; });
      if (deleteIndex < 0) return jsonResponse_('error', 'Properti tidak ditemukan.', null);
      var deleteName = String(propertiesToDelete[deleteIndex].name || '');
      var linkedLeads = readSheetObjects_(SHEET_NAMES.LEADS).some(function (item) { return String(item.property_id) === propertyId || String(item.property_name) === deleteName; });
      var linkedSurveys = readSheetObjects_(SHEET_NAMES.SURVEYS).some(function (item) { return String(item.property_name) === deleteName; });
      if (linkedLeads || linkedSurveys) return jsonResponse_('error', 'Unit memiliki riwayat prospek atau survey. Ubah status menjadi Nonaktif agar riwayat tetap aman.', null);
      propertiesToDelete.splice(deleteIndex, 1);
      writeSheetObjects_(SHEET_NAMES.PROPERTIES, propertiesToDelete);
      addNotification_('Sistem', 'Properti dihapus', deleteName + ' · ' + currentAdmin.name);
      return jsonResponse_('success', 'Properti berhasil dihapus.', null);
    }

    if (action === 'saveLead' || action === 'createLead' || action === 'updateLeadStatus') {
      if (action === 'updateLeadStatus' && !payload.status) return jsonResponse_('error', 'Status prospek wajib dipilih.', null);
      var leadResult = saveLead_(payload, action, currentAdmin, now);
      return jsonResponse_('success', 'Data prospek berhasil disimpan.', leadResult);
    }

    if (action === 'deleteLead') {
      var leadId = String(payload.id || '');
      var salesForLead = readSheetObjects_(SHEET_NAMES.SALES);
      if (salesForLead.some(function (sale) { return String(sale.lead_id) === leadId; })) return jsonResponse_('error', 'Prospek sudah memiliki transaksi penjualan. Hapus/ubah transaksi terlebih dahulu.', null);
      var leadsToKeep = readSheetObjects_(SHEET_NAMES.LEADS).filter(function (lead) { return String(lead.id) !== leadId; });
      if (leadsToKeep.length === readSheetObjects_(SHEET_NAMES.LEADS).length) return jsonResponse_('error', 'Data prospek tidak ditemukan.', null);
      writeSheetObjects_(SHEET_NAMES.LEADS, leadsToKeep);
      var surveysToKeep = readSheetObjects_(SHEET_NAMES.SURVEYS).filter(function (survey) { return String(survey.lead_id) !== leadId; });
      writeSheetObjects_(SHEET_NAMES.SURVEYS, surveysToKeep);
      return jsonResponse_('success', 'Prospek dan jadwal terkait berhasil dihapus.', null);
    }

    if (action === 'saveSurvey' || action === 'createSurveySchedule' || action === 'updateSurveyStatus') {
      if (action === 'updateSurveyStatus' && !payload.status) return jsonResponse_('error', 'Status survey wajib dipilih.', null);
      var surveyResult = saveSurvey_(payload, currentAdmin, now, false);
      return jsonResponse_('success', 'Jadwal survey berhasil disimpan.', surveyResult);
    }

    if (action === 'deleteSurvey') {
      var surveyId = String(payload.id || '');
      var oldSurveys = readSheetObjects_(SHEET_NAMES.SURVEYS);
      var remainingSurveys = oldSurveys.filter(function (item) { return String(item.id) !== surveyId; });
      if (remainingSurveys.length === oldSurveys.length) return jsonResponse_('error', 'Jadwal survey tidak ditemukan.', null);
      writeSheetObjects_(SHEET_NAMES.SURVEYS, remainingSurveys);
      return jsonResponse_('success', 'Jadwal survey berhasil dihapus.', null);
    }

    if (action === 'saveSale') return jsonResponse_('success', 'Transaksi berhasil disimpan.', saveSale_(payload, now));

    if (action === 'deleteSale') {
      var saleId = String(payload.id || '');
      var oldSales = readSheetObjects_(SHEET_NAMES.SALES);
      var remainingSales = oldSales.filter(function (item) { return String(item.id) !== saleId; });
      if (remainingSales.length === oldSales.length) return jsonResponse_('error', 'Transaksi tidak ditemukan.', null);
      writeSheetObjects_(SHEET_NAMES.SALES, remainingSales);
      return jsonResponse_('success', 'Transaksi berhasil dihapus.', null);
    }

    if (action === 'markNotificationsRead') {
      var allNotifications = readSheetObjects_(SHEET_NAMES.NOTIFICATIONS);
      allNotifications.forEach(function (item) { if (!payload.id || String(item.id) === String(payload.id)) item.is_read = true; });
      writeSheetObjects_(SHEET_NAMES.NOTIFICATIONS, allNotifications);
      return jsonResponse_('success', 'Status notifikasi diperbarui.', null);
    }

    if (action === 'deleteNotification') {
      var oldNotifications = readSheetObjects_(SHEET_NAMES.NOTIFICATIONS);
      var newNotifications = oldNotifications.filter(function (item) { return String(item.id) !== String(payload.id); });
      if (newNotifications.length === oldNotifications.length) return jsonResponse_('error', 'Notifikasi tidak ditemukan.', null);
      writeSheetObjects_(SHEET_NAMES.NOTIFICATIONS, newNotifications);
      return jsonResponse_('success', 'Notifikasi dihapus.', null);
    }

    if (action === 'saveSettings') {
      var oldSettings = readSheetObjects_(SHEET_NAMES.SETTINGS);
      var settingMap = settingsMap_(oldSettings);
      Object.keys(payload).forEach(function (key) {
        if (ALLOWED_SETTINGS.indexOf(key) !== -1) settingMap[key] = text_(payload[key], key === 'office_address' ? 300 : 180);
      });
      if (settingMap.kpr_interest_rate !== undefined) {
        var rate = Number(settingMap.kpr_interest_rate);
        if (!isFinite(rate) || rate < 0 || rate > 1) throw new Error('Bunga KPR harus berupa angka desimal antara 0 sampai 1, contoh 0.085.');
        settingMap.kpr_interest_rate = String(rate);
      }
      var updatedSettings = Object.keys(settingMap).map(function (key) { return { key: key, value: settingMap[key], updated_at: now }; });
      writeSheetObjects_(SHEET_NAMES.SETTINGS, updatedSettings);
      return jsonResponse_('success', 'Pengaturan berhasil disimpan.', settingMap);
    }

    if (action === 'saveAdminUser') {
      var adminRows = readSheetObjects_(SHEET_NAMES.ADMINS);
      var adminId = text_(payload.id || '', 80);
      var editingAdmin = Boolean(adminId);
      var adminIndex = editingAdmin ? adminRows.findIndex(function (item) { return String(item.id) === adminId; }) : -1;
      if (editingAdmin && adminIndex < 0) throw new Error('Akun admin tidak ditemukan.');
      var adminName = text_(payload.name || (editingAdmin ? adminRows[adminIndex].name : ''), 100);
      var adminEmail = String(payload.email || (editingAdmin ? adminRows[adminIndex].email : '')).trim().toLowerCase();
      if (!adminName) throw new Error('Nama admin wajib diisi.');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail)) throw new Error('Format email admin tidak valid.');
      if (adminRows.some(function (item, index) { return index !== adminIndex && String(item.email).toLowerCase() === adminEmail; })) throw new Error('Email tersebut sudah digunakan admin lain.');
      var newPassword = String(payload.password || '');
      if (!editingAdmin && newPassword.length < 8) throw new Error('Kata sandi admin baru minimal 8 karakter.');
      if (editingAdmin && newPassword && newPassword.length < 8) throw new Error('Kata sandi baru minimal 8 karakter.');
      var adminRecord = editingAdmin ? adminRows[adminIndex] : {
        id: makeId_('ADM'), role: 'Marketing Admin', avatar_url: ASSET_ROOT + 'allera-grove-icon.webp', active_token: ''
      };
      adminRecord.name = adminName;
      adminRecord.role = text_(payload.role || adminRecord.role || 'Marketing Admin', 80);
      adminRecord.email = adminEmail;
      adminRecord.phone = normalizePhone_(payload.phone || adminRecord.phone || '');
      adminRecord.location = text_(payload.location || adminRecord.location || 'Allera Grove Sidoarjo', 160);
      if (newPassword) adminRecord.password_hash = hashPassword_(newPassword, adminEmail);
      if (editingAdmin) adminRows[adminIndex] = adminRecord; else adminRows.push(adminRecord);
      writeSheetObjects_(SHEET_NAMES.ADMINS, adminRows);
      return jsonResponse_('success', 'Akun admin berhasil disimpan.', publicAdmin_(adminRecord));
    }

    if (action === 'deleteAdminUser') {
      var removeId = String(payload.id || '');
      if (removeId === String(currentAdmin.id)) return jsonResponse_('error', 'Akun yang sedang digunakan tidak dapat dihapus.', null);
      var adminList = readSheetObjects_(SHEET_NAMES.ADMINS);
      if (adminList.length <= 1) return jsonResponse_('error', 'Sistem harus memiliki setidaknya satu akun admin.', null);
      var adminRemaining = adminList.filter(function (item) { return String(item.id) !== removeId; });
      if (adminRemaining.length === adminList.length) return jsonResponse_('error', 'Akun admin tidak ditemukan.', null);
      writeSheetObjects_(SHEET_NAMES.ADMINS, adminRemaining);
      return jsonResponse_('success', 'Akun admin berhasil dihapus.', null);
    }

    if (action === 'restoreBackup') {
      var backup = payload.backup_json !== undefined ? payload.backup_json : payload;
      if (typeof backup === 'string') {
        try { backup = JSON.parse(backup); } catch (parseErr) { throw new Error('File backup bukan JSON yang valid.'); }
      }
      var source = backup && backup.sheets ? backup.sheets : backup;
      if (!source || typeof source !== 'object') throw new Error('Struktur backup tidak dikenali.');
      var imported = 0;
      Object.keys(HEADERS).forEach(function (sheetName) {
        var rows = source[sheetName];
        if (!Array.isArray(rows)) return;
        var sanitizedRows = rows.map(function (row) {
          var clean = {};
          HEADERS[sheetName].forEach(function (header) { if (row && row[header] !== undefined) clean[header] = row[header]; });
          return clean;
        });
        if (sheetName === SHEET_NAMES.ADMINS) {
          var currentIndex = sanitizedRows.findIndex(function (row) { return String(row.id) === String(currentAdmin.id); });
          if (currentIndex < 0) {
            var restoreAdmin = {};
            HEADERS[sheetName].forEach(function (header) { if (currentAdmin[header] !== undefined) restoreAdmin[header] = currentAdmin[header]; });
            sanitizedRows.push(restoreAdmin);
            currentIndex = sanitizedRows.length - 1;
          }
          sanitizedRows[currentIndex].active_token = currentAdmin.active_token;
          if (!sanitizedRows[currentIndex].password_hash) sanitizedRows[currentIndex].password_hash = currentAdmin.password_hash;
          if (!sanitizedRows.length) throw new Error('Backup harus menyisakan minimal satu admin.');
        }
        writeSheetObjects_(sheetName, sanitizedRows);
        imported++;
      });
      if (!imported) throw new Error('Backup tidak berisi data sheet yang dapat dipulihkan.');
      addNotification_('Sistem', 'Restore database berhasil', 'Data dipulihkan oleh ' + currentAdmin.name);
      return jsonResponse_('success', 'Data backup berhasil dipulihkan.', { sheets_restored: imported });
    }

    return jsonResponse_('error', 'Aksi POST tidak dikenal: ' + action, null);
  } catch (err) {
    return jsonResponse_('error', err && err.message ? err.message : String(err), null);
  } finally {
    if (locked) lock.releaseLock();
  }
}
