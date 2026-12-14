# Panduan Deploy — Portal Belajar Vibe Coding

Aplikasi web Google Apps Script (HtmlService SPA) untuk kelas online: login Google, jalur belajar, video YouTube/Drive, pembayaran QRIS dengan verifikasi manual admin, kode redeem 8 karakter, dan 3 peran (Peserta, Instruktur, Admin).

## 1. Struktur file (4 file wajib)

| File lokal | Nama di editor Apps Script | Fungsi |
| --- | --- | --- |
| `Kode.gs` | `Kode` (Script) | Backend: autentikasi, database Sheets, Drive, logika admin |
| `Index.html` | `Index` (HTML) | Shell SPA, navigasi, semua section |
| `Stylesheet.html` | `Stylesheet` (HTML) | CSS tema teal, mode gelap, responsif mobile-first |
| `JavaScript.html` | `JavaScript` (HTML) | Router SPA, panggilan `google.script.run`, render UI |

> Nama file HTML **tanpa ekstensi** di editor. `Index.html` sudah memanggil `<?!= include('Stylesheet') ?>` dan `<?!= include('JavaScript') ?>`, jadi tidak perlu menyunting include.

## 2. Instalasi awal (sekali saja)

1. Buka https://script.google.com → **Proyek Baru**.
2. Hapus isi `Code.gs`, tempel isi `Kode.gs`, lalu rename file menjadi `Kode`.
3. Menu **File → New → HTML**, buat bernama `Index`, tempel `Index.html`.
4. Buat HTML `Stylesheet` (tempel `Stylesheet.html`) dan `JavaScript` (tempel `JavaScript.html`).
5. Pada dropdown fungsi di toolbar atas, pilih `setupAppEnvironment` → klik **Run ▶**.
6. Berikan izin saat muncul dialog otorisasi (akun pemilik proyek). Lihat **Execution Log**; muncul URL Spreadsheet yang dibuat beserta folder Drive `PortalBelajarVibeCoding`.
7. Jalankan `bootstrapAdmin` agar akun Google Anda tercatat sebagai ADMIN.
8. Jalankan `isiDataContoh` bila ingin melihat data demo (jalur, materi, pengumuman). Hapus kapan saja dengan `hapusDataContoh`.

`setupAppEnvironment` membuat 10 sheet otomatis: Pengguna, Jalur, Materi, Akses, KodeRedeem, Pembayaran, Progres, Pengumuman, LogAktivitas, Pengaturan, serta folder Drive Aset, MateriPDF, dan BuktiPembayaran.

## 3. Konfigurasi wajib sebelum dibagikan

Buka Spreadsheet hasil setup → sheet **Pengaturan**:

| Key | Isi |
| --- | --- |
| `GOOGLE_CLIENT_ID` | Client ID OAuth Google (langkah 3A di bawah) untuk tombol **Lanjutkan dengan Google** |
| `GOOGLE_CLIENT_SECRET` | Client Secret OAuth Google (`GOCSPX-...`); boleh diisi langsung di Apps Script **Project Settings → Script Properties**, atau ditempel sementara di sheet ini (sistem otomatis memindahkannya ke Script Properties dan menyamarkan selnya) |
| `APP_URL` | URL Web App `/exec` setelah deploy (dipakai sebagai Redirect URI OAuth 2.0) |
| `EMAIL_ADMIN` | Email admin pemilik (sudah diisi `bootstrapAdmin`; boleh tambah email lain dipisah koma) |
| `QR_FILE_ID` | File ID, tautan Google Drive, atau nama file gambar QRIS (PNG/JPG) di folder Drive **Aset** (tidak wajib dibagikan publik) |
| `QR_NAMA_MERCHANT` | Nama tampilan merchant/penerbit di halaman bayar |
| `QR_NOMINAL_CATATAN` | Catatan di bawah QR (mis. nominal harus pas, bukti dicek manual) |
| `NOTIF_WA_AKTIF` | `YA` / `TIDAK` — aktifkan konfirmasi pembayaran WA lewat Fonnte |
| `FONNTE_TOKEN` | Token API Fonnte; simpan lewat **Panel Admin → Pengaturan Konfirmasi WA** atau Script Properties (otomatis dipindah aman dari sheet) |
| `WA_GROUP_LINK` | Link bergabung Grup WhatsApp peserta (`https://chat.whatsapp.com/...`). Opsional: tambah key `WA_GROUP_LINK_<JalurID>` untuk link grup khusus per jalur |
| `PORTAL_LOGIN_URL` | Opsional: link login portal belajar di pesan WA (kosong = otomatis pakai `APP_URL`) |

