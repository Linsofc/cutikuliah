# AGENTS.md — Sistem Cuti Akademik & Pengaktifan Kembali Mahasiswa

Dokumen ini adalah instruksi utama untuk agent (Codex). Baca seluruhnya sebelum menulis kode. Jika ada konflik antara dokumen ini dan asumsi pribadimu, dokumen ini yang menang. Jika ada hal yang belum jelas dan tidak dijelaskan di sini, buat keputusan yang paling masuk akal, tandai dengan komentar `// ASSUMPTION:` di kode, lalu catat di bagian "Asumsi" pada `README.md`. Jangan berhenti untuk bertanya kecuali benar-benar buntu.

---

## 1. Tujuan

Bangun website fullstack yang mengimplementasikan proses bisnis BPMN "Proses Utama" beserta tiga subprosesnya. Website ini mengelola siklus lengkap cuti akademik mahasiswa: pengajuan, validasi, persetujuan, masa cuti, pengaktifan kembali, sampai persetujuan SKS dan pengisian KRS.

Website harus benar-benar menjalankan alur BPMN (state machine di backend, data tersimpan di SQLite), bukan sekadar kumpulan halaman statis.

## 2. Sumber kebenaran

Baca file-file berikut terlebih dahulu, berurutan:

1. `design.md` (di root proyek) — **satu-satunya acuan desain**. Ikuti warna, tipografi, spacing, komponen, tone, dan layout yang ada di sana. Jangan membuat token desain sendiri. Jika ada komponen yang tidak dibahas di `design.md` (misalnya tabel, stepper, badge status), turunkan secara konsisten dari prinsip yang ada di file itu. Jangan mengubah `design.md`.
2. `docs/bpmn/Proses_Utama.bpmn` — alur utama.
3. `docs/bpmn/Proses_Pengisian_Formulir.bpmn` — detail aktivitas "Pengisian Formulir".
4. `docs/bpmn/Proses_Pengecekan_Formulir.bpmn` — detail aktivitas "Validasi formulir otomatis".
5. `docs/bpmn/Proses_Persetujuan_SKS.bpmn` — detail aktivitas "Mengurus Persetujuan SKS".


Hubungan antar file: di `Proses_Utama.bpmn` ada tiga *call activity* — "Pengisian Formulir", "Validasi formulir otomatis", dan "Mengurus Persetujuan SKS". Pekerjaan detail ketiganya ada di file BPMN terpisah dengan nama yang sesuai.

## 3. Tech stack (wajib)

- **Next.js** (App Router) fullstack, **TypeScript** strict. Pakai versi Next.js yang terpasang di `package.json`; jika belum ada, pasang versi stabil terbaru. Perhatikan API versi tersebut (misalnya `cookies()`, `headers()`, dan `params` bersifat async di Next.js 15 ke atas).
- **SQLite** sebagai database. Driver: `better-sqlite3`. ORM/query builder: `drizzle-orm` + `drizzle-kit` untuk schema dan migrasi.
- Validasi input: `zod`.
- Autentikasi: sendiri (tanpa layanan eksternal). Password di-hash dengan `bcryptjs`, sesi berupa cookie `httpOnly` yang ditandatangani dengan `jose` (JWT). Secret dari env `AUTH_SECRET`.
- PDF (arsip digital & surat pengaktifan): `pdf-lib`.
- Styling: ikuti `design.md`. Jika `design.md` tidak menyebut library, pakai Tailwind CSS.
- Mutasi data memakai **Server Actions**; Route Handler hanya untuk hal yang memang butuh endpoint (unduh PDF/berkas, endpoint tick timer).
- Semua kode yang menyentuh SQLite harus berjalan di runtime Node.js (`export const runtime = "nodejs"` bila perlu). Tambahkan `better-sqlite3` ke `serverExternalPackages` di `next.config`.
- Jangan menambah dependency lain tanpa alasan kuat. Jangan memakai Prisma, NextAuth, atau layanan cloud.

