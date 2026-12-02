# Sistem Cuti Akademik

Portal fullstack Next.js untuk alur pengajuan cuti akademik dan pengaktifan kembali. Tampilan mengikuti `design.md` (neubrutalism, palet kuning/merah/biru, garis tebal, bayangan offset). Database lokal SQLite berada di `data/app.db`; berkas privat berada di `storage/`.

## Menjalankan

```bash
npm install
Copy-Item .env.example .env.local
# isi AUTH_SECRET dan TICK_SECRET di .env.local
npm run db:migrate
npm run db:seed
npm run dev
```

`npm run db:fresh` menghapus file database pada `DATABASE_URL` (default `data/app.db`), membuat database kosong, memigrasikan, lalu mengisi seed. Untuk uji aman tanpa menyentuh database aktif, jalankan dengan `DATABASE_URL` yang diarahkan ke file sementara.

Node.js LTS diperlukan untuk `better-sqlite3`. `.env.local`, database, dan storage tidak masuk git.

## Akun demo

Semua akun memakai kata sandi development `CutiDemo123!`.

| Peran | Email |
|---|---|
| Admin Sistem | `admin@demo.id` |
| Mahasiswa bebas tanggungan | `mahasiswa@demo.id` |
| Mahasiswa punya tanggungan | `tanggungan@demo.id` |
| Mahasiswa semester pertama | `semester@demo.id` |
| Kaprodi | `kaprodi@demo.id` |
| Fakultas | `fakultas@demo.id` |
| Pimpinan BAK | `pimpinan@demo.id` |
| Dosen wali | `dosenwali@demo.id` |
| Kaprodi Sistem Informasi | `kaprodi.si@demo.id` |
| Fakultas Bisnis | `fakultas.bisnis@demo.id` |
| Dosen wali Sistem Informasi | `dosenwali.si@demo.id` |
| Mahasiswa Sistem Informasi | `dimas@demo.id` |

## Alur dan status

Pengisian formulir dan pemeriksaan tanggungan → `DRAFT`, `MENUNGGU_CEK_TANGGUNGAN`, `PERLU_REVISI_TANGGUNGAN`; persetujuan paralel → `MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS`; pembayaran UKT 25% → `MENUNGGU_PEMBAYARAN_UKT_25`; validasi tiga syarat → `MENUNGGU_VALIDASI_FORMULIR` atau `PERLU_PERBAIKAN_FORMULIR`; tanda tangan cuti → `MENUNGGU_TTD_PIMPINAN`, `MASA_CUTI`; pengaktifan → `CUTI_BERAKHIR`, `MENUNGGU_PEMERIKSAAN_BERKAS`, `MENUNGGU_TTD_SURAT_PENGAKTIFAN`; persetujuan SKS → `PROSES_SKS`, `MENUNGGU_REVIEW_SKS`, `MENUNGGU_NOTIFIKASI_SKS`, `SELESAI` setelah mahasiswa membaca notifikasi SKS.

Setiap aksi workflow memeriksa peran, status, dan cakupan pelaku, menyimpan event audit, dan mengubah status di SQLite. Timer diproses melalui `GET /api/tick` dengan header `Authorization: Bearer <TICK_SECRET>`, atau melalui tombol simulasi pada kartu pengajuan tertentu milik Admin Sistem. Render halaman tidak mengubah database. `prosesMasaCutiBerakhir` idempoten dan hanya memproses tanggal yang telah lewat.

Pemisahan kewenangan berasal dari satu policy di `app/lib/auth/workflow-policy.ts`: Kaprodi dan Fakultas hanya menyetujui cabang masing-masing; Pimpinan BAK hanya menandatangani pengajuan cuti dan surat pengaktifan; Dosen Wali hanya menyetujui SKS mahasiswa bimbingannya; Admin Sistem hanya memantau dan menjalankan utilitas teknis (timer/pemulihan otomatisasi), tanpa aksi persetujuan bisnis atau perubahan flag bebas tanggungan. Keputusan Kaprodi/Fakultas hanya `disetujui`, karena BPMN tidak memodelkan jalur penolakan.

Dashboard petugas merangkum antrean sesuai tugas masing-masing: Pimpinan BAK melihat dua jenis tanda tangan, Kaprodi/Fakultas melihat cabang yang belum diproses pada cakupan mereka, Dosen Wali melihat review mahasiswa bimbingan, dan Admin Sistem melihat pemantauan serta pemulihan job yang benar-benar tertunda. Detail `userId`, email, dan role session hanya ditampilkan pada diagnostik di mode development/test. Pemeriksaan `db:smoke` juga merender ringkasan role dan mencocokkan setiap event proses dengan nama elemen dari XML BPMN.