### 3A. Login Google (OAuth 2.0 Server-Side Redirect)

Portal memakai alur **OAuth 2.0 server-side redirect (`doGet`)** agar bebas dari blokir origin iframe `*.script.googleusercontent.com` milik Google Apps Script.

1. Deploy Web App dulu (Bagian 4) untuk mendapatkan URL permanen: `https://script.google.com/macros/s/<DEPLOY_ID>/exec`.
2. Tempel URL `/exec` tersebut ke sheet `Pengaturan` baris `APP_URL`.
3. Buka https://console.cloud.google.com → pilih/buat proyek.
4. **APIs & Services → OAuth consent screen**: pilih External, isi nama aplikasi, email dukungan, dan email developer, lalu simpan. (Jika status masih **Testing**, tambahkan email penguji di **Test users**, atau klik **Publish App** agar semua peserta Gmail bisa masuk.)
5. **Credentials → Create Credentials → OAuth client ID → Web application**.
6. Pada bagian **Authorized redirect URIs** (bukan *Authorized JavaScript origins*), klik **Add URI** lalu tempel persis URL Web App `/exec` Anda:
   ```text
   https://script.google.com/macros/s/<DEPLOY_ID>/exec
   ```
   > Tidak perlu mengisi *Authorized JavaScript origins* (`googleusercontent.com` memang diblokir / dinamis di Apps Script).
7. Salin **Client ID** (berakhiran `.apps.googleusercontent.com`) ke sheet `Pengaturan` baris `GOOGLE_CLIENT_ID`.
8. Salin **Client secret** (`GOCSPX-...`) ke Apps Script **Project Settings → Script Properties** dengan nama `GOOGLE_CLIENT_SECRET` (atau tempel ke sheet `Pengaturan` baris `GOOGLE_CLIENT_SECRET`; saat portal dibuka, sistem otomatis memindahkannya ke Script Properties agar tidak tersimpan polos di sheet).
9. Jalankan fungsi `diagnosaLoginGoogle` dari editor Apps Script lalu baca **Execution Log** untuk memastikan Client ID, Client Secret, dan Redirect URI sudah diterima Google.

### Jika muncul error saat login Google

Jangan menebak: jalankan fungsi `diagnosaLoginGoogle` dari editor Apps Script, lalu baca **Execution Log**:

| Hasil log | Arti | Tindakan |
| --- | --- | --- |
| `SEMUA SIAP` | Client ID, Client Secret, dan Redirect URI sudah valid | Buka ulang portal (pastikan sudah deploy **New version**) |
| `CLIENT ID VALID, TETAPI REDIRECT URI BELUM TERDAFTAR` | Client ID benar, URL `/exec` belum ada di Cloud Console | Tempel URL yang dicetak di log ke Cloud Console → OAuth client → **Authorized redirect URIs** |
| `GOOGLE_CLIENT_SECRET BELUM DIISI` | Secret belum tersimpan | Tempel `GOCSPX-...` ke Script Properties (`GOOGLE_CLIENT_SECRET`) atau sheet `Pengaturan` |
| `CLIENT ID TIDAK DIKENAL GOOGLE` | Client dihapus / salah tempel / bukan tipe Web application | Buat OAuth client baru bertipe **Web application**, pastikan OAuth consent screen sudah disimpan |

