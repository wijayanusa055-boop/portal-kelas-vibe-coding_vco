# PRD — Portal Belajar Vibe Coding (Google Apps Script)

**Versi:** 1.3
**Tanggal:** 10 Desember 2026
**Status:** Terimplementasi & teroptimasi — selaras dengan kode aplikasi terkini (`Kode.gs`, `Index.html`, `Stylesheet.html`, `JavaScript.html`)
**Nama aplikasi:** Portal Belajar Vibe Coding — portal kursus mandiri untuk belajar membuat aplikasi, landing page, website, dan konten video.
**Stack:** Google Apps Script (`HtmlService` SPA · Scale Turbo + Instant UX) + Google Sheets (11 sheet) + Google Drive (berkas & QRIS) + Google OAuth 2.0 (server-side redirect + HMAC stateless) + Fonnte WhatsApp API + `MailApp`

### Riwayat Perubahan Dokumen

| Versi | Tanggal | Ringkasan Perubahan |
| --- | --- | --- |
| 1.0 | 8 Des 2026 | Draft awal PRD MVP (GIS login, 10 sheet, QRIS statis via URL Drive, email saja). |
| 1.1 | 9 Des 2026 | Migrasi login ke OAuth 2.0 server-side redirect (`doGet`) bebas blokir iframe; perbaikan gambar QRIS via `DriveApp` base64 ber-cache `CacheX` + parser tautan Drive + `diagnosaQris()`; mode gelap. |
| 1.2 | 9 Des 2026 | Konfirmasi pembayaran otomatis lewat WhatsApp **Fonnte** saat disetujui/ditolak (penerbitan otomatis Kode Redeem 8 karakter + link grup WA + link login portal), input `NoWA`, sheet `AntrianNotif` dengan retry, panel admin pengaturan WA & kirim ulang WA, proteksi token di Script Properties. |
| 1.3 | 10 Des 2026 | Pembaruan UI (sidebar kiri persisten `248px` + off-canvas drawer mobile, drawer samping periksa bukti, panel Klaim Kode sejajar kanan atas judul **Jalur Belajar**) dan **optimasi performa GAS Scale Turbo + GAS Instant UX** (memo eksekusi + `CacheX` berversi 9 tabel, HMAC stateless + revocation blacklist, payload komposit `muatAwal`/`detailJalur`/`adminBootVerifikasi`, batch contiguous write, antrean WA+Email non-blocking + Cache Lease + auto-drain, boot instan `localStorage`, SWR, deduplikasi RPC in-flight, Optimistic UI + rollback, filter lokal 0 RPC, `setupScaleTurbo()`). |

---

## 1. Ringkasan Eksekutif

Portal kelas online untuk publik yang ingin belajar membangun aplikasi (Google Apps Script), landing page, website, dan konten video kreator. Peserta masuk dengan akun Google (OAuth 2.0 server-side redirect), membeli akses lewat **QRIS statis dengan unggah bukti & nomor WhatsApp** atau langsung mengklaim **kode redeem 8 karakter**. Saat admin menyetujui pembayaran, sistem otomatis menerbitkan **kode redeem unik 8 karakter** dan mengirim konfirmasi melalui **WhatsApp (Fonnte API)** serta **Email** yang berisi kode redeem, tautan bergabung Grup WhatsApp kelas, dan tautan login portal belajar.

Tidak ada peran orang tua dan tidak ada struktur kelas per angkatan. Produk ini kursus umum: **satu akun peserta memiliki satu atau beberapa "Jalur Belajar"**, dan hak akses dihitung dari kepemilikan jalur tersebut.

| Aspek | Keputusan & Implementasi Terkini |
| --- | --- |
| Target pengguna | 100–1000+ akun terdaftar, siap skala 500+ peserta aktif bersamaan |
| Peran | `PESERTA`, `INSTRUKTUR`, `ADMIN` |
| Backend | Google Sheets (**11 sheet**: 10 sheet data/operasional + 1 sheet `Pengaturan`) + memo eksekusi + `CacheX` berversi 9 tabel (**0 baca Sheets saat cache hangat**) |
| Autentikasi | Google OAuth 2.0 Server-Side Redirect (`doGet` + `oauth2.googleapis.com/token`) + **HMAC-SHA256 stateless** (tahan cache eviction) + blacklist logout (`rev_<sig>`) |
| Video & Berkas | YouTube Unlisted (`/embed/<ID>?rel=0`) + Google Drive (`/preview` & unduh PDF) |
| Pembayaran QRIS | QRIS statis (server `DriveApp` → base64 ber-cache `CacheX` + `sessionStorage` `vbc_qr_v1` + fallback `lh3`/thumbnail) → verifikasi manual admin |
| Konfirmasi & Aktivasi | Persetujuan admin menerbitkan **Kode Redeem 8 karakter** otomatis + antre **WhatsApp (Fonnte)** & **Email** non-blocking (auto-drain latar belakang) berisi kode redeem, link grup WA, dan link login portal |
| Akses materi | Berbasis email + `JalurID` di sheet `Akses` (terbuka via klaim kode redeem atau akses manual admin), tanpa batas penonton bersamaan |
| Notifikasi | Antrean terpadu non-blocking `AntrianNotif` (**WA Fonnte + Email `MailApp`**) dengan **Cache Lease** (`lease_notif_drain`), batch write, auto-drain klien (`drainAntrianNotif`), & trigger 1 menit |
| Platform & UI | Web SPA 4 file modular (**Scale Turbo + Instant UX**), sidebar kiri persisten, drawer bukti, mode terang & gelap, boot 0 ms (`localStorage`), SWR, Optimistic UI, & filter lokal 0 RPC |

**Yang sengaja belum dibangun di fase 1:** pembayaran otomatis via payment gateway (QRIS dinamis/webhook), blast WA massal & CRM kontak penuh, kuis/ujian, sertifikat PDF ber-QR, diskusi/komentar per materi, aplikasi mobile native, multi-bahasa.

---

## 2. Tujuan Produk & Nilai Bisnis

### 2.1 Tujuan

1. **Menjual akses belajar tanpa biaya server hosting.** Semua berjalan di ekosistem Google Workspace + Fonnte untuk pengiriman WhatsApp transaksional.
2. **Memangkas friksi pembelian & onboarding.** Login 1 klik dengan Google, scan QRIS yang tampil andal di semua browser/iframe, unggah bukti + nomor WA, lalu peserta langsung menerima kode redeem, link grup WA, dan link login di WhatsApp.
3. **Membuka materi tanpa rasa "dikunci".** Setelah kode redeem diklaim, peserta bebas membuka seluruh materi jalurnya kapan saja dari perangkat apa pun.
4. **Menjaga beban operasional admin tetap rendah.** Verifikasi pembayaran 1 klik langsung menerbitkan kode & mengirim WA otomatis, dilengkapi tombol kirim ulang WA, uji coba Fonnte, dan generate kode redeem per batch.

### 2.2 Metrik keberhasilan (90 hari pertama)

| Metrik | Target awal |
| --- | --- |
| Rasio kode redeem berhasil diklaim dari yang diterbitkan | ≥ 70% |
| Waktu rata-rata verifikasi bukti QRIS | < 6 jam kerja |
| Tingkat keberhasilan pengiriman konfirmasi WA Fonnte | ≥ 98% |
| Peserta yang membuka ≥ 1 materi dalam 7 hari setelah klaim | ≥ 80% |
| Penyelesaian jalur (semua materi selesai) | ≥ 25% |
| Keluhan "gambar QRIS / video tidak muncul" | < 2% dari peserta aktif |

### 2.3 Prinsip produk

- **Akses adalah data, bukan kunci teknis.** Link materi bukan rahasia; backend yang memutuskan siapa boleh melihat materi apa.
- **Jujur soal batas.** QRIS statis tidak memiliki konfirmasi otomatis; UI menyatakan status `Menunggu`, `Terverifikasi`, atau `Ditolak` secara transparan.
- **Rahasia hanya di Script Properties.** `GOOGLE_CLIENT_SECRET`, `FONNTE_TOKEN`, dan `SESSION_SECRET` tidak pernah disimpan polos di sheet, kode frontend, atau log.
- **Mobile dulu.** Mayoritas peserta mengakses dari tautan media sosial / WhatsApp di ponsel.

---

## 3. Pengguna Target & Matriks Hak Akses (RBAC)

### 3.1 Persona

| Persona | Konteks | Yang dia butuhkan |
| --- | --- | --- |
| **Calon peserta** | Datang dari Instagram/TikTok/WA, masuk via Google | Lihat jalur & harga, bayar QRIS, terima kode redeem & link grup WA langsung di WhatsApp |
| **Peserta** | Sudah punya akses 1–2 jalur, belajar malam hari dari HP | Lanjut belajar cepat, progres terlihat, kode redeem juga tersimpan di riwayat pembayaran |
| **Instruktur** | Pembuat materi, bukan pemilik bisnis | Tambah/ubah materi & pengumuman tanpa menyentuh data pembayaran atau token WA |
| **Admin** | Pemilik kelas / operator | Verifikasi pembayaran (otomatis terbit kode & kirim WA), kelola pengaturan Fonnte, generate kode, kelola pengguna & konten |

### 3.2 Matriks hak akses

