/**
 * ============================================================================
 * AERISH OFFICIAL STORE — VERCEL FUNCTION & EXPRESS API (api/index.js)
 * Terintegrasi dengan @vercel/blob untuk penyimpanan katalog & foto produk
 * real-time, serta @vercel/functions untuk Custom Metrics produksi.
 * ============================================================================
 */

const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const multer = require('multer');
const { metric } = require('@vercel/functions');

const {
  hashPassword,
  verifyPassword,
  loadCatalogState,
  saveCatalogState,
  uploadProductImage,
  deleteProductImageIfBlob,
} = require('../lib/storage');

const ROOT_DIR = path.resolve(__dirname, '..');
const ADMIN_DIR = path.join(ROOT_DIR, 'admin');
const COOKIE_NAME = 'aerish_admin_session';

const app = express();

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));

// Pastikan endpoint API & halaman Admin tidak di-cache oleh CDN
app.use(['/api', '/admin'], (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  next();
});

/* --------------------------------------------------------------------------
 * HELPER: COOKIE & SIGNED TOKEN SESSION (HMAC-SHA256)
 * -------------------------------------------------------------------------- */
function getSessionSecret() {
  return process.env.SESSION_SECRET || 'aerish-local-dev-session-secret-2026';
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

async function getAuthenticatedAdmin(req) {
  const cookies = parseCookies(req);
  const payload = verifySignedToken(cookies[COOKIE_NAME]);
  if (!payload || !payload.adminId) return null;

  const state = await loadCatalogState();
  const admin = (state.admins || []).find((a) => a.id === payload.adminId);
  if (!admin) return null;

  return {
    id: admin.id,
    username: admin.username,
    displayName: admin.displayName || 'Admin Resmi AERISH',
  };
}

async function requireAdminApi(req, res, next) {
  try {
    const admin = await getAuthenticatedAdmin(req);
    if (!admin) {
      return res.status(401).json({
        ok: false,
        message: 'Sesi login berakhir atau belum terautentikasi. Silakan login kembali.',
      });
    }
    req.admin = admin;
    return next();
  } catch (err) {
    return next(err);
  }
}

async function requireAdminPage(req, res, next) {
  try {
    const admin = await getAuthenticatedAdmin(req);
    if (!admin) {
      return res.redirect('/admin/login');
    }
    req.admin = admin;
    return next();
  } catch (err) {
    return next(err);
  }
}

/* --------------------------------------------------------------------------
 * HELPER: MULTER MEMORY STORAGE (UPLOAD KE @vercel/blob)
 * -------------------------------------------------------------------------- */
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 4 * 1024 * 1024 }, // Maks 4MB (sesuai batas 4.5MB Vercel Function)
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
  return (
    String(text || '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || `produk-${Date.now()}`
  );
}

function generateUniqueProductSlug(products, baseText, excludeId = null) {
  const base = slugify(baseText);
  let candidate = base;
  let counter = 2;

  while (products.some((p) => p.slug === candidate && p.id !== excludeId)) {
    candidate = `${base}-${counter}`;
    counter += 1;
  }
  return candidate;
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

/* --------------------------------------------------------------------------
 * 1. API AUTENTIKASI ADMIN
 * -------------------------------------------------------------------------- */
app.post('/api/auth/login', async (req, res, next) => {
  try {
    const username = String(req.body.username || '').trim();
    const password = String(req.body.password || '');

    if (!username || !password) {
      return res.status(400).json({ ok: false, message: 'Username dan password wajib diisi.' });
    }

    const state = await loadCatalogState();
    const admin = (state.admins || []).find((a) => a.username === username);

    if (!admin || !verifyPassword(password, admin.passwordHash)) {
      metric('admin.login', 1, { outcome: 'invalid_credentials' });
      return res.status(401).json({ ok: false, message: 'Username atau password salah.' });
    }

    const maxAgeMs = 7 * 24 * 60 * 60 * 1000;
    const token = createSignedToken({
      adminId: admin.id,
      username: admin.username,
      exp: Date.now() + maxAgeMs,
    });

    res.cookie(COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: Boolean(process.env.VERCEL) || process.env.NODE_ENV === 'production',
      maxAge: maxAgeMs,
      path: '/',
    });

    metric('admin.login', 1, { outcome: 'success' });
    return res.json({
      ok: true,
      message: 'Login berhasil.',
      admin: {
        id: admin.id,
        username: admin.username,
        displayName: admin.displayName,
      },
    });
  } catch (err) {
    return next(err);
  }
});

