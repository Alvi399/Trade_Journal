# Product Requirements Document (PRD): Lembar

**Versi:** 1.0  
**Target Infrastruktur:** Hostinger Web Hosting + MySQL (MariaDB / MySQL 8 kompatibel)  
**Target Pembaca:** AI Coding Agent / Full-Stack Developer  
**Referensi Prototipe UI:** `lembar-trading-journal.html`

---

## 1. Ringkasan Produk & Arah Desain

### 1.1 Tujuan Produk
**Lembar** adalah aplikasi web privat untuk mencatat jurnal trading harian, mengarsipkan bukti gambar eksekusi, dan melakukan backtest aturan kustom secara objektif **tanpa grafik sama sekali**. Seluruh evaluasi berfokus pada angka tabular, kepatuhan aturan, dan pencatatan berbasis harga aktual (**Entry, SL, TP**) serta status biner (**Win · TP** atau **Lose · SL**), dilengkapi opsi **RR Manual / Fleksibel** bagi trader yang tidak selalu memakai RR baku.

### 1.2 Arah Desain (Prinsip Unslop)
Agent **wajib** menjaga karakter visual berikut dan tidak menggantinya dengan gaya generik/AI-template:
- **Produk:** Buku jurnal trading privat dan simulator kepatuhan aturan tanpa grafik.
- **Karakter:** Tenang, taktil, ringkas.
- **Dunia material:** Buku kas kertas krem di atas meja kerja dengan tinta hijau hutan dan cap tembaga.
- **Momen utama:** Matriks kalender 8 kolom (termasuk kolom ringkasan mingguan) dengan panel rincian harian yang langsung memperlihatkan bukti slip.
- **Detail khas:** Chip kode aturan monospasi (`R-01`, `R-02`, ...) dan tombol status biner `Win · TP` / `Lose · SL` yang dapat dibalik langsung dalam satu klik.
- **Larangan keras UI:**
  - Tidak ada grafik apa pun (tidak ada *equity curve*, *bar chart*, *pie chart*, atau *sparkline*).
  - Tidak ada emoji di seluruh antarmuka (semua ikon memakai **Lucide Icons** ukuran `16px`, `stroke-width: 1.5`).
  - Tidak ada gradasi warna antar-hue, tidak ada efek *glow*, *glassmorphism*, teks gradasi, atau animasi melingkar (`pulse`/`bounce`).

---

## 2. Arsitektur Teknis & Lingkungan Hostinger

### 2.1 Rekomendasi Stack untuk Hostinger
Karena database menggunakan **MySQL dari Hostinger**, pilih salah satu stack berikut sesuai paket Hostinger yang digunakan:

1. **Opsi Utama (Paling kompatibel untuk semua paket Hostinger, termasuk Shared Hosting):**
   - **Backend:** PHP 8.2+ (REST API murni dengan **PDO MySQL** + *prepared statements*, tanpa dependensi berat).
   - **Frontend:** SPA menggunakan HTML/CSS/JS modular (atau React + Vite yang di-*build* statis ke folder `public_html/`).
   - **Routing:** `.htaccess` untuk mengarahkan `/api/*` ke `api/index.php` dan rute lain ke `index.html`.
2. **Opsi Alternatif (Khusus Hostinger Business / Cloud / VPS dengan dukungan Node.js):**
   - **Backend:** Node.js (Express / Fastify) + `mysql2/promise`.
   - **Frontend:** React + Vite atau Next.js (App Router).

> **Catatan untuk Agent:** Seluruh query database wajib menggunakan *parameterized prepared statements* (anti SQL Injection) dan mendukung **MariaDB 10.6+ / MySQL 8.0+** (standar server Hostinger).

### 2.2 Strategi Penyimpanan File Gambar Bukti (Wajib Aman)
Jangan menyimpan gambar Base64 berukuran besar langsung di kolom `LONGTEXT`/`BLOB` MySQL karena akan membebani RAM dan kuota query Hostinger.
- **Lokasi simpan:** Direktori privat di luar web root (mis. `../storage/proofs/` di atas `public_html`) atau dilindungi `.htaccess` (`Deny from all`).
- **Akses gambar:** Gambar hanya boleh disajikan melalui endpoint backend terautentikasi `GET /api/proofs/:id` setelah memverifikasi sesi login. Dengan demikian, orang luar tidak dapat mengakses gambar meski menebak URL-nya.
- **Kompresi:** Lakukan kompresi di sisi klien (*Canvas API*, maks sisi terpanjang `1200px`, format JPEG kualitas `0.78`) sebelum diunggah, lalu validasi ulang tipe MIME asli (`image/jpeg`, `image/png`, `image/webp`) dan ukuran file (maks `2 MB` per gambar, maks `4 gambar` per trade) di sisi server.