## 4. Struktur folder (TANPA `src/`)

Folder `src/` **tidak boleh dibuat**. Semua kode aplikasi berada langsung di `app/`. Struktur saat ini sudah ada `app/` dan `public/`. Susun seperti ini:

```
app/
  layout.tsx, globals.css, page.tsx        # landing / redirect ke login atau dashboard
  (auth)/login/page.tsx
  (dashboard)/                              # layout bersama untuk semua role
    layout.tsx
    dashboard/page.tsx                      # isi menyesuaikan role
    mahasiswa/...                           # halaman khusus mahasiswa
    kaprodi/...
    fakultas/...
    pimpinan/...                            # Pimpinan BAK
    dosen-wali/...                          # Prodi / dosen wali
    admin/...                               # monitor Sistem Cuti, simulasi timer
  api/
    files/[id]/route.ts                     # unduh berkas (cek otorisasi)
    tick/route.ts                           # cek masa cuti berakhir
  components/
    ui/                                     # primitif sesuai design.md (Button, Input, Card, Badge, Table, ...)
    layout/                                 # Sidebar, Topbar, PageHeader
    workflow/                               # Stepper, Timeline, StatusBadge
    forms/
  lib/
    auth/                                   # session, hash, guard role
    workflow/                               # state machine (lihat bagian 6)
    services/                               # notifikasi, tagihan, siakad, pdf, storage
    validations/                            # skema zod
    rules.ts                                # aturan bisnis yang bisa dikonfigurasi
    utils.ts
  db/
    schema.ts, client.ts, seed.ts
    migrations/
public/                                     # hanya aset statis
docs/bpmn/                                  # 4 file BPMN
data/                                       # sqlite file (app.db) — di-gitignore
storage/                                    # berkas upload & PDF — di-gitignore, di luar public/
```

Catatan teknis:
- Folder di dalam `app/` tidak menjadi route kecuali berisi `page.tsx`/`route.ts`, jadi `app/components`, `app/lib`, dan `app/db` aman.
- Atur alias di `tsconfig.json`: `"paths": { "@/*": ["./*"] }` sehingga import ditulis `@/app/components/ui/button`, `@/app/lib/...`, `@/app/db/...`.
- Berkas upload tidak boleh disimpan di `public/`. Simpan di `storage/` dan layani lewat route handler yang mengecek otorisasi.
- Tambahkan `data/`, `storage/`, `.env*` ke `.gitignore`. Sediakan `.env.example`.

## 5. Pemahaman proses bisnis (hasil membaca keempat BPMN)

Domain: **cuti akademik mahasiswa**. Seorang mahasiswa mengajukan cuti secara online, divalidasi otomatis, disetujui, menjalani masa cuti, lalu diaktifkan kembali, mengurus persetujuan SKS, dan mengisi KRS.

### 5.1 Aktor dan penyimpanan data

Aktor manusia: **Mahasiswa**, **Kaprodi**, **Fakultas**, **Pimpinan BAK**, **Prodi/Dosen Wali**.
Aktor sistem: **Sistem Cuti** (semua langkah otomatis: cek, hitung, simpan, kirim notifikasi) dan **Sistem Siakad** (sistem akademik eksternal).
Data store: **Database** (SQLite proyek ini) dan **Siakad** (sistem eksternal — di proyek ini disimulasikan dengan tabel sendiri di belakang adapter `app/lib/services/siakad.ts` agar mudah diganti).

### 5.2 Proses Utama (`Proses_Utama.bpmn`)

Pool Mahasiswa, lane Universitas: Pimpinan BAK, Sistem Siakad, Sistem Cuti.

