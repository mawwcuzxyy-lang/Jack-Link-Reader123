# Jack Link Reader Hub

Universal web reader untuk membaca halaman publik, mengekstrak artikel dan metadata, membuat ringkasan ekstraktif, menampilkan preview, serta menyimpan riwayat secara lokal di browser.

## Fitur
- Ekstraksi artikel dengan Mozilla Readability.
- Metadata title, description, Open Graph image, site name, dan canonical URL.
- Ringkasan ekstraktif lokal tanpa API AI berbayar.
- Preview halaman, jumlah kata, dan isi artikel.
- Riwayat lokal hingga 20 tautan.
- UI responsif untuk desktop dan HP.
- Perlindungan SSRF: hanya HTTP/HTTPS, blokir IP privat/non-publik, validasi redirect, batas ukuran dan timeout.

## Menjalankan
Persyaratan: Node.js 20+ dan npm.

```bash
npm install
npm start
```

Buka `http://localhost:3000`.

## Deploy
Deploy sebagai aplikasi Node.js/Express. Install command: `npm install`. Start command: `npm start`. Hosting harus mendukung Node.js 20+ dan environment variable `PORT`.

## Batasan
- Halaman login, anti-bot, atau konten yang hanya dirender JavaScript mungkin tidak terbaca.
- Ringkasan bersifat ekstraktif, bukan generatif AI.
- Riwayat hanya tersimpan di localStorage perangkat.
- Jangan jadikan layanan ini proxy publik tanpa rate limiting dan monitoring.

## Struktur repository
Semua file aplikasi berada langsung di root; tidak membutuhkan folder `public` atau `server`.

```text
Jack-Link-Reader-Hub/
├── .gitignore
├── README.md
├── package.json
├── app.js
├── index.html
├── index.js
└── styles.css
```
