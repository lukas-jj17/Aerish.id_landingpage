/**
 * ============================================================================
 * AERISH OFFICIAL STORE — BACKEND SERVER & REST API (Express + SQLite)
 * Menjalankan:
 *   1. Landing Page Utama Pengunjung  -> http://localhost:3000/
 *   2. Website Panel Admin AERISH     -> http://localhost:3000/admin
 *   3. REST API Katalog & Admin CRUD  -> http://localhost:3000/api/...
 * ============================================================================
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const multer = require('multer');

const {
  db,
  UPLOADS_DIR,
  hashPassword,
  verifyPassword,
  formatProductRow,
} = require('./database/seed');

const app = express();
const PORT = process.env.PORT || 3000;
const COOKIE_NAME = 'aerish_admin_session';

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));

/* --------------------------------------------------------------------------
 * HELPER: COOKIE & SIGNED TOKEN SESSION (HMAC-SHA256)
 * -------------------------------------------------------------------------- */
function getSessionSecret() {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get('session_secret');
  return row ? row.value : 'aerish-fallback-secret-key';
}

function createSignedToken(payload) {
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(data)
    .digest('base64url');
  return `${data}.${sig}`;
}

function verifySignedToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [data, sig] = token.split('.');
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(data)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (!payload.exp || Date.now() > payload.exp) return null;
    return payload;
  } catch (_) {
    return null;
  }
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const cookies = {};
  header.split(';').forEach((pair) => {
    const idx = pair.indexOf('=');
    if (idx > -1) {
      const k = pair.slice(0, idx).trim();
      const v = decodeURIComponent(pair.slice(idx + 1).trim());
      cookies[k] = v;
    }
  });
  return cookies;
}

function getAuthenticatedAdmin(req) {
  const cookies = parseCookies(req);
  const payload = verifySignedToken(cookies[COOKIE_NAME]);
  if (!payload || !payload.adminId) return null;

  const admin = db
    .prepare('SELECT id, username, display_name FROM admins WHERE id = ?')
    .get(payload.adminId);
  if (!admin) return null;

  return {
    id: admin.id,
    username: admin.username,
    displayName: admin.display_name,
  };
}

function requireAdminApi(req, res, next) {
  const admin = getAuthenticatedAdmin(req);
  if (!admin) {
    return res.status(401).json({
      ok: false,
      message: 'Sesi login berakhir atau belum terautentikasi. Silakan login kembali.',
    });
  }
  req.admin = admin;
  next();
}

function requireAdminPage(req, res, next) {
  const admin = getAuthenticatedAdmin(req);
  if (!admin) {
    return res.redirect('/admin/login');
  }
  req.admin = admin;
  next();
}

