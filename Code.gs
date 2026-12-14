// =====================================================================
// Portal Belajar Vibe Coding — Kode.gs (Backend Google Apps Script)
// Stack: HtmlService SPA + Google Sheets + Drive + YouTube/Drive embed
// Pola: GAS Instant UX (SPA + cache + batch) · Scale Turbo (CacheX + HMAC)
//       SPA Iframe-safe (tanpa redirect URL) · Web App 4 file modular
// =====================================================================

// ===== BLOK: CONFIG =====
const APP = {
  nama: 'Portal Belajar Vibe Coding',
  judul: 'Portal Belajar Vibe Coding',
  footer: 'Powered by Google Apps Script',
  versi: '1.0.0',
  batasKlaimGagal: 5,        // percobaan gagal per jendela
  jendelaKlaimMenit: 10,
  umurSesiJam: 6,
  maxKodePerBatch: 500
};

const SHEETS = {
  Pengguna:    ['PenggunaID','Email','Nama','FotoURL','Peran','Status','NoWA','OptInWA','TerdaftarPada','TerakhirLogin','Catatan'],
  Jalur:       ['JalurID','Nama','Slug','DeskripsiSingkat','Deskripsi','Harga','DurasiMenit','Level','ThumbnailURL','Urutan','Aktif'],
  Materi:      ['MateriID','JalurID','Judul','Tipe','Provider','SumberID','DurasiMenit','Urutan','Deskripsi','Aktif'],
  Akses:       ['AksesID','Email','JalurID','Sumber','KodeID','PembayaranID','TanggalMulai','Kadaluarsa','Status'],
  KodeRedeem:  ['KodeID','Kode','JalurID','BatchID','Status','EmailPemilik','NamaSaatKlaim','TanggalKlaim','Kadaluarsa','DibuatOleh','DibuatPada'],
  Pembayaran:  ['PembayaranID','Email','JalurID','Nominal','Metode','NamaPengirim','WaktuTransfer','NoReferensi','BuktiFileID','BuktiURL','Status','CatatanAdmin','DiverifikasiOleh','DiverifikasiPada','DibuatPada','NoWA','KodeRedeem','StatusWA'],
  Progres:     ['ProgresID','Email','JalurID','MateriID','TanggalSelesai'],
  Pengumuman:  ['PengumumanID','Judul','Isi','Sasaran','Penting','Aktif','DibuatOleh','DibuatPada'],
  LogAktivitas:['LogID','Waktu','Email','Aksi','RefID','Detail','UserAgent'],
  Pengaturan:  ['Key','Value','Keterangan'],
  AntrianNotif:['AntrianID','Kanal','Tujuan','NamaPenerima','Subjek','Pesan','Event','RefID','Status','Percobaan','Respon','DibuatPada','DikirimPada']
};

const PERAN = { ADMIN: 'ADMIN', INSTRUKTUR: 'INSTRUKTUR', PESERTA: 'PESERTA' };
const STATUS_AKSES = { AKTIF: 'Aktif', CABUT: 'Dicabut' };
// ===== AKHIR BLOK: CONFIG =====


// ===== BLOK: HELPER =====
const _T0_REQ = Date.now();
let _DB_MEMO = null;
let _PROP_MEMO = null;
const _TABEL_MEMO = {};
const _SYNCED_SHEETS = {};
let _NQ_COUNT = 0;

/** TTL cache tabel (detik) di CacheX berversi; otomatis diinvalidasi setiap ada tulis/perbarui. */
const CACHE_TBL_TTL = {
  Pengaturan: 120,
  Jalur: 1800,
  Materi: 1800,
  Pengumuman: 600,
  Pengguna: 600,
  Akses: 600,
  Progres: 300,
  Pembayaran: 120,
  KodeRedeem: 180
};

function prop_(key, def) {
  const props = PropertiesService.getScriptProperties();
  if (!_PROP_MEMO && typeof props.getProperties === 'function') {
    try { _PROP_MEMO = props.getProperties() || {}; } catch (e) { _PROP_MEMO = null; }
  }
  const v = _PROP_MEMO ? _PROP_MEMO[key] : props.getProperty(key);
  return (v === undefined || v === null || v === '') ? (def === undefined ? '' : def) : String(v);
}

function setProp_(key, val) {
  PropertiesService.getScriptProperties().setProperty(key, String(val));
  if (_PROP_MEMO) _PROP_MEMO[key] = String(val);
}

function delProp_(key) {
  PropertiesService.getScriptProperties().deleteProperty(key);
  if (_PROP_MEMO) delete _PROP_MEMO[key];
}

function responOk_(data, pesan, extra) {
  const out = { ok: true, data: data || {}, pesan: pesan || '', ms: Date.now() - _T0_REQ };
  if (_NQ_COUNT > 0) out.nq = _NQ_COUNT;
  if (extra) Object.keys(extra).forEach(function (k) { out[k] = extra[k]; });
  return out;
}
function responErr_(pesan) {
  return { ok: false, data: null, pesan: pesan || 'Terjadi kesalahan sistem.', ms: Date.now() - _T0_REQ };
}

function getDb_() {
  if (_DB_MEMO) return _DB_MEMO;
  const id = prop_('SPREADSHEET_ID');
  if (!id) throw new Error('Database belum dibuat. Jalankan setupAppEnvironment dari editor.');
  _DB_MEMO = SpreadsheetApp.openById(id);
  return _DB_MEMO;
}

function pastikanHeaderSheet_(sh, headers) {
  if (!sh || !headers || !headers.length) return;
  const lastCol = sh.getLastColumn();
  if (lastCol === 0) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    sh.getRange(1, 1, 1, headers.length).setFontWeight('bold');
    sh.setFrozenRows(1);
    return;
  }
  const existing = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(function (x) { return String(x || '').trim(); });
  const kurang = headers.filter(function (h) { return existing.indexOf(h) === -1; });
  if (kurang.length) {
    sh.getRange(1, lastCol + 1, 1, kurang.length).setValues([kurang]);
    sh.getRange(1, lastCol + 1, 1, kurang.length).setFontWeight('bold');
  }
}

function sheet_(nama) {
  const db = getDb_();
  let sh = db.getSheetByName(nama);
  if (!sh) {
    if (nama === 'AntrianNotif' && SHEETS[nama]) {
      sh = db.insertSheet(nama);
      pastikanHeaderSheet_(sh, SHEETS[nama]);
      _SYNCED_SHEETS[nama] = true;
      return sh;
    }
    throw new Error('Sheet "' + nama + '" tidak ditemukan. Jalankan setupAppEnvironment.');
  }
  if (!_SYNCED_SHEETS[nama] && SHEETS[nama]) {
    if (nama === 'Pembayaran' || nama === 'AntrianNotif') {
      pastikanHeaderSheet_(sh, SHEETS[nama]);
    }
    _SYNCED_SHEETS[nama] = true;
  }
  return sh;
}

function versiTabel_(nama) {
  try { return CacheService.getScriptCache().get('ver_tbl_' + nama) || '0'; } catch (e) { return '0'; }
}

function invalidasiTabel_(nama) {
  delete _TABEL_MEMO[nama];
  try {
    const c = CacheService.getScriptCache();
    c.put('ver_tbl_' + nama, String(Date.now()) + '_' + Math.floor(Math.random() * 1000), 21600);
    if (nama === 'Jalur' || nama === 'Materi') CacheX.del('katalog_jalur');
  } catch (e) {}
}

/** Baca tabel dengan cache 2 lapis: memo eksekusi + CacheX berversi (0 baca Sheets saat hangat). */
function bacaTabel_(nama, segar) {
  if (!segar && _TABEL_MEMO[nama]) return _TABEL_MEMO[nama];
  const ttl = CACHE_TBL_TTL[nama] || 0;
  let cKey = '';
  if (!segar && ttl > 0) {
    cKey = 'tbl_' + nama + '_' + versiTabel_(nama);
    const hit = CacheX.get(cKey);
    if (Array.isArray(hit)) {
      _TABEL_MEMO[nama] = hit;
      return hit;
    }
  }
  const sh = sheet_(nama);
  const v = sh.getDataRange().getValues();
  let rows = [];
  if (v.length >= 2) {
    const h = v[0];
    rows = v.slice(1).map(function (r) {
      const o = {};
      h.forEach(function (kolom, i) {
        const val = r[i];
        o[kolom] = (val instanceof Date) ? val.toISOString() : val;
      });
      return o;
    });
  }
  _TABEL_MEMO[nama] = rows;
  if (ttl > 0) {
    if (!cKey) cKey = 'tbl_' + nama + '_' + versiTabel_(nama);
    CacheX.put(cKey, rows, ttl);
  }
  return rows;
}

/** Normalisasi nilai Date → ISO string (kloning dangkal agar mutasi pemanggil aman terhadap memo). */
function rapikan_(records) {
  return records.map(function (r) {
    const o = {};
    Object.keys(r).forEach(function (k) {
      const v = r[k];
      o[k] = (v instanceof Date) ? v.toISOString() : v;
    });
    return o;
  });
}

function idGen_(prefix) {
  const acak = Utilities.getUuid().replace(/-/g, '').slice(0, 8).toUpperCase();
  return prefix + '-' + acak;
}

function nowIso_() { return new Date().toISOString(); }

/** Tulis banyak baris sekaligus ke akhir sheet (batch setValues, selalu cocok dengan header sheet). */
function tulisBatch_(nama, baris) {
  if (!baris || !baris.length) return 0;
  const sh = sheet_(nama);
  if (SHEETS[nama]) pastikanHeaderSheet_(sh, SHEETS[nama]);
  const h = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(function (x) { return String(x || '').trim(); });
  const mulai = sh.getLastRow() + 1;
  const data = baris.map(function (b) { return h.map(function (k) { return b[k] !== undefined ? b[k] : ''; }); });
  sh.getRange(mulai, 1, data.length, h.length).setValues(data);
  invalidasiTabel_(nama);
  return data.length;
}

/** Perbarui banyak baris berdasarkan peta kunci → patch dalam 1 blok kontigu setValues (Scale Turbo). */
function perbaruiBanyakBaris_(nama, kolomKunci, patchByKey) {
  const keys = Object.keys(patchByKey || {});
  if (!keys.length) return 0;
  const sh = sheet_(nama);
  const v = sh.getDataRange().getValues();
  if (v.length < 2) return 0;
  const h = v[0];
  const ki = h.indexOf(kolomKunci);
  if (ki === -1) return 0;
  let min = Infinity, max = -1, diubah = 0;
  for (let i = 1; i < v.length; i++) {
    const patch = patchByKey[String(v[i][ki])];
    if (!patch) continue;
    Object.keys(patch).forEach(function (k) {
      const ci = h.indexOf(k);
      if (ci > -1) v[i][ci] = patch[k];
    });
    min = Math.min(min, i); max = Math.max(max, i);
    diubah++;
  }
  if (max > -1) {
    sh.getRange(min + 1, 1, max - min + 1, h.length).setValues(v.slice(min, max + 1));
    invalidasiTabel_(nama);
  }
  return diubah;
}

/** Perbarui baris berdasarkan kunci, tulis blok kontigu (bukan seluruh sheet). */
function perbaruiBaris_(nama, kolomKunci, nilaiKunci, patch) {
  const m = {};
  m[String(nilaiKunci)] = patch;
  return perbaruiBanyakBaris_(nama, kolomKunci, m);
}

// ---- CacheX: pecah nilai > 50 KB agar tidak gagal diam (batas 100 KB) ----
const CacheX = {
  SZ: 50000,
  c: function () { return CacheService.getScriptCache(); },
  get: function (key) {
    try {
      const c = this.c(), head = c.get(key);
      if (head == null) return null;
      if (head.indexOf('__chunks:') !== 0) return JSON.parse(head);
      const n = +head.slice(9), keys = [];
      for (let i = 0; i < n; i++) keys.push(key + '#' + i);
      const parts = c.getAll(keys);
      let s = '';
      for (let i = 0; i < n; i++) { if (parts[keys[i]] == null) return null; s += parts[keys[i]]; }
      return JSON.parse(s);
    } catch (e) { return null; }
  },
  put: function (key, val, ttl) {
    try {
      const s = JSON.stringify(val), c = this.c();
      if (s.length <= this.SZ) { c.put(key, s, ttl); return true; }
      const n = Math.ceil(s.length / this.SZ);
      if (n > 20) return false;
      const m = {};
      for (let i = 0; i < n; i++) m[key + '#' + i] = s.substr(i * this.SZ, this.SZ);
      c.putAll(m, ttl);
      c.put(key, '__chunks:' + n, ttl);
      return true;
    } catch (e) { return false; }
  },
  del: function (key) {
    try {
      const c = this.c(), head = c.get(key);
      if (head && head.indexOf('__chunks:') === 0) {
        const n = +head.slice(9), keys = [];
        for (let i = 0; i < n; i++) keys.push(key + '#' + i);
        c.removeAll(keys);
      }
      c.remove(key);
    } catch (e) {}
  }
};

function ambilPengaturan_(key) {
  const rows = bacaTabel_('Pengaturan');
  const found = rows.filter(function (r) { return r.Key === key; })[0];
  return found ? String(found.Value || '') : '';
}
function setPengaturan_(key, value, keterangan) {
  const rows = bacaTabel_('Pengaturan', true);
  const idx = rows.findIndex(function (r) { return r.Key === key; });
  if (idx > -1) {
    perbaruiBaris_('Pengaturan', 'Key', key, { Value: value });
  } else {
    tulisBatch_('Pengaturan', [{ Key: key, Value: value, Keterangan: keterangan || '' }]);
  }
}

function logAktivitas_(email, aksi, refId, detail) {
  try {
    tulisBatch_('LogAktivitas', [{
      LogID: idGen_('LOG'), Waktu: nowIso_(), Email: email || '', Aksi: aksi,
      RefID: refId || '', Detail: detail || '', UserAgent: ''
    }]);
  } catch (e) { /* log tidak boleh menggagalkan transaksi */ }
}

/** Antrekan email ke AntrianNotif (non-blocking) agar tidak memperlambat respons user. */
function antrekanEmail_(ke, subjek, isi, event, refId) {
  if (!ke || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(ke)) return null;
  const antrianId = idGen_('ANT');
  tulisBatch_('AntrianNotif', [{
    AntrianID: antrianId, Kanal: 'EMAIL', Tujuan: String(ke).trim(), NamaPenerima: '',
    Subjek: String(subjek || ''), Pesan: String(isi || ''), Event: event || 'EMAIL', RefID: refId || '',
    Status: 'Antri', Percobaan: 0, Respon: '', DibuatPada: nowIso_(), DikirimPada: ''
  }]);
  setProp_('ANTRIAN_ADA', '1');
  _NQ_COUNT++;
  return { antrianId: antrianId };
}

/** Email transaksional: default tunda via AntrianNotif (non-blocking), atau kirim langsung bila langsung=true. */
function kirimEmailAman_(ke, subjek, isi, refId, langsung) {
  try {
    if (!ke || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(ke)) return;
    if (!langsung) {
      antrekanEmail_(ke, subjek, isi, 'EMAIL', refId || '');
      return;
    }
    MailApp.sendEmail({ to: ke, subject: subjek, htmlBody: isi, replyTo: ambilPengaturan_('EMAIL_ADMIN') || '' });
  } catch (e) { logAktivitas_('', 'EMAIL_GAGAL', refId || '', e.message); }
}
// ===== AKHIR BLOK: HELPER =====


