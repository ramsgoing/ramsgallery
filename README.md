# Portofolio Fotografer: Firestore + Google Drive, deploy di Railway

Teks/album/pengalaman disimpan di **Firestore**, foto diambil dari **folder Google Drive** kamu. Server tidak menyimpan file apa pun, jadi **tidak perlu volume** di Railway.

## 1. Firestore (data)
1. console.firebase.google.com, buat project baru.
2. Build > **Firestore Database** > Create database (pilih lokasi terdekat, mode produksi).
3. Project settings > **Service accounts** > Generate new private key. File JSON akan terunduh.
   Isi file itu nanti ditempel utuh ke variabel `FIREBASE_SERVICE_ACCOUNT`. (Alternatif: base64-kan isinya ke `FIREBASE_SERVICE_ACCOUNT_B64`.)

## 2. Google Drive API key (foto)
1. console.cloud.google.com, pilih project yang sama.
2. APIs & Services > Library > aktifkan **Google Drive API**.
3. APIs & Services > Credentials > Create credentials > **API key**. Batasi key hanya ke Google Drive API.
4. Salin key itu ke variabel `GOOGLE_API_KEY`.

## 3. Folder foto di Drive
Satu album = satu folder. Klik kanan folder > Share > General access: **Anyone with the link** (Viewer).
Foto diurutkan sesuai **nama file**, dan foto pertama jadi sampul album (contoh: `01-...jpg`, `02-...jpg`).
Foto profil: share file-nya dengan cara yang sama, lalu tempel linknya di dashboard.

## 4. Railway
New Project > Deploy from GitHub repo. Variables yang diisi:
- `ADMIN_PASSWORD` (minimal 8 karakter)
- `GOOGLE_API_KEY`
- `FIREBASE_SERVICE_ACCOUNT` (isi JSON dari langkah 1)

Settings > Networking > Generate Domain. Dashboard ada di `/admin`.

## Coba lokal tanpa Firebase
`LOCAL_DEV=1 ADMIN_PASSWORD=passwordkamu123 GOOGLE_API_KEY=... npm start` (data disimpan di `dev-data.json`, hanya untuk uji coba).

## Catatan
- Daftar foto di-cache 10 menit. Tombol Simpan di dashboard dan tombol **Tes folder** menyegarkan cache.
- Foto dilewatkan server (proxy) dengan cache browser 7 hari, supaya pengunjung tidak langsung menembak Drive. Untuk trafik besar, pasang Cloudflare gratis di depan domain.
