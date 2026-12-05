/**
 * ============================================================================
 * AERISH DATABASE & INITIAL SEEDER (SQLite Native — Node.js)
 * Menyimpan produk katalog, kategori series, akun admin, dan pengaturan toko.
 * ============================================================================
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const DB_DIR = __dirname;
const DB_PATH = path.join(DB_DIR, 'aerish.db');
const UPLOADS_DIR = path.join(__dirname, '..', 'assets', 'uploads');

// Pastikan folder database & uploads tersedia
if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true });
}
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

/**
 * Hash password menggunakan scrypt bawaan Node.js
 */
function hashPassword(plainPassword) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = crypto.scryptSync(plainPassword, salt, 64).toString('hex');
  return `${salt}:${derivedKey}`;
}

/**
 * Verifikasi password dengan timingSafeEqual untuk keamanan
 */
function verifyPassword(plainPassword, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const keyBuffer = Buffer.from(keyHex, 'hex');
  const derivedBuffer = crypto.scryptSync(plainPassword, salt, 64);
  if (keyBuffer.length !== derivedBuffer.length) return false;
  return crypto.timingSafeEqual(keyBuffer, derivedBuffer);
}

const db = new DatabaseSync(DB_PATH);

// Aktifkan WAL mode & Foreign Keys untuk performa dan integritas data
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

/**
 * Inisialisasi tabel database & seed data awal AERISH jika masih kosong
 */
