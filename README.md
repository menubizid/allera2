# Allera Grove Sidoarjo — SPA Penjualan Properti & CRM

Aplikasi satu halaman (SPA) berbahasa Indonesia untuk pemasaran hunian Allera Grove Sidoarjo dan pengelolaan CRM tim marketing. Frontend berjalan dalam satu `index.html`; backend REST API menggunakan Google Apps Script di `Code.gs`; seluruh data operasional disimpan pada Google Spreadsheet.

> **Tiga berkas implementasi:** `README.md` (panduan lengkap), `Code.gs` (REST API dan setup database), dan `index.html` (website pelanggan + panel admin). Tidak ada framework build, package manager, atau server aplikasi tambahan.

## 1. Gambaran Aplikasi

### Pelanggan

- Beranda promosi dengan visual kawasan, keunggulan SHM, DP 0%, UTJ Rp1 juta, CTA survey, katalog hunian, dan opsi simulasi KPR.
- Katalog Magnolia 36/72, Magnolia 40/72, Camelia 45/72; pencarian, filter luas, dan favorit tersimpan di perangkat.
- Detail tipe rumah berisi galeri, harga, jumlah kamar, luas bangunan/tanah, spesifikasi, denah, simulasi KPR, dan tombol konsultasi.
- Kalkulator KPR interaktif: DP 0–50% (langkah 5%), tenor 5/10/15/20 tahun, bunga tahunan dari Settings, serta rumus anuitas. Hasil diberi label estimasi, bukan persetujuan kredit.
- Form jadwal survey dengan validasi nama, WhatsApp, properti, tanggal, jam, dan pesan; permintaan disimpan sebagai lead serta jadwal survey.
- Setiap CTA WhatsApp membuka form terlebih dahulu. Setelah form berhasil disimpan, aplikasi membuka WhatsApp Marketing **0877 4859 6134** dengan pesan terisi dari data pelanggan dan konteks tipe rumah.
- Halaman fasilitas, keamanan, lokasi, kontak, tentang perusahaan, splash, dan konfirmasi survey.
- Responsif: navigasi header dan layout lebar di desktop; bottom navigation dan layout satu kolom yang nyaman di ponsel.

### Admin

- Login admin dengan token sesi; rute admin dilindungi.
- Dashboard KPI dihitung dari data spreadsheet, grafik penjualan enam bulan, dan aktivitas terbaru.
- CRUD properti, leads, jadwal survey, transaksi penjualan, akun admin, notifikasi, dan pengaturan perusahaan.
- Status lead (`Baru`, `Proses`, `Survey`, `Closing`). Perubahan menjadi `Closing` otomatis membuat transaksi penjualan satu kali untuk lead tersebut.
- Kalender survey bulanan, agenda per tanggal, serta status `Menunggu`, `Selesai`, dan `Batal`.
- Laporan bulanan, tahunan, dan rentang tanggal custom; ekspor backup JSON dan restore.
- Layout panel menggunakan sidebar di layar lebar dan navigasi bawah di ponsel.

## 2. Struktur Berkas

| Berkas | Isi |
| --- | --- |
| `README.md` | Panduan penggunaan, struktur data, API, deployment, keamanan, dan checklist pengujian. |
| `Code.gs` | REST API `doGet` / `doPost`, autentikasi admin, validasi, setup tujuh sheet, dan seed tiga tipe rumah. |
| `index.html` | SEO, CSS responsif, komponen UI, router hash, modul pelanggan, panel CRM, modal, dan integrasi REST API. |

Aplikasi memakai HTML, CSS, dan JavaScript vanilla. Font Quicksand/Lato dan gambar katalog dimuat dari URL publik. Jika koneksi gambar eksternal tidak tersedia, tata letak tetap berjalan dan teks alt gambar tetap membantu aksesibilitas.

## 3. Persiapan Google Spreadsheet

1. Buat Google Spreadsheet baru, misalnya `DB_AlleraGrove_Sidoarjo`.
2. Buka **Extensions → Apps Script** dari spreadsheet tersebut agar project terikat ke database.
3. Buat/isi file Apps Script `Code.gs` dengan isi berkas `Code.gs` dari proyek.
4. Tambahkan file HTML bernama **`index`** (Apps Script akan menampilkannya sebagai `index.html`) dan salin isi `index.html` dari proyek.
5. Pilih fungsi `setupDatabase` di editor Apps Script, lalu klik **Run** dan setujui izin Google Sheets. Fungsi ini membuat tujuh sheet dan header. Jika sheet kosong, fungsi menambahkan tiga tipe hunian, pengaturan awal, dan satu akun admin. Data leads, survey, penjualan, dan notifikasi operasional selain pesan setup dimulai kosong.
6. `setupDatabase()` **tidak mengosongkan sheet yang telah berisi data**. Menjalankannya lagi hanya memastikan sheet ada dan menambahkan seed jika tabel terkait masih kosong.