// ===== BLOK: SETUP =====
function setupAppEnvironment() {
  try {
    const lock = LockService.getScriptLock();
    lock.waitLock(30000);
    const props = PropertiesService.getScriptProperties();

    // 1. Folder Drive
    let rootId = props.getProperty('ROOT_FOLDER_ID');
    let root;
    if (!rootId) { root = DriveApp.createFolder('PortalBelajarVibeCoding'); rootId = root.getId(); props.setProperty('ROOT_FOLDER_ID', rootId); }
    else root = DriveApp.getFolderById(rootId);

    const folderMap = {
      ASET_FOLDER_ID: 'Aset',
      MATERI_FOLDER_ID: 'MateriPDF',
      BUKTI_FOLDER_ID: 'BuktiPembayaran'
    };
    Object.keys(folderMap).forEach(function (key) {
      let fid = props.getProperty(key);
      if (!fid) {
        const f = root.createFolder(folderMap[key]);
        fid = f.getId(); props.setProperty(key, fid);
      }
    });

    // 2. Spreadsheet
    let ssId = props.getProperty('SPREADSHEET_ID');
    let ss;
    if (!ssId) {
      ss = SpreadsheetApp.create('DB — Portal Belajar Vibe Coding');
      DriveApp.getFileById(ss.getId()).moveTo(root);
      ssId = ss.getId(); props.setProperty('SPREADSHEET_ID', ssId);
    } else ss = SpreadsheetApp.openById(ssId);

    // 3. Sheet + header
    Object.keys(SHEETS).forEach(function (nama) { initSheet_(ss, nama, SHEETS[nama]); });
    const def = ss.getSheetByName('Sheet1') || ss.getSheetByName('Sheet 1');
    if (def && ss.getSheets().length > 1) ss.deleteSheet(def);

    // 4. Pengaturan default
    const defaults = [
      ['NAMA_APP', APP.nama, 'Nama aplikasi di header'],
      ['EMAIL_ADMIN', '', 'Email admin utama (diisi pemilik; dipisah koma jika lebih dari satu)'],
      ['QR_FILE_ID', '', 'ID gambar QRIS di Drive folder Aset'],
      ['QR_NAMA_MERCHANT', '', 'Nama merchant yang tampil di halaman bayar'],
      ['QR_NOMINAL_CATATAN', 'Bayar tepat sesuai nominal. Bukti diperiksa manual oleh admin.', 'Catatan di halaman bayar'],
      ['GOOGLE_CLIENT_ID', '', 'Client ID OAuth Google (Web application) untuk tombol Masuk dengan Google'],
      ['GOOGLE_CLIENT_SECRET', '', 'Client Secret OAuth Google (GOCSPX-...; otomatis dipindah aman ke Script Properties)'],
      ['APP_URL', '', 'URL web app /exec setelah deploy (wajib didaftarkan di Authorized redirect URIs)'],
      ['NOTIF_WA_AKTIF', 'YA', 'Aktifkan konfirmasi pembayaran WhatsApp via Fonnte (YA/TIDAK)'],
      ['FONNTE_TOKEN', '', 'Token API Fonnte (otomatis dipindah aman ke Script Properties)'],
      ['WA_GROUP_LINK', '', 'Link bergabung Grup WhatsApp peserta (contoh: https://chat.whatsapp.com/...)'],
      ['PORTAL_LOGIN_URL', '', 'Link login portal belajar untuk pesan WA (kosong = otomatis pakai APP_URL)'],
      ['SESSION_SECRET', '', 'Dibuat otomatis jika kosong']
    ];
    const existing = bacaTabel_('Pengaturan').map(function (r) { return r.Key; });
    defaults.forEach(function (d) {
      if (existing.indexOf(d[0]) === -1) tulisBatch_('Pengaturan', [{ Key: d[0], Value: d[1], Keterangan: d[2] }]);
    });

    if (!props.getProperty('SESSION_SECRET')) {
      props.setProperty('SESSION_SECRET', Utilities.getUuid() + Utilities.getUuid());
    }

    lock.releaseLock();
    Logger.log('Setup selesai. Spreadsheet: ' + ss.getUrl());
    return responOk_({ spreadsheetUrl: ss.getUrl() }, 'Setup environment selesai.');
  } catch (e) {
    return responErr_(e.message);
  }
}

function initSheet_(ss, nama, headers) {
  let sh = ss.getSheetByName(nama);
  if (!sh) {
    sh = ss.insertSheet(nama);
  }
  pastikanHeaderSheet_(sh, headers);
}

/** Bootstrap: dijalankan dari editor sekali untuk menjadikan email Anda admin. */
function bootstrapAdmin() {
  const email = Session.getActiveUser().getEmail();
  if (!email) throw new Error('Jalankan fungsi ini dari editor Apps Script, bukan dari browser.');
  setPengaturan_('EMAIL_ADMIN', email, 'Email admin utama');
  const rows = bacaTabel_('Pengguna');
  const ada = rows.filter(function (r) { return String(r.Email).toLowerCase() === email.toLowerCase(); })[0];
  if (!ada) {
    tulisBatch_('Pengguna', [{
      PenggunaID: idGen_('PGN'), Email: email, Nama: 'Admin', Peran: PERAN.ADMIN,
      Status: 'Aktif', TerdaftarPada: nowIso_(), TerakhirLogin: nowIso_()
    }]);
  } else {
    perbaruiBaris_('Pengguna', 'Email', email, { Peran: PERAN.ADMIN, Status: 'Aktif' });
  }
  Logger.log('Admin terdaftar: ' + email);
}

/** Data contoh realistis (boleh dihapus dengan hapusDataContoh). Hanya mengisi sheet kosong. */
function isiDataContoh() {
  if (bacaTabel_('Jalur').length === 0) {
    tulisBatch_('Jalur', [
      { JalurID: 'JLR-APP01', Nama: 'Apps Script: Bikin Aplikasi Pertama', Slug: 'apps-script', DeskripsiSingkat: 'Bangun aplikasi web tanpa server dengan Google Apps Script.', Deskripsi: 'Mulai dari spreadsheet, form, hingga web app.', Harga: 149000, DurasiMenit: 180, Level: 'Pemula', Urutan: 1, Aktif: 'YA' },
      { JalurID: 'JLR-LP01', Nama: 'Landing Page & Website', Slug: 'landing-page', DeskripsiSingkat: 'Buat halaman profesional dari nol.', Deskripsi: 'Struktur HTML, gaya CSS, dan deploy gratis.', Harga: 149000, DurasiMenit: 150, Level: 'Pemula', Urutan: 2, Aktif: 'YA' },
      { JalurID: 'JLR-VID01', Nama: 'Konten Kreator Video', Slug: 'konten-video', DeskripsiSingkat: 'Produksi dan distribusi video edukatif.', Deskripsi: 'Naskah, rekam, edit, dan unggah.', Harga: 249000, DurasiMenit: 210, Level: 'Menengah', Urutan: 3, Aktif: 'YA' },
      { JalurID: 'JLR-PAKET', Nama: 'Paket Lengkap Semua Jalur', Slug: 'paket-lengkap', DeskripsiSingkat: 'Akses semua materi dalam satu paket.', Deskripsi: 'Semua jalur dengan harga hemat.', Harga: 399000, DurasiMenit: 540, Level: 'Pemula', Urutan: 4, Aktif: 'YA' }
    ].map(function (r) { r.DeskripsiSingkat = '[CONTOH] ' + r.DeskripsiSingkat; return r; }));
  }
  if (bacaTabel_('Materi').length === 0) {
    const m = [];
    const judul = [
      ['JLR-APP01', 'Pengenalan Google Apps Script', 'Video', 'YouTube', ''],
      ['JLR-APP01', 'Struktur Dasar & Editor', 'Video', 'YouTube', ''],
      ['JLR-APP01', 'Membaca dan Menulis Spreadsheet', 'Video', 'YouTube', ''],
      ['JLR-LP01', 'Anatomi Halaman Landing Page', 'Video', 'YouTube', ''],
      ['JLR-LP01', 'Layout Hero Section yang Responsif', 'Video', 'YouTube', ''],
      ['JLR-VID01', 'Menulis Naskah Video yang Jelas', 'Video', 'YouTube', ''],
      ['JLR-VID01', 'Rekam dengan Ponsel', 'Video', 'YouTube', ''],
      ['JLR-LP01', 'Deploy Website Statis Gratis', 'Video', 'YouTube', '']
    ];
    judul.forEach(function (x, i) {
      m.push({ MateriID: 'MTR-C' + ('000' + (i + 1)).slice(-3), JalurID: x[0], Judul: '[CONTOH] ' + x[1], Tipe: x[2], Provider: x[3], SumberID: x[4], DurasiMenit: 12 + i, Urutan: i + 1, Deskripsi: 'Materi contoh.', Aktif: 'YA' });
    });
    tulisBatch_('Materi', m);
  }
  if (bacaTabel_('Pengumuman').length === 0) {
    tulisBatch_('Pengumuman', [
      { PengumumanID: 'PGM-C1', Judul: '[CONTOH] Kelas baru: Konten Kreator Video', Isi: 'Materi mingguan pertama sudah tayang untuk peserta jalur video.', Sasaran: 'SEMUA', Penting: 'YA', Aktif: 'YA', DibuatOleh: 'admin', DibuatPada: nowIso_() },
      { PengumumanID: 'PGM-C2', Judul: '[CONTOH] Jam live tiap Rabu', Isi: 'Sesi tanya jawab langsung pukul 19.30 WIB.', Sasaran: 'SEMUA', Penting: 'TIDAK', Aktif: 'YA', DibuatOleh: 'admin', DibuatPada: nowIso_() }
    ]);
  }
  Logger.log('Data contoh selesai diisi (hanya jika sheet kosong).');
}

function hapusDataContoh() {
  ['Jalur', 'Materi', 'Pengumuman'].forEach(function (nama) {
    const sh = sheet_(nama), v = sh.getDataRange().getValues();
    const h = v[0], idx = nama === 'Jalur' ? h.indexOf('Nama') : (nama === 'Materi' ? h.indexOf('Judul') : h.indexOf('Judul'));
    for (let i = v.length - 1; i >= 1; i--) {
      if (String(v[i][idx]).indexOf('[CONTOH]') === 0) sh.deleteRow(i + 1);
    }
  });
  bersihkanSemuaCache();
  Logger.log('Data contoh dihapus.');
}

function ujiSistem() {
  ['Pengguna', 'Jalur', 'Materi', 'Akses', 'KodeRedeem', 'Pembayaran', 'Progres', 'Pengumuman', 'LogAktivitas', 'Pengaturan', 'AntrianNotif'].forEach(function (n) {
    const sh = getDb_().getSheetByName(n);
    Logger.log((sh ? 'LULUS' : 'GAGAL') + ' sheet ' + n);
  });
  Logger.log('Cek fungsi baca: daftarJalur, muatAwal, adminRingkasan');
}
// ===== AKHIR BLOK: SETUP =====


