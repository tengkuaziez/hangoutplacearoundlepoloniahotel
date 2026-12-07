# Panduan Deployment (GitHub Pages & Server Lokal)

Proyek ini 100% statis dan tidak memerlukan proses *build*. Anda dapat memublikasikannya secara gratis melalui **GitHub Pages** dalam kurang dari satu menit.

---

## 1. Mengaktifkan GitHub Pages

1. Buka repositori di GitHub:
   `https://github.com/tengkuaziez/hangoutplacearoundlepoloniahotel`
2. Masuk ke tab **Settings** → menu **Pages** (di sidebar kiri).
3. Pada bagian **Build and deployment**:
   - **Source:** pilih **Deploy from a branch**
   - **Branch:** pilih **`main`** dan folder **`/ (root)`**
4. Klik **Save**.
5. Tunggu sekitar 1–2 menit hingga GitHub selesai melakukan *deploy*. Situs akan aktif di:
   `https://tengkuaziez.github.io/hangoutplacearoundlepoloniahotel/`

> **Keunggulan HTTPS di GitHub Pages:** Fitur GPS **"Lokasi Saya"** (`navigator.geolocation`) dan tombol **"Salin Link"** (`navigator.clipboard`) memerlukan konteks aman (*secure context* / HTTPS). Keduanya langsung berfungsi penuh di GitHub Pages.

---

## 2. Menjalankan di Komputer Lokal

Gunakan salah satu perintah berikut di folder root proyek:

### Python 3
```bash
python -m http.server 8080
```
Buka `http://localhost:8080`.

### Node.js
```bash
npx serve -l 8080
```
Buka `http://localhost:8080`.

### VS Code
Gunakan ekstensi **Live Server**, lalu klik kanan pada `index.html` → **Open with Live Server**.

---

## 3. Memperbarui Situs Setelah Edit

Setelah mengubah kode atau data di komputer lokal:

```bash
git status
git add .
git commit -m "Update data lokasi dan tampilan WebGIS"
git push origin main
```

GitHub Pages akan otomatis memperbarui situs publik Anda beberapa saat setelah `push` selesai.
