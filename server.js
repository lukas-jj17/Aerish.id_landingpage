/**
 * ============================================================================
 * LOCAL DEVELOPMENT ENTRYPOINT (server.js)
 * Menjalankan aplikasi Express yang sama dengan produksi Vercel + folder public/
 * ============================================================================
 */

const path = require('node:path');
const express = require('express');
const apiApp = require('./api/index');

const app = express();
const PORT = process.env.PORT || 3000;

// Layani aset statis public/ saat dijalankan lokal
app.use(express.static(path.join(__dirname, 'public')));
app.use(apiApp);

app.listen(PORT, () => {
  console.log('============================================================');
  console.log('🚀 AERISH OFFICIAL SERVER (LOCAL DEV)');
  console.log(`🌐 Website Utama : http://localhost:${PORT}`);
  console.log(`🔐 Panel Admin   : http://localhost:${PORT}/admin`);
  console.log('============================================================');
});