app.post('/api/auth/logout', (_req, res) => {
  res.clearCookie(COOKIE_NAME, { path: '/' });
  return res.json({ ok: true, message: 'Berhasil keluar dari Panel Admin.' });
});

app.get('/api/auth/me', requireAdminApi, (req, res) => {
  return res.json({ ok: true, admin: req.admin });
});

app.put('/api/auth/password', requireAdminApi, async (req, res, next) => {
  try {
    const currentPassword = String(req.body.currentPassword || '');
    const newPassword = String(req.body.newPassword || '');
    const newDisplayName = String(req.body.displayName || req.admin.displayName).trim();

    if (!currentPassword || newPassword.length < 6) {
      return res.status(400).json({
        ok: false,
        message: 'Password lama wajib diisi dan password baru minimal 6 karakter.',
      });
    }

    const state = await loadCatalogState();
    const admin = (state.admins || []).find((a) => a.id === req.admin.id);
    if (!admin || !verifyPassword(currentPassword, admin.passwordHash)) {
      return res.status(400).json({ ok: false, message: 'Password saat ini tidak sesuai.' });
    }

    admin.passwordHash = hashPassword(newPassword);
    admin.displayName = newDisplayName || 'Admin Resmi AERISH';
    await saveCatalogState(state);

    return res.json({ ok: true, message: 'Password & profil Admin berhasil diperbarui.' });
  } catch (err) {
    return next(err);
  }
});

/* --------------------------------------------------------------------------
 * 2. API PUBLIK KATALOG (UNTUK LANDING PAGE PENGUNJUNG)
 * -------------------------------------------------------------------------- */
app.get('/api/products', async (_req, res, next) => {
  const startedAt = performance.now();
  try {
    const state = await loadCatalogState();
    const activeProducts = (state.products || [])
      .filter((p) => p.isActive)
      .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0) || a.id - b.id);

    const countsBySlug = {};
    for (const p of activeProducts) {
      countsBySlug[p.seriesSlug] = (countsBySlug[p.seriesSlug] || 0) + 1;
    }

    const categories = (state.categories || [])
      .slice()
      .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0))
      .map((c) => ({
        ...c,
        count: countsBySlug[c.slug] || 0,
      }));

    metric('catalog.loaded', 1, { outcome: 'success' });
    return res.json({
      ok: true,
      products: activeProducts,
      categories,
      settings: state.settings || {},
    });
  } catch (err) {
    metric('catalog.loaded', 1, { outcome: 'error' });
    return next(err);
  } finally {
    metric('catalog.duration_ms', performance.now() - startedAt);
  }
});

/* --------------------------------------------------------------------------
 * 3. API PANEL ADMIN — CRUD PRODUK BAJU (VERCEL BLOB)
 * -------------------------------------------------------------------------- */
app.get('/api/admin/products', requireAdminApi, async (_req, res, next) => {
  try {
    const state = await loadCatalogState();
    const products = (state.products || [])
      .slice()
      .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0) || a.id - b.id);

    const totalByCat = {};
    for (const p of products) {
      totalByCat[p.seriesSlug] = (totalByCat[p.seriesSlug] || 0) + 1;
    }

    const categories = (state.categories || [])
      .slice()
      .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0))
      .map((c) => ({
        ...c,
        productCount: totalByCat[c.slug] || 0,
      }));

    const activeCount = products.filter((p) => p.isActive).length;

    return res.json({
      ok: true,
      products,
      categories,
      settings: state.settings || {},
      stats: {
        totalProducts: products.length,
        activeProducts: activeCount,
        hiddenProducts: products.length - activeCount,
        totalCategories: categories.length,
      },
    });
  } catch (err) {
    return next(err);
  }
});