**Fase A — Pengajuan cuti**
1. (Mahasiswa) Start: "Periode Pengajuan Cuti dibuka" → "Mengakses link formulir online".
2. (Mahasiswa) Call activity **Pengisian Formulir** (lihat 5.3).
3. (Mahasiswa) "Menyerahkan formulir secara online" → message ke Sistem Cuti.
4. (Sistem Cuti) Call activity **Validasi formulir otomatis** (lihat 5.4) → gateway "Apakah valid?".
   - **Tidak valid** → (Sistem Cuti) "Mengirim notifikasi perbaikan" → (Mahasiswa) "Memperbaiki formulir" → kembali ke "Mengakses link formulir online" (loop).
   - **Valid** → lanjut.
5. (Sistem Cuti) "Menyimpan biodata ke database".
6. (Sistem Siakad) "Mengubah status secara otomatis di siakad" (status mahasiswa menjadi cuti; membaca data dari Database).
7. (Sistem Cuti) "Mengirim notifikasi ke pimpinan".
8. (Pimpinan BAK) "Menyetujui dan tanda tangan digital".
9. (Sistem Cuti) "Mengarsip formulir menjadi arsip digital".
10. (Mahasiswa) "Mengunduh arsip digital".

**Fase B — Masa cuti**
11. (Mahasiswa) Intermediate timer "Menjalani masa cuti" → "Masa cuti selesai".
12. (Sistem Cuti) "Mengirim notifikasi cuti berakhir" (dipicu message dari "Masa cuti selesai"; di diagram tidak ada sequence flow masuk, jadi implementasikan sebagai pemicu otomatis saat tanggal akhir cuti tercapai).

**Fase C — Pengaktifan kembali**
13. (Mahasiswa) "Membayar UKT" → message ke Sistem Cuti.
14. (Sistem Cuti) "Memeriksa berkas dari database" → gateway "Apakah berkas lengkap?".
    - **Tidak** → (Sistem Cuti) "Mengirim notifikasi berkas kurang" → (Mahasiswa) "Melengkapi berkas" → "Mengirim berkas" → kembali ke pemeriksaan berkas (loop).
    - **Lengkap** → lanjut.
15. (Sistem Siakad) "Mengubah status menjadi aktif".
16. (Sistem Cuti) "Menerbitkan Draft Surat Pengaktifan Digital" → "Mengirim Notifikasi Persetujuan".
17. (Pimpinan BAK) "Menandatangani Surat Pengaktifan secara digital".
18. (Sistem Cuti) "Mengirim Surat Pengaktifan Digital (PDF) & Notifikasi".
19. (Mahasiswa) "Menerima Surat Pengaktifan Kembali".
20. (Mahasiswa) Call activity **Mengurus Persetujuan SKS** (lihat 5.5).
21. (Mahasiswa) "Mengisi KRS secara online" → End: "Selesai".

### 5.3 Subproses Pengisian Formulir (`Proses_Pengisian_Formulir.bpmn`)

Pool Universitas (lane Fakultas, Kaprodi, Sistem Cuti) dan pool Pengaju Cuti (Mahasiswa).
1. (Mahasiswa) Start "Mulai mengisi formulir" → "Membuka modul cuti" → "Mengupload surat orang tua" (message ke Sistem Cuti).
2. (Sistem Cuti) "Mengecek status bebas tanggungan" → gateway "Apakah valid?".
   - **Tidak** → "Mengirim notifikasi tanggungan" → (Mahasiswa) "Merevisi formulir" → kembali ke "Mengupload surat orang tua" (loop).
   - **Valid** → "Menerbitkan tagihan UKT 25%" → "Mengirim notifikasi pada kaprodi dan fakultas".
3. **Parallel gateway**: (Kaprodi) "Mengecek dan menyetujui pengajuan cuti" dan (Fakultas) "Mengecek dan menyetujui pengajuan cuti" berjalan paralel; keduanya harus selesai (join).
4. (Sistem Cuti) "Mengirim notifikasi persetujuan dan tagihan" → (Mahasiswa) "Membayar UKT 25%" → End "Surat Pengajuan diterbitkan".

