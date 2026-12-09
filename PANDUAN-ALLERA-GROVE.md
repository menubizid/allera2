# PANDUAN LENGKAP — Aplikasi Penjualan Properti Allera Grove Sidoarjo

**Versi:** 2.0  ·  **Arsitektur:** SPA (`index.html`) + REST API (`code.gs`) + Google Spreadsheet
**Developer:** Imada Development — Bintang Indonesia Group
**Tanggal:** 9 Desember 2026

Hanya ada **3 file** dalam paket ini:

| File | Fungsi |
|------|--------|
| `index.html` | Single Page Application (landing page + portal admin tersembunyi). Buka langsung di browser. |
| `code.gs` | Backend REST API (Google Apps Script) yang menulis/baca data ke Google Spreadsheet. |
| `PANDUAN-ALLERA-GROVE.md` | Panduan ini. |

---

## 1. Ikhtisar Fitur

- **Landing page penjualan properti** mobile-first, responsif (desktop & mobile), cerah, bersih, modern.
- **Katalog 3 tipe hunian** (Magnolia 36/72, Magnolia 40/72, Camelia 45/72) dengan filter lantai & lightbox denah/spesifikasi.
- **14 lokasi strategis** dalam carousel, **14 fasilitas kawasan** dalam grid.
- **Promo Free All Biaya & DP 0%**, **3 skema pembayaran**, tabel UTJ, dan **Kalkulator Simulasi KPR** interaktif.
- **FAQ accordion** (6 pertanyaan) + banner ajakan survei.
- **Formulir WhatsApp (modal)** pada setiap tombol CTA: data tersimpan ke Spreadsheet **dan** mengarahkan ke WhatsApp `0877 4859 6134`.
- **Portal Admin Tersembunyi**: Login, Register (terproteksi kode rahasia), Dashboard prospek dengan **CRUD lengkap** (Create lewat form publik & admin, Read, Update status, Delete), pencarian/filter, dan Export CSV.
- **SEO**: meta description, Open Graph, Twitter Card, JSON-LD (Residence), semantic HTML, alt teks, tema mobile-friendly.
- **Keamanan**: password admin di-hash SHA-256, honeypot anti-spam, rate limiting sederhana, tidak ada endpoint baca publik (wajib token admin).

---

## 2. Cara Deploy Backend (`code.gs`) + Spreadsheet

1. **Buat Google Spreadsheet baru** di Google Drive, beri nama `DB_AlleraGrove_Sales`.
2. Buka menu **Extensions → Apps Script**.
3. Hapus isi editor, lalu **salin seluruh isi `code.gs`** ke editor tersebut. Simpan (`Ctrl/Cmd + S`).
4. Jalankan sekali fungsi `setup()`:
   - Pilih fungsi `setup` di dropdown editor → klik **Run**.
   - Izinkan akses saat diminta (authorize). Fungsi ini membuat sheet `Leads_Survei` & `Admins` beserta header, dan membuat 1 akun superadmin awal.
   - Akun superadmin awal:
     - Email: `admin@alleragrovesidoarjo.com`
     - Password: `AlleraGrove2026`  *(segera ganti via Register admin baru lalu hapus baris ini di sheet jika perlu)*
5. **Deploy → New deployment**:
   - Klik ✏️ **Select type → Web app**.
   - **Execute as:** *Me*
   - **Who has access:** *Anyone*
   - Klik **Deploy**, lalu **Authorize** jika diminta.
6. Salin **Web App URL** (format: `https://script.google.com/macros/s/XXXX/exec`).

---

## 3. Menghubungkan Frontend (`index.html`)

Buka `index.html` dan cari baris konstanta (bagian atas `<script>`):

```javascript
const API_URL = window.AG_API_URL || 'REPLACE_WITH_YOUR_WEB_APP_URL';
```

Ganti `'REPLACE_WITH_YOUR_WEB_APP_URL'` dengan **Web App URL** dari langkah 2.6.

> Tips: agar lebih rapi, Anda juga bisa meninggalkan `index.html` apa adanya dan mendefinisikan
> `window.AG_API_URL = 'https://script.google.com/...'` di tempat lain (mis. sebelum skrip), tanpa mengubah file.

**Belum dihubungkan?** Aplikasi tetap berjalan dalam *mode demo*: tombol WhatsApp membuka WA, namun submit prospek hanya menampilkan notifikasi demo (tidak tersimpan ke sheet).