### Sheet dan kolom

| Sheet | Header (berurutan) | Fungsi |
| --- | --- | --- |
| `Properties` | `id`, `name`, `type_code`, `price`, `price_label`, `bedrooms`, `bathrooms`, `building_area`, `land_area`, `badge`, `status`, `specs_json`, `main_image`, `floorplan_image`, `gallery_json`, `views_count`, `updated_at` | Katalog tipe rumah, galeri, denah, metrik tayangan. |
| `Leads` | `id`, `full_name`, `whatsapp`, `property_id`, `property_name`, `status`, `source`, `notes`, `created_at`, `updated_at` | Prospek dari survey, form WhatsApp, walk-in, atau input admin. |
| `Surveys` | `id`, `lead_id`, `customer_name`, `whatsapp`, `property_name`, `survey_date`, `time_slot`, `status`, `message`, `created_at` | Jadwal kunjungan dan status konfirmasi. |
| `Sales` | `id`, `lead_id`, `property_id`, `unit_block`, `deal_amount`, `payment_method`, `closing_date`, `month_key` | Transaksi untuk grafik dan laporan. |
| `Notifications` | `id`, `category`, `title`, `description`, `is_read`, `created_at` | Log aktivitas CRM. |
| `Admins` | `id`, `name`, `role`, `email`, `password_hash`, `phone`, `location`, `avatar_url`, `active_token` | Akun admin dan token sesi. Kata sandi tidak dikembalikan oleh API state. |
| `Settings` | `key`, `value`, `updated_at` | Nomor WhatsApp, bunga KPR, jam, email, alamat, developer, dan tautan opsional. |

`specs_json` adalah array JSON teks, misalnya `["Sertifikat Hak Milik (SHM)", "DP 0%"]`. `gallery_json` berupa array URL atau objek `{ "url": "https://…", "caption": "…" }` maksimal delapan item. Nilai teks yang berawalan `=`, `+`, `-`, atau `@` diprefix untuk mengurangi risiko Formula Injection di Google Sheets.

## 4. Deploy REST API dan SPA

### Deployment yang direkomendasikan: Apps Script Web App

1. Di Apps Script, buka **Deploy → New deployment → Web app**.
2. Set **Execute as: Me** dan **Who has access: Anyone** agar form publik dapat mencatat lead. Batasi akses spreadsheet tetap hanya kepada pemilik/staf yang berwenang.
3. Klik **Deploy**, lalu salin URL Web App yang berakhiran `/exec`.
4. Di `index.html`, cari konstanta berikut di awal script:

   ```js
   const API_URL = '';
   ```

   Isi dengan URL Web App Anda, misalnya:

   ```js
   const API_URL = 'https://script.google.com/macros/s/DEPLOYMENT_ID/exec';
   ```

5. Simpan dan **Deploy → Manage deployments → Edit → New version → Deploy**. Setelah deployment, buka URL `/exec` untuk mengakses SPA sekaligus API.
6. Endpoint tanpa parameter `action` menyajikan `index.html`; request dengan `?action=...` mengembalikan JSON.

Frontend mengirim POST sebagai `text/plain;charset=utf-8` untuk menghindari preflight OPTIONS, berisi JSON `{ action, payload, token }`. Pastikan URL `/exec` benar, bukan URL editor atau URL development `/dev`.

### Hosting statis

`index.html` dapat disajikan dari hosting statis setelah `API_URL` diisi. Namun, panggilan lintas-origin ke Apps Script dapat dibatasi kebijakan CORS pada deployment/browser. Untuk implementasi paling sederhana dan konsisten, sajikan file melalui HtmlService dari Web App yang sama. Hindari menaruh kredensial admin atau secret database di frontend.

### Demo lokal

Jika `API_URL` tetap kosong, website berjalan dalam **Mode demo**. Data demo disimpan di `localStorage` browser dan tidak terkirim ke Google Spreadsheet. Mode ini untuk uji tampilan/alur saja; gunakan Web App URL agar data operasional tersimpan ke Sheets.

Akun demo lokal:

- Email: `idewebs@gmail.com`
- Kata sandi: `admin2026`

Akun awal Spreadsheet setelah `setupDatabase()`:

- Email: `idewebs@gmail.com`
- Kata sandi awal: `admin2026`