### 2.3 Variabel Lingkungan (`.env`)
```env
APP_ENV=production
APP_URL=https://domain-anda.com
DB_HOST=localhost
DB_PORT=3306
DB_NAME=u123456789_lembar
DB_USER=u123456789_admin
DB_PASS=kata_sandi_db_hostinger
STORAGE_PROOF_PATH=../storage/proofs
SESSION_SECRET=string_acak_minimal_64_karakter
```

---

## 3. Rancangan Database MySQL (Hostinger)

### 3.1 Ringkasan Relasi (ERD Konseptual)
- `vault_settings` (1 baris konfigurasi kunci akses & preferensi keamanan brankas).
- `auth_sessions` (menyimpan token sesi aktif yang ter-hash untuk cookie `HttpOnly`).
- `rules` (master daftar aturan kustom, baik tipe `checklist` maupun `auto`).
- `trades` (catatan transaksi utama: tanggal, instrumen, time frame, harga Entry/SL/TP, mode manual, status Win/Lose).
- `trade_rule_checks` (tabel relasi M:N antara `trades` dan `rules` bertipe `checklist`).
- `trade_proofs` (tabel 1:N dari `trades` untuk menyimpan metadata file bukti gambar, maksimal 4 baris per `trade_id`).

### 3.2 Skema SQL Lengkap (DDL MySQL / MariaDB Hostinger)

```sql
SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- 1. Pengaturan brankas & kata sandi akses (single-owner vault)
CREATE TABLE IF NOT EXISTS vault_settings (
  id TINYINT UNSIGNED NOT NULL DEFAULT 1,
  password_hash VARCHAR(255) NOT NULL COMMENT 'Argon2id atau bcrypt hash',
  password_hint VARCHAR(160) DEFAULT NULL,
  idle_minutes SMALLINT UNSIGNED NOT NULL DEFAULT 15 COMMENT '0 = nonaktif',
  require_on_reload TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Sesi autentikasi server-side (untuk Cookie HttpOnly)
CREATE TABLE IF NOT EXISTS auth_sessions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  token_hash CHAR(64) NOT NULL COMMENT 'SHA-256 dari token cookie mentah',
  user_agent VARCHAR(255) DEFAULT NULL,
  ip_address VARCHAR(45) DEFAULT NULL,
  last_activity_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at TIMESTAMP NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_auth_sessions_token (token_hash),
  KEY idx_auth_sessions_expires (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Daftar aturan kustom (Checklist bebas & Kondisi otomatis)
CREATE TABLE IF NOT EXISTS rules (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  code VARCHAR(12) NOT NULL COMMENT 'Format R-01, R-02, dst',
  name VARCHAR(200) NOT NULL,
  rule_type ENUM('checklist', 'auto') NOT NULL DEFAULT 'checklist',
  param VARCHAR(32) DEFAULT NULL COMMENT 'rr, risk, instrument, timeframe, session, direction, mode, proof, day',
  operator VARCHAR(8) DEFAULT NULL COMMENT '=, !=, >=, <=, >, <',
  target_value VARCHAR(64) DEFAULT NULL,
  filter_active TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'Status aktif di simulator backtest',
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_rules_code (code),
  KEY idx_rules_type_sort (rule_type, sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Catatan trade utama
CREATE TABLE IF NOT EXISTS trades (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  trade_date DATE NOT NULL,
  trade_time TIME NOT NULL DEFAULT '14:30:00',
  instrument VARCHAR(24) NOT NULL COMMENT 'Selalu uppercase, mis. XAUUSD, EURUSD',
  timeframe ENUM('W', 'D', 'H4', 'H1', 'm30', 'm15') NOT NULL DEFAULT 'H1',
  session ENUM('Asia', 'London', 'New York') NOT NULL DEFAULT 'London',
  direction ENUM('Buy', 'Sell') NOT NULL DEFAULT 'Buy',
  entry_mode ENUM('price', 'manual') NOT NULL DEFAULT 'price',
  entry_price DECIMAL(18, 6) DEFAULT NULL,
  sl_price DECIMAL(18, 6) DEFAULT NULL,
  tp_price DECIMAL(18, 6) DEFAULT NULL,
  risk_usd DECIMAL(12, 2) NOT NULL DEFAULT 100.00,
  manual_rr DECIMAL(8, 2) DEFAULT NULL COMMENT 'Opsional saat entry_mode = manual',
  manual_pnl_abs DECIMAL(12, 2) DEFAULT NULL COMMENT 'Nominal absolut USD saat entry_mode = manual',
  status ENUM('Win', 'Lose') NOT NULL DEFAULT 'Win' COMMENT 'Win = kena TP, Lose = kena SL',
  notes TEXT DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_trades_date_time (trade_date DESC, trade_time DESC),
  KEY idx_trades_instrument (instrument),
  KEY idx_trades_timeframe (timeframe),
  KEY idx_trades_session (session),
  KEY idx_trades_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Status kepatuhan aturan tipe checklist per trade
CREATE TABLE IF NOT EXISTS trade_rule_checks (
  trade_id BIGINT UNSIGNED NOT NULL,
  rule_id BIGINT UNSIGNED NOT NULL,
  is_met TINYINT(1) NOT NULL DEFAULT 0,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (trade_id, rule_id),
  CONSTRAINT fk_trc_trade FOREIGN KEY (trade_id) REFERENCES trades(id) ON DELETE CASCADE,
  CONSTRAINT fk_trc_rule FOREIGN KEY (rule_id) REFERENCES rules(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Arsip gambar bukti transaksi (maks 4 gambar per trade)
CREATE TABLE IF NOT EXISTS trade_proofs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  trade_id BIGINT UNSIGNED NOT NULL,
  file_name VARCHAR(120) NOT NULL COMMENT 'Nama file acak UUID.jpg di folder storage',
  mime_type VARCHAR(40) NOT NULL DEFAULT 'image/jpeg',
  caption VARCHAR(120) DEFAULT NULL,
  size_kb INT UNSIGNED NOT NULL DEFAULT 0,
  sort_order TINYINT UNSIGNED NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_proofs_trade (trade_id, sort_order),
  CONSTRAINT fk_proofs_trade FOREIGN KEY (trade_id) REFERENCES trades(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;
```

