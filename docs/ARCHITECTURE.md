# Arsitektur Teknis & Metodologi GIS

Dokumen ini menjelaskan struktur kode, alur data, dan metode perhitungan spasial yang digunakan pada **WebGIS Tempat Nongkrong Sekitar LePolonia Hotel**.

---

## 1. Prinsip Desain Arsitektur

Aplikasi dibangun dengan pendekatan **Zero-Build Static WebGIS**:
- Tidak memerlukan *bundler* (Webpack/Vite) maupun *backend* sehingga mudah dirawat, cepat dimuat, dan langsung kompatibel dengan **GitHub Pages**.
- Pemisahan tanggung jawab (*separation of concerns*) yang tegas antara:
  1. **Data Spasial:** `data/places.geojson` (format standar GIS RFC 7946) + `js/data-fallback.js` (duplikat untuk pembukaan via `file://`).
  2. **Utilitas Spasial & Waktu:** `js/geo-utils.js` (fungsi murni tanpa ketergantungan DOM/Leaflet).
  3. **Kontroler Peta & UI:** `js/app.js` (manajemen *state*, *layer* Leaflet, interaksi panel, modal, dan ekspor).
  4. **Presentasi & Tema:** `css/styles.css` (CSS Custom Properties untuk tema Terang/Gelap dan *responsive breakpoints*).

---

## 2. Alur Inisialisasi & State

```mermaid
flowchart TD
    A["boot() di js/app.js"] --> B["initTheme() dari localStorage"]
    B --> C["loadGeoJson()"]
    C -- "HTTP OK" --> D["data/places.geojson"]
    C -- "Fallback file://" --> E["window.FALLBACK_GEOJSON"]
    D --> F["hydrateDataset(): Haversine, Azimut, Zona, Estimasi Waktu"]
    E --> F
    F --> G["initMap(): 5 Basemap, Buffer Rings, Hotel & 26 Marker"]
    G --> H["bindEvents() + render()"]
    H --> I{"Ada ?place=slug?"}
    I -- "Ya" --> J["selectPlace(rank, true)"]
    I -- "Tidak" --> K["fitBand() ke radius 2 km"]
```

---

## 3. Metodologi Spasial (GIS)

### 3.1 Sistem Referensi Koordinat (CRS)
- **Penyimpanan Data:** `EPSG:4326` (WGS 84 — derajat desimal `[longitude, latitude]` sesuai standar GeoJSON).
- **Proyeksi Tampilan:** `EPSG:3857` (Web Mercator) oleh Leaflet untuk keselarasan *tile* Esri, OSM, dan CARTO.

### 3.2 Perhitungan Jarak (Rumus Haversine)
Jarak garis lurus (*great-circle distance*) dihitung menggunakan jari-jari bumi rata-rata $R = 6.371.000\text{ m}$:

$$
d = 2R \arcsin\!\left(\sqrt{\sin^2\!\left(\frac{\Delta\varphi}{2}\right) + \cos\varphi_1\cos\varphi_2\sin^2\!\left(\frac{\Delta\lambda}{2}\right)}\right)
$$

Semua lokasi difilter dalam radius $d \le 2000\text{ m}$ dan dikelompokkan menjadi tiga zona buffer:
- **Zona 1:** $0 \le d < 500\text{ m}$ (jarak jalan kaki singkat)
- **Zona 2:** $500\text{ m} \le d < 1000\text{ m}$ (jarak jalan kaki sedang / ojek singkat)
- **Zona 3:** $1000\text{ m} \le d \le 2000\text{ m}$ (disarankan berkendara)

### 3.3 Arah Kompas (Initial Bearing / Azimuth)
Azimut awal dihitung dari titik asal (hotel atau GPS pengguna) menuju lokasi tujuan dalam rentang $0^\circ\text{–}360^\circ$, lalu dipetakan ke 8 arah mata angin Indonesia (`U`, `TL`, `T`, `TG`, `S`, `BD`, `B`, `BL`).

### 3.4 Estimasi Waktu Tempuh
Karena jaringan jalan perkotaan tidak berupa garis lurus, jarak Haversine dikalikan faktor kelokan jalan perkotaan (**1,28×**):
- **Jalan kaki:** kecepatan rata-rata $4{,}5\text{ km/jam}$ ($75\text{ m/menit}$).
- **Sepeda motor / mobil dalam kota:** kecepatan rata-rata $24\text{ km/jam}$ ($400\text{ m/menit}$).

---

## 4. Mesin Jadwal Real-Time WIB

Fungsi `GeoUtils.getMedanNow()` menggunakan `Intl.DateTimeFormat` dengan `timeZone: "Asia/Jakarta"` (`UTC+7`). Dengan demikian, status **Buka / Tutup** selalu akurat terhadap waktu lokal di Medan meskipun peta dibuka oleh pengguna dari zona waktu lain.

Logika evaluasi jadwal menangani 4 kasus:
1. `hours === null` → status tidak diketahui (`Jam belum tersedia`).
2. Semua hari `[0, 24]` → selalu buka (`Buka 24 Jam`).
3. Shift melewati tengah malam (mis. `[6.5, 24.5]` = `06.30–00.30`) → ikut mengecek jadwal hari sebelumnya pada dini hari (`00.00–00.30`).
4. Hari tutup tertentu (mis. Minggu `null`) → mencari hari buka berikutnya secara otomatis untuk menampilkan keterangan seperti `Tutup · Buka besok 08.00`.

---

## 5. Manajemen Layer Leaflet

| Layer / Group | Fungsi | Dapat Diubah Pengguna? |
| :--- | :--- | :--- |
| `basemapLayers` | 5 pilihan peta dasar (Esri Hybrid, Esri Satelit, OSM, Carto Light, Carto Dark) | Ya (Popover Basemap) |
| `ringsGroup` | 3 lingkaran buffer (500 m, 1 km, 2 km) + label radius | Ya (Tombol Cincin Radius) |
| `markers` | 26 marker bernomor + tooltip nama (aktif pada zoom ≥ 16) | Ya (Filter & Toggle Label) |
| `sightlineGroup` | Garis hubung putus-putus & badge jarak dari titik asal ke lokasi terpilih | Otomatis saat memilih lokasi |
| `measureGroup` | Vertex & polyline dari alat ukur jarak bebas | Ya (Mode Ukur Jarak) |
| `userLocationGroup` | Titik GPS pengguna & lingkaran akurasi | Ya (Tombol Lokasi Saya) |