| Fitur | Publik (Belum Login) | Peserta | Instruktur | Admin |
| --- | :---: | :---: | :---: | :---: |
| Halaman login Google & bantuan diagnostik | ✔ | — | — | — |
| Katalog jalur & beranda | ✖ (via login) | ✔ | ✔ | ✔ |
| Klaim kode redeem 8 karakter | ✖ | ✔ | ✔ | ✔ |
| Halaman Pembayaran QRIS & unggah bukti (+ No. WA) | ✖ | ✔ | ✔ | ✔ |
| Lihat riwayat pembayaran & salin kode redeem sendiri | ✖ | ✔ | ✔ | ✔ |
| Buka isi materi (video/PDF) & tandai selesai | ✖ | ✔ (jalur dimiliki) | ✔ (semua) | ✔ (semua) |
| Lihat pengumuman | ✖ | ✔ | ✔ | ✔ |
| Kelola materi, jalur & pengumuman | ✖ | ✖ | ✔ | ✔ |
| Lihat daftar pengguna | ✖ | ✖ | ✔ | ✔ |
| Verifikasi/tolak pembayaran & kirim ulang WA | ✖ | ✖ | ✖ | ✔ |
| Pengaturan WA Fonnte (token, link grup, uji kirim) | ✖ | ✖ | ✖ | ✔ |
| Generate & batalkan kode redeem | ✖ | ✖ | ✖ | ✔ |
| Ubah peran/status pengguna & tambah akses manual | ✖ | ✖ | ✖ | ✔ |

**Aturan otorisasi:** setiap fungsi server sensitif memanggil `wajibSesi_(token)` atau `wajibPeran_(token, ['ADMIN'])` di baris pertama. Frontend hanya menyembunyikan menu; backend tetap menolak akses tanpa izin.

---

## 4. Arsitektur Data & Integrasi Google Workspace

### 4.1 Alur sistem

```
Browser (HP / Desktop — Instant UX)
  ├─ Boot 0 ms (localStorage vbc_boot_v1) + QR Cache (sessionStorage vbc_qr_v1)
  ├─ SWR + Deduplikasi RPC In-Flight + Optimistic UI + Filter Lokal 0 RPC
  ├─ OAuth 2.0 Redirect (target="_top") ──► accounts.google.com ──► doGet(?code&state)
  └─ google.script.run (+ auto-drain) ───► GAS Web App (Execute as: Me — Scale Turbo)
                                              ├─ HMAC-SHA256 Stateless + Revocation Blacklist (rev_<sig>)
                                              ├─ Memo Eksekusi (_DB_MEMO, _PROP_MEMO, _TABEL_MEMO)
                                              ├─ CacheX Berversi (9 tabel + katalog + QRIS + bukti_v1_*)
                                              ├─ Script Properties (Secret OAuth, Token Fonnte, Session Secret, ID)
                                              ├─ Google Sheets  : 11 sheet (batch contiguous perbaruiBanyakBaris_)
                                              ├─ Google Drive   : QRIS (base64), bukti bayar (base64), PDF
                                              ├─ YouTube        : embed video unlisted
                                              └─ AntrianNotif (Cache Lease 55 dtk, 0 I/O dalam LockService)
                                                    ├─ Fonnte API : POST https://api.fonnte.com/send (WA)
                                                    └─ MailApp    : email transaksional
```

### 4.2 File proyek (4 file modular)

| File lokal | Nama di Apps Script | Isi |
| --- | --- | --- |
| `Kode.gs` | `Kode` (Script) | `doGet`, auto-setup, memo eksekusi & `CacheX` berversi 9 tabel, `perbaruiBanyakBaris_`, OAuth 2.0 + HMAC stateless, QRIS base64 resolver, antrean terpadu WA+Email + Cache Lease, endpoint komposit (`muatAwal`, `detailJalur`, `adminBootVerifikasi`), `setupScaleTurbo()`, `warmupCache()`, `bersihkanSemuaCache()`, fungsi diagnosa |
| `Index.html` | `Index` (HTML) | Shell SPA dengan **sidebar kiri persisten** + off-canvas drawer mobile, Google Fonts, sprite ikon SVG garis (tanpa emoji), header Jalur Belajar + panel Klaim Kode sejajar kanan atas, drawer samping periksa bukti (`#modal-bukti`), seluruh section peserta & admin |
| `Stylesheet.html` | `Stylesheet` (HTML) | Design token CSS murni (`DESIGN.md`), mode terang & gelap (`[data-theme="dark"]`), tata letak sidebar kiri `248px`, drawer bukti, header Jalur Belajar + frame Klaim Kode kompak, komponen kartu/tabel/form/panel WA, responsif mobile-first |
| `JavaScript.html` | `JavaScript` (HTML) | Router SPA, `panggil()` dengan `opts.silent` + deduplikasi RPC in-flight + auto-drain `drainAntrianNotif()`, boot snapshot `localStorage` (`vbc_boot_v1`), SWR, pindah materi 0 RPC, Optimistic UI + rollback, filter lokal 0 RPC, cache QRIS `sessionStorage` & cache pratinjau bukti |

### 4.3 Skema Google Sheets (11 Sheet)

Gaya penulisan: baris 1 = header (auto-sinkronisasi kolom baru via `pastikanHeaderSheet_` tanpa merusak data lama), tipe data konsisten, ID memakai prefix + acak UUID (bukan nomor baris).

#### 1. `Pengguna` (`PGN`)
| Kolom | Tipe | Catatan |
| --- | --- | --- |
| PenggunaID | teks | `PGN-xxxxxxxx` |
| Email | teks | kunci unik, huruf kecil semua |
| Nama | teks | dari profil Google saat login |
| FotoURL | teks | opsional, dari profil Google |
| Peran | pilihan | `PESERTA` / `INSTRUKTUR` / `ADMIN` |
| Status | pilihan | `Aktif` / `Nonaktif` |
| NoWA | teks | format `08xxx` (disimpan dengan prefiks teks agar angka `0` tidak hilang; terisi otomatis saat kirim bukti) |
| OptInWA | pilihan | `YA` / `TIDAK` (otomatis `YA` saat peserta mengisi No. WA pada pembayaran) |
| TerdaftarPada | ISO datetime | otomatis |
| TerakhirLogin | ISO datetime | diperbarui setiap login |
| Catatan | teks | internal admin |

#### 2. `Jalur` (`JLR`)
| Kolom | Tipe | Catatan |
| --- | --- | --- |
| JalurID | teks | `JLR-xxxxxxxx` |
| Nama | teks | mis. "Apps Script: Bikin Aplikasi Pertama" |
| Slug | teks | unik |
| DeskripsiSingkat | teks | ringkasan pada kartu jalur |
| Deskripsi | teks panjang | keterangan lengkap |
| Harga | angka | rupiah, tanpa desimal |
| DurasiMenit | angka | total estimasi belajar |
| Level | pilihan | `Pemula` / `Menengah` / `Lanjutan` |
| ThumbnailURL | teks | opsional |
| Urutan | angka | urutan tampil |
| Aktif | pilihan | `YA` / `TIDAK` |

#### 3. `Materi` (`MTR`)
| Kolom | Tipe | Catatan |
| --- | --- | --- |
| MateriID | teks | `MTR-xxxxxxxx` |
| JalurID | teks | relasi ke `Jalur` |
| Judul | teks | mis. "Modul 3 — Membaca dan Menulis Spreadsheet" |
| Tipe | pilihan | `Video` / `PDF` / `Teks` |
| Provider | pilihan | `YouTube` / `Drive` |
| SumberID | teks | YouTube video ID (ekstrak otomatis dari URL) atau Drive File ID |
| DurasiMenit | angka | durasi modul |
| Urutan | angka | urutan dalam jalur (otomatis jika dikosongkan) |
| Deskripsi | teks | 1–3 kalimat |
| Aktif | pilihan | `YA` / `TIDAK` |

**Aturan embed:** `Provider=YouTube` → `https://www.youtube.com/embed/<SumberID>?rel=0`; `Provider=Drive` → `https://drive.google.com/file/d/<SumberID>/preview`. URL dirakit di server hanya setelah hak akses diperiksa.

#### 4. `Akses` (`AKS`)
| Kolom | Tipe | Catatan |
| --- | --- | --- |
| AksesID | teks | `AKS-xxxxxxxx` |
| Email | teks | pemilik akses |
| JalurID | teks | jalur yang dibuka |
| Sumber | pilihan | `Redeem` / `QRIS` / `Manual` |
| KodeID | teks | terisi jika dari klaim kode redeem |
| PembayaranID | teks | otomatis terisi `PBY-xxxxxxxx` saat peserta mengklaim kode hasil persetujuan pembayaran |
| TanggalMulai | ISO datetime | otomatis |
| Kadaluarsa | ISO datetime | kosong = selamanya |
| Status | pilihan | `Aktif` / `Dicabut` |

#### 5. `KodeRedeem` (`KDR`)
| Kolom | Tipe | Catatan |
| --- | --- | --- |
| KodeID | teks | `KDR-xxxxxxxx` |
| Kode | teks | **8 karakter**, uppercase, unik, tanpa karakter ambigu (`0`, `O`, `1`, `I`, `L`) |
| JalurID | teks | jalur yang dibuka kode ini |
| BatchID | teks | `BATCH-xxxxxxxx` (generate massal) atau `PBY-xxxxxxxx` (diterbitkan otomatis saat verifikasi pembayaran) |
| Status | pilihan | `Tersedia` / `Terpakai` / `Dibatalkan` / `Kadaluarsa` |
| EmailPemilik | teks | kosong sampai diklaim peserta |
| NamaSaatKlaim | teks | audit |
| TanggalKlaim | ISO datetime | audit |
| Kadaluarsa | tanggal | opsional |
| DibuatOleh | teks | email admin |
| DibuatPada | ISO datetime | otomatis |