**Ganti kata sandi awal segera setelah login** melalui **Profil Admin → Edit Profil** atau **Pengaturan → Akun Admin → Edit**. Gunakan kata sandi minimal delapan karakter. Database baru menyimpan hash SHA-256 dengan email sebagai salt deterministik; login juga mengenali hash SHA-256 lama dari versi sumber dan memperbaruinya pada login pertama.

## 5. REST API

Semua response memiliki bentuk standar:

```json
{
  "status": "success",
  "success": true,
  "message": "Deskripsi singkat",
  "data": {},
  "timestamp": "ISO-8601"
}
```

### GET `doGet(e)`

| `action` | Akses | Parameter | Hasil |
| --- | --- | --- | --- |
| `health` | Publik | — | Status API dan versi. |
| `initCustomerApp` | Publik | — | Properti aktif dan pengaturan publik untuk startup SPA. |
| `getProperties` | Publik/Admin | `status`, `type`, `token` bila meminta status selain Aktif | Katalog dengan hitungan leads per properti. |
| `getPropertyDetail` | Publik/Admin | `id`, `token` bila unit nonaktif | Detail properti; menambah `views_count` dengan lock. |
| `getDashboardStats` | Admin | `token`, `period=today\|week\|month` | KPI aktual, grafik enam bulan, dan aktivitas terbaru. |
| `getAdminState` | Admin | `token` | Data modul admin tanpa `password_hash`. |
| `getLeads` | Admin | `token`, `status`, `search` | Daftar prospek terurut terbaru. |
| `getSurveys` | Admin | `token`, `month=YYYY-MM` atau `date=YYYY-MM-DD` | Jadwal survey terfilter. |
| `getSalesReport` | Admin | `token`, `period=monthly\|yearly\|custom`, `month`, `year`, `from`, `to` | Ringkasan nilai, unit, konversi, grafik, dan transaksi. |
| `getNotifications` | Admin | `token`, `category` | Notifikasi menurut kategori. |
| `exportBackup` | Admin | `token` | Snapshot seluruh tujuh sheet; token sesi admin dikosongkan pada file backup. |

### POST `doPost(e)`

Body contoh:

```json
{
  "action": "createLead",
  "payload": { "full_name": "Nama", "whatsapp": "081234567890" },
  "token": "TOKEN_ADMIN"
}
```

| Aksi | Akses | Ringkasan |
| --- | --- | --- |
| `submitSurvey` | Publik | Membuat lead, jadwal survey, dan notifikasi. Tanggal lampau ditolak. |
| `submitLeadWA` | Publik | Membuat lead dari modal WhatsApp; setelah sukses frontend membuka pesan WhatsApp terisi. |
| `adminLogin`, `adminLogout` | Publik / token sesi | Login membuat token sesi; logout mencabut token aktif. |
| `saveProperty`, `deleteProperty` | Admin | Tambah/edit/hapus properti. Properti yang memiliki riwayat lead/survey harus dinonaktifkan, bukan dihapus. |
| `createLead`, `saveLead`, `updateLeadStatus`, `deleteLead` | Admin | CRUD prospek; closing otomatis membuat transaksi satu kali. Hapus lead menghapus jadwal terkait, tetapi transaksi yang terhubung harus ditangani dahulu. |
| `createSurveySchedule`, `saveSurvey`, `updateSurveyStatus`, `deleteSurvey` | Admin | CRUD jadwal survey dan perubahan status. |
| `saveSale`, `deleteSale` | Admin | CRUD transaksi penjualan. |
| `markNotificationsRead`, `deleteNotification` | Admin | Tandai baca/hapus notifikasi. |
| `saveSettings` | Admin | Simpan konfigurasi perusahaan dan bunga. |
| `saveAdminUser`, `deleteAdminUser` | Admin | CRUD pengguna admin; akun aktif tidak dapat menghapus dirinya sendiri. |
| `restoreBackup` | Admin | Pulihkan array sheet dari file JSON; sesi admin saat ini dipertahankan bila memungkinkan. |

Seluruh aksi tulis menggunakan `LockService.getScriptLock()` dan validasi token admin. Form publik memvalidasi nama, nomor Indonesia, tanggal survey, serta panjang teks. Data teks disanitasi sebelum disimpan.

## 6. Rute SPA

Router memakai hash (`window.location.hash`) sehingga tombol Back browser/Android tetap bekerja.