### 5.4 Subproses Pengecekan Formulir (`Proses_Pengecekan_Formulir.bpmn`)

Semua dilakukan Sistem Cuti. Start "Menerima Formulir" → "Mengecek Formulir" → **parallel gateway** tiga pengecekan: "Semester saat ini", "Lama cuti", "Alasan Cuti" → join → "Pengecekan Selesai" → End. Hasil akhirnya (valid/tidak valid) dipakai gateway "Apakah Valid?" di proses utama. Formulir valid hanya jika **ketiga** pengecekan lolos; simpan hasil per pengecekan beserta alasan kegagalannya agar notifikasi perbaikan informatif.

### 5.5 Subproses Persetujuan SKS (`Proses_Persetujuan_SKS.bpmn`)

1. (Mahasiswa) Start "Membutuhkan Persetujuan SKS" → "Input berkas dan KTM pada sistem" (message ke Sistem Cuti).
2. (Sistem Cuti) "Mengambil Berkas dan KTM Mahasiswa dalam database" → "Menghitung nominal sks otomatis" → "Mengirim notifikasi persetujuan prodi".
3. (Prodi/Dosen Wali) "Mereview nominal sks" → "Memberi persetujuan SKS".
4. (Sistem Cuti) "Menetapkan dan Update SKS" (update juga ke Siakad) → "Mengirim Notifikasi SKS".
5. (Mahasiswa) "Mengecek Notifikasi SKS" → End "Persetujuan SKS selesai".

## 6. Arsitektur workflow (inti proyek)

Buat satu **process engine kecil** di `app/lib/workflow/`, bukan logika bercabang di tiap halaman.

- Setiap pengajuan cuti adalah satu record `leave_requests` dengan kolom `status` (state machine) dan `current_step`. Rancang daftar status yang jelas dan eksplisit, misalnya: `DRAFT`, `MENUNGGU_CEK_TANGGUNGAN`, `PERLU_REVISI_TANGGUNGAN`, `MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS`, `MENUNGGU_PEMBAYARAN_UKT_25`, `FORMULIR_DISERAHKAN`, `PERLU_PERBAIKAN_FORMULIR`, `MENUNGGU_TTD_PIMPINAN`, `CUTI_DISETUJUI`, `MASA_CUTI`, `CUTI_BERAKHIR`, `MENUNGGU_PEMBAYARAN_UKT`, `PERLU_LENGKAPI_BERKAS`, `MENUNGGU_TTD_SURAT_PENGAKTIFAN`, `AKTIF_KEMBALI`, `PROSES_SKS`, `MENUNGGU_KRS`, `SELESAI`. Boleh menyesuaikan nama, tetapi setiap node/gateway penting di BPMN harus punya padanan yang jelas.
- Satu file transisi per fase (`pengajuan.ts`, `validasi.ts`, `masa-cuti.ts`, `pengaktifan.ts`, `sks.ts`). Tiap fungsi diberi nama sesuai task BPMN-nya (contoh: `mengecekStatusBebasTanggungan`, `menerbitkanTagihanUkt25`, `menyetujuiOlehKaprodi`, `menyimpanBiodata`, `mengubahStatusSiakad`, `menandatanganiSuratPengaktifan`).
- Setiap transisi wajib: (a) memeriksa status saat ini valid untuk transisi itu, (b) memeriksa role pelaku, (c) berjalan dalam satu transaksi database, (d) menulis baris ke `process_events` (siapa, task BPMN mana, dari status apa ke status apa, waktu, catatan), (e) memicu notifikasi bila BPMN menyebutkannya.
- Aksi "Sistem Cuti" dan "Sistem Siakad" yang otomatis dijalankan oleh server tepat setelah aksi manusia yang mendahuluinya (di transaksi/aksi yang sama atau berantai), bukan lewat tombol manual. Hasilnya tetap muncul di timeline sebagai event milik "Sistem Cuti"/"Sistem Siakad".
- **Parallel gateway** (persetujuan Kaprodi + Fakultas, dan tiga pengecekan formulir) diimplementasikan lewat tabel/kolom per cabang; join terpenuhi hanya bila semua cabang selesai. Jika salah satu cabang menolak, tentukan perilaku yang jelas (misalnya kembali ke revisi) dan catat sebagai asumsi.
- **Loop** (revisi tanggungan, perbaikan formulir, lengkapi berkas) harus menyimpan riwayat percobaan, bukan menimpa data lama.
- **Timer "Menjalani masa cuti"**: simpan `tanggal_mulai_cuti` dan `tanggal_akhir_cuti`. Sediakan fungsi `prosesMasaCutiBerakhir()` yang dipanggil (1) saat halaman terkait dibuka, (2) lewat `GET /api/tick` yang dilindungi secret, dan (3) tombol "Simulasikan masa cuti berakhir" untuk admin agar mudah didemokan.
- Seluruh pengambilan data yang bersifat "dari database"/"dari Siakad" benar-benar dibaca dari tabel, jangan di-hardcode.