app.post('/api/admin/products', requireAdminApi, upload.single('image'), async (req, res, next) => {
  try {
    const name = String(req.body.name || '').trim();
    const description = String(req.body.description || '').trim();
    const seriesSlug = String(req.body.seriesSlug || '').trim();

    if (!name || !description || !seriesSlug) {
      return res.status(400).json({
        ok: false,
        message: 'Nama baju, kategori series, dan deskripsi produk wajib diisi.',
      });
    }

    let imageUrl = String(req.body.existingImageUrl || '').trim();
    if (req.file) {
      imageUrl = await uploadProductImage(
        req.file.buffer,
        req.file.originalname,
        req.file.mimetype
      );
    }

    if (!imageUrl) {
      return res.status(400).json({
        ok: false,
        message: 'Silakan upload foto produk baju terlebih dahulu.',
      });
    }

    const state = await loadCatalogState();
    const catRow = (state.categories || []).find((c) => c.slug === seriesSlug);
    const seriesLabel =
      String(req.body.seriesLabel || '').trim() ||
      (catRow ? catRow.badgeText : seriesSlug.toUpperCase());

    const sizes = parseSizesInput(req.body.sizes);
    const specs = parseSpecsInput(req.body.specs);
    if (specs.length === 0) {
      specs.push(
        '✔ Bahan: 100% Premium Cotton Soft & Breathable (Nyaman untuk Daily Wear)',
        '✔ Potongan: Relaxed Unisex Fit (Cocok untuk Pria & Wanita)',
        `✔ Ukuran Tersedia: ${sizes.join(', ')}`
      );
    }

    const maxSort = (state.products || []).reduce(
      (acc, item) => Math.max(acc, item.sortOrder || 0),
      0
    );
    const nextId =
      state.nextProductId ||
      (state.products || []).reduce((acc, item) => Math.max(acc, item.id || 0), 0) + 1;

    const newProduct = {
      id: nextId,
      slug: generateUniqueProductSlug(state.products || [], req.body.slug || name),
      name,
      fullTitle: String(req.body.fullTitle || '').trim() || `${name} (Kaos Unisex)`,
      seriesSlug,
      seriesLabel,
      collectionName:
        String(req.body.collectionName || '').trim() || 'AERISH UNISEX COLLECTION',
      cardLabel: String(req.body.cardLabel || '').trim() || 'Kaos Unisex',
      previewText:
        String(req.body.previewText || '').trim() ||
        'Tekan card untuk membuka deskripsi lengkap & detail ukuran',
      description,
      specs,
      sizes,
      keywords:
        String(req.body.keywords || '').trim() ||
        `${name.toLowerCase()} ${seriesLabel.toLowerCase()}`,
      imageUrl,
      shopeeUrl:
        String(req.body.shopeeUrl || '').trim() || 'https://shopee.co.id/aerish.id',
      isCustomHighlight:
        req.body.isCustomHighlight === 'true' ||
        req.body.isCustomHighlight === true ||
        req.body.isCustomHighlight === '1',
      isActive: !(
        req.body.isActive === 'false' ||
        req.body.isActive === false ||
        req.body.isActive === '0'
      ),
      sortOrder: maxSort + 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    state.products.push(newProduct);
    state.nextProductId = nextId + 1;
    await saveCatalogState(state);

    metric('admin.product_saved', 1, { action: 'create', outcome: 'success' });
    return res.status(201).json({
      ok: true,
      message: `Produk "${name}" berhasil ditambahkan ke katalog!`,
      product: newProduct,
    });
  } catch (err) {
    return next(err);
  }
});

app.put('/api/admin/products/:id', requireAdminApi, upload.single('image'), async (req, res, next) => {
  try {
    const productId = Number(req.params.id);
    const state = await loadCatalogState();
    const existing = (state.products || []).find((p) => p.id === productId);

    if (!existing) {
      return res.status(404).json({ ok: false, message: 'Produk tidak ditemukan.' });
    }

    const name = String(req.body.name || existing.name).trim();
    const description = String(req.body.description || existing.description).trim();
    const seriesSlug = String(req.body.seriesSlug || existing.seriesSlug).trim();

    if (!name || !description || !seriesSlug) {
      return res.status(400).json({
        ok: false,
        message: 'Nama baju, kategori series, dan deskripsi produk wajib diisi.',
      });
    }

    const oldImageUrl = existing.imageUrl;
    let imageUrl = existing.imageUrl;

    if (req.file) {
      imageUrl = await uploadProductImage(
        req.file.buffer,
        req.file.originalname,
        req.file.mimetype
      );
    } else if (req.body.existingImageUrl && String(req.body.existingImageUrl).trim()) {
      imageUrl = String(req.body.existingImageUrl).trim();
    }

    const catRow = (state.categories || []).find((c) => c.slug === seriesSlug);

    existing.name = name;
    existing.fullTitle = String(req.body.fullTitle || '').trim() || `${name} (Kaos Unisex)`;
    existing.seriesSlug = seriesSlug;
    existing.seriesLabel =
      String(req.body.seriesLabel || '').trim() ||
      (catRow ? catRow.badgeText : existing.seriesLabel);
    existing.collectionName =
      String(req.body.collectionName || '').trim() || existing.collectionName;
    existing.cardLabel = String(req.body.cardLabel || '').trim() || existing.cardLabel;
    existing.previewText = String(req.body.previewText || '').trim() || existing.previewText;
    existing.description = description;
    existing.shopeeUrl = String(req.body.shopeeUrl || '').trim() || existing.shopeeUrl;
    existing.keywords = String(req.body.keywords || '').trim();
    existing.imageUrl = imageUrl;

    if (req.body.specs !== undefined) {
      existing.specs = parseSpecsInput(req.body.specs);
    }
    if (req.body.sizes !== undefined) {
      existing.sizes = parseSizesInput(req.body.sizes);
    }
    if (req.body.isCustomHighlight !== undefined) {
      existing.isCustomHighlight =
        req.body.isCustomHighlight === 'true' ||
        req.body.isCustomHighlight === true ||
        req.body.isCustomHighlight === '1';
    }
    if (req.body.isActive !== undefined) {
      existing.isActive = !(
        req.body.isActive === 'false' ||
        req.body.isActive === false ||
        req.body.isActive === '0'
      );
    }
    existing.updatedAt = new Date().toISOString();

    await saveCatalogState(state);

    if (oldImageUrl !== imageUrl) {
      await deleteProductImageIfBlob(oldImageUrl, state.products);
    }

    metric('admin.product_saved', 1, { action: 'update', outcome: 'success' });
    return res.json({
      ok: true,
      message: `Produk "${name}" berhasil diperbarui.`,
      product: existing,
    });
  } catch (err) {
    return next(err);
  }
});

app.patch('/api/admin/products/:id/status', requireAdminApi, async (req, res, next) => {
  try {
    const productId = Number(req.params.id);
    const state = await loadCatalogState();
    const existing = (state.products || []).find((p) => p.id === productId);
    if (!existing) {
      return res.status(404).json({ ok: false, message: 'Produk tidak ditemukan.' });
    }

    existing.isActive =
      req.body.isActive !== undefined ? Boolean(req.body.isActive) : !existing.isActive;
    existing.updatedAt = new Date().toISOString();

    await saveCatalogState(state);
    metric('admin.product_saved', 1, { action: 'toggle_status', outcome: 'success' });

    return res.json({
      ok: true,
      message: existing.isActive
        ? `Produk "${existing.name}" ditampilkan kembali di katalog.`
        : `Produk "${existing.name}" disembunyikan dari katalog pengunjung.`,
      product: existing,
    });
  } catch (err) {
    return next(err);
  }
});

app.patch('/api/admin/products/:id/order', requireAdminApi, async (req, res, next) => {
  try {
    const productId = Number(req.params.id);
    const direction = String(req.body.direction || '');
    const state = await loadCatalogState();

    state.products.sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0) || a.id - b.id);
    const idx = state.products.findIndex((p) => p.id === productId);
    if (idx === -1) {
      return res.status(404).json({ ok: false, message: 'Produk tidak ditemukan.' });
    }

    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= state.products.length) {
      return res.json({ ok: true, message: 'Urutan sudah berada di batas.' });
    }

    const temp = state.products[idx];
    state.products[idx] = state.products[swapIdx];
    state.products[swapIdx] = temp;

    state.products.forEach((p, i) => {
      p.sortOrder = i + 1;
    });

    await saveCatalogState(state);
    return res.json({ ok: true, message: 'Urutan tampilan produk berhasil diperbarui.' });
  } catch (err) {
    return next(err);
  }
});