| Rute pelanggan | Fungsi |
| --- | --- |
| `#/home`, `#/splash` | Beranda / splash pembuka. |
| `#/properti`, `#/properti/:id`, `#/favorit` | Katalog, detail, dan favorit. |
| `#/simulasi-kpr?property=PROP-001` | Kalkulator KPR dengan tipe rumah terpilih. |
| `#/jadwalkan-survey?property=PROP-001`, `#/survey-berhasil` | Form dan konfirmasi survey. |
| `#/fasilitas`, `#/lokasi`, `#/kontak`, `#/tentang` | Informasi kawasan dan perusahaan. |

| Rute admin | Fungsi |
| --- | --- |
| `#/admin/login` | Autentikasi. |
| `#/admin/dashboard` | KPI, grafik, aktivitas. |
| `#/admin/leads` | Pencarian, status, tambah/edit/hapus prospek. |
| `#/admin/properti` | Tambah/edit/nonaktifkan/hapus katalog. |
| `#/admin/jadwal-survei` | Kalender dan CRUD survey. |
| `#/admin/laporan` | Bulanan, tahunan, custom, dan CRUD transaksi. |
| `#/admin/notifikasi` | Filter, tandai dibaca, hapus. |
| `#/admin/pengaturan`, `#/admin/profil`, `#/admin/berhasil` | Settings, backup/restore, akun dan status berhasil. |

## 7. Media yang Digunakan

Seluruh gambar memakai URL publik yang diberikan; deskripsi `alt` ditulis agar sesuai dengan konten gambar.

- **Brand dan developer:** `allera-grove-logo.webp`, `allera-grove-logo-putih.webp`, `allera-grove-icon.webp`, `imada-bintang-indonesia.webp`.
- **Hunian/kawasan/denah:** `allera-grove-tampak-udara.webp`, `allera-grove-deretan.webp`, `render-magnolia-36-72.webp`, `spesifikasi-magnolia-36-72.webp`, `spesifikasi-magnolia-40-72.webp`, `spesifikasi-camelia-45-72.webp`.
- **Fasilitas:** `allera-grove-clubhouse.webp`, `allera-grove-kids-playground.webp`, `fasilitas-area-hijau.webp`, `fasilitas-area-komunal.webp`, `fasilitas-area-komersial.webp`, `fasilitas-jogging-track.webp`, `fasilitas-masjid.webp`, `fasilitas-outdoor-gym.webp`, `fasilitas-boulevard-12-meter.webp`, `fasilitas-jalan-8-meter.webp`, `fasilitas-one-gate-system.webp`, `fasilitas-access-card.webp`, `fasilitas-cctv-24-jam.webp`, `fasilitas-security-24-jam.webp`.
- **Mitra KPR:** `logo-bank-btn.webp`, `logo-bank-bri.webp`, `logo-bank-bsi.webp`, `logo-bank-bsn.webp`.
- **Lokasi:** `lokasi-exit-tol-tanggulangin.webp`, `lokasi-stasiun-sidoarjo.webp`, `lokasi-rsud-notopuro.webp`, `lokasi-suncity-mall.webp`, `lokasi-kampus-umsida.webp`, `lokasi-alun-alun-sidoarjo.webp`, `lokasi-bandara-juanda.webp`, `lokasi-ciplaz-sidoarjo.webp`, `lokasi-lippo-mall-sidoarjo.webp`, `lokasi-pasar-larangan.webp`, `lokasi-rs-delta-surya.webp`, `lokasi-stadion-sidoarjo.webp`, `lokasi-tol-sidoarjo.webp`, `lokasi-surabaya-kota.webp`.

Estimasi waktu tempuh yang ditampilkan sebagai angka berasal dari brief: Exit Tol Tanggulangin 10 menit, Stasiun Sidoarjo 15 menit, RSUD Notopuro 7 menit, SunCity Mall 12 menit, Kampus UMSIDA 7 menit, Alun-Alun Sidoarjo 10 menit. Lokasi lain ditampilkan sebagai area/fasilitas tanpa klaim durasi.

## 8. SEO, UI, dan Aksesibilitas

- Meta description sesuai brief, canonical dan Open Graph ke `https://allera-grove.com/`, Twitter Card, favicon, dan JSON-LD `RealEstateAgent` telah disertakan.
- Judul tab menyesuaikan rute; rute admin diberi `noindex,nofollow` saat aktif.
- Warna utama mengikuti design system: hijau hutan `#004120`, hijau `#145A32`, emas `#C9A84C`, latar `#F7F9F7`, permukaan putih, dan sukses `#15803D`.
- Quicksand untuk heading/harga, Lato untuk isi. Nominal, luas, nomor, KPI, waktu, dan metrik memakai angka tabular.
- Semantic HTML, label field, focus visible, tombol ikon ber-`aria-label`, kontras hijau/putih, alt gambar, bottom navigation mobile, dan `prefers-reduced-motion`.
- Transisi interaksi dijaga ringan; CSS tanpa framework membuat file frontend dapat langsung disajikan.

