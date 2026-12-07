/**
 * ============================================================================
 * AERISH CLOUD STORAGE ENGINE — VERCEL BLOB (@vercel/blob)
 * Menyimpan state katalog (produk, kategori, pengaturan, akun admin) secara
 * real-time tanpa stale cache, serta mengunggah foto produk ke CDN Vercel Blob.
 * Juga menyediakan fallback in-memory otomatis saat dijalankan offline lokal.
 * ============================================================================
 */

const path = require('node:path');
const crypto = require('node:crypto');

let blobSdkPromise = null;
function getBlobSdk() {
  if (!blobSdkPromise) {
    blobSdkPromise = import('@vercel/blob');
  }
  return blobSdkPromise;
}

/**
 * Hash password menggunakan scrypt bawaan Node.js
 */
function hashPassword(plainPassword, fixedSalt = null) {
  const salt = fixedSalt || crypto.randomBytes(16).toString('hex');
  const derivedKey = crypto.scryptSync(plainPassword, salt, 64).toString('hex');
  return `${salt}:${derivedKey}`;
}

/**
 * Verifikasi password dengan timingSafeEqual
 */
function verifyPassword(plainPassword, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const keyBuffer = Buffer.from(keyHex, 'hex');
  const derivedBuffer = crypto.scryptSync(plainPassword, salt, 64);
  if (keyBuffer.length !== derivedBuffer.length) return false;
  return crypto.timingSafeEqual(keyBuffer, derivedBuffer);
}

// Hash deterministik awal untuk password bawaan "aerish2026" agar konsisten di semua instance
const INITIAL_ADMIN_HASH = hashPassword('aerish2026', 'aerish2026defaultsalt0000000000');