app.delete('/api/admin/products/:id', requireAdminApi, async (req, res, next) => {
  try {
    const productId = Number(req.params.id);
    const state = await loadCatalogState();
    const idx = (state.products || []).findIndex((p) => p.id === productId);
    if (idx === -1) {
      return res.status(404).json({ ok: false, message: 'Produk tidak ditemukan.' });
    }

    const [removed] = state.products.splice(idx, 1);
    await saveCatalogState(state);
    await deleteProductImageIfBlob(removed.imageUrl, state.products);

    metric('admin.product_saved', 1, { action: 'delete', outcome: 'success' });
    return res.json({
      ok: true,
      message: `Produk "${removed.name}" telah dihapus dari katalog.`,
    });
  } catch (err) {
    return next(err);
  }
});

/* --------------------------------------------------------------------------
 * 4. API PANEL ADMIN — KATEGORI SERIES & PENGATURAN KONTAK
 * -------------------------------------------------------------------------- */
app.post('/api/admin/categories', requireAdminApi, async (req, res, next) => {
  try {
    const label = String(req.body.label || '').trim();
    if (!label) {
      return res.status(400).json({ ok: false, message: 'Nama kategori series wajib diisi.' });
    }

    const state = await loadCatalogState();
    const slug = slugify(req.body.slug || label);
    if ((state.categories || []).some((c) => c.slug === slug)) {
      return res.status(400).json({
        ok: false,
        message: `Kategori dengan kode "${slug}" sudah terdaftar.`,
      });
    }

    const maxSort = (state.categories || []).reduce(
      (acc, item) => Math.max(acc, item.sortOrder || 0),
      0
    );
    const newCat = {
      slug,
      label,
      badgeText: String(req.body.badgeText || label).trim(),
      isAccent: Boolean(req.body.isAccent),
      sortOrder: maxSort + 1,
    };

    state.categories.push(newCat);
    await saveCatalogState(state);

    return res.status(201).json({
      ok: true,
      message: `Kategori "${label}" berhasil ditambahkan.`,
      category: newCat,
    });
  } catch (err) {
    return next(err);
  }
});