### Peta status ↔ task BPMN

| Status | Elemen BPMN terkait |
|---|---|
| `DRAFT`, `PERLU_REVISI_TANGGUNGAN` | Membuka modul cuti, Mengupload surat orang tua, Mengecek status bebas tanggungan, Merevisi formulir |
| `MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS`, `MENUNGGU_PEMBAYARAN_UKT_25` | Menerbitkan tagihan UKT 25%, persetujuan paralel Kaprodi/Fakultas, Membayar UKT 25% |
| `MENUNGGU_VALIDASI_FORMULIR`, `PERLU_PERBAIKAN_FORMULIR` | Menyerahkan formulir secara online, Validasi formulir otomatis, tiga pengecekan paralel, Mengirim notifikasi perbaikan |
| `MENUNGGU_TTD_PIMPINAN` | Menyimpan biodata ke database, Mengubah status secara otomatis di siakad, Mengirim notifikasi ke pimpinan |
| `MASA_CUTI`, `CUTI_BERAKHIR` | Menyetujui dan tanda tangan digital, Mengarsip formulir menjadi arsip digital, Menjalani masa cuti, Masa cuti selesai, Mengirim Notifikasi cuti berakhir |
| `MENUNGGU_PEMERIKSAAN_BERKAS`, `PERLU_LENGKAPI_BERKAS`, `MENUNGGU_TTD_SURAT_PENGAKTIFAN` | Membayar UKT, Memeriksa Berkas dari database, Melengkapi berkas, Mengirim Berkas, status aktif Siakad, Draft dan tanda tangan surat pengaktifan |
| `PROSES_SKS`, `MENUNGGU_REVIEW_SKS`, `MENUNGGU_NOTIFIKASI_SKS`, `SELESAI` | Mengambil berkas dan KTM dari database, menghitung SKS otomatis, mengirim notifikasi persetujuan Prodi, review dan persetujuan Dosen Wali, menetapkan dan memperbarui SKS di Siakad, mengirim notifikasi SKS, mahasiswa mengecek notifikasi SKS |

### Matriks akses dokumen

| Peran | Cakupan pengajuan | Jenis dokumen |
|---|---|---|
| Mahasiswa | Pengajuan miliknya | Semua dokumen pengajuan dan SKS |
| Kaprodi | Program studi yang ditugaskan, mulai tahap persetujuan | Surat orang tua, surat pengajuan |
| Fakultas | Fakultas yang ditugaskan, mulai tahap persetujuan | Surat orang tua, surat pengajuan |
| Pimpinan BAK | Mulai menunggu tanda tangan cuti | Surat orang tua, surat pengajuan, arsip digital, KTM, berkas tambahan, draft/surat pengaktifan |
| Dosen Wali | Mahasiswa bimbingannya, mulai menunggu review SKS | KTM/berkas SKS, surat pengaktifan |
| Admin | Semua pengajuan | Semua dokumen |

Pratinjau memakai `/api/files/{id}` (PDF inline, gambar ditampilkan di panel). Unduhan memakai `?download=1`. `documents.path` baru disimpan relatif terhadap `storage/`; path absolut dari data lama tetap dibaca bila masih berada di dalam folder `storage/`. Migrasi 0004 menambah cakupan, `attempt`, snapshot biodata, versi dokumen, indeks, dan memperbaiki timestamp lama dengan backfill serta trigger kompatibilitas. Migrasi 0005 menambahkan nomor attempt pada tagihan dan mengisi nilainya dari riwayat cek lama. PDF draft surat pengaktifan disimpan sebelum antrean tanda tangan Pimpinan BAK dibuka.

## Asumsi bisnis

