# TEKNOVA AI Photo Editor

Aplikasi web mobile-first untuk mengedit foto dengan prompt menggunakan BangunWeb AI Router.

## Fitur
- Upload JPG, PNG, WEBP (maks. 10 MB)
- Edit foto melalui BangunWeb Images Edits, model `bwr-image`
- Tampilan perbandingan sebelum/sesudah dengan slider
- Unduh, bagikan, rating, prompt populer
- Riwayat tersimpan lokal di browser (IndexedDB) bersama data gambar; tidak membutuhkan R2
- API key hanya berada di Cloudflare Worker secret

## Deploy ke Cloudflare
1. Buat project baru dan unggah isi folder ZIP ini ke GitHub.
2. Hubungkan repository ke Cloudflare Workers & Pages / Workers Builds.
3. Build command: kosongkan. Deploy command: `npx wrangler deploy`.
4. Di Cloudflare Worker → Settings → Variables and Secrets, tambahkan secret:
   - Name: `BANGUNWEB_API_KEY`
   - Value: API key BangunWeb Anda (jangan masukkan ke file frontend).
5. Deploy ulang.

Atau dari komputer dengan Wrangler:
```bash
npm install
npx wrangler secret put BANGUNWEB_API_KEY
npm run deploy
```

## Uji
- Buka `/api/health`; harus menampilkan provider BangunWeb dan model bwr-image.
- Unggah foto lalu lakukan edit dengan prompt.
- Proses dapat memerlukan waktu cukup lama; Worker meneruskan permintaan dengan timeout 5 menit.

## Catatan penting
- Pengeditan gambar memakai endpoint `POST https://router.bangunweb.com/v1/images/edits`.
- Biaya/token BangunWeb mengikuti saldo dan tarif akun Anda. Periksa tarif terbaru di dashboard BangunWeb sebelum pemakaian.
- Riwayat disimpan di browser perangkat, bukan tersinkron antarperangkat. Menghapus data situs/browser dapat menghapus riwayat.
- Logo: letakkan file logo PNG transparan yang Anda berikan dengan nama `teknova-logo.png` di folder `public/`. Jika tidak ada, aplikasi menampilkan monogram TEKNOVA sementara.
- Ini merupakan paket awal aplikasi siap konfigurasi; sebelum dipakai publik, lakukan uji API dengan key akun Anda dan audit batas biaya, autentikasi pengguna, serta kebijakan privasi.


## Batas dan perilaku API
- Dokumentasi BangunWeb menyebut batas body request 12 MB; aplikasi membatasi file unggahan ke 10 MB agar ada ruang untuk overhead multipart.
- BangunWeb memproses permintaan secara sinkron. Worker memberi batas tunggu 5 menit.
- Model gambar ditagih per gambar sesuai paket akun BangunWeb; cek harga dan saldo di dashboard sebelum digunakan.
- Untuk menjaga kemiripan wajah, tulis satu perubahan utama per permintaan dan hindari meminta banyak perubahan besar sekaligus.


## Perbaikan terbaru
- Menambahkan fungsi `showPage` dan `toast` yang hilang dari `app.js` (navigasi, tombol, dan notifikasi sebelumnya tidak berfungsi).
- Batas unggahan di tampilan disamakan 10 MB (sebelumnya 20 MB sehingga ditolak server).
- Worker: penanganan error lebih rapi (JSON selalu), hasil berupa URL diubah ke data URL, tipe gambar hasil dideteksi, `compatibility_date` diturunkan ke tanggal yang didukung Wrangler.
- Opsional: variabel `IMAGE_SIZE` (bawaan `1024x1024`) untuk mengubah ukuran keluaran bila BangunWeb mendukung nilai lain.
- Logo tidak lagi tampil ganda; monogram hanya muncul bila `teknova-logo.png` gagal dimuat.

- Unggahan foto: HEIC/HEIF, tipe kosong, atau di atas 10 MB otomatis dikonversi ke JPEG (maks. 2048 px) di browser; jika tetap gagal tampil pesan yang jelas.


## Integrasi Alat Ajaib Studio
- Tambahkan Cloudflare Worker Secret `AAS_API_KEY` dari menu Developer API bot Alat Ajaib Studio.
- Endpoint yang diproxy: models, voices, balance, Motion Control, status job, dan Voice Studio.
- Fitur Motion Control menerima foto JPG/PNG/WEBP dan video MP4/WEBM; masing-masing maksimal 10 MB, video maksimal 15 detik.
- Fitur Voice Studio menerima teks maksimal 5.000 karakter.
- Motion Control asinkron; UI memeriksa status setiap 15 detik. URL output penyedia berlaku 24 jam.
- API key tidak pernah dikirim ke browser.
- Tidak memakai R2. Hasil disajikan melalui URL penyedia untuk diunduh; tidak ada penyimpanan permanen/sinkronisasi lintas perangkat untuk media AAS.

### Secret
```bash
npx wrangler secret put AAS_API_KEY
```

### PENTING sebelum dipublikasikan
Versi sumber TEKNOVA ini belum memiliki sistem akun/login, pembatasan pengguna, maupun sistem kredit milik TEKNOVA. Karena itu endpoint `/api/aas/*` belum aman dibuka ke publik tanpa lapisan autentikasi dan pembatasan pemakaian di depan Worker. Siapa pun yang dapat memanggil endpoint tersebut berpotensi memakai saldo API pemilik. Uji dahulu di lingkungan terbatas/Cloudflare Access; sebelum akses publik, tambahkan autentikasi dan kontrol kuota per pengguna. CORS bukan pengganti autentikasi.