app.delete('/api/admin/categories/:slug', requireAdminApi, async (req, res, next) => {
  try {
    const slug = String(req.params.slug || '').trim();
    const state = await loadCatalogState();
    const usedCount = (state.products || []).filter((p) => p.seriesSlug === slug).length;

    if (usedCount > 0) {
      return res.status(400).json({
        ok: false,
        message: `Kategori ini masih dipakai oleh ${usedCount} produk. Pindahkan atau hapus produk terkait terlebih dahulu.`,
      });
    }

    state.categories = (state.categories || []).filter((c) => c.slug !== slug);
    await saveCatalogState(state);
    return res.json({ ok: true, message: 'Kategori berhasil dihapus.' });
  } catch (err) {
    return next(err);
  }
});

app.put('/api/admin/settings', requireAdminApi, async (req, res, next) => {
  try {
    const state = await loadCatalogState();
    const allowedKeys = ['whatsapp_number', 'shopee_store_url', 'instagram_url', 'tiktok_url'];
    state.settings = state.settings || {};

    for (const key of allowedKeys) {
      if (req.body[key] !== undefined) {
        let val = String(req.body[key]).trim();
        if (key === 'whatsapp_number') {
          val = val.replace(/[^0-9]/g, '');
        }
        if (val) {
          state.settings[key] = val;
        }
      }
    }

    await saveCatalogState(state);
    return res.json({
      ok: true,
      message: 'Pengaturan kontak toko berhasil disimpan.',
      settings: state.settings,
    });
  } catch (err) {
    return next(err);
  }
});

/* --------------------------------------------------------------------------
 * 5. ROUTING HALAMAN WEBSITE PANEL ADMIN (/admin)
 * -------------------------------------------------------------------------- */
app.get('/admin/admin.css', (_req, res) => {
  res.sendFile(path.join(ADMIN_DIR, 'admin.css'));
});

app.get('/admin/admin.js', (_req, res) => {
  res.sendFile(path.join(ADMIN_DIR, 'admin.js'));
});

app.get('/admin/login', async (req, res, next) => {
  try {
    if (await getAuthenticatedAdmin(req)) {
      return res.redirect('/admin');
    }
    return res.sendFile(path.join(ADMIN_DIR, 'login.html'));
  } catch (err) {
    return next(err);
  }
});

app.get(['/admin', '/admin/'], requireAdminPage, (_req, res) => {
  return res.sendFile(path.join(ADMIN_DIR, 'index.html'));
});

// Error Handler (termasuk validasi ukuran/format Multer)
app.use((err, _req, res, _next) => {
  console.error('[AERISH API Error]:', err);
  if (err instanceof multer.MulterError) {
    return res.status(400).json({
      ok: false,
      message:
        err.code === 'LIMIT_FILE_SIZE'
          ? 'Ukuran file gambar terlalu besar (maksimal 4MB untuk server cloud).'
          : `Gagal mengunggah gambar: ${err.message}`,
    });
  }
  return res.status(400).json({
    ok: false,
    message: err.message || 'Terjadi kesalahan pada server.',
  });
});

module.exports = app;