const INITIAL_SEED_STATE = {
  version: 1,
  nextProductId: 8,
  admins: [
    {
      id: 1,
      username: 'admin',
      passwordHash: INITIAL_ADMIN_HASH,
      displayName: 'Admin Resmi AERISH',
    },
  ],
  categories: [
    { slug: 'niki', label: 'NIKI Series', badgeText: 'NIKI Series', isAccent: false, sortOrder: 1 },
    { slug: 'hindia', label: 'Hindia Series', badgeText: 'Hindia Series', isAccent: false, sortOrder: 2 },
    { slug: 'w2e', label: 'Wave to Earth', badgeText: 'Wave to Earth', isAccent: false, sortOrder: 3 },
    { slug: 'custom', label: 'Free Custom', badgeText: 'Bebas Request', isAccent: true, sortOrder: 4 },
  ],
  products: [
    {
      id: 1,
      slug: 'backburner',
      name: 'KAOS BACKBURNER NIKI',
      fullTitle: 'KAOS BACKBURNER NIKI (Kaos Unisex)',
      seriesSlug: 'niki',
      seriesLabel: 'NIKI Series',
      collectionName: 'AERISH UNISEX COLLECTION',
      cardLabel: 'Kaos Unisex',
      previewText: 'Tekan card untuk membuka deskripsi lengkap & detail ukuran',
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
      imageUrl: 'assets/f92eae2a.jpg',
      shopeeUrl: 'https://shopee.co.id/KAOS-UNISEX-NIKI-BACKBURNER-i.1701437093.52662231580',
      isCustomHighlight: false,
      isActive: true,
      sortOrder: 1,
    },
    {
      id: 2,
      slug: 'wave-to-earth',
      name: 'KAOS LOVE WAVE TO EARTH',
      fullTitle: 'KAOS LOVE WAVE TO EARTH (Kaos Unisex)',
      seriesSlug: 'w2e',
      seriesLabel: 'Wave to Earth',
      collectionName: 'AERISH UNISEX COLLECTION',
      cardLabel: 'Kaos Unisex',
      previewText: 'Tekan card untuk membuka deskripsi lengkap & detail ukuran',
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
      imageUrl: 'assets/1fa584a4.jpg',
      shopeeUrl: 'https://shopee.co.id/KAOS-UNISEX-WAVE-TO-EARTH-LOVE-i.1701437093.45562164763',
      isCustomHighlight: false,
      isActive: true,
      sortOrder: 2,
    },
    {
      id: 3,
      slug: 'lala-lost-you',
      name: 'KAOS LA LA LOST YOU NIKI',
      fullTitle: 'KAOS LA LA LOST YOU NIKI (Kaos Unisex)',
      seriesSlug: 'niki',
      seriesLabel: 'NIKI Series',
      collectionName: 'AERISH UNISEX COLLECTION',
      cardLabel: 'Kaos Unisex',
      previewText: 'Tekan card untuk membuka deskripsi lengkap & detail ukuran',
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
      imageUrl: 'assets/b3e6b32e.jpg',
      shopeeUrl: 'https://shopee.co.id/NIKI-LA-LA-LOST-YOU-KAOS-UNISEX-i.1701437093.57109787656',
      isCustomHighlight: false,
      isActive: true,
      sortOrder: 3,
    },
    {
      id: 4,
      slug: 'kids-hindia',
      name: 'KAOS KIDS HINDIA',
      fullTitle: 'KAOS KIDS HINDIA (Kaos Unisex)',
      seriesSlug: 'hindia',
      seriesLabel: 'Hindia Series',
      collectionName: 'AERISH UNISEX COLLECTION',
      cardLabel: 'Kaos Unisex',
      previewText: 'Tekan card untuk membuka deskripsi lengkap & detail ukuran',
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
      imageUrl: 'assets/cbb851cb.jpg',
      shopeeUrl: 'https://shopee.co.id/HINDIA-KIDS-KAOS-UNISEX-i.1701437093.43530530555',
      isCustomHighlight: false,
      isActive: true,
      sortOrder: 4,
    },
    {
      id: 5,
      slug: 'membasuh-ver1',
      name: 'KAOS MEMBASUH (ver 1) HINDIA',
      fullTitle: 'KAOS MEMBASUH (ver 1) HINDIA (Kaos Unisex)',
      seriesSlug: 'hindia',
      seriesLabel: 'Hindia Series',
      collectionName: 'AERISH UNISEX COLLECTION',
      cardLabel: 'Kaos Unisex',
      previewText: 'Tekan card untuk membuka deskripsi lengkap & detail ukuran',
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
      imageUrl: 'assets/02ce0707.jpg',
      shopeeUrl: 'https://shopee.co.id/HINDIA-MEMBASUH-KAOS-UNISEX-i.1701437093.45409807789',
      isCustomHighlight: false,
      isActive: true,
      sortOrder: 5,
    },
    {
      id: 6,
      slug: 'membasuh-ver2',
      name: 'KAOS MEMBASUH (ver 2) HINDIA',
      fullTitle: 'KAOS MEMBASUH (ver 2) HINDIA (Kaos Unisex)',
      seriesSlug: 'hindia',
      seriesLabel: 'Hindia Series',
      collectionName: 'AERISH UNISEX COLLECTION',
      cardLabel: 'Kaos Unisex',
      previewText: 'Tekan card untuk membuka deskripsi lengkap & detail ukuran',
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
      imageUrl: 'assets/60c93ba0.jpg',
      shopeeUrl: 'https://shopee.co.id/HINDIA-MEMBASUH-2-KAOS-UNISEX-i.1701437093.57209787779',
      isCustomHighlight: false,
      isActive: true,
      sortOrder: 6,
    },
    {
      id: 7,
      slug: 'free-custom',
      name: 'FREE CUSTOM',
      fullTitle: 'FREE CUSTOM — Kaos Unisex Custom Desain Sesukamu',
      seriesSlug: 'custom',
      seriesLabel: 'Bebas Request',
      collectionName: 'SPECIAL CUSTOM SERVICE',
      cardLabel: 'Gratis Custom',
      previewText: 'Tekan card untuk membuka deskripsi layanan custom',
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
      imageUrl: 'assets/40765cd1.jpg',
      shopeeUrl: 'https://shopee.co.id/KAOS-UNISEX-CUSTOM-i.1701437093.44484763439',
      isCustomHighlight: true,
      isActive: true,
      sortOrder: 7,
    },
  ],
  settings: {
    whatsapp_number: '6289672649620',
    shopee_store_url: 'https://shopee.co.id/aerish.id',
    instagram_url: 'https://www.instagram.com/aerish.idd',
    tiktok_url: 'https://www.tiktok.com/@aerish.idd',
  },
};