## 7. Model data (SQLite via Drizzle)

Rancang schema di `app/db/schema.ts` minimal dengan tabel berikut (tambah kolom seperlunya, selalu `created_at`/`updated_at`):

- `users` — id, nama, email, password_hash, role (`mahasiswa | kaprodi | fakultas | pimpinan_bak | dosen_wali | admin`).
- `students` — user_id, nim, program_studi, fakultas, semester_saat_ini, nomor_hp, dll (biodata yang disimpan di langkah "Menyimpan biodata ke database").
- `siakad_records` — student_id, status_akademik (`aktif | cuti`), sks_ditetapkan, krs_terisi (disimulasikan sebagai Siakad eksternal, hanya diakses lewat adapter).
- `leave_requests` — id, student_id, status, semester_cuti, lama_cuti (semester), alasan, tanggal_mulai_cuti, tanggal_akhir_cuti, nomor surat, dll.
- `leave_checks` — request_id, jenis (`semester_saat_ini | lama_cuti | alasan_cuti | bebas_tanggungan`), lolos, pesan, percobaan_ke.
- `approvals` — request_id, tahap (`kaprodi | fakultas | pimpinan_cuti | pimpinan_pengaktifan | prodi_sks`), keputusan, oleh_user_id, catatan, waktu.
- `invoices` — request_id, jenis (`ukt_25_persen | ukt_aktif_kembali`), nominal, status (`terbit | dibayar`), tanggal_bayar.
- `documents` — id, request_id, jenis (`surat_orang_tua | ktm | berkas_tambahan | arsip_digital | surat_pengaktifan`), nama_file, path, mime, ukuran, uploaded_by.
- `sks_requests` — request_id, nominal_sks_hitung, nominal_sks_final, status (`diajukan | menunggu_review | disetujui | ditetapkan`), reviewer_id.
- `notifications` — user_id, judul, isi, tautan, dibaca, waktu. (Notifikasi cukup in-app; tidak perlu email sungguhan, tetapi buat lapisan `app/lib/services/notifier.ts` agar mudah diganti.)
- `process_events` — request_id, bpmn_file, bpmn_task, aktor (user atau `Sistem Cuti`/`Sistem Siakad`), dari_status, ke_status, catatan, waktu. Ini dipakai untuk timeline dan audit.

Buat migrasi dengan drizzle-kit dan `db:seed` yang idempotent. Seed minimal: 1 admin, 2–3 mahasiswa (satu bebas tanggungan, satu punya tanggungan, satu dengan data semester yang tidak memenuhi syarat), 1 kaprodi, 1 fakultas, 1 pimpinan BAK, 1 dosen wali. Password demo dicantumkan di README (hanya untuk development).

## 8. Aturan bisnis yang tidak ada di BPMN