#### 6. `Pembayaran` (`PBY`)
| Kolom | Tipe | Catatan |
| --- | --- | --- |
| PembayaranID | teks | `PBY-xxxxxxxx` |
| Email | teks | pembeli |
| JalurID | teks | jalur yang dibeli |
| Nominal | angka | otomatis dari `Jalur.Harga` |
| Metode | pilihan | `QRIS` |
| NamaPengirim | teks | nama di bukti transfer |
| WaktuTransfer | tanggal | tanggal transfer dari bukti |
| NoReferensi | teks | nomor transaksi/RRN (opsional) |
| BuktiFileID | teks | File ID gambar bukti di folder Drive `BuktiPembayaran` |
| BuktiURL | teks | tautan internal file Drive |
| Status | pilihan | `Menunggu` / `Terverifikasi` / `Ditolak` |
| CatatanAdmin | teks | catatan persetujuan (termasuk kode redeem) atau alasan tolak |
| DiverifikasiOleh | teks | email admin |
| DiverifikasiPada | ISO datetime | waktu verifikasi |
| DibuatPada | ISO datetime | waktu unggah bukti |
| **NoWA** | teks | **nomor WhatsApp aktif peserta (`08xxx`) untuk pengiriman konfirmasi Fonnte** |
| **KodeRedeem** | teks | **kode redeem 8 karakter yang diterbitkan otomatis saat pembayaran disetujui** |
| **StatusWA** | pilihan | **status pengiriman WA: `Terkirim` / `Antri` / `Gagal` / `Nonaktif`** |

#### 7. `Progres` (`PRG`)
| Kolom | Tipe | Catatan |
| --- | --- | --- |
| ProgresID | teks | `PRG-xxxxxxxx` |
| Email | teks | peserta |
| JalurID | teks | jalur |
| MateriID | teks | materi yang selesai |
| TanggalSelesai | ISO datetime | otomatis |

#### 8. `Pengumuman` (`PGM`)
| Kolom | Tipe | Catatan |
| --- | --- | --- |
| PengumumanID | teks | `PGM-xxxxxxxx` |
| Judul | teks | judul pengumuman |
| Isi | teks panjang | isi pengumuman |
| Sasaran | teks | `SEMUA` atau `JalurID` |
| Penting | pilihan | `YA` / `TIDAK` (tampil paling atas) |
| Aktif | pilihan | `YA` / `TIDAK` |
| DibuatOleh | teks | email pembuat |
| DibuatPada | ISO datetime | otomatis |

#### 9. `LogAktivitas` (`LOG`)
| Kolom | Tipe | Catatan |
| --- | --- | --- |
| LogID | teks | `LOG-xxxxxxxx` |
| Waktu | ISO datetime | otomatis |
| Email | teks | pelaku |
| Aksi | teks | `LOGIN`, `KLAIM_OK`, `KLAIM_GAGAL`, `BAYAR_KIRIM`, `VERIFIKASI_OK`, `VERIFIKASI_TOLAK`, `WA_KIRIM_ULANG`, `WA_KONFIG_UBAH`, `WA_UJI_COBA`, `KODE_GENERATE`, `KODE_BATAL`, `USER_UBAH`, `AKSES_MANUAL`, `JALUR_SIMPAN`, `MATERI_SIMPAN`, `EMAIL_GAGAL` |
| RefID | teks | ID entitas terkait |
| Detail | teks | ringkas, bebas rahasia/token |
| UserAgent | teks | opsional |

#### 10. `Pengaturan`
| Key | Keterangan & Penyimpanan |
| --- | --- |
| `NAMA_APP` | Nama aplikasi di header & tanda tangan pesan WA |
| `EMAIL_ADMIN` | Email admin utama (boleh lebih dari satu dipisah koma) |
| `QR_FILE_ID` | File ID Drive, tautan Google Drive, nama file di folder `Aset`, atau URL gambar QRIS (tidak wajib dibagikan publik) |
| `QR_NAMA_MERCHANT` | Nama merchant di halaman pembayaran QRIS |
| `QR_NOMINAL_CATATAN` | Catatan nominal & verifikasi di bawah gambar QRIS |
| `GOOGLE_CLIENT_ID` | Client ID OAuth 2.0 Google bertipe Web application |
| `GOOGLE_CLIENT_SECRET` | **Rahasia Kelas A** — otomatis dipindah ke Script Properties; sel sheet diganti `[TERSIMPAN DI SCRIPT PROPERTIES]` |
| `APP_URL` | URL Web App `/exec` (dipakai sebagai Redirect URI OAuth & default link login portal) |
| `NOTIF_WA_AKTIF` | `YA` / `TIDAK` — saklar utama konfirmasi WhatsApp Fonnte |
| `FONNTE_TOKEN` | **Rahasia Kelas A** — disimpan di Script Properties (dikelola lewat Panel Admin atau editor); jika ditempel di sheet otomatis dipindah ke Script Properties |
| `WA_GROUP_LINK` | Link bergabung Grup WhatsApp peserta (`https://chat.whatsapp.com/...`). Opsional: tambah key `WA_GROUP_LINK_<JalurID>` untuk grup khusus per jalur |
| `PORTAL_LOGIN_URL` | Opsional: tautan login portal belajar untuk pesan WA (jika kosong otomatis memakai `APP_URL`) |
| `SESSION_SECRET` | **Rahasia Kelas A** — dibangkitkan otomatis & disimpan di Script Properties |

#### 11. `AntrianNotif` (`ANT`) *(Baru di v1.2 — dibuat otomatis jika belum ada)*
| Kolom | Tipe | Catatan |
| --- | --- | --- |
| AntrianID | teks | `ANT-xxxxxxxx` |
| Kanal | pilihan | `WA` / `EMAIL` *(diperluas di v1.3 sebagai antrean non-blocking terpadu)* |
| Tujuan | teks | nomor tujuan `628xxx` (prefiks teks) untuk `WA`, atau alamat email untuk `EMAIL` |
| NamaPenerima | teks | nama peserta |
| Subjek | teks | subjek email (kosong untuk `WA`) |
| Pesan | teks panjang | isi pesan WhatsApp (teks) atau isi HTML email |
| Event | teks | `PEMBAYARAN_DISETUJUI` / `PEMBAYARAN_DITOLAK` / `PEMBAYARAN_KIRIM_ULANG` / `WA_UJI_COBA` / `EMAIL_TRANSAKSIONAL` |
| RefID | teks | `PBY-xxxxxxxx` (kosong untuk uji coba) |
| Status | pilihan | `Antri` / `Terkirim` / `Gagal` |
| Percobaan | angka | jumlah percobaan kirim (maks 3× untuk retry otomatis) |
| Respon | teks | ringkasan respon Fonnte (maks 240 karakter, token diredaksi) |
| DibuatPada | ISO datetime | waktu antrean dibuat |
| DikirimPada | ISO datetime | waktu berhasil terkirim |

### 4.4 Struktur Google Drive

```
📁 PortalBelajarVibeCoding/
   ├── 📂 Aset/            → gambar QRIS (QR_FILE_ID; tidak wajib publik karena dibaca server via DriveApp)
   ├── 📂 MateriPDF/       → PDF modul (dibagikan "Anyone with link – Viewer")
   └── 📂 BuktiPembayaran/ → upload bukti QRIS (PRIVAT, dibaca admin via base64 adminBuktiPreview)
```

Folder `BuktiPembayaran` **tidak dibagikan publik**. Baik gambar bukti di drawer samping admin (`adminBuktiPreview`) maupun gambar QRIS di halaman bayar (`ambilGambarQr`) dibaca langsung oleh backend (`Execute as: Me`) sebagai data URL base64 agar bebas blokir iframe & cookie pihak ketiga.

### 4.5 Integrasi pihak ketiga

| Integrasi | Pemakaian | Catatan kuota & keamanan |
| --- | --- | --- |
| Google OAuth 2.0 (Server-Side) | Login via `accounts.google.com/o/oauth2/v2/auth` → tukar `code` di `oauth2.googleapis.com/token` | Bebas blokir origin iframe `googleusercontent.com`; `state` ditandatangani HMAC |
| Fonnte WhatsApp API | `POST https://api.fonnte.com/send` (header `Authorization: <FONNTE_TOKEN>`, payload `target`, `message`, `countryCode: 62`) | Dipanggil hanya dari backend di luar `LockService`; token hanya di Script Properties; respon diredaksi |
| Google Drive (`DriveApp`) | Membaca QRIS (base64 + `CacheX` 10 menit), menyimpan & pratinjau bukti bayar, preview/unduh PDF | QRIS tetap tampil meski file privat; fallback `lh3`/thumbnail dengan `referrerpolicy="no-referrer"` |
| YouTube Embed | Video utama modul (`/embed/<ID>?rel=0`) | Tanpa kuota GAS |
| `MailApp` | Email transaksional (klaim kode, bukti diterima, disetujui + kode/link, ditolak) via antrean non-blocking `AntrianNotif` | Tidak memblokir respon/lock; kuota harian akun Google (±100/hari akun konsumen) |
| `CacheService` (`CacheX`) | Cache berversi 9 tabel (`Pengaturan` 2 mnt, `Jalur`/`Materi` 30 mnt, `Pengumuman`/`Pengguna`/`Akses` 10 mnt, `Progres` 5 mnt, `Pembayaran` 2 mnt, `KodeRedeem` 3 mnt), `katalog_jalur` (10 mnt), QRIS base64 (10 mnt), `bukti_v1_*` (5 mnt), blacklist logout `rev_<sig>` (6 jam), dan `lease_notif_drain` (55 dtk) | Chunking otomatis 50 KB × maks 20 (~1 MB) untuk melewati batas 100 KB per key; invalidasi versi instan di setiap operasi tulis |
| `LockService` | Klaim kode, kirim bukti, verifikasi pembayaran, kirim ulang WA, akuisisi antrean | Hanya membungkus baca-tulis kritis singkat; `prosesAntrianNotif` memakai **Cache Lease 55 dtk** sehingga **0 I/O eksternal di dalam lock** |