> Tanpa `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, dan `APP_URL` yang valid, halaman login menampilkan panduan konfigurasi dan pengguna tidak bisa masuk.

## 4. Deploy Web App

1. Klik **Deploy → New deployment** → ikon gear → pilih **Web app**.
2. **Execute as**: `Me (pemilik)`.
3. **Who has access**: `Anyone` (peserta cukup login Google, tidak perlu ditambahkan sebagai editor).
4. Klik **Deploy**, salin URL Web App.
5. Setiap kali mengubah kode: **Deploy → Manage deployments → Edit → New version** → Deploy. URL utama tetap sama; versi lama tidak terpakai.

> Cold start pertama bisa 5–15 detik setelah lama tidak diakses; itu normal untuk Apps Script.

## 5. Mengisi konten kursus

### Jalur (sheet Jalur atau panel admin Konten)
- Kolom penting: `JalurID`, `Nama`, `DeskripsiSingkat`, `Harga` (angka rupiah), `DurasiMenit`, `Urutan`, `Aktif` (`YA`/`TIDAK`).
- Kartu peserta menampilkan harga; ubah langsung di sheet atau nanti melalui fungsi `adminSimpanJalur`.

### Materi (panel admin **Konten → Tambah / Ubah Materi**)
- **Provider YouTube**: masukkan ID video (11 karakter) atau URL lengkap; sistem otomatis mengambil ID. URL embed: `youtube.com/embed/<ID>?rel=0`.
- **Provider Drive**: masukkan File ID PDF/Drive; pratinjau memakai `drive.google.com/file/d/<ID>/preview`, tombol Unduh memakai `export=download`.
- Tipe `Video` tidak ditampilkan di daftar berkas; tipe `PDF`/`Teks` muncul di tab **Materi & File**.
- Urutan modul dihitung otomatis jika dikosongkan.

### Pengumuman
- Sheet Pengumuman: `Judul`, `Isi`, `Sasaran` (`SEMUA` atau `JalurID`), `Penting` (`YA`/`TIDAK`), `Aktif`.
- Bisa juga lewat fungsi `adminSimpanPengumuman`.

## 6. Alur operasional harian

1. **Admin** buka panel **Kode** → pilih jalur → jumlah (maks 500) → Generate. Bagikan kode 8 karakter ke peserta (tanpa karakter ambigu 0/O/1/I/L).
2. **Peserta** login Google → di halaman **Jalur Belajar** tempel kode pada form **Punya kode redeem?** → akses terbuka otomatis.
3. Tanpa kode: peserta membuka jalur → halaman **Pembayaran QRIS** → bayar sesuai nominal → unggah screenshot bukti (gambar dikompres otomatis di browser, maks ~1280px).
4. **Admin → Verifikasi**: klik gambar bukti untuk pratinjau → **Setujui** (sistem otomatis menerbitkan **Kode Redeem 8 karakter** dan mengirim konfirmasi WhatsApp via **Fonnte** + Email berisi kode redeem, link grup WhatsApp, dan link login portal belajar; tersedia tombol **Kirim Ulang WA** bila perlu) atau **Tolak** (alasan minimal 10 karakter, notifikasi terkirim).
5. Peserta membuka modul, menonton video, klik **Tandai Selesai**; progres persen tersimpan per jalur.

## 7. Fungsi editor untuk pemeliharaan

| Fungsi | Kegunaan |
| --- | --- |
| `setupAppEnvironment()` | Buat/perbaiki folder, spreadsheet, dan header sheet (aman dijalankan ulang) |
| `bootstrapAdmin()` | Jadikan email aktif editor sebagai admin |
| `isiDataContoh()` | Isi jalur, materi, pengumuman contoh (hanya jika sheet kosong) |
| `hapusDataContoh()` | Hapus semua baris berawalan `[CONTOH]` |
| `ujiSistem()` | Cek kelengkapan 10 sheet di Execution Log |
| `diagnosaLoginGoogle()` | Periksa Client ID, Client Secret, dan Redirect URI langsung ke Google; log menunjukkan bagian yang belum beres |
| `diagnosaQris()` | Periksa `QR_FILE_ID` dan akses gambar QRIS di Google Drive; log menampilkan status siap/kendala |
| `diagnosaFonnte()` | Periksa kesiapan `FONNTE_TOKEN`, `NOTIF_WA_AKTIF`, `WA_GROUP_LINK`, dan link login portal |
| `pasangTriggerNotifWA()` | Opsional: pasang trigger 1 menit (`prosesAntrianNotif`) untuk retry otomatis pesan WA yang sempat gagal |
| `setupScaleTurbo()` | **Disarankan**: pasang trigger antrean notifikasi (1 menit) + trigger warmup cache (5 menit) sekaligus menghangatkan cache segera tanpa menyentuh data sheet |
| `warmupCache()` | Hangatkan cache seluruh tabel master, katalog jalur, dan gambar QRIS di `CacheX` |
| `bersihkanSemuaCache()` | Kosongkan semua cache tabel setelah mengubah data langsung secara manual di Google Sheets |

## 8. Struktur data singkat

- **Pengguna**: identitas Google, `Peran` (ADMIN/INSTRUKTUR/PESERTA), `Status` (Aktif/Nonaktif).
- **Akses**: relasi email–jalur, sumber (Redeem/QRIS/Manual), masa berlaku opsional.
- **KodeRedeem**: 8 karakter, status Tersedia/Terpakai/Dibatalkan/Kadaluarsa, batas 5 gagal klaim / 10 menit per email.
- **Pembayaran**: status Menunggu/Terverifikasi/Ditolak, berkas bukti di folder Drive BuktiPembayaran.
- **Progres**: satu baris per email–materi yang ditandai selesai.

## 9. Batasan fase MVP & roadmap fase 2

- Pembayaran QRIS statis **tanpa callback**; verifikasi tetap manual oleh admin (sesuai keputusan desain).
- Notifikasi konfirmasi pembayaran WhatsApp (Fonnte) sudah aktif (termasuk kode redeem otomatis, link grup WA, dan link login portal); blast massal/CRM penuh direncanakan pada fase berikutnya.
- Tab Diskusi belum diaktifkan; belum ada halaman pengelolaan jalur visual (data bisa diubah lewat sheet Jalur).
- Rencana fase 2: notifikasi WA otomatis, diskusi per modul, kebijakan refund, dashboard statistik peserta.

## 10. Troubleshooting cepat

| Gejala | Penyebab & solusi |
| --- | --- |
| Tombol login tidak muncul / minta Client ID | Isi `GOOGLE_CLIENT_ID`, lalu muat ulang halaman |
| `Error 401: invalid_client` | Client ID/Secret tidak cocok atau masih memakai versi deploy lama (GSI iframe) — buat **New version** & cek bagian 3A |
| `Error 400: redirect_uri_mismatch` | URL `/exec` pada `APP_URL` belum persis sama dengan **Authorized redirect URIs** di Cloud Console |
| Login ditolak "Client Secret" / "Client ID tidak cocok" | Periksa `GOOGLE_CLIENT_SECRET` di Script Properties dan `GOOGLE_CLIENT_ID` di sheet Pengaturan |
| Gambar QR tidak muncul | Pastikan `QR_FILE_ID` diisi File ID / tautan file gambar QRIS (PNG/JPG, maks 3 MB) di Drive, lalu buat **New version** pada deployment. Jalankan `diagnosaQris()` di editor untuk cek penyebab pastinya |
| Video modul kosong | ID YouTube salah, atau materi Provider Drive belum diisi File ID |
| Peserta tidak melihat materi setelah Setujui | Cek sheet Akses ada baris dengan status `Aktif` untuk email dan jalur tersebut |
| Perubahan kode tidak terlihat | Buat **New version** pada deployment, bukan sekadar simpan file |
| `Exception: Malformed HTML content` | `Stylesheet.html` harus dibungkus `<style>…</style>` dan `JavaScript.html` dibungkus `<script>…</script>` (sudah ada di file). Jangan menempel CSS/JS telanjang tanpa pembungkus |
| Upload bukti gagal | Ukuran gambar besar ditekan di browser; pastikan folder BuktiPembayaran tidak dipindah dari Drive |