/* --------------------------------------------------------------------------
 * HELPER: MULTER UPLOAD GAMBAR BAJU KE assets/uploads/
 * -------------------------------------------------------------------------- */
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    if (!fs.existsSync(UPLOADS_DIR)) {
      fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    }
    cb(null, UPLOADS_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase() || '.jpg';
    const safeExt = ['.jpg', '.jpeg', '.png', '.webp', '.gif'].includes(ext) ? ext : '.jpg';
    const uniqueSuffix = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    cb(null, `kaos-${uniqueSuffix}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 8 * 1024 * 1024 }, // Maks 8MB per foto
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Format gambar harus berupa JPG, PNG, WEBP, atau GIF.'));
    }
  },
});

function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || `produk-${Date.now()}`;
}

function generateUniqueProductSlug(baseText, excludeId = null) {
  const base = slugify(baseText);
  let candidate = base;
  let counter = 2;

  while (true) {
    const existing = excludeId
      ? db.prepare('SELECT id FROM products WHERE slug = ? AND id != ?').get(candidate, excludeId)
      : db.prepare('SELECT id FROM products WHERE slug = ?').get(candidate);
    if (!existing) return candidate;
    candidate = `${base}-${counter}`;
    counter += 1;
  }
}

function parseSpecsInput(rawSpecs) {
  let list = [];
  if (Array.isArray(rawSpecs)) {
    list = rawSpecs;
  } else if (typeof rawSpecs === 'string') {
    const trimmed = rawSpecs.trim();
    if (trimmed.startsWith('[')) {
      try {
        list = JSON.parse(trimmed);
      } catch (_) {
        list = trimmed.split(/\r?\n/);
      }
    } else {
      list = trimmed.split(/\r?\n/);
    }
  }

  return list
    .map((item) => String(item || '').trim())
    .filter(Boolean)
    .map((item) => (item.startsWith('✔') ? item : `✔ ${item.replace(/^[-*•]\s*/, '')}`));
}

function parseSizesInput(rawSizes) {
  const validOrder = ['S', 'M', 'L', 'XL', 'XXL'];
  let list = [];

  if (Array.isArray(rawSizes)) {
    list = rawSizes;
  } else if (typeof rawSizes === 'string') {
    const trimmed = rawSizes.trim();
    if (trimmed.startsWith('[')) {
      try {
        list = JSON.parse(trimmed);
      } catch (_) {
        list = trimmed.split(',');
      }
    } else {
      list = trimmed.split(',');
    }
  }

  const normalized = list
    .map((s) => String(s || '').trim().toUpperCase())
    .filter((s) => validOrder.includes(s));

  return normalized.length > 0 ? validOrder.filter((s) => normalized.includes(s)) : validOrder;
}

function deleteUploadedFileIfUnused(imageUrl, excludeProductId = null) {
  if (!imageUrl || !imageUrl.startsWith('assets/uploads/')) return;
  const stillUsed = excludeProductId
    ? db
        .prepare('SELECT COUNT(*) AS count FROM products WHERE image_url = ? AND id != ?')
        .get(imageUrl, excludeProductId).count
    : db.prepare('SELECT COUNT(*) AS count FROM products WHERE image_url = ?').get(imageUrl).count;

  if (stillUsed > 0) return;

  const fileName = path.basename(imageUrl);
  const fullPath = path.join(UPLOADS_DIR, fileName);
  if (fs.existsSync(fullPath)) {
    try {
      fs.unlinkSync(fullPath);
    } catch (_) {
      // Abaikan jika gagal hapus file sementara
    }
  }
}

function getPublicSettings() {
  const rows = db
    .prepare(
      "SELECT key, value FROM settings WHERE key IN ('whatsapp_number', 'shopee_store_url', 'instagram_url', 'tiktok_url')"
    )
    .all();
  const result = {};
  for (const r of rows) {
    result[r.key] = r.value;
  }
  return result;
}

/* --------------------------------------------------------------------------
 * 1. API AUTENTIKASI ADMIN
 * -------------------------------------------------------------------------- */
app.post('/api/auth/login', (req, res) => {
  const username = String(req.body.username || '').trim();
  const password = String(req.body.password || '');

  if (!username || !password) {
    return res.status(400).json({ ok: false, message: 'Username dan password wajib diisi.' });
  }

  const admin = db
    .prepare('SELECT id, username, password_hash, display_name FROM admins WHERE username = ?')
    .get(username);

  if (!admin || !verifyPassword(password, admin.password_hash)) {
    return res.status(401).json({ ok: false, message: 'Username atau password salah.' });
  }

  const maxAgeMs = 7 * 24 * 60 * 60 * 1000; // 7 hari
  const token = createSignedToken({
    adminId: admin.id,
    username: admin.username,
    exp: Date.now() + maxAgeMs,
  });

  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: maxAgeMs,
    path: '/',
  });

  return res.json({
    ok: true,
    message: 'Login berhasil.',
    admin: {
      id: admin.id,
      username: admin.username,
      displayName: admin.display_name,
    },
  });
});

app.post('/api/auth/logout', (_req, res) => {
  res.clearCookie(COOKIE_NAME, { path: '/' });
  return res.json({ ok: true, message: 'Berhasil keluar dari Panel Admin.' });
});

app.get('/api/auth/me', requireAdminApi, (req, res) => {
  return res.json({ ok: true, admin: req.admin });
});

app.put('/api/auth/password', requireAdminApi, (req, res) => {
  const currentPassword = String(req.body.currentPassword || '');
  const newPassword = String(req.body.newPassword || '');
  const newDisplayName = String(req.body.displayName || req.admin.displayName).trim();

  if (!currentPassword || newPassword.length < 6) {
    return res.status(400).json({
      ok: false,
      message: 'Password lama wajib diisi dan password baru minimal 6 karakter.',
    });
  }

  const adminRow = db.prepare('SELECT * FROM admins WHERE id = ?').get(req.admin.id);
  if (!adminRow || !verifyPassword(currentPassword, adminRow.password_hash)) {
    return res.status(400).json({ ok: false, message: 'Password saat ini tidak sesuai.' });
  }

  const updatedHash = hashPassword(newPassword);
  db.prepare('UPDATE admins SET password_hash = ?, display_name = ? WHERE id = ?').run(
    updatedHash,
    newDisplayName || 'Admin AERISH',
    req.admin.id
  );

  return res.json({ ok: true, message: 'Password & profil Admin berhasil diperbarui.' });
});

/* --------------------------------------------------------------------------
 * 2. API PUBLIK KATALOG (UNTUK LANDING PAGE PENGUNJUNG)
 * -------------------------------------------------------------------------- */
app.get('/api/products', (_req, res) => {
  const productRows = db
    .prepare('SELECT * FROM products WHERE is_active = 1 ORDER BY sort_order ASC, id ASC')
    .all();
  const products = productRows.map(formatProductRow);

  const categoryRows = db
    .prepare('SELECT * FROM categories ORDER BY sort_order ASC, label ASC')
    .all();

  const countsBySlug = {};
  for (const p of products) {
    countsBySlug[p.seriesSlug] = (countsBySlug[p.seriesSlug] || 0) + 1;
  }

  const categories = categoryRows.map((c) => ({
    slug: c.slug,
    label: c.label,
    badgeText: c.badge_text,
    isAccent: Boolean(c.is_accent),
    sortOrder: c.sort_order,
    count: countsBySlug[c.slug] || 0,
  }));

  return res.json({
    ok: true,
    products,
    categories,
    settings: getPublicSettings(),
  });
});

/* --------------------------------------------------------------------------
 * 3. API PANEL ADMIN — CRUD PRODUK BAJU
 * -------------------------------------------------------------------------- */
app.get('/api/admin/products', requireAdminApi, (_req, res) => {
  const productRows = db
    .prepare('SELECT * FROM products ORDER BY sort_order ASC, id ASC')
    .all();
  const products = productRows.map(formatProductRow);

  const categoryRows = db
    .prepare('SELECT * FROM categories ORDER BY sort_order ASC, label ASC')
    .all();

  const totalByCat = {};
  for (const p of products) {
    totalByCat[p.seriesSlug] = (totalByCat[p.seriesSlug] || 0) + 1;
  }

  const categories = categoryRows.map((c) => ({
    slug: c.slug,
    label: c.label,
    badgeText: c.badge_text,
    isAccent: Boolean(c.is_accent),
    sortOrder: c.sort_order,
    productCount: totalByCat[c.slug] || 0,
  }));

  const activeCount = products.filter((p) => p.isActive).length;

  return res.json({
    ok: true,
    products,
    categories,
    settings: getPublicSettings(),
    stats: {
      totalProducts: products.length,
      activeProducts: activeCount,
      hiddenProducts: products.length - activeCount,
      totalCategories: categories.length,
    },
  });
});

app.post('/api/admin/products', requireAdminApi, upload.single('image'), (req, res) => {
  const name = String(req.body.name || '').trim();
  const description = String(req.body.description || '').trim();
  const seriesSlug = String(req.body.seriesSlug || '').trim();

  if (!name || !description || !seriesSlug) {
    if (req.file) fs.unlinkSync(req.file.path);
    return res.status(400).json({
      ok: false,
      message: 'Nama baju, kategori series, dan deskripsi produk wajib diisi.',
    });
  }

  let imageUrl = String(req.body.existingImageUrl || '').trim();
  if (req.file) {
    imageUrl = `assets/uploads/${req.file.filename}`;
  }

  if (!imageUrl) {
    return res.status(400).json({
      ok: false,
      message: 'Silakan upload foto produk baju terlebih dahulu.',
    });
  }

  const catRow = db.prepare('SELECT * FROM categories WHERE slug = ?').get(seriesSlug);
  const seriesLabel =
    String(req.body.seriesLabel || '').trim() ||
    (catRow ? catRow.badge_text : seriesSlug.toUpperCase());

  const fullTitle =
    String(req.body.fullTitle || '').trim() || `${name} (Kaos Unisex)`;
  const collectionName =
    String(req.body.collectionName || '').trim() || 'AERISH UNISEX COLLECTION';
  const cardLabel = String(req.body.cardLabel || '').trim() || 'Kaos Unisex';
  const previewText =
    String(req.body.previewText || '').trim() ||
    'Tekan card untuk membuka deskripsi lengkap & detail ukuran';
  const shopeeUrl =
    String(req.body.shopeeUrl || '').trim() || 'https://shopee.co.id/aerish.id';
  const keywords =
    String(req.body.keywords || '').trim() ||
    `${name.toLowerCase()} ${seriesLabel.toLowerCase()}`;

  const specs = parseSpecsInput(req.body.specs);
  const sizes = parseSizesInput(req.body.sizes);

  if (specs.length === 0) {
    specs.push(
      '✔ Bahan: 100% Premium Cotton Soft & Breathable (Nyaman untuk Daily Wear)',
      '✔ Potongan: Relaxed Unisex Fit (Cocok untuk Pria & Wanita)',
      `✔ Ukuran Tersedia: ${sizes.join(', ')}`
    );
  }

  const isCustomHighlight =
    req.body.isCustomHighlight === 'true' ||
    req.body.isCustomHighlight === true ||
    req.body.isCustomHighlight === '1'
      ? 1
      : 0;
  const isActive =
    req.body.isActive === 'false' || req.body.isActive === false || req.body.isActive === '0'
      ? 0
      : 1;

  const maxSortRow = db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS maxSort FROM products').get();
  const sortOrder = Number.isFinite(Number(req.body.sortOrder)) && req.body.sortOrder !== ''
    ? Number(req.body.sortOrder)
    : maxSortRow.maxSort + 1;

  const slug = generateUniqueProductSlug(req.body.slug || name);

  const info = db
    .prepare(
      `INSERT INTO products (
        slug, name, full_title, series_slug, series_label, collection_name,
        card_label, preview_text, description, specs_json, sizes_json,
        keywords, image_url, shopee_url, is_custom_highlight, is_active, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      slug,
      name,
      fullTitle,
      seriesSlug,
      seriesLabel,
      collectionName,
      cardLabel,
      previewText,
      description,
      JSON.stringify(specs),
      JSON.stringify(sizes),
      keywords,
      imageUrl,
      shopeeUrl,
      isCustomHighlight,
      isActive,
      sortOrder
    );

  const created = db.prepare('SELECT * FROM products WHERE id = ?').get(info.lastInsertRowid);
  return res.status(201).json({
    ok: true,
    message: `Produk "${name}" berhasil ditambahkan ke katalog!`,
    product: formatProductRow(created),
  });
});