// ===== BLOK: AUTH =====
/** Bersihkan Client ID dari spasi, kutip, atau tempelan URL/secret. */
function bersihkanClientId_(raw) {
  let v = String(raw == null ? '' : raw).replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
  v = v.replace(/^["'`<>]+|["'`<>]+$/g, '').trim();
  const m = v.match(/([0-9]{6,}-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com)/);
  if (m) return m[1];
  const s = v.match(/client_id=([^&\s]+)/i);
  if (s) return s[1].trim();
  return v.replace(/\s+/g, '');
}

/** Validasi bentuk Client ID OAuth Web application + kenali salah-tempel umum. */
function periksaClientId_(cid) {
  if (!cid) return 'GOOGLE_CLIENT_ID masih kosong di sheet Pengaturan. Isi dengan Client ID OAuth bertipe Web application.';
  if (/^GOCSPX-/i.test(cid)) return 'Yang terisi adalah Client SECRET (GOCSPX-...), bukan Client ID. Ambil nilai "Client ID" yang berakhiran .apps.googleusercontent.com.';
  if (/^[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(cid)) {
    return '';
  }
  return 'Format Client ID tidak dikenali: "' + cid.slice(0, 60) + '". Nilai harus berbentuk 1234567890-abcdefg.apps.googleusercontent.com dan berasal dari OAuth client bertipe Web application.';
}

/** Bersihkan Client Secret dari spasi/kutip/karakter tak terlihat. */
function bersihkanClientSecret_(raw) {
  let v = String(raw == null ? '' : raw).replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
  v = v.replace(/^["'`<>]+|["'`<>]+$/g, '').trim();
  if (/^\[TERSIMPAN/i.test(v)) return '';
  return v.replace(/\s+/g, '');
}

/**
 * Ambil Client Secret dari Script Properties.
 * Jika admin menempelkan secret di sheet Pengaturan baris GOOGLE_CLIENT_SECRET,
 * otomatis dipindah ke Script Properties dan sel di sheet diganti penanda aman.
 */
function ambilClientSecret_() {
  const props = PropertiesService.getScriptProperties();
  const dariSheet = bersihkanClientSecret_(ambilPengaturan_('GOOGLE_CLIENT_SECRET'));
  if (dariSheet) {
    setProp_('GOOGLE_CLIENT_SECRET', dariSheet);
    try {
      perbaruiBaris_('Pengaturan', 'Key', 'GOOGLE_CLIENT_SECRET', { Value: '[TERSIMPAN DI SCRIPT PROPERTIES]' });
    } catch (e) {}
    return dariSheet;
  }
  return bersihkanClientSecret_(prop_('GOOGLE_CLIENT_SECRET'));
}

/** Jalankan dari editor jika ingin menyimpan Client Secret langsung ke Script Properties. */
function simpanClientSecretGoogle(secret) {
  const bersih = bersihkanClientSecret_(secret);
  if (!bersih) throw new Error('Client Secret tidak boleh kosong.');
  PropertiesService.getScriptProperties().setProperty('GOOGLE_CLIENT_SECRET', bersih);
  Logger.log('GOOGLE_CLIENT_SECRET tersimpan aman di Script Properties.');
}

/** Normalisasi URL Web App untuk dipakai sebagai Redirect URI OAuth 2.0. */
function bersihkanAppUrl_(raw) {
  let v = String(raw == null ? '' : raw).replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
  v = v.replace(/^["'`<>]+|["'`<>]+$/g, '').trim();
  if (!v) return '';
  v = v.split('#')[0].split('?')[0].replace(/\/+$/, '');
  v = v.replace(/\/macros\/u\/\d+\/s\//, '/macros/s/');
  return v;
}

/** Redirect URI tetap di script.google.com (bukan origin iframe googleusercontent.com). */
function ambilRedirectUri_() {
  const dariSheet = bersihkanAppUrl_(ambilPengaturan_('APP_URL'));
  if (dariSheet && /^https:\/\//i.test(dariSheet)) return dariSheet;
  try {
    const autoUrl = bersihkanAppUrl_(ScriptApp.getService().getUrl() || '');
    if (autoUrl && /^https:\/\//i.test(autoUrl)) return autoUrl;
  } catch (e) {}
  return '';
}

function buatOAuthState_() {
  const nonce = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
  const ts = Date.now();
  const payload = nonce + '.' + ts;
  const sig = _hmac('oauth_state|' + payload).slice(0, 24);
  try { CacheService.getScriptCache().put('oauth_st_' + nonce, '1', 900); } catch (e) {}
  return payload + '.' + sig;
}

function verifikasiOAuthState_(state) {
  const parts = String(state || '').split('.');
  if (parts.length !== 3) return { status: 'invalid' };
  const nonce = parts[0], ts = Number(parts[1]), sig = parts[2];
  if (!nonce || !ts || !sig) return { status: 'invalid' };
  if (_hmac('oauth_state|' + nonce + '.' + ts).slice(0, 24) !== sig) return { status: 'invalid' };
  const cache = CacheService.getScriptCache();
  if (cache.get('oauth_done_' + nonce)) return { status: 'used', nonce: nonce };
  if (Date.now() - ts > 15 * 60 * 1000 || ts > Date.now() + 60000) return { status: 'expired', nonce: nonce };
  return { status: 'ok', nonce: nonce };
}

function buatUrlLoginGoogle_(clientId, redirectUri) {
  if (!clientId || !redirectUri) return '';
  const state = buatOAuthState_();
  return 'https://accounts.google.com/o/oauth2/v2/auth' +
    '?client_id=' + encodeURIComponent(clientId) +
    '&redirect_uri=' + encodeURIComponent(redirectUri) +
    '&response_type=code' +
    '&scope=' + encodeURIComponent('openid email profile') +
    '&state=' + encodeURIComponent(state) +
    '&prompt=select_account';
}

function konfigPublik() {
  try {
    const set = {};
    bacaTabel_('Pengaturan').forEach(function (r) { set[String(r.Key)] = String(r.Value == null ? '' : r.Value); });
    const cid = bersihkanClientId_(set.GOOGLE_CLIENT_ID || '');
    const cidErr = periksaClientId_(cid);
    const clientSecretAda = !!ambilClientSecret_();
    const redirectUri = ambilRedirectUri_();
    const siapOAuth = !cidErr && !!cid && clientSecretAda && !!redirectUri;
    const rawQr = set.QR_FILE_ID || prop_('QR_FILE_ID') || '';
    const qr = parseSumberQr_(rawQr);
    return responOk_({
      nama: set.NAMA_APP || APP.nama,
      clientId: cidErr ? '' : cid,
      clientIdTerbaca: cid,
      clientIdError: cidErr && cid ? cidErr : '',
      clientIdKosong: !cid,
      clientSecretAda: clientSecretAda,
      redirectUri: redirectUri,
      redirectUriDev: /\/dev$/i.test(redirectUri),
      googleAuthUrl: siapOAuth ? buatUrlLoginGoogle_(cid, redirectUri) : '',
      qrTersedia: !!(qr.fileId || qr.url || qr.namaFile),
      qrFileId: qr.fileId || '',
      qrNamaMerchant: set.QR_NAMA_MERCHANT || '',
      catatanBayar: set.QR_NOMINAL_CATATAN || '',
      footer: APP.footer
    });
  } catch (e) { return responErr_(e.message); }
}

/**
 * Diagnosa konfigurasi login Google (OAuth 2.0 server-side redirect).
 * Jalankan dari editor Apps Script, lalu baca Execution Log.
 */
function diagnosaLoginGoogle() {
  invalidasiTabel_('Pengaturan');
  const cid = bersihkanClientId_(ambilPengaturan_('GOOGLE_CLIENT_ID'));
  const secret = ambilClientSecret_();
  const redirectUri = ambilRedirectUri_();

  Logger.log('1) Client ID terbaca  : ' + (cid || '(kosong)'));
  Logger.log('2) Client Secret      : ' + (secret ? ('TERSIMPAN (' + secret.slice(0, 7) + '****)') : '(BELUM DIISI)'));
  Logger.log('3) Redirect URI aktif : ' + (redirectUri || '(kosong — isi APP_URL di sheet Pengaturan)'));

  const salahFormat = periksaClientId_(cid);
  if (salahFormat) { Logger.log('HASIL: FORMAT CLIENT ID SALAH -> ' + salahFormat); return salahFormat; }
  if (!secret) {
    Logger.log('HASIL: GOOGLE_CLIENT_SECRET BELUM DIISI.');
    Logger.log('Salin "Client secret" (GOCSPX-...) dari Cloud Console -> Credentials -> OAuth client yang sama,');
    Logger.log('lalu tempel ke Project Settings -> Script Properties dengan key GOOGLE_CLIENT_SECRET');
    Logger.log('(atau tempel ke sheet Pengaturan baris GOOGLE_CLIENT_SECRET; sistem otomatis memindahkannya ke Script Properties).');
  }
  if (!redirectUri) {
    Logger.log('HASIL: APP_URL / Redirect URI masih kosong. Deploy Web App lalu isi URL /exec ke sheet Pengaturan baris APP_URL.');
    return 'missing_redirect_uri';
  }
  if (/\/dev$/i.test(redirectUri)) {
    Logger.log('CATATAN: Redirect URI berakhiran /dev (Test deployment). Untuk produksi, isi APP_URL di sheet Pengaturan dengan URL /exec.');
  }

  const url = 'https://accounts.google.com/o/oauth2/v2/auth' +
    '?client_id=' + encodeURIComponent(cid) +
    '&redirect_uri=' + encodeURIComponent(redirectUri) +
    '&response_type=code&scope=openid%20email%20profile&prompt=none';
  let kode = '';
  try {
    const r = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
    const body = r.getContentText() || '';
    Logger.log('HTTP status akhir: ' + r.getResponseCode());
    const m = body.match(/\b(invalid_client|unauthorized_client|redirect_uri_mismatch|access_denied|org_internal|admin_policy_enforced|invalid_request)\b/i);
    kode = m ? String(m[1]).toLowerCase() : '';
  } catch (e) {
    Logger.log('HASIL: GAGAL MENGHUBUNGI GOOGLE -> ' + e.message);
    return 'gagal';
  }

  if (kode === 'invalid_client' || kode === 'unauthorized_client') {
    Logger.log('HASIL: CLIENT ID TIDAK DIKENAL GOOGLE (' + kode + ').');
    Logger.log('Pastikan OAuth client bertipe Web application masih aktif dan OAuth consent screen sudah disimpan.');
    return 'invalid_client';
  }
  if (kode === 'redirect_uri_mismatch') {
    Logger.log('HASIL: CLIENT ID VALID, TETAPI REDIRECT URI BELUM TERDAFTAR.');
    Logger.log('Tambahkan persis URL berikut ke Cloud Console -> Credentials -> OAuth client -> Authorized redirect URIs:');
    Logger.log('  ' + redirectUri);
    Logger.log('(Anda TIDAK perlu mengisi Authorized JavaScript origins / googleusercontent.com.)');
    return 'redirect_uri_mismatch';
  }
  if (!kode) {
    Logger.log(secret
      ? 'HASIL: SEMUA SIAP — Client ID, Client Secret, dan Redirect URI sudah diterima Google.'
      : 'HASIL: Client ID & Redirect URI VALID. Tinggal isi GOOGLE_CLIENT_SECRET lalu deploy versi baru.');
    return secret ? 'valid' : 'missing_client_secret';
  }
  Logger.log('HASIL: error lain -> ' + kode + '. Periksa status OAuth consent screen (Testing/Published).');
  return kode;
}

function _secret() {
  let s = prop_('SESSION_SECRET');
  if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); setProp_('SESSION_SECRET', s); }
  return s;
}

function _hmac(pesan) {
  const bytes = Utilities.computeHmacSignature(Utilities.MacAlgorithm.HMAC_SHA_256, pesan, _secret());
  return bytes.map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}

function buatTokenSesi_(email) {
  const detik = Math.min(APP.umurSesiJam * 3600, 21600);
  const exp = Date.now() + detik * 1000;
  const pesan = email.toLowerCase() + '|' + exp;
  return pesan + '|' + _hmac(pesan);
}

/** Ekstrak profil dari id_token yang diterima langsung lewat HTTPS dari token endpoint Google. */
function ekstrakProfilDariIdToken_(idToken, clientId) {
  const parts = String(idToken || '').split('.');
  if (parts.length !== 3) throw new Error('Format ID token Google tidak valid.');
  const payload = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[1])).getDataAsString('UTF-8'));
  if (payload.aud !== clientId) throw new Error('Client ID tidak cocok dengan token Google.');
  if (payload.iss !== 'https://accounts.google.com' && payload.iss !== 'accounts.google.com') {
    throw new Error('Penerbit token Google tidak valid.');
  }
  if (Number(payload.exp) * 1000 < Date.now()) throw new Error('Sesi Google kedaluwarsa, silakan masuk ulang.');
  if (!payload.email || payload.email_verified === false) throw new Error('Email Google belum terverifikasi.');
  return { email: String(payload.email).toLowerCase(), nama: payload.name || payload.email, foto: payload.picture || '' };
}

/** Simpan/perbarui pengguna Google di sheet Pengguna dan terbitkan token sesi aplikasi. */
function masukDariProfilGoogle_(g) {
  const rows = bacaTabel_('Pengguna');
  const adminList = ambilPengaturan_('EMAIL_ADMIN').split(',').map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean);
  const isAdmin = adminList.indexOf(g.email) > -1;
  const user = rows.filter(function (r) { return String(r.Email).toLowerCase() === g.email; })[0];
  if (!user) {
    tulisBatch_('Pengguna', [{
      PenggunaID: idGen_('PGN'), Email: g.email, Nama: g.nama, FotoURL: g.foto,
      Peran: isAdmin ? PERAN.ADMIN : PERAN.PESERTA, Status: 'Aktif', TerdaftarPada: nowIso_(), TerakhirLogin: nowIso_()
    }]);
  } else if (user.Status === 'Nonaktif') {
    throw new Error('Akun Anda dinonaktifkan. Silakan hubungi admin.');
  } else {
    const patch = { TerakhirLogin: nowIso_(), Nama: g.nama, FotoURL: g.foto };
    if (isAdmin && user.Peran !== PERAN.ADMIN) patch.Peran = PERAN.ADMIN;
    perbaruiBaris_('Pengguna', 'Email', user.Email, patch);
  }
  const token = buatTokenSesi_(g.email);
  logAktivitas_(g.email, 'LOGIN', '', 'Masuk berhasil');
  return { token: token, profil: profilRingkas_(g.email) };
}

/** Selesaikan callback OAuth 2.0 di doGet(e) saat Google mengembalikan ?code=...&state=... */
function selesaikanOAuthCallback_(params) {
  try {
    if (params.error) {
      if (String(params.error) === 'access_denied') {
        return { ok: false, token: '', profil: null, error: 'Login Google dibatalkan. Silakan coba lagi.', staleReload: false };
      }
      return { ok: false, token: '', profil: null, error: 'Login Google ditolak: ' + String(params.error), staleReload: false };
    }
    const st = verifikasiOAuthState_(params.state);
    if (st.status === 'used') {
      return { ok: false, token: '', profil: null, error: '', staleReload: true };
    }
    if (st.status !== 'ok') {
      return { ok: false, token: '', profil: null, error: 'Sesi login Google kedaluwarsa. Silakan klik tombol Masuk dengan Google lagi.', staleReload: false };
    }

    const clientId = bersihkanClientId_(ambilPengaturan_('GOOGLE_CLIENT_ID'));
    const clientSecret = ambilClientSecret_();
    const redirectUri = ambilRedirectUri_();
    if (!clientId || !clientSecret || !redirectUri) {
      return { ok: false, token: '', profil: null, error: 'Konfigurasi OAuth Google belum lengkap (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, atau APP_URL).', staleReload: false };
    }

    const resp = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', {
      method: 'post',
      payload: {
        code: String(params.code),
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code'
      },
      muteHttpExceptions: true
    });
    const status = resp.getResponseCode();
    let body = {};
    try { body = JSON.parse(resp.getContentText() || '{}'); } catch (e) {}

    if (status !== 200) {
      const errCode = String(body.error || '');
      if (errCode === 'invalid_grant') {
        return { ok: false, token: '', profil: null, error: 'Kode login Google sudah terpakai atau kedaluwarsa. Silakan masuk lagi.', staleReload: true };
      }
      if (errCode === 'invalid_client') {
        return { ok: false, token: '', profil: null, error: 'Client ID atau Client Secret Google tidak cocok. Periksa GOOGLE_CLIENT_SECRET di Script Properties / sheet Pengaturan.', staleReload: false };
      }
      if (errCode === 'redirect_uri_mismatch') {
        return { ok: false, token: '', profil: null, error: 'Redirect URI belum cocok. Pastikan ' + redirectUri + ' terdaftar di Cloud Console → Authorized redirect URIs.', staleReload: false };
      }
      return { ok: false, token: '', profil: null, error: 'Gagal verifikasi login Google (' + (errCode || ('HTTP ' + status)) + ').', staleReload: false };
    }

    try {
      const cache = CacheService.getScriptCache();
      cache.remove('oauth_st_' + st.nonce);
      cache.put('oauth_done_' + st.nonce, '1', 600);
    } catch (e) {}

    let g = null;
    if (body.id_token) {
      g = ekstrakProfilDariIdToken_(body.id_token, clientId);
    } else if (body.access_token) {
      const ui = UrlFetchApp.fetch('https://openidconnect.googleapis.com/v1/userinfo', {
        headers: { Authorization: 'Bearer ' + body.access_token },
        muteHttpExceptions: true
      });
      if (ui.getResponseCode() !== 200) throw new Error('Gagal membaca profil akun Google.');
      const u = JSON.parse(ui.getContentText() || '{}');
      if (!u.email || u.email_verified === false) throw new Error('Email Google belum terverifikasi.');
      g = { email: String(u.email).toLowerCase(), nama: u.name || u.email, foto: u.picture || '' };
    } else {
      throw new Error('Google tidak mengembalikan identitas pengguna.');
    }

    const hasil = masukDariProfilGoogle_(g);
    return { ok: true, token: hasil.token, profil: hasil.profil, error: '', staleReload: false };
  } catch (e) {
    return { ok: false, token: '', profil: null, error: e.message || 'Gagal menyelesaikan login Google.', staleReload: false };
  }
}

function verifikasiGoogleToken_(credential) {
  const clientId = bersihkanClientId_(ambilPengaturan_('GOOGLE_CLIENT_ID'));
  if (!clientId) throw new Error('Konfigurasi GOOGLE_CLIENT_ID belum diisi. Hubungi admin.');
  const r = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(credential), { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('Token Google tidak valid.');
  const payload = JSON.parse(r.getContentText());
  if (payload.aud !== clientId) throw new Error('Client ID tidak cocok dengan token.');
  if (Number(payload.exp) * 1000 < Date.now()) throw new Error('Sesi Google kedaluwarsa, silakan masuk ulang.');
  if (!payload.email || payload.email_verified === false) throw new Error('Email Google belum terverifikasi.');
  return { email: String(payload.email).toLowerCase(), nama: payload.name || payload.email, foto: payload.picture || '' };
}

function verifikasiGoogle(credential) {
  try {
    const g = verifikasiGoogleToken_(credential);
    const hasil = masukDariProfilGoogle_(g);
    return responOk_(hasil, 'Masuk berhasil.');
  } catch (e) { return responErr_(e.message); }
}

function profilRingkas_(email) {
  const rows = bacaTabel_('Pengguna');
  const u = rows.filter(function (r) { return String(r.Email).toLowerCase() === email.toLowerCase(); })[0] || {};
  return {
    email: email.toLowerCase(),
    nama: u.Nama || email.split('@')[0],
    foto: u.FotoURL || '',
    noWa: hp08_(u.NoWA || ''),
    peran: u.Peran || PERAN.PESERTA,
    status: u.Status || 'Aktif'
  };
}

function cekSesi_(token) {
  if (!token) throw new Error('Sesi tidak ditemukan. Silakan masuk terlebih dahulu.');
  const parts = String(token).split('|');
  if (parts.length !== 3) throw new Error('Sesi tidak valid. Silakan masuk ulang.');
  const pesan = parts[0] + '|' + parts[1];
  if (_hmac(pesan) !== parts[2]) throw new Error('Tanda tangan sesi tidak valid. Silakan masuk ulang.');
  if (Number(parts[1]) < Date.now()) throw new Error('Sesi kedaluwarsa. Silakan masuk ulang.');
  if (CacheService.getScriptCache().get('rev_' + parts[2])) throw new Error('Sesi berakhir. Silakan masuk ulang.');
  const email = parts[0].toLowerCase();
  const rows = bacaTabel_('Pengguna');
  const u = rows.filter(function (r) { return String(r.Email).toLowerCase() === email; })[0];
  if (u && u.Status === 'Nonaktif') throw new Error('Akun dinonaktifkan.');
  return { email: email, peran: u ? u.Peran : PERAN.PESERTA };
}

function wajibSesi_(token) { return cekSesi_(token); }
function wajibPeran_(token, daftar) {
  const s = wajibSesi_(token);
  const adminList = ambilPengaturan_('EMAIL_ADMIN').split(',').map(function (x) { return x.trim().toLowerCase(); });
  const peran = (adminList.indexOf(s.email) > -1) ? PERAN.ADMIN : s.peran;
  if (daftar.indexOf(peran) === -1) throw new Error('Anda tidak punya izin untuk aksi ini.');
  return { email: s.email, peran: peran };
}

function keluar(token) {
  try {
    if (token) {
      const sig = String(token).split('|')[2];
      if (sig) CacheService.getScriptCache().put('rev_' + sig, '1', 21600);
    }
    return responOk_({}, 'Keluar berhasil.');
  } catch (e) { return responErr_(e.message); }
}
// ===== AKHIR BLOK: AUTH =====


// ===== BLOK: KATALOG =====
function daftarJalur(token) {
  try {
    let s = null;
    try { s = token ? cekSesi_(token) : null; } catch (e) { s = null; }
    let cached = CacheX.get('katalog_jalur');
    if (!cached) {
      const semua = rapikan_(bacaTabel_('Jalur').filter(function (r) { return r.Aktif === 'YA'; }))
        .sort(function (a, b) { return (a.Urutan || 0) - (b.Urutan || 0); });
      const materi = bacaTabel_('Materi').filter(function (m) { return m.Aktif === 'YA'; });
      cached = semua.map(function (j) {
        j.JumlahMateri = materi.filter(function (m) { return m.JalurID === j.JalurID; }).length;
        delete j.Deskripsi;
        return j;
      });
      CacheX.put('katalog_jalur', cached, 600);
    }
    let akses = {};
    if (s) akses = petaAkses_(s.email);
    const data = cached.map(function (j) { return Object.assign({}, j, { Dimiliki: !!akses[j.JalurID] }); });
    return responOk_(data);
  } catch (e) { return responErr_(e.message); }
}

function petaAkses_(email) {
  const rows = bacaTabel_('Akses').filter(function (r) {
    return String(r.Email).toLowerCase() === email.toLowerCase() && r.Status === STATUS_AKSES.AKTIF;
  });
  const map = {};
  rows.forEach(function (r) {
    if (!r.Kadaluarsa || new Date(r.Kadaluarsa).getTime() > Date.now()) map[r.JalurID] = r;
  });
  return map;
}

function detailJalur(jalurId, token) {
  try {
    let s = null;
    try { s = token ? cekSesi_(token) : null; } catch (e) { s = null; }
    const jalur = bacaTabel_('Jalur').filter(function (r) { return r.JalurID === jalurId; })[0];
    if (!jalur || jalur.Aktif !== 'YA') return responErr_('Jalur tidak ditemukan.');
    const materi = rapikan_(bacaTabel_('Materi').filter(function (m) { return m.JalurID === jalurId && m.Aktif === 'YA'; }))
      .sort(function (a, b) { return (a.Urutan || 0) - (b.Urutan || 0); });
    const punya = s ? !!petaAkses_(s.email)[jalurId] : false;
    const keluar = materi.map(function (m) {
      const row = { MateriID: m.MateriID, Judul: m.Judul, Tipe: m.Tipe, Provider: m.Provider, SumberID: m.SumberID, DurasiMenit: m.DurasiMenit, Urutan: m.Urutan, Deskripsi: m.Deskripsi };
      row.Terkunci = !punya;
      if (punya) row.EmbedUrl = urlSumber_(m);
      return row;
    });
    let progres = { total: keluar.length, selesai: 0, persen: 0, selesaiIds: {} };
    if (s && punya) {
      const selesaiRows = bacaTabel_('Progres').filter(function (p) {
        return String(p.Email).toLowerCase() === s.email && p.JalurID === jalurId;
      });
      const selesaiIds = {};
      selesaiRows.forEach(function (p) { selesaiIds[p.MateriID] = true; });
      const n = Object.keys(selesaiIds).length;
      progres = { total: keluar.length, selesai: n, persen: keluar.length ? Math.round(n / keluar.length * 100) : 0, selesaiIds: selesaiIds };
    }
    return responOk_({ jalur: jalur, materi: keluar, punyaAkses: punya, progres: progres });
  } catch (e) { return responErr_(e.message); }
}

function urlSumber_(m) {
  if (m.Provider === 'YouTube') return 'https://www.youtube.com/embed/' + m.SumberID + '?rel=0';
  if (m.Provider === 'Drive') return 'https://drive.google.com/file/d/' + m.SumberID + '/preview';
  return '';
}

function daftarPengumuman(token) {
  try {
    const s = wajibSesi_(token);
    const akses = Object.keys(petaAkses_(s.email));
    const rows = rapikan_(bacaTabel_('Pengumuman').filter(function (r) { return r.Aktif === 'YA'; }));
    const data = rows.filter(function (p) {
      return p.Sasaran === 'SEMUA' || akses.indexOf(p.Sasaran) > -1;
    }).sort(function (a, b) { return (b.Penting === 'YA' ? 1 : 0) - (a.Penting === 'YA' ? 1 : 0); });
    return responOk_(data);
  } catch (e) { return responErr_(e.message); }
}

/** Boot satu kali setelah login: profil + katalog + materiTerbaru + pengumuman + ringkasan + konfig ringan. */
function muatAwal(token) {
  try {
    const s = wajibSesi_(token);
    const profil = profilRingkas_(s.email);
    const jalur = daftarJalur(token).data || [];
    const pengumuman = daftarPengumuman(token).data || [];
    const akses = petaAkses_(s.email);
    const semuaMateri = rapikan_(bacaTabel_('Materi').filter(function (m) { return m.Aktif === 'YA'; }))
      .sort(function (a, b) { return (a.Urutan || 0) - (b.Urutan || 0); });
    const selesaiRows = bacaTabel_('Progres').filter(function (p) { return String(p.Email).toLowerCase() === s.email; });
    const selesaiIds = {};
    selesaiRows.forEach(function (p) { selesaiIds[p.MateriID] = true; });
    let baru = 0;
    const materiTerbaru = [];
    const dimiliki = jalur.filter(function (j) { return j.Dimiliki; });
    dimiliki.forEach(function (j) {
      const mJalur = semuaMateri.filter(function (m) { return m.JalurID === j.JalurID; });
      mJalur.forEach(function (m) { if (!selesaiIds[m.MateriID]) baru++; });
      mJalur.slice(0, 2).forEach(function (m) {
        if (materiTerbaru.length < 3) {
          materiTerbaru.push({
            JalurID: j.JalurID,
            NamaJalur: j.Nama,
            MateriID: m.MateriID,
            Judul: m.Judul,
            DurasiMenit: m.DurasiMenit || 0
          });
        }
      });
    });
    const ringkasan = { jumlahJalur: Object.keys(akses).length, jumlahMateriBaru: baru };
    if (s.peran === PERAN.ADMIN) {
      const r = adminRingkasan(token).data || {};
      ringkasan.menunggu = r.menunggu; ringkasan.disetujuiHariIni = r.disetujuiHariIni; ringkasan.totalPendaftar = r.totalPendaftar;
    }
    const set = bacaPetaPengaturan_();
    const konfig = {
      nama: set.NAMA_APP || APP.nama,
      qrNamaMerchant: set.QR_NAMA_MERCHANT || '',
      catatanBayar: set.QR_NOMINAL_CATATAN || ''
    };
    return responOk_({
      profil: profil, jalur: jalur, pengumuman: pengumuman,
      materiTerbaru: materiTerbaru, ringkasan: ringkasan, konfig: konfig
    });
  } catch (e) { return responErr_(e.message); }
}
// ===== AKHIR BLOK: KATALOG =====


// ===== BLOK: KLAIM DAN PEMBAYARAN =====
function normalisasiKode_(raw) {
  return String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function klaimKode(token, kodeRaw) {
  const s = wajibSesi_(token);
  try {
    const kode = normalisasiKode_(kodeRaw);
    if (kode.length !== 8) return responErr_('Kode terdiri dari 8 karakter. Periksa kembali.');
    if (/[01ILO]/.test(kode)) return responErr_('Kode tidak valid (mengandung karakter 0, 1, I, L, atau O).');

    // Rate limit anti brute force
    const sep = Date.now() - APP.jendelaKlaimMenit * 60 * 1000;
    const gagal = bacaTabel_('LogAktivitas').filter(function (l) {
      return l.Aksi === 'KLAIM_GAGAL' && String(l.Email).toLowerCase() === s.email && new Date(l.Waktu).getTime() > sep;
    });
    if (gagal.length >= APP.batasKlaimGagal) return responErr_('Terlalu banyak percobaan gagal. Coba lagi dalam ' + APP.jendelaKlaimMenit + ' menit.');

    const lock = LockService.getScriptLock();
    lock.waitLock(15000);
    try {
      const rows = bacaTabel_('KodeRedeem', true);
      const k = rows.filter(function (r) { return r.Kode === kode; })[0];
      if (!k) {
        tulisBatch_('LogAktivitas', [{ LogID: idGen_('LOG'), Waktu: nowIso_(), Email: s.email, Aksi: 'KLAIM_GAGAL', RefID: '', Detail: 'Kode tidak ada', UserAgent: '' }]);
        return responErr_('Kode tidak ditemukan. Periksa kembali 8 karakternya.');
      }
      if (k.Status === 'Terpakai') return responErr_('Kode ini sudah dipakai. Kalau ini kode Anda, hubungi admin.');
      if (k.Status === 'Dibatalkan') return responErr_('Kode ini sudah dibatalkan admin.');
      if (k.Kadaluarsa && new Date(k.Kadaluarsa).getTime() < Date.now()) return responErr_('Kode sudah kedaluwarsa.');

      bacaTabel_('Akses', true);
      const punya = petaAkses_(s.email);
      if (punya[k.JalurID]) return responErr_('Anda sudah memiliki akses jalur ini.');

      perbaruiBaris_('KodeRedeem', 'KodeID', k.KodeID, {
        Status: 'Terpakai', EmailPemilik: s.email, NamaSaatKlaim: profilRingkas_(s.email).nama, TanggalKlaim: nowIso_()
      });
      tulisBatch_('Akses', [{
        AksesID: idGen_('AKS'), Email: s.email, JalurID: k.JalurID, Sumber: 'Redeem',
        KodeID: k.KodeID, PembayaranID: String(k.BatchID || '').indexOf('PBY-') === 0 ? String(k.BatchID) : '',
        TanggalMulai: nowIso_(), Kadaluarsa: k.Kadaluarsa || '', Status: STATUS_AKSES.AKTIF
      }]);
      logAktivitas_(s.email, 'KLAIM_OK', k.KodeID, 'Kode ' + kode);
      const jalur = bacaTabel_('Jalur').filter(function (j) { return j.JalurID === k.JalurID; })[0];
      kirimEmailAman_(s.email, 'Akses jalur terbuka', 'Halo,<br/>Anda berhasil membuka jalur <b>' + (jalur ? jalur.Nama : k.JalurID) + '</b>.<br/>Selamat belajar!', k.KodeID);
      return responOk_({ jalurId: k.JalurID, namaJalur: jalur ? jalur.Nama : '' }, 'Berhasil! Jalur terbuka.');
    } finally { lock.releaseLock(); }
  } catch (e) {
    logAktivitas_(s.email, 'KLAIM_GAGAL', '', e.message);
    return responErr_(e.message);
  }
}

function kirimBukti(token, payload, base64Data, namaFile, mime) {
  const s = wajibSesi_(token);
  try {
    const jalur = bacaTabel_('Jalur').filter(function (j) { return j.JalurID === payload.jalurId; })[0];
    if (!jalur) return responErr_('Jalur tujuan tidak valid.');
    if (!payload.namaPengirim || !String(payload.namaPengirim).trim()) return responErr_('Nama pengirim wajib diisi.');
    const profilUser = profilRingkas_(s.email);
    const noWaBersih = hp08_(payload.noWa || profilUser.noWa || '');
    if (!hpValid_(noWaBersih)) return responErr_('Nomor WhatsApp aktif wajib diisi (contoh: 081234567890).');
    if (!payload.waktuTransfer) return responErr_('Waktu transfer wajib diisi.');
    if (!base64Data) return responErr_('Bukti pembayaran wajib diunggah.');

    const lock = LockService.getScriptLock();
    lock.waitLock(15000);
    try {
      const adaMenunggu = bacaTabel_('Pembayaran', true).filter(function (p) {
        return String(p.Email).toLowerCase() === s.email.toLowerCase() && p.Status === 'Menunggu' && p.JalurID === payload.jalurId;
      })[0];
      if (adaMenunggu) return responErr_('Bukti untuk jalur ini sedang menunggu verifikasi admin. Tidak perlu mengirim ulang.');

      let fileId = '', fileUrl = '';
      try {
        const folderId = prop_('BUKTI_FOLDER_ID');
        const folder = folderId ? DriveApp.getFolderById(folderId) : DriveApp.getRootFolder();
        const parts = base64Data.split(',');
        const blob = Utilities.newBlob(Utilities.base64Decode(parts[1] || base64Data), mime || 'image/jpeg', String(namaFile || 'bukti.jpg'));
        const f = folder.createFile(blob);
        fileId = f.getId(); fileUrl = f.getUrl();
      } catch (e) { return responErr_('Gagal menyimpan bukti: ' + e.message); }

      const pId = idGen_('PBY');
      tulisBatch_('Pembayaran', [{
        PembayaranID: pId, Email: s.email, JalurID: payload.jalurId, Nominal: Number(jalur.Harga) || 0,
        Metode: 'QRIS', NamaPengirim: String(payload.namaPengirim).trim(), WaktuTransfer: payload.waktuTransfer,
        NoReferensi: payload.noReferensi || '', BuktiFileID: fileId, BuktiURL: fileUrl, Status: 'Menunggu',
        CatatanAdmin: '', DiverifikasiOleh: '', DiverifikasiPada: '', DibuatPada: nowIso_(),
        NoWA: "'" + noWaBersih, KodeRedeem: '', StatusWA: ''
      }]);
      try { perbaruiBaris_('Pengguna', 'Email', s.email, { NoWA: "'" + noWaBersih, OptInWA: 'YA' }); } catch (e) {}
      logAktivitas_(s.email, 'BAYAR_KIRIM', pId, jalur.Nama);
      kirimEmailAman_(s.email, 'Bukti pembayaran diterima', 'Bukti Anda untuk <b>' + jalur.Nama + '</b> sedang menunggu verifikasi (maksimal 1×24 jam kerja).', pId);
      return responOk_({ pembayaranId: pId, status: 'Menunggu' }, 'Bukti diterima. Menunggu verifikasi admin.');
    } finally { lock.releaseLock(); }
  } catch (e) { return responErr_(e.message); }
}

function daftarPembayaranSaya(token) {
  try {
    const s = wajibSesi_(token);
    const data = rapikan_(bacaTabel_('Pembayaran').filter(function (p) {
      return String(p.Email).toLowerCase() === s.email.toLowerCase();
    })).map(function (p) {
      p.NoWA = hp08_(p.NoWA || '');
      p.KodeRedeem = String(p.KodeRedeem || '');
      p.StatusWA = String(p.StatusWA || '');
      return p;
    }).sort(function (a, b) { return String(b.DibuatPada).localeCompare(String(a.DibuatPada)); });
    return responOk_(data);
  } catch (e) { return responErr_(e.message); }
}

/** Bersihkan & kenali sumber gambar QRIS: File ID Drive, URL Drive, nama file di folder Aset, atau URL gambar langsung. */
function parseSumberQr_(raw) {
  let v = String(raw == null ? '' : raw).replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
  v = v.replace(/^["'`<>]+|["'`<>]+$/g, '').trim();
  if (!v) return { tipe: '', fileId: '', url: '', namaFile: '' };
  if (/^data:image\//i.test(v)) return { tipe: 'data', fileId: '', url: v, namaFile: '' };

  const mFolder = v.match(/drive\.google\.com\/drive\/(?:u\/\d+\/)?folders\/([A-Za-z0-9_-]{15,})/i);
  if (mFolder) return { tipe: 'folder', fileId: mFolder[1], url: '', namaFile: '' };

  const mDrivePath = v.match(/\/(?:file\/(?:u\/\d+\/)?d|d)\/([A-Za-z0-9_-]{15,})/);
  if (mDrivePath && /drive\.google\.com|googleusercontent\.com/i.test(v)) {
    return { tipe: 'drive', fileId: mDrivePath[1], url: '', namaFile: '' };
  }
  const mDriveQuery = v.match(/[?&]id=([A-Za-z0-9_-]{15,})/);
  if (mDriveQuery && /drive\.google\.com/i.test(v)) {
    return { tipe: 'drive', fileId: mDriveQuery[1], url: '', namaFile: '' };
  }

  if (/^https?:\/\//i.test(v)) {
    return { tipe: 'url', fileId: '', url: v, namaFile: '' };
  }

  if (/\.(png|jpe?g|webp|gif|svg|bmp|avif|pdf)$/i.test(v)) {
    return { tipe: 'nama', fileId: '', url: '', namaFile: v };
  }

  const bersih = v.replace(/\s+/g, '');
  if (/^[A-Za-z0-9_-]{15,}$/.test(bersih)) {
    return { tipe: 'drive', fileId: bersih, url: '', namaFile: '' };
  }
  return { tipe: 'tidak_valid', fileId: '', url: '', namaFile: v };
}

function tebakMimeGambar_(mimeRaw, namaFile) {
  const m = String(mimeRaw || '').toLowerCase().trim();
  if (m === 'image/jpg') return 'image/jpeg';
  if (/^image\/(png|jpeg|webp|gif|svg\+xml|bmp|avif)$/i.test(m)) return m;
  if (!m || m === 'application/octet-stream') {
    const nama = String(namaFile || '').toLowerCase();
    if (/\.jpe?g$/.test(nama)) return 'image/jpeg';
    if (/\.png$/.test(nama)) return 'image/png';
    if (/\.webp$/.test(nama)) return 'image/webp';
    if (/\.gif$/.test(nama)) return 'image/gif';
    if (/\.svg$/.test(nama)) return 'image/svg+xml';
    if (/\.bmp$/.test(nama)) return 'image/bmp';
    if (/\.avif$/.test(nama)) return 'image/avif';
  }
  return '';
}

function buatFallbackUrlDrive_(fileId) {
  if (!fileId) return [];
  const enc = encodeURIComponent(fileId);
  return [
    'https://lh3.googleusercontent.com/d/' + enc + '=w1000',
    'https://drive.google.com/thumbnail?id=' + enc + '&sz=w1000'
  ];
}

/** Cari file gambar QRIS di folder Drive (nama persis atau file gambar bernama qr/qris). */
function cariFileQrDiFolder_(folderId, namaKhusus, izinkanTunggal) {
  if (!folderId) return null;
  const folder = DriveApp.getFolderById(folderId);
  if (namaKhusus) {
    const itNama = folder.getFilesByName(namaKhusus);
    while (itNama.hasNext()) {
      const f = itNama.next();
      if (!f.isTrashed()) return f;
    }
    return null;
  }
  const it = folder.getFiles();
  let kandidatTunggal = null;
  let jumlahGambar = 0;
  while (it.hasNext()) {
    const f = it.next();
    if (f.isTrashed()) continue;
    if (!tebakMimeGambar_(f.getMimeType(), f.getName())) continue;
    jumlahGambar++;
    if (/qris|(?:^|[^a-z0-9])qr(?:[^a-z0-9]|$)/i.test(f.getName())) return f;
    if (!kandidatTunggal) kandidatTunggal = f;
  }
  return (izinkanTunggal && jumlahGambar === 1) ? kandidatTunggal : null;
}

/** Baca file gambar Drive menjadi data URL base64 agar bebas blokir iframe & tetap tampil meski file privat. */
function bacaDataUrlGambarDrive_(file) {
  if (!file || file.isTrashed()) return { dataUrl: '', error: 'File QRIS di Google Drive sudah dihapus (ada di Trash).' };
  const mime = tebakMimeGambar_(file.getMimeType(), file.getName());
  if (!mime) {
    return {
      dataUrl: '',
      error: 'File QRIS bertipe "' + (file.getMimeType() || 'tidak dikenal') + '", bukan gambar (PNG/JPG/WebP). Unggah versi gambar agar QRIS selalu tampil jernih.'
    };
  }
  const ukuran = Number(file.getSize() || 0);
  if (ukuran > 3 * 1024 * 1024) {
    return {
      dataUrl: '',
      error: 'Ukuran gambar QRIS terlalu besar (> 3 MB). Perkecil ukuran gambar QRIS ke bawah 1 MB.'
    };
  }
  const bytes = file.getBlob().getBytes();
  if (!bytes || !bytes.length) return { dataUrl: '', error: 'File gambar QRIS kosong.' };
  return {
    dataUrl: 'data:' + mime + ';base64,' + Utilities.base64Encode(bytes),
    error: ''
  };
}

/** Ambil gambar QRIS siap tampil (data URL base64 ber-cache + fallback URL aman). */
function ambilGambarQr() {
  try {
    const set = {};
    bacaTabel_('Pengaturan').forEach(function (r) { set[String(r.Key)] = String(r.Value == null ? '' : r.Value); });
    const props = PropertiesService.getScriptProperties();
    const rawQr = set.QR_FILE_ID || props.getProperty('QR_FILE_ID') || '';
    const merchant = set.QR_NAMA_MERCHANT || '';
    const catatan = set.QR_NOMINAL_CATATAN || '';
    let qr = parseSumberQr_(rawQr);
    let fileDrive = null;

    if (!qr.tipe) {
      try {
        fileDrive = cariFileQrDiFolder_(props.getProperty('ASET_FOLDER_ID'), '', false);
        if (fileDrive) qr = { tipe: 'drive', fileId: fileDrive.getId(), url: '', namaFile: fileDrive.getName() };
      } catch (e) {}
    }

    if (!qr.tipe) {
      return responOk_({
        tersedia: false, dataUrl: '', fallbackUrls: [], merchant: merchant, catatan: catatan,
        pesanInfo: 'Gambar QR belum dikonfigurasi admin.'
      });
    }

    if (qr.tipe === 'tidak_valid') {
      return responOk_({
        tersedia: false, dataUrl: '', fallbackUrls: [], merchant: merchant, catatan: catatan,
        pesanInfo: 'Format QR_FILE_ID di sheet Pengaturan tidak valid. Tempel File ID atau tautan file gambar QRIS dari Google Drive.'
      });
    }

    if (qr.tipe === 'data') {
      return responOk_({ tersedia: true, dataUrl: qr.url, fallbackUrls: [], merchant: merchant, catatan: catatan, pesanInfo: '' });
    }

    if (qr.tipe === 'url') {
      return responOk_({
        tersedia: true, dataUrl: '', fallbackUrls: [qr.url], merchant: merchant, catatan: catatan,
        pesanInfo: 'Gambar QR dari URL eksternal gagal dimuat. Pastikan tautan mengarah langsung ke gambar publik.'
      });
    }

    if (qr.tipe === 'nama') {
      try {
        fileDrive = cariFileQrDiFolder_(props.getProperty('ASET_FOLDER_ID'), qr.namaFile, false);
      } catch (e) {}
      if (!fileDrive) {
        return responOk_({
          tersedia: false, dataUrl: '', fallbackUrls: [], merchant: merchant, catatan: catatan,
          pesanInfo: 'File "' + qr.namaFile + '" tidak ditemukan di folder Drive Aset.'
        });
      }
      qr = { tipe: 'drive', fileId: fileDrive.getId(), url: '', namaFile: fileDrive.getName() };
    } else if (qr.tipe === 'folder') {
      try {
        fileDrive = cariFileQrDiFolder_(qr.fileId, '', true);
      } catch (e) {}
      if (!fileDrive) {
        return responOk_({
          tersedia: false, dataUrl: '', fallbackUrls: [], merchant: merchant, catatan: catatan,
          pesanInfo: 'QR_FILE_ID berisi tautan folder Drive. Ganti dengan File ID atau tautan langsung file gambar QRIS.'
        });
      }
      qr = { tipe: 'drive', fileId: fileDrive.getId(), url: '', namaFile: fileDrive.getName() };
    }

    const fallbackUrls = buatFallbackUrlDrive_(qr.fileId);
    const cacheKey = 'qr_img_v1_' + qr.fileId;
    const cached = CacheX.get(cacheKey);
    if (cached && typeof cached === 'string' && cached.indexOf('data:image/') === 0) {
      return responOk_({ tersedia: true, dataUrl: cached, fallbackUrls: fallbackUrls, merchant: merchant, catatan: catatan, pesanInfo: '' });
    }

    let pesanInfo = '';
    try {
      const f = fileDrive || DriveApp.getFileById(qr.fileId);
      const hasil = bacaDataUrlGambarDrive_(f);
      if (hasil.dataUrl) {
        CacheX.put(cacheKey, hasil.dataUrl, 600);
        return responOk_({ tersedia: true, dataUrl: hasil.dataUrl, fallbackUrls: fallbackUrls, merchant: merchant, catatan: catatan, pesanInfo: '' });
      }
      pesanInfo = hasil.error;
    } catch (e) {
      pesanInfo = 'File QRIS tidak bisa dibaca dari Drive (' + e.message + '). Pastikan QR_FILE_ID benar dan dapat diakses pemilik script.';
    }

    return responOk_({
      tersedia: fallbackUrls.length > 0, dataUrl: '', fallbackUrls: fallbackUrls,
      merchant: merchant, catatan: catatan, pesanInfo: pesanInfo
    });
  } catch (e) { return responErr_(e.message); }
}

/**
 * Diagnosa gambar QRIS di sheet Pengaturan / Google Drive.
 * Jalankan dari editor Apps Script, lalu baca Execution Log.
 */
function diagnosaQris() {
  invalidasiTabel_('Pengaturan');
  const props = PropertiesService.getScriptProperties();
  const dariSheet = ambilPengaturan_('QR_FILE_ID');
  const dariProps = props.getProperty('QR_FILE_ID') || '';
  const raw = dariSheet || dariProps;
  Logger.log('1) QR_FILE_ID di Sheet Pengaturan : ' + (dariSheet || '(kosong)'));
  Logger.log('2) QR_FILE_ID di Script Properties: ' + (dariProps || '(kosong)'));

  const qr = parseSumberQr_(raw);
  Logger.log('3) Hasil parsing                  : ' + JSON.stringify(qr));
  if (qr.fileId) CacheX.del('qr_img_v1_' + qr.fileId);

  const res = ambilGambarQr();
  if (!res.ok) { Logger.log('HASIL: ERROR -> ' + res.pesan); return 'error'; }
  const d = res.data;
  if (d.dataUrl) {
    Logger.log('HASIL: SIAP — Gambar QRIS berhasil dibaca dari Drive (' + Math.round(d.dataUrl.length / 1024) + ' KB base64).');
    return 'valid';
  }
  if (d.fallbackUrls && d.fallbackUrls.length) {
    Logger.log('HASIL: MODE FALLBACK URL -> ' + d.fallbackUrls.join(' | '));
    if (d.pesanInfo) Logger.log('CATATAN: ' + d.pesanInfo);
    return 'fallback';
  }
  Logger.log('HASIL: BELUM SIAP -> ' + (d.pesanInfo || 'Gambar QR belum dikonfigurasi.'));
  return 'belum_siap';
}
// ===== AKHIR BLOK: KLAIM DAN PEMBAYARAN =====


// ===== BLOK: NOTIFIKASI WA (FONNTE) =====
/** Samarkan rahasia untuk ditampilkan di UI/log (ABCD••••••xyz). */
function samarkanRahasia_(v) {
  v = String(v || '').trim();
  if (!v) return '';
  return v.length <= 8 ? '••••••' : v.slice(0, 4) + '••••••' + v.slice(-3);
}

/** Normalisasi 3 titik nomor HP/WA: simpan & tampil 08..., kirim ke Fonnte 628... */
function hp62_(raw) {
  let d = String(raw == null ? '' : raw).replace(/\D/g, '');
  if (!d) return '';
  if (d.indexOf('6208') === 0) d = '628' + d.slice(4);
  else if (d.indexOf('08') === 0) d = '62' + d.slice(1);
  else if (d.indexOf('8') === 0 && d.length >= 9 && d.length <= 13) d = '62' + d;
  return d;
}

function hp08_(raw) {
  const n62 = hp62_(raw);
  if (!n62) return '';
  if (n62.indexOf('628') === 0) return '0' + n62.slice(2);
  return n62;
}

function hpValid_(raw) {
  const n62 = hp62_(raw);
  if (!n62) return false;
  if (n62.indexOf('62') === 0) return /^628\d{7,12}$/.test(n62);
  return /^[1-9]\d{9,14}$/.test(n62);
}

function formatRupiahServer_(n) {
  const angka = Math.round(Number(n) || 0);
  return 'Rp ' + String(angka).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

function bersihkanTokenFonnte_(raw) {
  let v = String(raw == null ? '' : raw).replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
  v = v.replace(/^["'`<>]+|["'`<>]+$/g, '').trim();
  if (/^\[TERSIMPAN/i.test(v)) return '';
  return v.replace(/\s+/g, '');
}

/**
 * Ambil Token Fonnte dari Script Properties.
 * Jika admin menempelkan token di sheet Pengaturan baris FONNTE_TOKEN,
 * otomatis dipindah aman ke Script Properties dan sel di sheet disamarkan.
 */
function ambilFonnteToken_() {
  const props = PropertiesService.getScriptProperties();
  const dariSheet = bersihkanTokenFonnte_(ambilPengaturan_('FONNTE_TOKEN'));
  if (dariSheet) {
    setProp_('FONNTE_TOKEN', dariSheet);
    try {
      perbaruiBaris_('Pengaturan', 'Key', 'FONNTE_TOKEN', { Value: '[TERSIMPAN DI SCRIPT PROPERTIES]' });
    } catch (e) {}
    return dariSheet;
  }
  return bersihkanTokenFonnte_(prop_('FONNTE_TOKEN'));
}

/** Jalankan dari editor untuk menyimpan Token Fonnte langsung ke Script Properties. */
function simpanTokenFonnte(token) {
  const bersih = bersihkanTokenFonnte_(token);
  if (!bersih) throw new Error('Token Fonnte tidak boleh kosong.');
  PropertiesService.getScriptProperties().setProperty('FONNTE_TOKEN', bersih);
  try { setPengaturan_('FONNTE_TOKEN', '[TERSIMPAN DI SCRIPT PROPERTIES]', 'Token API Fonnte (otomatis dipindah aman ke Script Properties)'); } catch (e) {}
  Logger.log('FONNTE_TOKEN tersimpan aman di Script Properties (' + samarkanRahasia_(bersih) + ').');
}

function bacaPetaPengaturan_() {
  const set = {};
  bacaTabel_('Pengaturan').forEach(function (r) { set[String(r.Key)] = String(r.Value == null ? '' : r.Value); });
  return set;
}

function waAktif_(set) {
  const s = set || bacaPetaPengaturan_();
  const v = String(s.NOTIF_WA_AKTIF == null ? 'YA' : s.NOTIF_WA_AKTIF).trim().toUpperCase();
  return v !== 'TIDAK' && v !== 'FALSE' && v !== '0' && v !== 'OFF';
}

function bersihkanUrlUmum_(raw) {
  let v = String(raw == null ? '' : raw).replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
  v = v.replace(/^["'`<>]+|["'`<>]+$/g, '').trim();
  return /^https?:\/\//i.test(v) ? v : '';
}

function ambilLinkPortalLogin_(set) {
  const s = set || bacaPetaPengaturan_();
  const khusus = bersihkanUrlUmum_(s.PORTAL_LOGIN_URL || '');
  if (khusus) return khusus;
  return ambilRedirectUri_();
}

function ambilLinkGrupWa_(set, jalurId) {
  const s = set || bacaPetaPengaturan_();
  if (jalurId) {
    const perJalur = bersihkanUrlUmum_(s['WA_GROUP_LINK_' + jalurId] || '');
    if (perJalur) return perJalur;
  }
  return bersihkanUrlUmum_(s.WA_GROUP_LINK || '');
}

function redaksiResponWa_(teks, token) {
  let s = String(teks || '').slice(0, 240);
  if (token) s = s.split(token).join('[DISAMARKAN]');
  return s;
}

/** Generate 1 kode redeem unik 8 karakter (tanpa 0/O/1/I/L) di dalam lock pembayaran. */
function buatSatuKodeRedeem_(jalurId, batchId, pembuatEmail) {
  const charset = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const existing = {};
  bacaTabel_('KodeRedeem', true).forEach(function (k) { existing[String(k.Kode)] = true; });
  let kode = '';
  for (let percobaan = 0; percobaan < 80; percobaan++) {
    let kandidat = '';
    const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + '|' + Date.now() + '|' + percobaan);
    for (let i = 0; i < 8; i++) kandidat += charset.charAt((digest[i] & 0xff) % charset.length);
    if (!existing[kandidat]) { kode = kandidat; break; }
  }
  if (!kode) throw new Error('Gagal membuat kode redeem unik. Coba lagi.');
  const kodeId = idGen_('KDR');
  tulisBatch_('KodeRedeem', [{
    KodeID: kodeId, Kode: kode, JalurID: jalurId, BatchID: batchId || '', Status: 'Tersedia',
    EmailPemilik: '', NamaSaatKlaim: '', TanggalKlaim: '', Kadaluarsa: '',
    DibuatOleh: pembuatEmail || 'system', DibuatPada: nowIso_()
  }]);
  return { kodeId: kodeId, kode: kode };
}

/** Susun pesan WA konfirmasi pembayaran disetujui: kode redeem + link grup WA + link login portal. */
function susunPesanWaDisetujui_(info) {
  const baris = [
    'Halo *' + (info.nama || 'Peserta') + '*,',
    '',
    'Pembayaran Anda telah *DISETUJUI* dan terverifikasi.',
    '',
    '*Detail Pembelian*',
    '• Jalur Belajar: ' + (info.namaJalur || info.jalurId || '-'),
    '• Nominal: ' + formatRupiahServer_(info.nominal),
    '• No. Transaksi: ' + (info.pembayaranId || '-'),
    '',
    '*Kode Redeem Anda:*',
    '`' + info.kodeRedeem + '`'
  ];
  if (info.linkLogin) {
    baris.push('', '*Link Login Portal Belajar:*', info.linkLogin);
  }
  if (info.linkGrupWa) {
    baris.push('', '*Gabung Grup WhatsApp Kelas:*', info.linkGrupWa);
  }
  baris.push(
    '',
    '*Cara Klaim & Mulai Belajar:*',
    '1. Buka link login portal belajar di atas dan masuk dengan akun Google Anda.',
    '2. Buka menu *Jalur Belajar* → bagian *Punya kode redeem?*.',
    '3. Masukkan kode `' + info.kodeRedeem + '` lalu klik *Klaim Kode*.',
    '',
    'Terima kasih & selamat belajar!',
    '— ' + (info.namaApp || APP.nama)
  );
  return baris.join('\n');
}

function susunPesanWaDitolak_(info) {
  const baris = [
    'Halo *' + (info.nama || 'Peserta') + '*,',
    '',
    'Mohon maaf, bukti pembayaran Anda untuk *' + (info.namaJalur || info.jalurId || '-') + '* belum dapat kami setujui.',
    '',
    '*Alasan:* ' + (info.catatan || 'Bukti transfer tidak sesuai.')
  ];
  if (info.linkLogin) {
    baris.push('', 'Silakan masuk kembali ke portal untuk mengunggah ulang bukti yang valid:', info.linkLogin);
  }
  baris.push('', '— ' + (info.namaApp || APP.nama));
  return baris.join('\n');
}

/** Kirim 1 pesan WhatsApp via Fonnte API (https://api.fonnte.com/send). */
function kirimFonnteApi_(target62, pesan) {
  const token = ambilFonnteToken_();
  if (!token) return { ok: false, retryable: false, reason: 'FONNTE_TOKEN belum diisi.' };
  if (!hpValid_(target62)) return { ok: false, retryable: false, reason: 'Nomor WhatsApp tujuan tidak valid.' };
  try {
    const resp = UrlFetchApp.fetch('https://api.fonnte.com/send', {
      method: 'post',
      headers: { Authorization: token },
      payload: {
        target: hp62_(target62),
        message: String(pesan || ''),
        countryCode: '62'
      },
      muteHttpExceptions: true
    });
    const code = resp.getResponseCode();
    const rawText = resp.getContentText() || '';
    let body = {};
    try { body = JSON.parse(rawText); } catch (e) {}
    if (code >= 200 && code < 300 && body.status === true) {
      return { ok: true, retryable: false, reason: redaksiResponWa_(body.detail || 'Terkirim', token) };
    }
    const reason = redaksiResponWa_(body.reason || body.detail || ('HTTP ' + code), token);
    const permanen = /token invalid|target invalid|insufficient quota|unauthorized/i.test(reason);
    return { ok: false, retryable: !permanen, reason: reason };
  } catch (e) {
    return { ok: false, retryable: true, reason: redaksiResponWa_(e.message || 'Gagal menghubungi Fonnte', token) };
  }
}

/** Antrekan pesan WA ke AntrianNotif (cepat, aman dipanggil di dalam lock). */
function antrekanWa_(tujuan62, nama, pesan, event, refId) {
  const antrianId = idGen_('ANT');
  tulisBatch_('AntrianNotif', [{
    AntrianID: antrianId, Kanal: 'WA', Tujuan: "'" + hp62_(tujuan62), NamaPenerima: nama || '',
    Subjek: '', Pesan: pesan, Event: event || 'PEMBAYARAN_DISETUJUI', RefID: refId || '',
    Status: 'Antri', Percobaan: 0, Respon: '', DibuatPada: nowIso_(), DikirimPada: ''
  }]);
  setProp_('ANTRIAN_ADA', '1');
  _NQ_COUNT++;
  return { antrianId: antrianId, tujuan62: hp62_(tujuan62), pesan: pesan, refId: refId || '' };
}

/** Eksekusi pengiriman 1 antrean WA di luar LockService dan perbarui statusnya. */
function eksekusiAntrianWa_(item) {
  if (!item || !item.antrianId) return { ok: false, status: 'Nonaktif', pesan: '' };
  const res = kirimFonnteApi_(item.tujuan62, item.pesan);
  const statusAkhir = res.ok ? 'Terkirim' : (res.retryable ? 'Antri' : 'Gagal');
  try {
    perbaruiBaris_('AntrianNotif', 'AntrianID', item.antrianId, {
      Status: statusAkhir,
      Percobaan: 1,
      Respon: res.reason || '',
      DikirimPada: res.ok ? nowIso_() : ''
    });
  } catch (e) {}
  if (item.refId && String(item.refId).indexOf('PBY-') === 0) {
    try { perbaruiBaris_('Pembayaran', 'PembayaranID', item.refId, { StatusWA: statusAkhir }); } catch (e) {}
  }
  if (statusAkhir !== 'Antri' && _NQ_COUNT > 0) _NQ_COUNT--;
  return { ok: res.ok, status: statusAkhir, pesan: res.reason || '' };
}

/**
 * Pemroses antrean notifikasi WA + EMAIL (Scale Turbo: Cache Lease + batch contiguous write).
 * Tidak memegang LockService selama pemanggilan Fonnte/MailApp sehingga tidak pernah memblokir transaksi lain.
 */
function prosesAntrianNotif(opsi) {
  opsi = opsi || {};
  if (!opsi.paksa && prop_('ANTRIAN_ADA') !== '1') return 0;

  const cache = CacheService.getScriptCache();
  const leaseKey = 'lease_notif_drain';
  if (cache.get(leaseKey)) return 0;

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(3000)) return 0;
  let pending = [];
  let sisaLain = 0;
  try {
    if (cache.get(leaseKey)) return 0;
    const semua = bacaTabel_('AntrianNotif', true).filter(function (r) {
      return (r.Kanal === 'WA' || r.Kanal === 'EMAIL') && r.Status === 'Antri' && (Number(r.Percobaan) || 0) < 3;
    });
    if (!semua.length) {
      setProp_('ANTRIAN_ADA', '0');
      return 0;
    }
    cache.put(leaseKey, String(Date.now()), 55);
    pending = semua.slice(0, 20);
    sisaLain = Math.max(0, semua.length - pending.length);
  } finally {
    lock.releaseLock();
  }

  let terkirim = 0;
  let masihAntri = sisaLain;
  const patchAntrian = {};
  const patchBayar = {};
  const replyTo = ambilPengaturan_('EMAIL_ADMIN') || '';
  let waKe = 0;

  try {
    pending.forEach(function (r) {
      let ok = false, retryable = false, reason = '';
      if (r.Kanal === 'WA') {
        if (waKe > 0) Utilities.sleep(1200);
        waKe++;
        const res = kirimFonnteApi_(r.Tujuan, r.Pesan);
        ok = res.ok; retryable = res.retryable; reason = res.reason || '';
      } else if (r.Kanal === 'EMAIL') {
        try {
          MailApp.sendEmail({ to: String(r.Tujuan || '').trim(), subject: String(r.Subjek || ''), htmlBody: String(r.Pesan || ''), replyTo: replyTo });
          ok = true; reason = 'Terkirim';
        } catch (e) {
          ok = false; retryable = false; reason = String(e.message || 'Gagal kirim email').slice(0, 240);
        }
      }
      const coba = (Number(r.Percobaan) || 0) + 1;
      const statusBaru = ok ? 'Terkirim' : ((retryable && coba < 3) ? 'Antri' : 'Gagal');
      if (ok) terkirim++;
      if (statusBaru === 'Antri') masihAntri++;
      patchAntrian[String(r.AntrianID)] = {
        Status: statusBaru, Percobaan: coba, Respon: reason, DikirimPada: ok ? nowIso_() : ''
      };
      if (r.Kanal === 'WA' && r.RefID && String(r.RefID).indexOf('PBY-') === 0) {
        patchBayar[String(r.RefID)] = { StatusWA: statusBaru };
      }
    });

    try { perbaruiBanyakBaris_('AntrianNotif', 'AntrianID', patchAntrian); } catch (e) {}
    if (Object.keys(patchBayar).length) {
      try { perbaruiBanyakBaris_('Pembayaran', 'PembayaranID', patchBayar); } catch (e) {}
    }
    setProp_('ANTRIAN_ADA', masihAntri > 0 ? '1' : '0');
  } finally {
    try { cache.remove(leaseKey); } catch (e) {}
  }
  return terkirim;
}

/** Endpoint non-blocking yang dipanggil klien di latar belakang saat respon memiliki nq > 0. */
function drainAntrianNotif() {
  try {
    const n = prosesAntrianNotif({ paksa: true });
    return responOk_({ terkirim: n });
  } catch (e) { return responErr_(e.message); }
}

/** Warmup 3 lapis (Scale Turbo): hangatkan seluruh tabel master + gambar QRIS di CacheX. */
function warmupCache() {
  Object.keys(CACHE_TBL_TTL).forEach(function (n) {
    try { bacaTabel_(n); } catch (e) {}
  });
  try { daftarJalur(''); } catch (e) {}
  try { ambilGambarQr(); } catch (e) {}
  return responOk_({ warmed: true });
}

/** Bersihkan seluruh cache tabel (berguna setelah edit manual langsung di Google Sheets). */
function bersihkanSemuaCache() {
  Object.keys(CACHE_TBL_TTL).forEach(function (n) { invalidasiTabel_(n); });
  CacheX.del('katalog_jalur');
  Logger.log('Semua cache tabel & katalog telah dibersihkan.');
  return responOk_({ cleared: true });
}

/** Pasang trigger 1 menit untuk retry otomatis antrean WA/Email (idempoten). */
function pasangTriggerNotifWA() {
  const ada = ScriptApp.getProjectTriggers().filter(function (t) {
    return t.getHandlerFunction() === 'prosesAntrianNotif';
  });
  if (!ada.length) {
    ScriptApp.newTrigger('prosesAntrianNotif').timeBased().everyMinutes(1).create();
    Logger.log('Trigger prosesAntrianNotif (setiap 1 menit) berhasil dipasang.');
  } else {
    Logger.log('Trigger prosesAntrianNotif sudah aktif.');
  }
}

/**
 * Setup Scale Turbo idempoten (tidak menyentuh data sheet):
 * 1) Pasang trigger antrean notifikasi 1 menit
 * 2) Pasang trigger warmup cache 5 menit
 * 3) Hangatkan cache segera
 */
function setupScaleTurbo() {
  pasangTriggerNotifWA();
  const triggers = ScriptApp.getProjectTriggers();
  const adaWarm = triggers.filter(function (t) { return t.getHandlerFunction() === 'warmupCache'; });
  if (!adaWarm.length) {
    ScriptApp.newTrigger('warmupCache').timeBased().everyMinutes(5).create();
    Logger.log('Trigger warmupCache (setiap 5 menit) berhasil dipasang.');
  } else {
    Logger.log('Trigger warmupCache sudah aktif.');
  }
  warmupCache();
  Logger.log('Setup Scale Turbo selesai — cache hangat & trigger aktif.');
  return responOk_({ ready: true });
}

/** Diagnosa konfigurasi WhatsApp Fonnte dari editor Apps Script. */
function diagnosaFonnte() {
  invalidasiTabel_('Pengaturan');
  const set = bacaPetaPengaturan_();
  const token = ambilFonnteToken_();
  const aktif = waAktif_(set);
  const linkGrup = ambilLinkGrupWa_(set, '');
  const linkLogin = ambilLinkPortalLogin_(set);
  Logger.log('1) NOTIF_WA_AKTIF   : ' + (aktif ? 'YA (Aktif)' : 'TIDAK (Nonaktif)'));
  Logger.log('2) FONNTE_TOKEN     : ' + (token ? ('TERSIMPAN (' + samarkanRahasia_(token) + ')') : '(BELUM DIISI)'));
  Logger.log('3) WA_GROUP_LINK    : ' + (linkGrup || '(BELUM DIISI)'));
  Logger.log('4) Link Login Portal: ' + (linkLogin || '(BELUM DIISI — isi APP_URL atau PORTAL_LOGIN_URL)'));
  if (!token) { Logger.log('HASIL: BELUM SIAP — Isi FONNTE_TOKEN lewat Panel Admin atau simpanTokenFonnte().'); return 'missing_token'; }
  if (!aktif) { Logger.log('HASIL: NONAKTIF — Ubah NOTIF_WA_AKTIF menjadi YA agar WA terkirim.'); return 'disabled'; }
  if (!linkGrup) { Logger.log('CATATAN: WA_GROUP_LINK masih kosong; isi agar peserta menerima link grup WhatsApp.'); }
  Logger.log('HASIL: SIAP — Konfigurasi Fonnte lengkap. Gunakan tombol "Kirim WA Uji Coba" di Panel Admin untuk tes pengiriman.');
  return 'valid';
}
// ===== AKHIR BLOK: NOTIFIKASI WA (FONNTE) =====


// ===== BLOK: BELAJAR =====
function detailMateri(jalurId, materiId, token) {
  try {
    const s = wajibSesi_(token);
    const punya = !!petaAkses_(s.email)[jalurId];
    if (!punya && s.peran !== PERAN.ADMIN && s.peran !== PERAN.INSTRUKTUR) {
      return responErr_('Jalur ini belum terbuka di akun Anda.');
    }
    const materi = bacaTabel_('Materi').filter(function (m) { return m.MateriID === materiId; })[0];
    if (!materi) return responErr_('Materi tidak ditemukan.');
    const progres = bacaTabel_('Progres').filter(function (p) { return p.Email === s.email && p.MateriID === materiId; }).length > 0;
    return responOk_({
      materi: {
        MateriID: materi.MateriID, Judul: materi.Judul, Tipe: materi.Tipe, Provider: materi.Provider,
        DurasiMenit: materi.DurasiMenit, Deskripsi: materi.Deskripsi, Urutan: materi.Urutan,
        EmbedUrl: urlSumber_(materi)
      },
      sudahSelesai: progres
    });
  } catch (e) { return responErr_(e.message); }
}

function tandaiSelesai(token, materiId) {
  const s = wajibSesi_(token);
  try {
    const m = bacaTabel_('Materi').filter(function (x) { return x.MateriID === materiId; })[0];
    if (!m) return responErr_('Materi tidak ditemukan.');
    const ada = bacaTabel_('Progres').filter(function (p) { return p.Email === s.email && p.MateriID === materiId; })[0];
    if (!ada) {
      tulisBatch_('Progres', [{ ProgresID: idGen_('PRG'), Email: s.email, JalurID: m.JalurID, MateriID: materiId, TanggalSelesai: nowIso_() }]);
    }
    const total = bacaTabel_('Materi').filter(function (x) { return x.JalurID === m.JalurID && x.Aktif === 'YA'; }).length;
    const selesai = bacaTabel_('Progres').filter(function (p) { return p.Email === s.email && p.JalurID === m.JalurID; }).length;
    return responOk_({ jalurId: m.JalurID, selesai: selesai, total: total, persen: total ? Math.round(selesai / total * 100) : 0 });
  } catch (e) { return responErr_(e.message); }
}

function progresSaya(token, jalurId) {
  try {
    const s = wajibSesi_(token);
    const total = bacaTabel_('Materi').filter(function (m) { return m.JalurID === jalurId && m.Aktif === 'YA'; }).length;
    const selesaiRows = bacaTabel_('Progres').filter(function (p) { return p.Email === s.email && p.JalurID === jalurId; });
    const selesaiIds = {}; selesaiRows.forEach(function (p) { selesaiIds[p.MateriID] = true; });
    return responOk_({ total: total, selesai: selesaiRows.length, persen: total ? Math.round(selesaiRows.length / total * 100) : 0, selesaiIds: selesaiIds });
  } catch (e) { return responErr_(e.message); }
}
// ===== AKHIR BLOK: BELAJAR =====


// ===== BLOK: ADMIN =====
function adminRingkasan(token) {
  try {
    wajibPeran_(token, [PERAN.ADMIN]);
    const pembayaran = bacaTabel_('Pembayaran');
    const hariIni = new Date().toISOString().slice(0, 10);
    const menunggu = pembayaran.filter(function (p) { return p.Status === 'Menunggu'; }).length;
    const disetujuiHariIni = pembayaran.filter(function (p) { return p.Status === 'Terverifikasi' && String(p.DiverifikasiPada).slice(0, 10) === hariIni; }).length;
    const pengguna = bacaTabel_('Pengguna').length;
    const kodeTersedia = bacaTabel_('KodeRedeem').filter(function (k) { return k.Status === 'Tersedia'; }).length;
    return responOk_({ menunggu: menunggu, disetujuiHariIni: disetujuiHariIni, totalPendaftar: pengguna, kodeTersedia: kodeTersedia });
  } catch (e) { return responErr_(e.message); }
}

function adminDaftarPembayaran(token, filter, q) {
  try {
    wajibPeran_(token, [PERAN.ADMIN]);
    const petaWa = {};
    bacaTabel_('Pengguna').forEach(function (u) {
      if (u.Email && u.NoWA) petaWa[String(u.Email).toLowerCase()] = hp08_(u.NoWA);
    });
    let rows = rapikan_(bacaTabel_('Pembayaran')).map(function (p) {
      p.NoWA = hp08_(p.NoWA || petaWa[String(p.Email || '').toLowerCase()] || '');
      p.KodeRedeem = String(p.KodeRedeem || '');
      p.StatusWA = String(p.StatusWA || '');
      return p;
    });
    if (filter && filter !== 'SEMUA') rows = rows.filter(function (p) { return p.Status === filter; });
    if (q) {
      const lo = q.toLowerCase();
      rows = rows.filter(function (p) {
        return String(p.NamaPengirim).toLowerCase().indexOf(lo) > -1 ||
          String(p.Email).toLowerCase().indexOf(lo) > -1 ||
          String(p.NoWA).toLowerCase().indexOf(lo) > -1 ||
          String(p.KodeRedeem).toLowerCase().indexOf(lo) > -1;
      });
    }
    rows.sort(function (a, b) { return String(b.DibuatPada).localeCompare(String(a.DibuatPada)); });
    return responOk_(rows.slice(0, 200));
  } catch (e) { return responErr_(e.message); }
}

/** Composite endpoint Admin Verifikasi: ringkasan + daftar pembayaran + pengaturan WA dalam 1 RPC. */
function adminBootVerifikasi(token) {
  try {
    wajibPeran_(token, [PERAN.ADMIN]);
    const ringkasan = adminRingkasan(token).data || {};
    const pembayaran = adminDaftarPembayaran(token, 'SEMUA', '').data || [];
    const waKonfig = adminAmbilPengaturanWa(token).data || {};
    return responOk_({ ringkasan: ringkasan, pembayaran: pembayaran, waKonfig: waKonfig });
  } catch (e) { return responErr_(e.message); }
}

function adminBuktiPreview(token, pembayaranId) {
  try {
    wajibPeran_(token, [PERAN.ADMIN]);
    const p = bacaTabel_('Pembayaran').filter(function (x) { return x.PembayaranID === pembayaranId; })[0];
    if (!p || !p.BuktiFileID) return responErr_('Bukti tidak ditemukan.');
    const cKey = 'bukti_v1_' + p.BuktiFileID;
    const cached = CacheX.get(cKey);
    if (cached && cached.dataUrl) return responOk_(cached);
    const f = DriveApp.getFileById(p.BuktiFileID);
    const bytes = f.getBlob().getBytes();
    const dataUrl = 'data:' + f.getMimeType() + ';base64,' + Utilities.base64Encode(bytes);
    const hasil = { dataUrl: dataUrl, nama: f.getName() };
    CacheX.put(cKey, hasil, 300);
    return responOk_(hasil);
  } catch (e) { return responErr_(e.message); }
}

function adminSetujuiPembayaran(token, pembayaranId, catatan) {
  const s = wajibPeran_(token, [PERAN.ADMIN]);
  try {
    const set = bacaPetaPengaturan_();
    let p = null;
    let jalur = null;
    let kodeRedeem = '';
    let noWaPeserta = '';
    let statusWaAwal = '';
    let alasanSkipWa = '';
    const barisNotif = [];

    const lock = LockService.getScriptLock();
    lock.waitLock(15000);
    try {
      p = bacaTabel_('Pembayaran', true).filter(function (x) { return x.PembayaranID === pembayaranId; })[0];
      if (!p) return responErr_('Pembayaran tidak ditemukan.');
      if (p.Status === 'Terverifikasi') return responErr_('Pembayaran sudah terverifikasi.');

      jalur = bacaTabel_('Jalur').filter(function (j) { return j.JalurID === p.JalurID; })[0];
      const profil = profilRingkas_(p.Email);
      noWaPeserta = hp08_(p.NoWA || profil.noWa || '');

      // Terbitkan kode redeem unik 8 karakter untuk diklaim peserta
      const kodeObj = buatSatuKodeRedeem_(p.JalurID, pembayaranId, s.email);
      kodeRedeem = kodeObj.kode;

      const linkLogin = ambilLinkPortalLogin_(set);
      const linkGrupWa = ambilLinkGrupWa_(set, p.JalurID);
      const namaPenerima = p.NamaPengirim || profil.nama || p.Email;
      const waktuSkrg = nowIso_();

      if (!waAktif_(set)) {
        statusWaAwal = 'Nonaktif';
        alasanSkipWa = 'Notifikasi WA sedang nonaktif.';
      } else if (!hpValid_(noWaPeserta)) {
        statusWaAwal = 'Gagal';
        alasanSkipWa = 'Nomor WA peserta belum tersedia.';
      } else if (!ambilFonnteToken_()) {
        statusWaAwal = 'Gagal';
        alasanSkipWa = 'FONNTE_TOKEN belum diisi.';
      } else {
        const pesanWa = susunPesanWaDisetujui_({
          nama: namaPenerima,
          namaJalur: jalur ? jalur.Nama : p.JalurID,
          jalurId: p.JalurID,
          nominal: p.Nominal,
          pembayaranId: pembayaranId,
          kodeRedeem: kodeRedeem,
          linkLogin: linkLogin,
          linkGrupWa: linkGrupWa,
          namaApp: set.NAMA_APP || APP.nama
        });
        barisNotif.push({
          AntrianID: idGen_('ANT'), Kanal: 'WA', Tujuan: "'" + hp62_(noWaPeserta), NamaPenerima: namaPenerima,
          Subjek: '', Pesan: pesanWa, Event: 'PEMBAYARAN_DISETUJUI', RefID: pembayaranId,
          Status: 'Antri', Percobaan: 0, Respon: '', DibuatPada: waktuSkrg, DikirimPada: ''
        });
        statusWaAwal = 'Antri';
      }

      if (p.Email && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(p.Email)) {
        const isiEmail =
          'Pembayaran Anda untuk <b>' + (jalur ? jalur.Nama : p.JalurID) + '</b> telah <b>disetujui</b>.<br/><br/>' +
          '<b>Kode Redeem Anda:</b> <code>' + kodeRedeem + '</code><br/>' +
          (linkLogin ? '<b>Link Login Portal Belajar:</b> <a href="' + linkLogin + '">' + linkLogin + '</a><br/>' : '') +
          (linkGrupWa ? '<b>Gabung Grup WhatsApp:</b> <a href="' + linkGrupWa + '">' + linkGrupWa + '</a><br/>' : '') +
          '<br/>Silakan masuk ke portal, buka menu <b>Jalur Belajar</b>, lalu masukkan kode redeem di atas untuk membuka akses materi.';
        barisNotif.push({
          AntrianID: idGen_('ANT'), Kanal: 'EMAIL', Tujuan: String(p.Email).trim(), NamaPenerima: namaPenerima,
          Subjek: 'Pembayaran disetujui — Kode Redeem ' + kodeRedeem, Pesan: isiEmail,
          Event: 'PEMBAYARAN_DISETUJUI', RefID: pembayaranId,
          Status: 'Antri', Percobaan: 0, Respon: '', DibuatPada: waktuSkrg, DikirimPada: ''
        });
      }

      if (barisNotif.length) {
        tulisBatch_('AntrianNotif', barisNotif);
        setProp_('ANTRIAN_ADA', '1');
        _NQ_COUNT += barisNotif.length;
      }

      const catatanBersih = String(catatan || '').trim();
      const catatanAkhir = catatanBersih && catatanBersih !== 'Disetujui.'
        ? catatanBersih + ' (Kode Redeem: ' + kodeRedeem + ')'
        : 'Disetujui. Kode Redeem: ' + kodeRedeem;

      perbaruiBaris_('Pembayaran', 'PembayaranID', pembayaranId, {
        Status: 'Terverifikasi',
        DiverifikasiOleh: s.email,
        DiverifikasiPada: waktuSkrg,
        CatatanAdmin: catatanAkhir,
        NoWA: noWaPeserta ? ("'" + noWaPeserta) : '',
        KodeRedeem: kodeRedeem,
        StatusWA: statusWaAwal
      });
      logAktivitas_(s.email, 'VERIFIKASI_OK', pembayaranId, p.Email + ' | Kode ' + kodeRedeem);
    } finally {
      lock.releaseLock();
    }

    // Scale Turbo: respon instan ke admin; WA & Email dikirim otomatis di latar belakang (drainAntrianNotif)
    const pesanRingkas = statusWaAwal === 'Antri'
      ? ('Pembayaran disetujui. Kode ' + kodeRedeem + ' — konfirmasi WA & email sedang dikirim.')
      : ('Pembayaran disetujui (Kode ' + kodeRedeem + '). WA: ' + (alasanSkipWa || statusWaAwal) + '.');
    return responOk_({ kodeRedeem: kodeRedeem, waStatus: statusWaAwal, waPesan: alasanSkipWa || 'Dalam pengiriman' }, pesanRingkas);
  } catch (e) { return responErr_(e.message); }
}

function adminTolakPembayaran(token, pembayaranId, catatan) {
  const s = wajibPeran_(token, [PERAN.ADMIN]);
  if (!catatan || String(catatan).trim().length < 10) return responErr_('Alasan penolakan minimal 10 karakter.');
  try {
    const alasan = String(catatan).trim();
    perbaruiBaris_('Pembayaran', 'PembayaranID', pembayaranId, {
      Status: 'Ditolak', CatatanAdmin: alasan, DiverifikasiOleh: s.email, DiverifikasiPada: nowIso_()
    });
    logAktivitas_(s.email, 'VERIFIKASI_TOLAK', pembayaranId, alasan);
    const p = bacaTabel_('Pembayaran', true).filter(function (x) { return x.PembayaranID === pembayaranId; })[0];
    if (p) {
      const barisNotif = [];
      const waktuSkrg = nowIso_();
      if (p.Email && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(p.Email)) {
        barisNotif.push({
          AntrianID: idGen_('ANT'), Kanal: 'EMAIL', Tujuan: String(p.Email).trim(), NamaPenerima: p.NamaPengirim || '',
          Subjek: 'Pembayaran ditolak', Pesan: 'Bukti pembayaran ditolak. Alasan: ' + alasan + '<br/>Silakan unggah ulang bukti yang valid.',
          Event: 'PEMBAYARAN_DITOLAK', RefID: pembayaranId, Status: 'Antri', Percobaan: 0, Respon: '', DibuatPada: waktuSkrg, DikirimPada: ''
        });
      }
      const set = bacaPetaPengaturan_();
      const profil = profilRingkas_(p.Email);
      const noWa = hp08_(p.NoWA || profil.noWa || '');
      if (waAktif_(set) && hpValid_(noWa) && ambilFonnteToken_()) {
        const jalur = bacaTabel_('Jalur').filter(function (j) { return j.JalurID === p.JalurID; })[0];
        const pesanWa = susunPesanWaDitolak_({
          nama: p.NamaPengirim || profil.nama || p.Email,
          namaJalur: jalur ? jalur.Nama : p.JalurID,
          jalurId: p.JalurID,
          catatan: alasan,
          linkLogin: ambilLinkPortalLogin_(set),
          namaApp: set.NAMA_APP || APP.nama
        });
        barisNotif.push({
          AntrianID: idGen_('ANT'), Kanal: 'WA', Tujuan: "'" + hp62_(noWa), NamaPenerima: p.NamaPengirim || profil.nama || '',
          Subjek: '', Pesan: pesanWa, Event: 'PEMBAYARAN_DITOLAK', RefID: pembayaranId,
          Status: 'Antri', Percobaan: 0, Respon: '', DibuatPada: waktuSkrg, DikirimPada: ''
        });
      }
      if (barisNotif.length) {
        tulisBatch_('AntrianNotif', barisNotif);
        setProp_('ANTRIAN_ADA', '1');
        _NQ_COUNT += barisNotif.length;
      }
    }
    return responOk_({}, 'Pembayaran ditolak.');
  } catch (e) { return responErr_(e.message); }
}

/** Kirim / kirim ulang konfirmasi WA Fonnte untuk pembayaran yang sudah terverifikasi. */
function adminKirimUlangWaPembayaran(token, pembayaranId, noWaBaru) {
  const s = wajibPeran_(token, [PERAN.ADMIN]);
  try {
    const set = bacaPetaPengaturan_();
    if (!ambilFonnteToken_()) return responErr_('FONNTE_TOKEN belum diisi. Simpan token di Pengaturan Konfirmasi WA terlebih dahulu.');

    let p = null;
    let jalur = null;
    let kodeRedeem = '';
    let noWaTarget = '';
    let antrianWa = null;

    const lock = LockService.getScriptLock();
    lock.waitLock(15000);
    try {
      p = bacaTabel_('Pembayaran', true).filter(function (x) { return x.PembayaranID === pembayaranId; })[0];
      if (!p) return responErr_('Pembayaran tidak ditemukan.');
      if (p.Status !== 'Terverifikasi') return responErr_('Hanya pembayaran berstatus Terverifikasi yang bisa dikirimi konfirmasi WA.');

      const profil = profilRingkas_(p.Email);
      noWaTarget = hp08_(noWaBaru || p.NoWA || profil.noWa || '');
      if (!hpValid_(noWaTarget)) return responErr_('Nomor WhatsApp tujuan tidak valid. Masukkan nomor WA aktif (contoh: 081234567890).');

      kodeRedeem = String(p.KodeRedeem || '').trim();
      if (!kodeRedeem) {
        const adaKode = bacaTabel_('KodeRedeem').filter(function (k) { return k.BatchID === pembayaranId; })[0];
        kodeRedeem = adaKode ? String(adaKode.Kode) : buatSatuKodeRedeem_(p.JalurID, pembayaranId, s.email).kode;
      }

      jalur = bacaTabel_('Jalur').filter(function (j) { return j.JalurID === p.JalurID; })[0];
      const namaPenerima = p.NamaPengirim || profil.nama || p.Email;
      const pesanWa = susunPesanWaDisetujui_({
        nama: namaPenerima,
        namaJalur: jalur ? jalur.Nama : p.JalurID,
        jalurId: p.JalurID,
        nominal: p.Nominal,
        pembayaranId: pembayaranId,
        kodeRedeem: kodeRedeem,
        linkLogin: ambilLinkPortalLogin_(set),
        linkGrupWa: ambilLinkGrupWa_(set, p.JalurID),
        namaApp: set.NAMA_APP || APP.nama
      });

      perbaruiBaris_('Pembayaran', 'PembayaranID', pembayaranId, {
        NoWA: "'" + noWaTarget,
        KodeRedeem: kodeRedeem,
        StatusWA: 'Antri'
      });
      if (noWaBaru) {
        try { perbaruiBaris_('Pengguna', 'Email', p.Email, { NoWA: "'" + noWaTarget, OptInWA: 'YA' }); } catch (e) {}
      }
      antrianWa = antrekanWa_(noWaTarget, namaPenerima, pesanWa, 'PEMBAYARAN_KIRIM_ULANG', pembayaranId);
      logAktivitas_(s.email, 'WA_KIRIM_ULANG', pembayaranId, noWaTarget + ' | Kode ' + kodeRedeem);
    } finally {
      lock.releaseLock();
    }

    const waHasil = eksekusiAntrianWa_(antrianWa);
    if (!waHasil.ok) return responErr_('Gagal mengirim WA via Fonnte: ' + (waHasil.pesan || 'Periksa token & perangkat Fonnte.'));
    return responOk_({ kodeRedeem: kodeRedeem, noWa: noWaTarget, waStatus: waHasil.status }, 'Konfirmasi WA terkirim ke ' + noWaTarget + ' (Kode: ' + kodeRedeem + ').');
  } catch (e) { return responErr_(e.message); }
}

/** Baca pengaturan WA Fonnte untuk Panel Admin (token selalu tersamar, tidak pernah mentah). */
function adminAmbilPengaturanWa(token) {
  try {
    wajibPeran_(token, [PERAN.ADMIN]);
    const set = bacaPetaPengaturan_();
    const tok = ambilFonnteToken_();
    return responOk_({
      aktif: waAktif_(set),
      tokenAda: !!tok,
      tokenTersamar: samarkanRahasia_(tok),
      groupLink: bersihkanUrlUmum_(set.WA_GROUP_LINK || ''),
      portalUrl: bersihkanUrlUmum_(set.PORTAL_LOGIN_URL || ''),
      portalUrlOtomatis: ambilRedirectUri_()
    });
  } catch (e) { return responErr_(e.message); }
}

/** Simpan pengaturan WA Fonnte (allowlist ketat; token disimpan di Script Properties). */
function adminSimpanPengaturanWa(token, payload) {
  const s = wajibPeran_(token, [PERAN.ADMIN]);
  try {
    payload = payload || {};
    const aktif = String(payload.aktif || 'YA').toUpperCase() === 'TIDAK' ? 'TIDAK' : 'YA';
    const rawGroup = String(payload.groupLink || '').trim();
    const rawPortal = String(payload.portalUrl || '').trim();
    if (rawGroup && !/^https?:\/\//i.test(rawGroup)) return responErr_('Link Grup WhatsApp harus diawali https:// (contoh: https://chat.whatsapp.com/...).');
    if (rawPortal && !/^https?:\/\//i.test(rawPortal)) return responErr_('Link Login Portal harus diawali https://.');

    setPengaturan_('NOTIF_WA_AKTIF', aktif, 'Aktifkan konfirmasi pembayaran WhatsApp via Fonnte (YA/TIDAK)');
    setPengaturan_('WA_GROUP_LINK', rawGroup, 'Link bergabung Grup WhatsApp peserta');
    setPengaturan_('PORTAL_LOGIN_URL', rawPortal, 'Link login portal belajar untuk pesan WA (kosong = otomatis pakai APP_URL)');

    const rawTok = String(payload.fonnteToken || '').trim();
    if (rawTok === '__HAPUS__') {
      delProp_('FONNTE_TOKEN');
      setPengaturan_('FONNTE_TOKEN', '', 'Token API Fonnte (otomatis dipindah aman ke Script Properties)');
    } else if (rawTok) {
      const bersih = bersihkanTokenFonnte_(rawTok);
      if (bersih) {
        setProp_('FONNTE_TOKEN', bersih);
        setPengaturan_('FONNTE_TOKEN', '[TERSIMPAN DI SCRIPT PROPERTIES]', 'Token API Fonnte (otomatis dipindah aman ke Script Properties)');
      }
    }

    logAktivitas_(s.email, 'WA_KONFIG_UBAH', '', 'Aktif=' + aktif + (rawGroup ? ', Grup=OK' : ', Grup=kosong'));
    return adminAmbilPengaturanWa(token);
  } catch (e) { return responErr_(e.message); }
}

/** Kirim pesan WA uji coba ke nomor admin untuk memastikan Fonnte aktif dan format pesan sesuai. */
function adminUjiKirimWa(token, noWaTujuan) {
  const s = wajibPeran_(token, [PERAN.ADMIN]);
  try {
    const noWa = hp08_(noWaTujuan || '');
    if (!hpValid_(noWa)) return responErr_('Masukkan nomor WhatsApp tujuan yang valid (contoh: 081234567890).');
    if (!ambilFonnteToken_()) return responErr_('FONNTE_TOKEN belum tersimpan. Simpan token Fonnte terlebih dahulu.');
    const set = bacaPetaPengaturan_();
    const pesan = susunPesanWaDisetujui_({
      nama: 'Uji Coba Admin',
      namaJalur: 'Contoh Jalur Belajar',
      jalurId: 'TEST',
      nominal: 149000,
      pembayaranId: 'PBY-UJICOBA',
      kodeRedeem: 'CONTOH88',
      linkLogin: ambilLinkPortalLogin_(set),
      linkGrupWa: ambilLinkGrupWa_(set, ''),
      namaApp: set.NAMA_APP || APP.nama
    });
    const item = antrekanWa_(noWa, 'Uji Coba Admin', pesan, 'WA_UJI_COBA', '');
    const res = eksekusiAntrianWa_(item);
    logAktivitas_(s.email, 'WA_UJI_COBA', '', noWa + ' -> ' + res.status);
    if (!res.ok) return responErr_('Pengiriman uji coba gagal: ' + (res.pesan || 'Periksa token & status perangkat Fonnte.'));
    return responOk_({ noWa: noWa }, 'Pesan WA uji coba terkirim ke ' + noWa + '.');
  } catch (e) { return responErr_(e.message); }
}

function adminGenerateKode(token, jumlah, jalurId, kadaluarsa) {
  const s = wajibPeran_(token, [PERAN.ADMIN]);
  try {
    jumlah = Math.max(1, Math.min(APP.maxKodePerBatch, Number(jumlah) || 1));
    if (!jalurId) return responErr_('Pilih jalur tujuan kode.');
    const charset = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    const existing = {};
    bacaTabel_('KodeRedeem', true).forEach(function (k) { existing[k.Kode] = true; });
    const batchId = 'BATCH-' + Utilities.getUuid().slice(0, 8).toUpperCase();
    const rows = [];
    let dibuat = 0, percobaan = 0;
    while (dibuat < jumlah && percobaan < jumlah * 20) {
      percobaan++;
      let kode = '';
      for (let i = 0; i < 8; i++) kode += charset.charAt(Math.floor(Math.random() * charset.length));
      if (existing[kode]) continue;
      existing[kode] = true;
      rows.push({
        KodeID: idGen_('KDR'), Kode: kode, JalurID: jalurId, BatchID: batchId, Status: 'Tersedia',
        EmailPemilik: '', NamaSaatKlaim: '', TanggalKlaim: '', Kadaluarsa: kadaluarsa || '',
        DibuatOleh: s.email, DibuatPada: nowIso_()
      });
      dibuat++;
    }
    tulisBatch_('KodeRedeem', rows);
    logAktivitas_(s.email, 'KODE_GENERATE', batchId, dibuat + ' kode');
    return responOk_({ batchId: batchId, jumlah: dibuat, kode: rows.map(function (r) { return r.Kode; }) }, dibuat + ' kode dibuat.');
  } catch (e) { return responErr_(e.message); }
}

function adminDaftarKode(token, filter, q) {
  try {
    wajibPeran_(token, [PERAN.ADMIN]);
    let rows = rapikan_(bacaTabel_('KodeRedeem'));
    if (filter && filter !== 'SEMUA') rows = rows.filter(function (k) { return k.Status === filter; });
    if (q) { const lo = q.toLowerCase(); rows = rows.filter(function (k) { return k.Kode.toLowerCase().indexOf(lo) > -1 || k.EmailPemilik.toLowerCase().indexOf(lo) > -1; }); }
    rows.sort(function (a, b) { return String(b.DibuatPada).localeCompare(String(a.DibuatPada)); });
    return responOk_(rows.slice(0, 500));
  } catch (e) { return responErr_(e.message); }
}

function adminBatalkanKode(token, kodeId) {
  try {
    const s = wajibPeran_(token, [PERAN.ADMIN]);
    const k = bacaTabel_('KodeRedeem', true).filter(function (x) { return x.KodeID === kodeId; })[0];
    if (!k) return responErr_('Kode tidak ditemukan.');
    if (k.Status === 'Terpakai') return responErr_('Kode terpakai tidak bisa dibatalkan.');
    perbaruiBaris_('KodeRedeem', 'KodeID', kodeId, { Status: 'Dibatalkan' });
    logAktivitas_(s.email, 'KODE_BATAL', kodeId, '');
    return responOk_({}, 'Kode dibatalkan.');
  } catch (e) { return responErr_(e.message); }
}

function adminDaftarPengguna(token, q, peran) {
  try {
    wajibPeran_(token, [PERAN.ADMIN, PERAN.INSTRUKTUR]);
    let rows = rapikan_(bacaTabel_('Pengguna'));
    if (peran && peran !== 'SEMUA') rows = rows.filter(function (u) { return u.Peran === peran; });
    if (q) { const lo = q.toLowerCase(); rows = rows.filter(function (u) { return String(u.Email).toLowerCase().indexOf(lo) > -1 || String(u.Nama).toLowerCase().indexOf(lo) > -1; }); }
    return responOk_(rows.slice(0, 500));
  } catch (e) { return responErr_(e.message); }
}

function adminUbahPengguna(token, penggunaId, fields) {
  try {
    const s = wajibPeran_(token, [PERAN.ADMIN]);
    const patch = {};
    if (fields.Peran) patch.Peran = fields.Peran;
    if (fields.Status) patch.Status = fields.Status;
    if (!Object.keys(patch).length) return responErr_('Tidak ada perubahan.');
    perbaruiBaris_('Pengguna', 'PenggunaID', penggunaId, patch);
    logAktivitas_(s.email, 'USER_UBAH', penggunaId, JSON.stringify(patch));
    return responOk_({}, 'Data pengguna diperbarui.');
  } catch (e) { return responErr_(e.message); }
}

function adminTambahAksesManual(token, email, jalurId) {
  const s = wajibPeran_(token, [PERAN.ADMIN]);
  try {
    if (!email || !jalurId) return responErr_('Email dan jalur wajib diisi.');
    email = String(email).toLowerCase();
    const punya = petaAkses_(email);
    if (punya[jalurId]) return responErr_('Pengguna sudah memiliki akses jalur ini.');
    tulisBatch_('Akses', [{ AksesID: idGen_('AKS'), Email: email, JalurID: jalurId, Sumber: 'Manual', KodeID: '', PembayaranID: '', TanggalMulai: nowIso_(), Kadaluarsa: '', Status: STATUS_AKSES.AKTIF }]);
    logAktivitas_(s.email, 'AKSES_MANUAL', jalurId, email);
    return responOk_({}, 'Akses manual ditambahkan.');
  } catch (e) { return responErr_(e.message); }
}

function adminSimpanJalur(token, jalur) {
  const s = wajibPeran_(token, [PERAN.ADMIN, PERAN.INSTRUKTUR]);
  try {
    if (!jalur.Nama) return responErr_('Nama jalur wajib diisi.');
    if (jalur.JalurID) {
      perbaruiBaris_('Jalur', 'JalurID', jalur.JalurID, {
        Nama: jalur.Nama, DeskripsiSingkat: jalur.DeskripsiSingkat || '', Deskripsi: jalur.Deskripsi || '',
        Harga: Number(jalur.Harga) || 0, DurasiMenit: Number(jalur.DurasiMenit) || 0, Level: jalur.Level || 'Pemula',
        ThumbnailURL: jalur.ThumbnailURL || '', Urutan: Number(jalur.Urutan) || 0, Aktif: jalur.Aktif || 'YA'
      });
    } else {
      tulisBatch_('Jalur', [{
        JalurID: idGen_('JLR'), Nama: jalur.Nama, Slug: jalur.Slug || '', DeskripsiSingkat: jalur.DeskripsiSingkat || '',
        Deskripsi: jalur.Deskripsi || '', Harga: Number(jalur.Harga) || 0, DurasiMenit: Number(jalur.DurasiMenit) || 0,
        Level: jalur.Level || 'Pemula', ThumbnailURL: jalur.ThumbnailURL || '', Urutan: Number(jalur.Urutan) || 0, Aktif: 'YA'
      }]);
    }
    CacheX.del('katalog_jalur');
    logAktivitas_(s.email, 'JALUR_SIMPAN', jalur.JalurID || '', jalur.Nama);
    return responOk_({}, 'Jalur disimpan.');
  } catch (e) { return responErr_(e.message); }
}

function adminHapusJalur(token, jalurId) {
  try {
    wajibPeran_(token, [PERAN.ADMIN]);
    perbaruiBaris_('Jalur', 'JalurID', jalurId, { Aktif: 'TIDAK' });
    CacheX.del('katalog_jalur');
    return responOk_({}, 'Jalur dinonaktifkan.');
  } catch (e) { return responErr_(e.message); }
}

function adminSimpanMateri(token, materi) {
  const s = wajibPeran_(token, [PERAN.ADMIN, PERAN.INSTRUKTUR]);
  try {
    if (!materi.JalurID || !materi.Judul) return responErr_('Jalur dan judul materi wajib diisi.');
    if (materi.Provider === 'YouTube' && materi.SumberID) {
      const m = String(materi.SumberID).match(/(?:youtu\.be\/|embed\/|v=)([\w-]{6,15})/);
      if (m) materi.SumberID = m[1];
    }
    const semuaMateri = bacaTabel_('Materi');
    let urutan = Number(materi.Urutan) || 0;
    if (!materi.MateriID && !urutan) {
      urutan = semuaMateri.filter(function (m) { return m.JalurID === materi.JalurID; }).length + 1;
    }
    if (materi.MateriID) {
      perbaruiBaris_('Materi', 'MateriID', materi.MateriID, {
        JalurID: materi.JalurID, Judul: materi.Judul, Tipe: materi.Tipe || 'Video', Provider: materi.Provider || 'YouTube',
        SumberID: materi.SumberID || '', DurasiMenit: Number(materi.DurasiMenit) || 0, Urutan: urutan,
        Deskripsi: materi.Deskripsi || '', Aktif: materi.Aktif || 'YA'
      });
    } else {
      tulisBatch_('Materi', [{
        MateriID: idGen_('MTR'), JalurID: materi.JalurID, Judul: materi.Judul, Tipe: materi.Tipe || 'Video',
        Provider: materi.Provider || 'YouTube', SumberID: materi.SumberID || '', DurasiMenit: Number(materi.DurasiMenit) || 0,
        Urutan: urutan, Deskripsi: materi.Deskripsi || '', Aktif: 'YA'
      }]);
    }
    CacheX.del('katalog_jalur');
    logAktivitas_(s.email, 'MATERI_SIMPAN', materi.MateriID || '', materi.Judul);
    return responOk_({}, 'Materi disimpan.');
  } catch (e) { return responErr_(e.message); }
}

function adminDaftarMateri(token) {
  try {
    wajibPeran_(token, [PERAN.ADMIN, PERAN.INSTRUKTUR]);
    const rows = rapikan_(bacaTabel_('Materi').filter(function (m) { return m.Aktif === 'YA'; })).sort(function (a, b) {
      return String(a.JalurID).localeCompare(String(b.JalurID)) || ((a.Urutan || 0) - (b.Urutan || 0));
    });
    return responOk_(rows.slice(0, 500));
  } catch (e) { return responErr_(e.message); }
}

function adminHapusMateri(token, materiId) {
  try {
    wajibPeran_(token, [PERAN.ADMIN]);
    perbaruiBaris_('Materi', 'MateriID', materiId, { Aktif: 'TIDAK' });
    return responOk_({}, 'Materi dinonaktifkan.');
  } catch (e) { return responErr_(e.message); }
}

function adminSimpanPengumuman(token, pengumuman) {
  const s = wajibPeran_(token, [PERAN.ADMIN, PERAN.INSTRUKTUR]);
  try {
    if (!pengumuman.Judul || !pengumuman.Isi) return responErr_('Judul dan isi wajib diisi.');
    if (pengumuman.PengumumanID) {
      perbaruiBaris_('Pengumuman', 'PengumumanID', pengumuman.PengumumanID, {
        Judul: pengumuman.Judul, Isi: pengumuman.Isi, Sasaran: pengumuman.Sasaran || 'SEMUA',
        Penting: pengumuman.Penting || 'TIDAK', Aktif: pengumuman.Aktif || 'YA'
      });
    } else {
      tulisBatch_('Pengumuman', [{
        PengumumanID: idGen_('PGM'), Judul: pengumuman.Judul, Isi: pengumuman.Isi, Sasaran: pengumuman.Sasaran || 'SEMUA',
        Penting: pengumuman.Penting || 'TIDAK', Aktif: 'YA', DibuatOleh: s.email, DibuatPada: nowIso_()
      }]);
    }
    return responOk_({}, 'Pengumuman disimpan.');
  } catch (e) { return responErr_(e.message); }
}

function adminHapusPengumuman(token, pengumumanId) {
  try {
    wajibPeran_(token, [PERAN.ADMIN, PERAN.INSTRUKTUR]);
    perbaruiBaris_('Pengumuman', 'PengumumanID', pengumumanId, { Aktif: 'TIDAK' });
    return responOk_({}, 'Pengumuman dinonaktifkan.');
  } catch (e) { return responErr_(e.message); }
}
// ===== AKHIR BLOK: ADMIN =====


// ===== BLOK: ENTRY =====
function include(nama) { return HtmlService.createHtmlOutputFromFile(nama).getContent(); }

function doGet(e) {
  const params = (e && e.parameter) ? e.parameter : {};
  let oauthBoot = { ok: false, token: '', profil: null, error: '', staleReload: false };
  if (params.code || params.error) {
    oauthBoot = selesaikanOAuthCallback_(params);
  }
  const tpl = HtmlService.createTemplateFromFile('Index');
  tpl.oauthBootJson = JSON.stringify(oauthBoot)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
  return tpl
    .evaluate()
    .setTitle(APP.judul)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1.0')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}
// ===== AKHIR BLOK: ENTRY =====