### 4.6 Arsitektur Performa (GAS Scale Turbo & GAS Instant UX — Baru di v1.3)

Optimasi performa dibangun tanpa mengubah skema 11 sheet, aturan RBAC, maupun kontrak respons `{ ok, data, pesan }` (ditambah metadata opsional `ms` dan `nq`):

1. **Backend — Eliminasi Baca/Tulis Sheets Berulang:**
   - **Singleton & Memo Eksekusi**: `_DB_MEMO` (maks 1× `SpreadsheetApp.openById` per eksekusi), `_PROP_MEMO` (`prop_`/`setProp_`/`delProp_`), dan `_TABEL_MEMO` (mencegah pembacaan tabel yang sama berulang dalam 1 request).
   - **Cache 2 Lapis Berversi (`CacheX`)**: `bacaTabel_(nama, segar)` melayani 9 tabel dari `_TABEL_MEMO` → `CacheX` berversi (`tbl_<nama>_<ver>`) → Sheets. Setiap `tulisBatch_` dan `perbaruiBanyakBaris_` langsung memutar versi `ver_tbl_<nama>` agar eksekusi berikutnya selalu membaca data terbaru. Baca kritis di dalam `LockService` tetap memakai `segar = true`.
   - **Batch Contiguous Write**: `perbaruiBanyakBaris_` menulis beberapa baris sekaligus dalam 1 blok rentang `setValues()` (memangkas tulis antrean dari N× menjadi 1×).
   - **Endpoint Komposit**: `muatAwal` mengembalikan `profil`, `jalur`, `pengumuman`, `materiTerbaru`, `ringkasan`, dan `konfig` ringan dalam 1 RPC; `detailJalur` menyertakan `progres`; `adminBootVerifikasi` menggabungkan `ringkasan`, `pembayaran`, dan `waKonfig` dalam 1 RPC.
   - **Antrean Non-Blocking + Cache Lease**: Aksi `klaimKode`, `kirimBukti`, `adminSetujuiPembayaran`, dan `adminTolakPembayaran` mengantrekan WA/Email ke `AntrianNotif` lalu langsung mengembalikan respon (`nq > 0`). Pengiriman dieksekusi oleh `drainAntrianNotif()` / trigger `prosesAntrianNotif()` menggunakan Cache Lease `lease_notif_drain` (TTL 55 dtk) tanpa menahan `LockService`.
   - **Warmup 3 Lapis**: `setupScaleTurbo()` memasang trigger 1 menit (`prosesAntrianNotif`) + trigger 5 menit (`warmupCache`) secara idempoten agar cache tabel, katalog jalur, dan gambar QRIS selalu hangat.

2. **Frontend — Respons Instan & Pemotongan RTT:**
   - **Instant Boot 0 ms**: Snapshot non-rahasia `vbc_boot_v1` di `localStorage` (TTL 10 menit, terikat email token, tanpa rahasia, dibersihkan saat logout/sesi ditolak) merender Beranda seketika saat reload sambil memverifikasi & menyegarkan `muatAwal` secara senyap (`opts.silent: true`).
   - **SWR & Deduplikasi In-Flight**: `panggil()` menyatukan panggilan baca identik yang berjalan serentak menjadi 1 RPC dan menampilkan data cache seketika pada perpindahan tab (Beranda/Jalur/Pengumuman/Admin) tanpa overlay spinner penuh.
   - **Pindah Materi 0 RPC & Optimistic UI**: `pilihMateri` memakai data silabus yang sudah dikirim `detailJalur` (0 RPC); tombol **Tandai Selesai** memperbarui progress bar & silabus di 0 ms dengan rollback otomatis bila server gagal; ubah peran & persetujuan pembayaran admin memperbarui baris lokal secara instan.
   - **Filter & Pencarian Lokal 0 RPC**: Pencarian dan filter status pada Admin Verifikasi, Kode Redeem, dan Pengguna berjalan instan di memori klien; pratinjau bukti (`_buktiCache`) dan QRIS (`sessionStorage vbc_qr_v1`) tidak memuat ulang saat dibuka kembali.

3. **Ringkasan Dampak Terukur (Hasil Suite Uji VM Lokal v1.3):**

| Skenario | Sebelum (v1.2) | Sesudah (v1.3) |
| --- | --- | --- |
| Boot reload (sesi aktif) | 5–7 RPC + spinner penuh | **0 ms paint** + **1 RPC** senyap (`muatAwal`) |
| Baca Sheets saat cache hangat (`muatAwal` / `detailJalur` / `adminBootVerifikasi`) | 10–15× `openById`, banyak baca duplikat | **0 `openById` & 0 baca Sheets** (cold start maks 1× `openById`) |
| Pindah tab Beranda ↔ Jalur ↔ Pengumuman | 1–4 RPC + spinner | **0 RPC** (SWR 45–60 dtk) |
| Buka Jalur + klik 3 materi berurutan | 9 RPC berurutan | **1 RPC** (`detailJalur`); buka ulang jalur **0 RPC** |
| Klik **Tandai Selesai** | 2 RPC blocking + spinner | **0 ms Optimistic UI** + **1 RPC** senyap + rollback |
| Buka Admin Verifikasi + filter/cari | 3 RPC boot + 1 RPC tiap ketik/filter | **1 RPC** (`adminBootVerifikasi`) + **0 RPC** filter/cari |
| Admin Setujui Pembayaran (WA + Email) | Blocking tunggu Fonnte HTTP + `MailApp` | Respon instan (`nq=2`) + auto-drain latar belakang |
| Proses batch 5 notifikasi (`prosesAntrianNotif`) | 5–7 tulis baris di loop | **1 tulis batch** `AntrianNotif` + **1 tulis** `Pembayaran`, **0 I/O dalam lock** |

> *Catatan:* Angka di atas diverifikasi lewat 5 suite uji otomatis di VM lokal; waktu tempuh aktual (ms) pada pengguna akhir diukur setelah deployment versi baru di Google Apps Script.

---

## 5. Persyaratan Fungsional

### F1 — Login dengan Google (OAuth 2.0 Server-Side Redirect)

- Tombol tunggal **"Lanjutkan dengan Google"** (`<a target="_top">` menuju URL OAuth Google dengan `state` ber-HMAC).
- Callback `doGet(e)` memverifikasi `state` (anti-CSRF & anti-replay via `CacheService`), menukar `code` ke `oauth2.googleapis.com/token` memakai `GOOGLE_CLIENT_ID` dan `GOOGLE_CLIENT_SECRET`, lalu memvalidasi `id_token` (`aud`, `iss`, `exp`, `email_verified`) atau fallback `/v1/userinfo`.
- Login pertama membuat baris `Pengguna` (`Peran=ADMIN` jika email terdaftar di `EMAIL_ADMIN`, selain itu `PESERTA`). Akun `Status=Nonaktif` ditolak.
- Server menerbitkan token sesi **HMAC-SHA256 stateless** (`email|exp|hmac`, berlaku 6 jam), disimpan di `sessionStorage` (`vbc_token`). Validasi tidak bergantung pada bertahan-tidaknya key sesi di `CacheService` sehingga aman dari eviction saat > 500 pengguna aktif; logout (`keluar`) mencatat `rev_<sig>` di `CacheService` selama 6 jam agar token yang keluar langsung tertolak.
- Pada muat ulang halaman dengan sesi aktif, snapshot non-rahasia `vbc_boot_v1` (`localStorage`, TTL 10 menit, terikat email sesi) merender Beranda dalam 0 ms sementara `muatAwal` memverifikasi sesi secara senyap di latar belakang.
- Halaman login dilengkapi panel **"Bantuan login"** (menampilkan Redirect URI + tombol salin, status Client ID & Client Secret) serta fungsi editor `diagnosaLoginGoogle()`.

### F2 — Beranda & Katalog Jalur

- Beranda menampilkan sapaan nama pengguna, ringkasan chip (jumlah jalur aktif & materi belum selesai), grid kartu jalur, dan daftar materi terbaru (maks 3 dari jalur yang dimiliki) — seluruhnya dikirim dalam 1 RPC `muatAwal` (termasuk `konfig` ringan).
- Halaman **Jalur Belajar** menampilkan header 2 sisi: judul **Jalur Belajar** di kiri dan panel kompak **"Punya kode redeem?"** sejajar di sisi kanan atas, tepat di atas grid seluruh jalur aktif.
- Data katalog (`katalog_jalur`) dan tabel `Jalur`/`Materi` di-cache di `CacheX` berversi dan otomatis diinvalidasi setiap kali admin menyimpan/menonaktifkan jalur/materi atau peserta mengklaim kode; perpindahan tab memakai SWR (45 dtk) tanpa spinner.

### F3 — Klaim Kode Redeem

Alur server (`klaimKode`):
1. Normalisasi input: uppercase, hapus selain `A-Z0-9`.
2. Tolak jika panjang ≠ 8 atau mengandung karakter ambigu (`0`, `1`, `I`, `L`, `O`).
3. Rate limit: hitung `KLAIM_GAGAL` untuk email ini dalam 10 menit terakhir; ≥ 5 → tolak sementara.
4. Di dalam `LockService`: validasi kode ada → `Status=Tersedia` → belum kadaluarsa → peserta belum memiliki akses aktif pada jalur tersebut.
5. Ubah `KodeRedeem.Status=Terpakai`, catat `EmailPemilik`, `NamaSaatKlaim`, `TanggalKlaim`; tambahkan baris `Akses` (`Sumber=Redeem`, `KodeID`, serta `PembayaranID` jika `BatchID` berawalan `PBY-`).
6. Antrekan email konfirmasi secara non-blocking ke `AntrianNotif` (`kirimEmailAman_`, `nq > 0`) agar respon klaim instan, lalu klien menyegarkan `muatAwal` secara senyap dan menjalankan `drainAntrianNotif()` di latar belakang.