const STATE_BLOB_PREFIX = 'state/aerish-catalog-';
let localMemoryState = null;

function cloneDeep(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function hasVercelBlobToken() {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

/**
 * Membaca state katalog terbaru dari Vercel Blob (atau fallback lokal)
 */
async function loadCatalogState() {
  if (!hasVercelBlobToken()) {
    if (!localMemoryState) {
      localMemoryState = cloneDeep(INITIAL_SEED_STATE);
    }
    return cloneDeep(localMemoryState);
  }

  const { list } = await getBlobSdk();
  const { blobs } = await list({ prefix: STATE_BLOB_PREFIX });

  if (!blobs || blobs.length === 0) {
    return cloneDeep(INITIAL_SEED_STATE);
  }

  // Urutkan berdasarkan waktu unggah terbaru agar selalu strongly consistent
  blobs.sort((a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime());
  const latestBlob = blobs[0];

  const response = await fetch(latestBlob.url, { cache: 'no-store' });
  if (!response.ok) {
    return cloneDeep(INITIAL_SEED_STATE);
  }

  const parsed = await response.json();
  return parsed && Array.isArray(parsed.products) ? parsed : cloneDeep(INITIAL_SEED_STATE);
}

/**
 * Menyimpan state katalog baru ke Vercel Blob dengan nama versi unik (bebas stale CDN cache)
 * lalu menghapus snapshot versi lama secara otomatis.
 */
async function saveCatalogState(nextState) {
  nextState.updatedAt = new Date().toISOString();

  if (!hasVercelBlobToken()) {
    localMemoryState = cloneDeep(nextState);
    return localMemoryState;
  }

  const { put, list, del } = await getBlobSdk();
  const existing = await list({ prefix: STATE_BLOB_PREFIX });

  const pathname = `${STATE_BLOB_PREFIX}${Date.now()}.json`;
  await put(pathname, JSON.stringify(nextState, null, 2), {
    access: 'public',
    addRandomSuffix: true,
    contentType: 'application/json',
  });

  if (existing && Array.isArray(existing.blobs) && existing.blobs.length > 0) {
    const oldUrls = existing.blobs.map((b) => b.url);
    try {
      await del(oldUrls);
    } catch (_) {
      // Abaikan jika pembersihan snapshot lama gagal sementara
    }
  }

  return nextState;
}

/**
 * Mengunggah foto produk ke CDN Vercel Blob (atau data URI pada mode offline lokal)
 */
async function uploadProductImage(buffer, originalName, mimeType) {
  const ext = path.extname(originalName || '').toLowerCase() || '.jpg';
  const safeExt = ['.jpg', '.jpeg', '.png', '.webp', '.gif'].includes(ext) ? ext : '.jpg';

  if (!hasVercelBlobToken()) {
    const base64 = buffer.toString('base64');
    return `data:${mimeType || 'image/jpeg'};base64,${base64}`;
  }

  const { put } = await getBlobSdk();
  const blob = await put(`products/kaos-${Date.now()}${safeExt}`, buffer, {
    access: 'public',
    addRandomSuffix: true,
    contentType: mimeType || 'image/jpeg',
  });

  return blob.url;
}

/**
 * Menghapus file gambar dari Vercel Blob apabila tidak lagi dipakai produk mana pun
 */
async function deleteProductImageIfBlob(imageUrl, remainingProducts = []) {
  if (!hasVercelBlobToken() || !imageUrl || !imageUrl.includes('.blob.vercel-storage.com/')) {
    return;
  }

  const stillUsed = remainingProducts.some((p) => p.imageUrl === imageUrl);
  if (stillUsed) return;

  try {
    const { del } = await getBlobSdk();
    await del(imageUrl);
  } catch (_) {
    // Abaikan jika gagal hapus objek lama
  }
}

module.exports = {
  hashPassword,
  verifyPassword,
  loadCatalogState,
  saveCatalogState,
  uploadProductImage,
  deleteProductImageIfBlob,
};