### 3.3 Aturan Integritas & Seed Awal
- **Kode aturan (`rules.code`):** Dibangkitkan otomatis di server dengan format `R-XX` berdasarkan angka tertinggi yang pernah ada + 1 (contoh: `R-01`, `R-02`, ..., `R-10`).
- **Penghapusan trade:** Saat sebuah baris di `trades` dihapus, backend **wajib** menghapus file fisik gambar terkait di `STORAGE_PROOF_PATH` sebelum/sesudah `DELETE` DB agar penyimpanan Hostinger tidak dipenuhi file yatim (*orphan files*).
- **Batas gambar:** Validasi di server agar setiap `trade_id` maksimal memiliki **4 baris** di `trade_proofs`.

---

## 4. Aturan Bisnis & Mesin Kalkulasi

Semua kalkulasi berikut harus konsisten antara frontend (untuk pratinjau langsung di modal) dan backend (jika diperlukan untuk agregasi atau validasi).

### 4.1 Format Harga & Jarak Instrumen
- Pair mengandung `JPY` $\rightarrow$ 3 angka desimal; jarak dalam pip $= |\Delta P| \times 100$.
- Pair Forex utama (`EUR`, `GBP`, `AUD`, `NZD`, `CHF`, `CAD`, bukan logam/indeks/kripto) $\rightarrow$ 5 angka desimal; jarak dalam pip $= |\Delta P| \times 10000$.
- Lainnya (`XAUUSD`, `NAS100`, `BTCUSD`, dll.) $\rightarrow$ 2 angka desimal; jarak dalam poin (`pt`) $= |\Delta P|$.

### 4.2 Kalkulasi Per Trade
Misalkan $R_{\text{risk}} = |\text{risk\_usd}|$:

1. **Mode Harga (`entry_mode = 'price'`):**
   - Jarak SL: $d_{\text{SL}} = |P_{\text{entry}} - P_{\text{SL}}|$
   - Jarak TP: $d_{\text{TP}} = |P_{\text{TP}} - P_{\text{entry}}|$
   - Rasio RR aktual (jika $d_{\text{SL}} > 0$):
     $$\text{RR} = \frac{d_{\text{TP}}}{d_{\text{SL}}}$$
   - Harga keluar: $P_{\text{exit}} = P_{\text{TP}}$ jika `Win`, atau $P_{\text{SL}}$ jika `Lose`.
   - PnL USD & Realized R:
     - Jika `status = 'Win'`: $\text{PnL} = R_{\text{risk}} \times \text{RR}$, dan $R_{\text{real}} = +\text{RR}$.
     - Jika `status = 'Lose'`: $\text{PnL} = -R_{\text{risk}}$, dan $R_{\text{real}} = -1.00$.
   - **Deteksi arah otomatis di form:** Jika $P_{\text{TP}} > P_{\text{entry}}$ dan $P_{\text{SL}} < P_{\text{entry}}$ $\rightarrow$ sarankan `Buy`. Jika $P_{\text{TP}} < P_{\text{entry}}$ dan $P_{\text{SL}} > P_{\text{entry}}$ $\rightarrow$ sarankan `Sell`. Tampilkan peringatan ringan jika tidak cocok dengan pilihan arah.

2. **Mode RR Manual / Fleksibel (`entry_mode = 'manual'`):**
   - Pengguna cukup mengisi nominal hasil USD (`manual_pnl_abs`), risiko awal (`risk_usd`), dan opsional `manual_rr`.
   - Jika `manual_rr` kosong namun `manual_pnl_abs` dan $R_{\text{risk}} > 0$ terisi, maka $\text{RR} = \frac{\text{manual\_pnl\_abs}}{R_{\text{risk}}}$.
   - Jika `status = 'Win'`: $\text{PnL} = +\text{manual\_pnl\_abs}$ (atau $R_{\text{risk}} \times \text{RR}$).
   - Jika `status = 'Lose'`: $\text{PnL} = -\text{manual\_pnl\_abs}$ (atau $-R_{\text{risk}}$).

### 4.3 Kalkulasi Statistik Agregat
Untuk himpunan $N$ trade yang terfilter:
- **Winrate:** $\text{WR} = \frac{N_{\text{win}}}{N} \times 100\%$
- **Laba bersih USD:** $\sum \text{PnL}_i$
- **Total R:** $\sum R_{\text{real}, i}$
- **Ekspektansi USD / R:** $E_{\text{USD}} = \frac{\sum \text{PnL}_i}{N}$, $E_R = \frac{\sum R_{\text{real}, i}}{N}$
- **Profit Factor:** $\text{PF} = \frac{\sum_{\text{PnL}_i > 0} \text{PnL}_i}{\sum_{\text{PnL}_i < 0} |\text{PnL}_i|}$ (tampilkan `∞` jika total rugi $= 0$ dan total untung $> 0$).
- **Streak terpanjang (`maxW`, `maxL`):** Dihitung berdasarkan urutan kronologis (`trade_date ASC, trade_time ASC`).

### 4.4 Mesin Evaluasi Aturan Kustom (`Backtest`)
1. **Aturan Checklist (`rule_type = 'checklist'`):** Bernilai `true` jika ada entri `is_met = 1` di `trade_rule_checks`.
2. **Aturan Otomatis (`rule_type = 'auto'`):** Dievaluasi langsung terhadap atribut trade:
   - `rr` & `risk`: operator `>=`, `<=`, `>`, `<` (numerik).
   - `timeframe`: operator `=`, `!=`, `>=`, `<=` menggunakan bobot hierarki: `m15 = 1`, `m30 = 2`, `H1 = 3`, `H4 = 4`, `D = 5`, `W = 6`. (Contoh: `timeframe >= H1` meloloskan `H1`, `H4`, `D`, `W`).
   - `instrument`, `session`, `direction`, `mode`, `proof` (`Ada bukti` / `Tanpa bukti`), `day` (`Minggu`..`Sabtu`): operator `=`, `!=`.
3. **Logika Filter Simulasi:**
   - `AND`: Trade lolos jika memenuhi **semua** aturan yang memiliki `filter_active = 1`.
   - `OR`: Trade lolos jika memenuhi **minimal satu** aturan yang memiliki `filter_active = 1`.
   - Jika tidak ada aturan aktif, semua trade lolos.