BPMN tidak merinci kriteria berikut. Jangan mengarang diam-diam. Taruh semuanya di `app/lib/rules.ts` sebagai konstanta/fungsi yang mudah diubah, beri komentar `// ASSUMPTION:`, dan daftarkan di README:

- Syarat **semester saat ini** (contoh default: minimal sudah menyelesaikan 2 semester; tidak boleh cuti di semester pertama).
- Batas **lama cuti** (contoh default: 1–2 semester per pengajuan).
- Syarat **alasan cuti** (contoh default: alasan wajib diisi, minimal 20 karakter, pilih kategori).
- Definisi **bebas tanggungan** (contoh default: flag pada data mahasiswa, misalnya tanggungan perpustakaan/laboratorium/keuangan).
- Rumus **nominal SKS otomatis** (contoh default: berdasarkan IPK/IPS semester terakhir sebelum cuti; sediakan fungsi murni yang mudah dites).
- Nominal **UKT**: ambil dari kolom/konfigurasi, tagihan cuti = 25% dari UKT mahasiswa.
- **Pembayaran** disimulasikan (mahasiswa menekan tombol bayar pada halaman tagihan, status berubah menjadi dibayar). Jangan integrasi payment gateway.
- **Tanda tangan digital** disimulasikan: simpan nama penandatangan, waktu, dan hash dokumen; tampilkan QR/kode verifikasi di PDF. Jangan memakai sertifikat sungguhan.

## 9. Halaman dan fitur per role

**Umum**: halaman login, layout dashboard dengan sidebar menurut role, ikon notifikasi dengan jumlah belum dibaca, halaman daftar notifikasi, tampilan status yang responsif.

**Mahasiswa**
- Dashboard: status pengajuan saat ini dengan **stepper** yang memetakan fase BPMN (Pengajuan → Validasi → Persetujuan → Masa Cuti → Pengaktifan → SKS & KRS).
- Form pengajuan cuti (modul cuti): data cuti + upload surat orang tua. Tampilkan pesan jelas bila status tanggungan tidak valid, dan sediakan jalur "Revisi formulir".
- Halaman tagihan: bayar UKT 25%, dan nanti bayar UKT saat aktif kembali.
- Halaman "Perbaiki formulir" bila validasi gagal, memuat alasan per pengecekan.
- Unduh arsip digital, lihat hitung mundur masa cuti, "Lengkapi berkas" saat berkas kurang, terima surat pengaktifan (PDF), ajukan persetujuan SKS (input berkas + KTM), cek notifikasi SKS, isi KRS online (sederhana: pilih mata kuliah sampai total SKS yang ditetapkan).

**Kaprodi** dan **Fakultas**: daftar pengajuan menunggu, detail, setujui/tolak dengan catatan (dua cabang paralel; tampilkan status cabang lain).

**Pimpinan BAK**: daftar menunggu tanda tangan untuk dua jenis dokumen (persetujuan cuti, surat pengaktifan), aksi "Setujui dan tandatangani digital".

**Prodi/Dosen Wali**: review nominal SKS hasil hitungan sistem, boleh menyesuaikan dengan alasan, lalu menyetujui.

**Admin (Sistem Cuti)**: monitor semua pengajuan, lihat timeline `process_events`, tombol simulasi timer masa cuti, kelola data mahasiswa seed seperlunya.

**Timeline proses** pada detail pengajuan (semua role yang berhak): urutan event dari `process_events` dengan label task BPMN.

## 10. Kualitas, keamanan, UX

