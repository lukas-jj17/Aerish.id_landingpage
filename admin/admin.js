/**
 * ============================================================================
 * AERISH OFFICIAL — WEBSITE PANEL ADMIN (admin.js)
 * Mengelola Katalog Baju (Tambah, Edit, Upload Foto, Urutan, Aktif/Sembunyi,
 * Hapus), Kategori Series Dinamis, Pengaturan Kontak, dan Akun Admin.
 * ============================================================================
 */

document.addEventListener('DOMContentLoaded', () => {
  // State utama Panel Admin
  let allProducts = [];
  let allCategories = [];
  let storeSettings = {};
  let pendingDeleteId = null;
  let previewObjectUrl = null;

  // Elemen Navigasi & Statistik
  const navButtons = document.querySelectorAll('.sidebar-nav__btn');
  const tabSections = {
    catalog: document.getElementById('tab-catalog'),
    categories: document.getElementById('tab-categories'),
    settings: document.getElementById('tab-settings'),
  };
  const topbarHeading = document.getElementById('topbar-heading');
  const topbarSubtitle = document.getElementById('topbar-subtitle');
  const sidebarAdminName = document.getElementById('sidebar-admin-name');

  const statTotal = document.getElementById('stat-total');
  const statActive = document.getElementById('stat-active');
  const statHidden = document.getElementById('stat-hidden');
  const statCategories = document.getElementById('stat-categories');

  // Elemen Daftar & Filter Katalog
  const productsListEl = document.getElementById('admin-products-list');
  const filterCategoryEl = document.getElementById('admin-filter-category');
  const filterStatusEl = document.getElementById('admin-filter-status');
  const searchInputEl = document.getElementById('admin-search-input');

  // Elemen Modal Tambah / Edit Baju
  const productModalBackdrop = document.getElementById('product-modal-backdrop');
  const productModalTitle = document.getElementById('product-modal-title');
  const productForm = document.getElementById('product-form');
  const saveProductBtn = document.getElementById('save-product-btn');

  const prodIdInput = document.getElementById('prod-id');
  const prodExistingImageInput = document.getElementById('prod-existing-image');
  const prodImageFileInput = document.getElementById('prod-image-file');
  const uploadDropzone = document.getElementById('upload-dropzone');
  const uploadFilenameHint = document.getElementById('upload-filename-hint');

  const prodNameInput = document.getElementById('prod-name');
  const prodSeriesSelect = document.getElementById('prod-series');
  const prodSeriesLabelInput = document.getElementById('prod-series-label');
  const prodCardLabelInput = document.getElementById('prod-card-label');
  const prodFullTitleInput = document.getElementById('prod-full-title');
  const prodCollectionInput = document.getElementById('prod-collection');
  const prodDescInput = document.getElementById('prod-desc');
  const prodSpecsInput = document.getElementById('prod-specs');
  const prodShopeeInput = document.getElementById('prod-shopee');
  const prodKeywordsInput = document.getElementById('prod-keywords');
  const prodActiveCheck = document.getElementById('prod-active');
  const prodHighlightCheck = document.getElementById('prod-highlight');
  const prodSizeCheckboxes = document.querySelectorAll('#prod-sizes-group input[type="checkbox"]');

  // Elemen Live Card Preview
  const livePreviewCard = document.getElementById('live-preview-card');
  const previewCardTag = document.getElementById('preview-card-tag');
  const previewCardImg = document.getElementById('preview-card-img');
  const previewCardTitle = document.getElementById('preview-card-title');
  const previewCardLabel = document.getElementById('preview-card-label');

  // Elemen Konfirmasi Hapus
  const deleteModalBackdrop = document.getElementById('delete-modal-backdrop');
  const deleteProductNameEl = document.getElementById('delete-product-name');
  const confirmDeleteBtn = document.getElementById('confirm-delete-btn');

  // Elemen Kategori & Pengaturan
  const categoriesListEl = document.getElementById('admin-categories-list');
  const addCategoryForm = document.getElementById('add-category-form');
  const settingsForm = document.getElementById('settings-form');
  const passwordForm = document.getElementById('password-form');
  const toastContainer = document.getElementById('toast-container');

  /* --------------------------------------------------------------------------
   * HELPER: NOTIFIKASI TOAST & FETCH API
   * -------------------------------------------------------------------------- */
  function showToast(message, isError = false) {
    const toast = document.createElement('div');
    toast.className = `toast${isError ? ' toast--error' : ''}`;
    toast.textContent = message;
    toastContainer.appendChild(toast);
    setTimeout(() => {
      toast.remove();
    }, 3600);
  }

  function resolveImgPath(url) {
    if (!url) return '/assets/logo.jpg';
    if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('/') || url.startsWith('blob:')) {
      return url;
    }
    return `/${url}`;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  async function apiFetch(url, options = {}) {
    const res = await fetch(url, options);
    if (res.status === 401) {
      window.location.href = '/admin/login';
      throw new Error('Sesi berakhir, mengalihkan ke halaman login...');
    }
    const data = await res.json();
    if (!res.ok || !data.ok) {
      throw new Error(data.message || 'Terjadi kesalahan pada permintaan.');
    }
    return data;
  }

  /* --------------------------------------------------------------------------
   * 1. NAVIGASI ANTAR TAB PANEL ADMIN
   * -------------------------------------------------------------------------- */
  const tabMeta = {
    catalog: {
      title: 'Manajemen Katalog Baju',
      subtitle: 'Tambah koleksi kaos baru, ubah deskripsi, atau atur urutan tampilan di website utama.',
    },
    categories: {
      title: 'Manajemen Kategori Series',
      subtitle: 'Kelola tombol filter kategori musisi/tema yang muncul di bagian katalog pengunjung.',
    },
    settings: {
      title: 'Pengaturan Kontak & Akun Admin',
      subtitle: 'Perbarui nomor WhatsApp Business, link toko resmi, dan keamanan password Admin.',
    },
  };

  navButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetTab = btn.dataset.tab;
      navButtons.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');

      Object.entries(tabSections).forEach(([key, section]) => {
        section.hidden = key !== targetTab;
      });

      if (tabMeta[targetTab]) {
        topbarHeading.textContent = tabMeta[targetTab].title;
        topbarSubtitle.textContent = tabMeta[targetTab].subtitle;
      }
    });
  });

  /* --------------------------------------------------------------------------
   * 2. MUAT DATA DASHBOARD, PRODUK, KATEGORI & PROFIL ADMIN
   * -------------------------------------------------------------------------- */
  async function loadAdminData() {
    try {
      const [meData, catalogData] = await Promise.all([
        apiFetch('/api/auth/me'),
        apiFetch('/api/admin/products'),
      ]);

      if (meData.admin) {
        sidebarAdminName.textContent = meData.admin.displayName || meData.admin.username;
        document.getElementById('admin-display-name').value =
          meData.admin.displayName || meData.admin.username;
      }

      allProducts = catalogData.products || [];
      allCategories = catalogData.categories || [];
      storeSettings = catalogData.settings || {};

      // Statistik
      statTotal.textContent = catalogData.stats.totalProducts;
      statActive.textContent = catalogData.stats.activeProducts;
      statHidden.textContent = catalogData.stats.hiddenProducts;
      statCategories.textContent = catalogData.stats.totalCategories;

      populateCategoryDropdowns();
      renderProductsList();
      renderCategoriesList();
      populateSettingsForm();
    } catch (err) {
      showToast(err.message, true);
    }
  }

  function populateCategoryDropdowns() {
    const currentFilterVal = filterCategoryEl.value || 'all';
    filterCategoryEl.innerHTML =
      `<option value="all">Semua Kategori Series (${allProducts.length})</option>` +
      allCategories
        .map(
          (c) =>
            `<option value="${escapeHtml(c.slug)}">${escapeHtml(c.label)} (${c.productCount})</option>`
        )
        .join('');
    filterCategoryEl.value = allCategories.some((c) => c.slug === currentFilterVal)
      ? currentFilterVal
      : 'all';

    prodSeriesSelect.innerHTML = allCategories
      .map(
        (c) =>
          `<option value="${escapeHtml(c.slug)}" data-badge="${escapeHtml(c.badgeText)}" data-accent="${c.isAccent ? '1' : '0'}">${escapeHtml(c.label)}</option>`
      )
      .join('');
  }

  /* --------------------------------------------------------------------------
   * 3. RENDER DAFTAR PRODUK & FILTER PENCARIAN DI ADMIN
   * -------------------------------------------------------------------------- */
  function renderProductsList() {
    const catFilter = filterCategoryEl.value;
    const statusFilter = filterStatusEl.value;
    const query = searchInputEl.value.trim().toLowerCase();

    const filtered = allProducts.filter((p) => {
      const matchCat = catFilter === 'all' || p.seriesSlug === catFilter;
      const matchStatus =
        statusFilter === 'all' ||
        (statusFilter === 'active' && p.isActive) ||
        (statusFilter === 'hidden' && !p.isActive);
      const matchSearch =
        !query ||
        p.name.toLowerCase().includes(query) ||
        p.description.toLowerCase().includes(query) ||
        p.seriesLabel.toLowerCase().includes(query);
      return matchCat && matchStatus && matchSearch;
    });

    if (filtered.length === 0) {
      productsListEl.innerHTML = `
        <div class="empty-state">
          <p><strong>Belum ada baju yang sesuai filter pencarian.</strong></p>
          <p style="font-size: 0.85rem; margin-top: 6px;">Klik tombol <strong>+ Tambah Baju Baru</strong> di pojok kanan atas untuk menambahkan produk.</p>
        </div>
      `;
      return;
    }

    productsListEl.innerHTML = filtered
      .map(
        (p) => `
        <div class="admin-product-row${p.isActive ? '' : ' is-hidden-product'}" data-id="${p.id}">
          <img src="${escapeHtml(resolveImgPath(p.imageUrl))}" alt="${escapeHtml(p.name)}" class="admin-product-thumb" />

          <div class="admin-product-info">
            <h3>${escapeHtml(p.name)}</h3>
            <p>${escapeHtml(p.description)}</p>
            <div class="admin-product-meta">
              <span class="badge badge--navy">${escapeHtml(p.cardLabel)}</span>
              <span class="badge" style="background:#f1f5f9;color:#475569;">Size: ${escapeHtml(p.sizes.join(', '))}</span>
            </div>
          </div>

          <div class="admin-product-series">
            <span class="badge ${p.isCustomHighlight ? 'badge--accent' : 'badge--navy'}">
              ${escapeHtml(p.seriesLabel)}
            </span>
          </div>

          <div class="admin-product-status">
            <span class="badge ${p.isActive ? 'badge--active' : 'badge--hidden'}">
              ${p.isActive ? '● Aktif di Web' : '○ Disembunyikan'}
            </span>
          </div>

          <div class="admin-product-actions">
            <div class="order-btns" title="Atur urutan tampil">
              <button type="button" class="order-btn" data-action="move-up" data-id="${p.id}" aria-label="Naikkan urutan">▲</button>
              <button type="button" class="order-btn" data-action="move-down" data-id="${p.id}" aria-label="Turunkan urutan">▼</button>
            </div>
            <button type="button" class="btn btn--outline btn--sm" data-action="toggle-status" data-id="${p.id}">
              ${p.isActive ? 'Sembunyikan' : 'Tampilkan'}
            </button>
            <button type="button" class="btn btn--primary btn--sm" data-action="edit" data-id="${p.id}">
              Edit
            </button>
            <button type="button" class="btn btn--danger-soft btn--sm" data-action="delete" data-id="${p.id}">
              Hapus
            </button>
          </div>
        </div>
      `
      )
      .join('');
  }

  filterCategoryEl.addEventListener('change', renderProductsList);
  filterStatusEl.addEventListener('change', renderProductsList);
  searchInputEl.addEventListener('input', renderProductsList);

  // Delegasi Aksi Baris Produk (Urutan, Sembunyikan/Tampilkan, Edit, Hapus)
  productsListEl.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;

    const id = Number(btn.dataset.id);
    const action = btn.dataset.action;
    const product = allProducts.find((item) => item.id === id);
    if (!product) return;

    if (action === 'edit') {
      openEditProductModal(product);
    } else if (action === 'delete') {
      pendingDeleteId = id;
      deleteProductNameEl.textContent = product.name;
      deleteModalBackdrop.hidden = false;
    } else if (action === 'toggle-status') {
      try {
        const res = await apiFetch(`/api/admin/products/${id}/status`, { method: 'PATCH' });
        showToast(res.message);
        await loadAdminData();
      } catch (err) {
        showToast(err.message, true);
      }
    } else if (action === 'move-up' || action === 'move-down') {
      try {
        await apiFetch(`/api/admin/products/${id}/order`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ direction: action === 'move-up' ? 'up' : 'down' }),
        });
        await loadAdminData();
      } catch (err) {
        showToast(err.message, true);
      }
    }
  });

  /* --------------------------------------------------------------------------
   * 4. MODAL TAMBAH / EDIT BAJU + DRAG & DROP FOTO + LIVE PREVIEW
   * -------------------------------------------------------------------------- */
  function updateLivePreview() {
    const titleVal = prodNameInput.value.trim() || 'NAMA BAJU BARU';
    const badgeVal = prodSeriesLabelInput.value.trim() || 'AERISH Series';
    const cardLabelVal = prodCardLabelInput.value.trim() || 'Kaos Unisex';

    previewCardTitle.textContent = titleVal;
    previewCardTag.textContent = badgeVal;
    previewCardLabel.textContent = cardLabelVal;

    livePreviewCard.classList.toggle('is-custom-accent', prodHighlightCheck.checked);
  }

  function resetPreviewObjectUrl() {
    if (previewObjectUrl) {
      URL.revokeObjectURL(previewObjectUrl);
      previewObjectUrl = null;
    }
  }

  function openAddProductModal() {
    resetPreviewObjectUrl();
    productForm.reset();
    prodIdInput.value = '';
    prodExistingImageInput.value = '';
    prodImageFileInput.value = '';
    productModalTitle.textContent = 'Tambah Koleksi Baju Baru';
    saveProductBtn.textContent = '💾 Tambahkan ke Katalog';

    prodCollectionInput.value = 'AERISH UNISEX COLLECTION';
    prodCardLabelInput.value = 'Kaos Unisex';
    prodShopeeInput.value = storeSettings.shopee_store_url || 'https://shopee.co.id/aerish.id';
    prodSpecsInput.value = [
      'Bahan: 100% Premium Cotton Soft & Breathable (Nyaman untuk Daily Wear)',
      'Sablon: High-Definition Print (Tajam, Rapi & Tidak Mudah Retak)',
      'Potongan: Relaxed Unisex Fit (Cocok untuk Pria & Wanita)',
      'Ukuran Tersedia: S, M, L, XL, XXL',
    ].join('\n');

    prodSizeCheckboxes.forEach((cb) => {
      cb.checked = true;
    });
    prodActiveCheck.checked = true;
    prodHighlightCheck.checked = false;

    const selectedOpt = prodSeriesSelect.options[0];
    if (selectedOpt) {
      prodSeriesSelect.value = selectedOpt.value;
      prodSeriesLabelInput.value = selectedOpt.dataset.badge || selectedOpt.textContent;
      prodHighlightCheck.checked = selectedOpt.dataset.accent === '1';
    }

    uploadFilenameHint.textContent = 'Pilih gambar resolusi jelas agar tampilan di katalog tajam';
    previewCardImg.src = '/assets/logo.jpg';
    updateLivePreview();
    productModalBackdrop.hidden = false;
  }

  function openEditProductModal(product) {
    resetPreviewObjectUrl();
    productForm.reset();
    productModalTitle.textContent = `Edit Baju: ${product.name}`;
    saveProductBtn.textContent = '💾 Simpan Perubahan';

    prodIdInput.value = product.id;
    prodExistingImageInput.value = product.imageUrl;
    prodImageFileInput.value = '';

    prodNameInput.value = product.name;
    prodSeriesSelect.value = product.seriesSlug;
    prodSeriesLabelInput.value = product.seriesLabel;
    prodCardLabelInput.value = product.cardLabel;
    prodFullTitleInput.value = product.fullTitle;
    prodCollectionInput.value = product.collectionName;
    prodDescInput.value = product.description;
    prodSpecsInput.value = (product.specs || [])
      .map((s) => s.replace(/^✔\s*/, ''))
      .join('\n');
    prodShopeeInput.value = product.shopeeUrl;
    prodKeywordsInput.value = product.keywords || '';
    prodActiveCheck.checked = Boolean(product.isActive);
    prodHighlightCheck.checked = Boolean(product.isCustomHighlight);

    prodSizeCheckboxes.forEach((cb) => {
      cb.checked = (product.sizes || []).includes(cb.value);
    });

    uploadFilenameHint.textContent = 'Biarkan kosong jika tidak ingin mengganti foto saat ini';
    previewCardImg.src = resolveImgPath(product.imageUrl);
    updateLivePreview();
    productModalBackdrop.hidden = false;
  }

  function closeProductModal() {
    productModalBackdrop.hidden = true;
    resetPreviewObjectUrl();
  }

  document.getElementById('open-add-modal-btn').addEventListener('click', openAddProductModal);
  document.getElementById('close-product-modal-btn').addEventListener('click', closeProductModal);
  document.getElementById('cancel-product-modal-btn').addEventListener('click', closeProductModal);

  // Otomatis sesuaikan teks badge saat pilih kategori series
  prodSeriesSelect.addEventListener('change', () => {
    const opt = prodSeriesSelect.selectedOptions[0];
    if (opt) {
      prodSeriesLabelInput.value = opt.dataset.badge || opt.textContent;
      prodHighlightCheck.checked = opt.dataset.accent === '1';
      updateLivePreview();
    }
  });

  [prodNameInput, prodSeriesLabelInput, prodCardLabelInput, prodHighlightCheck].forEach((el) => {
    el.addEventListener('input', updateLivePreview);
    el.addEventListener('change', updateLivePreview);
  });

  // Upload File Gambar (Klik & Drag-and-Drop)
  function handleSelectedImageFile(file) {
    if (!file) return;
    resetPreviewObjectUrl();
    previewObjectUrl = URL.createObjectURL(file);
    previewCardImg.src = previewObjectUrl;
    uploadFilenameHint.textContent = `File dipilih: ${file.name} (${(file.size / 1024).toFixed(0)} KB)`;
  }

  uploadDropzone.addEventListener('click', () => prodImageFileInput.click());
  prodImageFileInput.addEventListener('change', () => {
    if (prodImageFileInput.files && prodImageFileInput.files[0]) {
      handleSelectedImageFile(prodImageFileInput.files[0]);
    }
  });

  uploadDropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    uploadDropzone.classList.add('dragover');
  });
  uploadDropzone.addEventListener('dragleave', () => {
    uploadDropzone.classList.remove('dragover');
  });
  uploadDropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    uploadDropzone.classList.remove('dragover');
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      prodImageFileInput.files = e.dataTransfer.files;
      handleSelectedImageFile(e.dataTransfer.files[0]);
    }
  });

  // Submit Form Tambah / Edit Baju
  productForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const editingId = prodIdInput.value;

    const selectedSizes = Array.from(prodSizeCheckboxes)
      .filter((cb) => cb.checked)
      .map((cb) => cb.value);

    if (selectedSizes.length === 0) {
      showToast('Pilih minimal 1 ukuran kaos yang tersedia.', true);
      return;
    }

    const formData = new FormData();
    if (prodImageFileInput.files && prodImageFileInput.files[0]) {
      formData.append('image', prodImageFileInput.files[0]);
    }
    formData.append('existingImageUrl', prodExistingImageInput.value);
    formData.append('name', prodNameInput.value.trim());
    formData.append('seriesSlug', prodSeriesSelect.value);
    formData.append('seriesLabel', prodSeriesLabelInput.value.trim());
    formData.append('cardLabel', prodCardLabelInput.value.trim());
    formData.append('fullTitle', prodFullTitleInput.value.trim());
    formData.append('collectionName', prodCollectionInput.value.trim());
    formData.append('description', prodDescInput.value.trim());
    formData.append('specs', prodSpecsInput.value);
    formData.append('sizes', JSON.stringify(selectedSizes));
    formData.append('shopeeUrl', prodShopeeInput.value.trim());
    formData.append('keywords', prodKeywordsInput.value.trim());
    formData.append('isActive', String(prodActiveCheck.checked));
    formData.append('isCustomHighlight', String(prodHighlightCheck.checked));

    saveProductBtn.disabled = true;
    saveProductBtn.textContent = 'Menyimpan...';

    try {
      const url = editingId ? `/api/admin/products/${editingId}` : '/api/admin/products';
      const method = editingId ? 'PUT' : 'POST';
      const res = await apiFetch(url, { method, body: formData });

      showToast(res.message);
      closeProductModal();
      await loadAdminData();
    } catch (err) {
      showToast(err.message, true);
    } finally {
      saveProductBtn.disabled = false;
      saveProductBtn.textContent = '💾 Simpan Data Baju';
    }
  });

  /* --------------------------------------------------------------------------
   * 5. KONFIRMASI HAPUS PRODUK
   * -------------------------------------------------------------------------- */
  function closeDeleteModal() {
    deleteModalBackdrop.hidden = true;
    pendingDeleteId = null;
  }

  document.getElementById('close-delete-modal-btn').addEventListener('click', closeDeleteModal);
  document.getElementById('cancel-delete-btn').addEventListener('click', closeDeleteModal);

  confirmDeleteBtn.addEventListener('click', async () => {
    if (!pendingDeleteId) return;
    confirmDeleteBtn.disabled = true;
    try {
      const res = await apiFetch(`/api/admin/products/${pendingDeleteId}`, { method: 'DELETE' });
      showToast(res.message);
      closeDeleteModal();
      await loadAdminData();
    } catch (err) {
      showToast(err.message, true);
    } finally {
      confirmDeleteBtn.disabled = false;
    }
  });

  /* --------------------------------------------------------------------------
   * 6. KELOLA KATEGORI SERIES & PENGATURAN TOKO / AKUN
   * -------------------------------------------------------------------------- */
  function renderCategoriesList() {
    categoriesListEl.innerHTML = allCategories
      .map(
        (c) => `
        <div class="category-item">
          <div>
            <strong>${escapeHtml(c.label)}</strong>
            <div style="font-size: 0.78rem; color: #64748b;">
              Kode: <code>${escapeHtml(c.slug)}</code> &bull; Badge: <strong>${escapeHtml(c.badgeText)}</strong> &bull; ${c.productCount} Produk
            </div>
          </div>
          <button
            type="button"
            class="btn btn--danger-soft btn--sm"
            data-del-cat="${escapeHtml(c.slug)}"
            ${c.productCount > 0 ? 'disabled title="Masih dipakai oleh produk"' : ''}
          >
            Hapus
          </button>
        </div>
      `
      )
      .join('');
  }

  addCategoryForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const label = document.getElementById('cat-label').value.trim();
    const badgeText = document.getElementById('cat-badge').value.trim() || label;
    const isAccent = document.getElementById('cat-accent').checked;

    try {
      const res = await apiFetch('/api/admin/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label, badgeText, isAccent }),
      });
      showToast(res.message);
      addCategoryForm.reset();
      await loadAdminData();
    } catch (err) {
      showToast(err.message, true);
    }
  });

  categoriesListEl.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-del-cat]');
    if (!btn) return;
    try {
      const res = await apiFetch(`/api/admin/categories/${encodeURIComponent(btn.dataset.delCat)}`, {
        method: 'DELETE',
      });
      showToast(res.message);
      await loadAdminData();
    } catch (err) {
      showToast(err.message, true);
    }
  });

  function populateSettingsForm() {
    document.getElementById('setting-wa').value = storeSettings.whatsapp_number || '6289672649620';
    document.getElementById('setting-shopee').value =
      storeSettings.shopee_store_url || 'https://shopee.co.id/aerish.id';
    document.getElementById('setting-ig').value =
      storeSettings.instagram_url || 'https://www.instagram.com/aerish.idd';
    document.getElementById('setting-tt').value =
      storeSettings.tiktok_url || 'https://www.tiktok.com/@aerish.idd';
  }

  settingsForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const res = await apiFetch('/api/admin/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          whatsapp_number: document.getElementById('setting-wa').value.trim(),
          shopee_store_url: document.getElementById('setting-shopee').value.trim(),
          instagram_url: document.getElementById('setting-ig').value.trim(),
          tiktok_url: document.getElementById('setting-tt').value.trim(),
        }),
      });
      showToast(res.message);
      await loadAdminData();
    } catch (err) {
      showToast(err.message, true);
    }
  });

  passwordForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const res = await apiFetch('/api/auth/password', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          displayName: document.getElementById('admin-display-name').value.trim(),
          currentPassword: document.getElementById('current-password').value,
          newPassword: document.getElementById('new-password').value,
        }),
      });
      showToast(res.message);
      document.getElementById('current-password').value = '';
      document.getElementById('new-password').value = '';
      await loadAdminData();
    } catch (err) {
      showToast(err.message, true);
    }
  });

  // Logout Admin
  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    window.location.href = '/admin/login';
  }

  document.getElementById('sidebar-logout-btn').addEventListener('click', handleLogout);
  document.getElementById('topbar-logout-btn').addEventListener('click', handleLogout);

  // Inisialisasi awal
  loadAdminData();
});