app.put('/api/admin/products/:id', requireAdminApi, upload.single('image'), (req, res) => {
  const productId = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(productId);

  if (!existing) {
    if (req.file) fs.unlinkSync(req.file.path);
    return res.status(404).json({ ok: false, message: 'Produk tidak ditemukan.' });
  }

  const name = String(req.body.name || existing.name).trim();
  const description = String(req.body.description || existing.description).trim();
  const seriesSlug = String(req.body.seriesSlug || existing.series_slug).trim();

  if (!name || !description || !seriesSlug) {
    if (req.file) fs.unlinkSync(req.file.path);
    return res.status(400).json({
      ok: false,
      message: 'Nama baju, kategori series, dan deskripsi produk wajib diisi.',
    });
  }

  let imageUrl = existing.image_url;
  const oldImageUrl = existing.image_url;

  if (req.file) {
    imageUrl = `assets/uploads/${req.file.filename}`;
  } else if (req.body.existingImageUrl && String(req.body.existingImageUrl).trim()) {
    imageUrl = String(req.body.existingImageUrl).trim();
  }

  const catRow = db.prepare('SELECT * FROM categories WHERE slug = ?').get(seriesSlug);
  const seriesLabel =
    String(req.body.seriesLabel || '').trim() ||
    (catRow ? catRow.badge_text : existing.series_label);

  const fullTitle =
    String(req.body.fullTitle || '').trim() || `${name} (Kaos Unisex)`;
  const collectionName =
    String(req.body.collectionName || '').trim() || existing.collection_name;
  const cardLabel = String(req.body.cardLabel || '').trim() || existing.card_label;
  const previewText = String(req.body.previewText || '').trim() || existing.preview_text;
  const shopeeUrl = String(req.body.shopeeUrl || '').trim() || existing.shopee_url;
  const keywords = String(req.body.keywords || '').trim();

  const specs = req.body.specs !== undefined
    ? parseSpecsInput(req.body.specs)
    : JSON.parse(existing.specs_json || '[]');
  const sizes = req.body.sizes !== undefined
    ? parseSizesInput(req.body.sizes)
    : JSON.parse(existing.sizes_json || '["S","M","L","XL","XXL"]');

  const isCustomHighlight =
    req.body.isCustomHighlight !== undefined
      ? req.body.isCustomHighlight === 'true' ||
        req.body.isCustomHighlight === true ||
        req.body.isCustomHighlight === '1'
        ? 1
        : 0
      : existing.is_custom_highlight;

  const isActive =
    req.body.isActive !== undefined
      ? req.body.isActive === 'false' ||
        req.body.isActive === false ||
        req.body.isActive === '0'
        ? 0
        : 1
      : existing.is_active;

  const sortOrder =
    req.body.sortOrder !== undefined && req.body.sortOrder !== ''
      ? Number(req.body.sortOrder)
      : existing.sort_order;

  db.prepare(
    `UPDATE products SET
      name = ?,
      full_title = ?,
      series_slug = ?,
      series_label = ?,
      collection_name = ?,
      card_label = ?,
      preview_text = ?,
      description = ?,
      specs_json = ?,
      sizes_json = ?,
      keywords = ?,
      image_url = ?,
      shopee_url = ?,
      is_custom_highlight = ?,
      is_active = ?,
      sort_order = ?,
      updated_at = CURRENT_TIMESTAMP
    WHERE id = ?`
  ).run(
    name,
    fullTitle,
    seriesSlug,
    seriesLabel,
    collectionName,
    cardLabel,
    previewText,
    description,
    JSON.stringify(specs),
    JSON.stringify(sizes),
    keywords,
    imageUrl,
    shopeeUrl,
    isCustomHighlight,
    isActive,
    sortOrder,
    productId
  );

  if (oldImageUrl !== imageUrl) {
    deleteUploadedFileIfUnused(oldImageUrl, productId);
  }

  const updated = db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
  return res.json({
    ok: true,
    message: `Produk "${name}" berhasil diperbarui.`,
    product: formatProductRow(updated),
  });
});

