# WebGIS Tempat Nongkrong Sekitar LePolonia Hotel, Medan

Aplikasi **WebGIS interaktif** berbasis **Leaflet.js** dan **GeoJSON (RFC 7946)** untuk menjelajahi **26 warkop dan kafe** dalam radius **2 km** dari **LePolonia Hotel & Convention, Medan Polonia**.

Dirancang 100% statis (tanpa *build step* atau *backend*), responsif di desktop maupun ponsel, dan siap langsung dipublikasikan melalui **GitHub Pages**.

- **Repositori:** `https://github.com/tengkuaziez/hangoutplacearoundlepoloniahotel`
- **GitHub Pages (jika aktif):** `https://tengkuaziez.github.io/hangoutplacearoundlepoloniahotel/`
- **Titik Pusat (Origin):** LePolonia Hotel & Convention (`3.5766763° N, 98.6751678° E`, EPSG:4326)

---

## Fitur Utama

### Pemetaan & Analisis Spasial (WebGIS)
- **5 Pilihan Peta Dasar (Basemap):** Satelit + Jalan (Esri Hybrid), Satelit Murni (Esri World Imagery), Peta Jalan (OpenStreetMap), Carto Terang (Positron), dan Carto Gelap (Dark Matter).
- **Zona Buffer Konsentris:** Cincin radius **0–500 m**, **500 m–1 km**, dan **1–2 km** dari hotel lengkap dengan jumlah lokasi langsung per zona dan tombol tampil/sembunyi.
- **Garis Arah & Jarak (Geodesic Sightline):** Saat sebuah lokasi dipilih, peta menggambar garis putus-putus dari hotel (atau lokasi GPS pengguna) lengkap dengan jarak Haversine, arah kompas (azimut), dan estimasi waktu jalan kaki/berkendara.
- **Alat Ukur Jarak Interaktif (Measure Tool):** Klik beberapa titik bebas di peta untuk mengukur total jarak lintasan secara *real-time*.
- **Koordinat WGS 84 & Skala Langsung:** Menampilkan koordinat kursor (`Lat, Lng` EPSG:4326), level zoom, dan bilah skala metrik.
- **Geolokasi GPS ("Lokasi Saya"):** Menampilkan posisi pengguna beserta radius akurasi dan jaraknya ke hotel (memerlukan HTTPS, misalnya GitHub Pages).

### Pencarian, Filter & Produktivitas
- **Status Buka/Tutup Real-Time WIB (`Asia/Jakarta`):** Perhitungan jam operasional otomatis mengikuti waktu lokal Medan (`UTC+7`), termasuk dukungan tempat **24 jam** dan jam tutup **lewat tengah malam** (seperti `06.30–00.30`).
- **Pencarian Cepat & Filter Multi-Kriteria:** Cari berdasarkan nama, catatan, atau *vibe* (mis. `indomie`, `rooftop`, `kerja`, `sarapan`), serta filter **Warkop**, **Kafe**, **Buka Sekarang**, **24 Jam**, **Rating ≥ 4,7**, dan **Favorit**.
- **Pengurutan Fleksibel:** Urutkan daftar berdasarkan **Terdekat**, **Rating Tertinggi**, **Ulasan Terbanyak**, atau **Nama (A–Z)**.
- **Favorit & Deep-Link Sharing:** Simpan lokasi favorit di `localStorage` browser dan bagikan tautan langsung ke satu tempat (`?place=<slug>`).
- **Ekspor Data GIS:** Unduh daftar lokasi (sesuai filter aktif) dalam format **GeoJSON** (siap dibuka di QGIS / ArcGIS) atau **CSV** (Excel / Google Sheets).
- **Modal Statistik & Legenda:** Ringkasan KPI (total lokasi, jumlah buka sekarang, 24 jam, rata-rata rating) serta grafik distribusi Warkop vs Kafe per zona radius.
- **Mode Terang & Gelap + Desain Responsif:** Panel samping yang dapat disembunyikan di desktop dan *draggable 3-state bottom sheet* di perangkat seluler.

---

## Struktur Proyek

```text
hangoutplacearoundlepoloniahotel/
├── index.html               # Halaman utama aplikasi WebGIS
├── css/
│   └── styles.css           # Sistem desain, tema terang/gelap, dan tata letak responsif
├── js/
│   ├── geo-utils.js         # Utilitas Haversine, azimut, waktu tempuh, jadwal WIB, & CSV
│   ├── data-fallback.js     # Salinan fallback dataset untuk akses offline (file://)
│   └── app.js               # Kontroler peta Leaflet, alat ukur, filter, & interaksi UI
├── data/
│   └── places.geojson       # Dataset spasial utama (RFC 7946 GeoJSON, 26 lokasi)
├── assets/
│   └── favicon.svg          # Ikon vektor aplikasi
├── docs/
│   ├── ARCHITECTURE.md      # Dokumentasi arsitektur teknis & metodologi GIS
│   ├── DATA_SCHEMA.md       # Spesifikasi skema GeoJSON & panduan tambah/edit lokasi
│   └── DEPLOYMENT.md        # Panduan menjalankan lokal & deploy ke GitHub Pages
├── LICENSE                  # Lisensi MIT
└── README.md                # Dokumentasi utama proyek
```

---

## Cara Menjalankan Secara Lokal

Karena aplikasi ini murni statis (HTML, CSS, JavaScript), Anda bisa menjalankannya dengan dua cara:

### 1. Menggunakan Server Lokal (Disarankan)
Menjalankan lewat HTTP memastikan `data/places.geojson` dimuat langsung via `fetch()`:

```bash
# Opsi A: Python 3
python -m http.server 8080

# Opsi B: Node.js (npx)
npx serve -l 8080
```

Lalu buka `http://localhost:8080` di browser.

### 2. Buka Langsung (`file://`)
Anda juga dapat langsung mengklik ganda `index.html`. Jika browser memblokir `fetch()` pada protokol `file://`, aplikasi secara otomatis menggunakan `js/data-fallback.js` agar tetap berjalan normal.

---

## Pintasan Keyboard

| Tombol | Fungsi |
| :--- | :--- |
| `/` | Fokus langsung ke kotak pencarian |
| `L` | Tampilkan / sembunyikan label nama tempat (zoom ≥ 16) |
| `D` | Ganti tema Terang / Gelap |
| `Esc` | Tutup modal/popover, keluar dari mode ukur jarak, atau hapus seleksi |

---

## Dokumentasi Lanjutan

- [Arsitektur & Metodologi GIS (`docs/ARCHITECTURE.md`)](docs/ARCHITECTURE.md)
- [Skema Data GeoJSON & Panduan Update (`docs/DATA_SCHEMA.md`)](docs/DATA_SCHEMA.md)
- [Panduan Deployment GitHub Pages (`docs/DEPLOYMENT.md`)](docs/DEPLOYMENT.md)

---

## Sumber Data & Atribusi

- **Data Lokasi, Rating & Jam Buka:** Google Maps (Desember 2026) — dapat berubah sewaktu-waktu sesuai kebijakan pengelola tempat.
- **Peta Dasar:** Esri World Imagery & Reference Layers, OpenStreetMap contributors, dan CARTO Basemaps.
- **Pustaka Peta:** [Leaflet 1.9.4](https://leafletjs.com/).
- **Lisensi:** [MIT License](LICENSE).