4. **Matriks Dampak Aturan:** Untuk setiap aturan, pisahkan trade menjadi kelompok *Terpenuhi* vs *Tidak Terpenuhi*, lalu hitung selisih winrate:
   $$\Delta \text{WR} = \text{WR}_{\text{terpenuhi}} - \text{WR}_{\text{tidak terpenuhi}}$$
   Urutkan tabel dari $\Delta \text{WR}$ tertinggi ke terendah.

---

## 5. Spesifikasi REST API & Keamanan

Semua endpoint selain `/api/auth/status`, `/api/auth/setup`, `/api/auth/login`, dan `/api/auth/reset-vault` **wajib** mengembalikan HTTP `401 Unauthorized` jika sesi cookie tidak valid atau sudah melewati batas `idle_minutes`.

### 5.1 Autentikasi & Keamanan Brankas
| Method | Endpoint | Deskripsi |
| :--- | :--- | :--- |
| `GET` | `/api/auth/status` | Mengembalikan `{ initialized, unlocked, hint, idleMinutes, requireOnReload }`. |
| `POST` | `/api/auth/setup` | Membuat kata sandi pertama kali (min 4 karakter, disimpan dengan `password_hash()` Argon2id/bcrypt) + buat sesi cookie `HttpOnly; SameSite=Strict; Secure`. |
| `POST` | `/api/auth/login` | Verifikasi kata sandi. Terapkan *rate limit* (mis. maks 5 gagal per 5 menit per IP). |
| `POST` | `/api/auth/logout` | Menghapus sesi di `auth_sessions` dan mengosongkan cookie (tombol **Kunci layar**). |
| `PUT` | `/api/auth/password` | Ubah kata sandi (wajib verifikasi sandi lama) & petunjuk sandi. |
| `PATCH` | `/api/auth/settings` | Perbarui `idle_minutes` (`0, 5, 15, 30`) dan `require_on_reload`. |
| `POST` | `/api/auth/reset-vault` | Reset brankas saat lupa sandi (menghapus semua data & file bukti setelah konfirmasi ganda, atau dilindungi kode pemulihan jika diinginkan). |

### 5.2 Trade & Status Cepat
| Method | Endpoint | Deskripsi |
| :--- | :--- | :--- |
| `GET` | `/api/trades` | Mengambil semua trade (atau filter query `?month=2026-12&instrument=...&tf=...`) lengkap dengan peta `rules` checklist dan array metadata `images`. |
| `POST` | `/api/trades` | Membuat trade baru + menyimpan checklist awal di `trade_rule_checks`. |
| `PUT` | `/api/trades/:id` | Memperbarui data lengkap trade & checklist. |
| `PATCH` | `/api/trades/:id/status` | Membalik cepat status `Win` $\leftrightarrow$ `Lose` (tombol `Win · TP` / `Lose · SL`). |
| `PATCH` | `/api/trades/:id/rules/:ruleId` | Toggle kepatuhan satu aturan `checklist` langsung dari tabel Backtest / Inspektur. |
| `DELETE` | `/api/trades/:id` | Menghapus trade, relasi DB, dan seluruh file fisik bukti gambarnya. |

### 5.3 Aturan Kustom
| Method | Endpoint | Deskripsi |
| :--- | :--- | :--- |
| `GET` | `/api/rules` | Mengambil seluruh daftar aturan berurutan. |
| `POST` | `/api/rules` | Membuat aturan baru (`checklist` atau `auto`), server menghasilkan `code` otomatis (`R-XX`). |
| `PATCH` | `/api/rules/:id` | Mengubah `filter_active` (untuk simulasi backtest) atau mengubah nama/kondisi. |
| `POST` | `/api/rules/reset-filters` | Menonaktifkan semua `filter_active = 0` sekaligus. |
| `DELETE` | `/api/rules/:id` | Menghapus aturan beserta `trade_rule_checks` terkait (`CASCADE`). |

### 5.4 Bukti Gambar & Cadangan Data
| Method | Endpoint | Deskripsi |
| :--- | :--- | :--- |
| `POST` | `/api/trades/:id/proofs` | `multipart/form-data` unggah 1–4 gambar bukti + `caption`. Validasi maks 4 gambar/trade. |
| `GET` | `/api/proofs/:id` | Mengalirkan file gambar biner dari `STORAGE_PROOF_PATH` **hanya jika sesi valid** (`Cache-Control: private, max-age=3600`). |
| `PATCH` | `/api/proofs/:id` | Mengubah teks `caption` gambar. |
| `DELETE` | `/api/proofs/:id` | Menghapus baris DB dan file fisik gambar. |
| `GET` | `/api/backup/export` | Mengunduh snapshot JSON lengkap (rules, trades, checks, dan opsi base64 proofs). |
| `POST` | `/api/backup/import` | Memulihkan data dari file JSON cadangan dalam satu transaksi MySQL (`BEGIN ... COMMIT`). |