app.patch('/api/admin/products/:id/status', requireAdminApi, (req, res) => {
  const productId = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
  if (!existing) {
    return res.status(404).json({ ok: false, message: 'Produk tidak ditemukan.' });
  }

  const nextActive =
    req.body.isActive !== undefined
      ? req.body.isActive ? 1 : 0
      : existing.is_active ? 0 : 1;

  db.prepare('UPDATE products SET is_active = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(
    nextActive,
    productId
  );

  const updated = db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
  return res.json({
    ok: true,
    message: nextActive
      ? `Produk "${updated.name}" ditampilkan kembali di katalog.`
      : `Produk "${updated.name}" disembunyikan dari katalog pengunjung.`,
    product: formatProductRow(updated),
  });
});

app.patch('/api/admin/products/:id/order', requireAdminApi, (req, res) => {
  const productId = Number(req.params.id);
  const direction = String(req.body.direction || ''); // 'up' atau 'down'
  const allRows = db
    .prepare('SELECT id, sort_order FROM products ORDER BY sort_order ASC, id ASC')
    .all();

  const idx = allRows.findIndex((r) => r.id === productId);
  if (idx === -1) {
    return res.status(404).json({ ok: false, message: 'Produk tidak ditemukan.' });
  }

  const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (swapIdx < 0 || swapIdx >= allRows.length) {
    return res.json({ ok: true, message: 'Urutan sudah berada di batas.' });
  }

  // Normalisasi urutan berurutan lalu tukar posisi
  const reordered = allRows.map((r) => r.id);
  const temp = reordered[idx];
  reordered[idx] = reordered[swapIdx];
  reordered[swapIdx] = temp;

  const updateStmt = db.prepare('UPDATE products SET sort_order = ? WHERE id = ?');
  reordered.forEach((id, i) => {
    updateStmt.run(i + 1, id);
  });

  return res.json({ ok: true, message: 'Urutan tampilan produk berhasil diperbarui.' });
});