- Otorisasi di **server** untuk setiap Server Action dan route handler (role + kepemilikan data). Jangan hanya menyembunyikan tombol di UI.
- Validasi semua input dengan zod di server. Batasi tipe dan ukuran upload (PDF/JPG/PNG, maksimal 5 MB), ganti nama file dengan id acak.
- Jangan pernah mengirim `password_hash` ke client. Tidak ada secret di repo.
- Semua teks antarmuka berbahasa Indonesia, tone sesuai `design.md`. Nama variabel dan fungsi dalam kode boleh bahasa Inggris atau Indonesia, tetapi **konsisten**; nama fungsi workflow mengikuti nama task BPMN.
- Setiap halaman punya state loading, kosong, dan error yang rapi. Gunakan `loading.tsx` dan `error.tsx` di segmen penting.
- Aksesibilitas dasar: label form, fokus terlihat, kontras sesuai `design.md`, navigasi keyboard.
- Gunakan Server Components secara default; Client Components hanya bila perlu interaksi.
- Jangan simpan state penting di `localStorage`; sumber kebenaran adalah database.

## 11. Cara kerja yang diharapkan (urutan milestone)

Kerjakan bertahap, jalankan `npm run lint` dan `npm run build` di akhir setiap milestone dan perbaiki error sebelum lanjut.

1. **Fondasi**: rapikan struktur folder sesuai bagian 4 (tanpa `src/`), alias `@/*`, env, drizzle config, schema, migrasi, seed, auth + guard role, layout dashboard dan komponen UI dasar sesuai `design.md`.
2. **Fase A — Pengajuan & validasi**: Pengisian Formulir (termasuk loop tanggungan, tagihan UKT 25%, persetujuan paralel Kaprodi + Fakultas, pembayaran) lalu Validasi Formulir (tiga cek paralel, loop perbaikan), simpan biodata, ubah status Siakad menjadi cuti, notifikasi dan tanda tangan Pimpinan BAK, arsip digital PDF dan unduhan.
3. **Fase B & C — Masa cuti & pengaktifan**: timer, notifikasi cuti berakhir, pembayaran UKT, pemeriksaan berkas (loop), status aktif di Siakad, draft dan tanda tangan surat pengaktifan, PDF, penerimaan surat.
4. **SKS & KRS**: subproses Persetujuan SKS lengkap, lalu KRS dan status Selesai.
5. **Poles**: timeline dan stepper, notifikasi, halaman kosong/error, responsivitas, README.

Setelah selesai, tulis `README.md` berisi: cara install dan menjalankan (`npm install`, `npm run db:migrate`, `npm run db:seed`, `npm run dev`), akun demo per role, peta status ↔ task BPMN, daftar asumsi, dan skenario uji manual. Sediakan script `package.json`: `dev`, `build`, `start`, `lint`, `db:generate`, `db:migrate`, `db:seed`.

## 12. Definition of Done

- `npm run lint` dan `npm run build` lulus tanpa error.
- `db:migrate` dan `db:seed` berjalan dari database kosong.
- **Happy path** berjalan dari awal sampai akhir dengan akun demo: pengajuan → validasi → persetujuan → masa cuti → pengaktifan → SKS → KRS → Selesai.
- Ketiga **loop** terbukti jalan: tanggungan tidak valid → revisi; formulir tidak valid → perbaikan; berkas kurang → lengkapi.
- Persetujuan paralel Kaprodi dan Fakultas baru maju bila keduanya selesai.
- Setiap task BPMN yang disebut di bagian 5 punya padanan di kode dan muncul di timeline.
- Tidak ada folder `src/`; tidak ada berkas upload di `public/`; tidak ada secret di repo.
- Tampilan sesuai `design.md` di semua halaman.

## 13. Larangan

- Jangan membuat folder `src/`.
- Jangan mengubah `design.md` atau file BPMN.
- Jangan membuat data palsu hardcoded di UI; semua data dari database.
- Jangan menghapus atau melewati langkah BPMN agar "lebih mudah". Jika sebuah langkah disederhanakan (misalnya pembayaran), tetap pertahankan statusnya di alur dan catat sebagai asumsi.
- Jangan menambah fitur di luar alur BPMN kecuali yang diperlukan agar sistem bisa dijalankan (login, seed, admin).