---

## 6. Spesifikasi UI/UX & Sistem Desain (Unslop)

### 6.1 Token Warna (Palet Buku Kas Hangat)
Diturunkan dari palet inti `#1F3123`, `#BE6C11`, `#CFAC7F`, `#F0DFC1`:

| Peran | Token CSS | Nilai Hex / RGBA | Penggunaan |
| :--- | :--- | :--- | :--- |
| Kanvas utama | `--bg-canvas` | `#F6F0E4` | Latar belakang halaman utama & layar kunci |
| Sidebar | `--bg-sidebar` | `#EFE2CA` | Navigasi kiri (`240px`) & header mobile |
| Permukaan kartu | `--bg-surface` | `#FCF9F2` | Kartu metrik, panel kalender, tabel, modal |
| Permukaan isian | `--bg-raised` | `#F3EAD9` | Kotak harga, kolom mingguan, kontrol segmen |
| Garis batas tipis | `--border-hairline` | `rgba(31, 49, 35, 0.10)` | Border semua kartu, tabel, input |
| Garis pasir hangat | `--border-sand` | `#CFAC7F` | Dropzone, form inline, pemisah kolom minggu |
| Tinta utama | `--text-primary` | `#1F3123` | Judul, angka utama, teks primer |
| Tinta sekunder | `--text-secondary` | `#4B5B4E` | Label, ikon, metadata |
| Tinta redup | `--text-muted` | `#647267` | Caption, placeholder, aturan tidak terpenuhi |
| Tombol primer | `--btn-primary-bg` | `#1F3123` (teks `#F0DFC1`) | Aksi utama (*Catat trade*, *Simpan*, *Buka akses*) |
| Aksen tembaga | `--accent` / `--accent-ink` | `#BE6C11` / `#9A550A` | Focus ring, tanggal terpilih, tab aktif, titik bukti, filter aktif |
| Semantik Win | `--win` / `--win-tint` | `#276342` / `rgba(39, 99, 66, 0.09)` | Laba, status `Win · TP`, aturan terpenuhi |
| Semantik Lose | `--lose` / `--lose-tint` | `#A53F35` / `rgba(165, 63, 53, 0.09)` | Rugi, status `Lose · SL`, aksi hapus |
| Panggung Lightbox | — | `rgba(20, 31, 22, 0.96)` | Latar gelap khusus penampil gambar agar bebas silau |

### 6.2 Tipografi & Grid Spasi
- **Font Antarmuka:** `IBM Plex Sans` (weight `400`, `500`, maks `600` untuk judul merek). Tidak memakai weight `700–900` atau huruf miring (*italic*).
- **Font Angka & Kode:** `IBM Plex Mono` wajib dengan `font-variant-numeric: tabular-nums` pada seluruh angka harga, PnL, RR, tanggal, persentase, dan kode aturan (`R-01`).
- **Kapitalisasi:** *Sentence case* di seluruh UI (tidak ada label ALL CAPS dengan tracking lebar).
- **Grid & Radius:** Semua margin/padding kelipatan `4px`. Radius bersarang: Panel `14px`, Kartu `12px`, Kontrol/Input/Tombol `8px`, Chip/Badge `6px`.

### 6.3 Rincian Layar & Komponen

1. **Layar Kunci (`Lock Gate`):**
   - Saat belum terautentikasi, `#app-shell` tidak dirender (atau disembunyikan total) dan tidak melakukan fetch data jurnal.
   - Kartu terpusat lebar maks `384px` dengan aksen garis atas `3px solid #1F3123`.
   - Mode pertama kali: Input kata sandi baru, konfirmasi, petunjuk opsional.
   - Mode terkunci: Input sandi + tombol mata (*toggle visibility*), tampilan petunjuk, serta konfirmasi reset brankas.