app.delete('/api/admin/products/:id', requireAdminApi, (req, res) => {
  const productId = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
  if (!existing) {
    return res.status(404).json({ ok: false, message: 'Produk tidak ditemukan.' });
  }

  db.prepare('DELETE FROM products WHERE id = ?').run(productId);
  deleteUploadedFileIfUnused(existing.image_url);

  return res.json({
    ok: true,
    message: `Produk "${existing.name}" telah dihapus dari katalog.`,
  });
});

/* --------------------------------------------------------------------------
 * 4. API PANEL ADMIN — KELOLA KATEGORI SERIES & PENGATURAN TOKO
 * -------------------------------------------------------------------------- */
app.post('/api/admin/categories', requireAdminApi, (req, res) => {
  const label = String(req.body.label || '').trim();
  if (!label) {
    return res.status(400).json({ ok: false, message: 'Nama kategori series wajib diisi.' });
  }

  const slug = slugify(req.body.slug || label);
  const badgeText = String(req.body.badgeText || label).trim();
  const isAccent = req.body.isAccent ? 1 : 0;

  const existing = db.prepare('SELECT slug FROM categories WHERE slug = ?').get(slug);
  if (existing) {
    return res.status(400).json({
      ok: false,
      message: `Kategori dengan kode "${slug}" sudah terdaftar.`,
    });
  }

  const maxSort = db
    .prepare('SELECT COALESCE(MAX(sort_order), 0) AS maxSort FROM categories')
    .get().maxSort;

  db.prepare(
    'INSERT INTO categories (slug, label, badge_text, is_accent, sort_order) VALUES (?, ?, ?, ?, ?)'
  ).run(slug, label, badgeText, isAccent, maxSort + 1);

  return res.status(201).json({
    ok: true,
    message: `Kategori "${label}" berhasil ditambahkan.`,
    category: { slug, label, badgeText, isAccent: Boolean(isAccent), sortOrder: maxSort + 1 },
  });
});

