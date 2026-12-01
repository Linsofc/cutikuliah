# Sistem Cuti Akademik

Portal fullstack Next.js untuk alur pengajuan cuti akademik dan pengaktifan kembali. Tampilan mengikuti `design.md` (neubrutalism, palet kuning/merah/biru, garis tebal, bayangan offset). Database lokal SQLite berada di `data/app.db`; berkas privat berada di `storage/`.

## Menjalankan

```bash
npm install
Copy-Item .env.example .env.local
# isi AUTH_SECRET dan TICK_SECRET di .env.local
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev
```

Node.js LTS diperlukan untuk `better-sqlite3`. `.env.local`, database, dan storage tidak masuk git.

## Akun demo

Semua akun memakai kata sandi development `CutiDemo123!`.

| Peran | Email |
|---|---|
| Admin | `admin@demo.id` |
| Mahasiswa bebas tanggungan | `mahasiswa@demo.id` |
| Mahasiswa punya tanggungan | `tanggungan@demo.id` |
| Mahasiswa semester pertama | `semester@demo.id` |
| Kaprodi | `kaprodi@demo.id` |
| Fakultas | `fakultas@demo.id` |
| Pimpinan BAK | `pimpinan@demo.id` |
| Dosen wali | `dosenwali@demo.id` |

## Alur dan status

Pengisian formulir dan pemeriksaan tanggungan → `DRAFT`, `MENUNGGU_CEK_TANGGUNGAN`, `PERLU_REVISI_TANGGUNGAN`; persetujuan paralel → `MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS`; pembayaran UKT 25% → `MENUNGGU_PEMBAYARAN_UKT_25`; validasi tiga syarat → `MENUNGGU_VALIDASI_FORMULIR` atau `PERLU_PERBAIKAN_FORMULIR`; tanda tangan cuti → `MENUNGGU_TTD_PIMPINAN`, `MASA_CUTI`; pengaktifan → `CUTI_BERAKHIR`, `MENUNGGU_PEMERIKSAAN_BERKAS`, `MENUNGGU_TTD_SURAT_PENGAKTIFAN`; SKS dan KRS → `PROSES_SKS`, `MENUNGGU_KRS`, `SELESAI`.

Setiap aksi workflow memeriksa peran dan status, menyimpan event audit, dan mengubah status di SQLite. Timer diproses ketika halaman dashboard dibuka, melalui `GET /api/tick` dengan header `Authorization: Bearer <TICK_SECRET>`, atau melalui tombol simulasi pada akun admin. Simulasi admin mengakhiri masa cuti yang sedang berlangsung agar alur dapat didemokan.

## Asumsi bisnis

- `// ASSUMPTION:` minimal semester dua; lama cuti 1–2 semester; alasan wajib minimal 20 karakter dan memiliki kategori. Nilai ada di `app/lib/rules.ts`.
- `// ASSUMPTION:` bebas tanggungan berupa flag data mahasiswa, bisa diubah admin/database.
- `// ASSUMPTION:` SKS dihitung dari IPK × 6, dibatasi 12–24.
- `// ASSUMPTION:` UKT cuti 25% dari nominal UKT mahasiswa. Pembayaran demo disimulasikan lewat aksi bayar.
- `// ASSUMPTION:` tanda tangan digital adalah simulasi aplikasi, tanpa sertifikat resmi.
- `// ASSUMPTION:` dokumen pengaktifan wajib terdiri dari KTM dan satu berkas pendukung.
- `// ASSUMPTION:` revisi tanggungan adalah pernyataan mahasiswa bahwa tunggakan sudah diselesaikan.
- Jika Kaprodi atau Fakultas menolak, pengajuan kembali ke status perbaikan formulir; approval pada percobaan lama disimpan untuk audit.

## Skenario uji manual

1. Login sebagai mahasiswa bebas tanggungan; ajukan cuti, minta persetujuan Kaprodi dan Fakultas dari dua akun, lalu bayar UKT 25%.
2. Validasi otomatis; login sebagai Pimpinan BAK dan setujui tanda tangan untuk memulai masa cuti.
3. Untuk demo timer, login sebagai admin dan tekan **Simulasikan masa cuti berakhir**, atau ubah `tanggal_akhir_cuti` ke waktu lampau di SQLite lalu buka dashboard/panggil endpoint tick.
4. Bayar UKT pengaktifan, unggah KTM dan berkas pendukung, minta tanda tangan Pimpinan BAK, lalu ajukan persetujuan SKS. Jika sistem meminta berkas pada tahap SKS, unggah KTM dan berkas pendukung pada form tersebut. Minta review Dosen Wali, lalu pilih mata kuliah hingga total sama dengan SKS yang ditetapkan.
5. Login dengan `tanggungan@demo.id` dan `semester@demo.id` untuk memeriksa validasi tanggungan dan semester.
6. Untuk mengulang alur dari database kosong, gunakan `npm run db:fresh` (perintah ini menghapus database lokal di `data/`), kemudian login kembali dengan akun demo. `npm run db:smoke` tersedia sebagai pemeriksaan otomatis alur workflow.

## Catatan implementasi

Schema Drizzle berada di `app/db/schema.ts`; engine workflow di `app/lib/workflow/`. BPMN sumber tidak diubah. Seed dapat dijalankan berulang tanpa menggandakan akun demo.