function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS admins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      display_name TEXT NOT NULL DEFAULT 'Admin AERISH',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS categories (
      slug TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      badge_text TEXT NOT NULL,
      is_accent INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      full_title TEXT NOT NULL,
      series_slug TEXT NOT NULL,
      series_label TEXT NOT NULL,
      collection_name TEXT NOT NULL DEFAULT 'AERISH UNISEX COLLECTION',
      card_label TEXT NOT NULL DEFAULT 'Kaos Unisex',
      preview_text TEXT NOT NULL DEFAULT 'Tekan card untuk membuka deskripsi lengkap & detail ukuran',
      description TEXT NOT NULL,
      specs_json TEXT NOT NULL DEFAULT '[]',
      sizes_json TEXT NOT NULL DEFAULT '["S","M","L","XL","XXL"]',
      keywords TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL,
      shopee_url TEXT NOT NULL DEFAULT 'https://shopee.co.id/aerish.id',
      is_custom_highlight INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  // 1. Seed Akun Admin Default jika belum ada
  const adminCount = db.prepare('SELECT COUNT(*) AS count FROM admins').get().count;
  if (adminCount === 0) {
    const defaultHash = hashPassword('aerish2026');
    db.prepare(
      'INSERT INTO admins (username, password_hash, display_name) VALUES (?, ?, ?)'
    ).run('admin', defaultHash, 'Admin Resmi AERISH');
  }

  // 2. Seed Kategori / Series Awal jika belum ada
  const categoryCount = db.prepare('SELECT COUNT(*) AS count FROM categories').get().count;
  if (categoryCount === 0) {
    const initialCategories = [
      { slug: 'niki', label: 'NIKI Series', badge_text: 'NIKI Series', is_accent: 0, sort_order: 1 },
      { slug: 'hindia', label: 'Hindia Series', badge_text: 'Hindia Series', is_accent: 0, sort_order: 2 },
      { slug: 'w2e', label: 'Wave to Earth', badge_text: 'Wave to Earth', is_accent: 0, sort_order: 3 },
      { slug: 'custom', label: 'Free Custom', badge_text: 'Bebas Request', is_accent: 1, sort_order: 4 },
    ];

    const insertCat = db.prepare(
      'INSERT INTO categories (slug, label, badge_text, is_accent, sort_order) VALUES (?, ?, ?, ?, ?)'
    );
    for (const cat of initialCategories) {
      insertCat.run(cat.slug, cat.label, cat.badge_text, cat.is_accent, cat.sort_order);
    }
  }

  // 3. Seed 7 Produk Resmi AERISH jika tabel produk masih kosong
  const productCount = db.prepare('SELECT COUNT(*) AS count FROM products').get().count;
  if (productCount === 0) {
    const initialProducts = [
      {
        slug: 'backburner',
        name: 'KAOS BACKBURNER NIKI',
        full_title: 'KAOS BACKBURNER NIKI (Kaos Unisex)',
        series_slug: 'niki',
        series_label: 'NIKI Series',
        collection_name: 'AERISH UNISEX COLLECTION',
        card_label: 'Kaos Unisex',
        preview_text: 'Tekan card untuk membuka deskripsi lengkap & detail ukuran',
        description:
          'Kaos Unisex kasual berbahan katun premium yang lembut dan adem untuk daily wear. Menampilkan ilustrasi ikonik pixel ghost di dada kiri serta tipografi lirik "Hey are you still there?" di bagian punggung.',
        specs: [
          '✔ Bahan: 100% Premium Cotton Soft & Breathable (Nyaman untuk Daily Wear)',
          '✔ Sablon: High-Definition Print (Tajam, Rapi & Tidak Mudah Retak)',
          '✔ Potongan: Relaxed Unisex Fit (Cocok untuk Pria & Wanita)',
          '✔ Ukuran Tersedia: S, M, L, XL, XXL',
        ],
        sizes: ['S', 'M', 'L', 'XL', 'XXL'],
        keywords: 'kaos backburner niki white putih pixel ghost',
        image_url: 'assets/f92eae2a.jpg',
        shopee_url: 'https://shopee.co.id/KAOS-UNISEX-NIKI-BACKBURNER-i.1701437093.52662231580',
        is_custom_highlight: 0,
        is_active: 1,
        sort_order: 1,
      },
      {
        slug: 'wave-to-earth',
        name: 'KAOS LOVE WAVE TO EARTH',
        full_title: 'KAOS LOVE WAVE TO EARTH (Kaos Unisex)',
        series_slug: 'w2e',
        series_label: 'Wave to Earth',
        collection_name: 'AERISH UNISEX COLLECTION',
        card_label: 'Kaos Unisex',
        preview_text: 'Tekan card untuk membuka deskripsi lengkap & detail ukuran',
        description:
          'Koleksi kaos kasual unisex dengan ilustrasi depan minimalis dan artwork "LOVE / WAVE TO EARTH" bernuansa biru artistik di punggung. Bahan premium yang sejuk dipakai seharian.',
        specs: [
          '✔ Bahan: 100% Premium Cotton Soft & Breathable (Tidak Menerawang)',
          '✔ Sablon: High-Resolution Graphic Print di Dada & Punggung',
          '✔ Potongan: Relaxed Unisex Fit (Nyaman untuk Aktivitas Harian)',
          '✔ Ukuran Tersedia: S, M, L, XL, XXL',
        ],
        sizes: ['S', 'M', 'L', 'XL', 'XXL'],
        keywords: 'kaos love wave to earth white putih indie',
        image_url: 'assets/1fa584a4.jpg',
        shopee_url: 'https://shopee.co.id/KAOS-UNISEX-WAVE-TO-EARTH-LOVE-i.1701437093.45562164763',
        is_custom_highlight: 0,
        is_active: 1,
        sort_order: 2,
      },
      {
        slug: 'lala-lost-you',
        name: 'KAOS LA LA LOST YOU NIKI',
        full_title: 'KAOS LA LA LOST YOU NIKI (Kaos Unisex)',
        series_slug: 'niki',
        series_label: 'NIKI Series',
        collection_name: 'AERISH UNISEX COLLECTION',
        card_label: 'Kaos Unisex',
        preview_text: 'Tekan card untuk membuka deskripsi lengkap & detail ukuran',
        description:
          'Kaos Unisex warna Misty Grey lembut dengan artwork hangat "LA LA LOST YOU — All My Demons" bergaya editorial. Dirancang untuk menyamankan hati dan menunjang ekspresi dirimu.',
        specs: [
          '✔ Bahan: Cotton Combed Premium Misty Grey (Lembut di Kulit)',
          '✔ Sablon: Detail Presisi Tinggi di Bagian Depan & Belakang',
          '✔ Potongan: Relaxed Unisex Fit (Cocok untuk Pria & Wanita)',
          '✔ Ukuran Tersedia: S, M, L, XL, XXL',
        ],
        sizes: ['S', 'M', 'L', 'XL', 'XXL'],
        keywords: 'kaos la la lost you niki grey abu misty',
        image_url: 'assets/b3e6b32e.jpg',
        shopee_url: 'https://shopee.co.id/NIKI-LA-LA-LOST-YOU-KAOS-UNISEX-i.1701437093.57109787656',
        is_custom_highlight: 0,
        is_active: 1,
        sort_order: 3,
      },
      {
        slug: 'kids-hindia',
        name: 'KAOS KIDS HINDIA',
        full_title: 'KAOS KIDS HINDIA (Kaos Unisex)',
        series_slug: 'hindia',
        series_label: 'Hindia Series',
        collection_name: 'AERISH UNISEX COLLECTION',
        card_label: 'Kaos Unisex',
        preview_text: 'Tekan card untuk membuka deskripsi lengkap & detail ukuran',
        description:
          'Kaos Unisex edisi Hindia KIDS ("BE HOME with my cats/kids") dengan sentuhan monokrom modern. Bahan katun premium yang adem dipakai di dalam maupun luar ruangan.',
        specs: [
          '✔ Bahan: 100% Premium Cotton Daily Wear',
          '✔ Sablon: Monokrom High-Contrast Print',
          '✔ Potongan: Relaxed Unisex Fit (Cocok untuk Pria & Wanita)',
          '✔ Ukuran Tersedia: S, M, L, XL, XXL',
        ],
        sizes: ['S', 'M', 'L', 'XL', 'XXL'],
        keywords: 'kaos kids hindia be home grey abu',
        image_url: 'assets/cbb851cb.jpg',
        shopee_url: 'https://shopee.co.id/HINDIA-KIDS-KAOS-UNISEX-i.1701437093.43530530555',
        is_custom_highlight: 0,
        is_active: 1,
        sort_order: 4,
      },
      {
        slug: 'membasuh-ver1',
        name: 'KAOS MEMBASUH (ver 1) HINDIA',
        full_title: 'KAOS MEMBASUH (ver 1) HINDIA (Kaos Unisex)',
        series_slug: 'hindia',
        series_label: 'Hindia Series',
        collection_name: 'AERISH UNISEX COLLECTION',
        card_label: 'Kaos Unisex',
        preview_text: 'Tekan card untuk membuka deskripsi lengkap & detail ukuran',
        description:
          'Kaos Unisex edisi Membasuh (ver 1) warna Mocha hangat dengan lirik penuh makna "Cukup besar \'tuk mengampuni, \'tuk mengasihi" di bagian punggung yang menyembuhkan dan menyamankan hati.',
        specs: [
          '✔ Bahan: 100% Premium Cotton Warna Mocha Eksklusif',
          '✔ Sablon: Tipografi Minimalis Depan & Lirik Punggung',
          '✔ Potongan: Relaxed Unisex Fit (Cocok untuk Pria & Wanita)',
          '✔ Ukuran Tersedia: S, M, L, XL, XXL',
        ],
        sizes: ['S', 'M', 'L', 'XL', 'XXL'],
        keywords: 'kaos membasuh ver 1 hindia coklat mocha cukup besar',
        image_url: 'assets/02ce0707.jpg',
        shopee_url: 'https://shopee.co.id/HINDIA-MEMBASUH-KAOS-UNISEX-i.1701437093.45409807789',
        is_custom_highlight: 0,
        is_active: 1,
        sort_order: 5,
      },
      {
        slug: 'membasuh-ver2',
        name: 'KAOS MEMBASUH (ver 2) HINDIA',
        full_title: 'KAOS MEMBASUH (ver 2) HINDIA (Kaos Unisex)',
        series_slug: 'hindia',
        series_label: 'Hindia Series',
        collection_name: 'AERISH UNISEX COLLECTION',
        card_label: 'Kaos Unisex',
        preview_text: 'Tekan card untuk membuka deskripsi lengkap & detail ukuran',
        description:
          'Kaos Unisex edisi Membasuh (ver 2) warna Hitam pekat dengan tipografi kaligrafi "Jadilah Tenang" di bagian punggung. Elegan, simpel, dan sangat nyaman untuk daily wear.',
        specs: [
          '✔ Bahan: 100% Premium Cotton Jet Black',
          '✔ Sablon: Kaligrafi Kontras Tajam & Tahan Lama',
          '✔ Potongan: Relaxed Unisex Fit (Cocok untuk Pria & Wanita)',
          '✔ Ukuran Tersedia: S, M, L, XL, XXL',
        ],
        sizes: ['S', 'M', 'L', 'XL', 'XXL'],
        keywords: 'kaos membasuh ver 2 hindia hitam black jadilah tenang',
        image_url: 'assets/60c93ba0.jpg',
        shopee_url: 'https://shopee.co.id/HINDIA-MEMBASUH-2-KAOS-UNISEX-i.1701437093.57209787779',
        is_custom_highlight: 0,
        is_active: 1,
        sort_order: 6,
      },
      {
        slug: 'free-custom',
        name: 'FREE CUSTOM',
        full_title: 'FREE CUSTOM — Kaos Unisex Custom Desain Sesukamu',
        series_slug: 'custom',
        series_label: 'Bebas Request',
        collection_name: 'SPECIAL CUSTOM SERVICE',
        card_label: 'Gratis Custom',
        preview_text: 'Tekan card untuk membuka deskripsi layanan custom',
        description:
          'Spesial untukmu, AERISH menyediakan layanan FREE CUSTOM desain agar kamu bisa mewujudkan kaos impianmu sendiri tanpa biaya tambahan! Tampil beda, bebas request tulisan, lirik, atau gambar sesukamu.',
        specs: [
          '✔ Gratis Biaya Custom Desain (Bebas Request Depan / Belakang)',
          '✔ Bahan: 100% Premium Cotton Daily Wear',
          '✔ Konsultasi Desain Mudah via WhatsApp Resmi AERISH',
          '✔ Ukuran Tersedia: S, M, L, XL, XXL',
        ],
        sizes: ['S', 'M', 'L', 'XL', 'XXL'],
        keywords: 'free custom request desain sendiri bebas',
        image_url: 'assets/40765cd1.jpg',
        shopee_url: 'https://shopee.co.id/KAOS-UNISEX-CUSTOM-i.1701437093.44484763439',
        is_custom_highlight: 1,
        is_active: 1,
        sort_order: 7,
      },
    ];

    const insertProd = db.prepare(`
      INSERT INTO products (
        slug, name, full_title, series_slug, series_label, collection_name,
        card_label, preview_text, description, specs_json, sizes_json,
        keywords, image_url, shopee_url, is_custom_highlight, is_active, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const p of initialProducts) {
      insertProd.run(
        p.slug,
        p.name,
        p.full_title,
        p.series_slug,
        p.series_label,
        p.collection_name,
        p.card_label,
        p.preview_text,
        p.description,
        JSON.stringify(p.specs),
        JSON.stringify(p.sizes),
        p.keywords,
        p.image_url,
        p.shopee_url,
        p.is_custom_highlight,
        p.is_active,
        p.sort_order
      );
    }
  }

  // 4. Seed Pengaturan Kontak Resmi jika belum ada
  const defaultSettings = {
    whatsapp_number: '6289672649620',
    shopee_store_url: 'https://shopee.co.id/aerish.id',
    instagram_url: 'https://www.instagram.com/aerish.idd',
    tiktok_url: 'https://www.tiktok.com/@aerish.idd',
    session_secret: crypto.randomBytes(32).toString('hex'),
  };

  const upsertSetting = db.prepare(
    'INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)'
  );
  for (const [k, v] of Object.entries(defaultSettings)) {
    upsertSetting.run(k, v);
  }
}

/**
 * Format baris produk dari SQLite menjadi objek JSON bersih
 */
function formatProductRow(row) {
  if (!row) return null;
  let specs = [];
  let sizes = ['S', 'M', 'L', 'XL', 'XXL'];
  try {
    specs = JSON.parse(row.specs_json || '[]');
  } catch (_) {
    specs = [];
  }
  try {
    sizes = JSON.parse(row.sizes_json || '["S","M","L","XL","XXL"]');
  } catch (_) {
    sizes = ['S', 'M', 'L', 'XL', 'XXL'];
  }

  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    fullTitle: row.full_title,
    seriesSlug: row.series_slug,
    seriesLabel: row.series_label,
    collectionName: row.collection_name,
    cardLabel: row.card_label,
    previewText: row.preview_text,
    description: row.description,
    specs,
    sizes,
    keywords: row.keywords,
    imageUrl: row.image_url,
    shopeeUrl: row.shopee_url,
    isCustomHighlight: Boolean(row.is_custom_highlight),
    isActive: Boolean(row.is_active),
    sortOrder: row.sort_order,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

initDatabase();

if (require.main === module) {
  const total = db.prepare('SELECT COUNT(*) AS count FROM products').get().count;
  console.log(`✅ Database SQLite AERISH siap di ${DB_PATH} (${total} produk terdaftar).`);
}

module.exports = {
  db,
  DB_PATH,
  UPLOADS_DIR,
  hashPassword,
  verifyPassword,
  formatProductRow,
};
