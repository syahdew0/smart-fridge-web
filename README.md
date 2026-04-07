# Smart Fridge Web

Aplikasi web sederhana untuk melihat dan mengelola isi kulkas pintar menggunakan Blynk Cloud (`V10`) sebagai penyimpanan inventory.

## Fitur Utama

- Menampilkan daftar item kulkas dalam tabel
- Refresh data dari Blynk
- Tambah/update item (nama + qty)
- Ambil item (mengurangi qty, hapus otomatis jika qty <= 0)
- Menampilkan freshness berdasarkan `expiryAt`:
  - `Expired`
  - `1 day left`
  - `N days left`
- Generate resep dari isi kulkas (opsional, Gemini)
- Estimasi masa simpan saat add item (opsional, Gemini)

## Struktur Proyek

- `index.html`:
  - Layout UI (toolbar, form add/take, panel recipe, tabel inventory)
  - Styling dasar
  - Memuat `index.js`
- `index.js`:
  - Cache elemen DOM (`ui` object)
  - Helper UI (`setStatus`, `show/hide`, `setBusy`)
  - API Blynk (`blynkGet`, `blynkWriteInventory`)
  - Normalisasi data (`normalizeToItemArray`)
  - Render tabel + dropdown take
  - Logic add/take item
  - Freshness calculation
  - Integrasi Gemini (freshness + recipe)

## Konfigurasi

Edit file `index.js` lalu isi nilai berikut:

- `BLYNK_TOKEN = "PASTE_YOUR_BLYNK_TOKEN_HERE"`
- `GEMINI_KEY = "PASTE_YOUR_GEMINI_KEY_HERE"` (jika fitur Gemini dipakai)

Konstanta lain:

- `BLYNK_BASE_URL = "https://blynk.cloud"`
- `BLYNK_VPIN = "V10"`

## Cara Menjalankan

1. Buka folder `smart-fridge-web` di VS Code.
2. Jalankan dengan Live Server atau buka `index.html` langsung di browser.
3. Buka DevTools Console untuk melihat log/error saat testing.

## Alur Data

1. Halaman load -> `loadFromBlynk()`
2. Data mentah dari Blynk -> `normalizeToItemArray()`
3. Simpan ke `inventoryItems`
4. Tampilkan ke tabel via `renderTable()`
5. Saat add/take -> update `inventoryItems` -> `saveToBlynk()` -> reload data

## Catatan Teknis

- Payload inventory disimpan sebagai JSON string dalam satu VPin.
- Ada batas payload (`~950` karakter) untuk menghindari overflow satu VPin.
- Function `escapeHtml()` dipakai agar konten item aman saat dirender ke HTML.
- Recipe HTML dari Gemini dibersihkan dari marker code block sebelum ditampilkan.

## Catatan Keamanan

Kunci API disimpan di sisi client untuk demo/prototipe. Untuk production:

- Jangan expose API key di browser.
- Pindahkan panggilan Gemini ke backend server.
- Simpan secret di environment variable.

## Pengembangan Lanjutan (Opsional)

- Tambah autentikasi user
- Pisahkan per-user inventory
- Tambah filter/sorting tabel
- Tambah notifikasi item mendekati expiry
- Pindahkan penyimpanan dari single VPin ke backend database