2. **Navigasi & Shell Utama:**
   - Sidebar kiri tetap `240px` (`position: sticky`, drawer slide-in pada layar `< 960px`).
   - Isi sidebar: Logo & judul **Lembar**, satu tombol utama **Catat trade**, 3 menu utama (**Kalender**, **Backtest aturan** + angka jumlah aturan, **Buku jurnal**), ringkasan **Saldo buku** (Total PnL, jumlah trade, Winrate), serta menu **Keamanan & data** dan **Kunci layar**.
   - **Pintasan keyboard aktif diam-diam (tanpa badge bising di sidebar):** `1` (Kalender), `2` (Backtest), `3` (Buku jurnal), `N` (Catat trade), `L` (Kunci layar), `/` (Fokus pencarian di Buku jurnal), `Esc` (Tutup modal/lightbox).

3. **Halaman 1 — Kalender:**
   - **Header:** Judul bulan & tahun, navigasi bulan (`<`, bulan berjalan, `>`), filter **Semua instrumen**, filter **Semua TF** (`W`..`m15`), toggle segmen `USD | R`.
   - **Baris Metrik (4 kartu):** Laba bersih, Winrate, Rasio RR rata-rata (+ ekspektansi), Profit factor (+ streak).
   - **Layout 8:4 (`split-12`):**
     - **Kiri (Matriks 8 Kolom):** `Sen` s.d. `Min` + kolom `Minggu` (agregasi mingguan `M1`..`M5` berlatar `--bg-raised`). Setiap sel tanggal menampilkan nomor tanggal, titik aksen tembaga jika ada bukti gambar, ringkasan `xW·yL`, dan nilai bersih dengan border kiri hijau/merah tipis.
     - **Kanan (Detail Hari):** Daftar trade pada tanggal terpilih dipisahkan garis tipis (*hairline*, tanpa kartu bersarang berlebihan). Setiap item menampilkan instrumen, arah, badge TF, tombol flip `Win · TP` / `Lose · SL`, blok harga `SL | Entry | TP`, thumbnail bukti gambar (klik buka Lightbox), chip aturan, catatan, tombol `Ubah` / `Hapus`, dan tombol **Tambah trade pada tanggal ini**.

4. **Halaman 2 — Backtest Aturan (Tanpa Grafik):**
   - **Header:** Judul halaman, filter Instrumen & Sesi, tombol **Tambah aturan**.
   - **Baris Metrik Komparasi (5 kartu):** Sampel lolos (`x / total`), Winrate, Laba bersih USD, Ekspektansi, dan Streak terpanjang—masing-masing disertai pembanding populasi keseluruhan.
   - **Layout Kiri `312px` + Kanan Fleksibel:**
     - **Kiri (Panel Aturan Kustom):** Toggle logika `Semua (AND)` / `Salah satu (OR)`, tombol `Reset filter`, form inline tambah aturan (`Checklist bebas` atau `Kondisi otomatis`), serta daftar kartu aturan dengan checkbox filter, persentase kecocokan, dan tombol hapus 2-langkah.
     - **Kanan (3 Sub-tab Analitik):**
       1. *Sampel trade:* Tabel penuh; baris yang tidak lolos filter diredupkan (`opacity: 0.36`). Chip aturan `checklist` dapat diklik langsung di dalam tabel untuk memperbarui kepatuhan & menghitung ulang statistik seketika.
       2. *Matriks dampak aturan:* Perbandingan WR Terpenuhi vs WR Tidak Terpenuhi, Selisih Dampak ($\Delta\text{WR}$), Ekspektansi, dan Net PnL.
       3. *Ringkasan sesi, arah & TF:* Tiga tabel agregasi terstruktur berdasarkan Sesi (`Asia`, `London`, `New York`), Arah (`Buy`, `Sell`), dan Time frame (`W` ke `m15`).

5. **Halaman 3 — Buku Jurnal:**
   - **Filter Bar:** Kolom pencarian teks (mencari instrumen, TF, catatan, kode aturan), filter Status, Instrumen, Time frame, Status bukti (`Ada bukti`/`Tanpa bukti`), dan Aturan.
   - **Layout 8:4:** Tabel master di kiri (klik baris untuk memilih) dan **Panel Inspektur** di kanan yang menampilkan tombol cepat `Win · TP` / `Lose · SL`, rincian harga & jarak pip/poin, galeri bukti gambar + unggah/hapus langsung, daftar aturan interaktif, catatan evaluasi, dan aksi Ubah/Hapus.