- `// ASSUMPTION:` periode pengajuan dianggap selalu terbuka karena BPMN tidak mendefinisikan jadwal atau mekanisme pembukaan periode.
- `// ASSUMPTION:` minimal semester dua; lama cuti 1–2 semester; alasan wajib minimal 20 karakter dan memiliki kategori. Nilai ada di `app/lib/rules.ts`.
- `// ASSUMPTION:` bebas tanggungan dibaca dari data sumber mahasiswa; pembaruan status dilakukan oleh sinkronisasi universitas di luar workflow, bukan aksi Admin atau Mahasiswa.
- `// ASSUMPTION:` SKS dihitung dari IPK × 6, dibatasi 12–24.
- `// ASSUMPTION:` UKT cuti 25% dari nominal UKT mahasiswa. Pembayaran demo disimulasikan lewat aksi bayar.
- `// ASSUMPTION:` tanda tangan digital adalah simulasi aplikasi, tanpa sertifikat resmi.
- `// ASSUMPTION:` dokumen pengaktifan wajib terdiri dari KTM dan satu berkas pendukung.
- `// ASSUMPTION:` mahasiswa hanya mengirim revisi dan tidak dapat mengubah flag tanggungan; Admin Sistem Cuti mencatat konfirmasi lunas dari universitas.
- `// ASSUMPTION:` definisi berkas pengaktifan lengkap adalah KTM dan satu berkas tambahan. Mahasiswa boleh mengunggahnya saat membayar UKT atau melengkapi setelah Sistem Cuti meminta revisi.
- `// ASSUMPTION:` lama cuti satu semester dihitung enam bulan kalender per semester.
- `// ASSUMPTION:` notifikasi konfirmasi pengiriman formulir adalah kenyamanan aplikasi tambahan yang tidak mengubah status BPMN.
- `// ASSUMPTION:` jika pembuatan PDF atau validasi otomatis terhenti setelah transisi manusia tersimpan, Admin hanya dapat meminta ulang otomatisasi Sistem Cuti melalui kartu pemantauan; aksi tersebut tidak dicatat sebagai task BPMN Admin.

## Skenario uji manual

1. Login sebagai mahasiswa bebas tanggungan; ajukan cuti, minta persetujuan Kaprodi dan Fakultas dari dua akun, lalu bayar UKT 25%.
2. Validasi otomatis; login sebagai Pimpinan BAK dan tanda tangani persetujuan cuti untuk memulai masa cuti.
3. Mahasiswa unduh arsip digital untuk memulai timer. Setelah itu, untuk demo timer login sebagai Admin Sistem dan tekan **Simulasikan masa cuti berakhir**, atau ubah `tanggal_akhir_cuti` ke waktu lampau di SQLite lalu buka dashboard/panggil endpoint tick. Jika otomatisasi gagal karena file atau layanan lokal, gunakan **Coba ulang otomatisasi Sistem Cuti** pada kartu pemantauan Admin.
4. Setelah masa cuti berakhir, unggah KTM/berkas tambahan bila tersedia, bayar tagihan UKT aktif kembali, minta tanda tangan Pimpinan BAK, lalu ajukan persetujuan SKS dengan unggahan SKS terpisah. Minta review Dosen Wali, lalu centang mata kuliah hingga total sama dengan SKS yang ditetapkan.
5. Login dengan `tanggungan@demo.id` dan `semester@demo.id` untuk memeriksa validasi tanggungan dan semester.
6. `npm run db:smoke` menjalankan skenario otomatis happy path, tiga loop perbaikan, cabang persetujuan, timer due vs future, transisi ilegal, berkas PDF nyata sementara, dan matriks akses. Untuk menjalankan terhadap database sementara di PowerShell, set `DATABASE_URL` ke file kosong lebih dulu, lalu jalankan `npm run db:fresh` dan `npm run db:smoke`.

### Verifikasi pratinjau berkas di browser

1. Mahasiswa mengunggah surat orang tua pada `/mahasiswa/ajukan`; dokumen tampil pada daftar dengan aksi **Lihat** dan **Unduh**.
2. Login sebagai Kaprodi/Fakultas Informatika. Pada kartu pengajuan, pratinjau surat orang tua dan surat pengajuan tersedia sebelum keputusan.
3. Login sebagai Pimpinan BAK saat pengajuan menunggu tanda tangan; pratinjau surat pengajuan tersedia sebelum tanda tangan.
4. Login sebagai Dosen Wali mahasiswa yang dibimbing setelah pengaktifan; pratinjau KTM dan berkas SKS tersedia saat review.
5. Akun dari program studi/fakultas lain dan Dosen Wali yang tidak membimbing mahasiswa tersebut tidak dapat membuka berkas. Endpoint menolak akses di server.

Uji HTTP langsung `/api/files/[id]` belum menjadi bagian dari `db:smoke`; endpoint diuji pada fungsi kebijakan akses, sedangkan pratinjau browser memakai route handler yang sama.

## Catatan implementasi

Schema Drizzle berada di `app/db/schema.ts`; engine workflow di `app/lib/workflow/`. BPMN sumber tidak diubah. Seed dapat dijalankan berulang tanpa menggandakan akun demo.