### F4 — Pembayaran QRIS Manual & Pengumpulan No. WhatsApp

1. Halaman pembayaran (`#sec-bayar`) menampilkan nama jalur, nominal rupiah, bingkai gambar QRIS (`#img-qr`), nama merchant, dan catatan nominal.
2. **Pemuatan gambar QRIS anti-gagal (`ambilGambarQr` + `muatGambarQr`):**
   - Dimuat paralel secara senyap (`opts.silent: true`, tanpa overlay spinner penuh) dengan data jalur dari `AppState.jalur`; hasil sukses di-cache 10 menit di `CacheX` (server) serta dipersist di `sessionStorage` (`vbc_qr_v1`, TTL 15 menit) agar kunjungan ulang tampil 0 ms.
   - `parseSumberQr_()` menerima File ID Drive polos, berbagai format tautan Google Drive (`/file/d/...`, `/open?id=...`, `/uc?id=...`, `/thumbnail?id=...`, `lh3.googleusercontent.com/d/...`, link folder), nama file di folder `Aset`, deteksi otomatis file bernama `qr`/`qris` di folder `Aset`, URL gambar langsung, atau data URI.
   - Server membaca gambar langsung lewat `DriveApp.getFileById()` menjadi `data:image/...;base64,...` (maks 3 MB; normalisasi `image/jpg` & deteksi MIME dari ekstensi untuk `application/octet-stream`), sehingga **tidak wajib dibagikan publik** dan bebas blokir `drive.google.com/uc?export=view`.
   - Bila file > 3 MB, bertipe PDF, atau tidak dapat dibaca `DriveApp`, klien otomatis mencoba rantai fallback (`lh3.googleusercontent.com/d/<ID>=w1000` → `drive.google.com/thumbnail?id=<ID>&sz=w1000`) dengan `referrerpolicy="no-referrer"` lewat handler `onload`/`onerror`. Bila seluruh sumber gagal, gambar disembunyikan dan pesan kendala jelas ditampilkan (tidak pernah muncul ikon gambar rusak).
   - Fungsi editor `diagnosaQris()` tersedia untuk memeriksa keterbacaan QRIS dan membersihkan cache.
3. **Form Unggah Bukti (`#form-bukti`):**
   - Field wajib: **Nama Pengirim**, **No. WhatsApp Aktif** (`#bf-nowa`, otomatis terisi dari `Pengguna.NoWA` bila sudah ada), **Waktu Transfer**, dan **Bukti Screenshot** (opsional: No. Referensi).
   - Validasi & normalisasi 3 titik nomor WA (`hp08_`, `hp62_`, `hpValid_`), termasuk perbaikan otomatis salah ketik `+62 08...` dan kehilangan angka `0` dari Google Sheets.
   - Bukti dikompres di browser (canvas maks 1280px, JPEG 0.8), disimpan ke folder Drive `BuktiPembayaran/`, dan mencegah kirim ganda bila sudah ada pembayaran berstatus `Menunggu` untuk jalur yang sama.
   - Nomor WA sekaligus disimpan ke `Pengguna.NoWA` dengan `OptInWA=YA`.
4. **Riwayat Pembayaran Saya:** menampilkan Waktu, Jalur, Nominal, Status, serta **Kode Redeem + tombol Salin** (begitu status `Terverifikasi`) dan catatan admin.

### F5 — Verifikasi Pembayaran Admin & Konfirmasi WA (Fonnte)

1. **Ringkasan & Tabel Verifikasi (`#sec-admin-verifikasi`):**
   - Dimuat dalam **1 RPC komposit** (`adminBootVerifikasi`) + SWR 30 dtk.
   - 3 kartu metrik (Menunggu, Disetujui hari ini, Total pendaftaran), pencarian (nama, email, No. WA, atau kode redeem) dan filter pill status (`Semua`, `Menunggu`, `Terverifikasi`, `Ditolak`) berjalan **lokal 0 RPC** di klien.
   - Tabel menampilkan Waktu, Peserta (Nama, Email, No. WA, badge Status), Jalur, Nominal, thumbnail Bukti (klik membuka **drawer samping** pratinjau base64 ber-cache `CacheX` `bukti_v1_*` + `_buktiCache` klien tanpa spinner penuh), kolom **Kode & WA** (kode redeem + badge `WA: Terkirim/Antri/Gagal/Nonaktif`), dan Aksi.
2. **Panel Pengaturan Konfirmasi WA (Fonnte) (`#panel-wa-config`):**
   - Panel lipat (`<details>`) khusus Admin dengan badge status real-time (`WA Fonnte Siap`, `Token Fonnte Belum Diisi`, `Link Grup WA Kosong`, atau `WA Nonaktif`).
   - Pengaturan: saklar `NOTIF_WA_AKTIF` (`YA`/`TIDAK`), input `FONNTE_TOKEN` bertipe password (disimpan ke Script Properties; input kosong tidak mengubah token; tombol **Hapus Token** memakai perintah `__HAPUS__`; tampilan hanya versi tersamar `ABCD••••••xyz`), `WA_GROUP_LINK`, dan `PORTAL_LOGIN_URL` (opsional, placeholder menampilkan URL otomatis dari `APP_URL`).
   - Tombol **Kirim WA Uji Coba** (`adminUjiKirimWa`) mengirim contoh pesan konfirmasi (kode `CONTOH88`, link portal, dan link grup WA aktual) ke nomor WA admin.
3. **Aksi Setujui (`adminSetujuiPembayaran`):**
   - Di dalam `LockService`: menerbitkan **1 Kode Redeem unik 8 karakter** (`buatSatuKodeRedeem_`, `BatchID = PembayaranID`, `Status = Tersedia`), menulis batch antrean **WA + Email** ke `AntrianNotif` dalam 1 `tulisBatch_`, dan memperbarui baris `Pembayaran` (`Status = Terverifikasi`, `KodeRedeem`, `StatusWA = Antri`).
   - **Respon Non-Blocking & Auto-Drain (v1.3)**: server langsung mengembalikan respon instan (`nq > 0`) tanpa menunggu HTTP Fonnte/`MailApp`; tabel admin langsung diperbarui optimistik, lalu klien memanggil `drainAntrianNotif()` secara senyap di latar belakang untuk mengirim WA Fonnte + Email dan menyegarkan badge `WA: Antri` → `WA: Terkirim` secara otomatis.
   - Isi wajib pesan WA konfirmasi pembayaran disetujui:
     - Sapaan nama peserta & detail pembelian (nama jalur, nominal, nomor transaksi).
     - **Kode Redeem 8 karakter**.
     - **Link Login Portal Belajar** (`PORTAL_LOGIN_URL` atau otomatis `APP_URL`).
     - **Link Bergabung Grup WhatsApp** (`WA_GROUP_LINK_<JalurID>` atau global `WA_GROUP_LINK`).
     - Langkah singkat 1-2-3 cara klaim kode redeem di portal.
4. **Aksi Kirim / Kirim Ulang WA (`adminKirimUlangWaPembayaran`):**
   - Tersedia pada setiap baris `Terverifikasi` untuk mengirim ulang pesan WA bila Fonnte sempat gagal, token baru diisi belakangan, atau peserta meminta koreksi nomor WhatsApp (nomor baru ikut diperbarui di `Pembayaran` dan `Pengguna`).
5. **Aksi Tolak (`adminTolakPembayaran`):**
   - Wajib alasan minimal 10 karakter; mengantrekan notifikasi Email dan WA alasan penolakan + tautan portal secara batch non-blocking ke `AntrianNotif` (`nq > 0`) lalu dikirim otomatis via auto-drain / trigger.
6. **Antrean Retry, Cache Lease & Diagnostik:**
   - `prosesAntrianNotif()` memproses batch maks 20 item `WA` & `EMAIL` berstatus `Antri` menggunakan **Cache Lease** (`lease_notif_drain`, 55 dtk) tanpa memegang `LockService` selama I/O eksternal, lalu menulis status hasil secara kontigu (`perbaruiBanyakBaris_`).
   - Error sementara Fonnte (timeout/HTTP 5xx) bertahan di `Antri` dan dicoba ulang otomatis (maks 3×) oleh trigger 1 menit yang dipasang lewat `setupScaleTurbo()` (atau `pasangTriggerNotifWA()`).
   - Fungsi editor `diagnosaFonnte()` dan `simpanTokenFonnte()` tersedia untuk pemeriksaan cepat.

### F6 — Pemutar Materi & Gating

- Halaman materi (`#sec-materi`): daftar modul/silabus (1 delegated click listener), pemutar 16:9 (YouTube/Drive), tab Deskripsi / Materi & File (PDF Drive dengan tombol Pratinjau & Unduh) / Diskusi (placeholder fase berikutnya), kartu progres + tombol **Tandai Selesai**, dan navigasi Sebelumnya/Selanjutnya.
- Server (`detailJalur` & `detailMateri`) mengembalikan `EmbedUrl` hanya jika peserta punya `Akses` aktif atau berperan `ADMIN`/`INSTRUKTUR`. `detailJalur` sekaligus mengirim `progres` dan di-cache 2 menit di klien (`_jalurDetailCache`), sehingga pindah antar modul (`pilihMateri`) berjalan **0 ms / 0 RPC**.

### F7 — Progres Belajar

