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