---

## 4. Akses Portal Admin (Tersembunyi)

Portal admin **tidak** ditampilkan di menu publik. Ada 2 cara masuk:

1. **URL hash:** buka `index.html#admin` (login) atau `index.html#admin/register` (daftar) atau `index.html#admin/dashboard` (jika sudah login).
2. **Easter egg:** ketuk logo kecil (ikon) di pojok kanan bawah footer **5 kali** berturut-turut.

### Login
Gunakan akun superadmin awal (lihat §2.4) atau akun yang sudah Anda daftarkan.

### Register Admin (Terproteksi)
Hanya bisa dibuka dari layar Login (tautan "Daftar di sini"). Wajib memasukkan **Kode Registrasi Rahasia**:

```
ALLERA-ADMIN-2026
```

Kode ini bisa diubah di `code.gs` pada `CFG.INVITE_CODE`.

### Dashboard Admin
- **4 KPI**: Total Prospek, Prospek Baru, Jadwal Survei (minggu ini), Booking/Closing.
- **Tabel prospek**: waktu, nama, WA (klik untuk chat balik), unit, kebutuhan, domisili, catatan, sumber, status.
- **Update status** langsung lewat dropdown (real-time ke sheet).
- **Filter** berdasarkan status & kebutuhan, plus **pencarian** teks bebas.
- **Tambah Prospek** manual (tombol `+ Prospek`) — menyimpan langsung via `submitLead`.
- **Hapus prospek** (CRUD Delete).
- **Export CSV** seluruh data prospek.

---

## 5. Alur Formulir WhatsApp (Dual-Action)

Setiap tombol CTA (Navbar, Hero, Tipe Hunian, FAQ, Footer, Bottom Bar) membuka modal `#agWaModal`:

1. Field: Nama (wajib, ≥3 huruf), No. WA (wajib, format ID), Tipe Unit (auto-isi sesuai tombol), Kebutuhan (chips), Domisili, Pesan, + honeypot tersembunyi.
2. Saat **Kirim**:
   - Validasi sisi klien → `POST` JSON ke `code.gs` (`action=submitLead`) → data tersimpan ke sheet `Leads_Survei` (status awal **Baru**).
   - Secara bersamaan membuka `https://wa.me/6287748596134?text=...` berisi rangkuman formulir.
   - Jika pop-up diblokir, tersedia tombol **"Buka WhatsApp Manual"** (fallback).
3. Kalkulator KPR memiliki tombol **"Kirim Hasil ke WhatsApp"** yang membuka WA dengan ringkasan simulasi.

---

## 6. Struktur Database (Google Spreadsheet)

### Sheet `Leads_Survei`
| Kolom | Field |
|-------|-------|
| A | lead_id (`AG-YYYYMMDD-001`) |
| B | timestamp (WIB) |
| C | nama |
| D | phone (08xxxxxxxxxx) |
| E | unit |
| F | kebutuhan |
| G | domisili |
| H | pesan |
| I | sumber |
| J | status (Baru / Sudah Dihubungi / Jadwal Survey / Survei Selesai / Booking / UTJ / Batal) |
| K | handled_by |

### Sheet `Admins`
| Kolom | Field |
|-------|-------|
| A | admin_id (`ADM-001`) |
| B | nama |
| C | email (unik) |
| D | phone |
| E | password_hash (SHA-256) |
| F | role (superadmin / marketing) |
| G | created_at |

---

## 7. Endpoint REST API (`code.gs`)

Semua request dikirim `POST` dengan header `Content-Type: text/plain;charset=utf-8` dan body berupa JSON `{"action": "...", ...}`.

| Action | Akses | Keterangan |
|--------|-------|------------|
| `submitLead` | Publik | Simpan formulir survei/konsultasi. |
| `registerAdmin` | Kode rahasia | Buat akun admin baru. |
| `loginAdmin` | Publik | Login → mengembalikan `token`. |
| `getLeads` | Admin (token) | Baca semua prospek (terbaru dulu). |
| `updateLeadStatus` | Admin (token) | Ubah status prospek. |
| `deleteLead` | Admin (token) | Hapus prospek. |

`getLeads` juga didukung via `GET ?action=getLeads&token=...` (tanpa preflight CORS).

---

## 8. SEO & Performa