- **Tandai Selesai** (`tandaiSelesai`) memakai **Optimistic UI (0 ms)** di frontend (progress bar, persentase, dan ikon centang silabus langsung berubah tanpa spinner, dengan rollback otomatis jika server gagal) dan tetap idempoten di backend per kombinasi email + `MateriID`.

### F8 — Pengumuman

- Halaman **Pengumuman** (`daftarPengumuman`) menyaring `Sasaran=SEMUA` atau `JalurID` yang dimiliki peserta, mengutamakan `Penting=YA` di urutan atas.

### F9 — Generate & Kelola Kode Redeem (Admin)

- Panel **Kode** (`#sec-admin-kode`): generate batch 1–500 kode 8 karakter per aksi (opsional tanggal kadaluarsa), pratinjau chip kode + salin semua, dropdown jalur memakai `AppState.jalur` (0 RPC tambahan), pencarian kode/email berjalan **lokal 0 RPC**, SWR 30 dtk, dan aksi batalkan kode berstatus `Tersedia`.

### F10 — Kelola Konten & Pengguna

- Panel **Pengguna** (`#sec-admin-pengguna`): daftar pengguna (termasuk kolom No. WA), pencarian **lokal 0 RPC**, ubah peran (`PESERTA`/`INSTRUKTUR`/`ADMIN`) secara optimistik dengan rollback otomatis bila gagal; fungsi `adminTambahAksesManual` tersedia di backend.
- Panel **Konten** (`#sec-admin-konten`, Admin & Instruktur): form tambah materi (YouTube/Drive dengan ekstraksi ID YouTube otomatis) dan daftar materi aktif dalam **1 RPC** (`adminDaftarMateri`, tanpa duplikasi `daftarJalur`) + SWR 45 dtk; fungsi `adminSimpanJalur`, `adminHapusJalur`, `adminSimpanPengumuman`, `adminHapusPengumuman` tersedia di backend.

### F11 — Matriks Notifikasi (WhatsApp Fonnte & Email)

| Kejadian | Penerima | Kanal Aktif | Isi Ringkas |
| --- | --- | --- | --- |
| Klaim kode redeem berhasil | Peserta | Email | Nama jalur terbuka & ucapan selamat belajar |
| Bukti pembayaran diterima | Peserta | Email | Status menunggu verifikasi (maks 1×24 jam kerja) |
| **Pembayaran disetujui** | **Peserta** | **WA (Fonnte) + Email** | **Detail pembelian + Kode Redeem 8 karakter + Link Login Portal Belajar + Link Gabung Grup WhatsApp + panduan klaim** |
| **Kirim ulang WA (Admin)** | **Peserta** | **WA (Fonnte)** | **Pesan konfirmasi pembayaran disetujui (kode redeem, link login, link grup WA) ke nomor terbaru** |
| **Pembayaran ditolak** | **Peserta** | **WA (Fonnte) + Email** | **Alasan penolakan + tautan portal untuk unggah ulang bukti** |
| **Uji coba WA (Admin)** | **Admin** | **WA (Fonnte)** | **Pratinjau format pesan konfirmasi dengan kode `CONTOH88`, link portal, & link grup WA** |

Seluruh pengiriman notifikasi otomatis (Klaim, Bukti, Setujui, Tolak) masuk antrean non-blocking `AntrianNotif` (`WA` & `EMAIL`) dan dikirim **di luar `LockService`** dengan Cache Lease melalui auto-drain klien (`drainAntrianNotif`) maupun trigger 1 menit, sehingga respon UI instan dan kegagalan notifikasi tidak pernah membatalkan transaksi utama. Aksi diagnostik manual admin (**Kirim Ulang WA** & **Uji Coba WA**) tetap dieksekusi langsung di luar lock agar status pengiriman segera terlihat.

---

## 6. Alur Pengguna

### 6.1 Klaim kode redeem langsung → belajar

1. Peserta membuka URL portal → klik **Lanjutkan dengan Google** (OAuth 2.0 redirect).
2. Di menu **Jalur Belajar** → masukkan kode 8 karakter pada panel **Punya kode redeem?** → klik **Klaim Kode**.
3. Jalur terbuka → klik **Buka Jalur** → tonton video / unduh PDF → klik **Tandai Selesai**.

### 6.2 Bayar QRIS → konfirmasi WA Fonnte → klaim kode & gabung grup

1. Peserta login Google → klik **Lihat Detail** pada jalur yang belum dimiliki → halaman **Pembayaran QRIS**.
2. Pindai gambar QRIS (dimuat server-side via base64 ber-cache), transfer sesuai nominal.
3. Isi **Nama Pengirim**, **No. WhatsApp Aktif**, **Waktu Transfer**, unggah screenshot bukti → klik **Kirim Bukti** (status `Menunggu`).
4. Admin membuka **Verifikasi Pembayaran** → periksa bukti di drawer samping → klik **Setujui**.
5. Sistem otomatis menerbitkan **Kode Redeem 8 karakter** dan mengirim pesan **WhatsApp (Fonnte)** serta **Email** berisi:
   - Kode Redeem 8 karakter,
   - Link Login Portal Belajar,
   - Link Gabung Grup WhatsApp kelas.
6. Peserta mengklik link grup untuk bergabung ke komunitas WA, lalu membuka link portal (atau menyalin kode dari *Riwayat Pembayaran Saya*) → menu **Jalur Belajar** → klaim kode → akses jalur terbuka dan siap belajar.

### 6.3 Operasional admin harian

1. Cek badge **Pengaturan Konfirmasi WA (Fonnte)** di halaman Verifikasi (pastikan status `WA Fonnte Siap`).
2. Periksa antrean pembayaran `Menunggu` → klik **Setujui** (atau **Tolak** dengan alasan ≥ 10 karakter). Bila ada peserta salah input nomor WA, klik **Kirim Ulang WA** dan masukkan nomor koreksi.
3. Kelola batch kode redeem di menu **Kode**, peran pengguna di **Pengguna**, dan materi di **Konten**.

---

## 7. Batasan Teknis, Keamanan & Mitigasi Kuota GAS

| Batasan / Risiko Nyata | Dampak | Mitigasi di Kode Saat Ini |
| --- | --- | --- |
| Origin iframe `*.script.googleusercontent.com` dinamis | GIS browser button sering diblokir (`invalid_client` / origin mismatch) | Login memakai **OAuth 2.0 Server-Side Redirect** (`doGet` + `APP_URL`) |
| Google Drive memblokir `drive.google.com/uc?export=view` di `<img>` iframe | Gambar QRIS tampil sebagai ikon rusak | `ambilGambarQr()` membaca file via `DriveApp` → base64 ber-cache `CacheX` + fallback `lh3`/thumbnail (`referrerpolicy="no-referrer"`) |
| Kebocoran token Fonnte / Client Secret di sheet atau frontend | Pihak lain bisa mengirim WA atau memalsukan OAuth | Disimpan ketat di **Script Properties** (migrasi otomatis dari sheet), selalu tersamar di UI, dan diredaksi di respon/log |
| Gangguan sementara API Fonnte (timeout / 5xx) | Konfirmasi WA tidak terkirim saat klik Setujui | Dicatat di `AntrianNotif` di luar `LockService`; retry otomatis hingga 3× lewat trigger `prosesAntrianNotif` + tombol **Kirim Ulang WA** |
| Google Sheets menghapus angka `0` di depan nomor HP | Nomor WA rusak (`812...`) | Normalisasi 3 titik: prefiks teks `'` saat simpan (`08...`), `hp08_` saat baca, `hp62_` saat kirim ke Fonnte |
| Spreadsheet lama belum memiliki kolom/sheet baru | Error saat upgrade versi kode | `pastikanHeaderSheet_()` dan `sheet_()` otomatis menambah kolom baru pada `Pembayaran` dan membuat `AntrianNotif` |
| `CacheService` maks 100 KB per key | Cache tabel, katalog, atau gambar QRIS gagal senyap | `CacheX` memecah payload per 50 KB hingga 20 chunk (~1 MB) dengan invalidasi berversi |
| Eviction `ScriptCache` saat > 500 pengguna aktif | Pengguna tiba-tiba ter-logout | Sesi **HMAC-SHA256 stateless** (tanpa simpan key per user di cache) + blacklist logout `rev_<sig>` |
| Payload `google.script.run` besar | Upload bukti dari kamera HP gagal | Kompresi canvas di browser (maks 1280px, JPEG 0.8) sebelum dikirim |
| Baca/tulis Sheets berulang & RTT tinggi (batas 30 eksekusi bersamaan / 6 menit) | Delay antar klik & lock contention saat ramai | Memo eksekusi (`_DB_MEMO`/`_TABEL_MEMO`), `CacheX` berversi 9 tabel (**0 baca Sheets saat hangat**), `perbaruiBanyakBaris_` (1 write kontigu), endpoint komposit, SWR, deduplikasi RPC in-flight, Optimistic UI, antrean non-blocking + **Cache Lease** (`lease_notif_drain`), dan trigger warmup 5 menit (`setupScaleTurbo()`) |

---

## 8. Spesifikasi Tampilan & Antarmuka (UI/UX)

### 8.1 Prinsip & Design Token

