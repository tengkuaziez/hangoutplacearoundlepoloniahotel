# Skema Data GeoJSON & Panduan Pembaruan Lokasi

Dataset utama disimpan di [`data/places.geojson`](../data/places.geojson) menggunakan standar **RFC 7946 GeoJSON** sehingga dapat langsung digunakan baik oleh WebGIS ini maupun perangkat lunak GIS desktop seperti **QGIS**, **ArcGIS Pro**, atau **Mapbox Studio**.

---

## 1. Struktur Root `FeatureCollection`

```json
{
  "type": "FeatureCollection",
  "name": "hangout_places_around_lepolonia_hotel",
  "metadata": {
    "title": "Tempat Nongkrong Sekitar LePolonia Hotel & Convention, Medan",
    "description": "Dataset spasial warkop dan kafe dalam radius 2 km...",
    "crs": "EPSG:4326 (WGS 84)",
    "source": "Google Maps (Desember 2026)",
    "timezone": "Asia/Jakarta (WIB, UTC+7)",
    "center": {
      "name": "LePolonia Hotel & Convention",
      "address": "Jl. Jenderal Sudirman No.14-18, Madras Hulu, Medan Polonia",
      "coordinates": [98.6751678, 3.5766763]
    }
  },
  "features": [ ... ]
}
```

> **Catatan urutan koordinat GeoJSON:** Sesuai spesifikasi RFC 7946, koordinat ditulis dalam urutan **`[longitude, latitude]`** (bujur dulu, lalu lintang). Contoh Medan: `[98.6751678, 3.5766763]`.

---

## 2. Spesifikasi Properti Tiap Fitur (`Feature`)

| Properti | Tipe | Wajib | Keterangan |
| :--- | :--- | :---: | :--- |
| `slug` | `string` | Ya | Identifier unik ramah URL (huruf kecil + tanda hubung), dipakai untuk `?place=<slug>` dan penyimpanan Favorit. |
| `name` | `string` | Ya | Nama tempat nongkrong yang tampil di daftar, tooltip, dan popup. |
| `category` | `"warkop" \| "cafe"` | Ya | Kategori tempat yang menentukan warna marker dan filter kategori. |
| `place_id` | `string` | Ya | Google Maps Place ID untuk tautan detail tempat dan navigasi rute presisi. |
| `rating` | `number` | Ya | Skor ulasan Google Maps (`0.0` – `5.0`). |
| `reviews` | `integer` | Ya | Jumlah total ulasan Google Maps. |
| `hours` | `Array \| null` | Ya | Jadwal 7 hari (indeks `0` = Senin sampai `6` = Minggu). Lihat penjelasan format di bawah. |
| `hours_text` | `string` | Ya | Ringkasan jam operasional yang mudah dibaca manusia (mis. `"08.00–22.00"`). |
| `note` | `string` | Ya | Catatan singkat mengenai suasana, menu andalan, atau fasilitas. |
| `tags` | `string[]` | Opsional | Daftar label *vibe* singkat (maks. 3 tampil di kartu, semuanya ikut terindeks pencarian). |

---

## 3. Format Jadwal Operasional (`hours`)

Array berisi tepat **7 elemen** berurutan dari **Senin (`0`)** hingga **Minggu (`6`)**:

- **Jam normal:** `[buka, tutup]` dalam jam desimal (mis. `6.5` = `06.30`, `21.75` = `21.45`).
- **Tutup pada hari tersebut:** `null`.
- **Buka 24 jam:** `[0, 24]`.
- **Tutup lewat tengah malam:** gunakan nilai `> 24` (mis. `24.5` berarti tutup pukul `00.30` dini hari keesokan harinya).
- **Jam tidak diketahui sama sekali:** isi seluruh field `hours` dengan `null`.

Contoh tempat buka Senin–Sabtu `08.00–21.30`, Minggu tutup:
```json
"hours": [
  [8, 21.5],
  [8, 21.5],
  [8, 21.5],
  [8, 21.5],
  [8, 21.5],
  [8, 21.5],
  null
]
```

---

## 4. Cara Menambah atau Memperbarui Lokasi

1. Buka [`data/places.geojson`](../data/places.geojson) dan tambahkan/ubah objek `Feature` di dalam array `features`.
2. Pastikan koordinat dalam urutan `[longitude, latitude]` dan berada dalam radius 2 km dari hotel (`[98.6751678, 3.5766763]`).
3. Sinkronkan `js/data-fallback.js` (agar akses offline `file://` tetap memuat data terbaru) dengan menjalankan perintah PowerShell berikut dari folder root proyek:

```powershell
$json = Get-Content -Raw -Encoding UTF8 "data/places.geojson"
$json | ConvertFrom-Json | Out-Null # Validasi JSON
$out = "// Auto-generated offline fallback mirror of data/places.geojson`nwindow.FALLBACK_GEOJSON = " + $json.Trim() + ";`n"
[System.IO.File]::WriteAllText("js/data-fallback.js", $out, (New-Object System.Text.UTF8Encoding $false))
```

4. Uji perubahan di browser dan pastikan tidak ada error pada konsol.