- `<title>` + `meta description` sesuai brief: *"Perumahan Allera Grove Sidoarjo: mulai Rp.300 jutaan, SHM, DP 0%, Cicilan mulai 1 jutaan, banyak Free biaya biaya, 10 menit ke Exit Tol Tanggulangin."*
- Open Graph + Twitter Card + JSON-LD `Residence`.
- Gambar menggunakan `loading="lazy"` (kecuali hero), `alt` deskriptif, dan CDN `allera-grove.com`.
- Font: Quicksand (heading) + Lato (body) via Google Fonts; ikon Material Symbols.
- Desain responsif penuh (mobile-first), teks tidak terlalu kecil (minimal 16px body, 12.5px terkecil untuk badge).

---

## 9. Gambar yang Digunakan (sumber: allera-grove.com)

Logo: `allera-grove-logo.webp`, `allera-grove-logo-putih.webp`, `allera-grove-icon.webp`
Render/Hero & unit: `render-magnolia-36-72.webp`
Kawasan: `allera-grove-clubhouse.webp`, `allera-grove-deretan.webp`, `allera-grove-tampak-udara.webp`, `allera-grove-kids-playground.webp`
Fasilitas: `fasilitas-access-card`, `fasilitas-area-hijau`, `fasilitas-area-komersial`, `fasilitas-area-komunal`, `fasilitas-boulevard-12-meter`, `fasilitas-cctv-24-jam`, `fasilitas-jalan-8-meter`, `fasilitas-jogging-track`, `fasilitas-masjid`, `fasilitas-one-gate-system`, `fasilitas-outdoor-gym`, `fasilitas-security-24-jam`
Bank: `logo-bank-bri`, `imada-bintang-indonesia`, `logo-bank-bsn`, `logo-bank-bsi`, `logo-bank-btn`
Lokasi: `lokasi-alun-alun-sidoarjo`, `lokasi-bandara-juanda`, `lokasi-ciplaz-sidoarjo`, `lokasi-exit-tol-tanggulangin`, `lokasi-kampus-umsida`, `lokasi-lippo-mall-sidoarjo`, `lokasi-pasar-larangan`, `lokasi-rs-delta-surya`, `lokasi-rsud-notopuro`, `lokasi-stadion-sidoarjo`, `lokasi-stasiun-sidoarjo`, `lokasi-suncity-mall`, `lokasi-surabaya-kota`, `lokasi-tol-sidoarjo`
Spesifikasi/Denah: `spesifikasi-camelia-45-72`, `spesifikasi-magnolia-36-72`, `spesifikasi-magnolia-40-72`

---

## 10. Troubleshooting

| Gejala | Solusi |
|--------|--------|
| Data tidak tersimpan | Pastikan `API_URL` sudah diganti & Web App di-deploy dengan akses *Anyone*. Cek juga `setup()` sudah dijalankan. |
| CORS / fetch gagal | Pastikan header `Content-Type: text/plain` (sudah diatur di kode). Jangan gunakan `application/json` ke Apps Script. |
| Login gagal | Email/password salah, atau token kedaluwarsa (30 hari). Superadmin awal: `admin@alleragrovesidoarjo.com` / `AlleraGrove2026`. |
| Register ditolak | Kode rahasia salah. Default `ALLERA-ADMIN-2026` (lihat `CFG.INVITE_CODE`). |
| WhatsApp tidak otomatis terbuka | Browser memblokir pop-up. Gunakan tombol "Buka WhatsApp Manual" yang muncul. |
| Error di Apps Script | Buka **Executions** di editor untuk log error; pastikan `SpreadsheetApp.getActiveSpreadsheet()` terikat (deploy dari Spreadsheet). |

---

## 11. Catatan Keamanan

- Password admin **tidak** disimpan sebagai teks biasa (SHA-256 via `Utilities.computeDigest`).
- Endpoint baca prospek **wajib token**; token ditandatangani HMAC-SHA256 dengan secret di `PropertiesService`.
- Field honeypot `hp` & rate limiting (12 submit/menit/IP) melindungi dari spam otomatis.
- `code.gs` di-deploy dengan *Execute as: Me* dan *Who has access: Anyone* agar formulir publik bisa menyimpan, namun data sensitif hanya bisa dibaca dengan token login admin.

Selamat menggunakan Allera Grove Sidoarjo! 🏡