app.delete('/api/admin/categories/:slug', requireAdminApi, (req, res) => {
  const slug = String(req.params.slug || '').trim();
  const usedCount = db
    .prepare('SELECT COUNT(*) AS count FROM products WHERE series_slug = ?')
    .get(slug).count;

  if (usedCount > 0) {
    return res.status(400).json({
      ok: false,
      message: `Kategori ini masih dipakai oleh ${usedCount} produk. Pindahkan atau hapus produk terkait terlebih dahulu.`,
    });
  }

  db.prepare('DELETE FROM categories WHERE slug = ?').run(slug);
  return res.json({ ok: true, message: 'Kategori berhasil dihapus.' });
});

app.put('/api/admin/settings', requireAdminApi, (req, res) => {
  const allowedKeys = ['whatsapp_number', 'shopee_store_url', 'instagram_url', 'tiktok_url'];
  const upsert = db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  );

  for (const key of allowedKeys) {
    if (req.body[key] !== undefined) {
      let val = String(req.body[key]).trim();
      if (key === 'whatsapp_number') {
        val = val.replace(/[^0-9]/g, '');
      }
      if (val) {
        upsert.run(key, val);
      }
    }
  }

  return res.json({
    ok: true,
    message: 'Pengaturan kontak toko berhasil disimpan.',
    settings: getPublicSettings(),
  });
});