## 9. Keamanan dan Batasan Operasional

1. Web App `Anyone` diperlukan untuk form publik. Karena endpoint publik, lindungi spreadsheet dan akun Google; jangan membagikan akses editor spreadsheet kepada pelanggan.
2. Aksi admin memerlukan token yang diverifikasi terhadap `Admins.active_token`. Token frontend disimpan di `sessionStorage`, bukan di URL untuk POST. GET admin mengikuti kontrak PRD dengan `token` pada parameter query.
3. Satu kolom `active_token` per admin berarti login baru dapat menggantikan sesi admin sebelumnya pada akun yang sama. Buat akun terpisah untuk tiap staf.
4. Backup JSON berisi data operasional dan hash kata sandi admin. Simpan backup secara terbatas/terenkripsi; jangan unggah ke ruang publik.
5. Hapus properti yang dirujuk lead/survey ditolak agar relasi tidak rusak. Nonaktifkan unit jika tidak lagi ditawarkan. Penghapusan lead akan menghapus survey terkait; transaksi yang terkait harus dihapus lebih dulu.
6. Simulasi KPR adalah estimasi matematis dengan bunga tahunan konfigurabel. Biaya, bunga efektif, program bank, kelayakan, dan persetujuan harus dikonfirmasi langsung ke bank.
7. `LockService` mengurangi race condition, tetapi Apps Script tetap memiliki kuota runtime dan kapasitas Google Sheets. Untuk data berukuran sangat besar, pertimbangkan pagination atau backend/database khusus.
8. Gambar dan font memerlukan koneksi internet. Harga dan jarak harus ditinjau dan diperbarui oleh pengelola sebelum dipublikasikan.

## 10. Checklist Uji Sebelum Publikasi

- [ ] `setupDatabase()` berhasil dan seluruh tujuh sheet memiliki header yang benar.
- [ ] URL Web App `/exec` telah ditempel di `API_URL`, deployment sudah versi terbaru, dan `health` mengembalikan status sukses.
- [ ] Form survey membuat satu baris `Leads`, satu `Surveys`, dan satu `Notifications`.
- [ ] CTA WhatsApp membuka modal sesuai tipe unit; setelah dikirim, lead tercatat dan WhatsApp berisi nama, tipe, topik, pesan, serta nomor marketing.
- [ ] Admin dapat login, logout, mengubah kata sandi awal, dan rute admin tanpa token kembali ke login.
- [ ] CRUD lead/status closing, properti, jadwal survey, transaksi, notifikasi, settings, serta pengguna admin berfungsi.
- [ ] Backup dapat diunduh; restore diuji menggunakan salinan spreadsheet uji, bukan database produksi pertama.
- [ ] Uji layar lebar, tablet, dan ponsel 320–430 px; uji tombol Back, modal Escape, form required, dan state kosong.
- [ ] Konfirmasi kembali harga, promo, klaim gratis biaya, status sertifikat, alamat, jam, jarak, tautan sosial, dan gambar sebelum live.

## 11. Pemecahan Masalah

- **Website masih menampilkan “Mode demo”:** `API_URL` kosong/salah format; gunakan URL Web App `/exec`, lalu deploy versi baru.
- **Login gagal:** jalankan `setupDatabase()` terlebih dahulu; pastikan email admin tercatat di sheet `Admins`. Akun awal adalah `idewebs@gmail.com`; kata sandi awal hanya berlaku untuk database yang baru dibuat dari kode ini.
- **Sesi ditolak:** login ulang. Token hanya satu per akun aktif dan akan dicabut oleh logout atau login baru.
- **Data spreadsheet tidak berubah:** pastikan Web App dijalankan sebagai pemilik, akses web app sesuai kebutuhan, script terhubung pada spreadsheet yang benar, dan `API_URL` menunjuk deployment yang benar.
- **Form publik gagal:** periksa koneksi, tanggal survey tidak boleh lampau, nomor WhatsApp harus valid, dan sheet/header telah disiapkan. Jika browser melaporkan CORS pada static hosting, gunakan deployment HtmlService satu-origin.
- **Gambar tidak tampil:** periksa apakah URL gambar publik masih tersedia. URL katalog terpusat dalam objek `MEDIA` pada `index.html`; seed awal server juga menggunakan asset yang sama di `Code.gs`.