6. **Modal Catat / Ubah Trade:**
   - Input: Tanggal, Waktu, Sesi, Instrumen (dengan datalist), Arah, kontrol 6-segmen **Time frame (`W | D | H4 | H1 | m30 | m15`)**, pemilih mode **Harga Entry, SL, TP** vs **RR Manual / Fleksibel**.
   - Panel pratinjau kalkulasi *real-time* (jarak SL/TP, RR aktual, proyeksi Win USD/R dan Lose USD/R).
   - Pemilih status biner `Win · TP` / `Lose · SL`.
   - Area unggah **Bukti transaksi** (klik pilih file, *drag-and-drop*, dan **tempel clipboard `Ctrl+V`**), pratinjau grid 2 kolom, input label singkat per gambar, maks 4 gambar.
   - Chip kepatuhan aturan (checklist dapat diklik, aturan otomatis ikut terevaluasi langsung saat mengetik) & catatan evaluasi.

7. **Lightbox Fullscreen & Modal Keamanan:**
   - **Lightbox:** Latar `#141F16`, header menampilkan instrumen/arah/TF/tanggal/status/harga, tombol Unduh & Tutup (`Esc`), navigasi panah kiri/kanan, dan footer caption + penghitung `1 / N`.
   - **Modal Keamanan & Data:** Form ubah sandi, pengaturan kunci idle (`Nonaktif`, `5`, `15`, `30 menit`), toggle minta sandi setiap muat ulang, serta tombol **Ekspor JSON** dan **Impor JSON**.

---

## 7. Panduan Eksekusi Bertahap untuk Agent (Milestones)

Agent disarankan membangun aplikasi dalam 5 tahap berurutan berikut:

1. **Tahap 1 — Fondasi Database & Konfigurasi Hostinger:**
   - Buat skrip migrasi SQL (`database/schema.sql`) sesuai Bagian 3.2 dan skrip koneksi PDO/MySQL2 berbasis `.env`.
   - Siapkan struktur folder `storage/proofs/` yang terblokir dari akses publik langsung.
2. **Tahap 2 — Sistem Autentikasi & Proteksi Sesi:**
   - Implementasikan seluruh endpoint `/api/auth/*`, hashing Argon2id/bcrypt, cookie `HttpOnly`, *rate limiting* login, dan validasi idle timeout di middleware server.
3. **Tahap 3 — REST API Inti (Trades, Rules, Proofs, Backup):**
   - Implementasikan CRUD `trades`, flip status cepat, toggle `trade_rule_checks`, CRUD `rules` dengan auto-kode `R-XX`, unggah + streaming terautentikasi `/api/proofs/:id`, serta ekspor/impor JSON dalam transaksi database.
4. **Tahap 4 — Frontend & Sistem Desain Unslop:**
   - Implementasikan seluruh token CSS Unslop (Bagian 6.1–6.2), Layar Kunci, Sidebar, 3 tampilan utama (**Kalender**, **Backtest aturan**, **Buku jurnal**), Modal Trade (dengan `Ctrl+V` paste & kompresi canvas), Lightbox, dan Modal Keamanan.
   - Integrasikan seluruh aksi ke REST API dengan *optimistic/clean state refresh* dan notifikasi toast tenang.
5. **Tahap 5 — Verifikasi Kualitas & Deployment Hostinger:**
   - **Checklist QA wajib lolos:**
     - [ ] Mengakses `/api/trades` atau `/api/proofs/1` tanpa login mengembalikan `401`.
     - [ ] Membalik status `Win · TP` $\leftrightarrow$ `Lose · SL` memperbarui PnL, kalender, winrate, dan tersimpan permanen di MySQL.
     - [ ] Menambah aturan `auto` (mis. `Time frame >= H1` atau `Rasio RR >= 1.50`) dan `checklist` memfilter sampel dengan benar pada logika `AND` maupun `OR`.
     - [ ] Unggah gambar (termasuk `Ctrl+V`), buka Lightbox, hapus trade ikut menghapus file fisik di `storage/proofs/`.
     - [ ] Tidak ada grafik, emoji, gradasi warna, atau angka yang tidak rata (`tabular-nums` aktif di semua tabel & kartu).
     - [ ] Aplikasi berjalan mulus di PHP/Node + MySQL Hostinger melalui HTTPS dengan `.htaccess` aktif.