/* --------------------------------------------------------------------------
 * 5. ROUTING HALAMAN STATIS YANG AMAN (PUBLIC & ADMIN PANEL)
 * -------------------------------------------------------------------------- */
// File gambar dan aset publik
app.use('/assets', express.static(path.join(__dirname, 'assets')));

// File aset statis khusus Panel Admin (CSS & JS)
app.get('/admin/admin.css', (_req, res) => {
  res.sendFile(path.join(__dirname, 'admin', 'admin.css'));
});
app.get('/admin/admin.js', (_req, res) => {
  res.sendFile(path.join(__dirname, 'admin', 'admin.js'));
});

// Halaman Login Admin
app.get('/admin/login', (req, res) => {
  if (getAuthenticatedAdmin(req)) {
    return res.redirect('/admin');
  }
  return res.sendFile(path.join(__dirname, 'admin', 'login.html'));
});

// Halaman Utama Dashboard Panel Admin (Terproteksi Login)
app.get(['/admin', '/admin/'], requireAdminPage, (_req, res) => {
  return res.sendFile(path.join(__dirname, 'admin', 'index.html'));
});

// Halaman Utama Pengunjung (Whitelist file publik agar database & server.js aman)
app.get(['/', '/index.html'], (_req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});
app.get('/style.css', (_req, res) => {
  res.sendFile(path.join(__dirname, 'style.css'));
});
app.get('/script.js', (_req, res) => {
  res.sendFile(path.join(__dirname, 'script.js'));
});

// Error Handler (termasuk error ukuran/format Multer)
app.use((err, _req, res, _next) => {
  if (err instanceof multer.MulterError) {
    return res.status(400).json({
      ok: false,
      message:
        err.code === 'LIMIT_FILE_SIZE'
          ? 'Ukuran file gambar terlalu besar (maksimal 8MB).'
          : `Gagal mengunggah gambar: ${err.message}`,
    });
  }
  if (err) {
    return res.status(400).json({ ok: false, message: err.message || 'Terjadi kesalahan server.' });
  }
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log('============================================================');
    console.log('🚀 AERISH OFFICIAL SERVER BERJALAN');
    console.log(`🌐 Website Utama : http://localhost:${PORT}`);
    console.log(`🔐 Panel Admin   : http://localhost:${PORT}/admin`);
    console.log('============================================================');
  });
}

module.exports = app;