- Mengikuti [DESIGN.md](DESIGN.md): tema tenang editorial dengan warna primer deep teal (`#0F766E`, brand `#005c55`, hover `#115E59`, soft `#CCFBF1`), latar `#F8FAFC`, permukaan `#FFFFFF`, permukaan lembut `#F2F3FF`, aksen amber `#F59E0B`, serta dukungan **mode gelap** (`[data-theme="dark"]`, disimpan di `localStorage`).
- **Navigasi Sidebar Kiri**: seluruh menu peserta & panel admin/pengajar ditempatkan pada **sidebar kiri persisten `248px`** di desktop (`>= 1024px`) sehingga menu tidak pernah tertindih, serta berubah menjadi **off-canvas drawer** + bottom bar di layar `< 1024px` / `< 768px`.
- Tipografi: **Plus Jakarta Sans** (UI & isi) + **JetBrains Mono** (kode redeem & diagnostik).
- Ikon: sprite SVG garis sebaris di `Index.html` (tanpa emoji dan tanpa pustaka ikon eksternal).
- Target sentuh minimum `44×44px` pada kontrol utama, transisi ringan 180ms yang menghormati `prefers-reduced-motion`.

### 8.2 Inventaris Layar Aktual (SPA)

| # | Section ID | Peran | Isi Utama |
| --- | --- | --- | --- |
| L1 | `#section-login` | Publik | Kartu login Google OAuth 2.0 + panel lipat "Bantuan login" |
| L2 | `#sec-beranda` | Semua (login) | Sapaan, chip ringkasan terpadu, grid jalur belajar, daftar materi terbaru (0 ms dari `muatAwal`) |
| L3 | `#sec-jalur` | Semua (login) | Header 2 sisi: judul **Jalur Belajar** di kiri + frame kompak **Punya kode redeem?** sejajar di kanan atas, di atas grid seluruh jalur aktif |
| L4 | `#sec-materi` | Semua (login) | Breadcrumb, silabus modul (0 RPC saat pindah), player 16:9, tab Deskripsi/Berkas/Diskusi, progres & **Tandai Selesai** optimistik |
| L5 | `#sec-pengumuman` | Semua (login) | Daftar pengumuman (pin `Penting` di atas) |
| L6 | `#sec-bayar` | Semua (login) | Panel QRIS (anti-CLS `min-height: 220px`, cache `sessionStorage`, kontras aman dark mode), form bukti (+ **No. WA Aktif**), tabel Riwayat Pembayaran Saya (+ kode redeem & tombol Salin) |
| L7 | `#sec-admin-verifikasi` | Admin | 3 metrik, panel lipat **Pengaturan Konfirmasi WA (Fonnte)**, pencarian & filter lokal 0 RPC, tabel 7 kolom (Peserta + No. WA, Kode & Status WA, Setujui/Tolak/Kirim Ulang WA), **drawer samping periksa bukti** (`.drawer-card`, ber-cache `CacheX` + `_buktiCache`) |
| L8 | `#sec-admin-kode` | Admin | Generate batch kode redeem (maks 500) + tabel pencarian & batalkan kode |
| L9 | `#sec-admin-pengguna` | Admin | Tabel pengguna + ubah peran langsung |
| L10 | `#sec-admin-konten` | Admin & Instruktur | Form tambah materi + daftar materi aktif |

---

## 9. Deployment, Pemeliharaan & Rencana Pengujian

### 9.1 Langkah Deployment Ringkas

1. Buat proyek Apps Script dan tempel 4 file (`Kode`, `Index`, `Stylesheet`, `JavaScript`).
2. Jalankan `setupAppEnvironment()` (membuat folder Drive, Spreadsheet 11 sheet, pengaturan default, dan `SESSION_SECRET`) lalu `bootstrapAdmin()`.
3. Deploy sebagai Web App (**Execute as: Me**, **Who has access: Anyone**), salin URL `/exec` ke sheet `Pengaturan` baris `APP_URL`.
4. Konfigurasi Google Cloud OAuth 2.0 (Web application): daftarkan URL `/exec` di **Authorized redirect URIs**, isi `GOOGLE_CLIENT_ID` dan `GOOGLE_CLIENT_SECRET` (Script Properties / sheet → migrasi otomatis), lalu verifikasi dengan `diagnosaLoginGoogle()`.
5. Unggah gambar QRIS ke folder Drive `Aset`, isi `QR_FILE_ID` (File ID atau tautan Drive), `QR_NAMA_MERCHANT`, `QR_NOMINAL_CATATAN`, lalu verifikasi dengan `diagnosaQris()`.
6. Buka **Panel Admin → Verifikasi → Pengaturan Konfirmasi WA (Fonnte)**: simpan `FONNTE_TOKEN` (masuk Script Properties) dan `WA_GROUP_LINK`, lalu uji lewat tombol **Kirim WA Uji Coba** (atau jalankan `diagnosaFonnte()`).
7. *(Disarankan, cukup sekali)* Jalankan **`setupScaleTurbo()`** di editor Apps Script untuk memasang trigger antrean notifikasi (1 menit) + trigger warmup cache (5 menit) sekaligus menghangatkan cache tanpa menyentuh data sheet.
8. Setiap perubahan kode wajib deploy **New version** pada deployment aktif.

### 9.2 Fungsi Pemeliharaan di Editor

| Fungsi | Kegunaan |
| --- | --- |
| `setupAppEnvironment()` | Buat/sinkronisasi folder Drive, 11 sheet, header kolom baru, dan baris pengaturan default (idempoten) |
| `bootstrapAdmin()` | Daftarkan akun editor aktif sebagai `ADMIN` |
| `isiDataContoh()` / `hapusDataContoh()` | Isi atau hapus data demo berawalan `[CONTOH]` (otomatis membersihkan cache saat hapus) |
| `ujiSistem()` | Periksa kelengkapan 11 sheet di Execution Log |
| `diagnosaLoginGoogle()` | Uji validitas OAuth Client ID, Client Secret, dan Redirect URI ke Google |
| `diagnosaQris()` | Uji pembacaan gambar QRIS dari Drive & bersihkan cache QRIS |
| `diagnosaFonnte()` | Uji kesiapan `FONNTE_TOKEN`, `NOTIF_WA_AKTIF`, `WA_GROUP_LINK`, dan link login portal |
| `simpanTokenFonnte(token)` / `simpanClientSecretGoogle(secret)` | Simpan rahasia langsung ke Script Properties dari editor |
| `pasangTriggerNotifWA()` | Pasang trigger 1 menit `prosesAntrianNotif` (idempoten) |
| `setupScaleTurbo()` | **Disarankan**: pasang trigger antrean 1 menit + trigger warmup cache 5 menit + hangatkan cache segera (idempoten, tidak menyentuh data) |
| `warmupCache()` | Hangatkan `CacheX` untuk 9 tabel master, `katalog_jalur`, dan gambar QRIS |
| `bersihkanSemuaCache()` | Kosongkan seluruh cache tabel & katalog setelah mengedit isi Google Sheets secara manual |

### 9.3 Rencana Uji

| # | Skenario | Hasil Diharapkan |
| --- | --- | --- |
| T1 | Login OAuth 2.0 akun Gmail luar domain | Callback `doGet` memverifikasi `state` + `code`, sesi aktif, baris `Pengguna` dibuat |
| T2 | Gambar QRIS privat / tautan Drive lengkap di `QR_FILE_ID` | `ambilGambarQr()` mengirim base64 ber-cache `CacheX`, tampil tajam tanpa ikon rusak |
| T3 | Kirim bukti pembayaran + No. WA (`+62 812...` / `0812...`) | Terkompres < 500 KB, `NoWA` tersimpan sebagai `08...` di `Pembayaran` & `Pengguna` |
| T4 | Admin simpan `FONNTE_TOKEN` & `WA_GROUP_LINK` | Token hanya di Script Properties (tersamar di UI & sheet), non-admin ditolak |
| T5 | Admin klik **Setujui** pembayaran | Respon instan (`StatusWA=Antri`, `nq>=2`, 0 I/O blocking), lalu `drainAntrianNotif()` mengirim WA Fonnte + Email berisi kode redeem 8 karakter + link grup WA + link login portal dan mengubah `StatusWA=Terkirim` |
| T6 | Peserta klaim kode redeem dari WA / Riwayat Pembayaran | Jalur terbuka, `KodeRedeem.Status=Terpakai`, `Akses.PembayaranID` tertaut, klaim kedua ditolak |
| T7 | Admin klik **Kirim Ulang WA** dengan koreksi nomor | WA terkirim ke nomor baru, `NoWA` diperbarui |
| T8 | Kegagalan sementara Fonnte (HTTP 5xx) → retry trigger | Status menjadi `Antri`, lalu `prosesAntrianNotif()` mengirim ulang & mengubah ke `Terkirim` |
| T9 | Klaim 6× kode salah dalam 10 menit | Percobaan ke-6 diblokir sementara |
| T10 | Buka materi tanpa akses (langsung via endpoint) | Tidak ada `EmbedUrl` pada respons server |
| T11 | Generate 500 kode batch | < 20 detik, unik, semua 8 karakter valid |
| T12 | Nonaktifkan akun pengguna | Seluruh endpoint sesi menolak dengan pesan jelas |
| T13 | Warm cache `muatAwal`, `detailJalur`, `adminBootVerifikasi` | **0 `openById` & 0 baca Sheets** saat `CacheX` hangat; invalidasi langsung terlihat setelah operasi tulis |
| T14 | Batch 5 notifikasi (`WA` + `EMAIL`) & Cache Lease | `prosesAntrianNotif()` mengirim seluruh item dengan **0 I/O dalam `LockService`**, 1 tulis batch per sheet, dan melewati eksekusi ganda saat `lease_notif_drain` aktif |
| T15 | Boot reload & navigasi SPA (SWR + pindah materi + filter admin) | Render Beranda 0 ms dari `vbc_boot_v1`, pindah tab/materi/filter admin **0 RPC** tanpa spinner, 3 panggilan identik serentak terdeduplikasi jadi 1 RPC |
| T16 | Optimistic UI **Tandai Selesai** + rollback error | Progress bar & silabus langsung terbarui 0 ms; bila server gagal, tampilan & `progressMap` kembali ke nilai semula |
| T17 | Sesi HMAC stateless + logout revocation | Token tetap valid meski `ScriptCache` kosong/evict; setelah `keluar(token)`, token langsung ditolak (`rev_<sig>`) |

---

## 10. Roadmap

| Fase | Status & Isi |
| --- | --- |
| **Fase 1 (MVP + Scale Turbo — Selesai / Terimplementasi)** | OAuth 2.0 server-side + HMAC stateless, 11 sheet auto-setup, sidebar kiri persisten + drawer bukti + tata letak Klaim Kode kanan atas, katalog & pemutar video/PDF (0 RPC pindah materi, Optimistic UI), pembayaran QRIS (base64 anti-blokir + cache), verifikasi admin 1 klik, penerbitan kode redeem otomatis, **konfirmasi WhatsApp via Fonnte + Email non-blocking (Cache Lease + auto-drain)**, **Scale Turbo (`CacheX` berversi 9 tabel, batch write, SWR, dedup, `setupScaleTurbo()`)**, dark mode |
| **Fase 2 (Rencana Berikutnya)** | Blast WhatsApp massal ber-batch & CRM kontak penuh (validasi nomor `/validate`, tagging, opt-out blast), UI kelola jalur & pengumuman di panel admin, diskusi per modul, sertifikat PDF ber-QR |
| **Fase 3 (Skala Lanjut)** | Payment gateway (QRIS dinamis + webhook otomatis), kuis & evaluasi nilai, program afiliasi/referral, analitik progres peserta |

---

## 11. Risiko & Keputusan Terbuka

| Risiko | Dampak | Rencana Mitigasi |
| --- | --- | --- |
| Perangkat WhatsApp di Fonnte terputus / kuota habis | Pesan konfirmasi gagal terkirim otomatis | `StatusWA` tampil jelas di tabel admin + tombol **Kirim Ulang WA** + kode redeem tetap tampil di *Riwayat Pembayaran Saya* dan Email |
| Drive memblokir video saat ramai | Peserta gagal memutar video Drive | Video utama di YouTube Unlisted; Drive diprioritaskan untuk PDF/materi privat |
| Bukti QRIS palsu / nominal tidak cocok | Kerugian finansial | Verifikasi manual admin + pratinjau bukti + audit log `LogAktivitas` |
| Kuota `MailApp` harian habis | Email tidak terkirim | Pengiriman WA Fonnte menjadi kanal utama konfirmasi pembayaran; kegagalan email dicatat tanpa menggagalkan transaksi |

---

## Lampiran A — Prompt Google Stitch (Desktop)

Tempel **satu blok** di bawah ini ke Stitch (mode Web). Teks UI sudah Bahasa Indonesia, prompt dalam Bahasa Inggris agar hasilnya stabil.

```text
Design a web app "Vibe Coding Academy" — an online course portal where anyone learns to build Apps Script apps, landing pages, websites and creator video content. Web app, desktop layout, responsive. All UI text in Indonesian.

DESIGN SYSTEM
Character: calm and encouraging like a good mentor's workspace — clean, editorial, no marketing noise.
Colors: primary #0F766E, secondary #115E59, background #F8FAFC, surface #FFFFFF, text #0F172A, muted #475569, border #E2E8F0. Accent #F59E0B only on "Baru" tags and progress. One accent only.
Font: Plus Jakarta Sans, body 16px, line-height 1.6; JetBrains Mono only for code. Radius 10px, soft shadows, 8px grid.
Navigation: left sidebar 240px: Beranda, Jalur Belajar, Materi Saya, Pengumuman, Akun. Line icons, no photos.

SCREENS (same design system)
1. Login — centered card max 420px: app name, tagline "Belajar bikin aplikasi, landing page, dan konten video", button "Masuk dengan Google" with Google mark, note "Gunakan akun Google aktif". No password field.
2. Dashboard Peserta — "Halo, Rani". Wide "Lanjut belajar" card: "Apps Script: Bikin Aplikasi Pertama", progress 60%, "7 dari 12 modul", button "Lanjutkan". Below "Jalur saya": 2 cards of different sizes with level, jumlah modul, progress. Right column: "Pengumuman" (3 dated items) and panel "Punya kode?" with input "Kode Redeem" (8 karakter) + button "Klaim Kode".
3. Halaman Materi — left 280px: numbered syllabus of 8 modules, check icon on completed, current highlighted. Main: 16:9 player, title "Modul 3 — Membaca dan Menulis Spreadsheet", meta "Modul 3 · 12 menit", button "Tandai Selesai", prev/next, PDF row "Unduh modul (PDF)".
4. Admin Verifikasi Pembayaran — 3 small stats (Menunggu, Terverifikasi hari ini, Total bulan ini); table: Peserta, Jalur, Nominal, Waktu Transfer, Bukti, Status badges Menunggu/Terverifikasi/Ditolak; search + status filter; action "Periksa" opens a right panel with bukti preview, catatan textarea, buttons "Setujui" and "Tolak".

CONTENT
Indonesian data: Rani Pratiwi, Bagas Nugroho, Siti Rahmawati; jalur "Apps Script: Bikin Aplikasi Pertama", "Landing Page yang Menjual", "Website Portofolio", "Konten Video untuk Kreator"; Rp 149.000 and Rp 249.000; dates 08/12/2026. Include an empty state for pengumuman and a loading skeleton for the table.

AVOID
No emojis, gradients, glow, stock photos, purple or indigo palette, John Doe placeholders, and nothing not listed (no password, lupa password, ingat saya, other social login, star ratings, chat widget, fake security badges).
```

**Catatan pilihan tema:** saya pakai hijau-teal `#0F766E` + aksen amber karena portal ini tentang belajar/bisnis kreatif — terasa tenang dan tidak "neon startup". Kalau Anda ingin lebih playful, ganti primary ke `#EA580C` (oranye hangat) atau `#7C3AED` (ungu kreatif) dan sebutkan ke saya sebelum kode dibuat.

---

## Lampiran B — Prompt Google Stitch (Mobile, opsional)

Pakai setelah desain desktop cocok, di proyek yang sama (atau proyek mode Mobile).

```text
Create mobile versions (390px wide) of the Login, Dashboard Peserta and Halaman Materi screens, using exactly the same design system (colors, font, radius, style) and the same Indonesian sample data.

Adaptations: bottom tab bar replaces the sidebar (Beranda, Jalur, Materi, Akun); the "Lanjut belajar" card becomes full width with progress bar and button stacked; jalur cards stack in a single column; pengumuman and the "Punya kode?" panel go below the cards, the kode input and button full width; on Halaman Materi the syllabus becomes a horizontal scrollable chip row above the player, the player is full width 16:9, and "Tandai Selesai" becomes a sticky bottom button; on Login the brand block becomes a compact header above the form with all benefit points still visible. Touch targets at least 44px. Do not add elements that are not listed.
```

**Cara pakai di Stitch**

1. Buka Stitch → mode **Web** → tempel Prompt A → tunggu 4 layar selesai.
2. Perbaiki **satu permintaan per kali** ("Make the Klaim Kode button full width on the dashboard"), jangan gabung banyak perubahan.
3. Setelah desktop cocok, tempel Prompt B untuk versi HP (opsional).
4. Simpan **screenshot** layar yang sudah disetujui. Itulah yang dikirim ke pembuat kode bersama PRD ini — bukan HTML hasil ekspor seluruh layar.

---

## Lampiran C — Ringkasan Status Implementasi

Seluruh komponen Fase 1 beserta optimasi **GAS Scale Turbo & Instant UX** pada PRD v1.3 telah terimplementasi dan lulus 5 suite verifikasi otomatis lokal pada file berikut:

1. `Kode.gs` — setup & auto-migrasi 11 sheet, memo eksekusi (`_DB_MEMO`, `_PROP_MEMO`, `_TABEL_MEMO`), `CacheX` berversi 9 tabel, `perbaruiBanyakBaris_`, OAuth 2.0 server-side + **HMAC stateless** (`rev_<sig>`), `ambilGambarQr` (base64 anti-blokir) + `diagnosaQris`, antrean non-blocking WA Fonnte + Email (`AntrianNotif` + Cache Lease `lease_notif_drain` + `drainAntrianNotif`), endpoint komposit (`muatAwal`, `detailJalur`, `adminBootVerifikasi`), `setupScaleTurbo()`, `warmupCache()`, dan `bersihkanSemuaCache()`.
2. `Index.html` — shell SPA dengan sidebar kiri persisten + off-canvas drawer mobile, sprite SVG garis, header Jalur Belajar + panel Klaim Kode sejajar kanan atas, drawer samping periksa bukti, serta seluruh section peserta & admin.
3. `Stylesheet.html` — design token CSS murni (`DESIGN.md`), mode terang & gelap, tata letak sidebar `248px`, drawer bukti, frame Klaim Kode kompak responsif, dan tata letak anti-CLS bingkai QRIS.
4. `JavaScript.html` — router SPA, `panggil()` dengan `opts.silent` + deduplikasi RPC in-flight + auto-drain antrean, boot instan 0 ms (`localStorage vbc_boot_v1`), SWR, pindah materi 0 RPC, Optimistic UI + rollback, filter lokal 0 RPC, cache QRIS `sessionStorage` (`vbc_qr_v1`), dan cache pratinjau bukti.
5. `PANDUAN-DEPLOY.md` — panduan instalasi, konfigurasi OAuth/QRIS/Fonnte, aktivasi `setupScaleTurbo()`, dan troubleshooting operasional.
