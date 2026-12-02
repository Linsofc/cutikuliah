# REVISI 3 — Audit Final Role Admin/Pimpinan BAK, Perbaikan Dashboard, dan Penyelarasan Proses Utama BPMN

**Repository:** https://github.com/Linsofc/cutikuliah.git  
**Stack:** Next.js App Router, TypeScript, Drizzle ORM, SQLite (`better-sqlite3`).  
**Fokus utama:** memastikan akun **Pimpinan BAK** tidak mendapatkan fitur persetujuan milik **Kaprodi** atau **Fakultas**, memperjelas pemisahan dari **Admin Sistem**, dan memastikan seluruh implementasi mengikuti alur XML BPMN.

---

## 0. Instruksi kerja wajib

Kerjakan audit, perbaikan, pengujian, dan dokumentasi sampai tuntas. Jangan berhenti hanya dengan memberikan daftar temuan atau saran.

Sebelum mengubah kode:

1. Periksa `git status`, branch aktif, dan perubahan lokal. Pertahankan semua perubahan pengguna. Dilarang memakai reset, checkout paksa, clean, atau menghapus file/database lokal.
2. Baca secara utuh `AGENTS.md`, `design.md`, `README.md`, `REVISI1.md`, dan `REVISI2.md`.
3. Baca serta analisis XML keempat BPMN secara utuh, bukan hanya README atau ringkasan:
   - `docs/bpmn/Proses_Utama.bpmn`
   - `docs/bpmn/Proses_Pengisian_Formulir.bpmn`
   - `docs/bpmn/Proses_Pengecekan_Formulir.bpmn`
   - `docs/bpmn/Proses_Persetujuan_SKS.bpmn`
4. Telusuri implementasi aktual pada session/auth, role, seed, migrasi, dashboard, layout/sidebar, server actions, workflow policy, workflow engine, notifikasi, API dokumen, document access, PDF, dan smoke test.
5. Jadikan **XML BPMN sebagai sumber kebenaran tertinggi**. `REVISI3.md` ini merupakan arahan audit lanjutan. `REVISI1.md` dan `REVISI2.md` tetap menjadi referensi untuk pekerjaan yang belum selesai, tetapi jangan mengulang atau merusak perbaikan yang sudah benar.
6. Setiap temuan wajib dibuktikan dari kode atau reproduksi. Beri label `SUDAH SESUAI`, `CELAH`, atau `BUG`. Jangan mengubah bagian yang sudah sesuai hanya karena disebut dalam revisi sebelumnya.
7. Jangan mengubah file BPMN, `design.md`, maupun `AGENTS.md`. Jangan membuat folder `src/`. Jangan menyimpan file upload di `public/`. Hindari dependency baru jika tidak diperlukan.
8. Terapkan perubahan bertahap. Setelah setiap fase jalankan pemeriksaan TypeScript dan lint. Pada akhir pekerjaan jalankan seluruh pemeriksaan di bagian 8.

---

## 1. Koreksi aktor dan role — jangan sampai tertukar

### 1.1 Aktor yang benar

Pada `Proses_Utama.bpmn`, lane Universitas yang terlihat adalah:

- `Pimpinan BAK`
- `Sistem Siakad`
- `Sistem Cuti`

Tidak ada lane bernama `Admin BAK`. Role teknis `admin` juga bukan aktor bisnis yang mengerjakan task pada BPMN.

Gunakan pemetaan role aplikasi berikut secara konsisten:

| Role database/session | Label UI | Tanggung jawab |
|---|---|---|
| `pimpinan_bak` | **Pimpinan BAK** | Hanya dua task tanda tangan yang memang diberikan kepada Pimpinan BAK pada `Proses_Utama.bpmn`. |
| `admin` | **Admin Sistem** | Administrasi teknis/pemantauan dan utilitas pemulihan yang memang diperlukan. Bukan pengganti Pimpinan BAK, Kaprodi, Fakultas, atau Dosen Wali. |
| `kaprodi` | **Kaprodi** | Hanya cabang persetujuan Kaprodi pada subprocess Pengisian Formulir. |
| `fakultas` | **Fakultas** | Hanya cabang persetujuan Fakultas pada subprocess Pengisian Formulir. |
| `dosen_wali` | **Dosen Wali** | Review dan persetujuan SKS untuk mahasiswa bimbingannya. |
| `mahasiswa` | **Mahasiswa** | Mengisi dan mengirim pengajuan miliknya, melakukan pembayaran, unggah/unduh dokumen, mengurus SKS, serta mengisi KRS. |

**Jangan membuat role baru bernama `admin_bak`** dan jangan menjadikan `admin` sebagai alias `pimpinan_bak` tanpa bukti bahwa data akun memang salah. Jika istilah “Admin BAK” masih tampil di UI, periksa konteksnya dan ubah menjadi **Pimpinan BAK** hanya untuk akun dengan role `pimpinan_bak`.

### 1.2 Audit sumber role sampai ke akun yang login

Telusuri dan cocokkan seluruh jalur berikut:

- `Role` type pada `app/lib/auth/session.ts`.
- Nilai `users.role` di schema, data seed, migrasi, dan database yang digunakan.
- Proses login dan isi session/JWT.
- Pemetaan label role pada layout/sidebar/topbar.
- Filter dashboard, antrean, jumlah badge, notifikasi, dan kartu pengajuan.
- Policy server action dan workflow engine.

Akun demo harus tetap terpisah:

- `pimpinan@demo.id` harus menggunakan role `pimpinan_bak`.
- `admin@demo.id` harus menggunakan role `admin`.
- `kaprodi@demo.id` harus menggunakan role `kaprodi`.
- `fakultas@demo.id` harus menggunakan role `fakultas`.

Jangan mengubah role akun hanya berdasarkan nama akun. Buktikan melalui seed/schema/database. Bila ditemukan akun Pimpinan BAK tersimpan sebagai `admin`, perbaiki sumber data dan seed dengan migrasi yang aman serta dokumentasikan dampaknya. Jangan mengubah akun Admin Sistem yang sebenarnya menjadi Pimpinan BAK.

Tambahkan pemeriksaan diagnostik khusus development/test untuk memperlihatkan `userId`, `email`, dan `role` hasil session saat pengujian. Jangan pernah menampilkan token, secret, password hash, atau data sensitif ke UI produksi maupun log publik.

---

## 2. Hak dan tampilan Pimpinan BAK — prioritas tertinggi

### 2.1 Dua aksi yang diperbolehkan

Berdasarkan `Proses_Utama.bpmn`, Pimpinan BAK hanya memiliki dua task bisnis berikut:

1. **`Menyetujui dan tanda tangan digital`** — hanya pada status `MENUNGGU_TTD_PIMPINAN`.
2. **`Menandatangani Surat Pengaktifan secara digital`** — hanya pada status `MENUNGGU_TTD_SURAT_PENGAKTIFAN`.

Tombol harus kontekstual:

- Status `MENUNGGU_TTD_PIMPINAN`: tampilkan **Setujui & Tanda Tangani**.
- Status `MENUNGGU_TTD_SURAT_PENGAKTIFAN`: tampilkan **Tandatangani Surat Pengaktifan**.
- Status selain kedua status tersebut: tidak boleh ada tombol aksi bisnis Pimpinan BAK.

Pimpinan BAK boleh melihat dokumen dan riwayat yang relevan untuk melakukan tanda tangan. Akses baca dokumen tidak boleh otomatis memberikan kewenangan untuk mengubah keputusan role lain.

### 2.2 Fitur yang wajib tidak muncul untuk Pimpinan BAK

Pastikan tidak ada fitur berikut pada dashboard, kartu, detail pengajuan, menu, notifikasi aksi, maupun endpoint:

- Antrean atau panel persetujuan Kaprodi.
- Antrean atau panel persetujuan Fakultas.
- Tombol/form `approveKaprodi` atau `approveFakultas`.
- Pilihan keputusan generik `Setujui`/`Tolak` untuk cabang Kaprodi/Fakultas.
- Kolom/input catatan review milik Kaprodi/Fakultas.
- Informasi cabang persetujuan yang ditampilkan seolah-olah Pimpinan BAK adalah pengambil keputusan cabang tersebut.
- Aksi pemeriksaan atau pengubahan status bebas tanggungan.
- Form pemeriksaan manual semester, lama cuti, atau alasan cuti.
- Aksi review/persetujuan nominal SKS milik Dosen Wali.
- Form pengisian KRS milik Mahasiswa.
- Tombol simulasi timer atau pemulihan otomatisasi milik Admin Sistem.

Jangan sekadar menyembunyikan tombol. Data antrean dan `availableActions` juga harus sesuai role. Bila kartu pengajuan digunakan bersama, hanya komponen presentasi umum yang boleh dipakai ulang; panel aksi, ringkasan, label, dan antreannya wajib spesifik untuk role.

### 2.3 Hak Kaprodi dan Fakultas tetap terpisah

- Kaprodi hanya memproses cabang Kaprodi pada mahasiswa dari program studi yang menjadi cakupannya.
- Fakultas hanya memproses cabang Fakultas pada mahasiswa dari fakultas yang menjadi cakupannya.
- Aksi Kaprodi tidak boleh mengubah keputusan Fakultas, dan sebaliknya.
- Kedua cabang berjalan paralel sesuai XML. Pembayaran UKT 25% baru dapat dilakukan setelah kedua cabang selesai.
- Keduanya tidak boleh melakukan tanda tangan Pimpinan BAK maupun review SKS Dosen Wali.
- Jangan menambahkan keputusan `Tolak` atau jalur penolakan manual apabila sequence flow XML tidak memilikinya.

### 2.4 Hak Admin Sistem

Role `admin` bukan role Pimpinan BAK dan bukan aktor task bisnis BPMN.

- Admin Sistem tidak boleh menjalankan `approveKaprodi`, `approveFakultas`, `signLeave`, `signReturn`, atau `approveSks`.
- Admin Sistem boleh memiliki pemantauan seluruh pengajuan dan utilitas teknis terbatas bila memang dibutuhkan, misalnya simulasi timer khusus pengujian atau pemulihan job yang gagal.
- Utilitas teknis harus diberi label **Administrasi Teknis** atau **Pemulihan Sistem**, bukan ditampilkan sebagai task workflow.
- Semua pemanggilan utilitas harus diverifikasi server-side dan tidak boleh mencatat Admin sebagai pelaku task yang menurut BPMN dilakukan Sistem Cuti/Sistem Siakad.
- Jangan tampilkan fitur Admin Sistem pada dashboard Pimpinan BAK.

---

## 3. Audit dan perbaiki dashboard yang benar-benar masih bermasalah

Periksa secara khusus:

- `app/(dashboard)/layout.tsx`
- `app/(dashboard)/dashboard/page.tsx`
- `app/lib/auth/workflow-policy.ts`
- seluruh komponen pada `app/components/workflow/`
- `app/lib/actions.ts`

Pada versi repository yang diaudit, pemisahan role di `workflow-policy.ts` dan label `Pimpinan BAK`/`Admin Sistem` pada layout sudah terlihat terpisah. Jangan menimpa bagian tersebut tanpa bukti bahwa versi lokal yang sedang dikerjakan berbeda. Namun, pastikan perilaku aktual saat login benar-benar sama dengan policy.

Perbaikan/pengecekan wajib:

1. Dashboard Pimpinan BAK hanya mengambil antrean dua status tanda tangan. Jangan mengambil semua pengajuan lalu hanya menyembunyikan tombolnya.
2. Dashboard Kaprodi/Fakultas hanya mengambil status persetujuan yang relevan dan sudah difilter berdasarkan cakupan prodi/fakultas.
3. Dashboard Admin Sistem dapat memantau seluruh pengajuan jika kebijakan ini dipertahankan, tetapi tidak memiliki tombol keputusan bisnis.
4. Jangan tampilkan ringkasan generik yang salah untuk petugas. Contohnya, kartu **Status saat ini** yang mengambil data `own` milik Mahasiswa tidak boleh selalu menampilkan `Belum ada` kepada Pimpinan BAK/Kaprodi/Fakultas/Dosen Wali. Buat ringkasan sesuai role:
   - Pimpinan BAK: jumlah menunggu tanda tangan cuti dan jumlah menunggu tanda tangan surat pengaktifan.
   - Kaprodi: jumlah cabang persetujuan Kaprodi yang menunggu.
   - Fakultas: jumlah cabang persetujuan Fakultas yang menunggu.
   - Dosen Wali: jumlah review SKS yang menunggu.
   - Admin Sistem: jumlah pengajuan yang dipantau dan informasi utilitas teknis.
5. Periksa topbar, sidebar, heading, empty state, badge, notifikasi, detail kartu, dan timeline. Tidak boleh ada label “Admin BAK” untuk role teknis `admin` atau label “Kaprodi/Fakultas” pada panel aksi Pimpinan BAK.
6. Riwayat cabang persetujuan Kaprodi/Fakultas boleh ditampilkan sebagai informasi baca-saja hanya jika memang relevan, tetapi jangan menampilkan form/tombol keputusan kepada Pimpinan BAK.
7. Pastikan link notifikasi Pimpinan BAK langsung menuju pengajuan yang membutuhkan tanda tangan, bukan ke antrean persetujuan Kaprodi/Fakultas.

---

## 4. Otorisasi server-side harus menjadi satu sumber kebenaran

Audit `workflow-policy.ts`, `engine.ts`, seluruh server action, dan route API. Pertahankan satu policy terpusat untuk role, action, status, serta cakupan data.

Matriks minimal yang harus diuji:

| Role | Aksi yang diizinkan | Aksi yang wajib ditolak |
|---|---|---|
| `pimpinan_bak` | `signLeave` pada `MENUNGGU_TTD_PIMPINAN`; `signReturn` pada `MENUNGGU_TTD_SURAT_PENGAKTIFAN` | `approveKaprodi`, `approveFakultas`, `approveSks`, pembayaran, unggah dokumen mahasiswa, KRS, utilitas Admin, dan semua aksi pada status yang salah |
| `admin` | Utilitas teknis yang ditentukan secara eksplisit | Semua keputusan/persetujuan/tanda tangan bisnis dan perubahan status melalui aksi role lain |
| `kaprodi` | `approveKaprodi` untuk mahasiswa dalam cakupan prodi pada status yang benar | `approveFakultas`, `signLeave`, `signReturn`, `approveSks`, dan data di luar prodi |
| `fakultas` | `approveFakultas` untuk mahasiswa dalam cakupan fakultas pada status yang benar | `approveKaprodi`, `signLeave`, `signReturn`, `approveSks`, dan data di luar fakultas |
| `dosen_wali` | `approveSks` untuk mahasiswa bimbingannya pada status review SKS | Semua tanda tangan BAK, persetujuan Kaprodi/Fakultas, dan mahasiswa di luar bimbingan |
| `mahasiswa` | Aksi pengajuan dan pengaktifan miliknya, pembayaran, unggah/unduh dokumen, pengajuan SKS, KRS | Mengubah flag bebas tanggungan, memproses pengajuan orang lain, serta seluruh aksi petugas |

Ketentuan teknis:

- Server action harus mengambil role dari session yang sudah diverifikasi, bukan dari input `FormData`, parameter URL, atau state client.
- Validasi role saja tidak cukup: status pengajuan dan cakupan mahasiswa juga harus diverifikasi di server.
- Pemanggilan langsung ke server action dengan payload palsu harus ditolak dan tidak boleh mengubah database.
- Pimpinan BAK tidak boleh dapat menjalankan aksi Kaprodi/Fakultas meskipun mengirim nama action secara manual.
- Admin Sistem tidak boleh dapat mengeksekusi aksi tanda tangan dengan memalsukan parameter action.
- Pastikan `transisi()` dan semua wrapper workflow menggunakan policy yang sama; jangan ada jalur alternatif yang melewati policy.
- Kesalahan otorisasi harus menghasilkan respons/pesan aman dan tidak membocorkan stack trace kepada pengguna.

---

## 5. Cocokkan ulang Proses Utama BPMN dari awal sampai akhir

Jangan hanya memeriksa nama status. Baca `sequenceFlow`, `lane`, `callActivity`, gateway, event, dan data store pada XML. Setiap task wajib memiliki implementasi, aktor, urutan, efek data, dan kondisi transisi yang benar.

Urutan besar `Proses_Utama.bpmn` yang harus terwakili:

1. Start event **Periode Pengajuan Cuti dibuka**.
2. Mahasiswa melakukan **Mengakses link formulir online** dan menyelesaikan subprocess Pengisian Formulir.
3. Mahasiswa melakukan task pengiriman formulir online sesuai nama persis pada XML.
4. Sistem Cuti menjalankan call activity **Validasi formulir otomatis**.
5. Gateway **Apakah Valid?**:
   - Tidak valid: Sistem Cuti mengirim notifikasi perbaikan; Mahasiswa memperbaiki formulir dan kembali ke alur yang ditunjukkan sequence flow.
   - Valid: proses berlanjut ke penyimpanan biodata.
6. Sistem Cuti melakukan **Menyimpan biodata ke database**.
7. Sistem Siakad melakukan **Mengubah status secara otomatis di siakad**.
8. Sistem Cuti mengirim notifikasi kepada Pimpinan BAK.
9. Pimpinan BAK melakukan **Menyetujui dan tanda tangan digital**.
10. Sistem Cuti melakukan **Mengarsip formulir menjadi arsip digital**.
11. Mahasiswa melakukan **Mengunduh arsip digital**. Pengunduhan ini terkait dimulainya masa cuti sesuai implementasi timer.
12. Mahasiswa menjalani satu-satunya timer proses, **Menjalani Masa cuti**, hingga task/event **Masa cuti selesai**.
13. Sistem Cuti mengirim **Mengirim Notifikasi cuti berakhir**.
14. Mahasiswa melakukan **Membayar UKT** untuk pengaktifan kembali.
15. Sistem Cuti melakukan **Memeriksa Berkas dari database** dan mengevaluasi gateway **apakah Berkas lengkap?**.
16. Jika belum lengkap, Sistem Cuti mengirim notifikasi berkas kurang; Mahasiswa melakukan **Melengkapi berkas** dan **Mengirim Berkas**; alur kembali ke pemeriksaan berkas. Tidak boleh meminta pembayaran ulang pada loop ini.
17. Jika lengkap, Sistem Siakad melakukan **Mengubah status menjadi aktif**.
18. Sistem Cuti melakukan **Menerbitkan Draft Surat Pengaktifan Digital** dan **Mengirim Notifikasi Persetujuan**.
19. Pimpinan BAK melakukan **Menandatangani Surat Pengaktifan secara digital**.
20. Sistem Cuti melakukan **Mengirim Surat Pengaktifan Digital (PDF) & Notifikasi**.
21. Mahasiswa melakukan **Menerima Surat Pengaktifan Kembali**, mengurus subprocess Persetujuan SKS, kemudian **Mengisi KRS secara online** hingga end event **Selesai**.

**Penting:** urutan dan ejaan task pada poin di atas harus diverifikasi terhadap XML aktual. Jika terdapat kapitalisasi, ejaan, atau typo pada atribut `name` di XML, jangan mengedit BPMN dan jangan diam-diam menormalkan nama event. Simpan pemetaan `BPMN element ID` → nama persis XML → fungsi implementasi agar perbedaan mudah diaudit.

### 5.1 Batas tugas per lane pada Proses Utama

- Pimpinan BAK hanya melakukan dua task tanda tangan yang disebut di bagian 2.1.
- Sistem Siakad mengerjakan perubahan status cuti dan status aktif.
- Sistem Cuti mengerjakan validasi otomatis, penyimpanan data, notifikasi, pemeriksaan berkas, pembuatan draft/PDF, pengarsipan, dan otomasi sistem yang sesuai XML.
- Mahasiswa melakukan pengisian/pengiriman, pembayaran, pengunduhan, melengkapi berkas, penerimaan surat, dan KRS.
- Role `admin` tidak boleh dimasukkan sebagai aktor pada task bisnis di atas.

Jangan memindahkan pekerjaan Sistem Cuti/Sistem Siakad kepada Admin atau Pimpinan BAK hanya karena pekerjaan tersebut membutuhkan tombol bantuan/pemulihan.

### 5.2 Task unduh dan penerimaan surat

Periksa `app/api/files/[id]/route.ts` serta `app/lib/workflow/masa-cuti.ts`:

- Preview inline tidak boleh dianggap sebagai unduhan oleh Mahasiswa.
- Hanya unduhan nyata oleh Mahasiswa pemilik pengajuan yang boleh mencatat **Mengunduh arsip digital** dan memulai timer masa cuti.
- Hanya unduhan nyata surat pengaktifan oleh Mahasiswa pemilik yang boleh mencatat **Menerima Surat Pengaktifan Kembali**.
- Event unduhan harus idempotent; refresh atau unduhan berulang tidak boleh menggandakan event proses.
- Pengguna petugas yang melihat/pratinjau dokumen tidak boleh memicu event Mahasiswa.
- Pastikan pengunduhan tidak bisa memulai timer apabila arsip belum tersedia, pengajuan bukan milik pengguna, atau status belum tepat.

---

## 6. Bug lanjutan yang perlu dibuktikan dan diselesaikan

### 6.1 Efek samping timer saat render dashboard

Pada kode yang diaudit, `app/(dashboard)/dashboard/page.tsx` memanggil `prosesMasaCutiBerakhir()` langsung di dalam fungsi render Dashboard.

- Hilangkan mutasi database dari proses render halaman.
- Jalankan timer melalui mekanisme server yang tepat, misalnya endpoint tick terproteksi atau pemicu server terkontrol yang sudah tersedia.
- Jangan menjalankan pemrosesan timer dari helper autentikasi atau setiap kali halaman dashboard dirender.
- Pastikan timer hanya memproses pengajuan yang benar-benar sudah melewati `tanggalAkhirCuti`.
- Pastikan timer baru dimulai sesuai task pengunduhan arsip digital, bukan pada saat tanda tangan saja atau saat preview.
- Pemanggilan ulang harus idempotent dan tidak menggandakan status, event, tagihan, maupun notifikasi.

### 6.2 Pemulihan otomatisasi Admin Sistem

Audit `pulihkanOtomatisasiAction` di `app/lib/actions.ts` dan seluruh operasi yang dipanggilnya.

Pada kode yang diaudit, cabang status `MENUNGGU_TTD_PIMPINAN` perlu diperiksa karena pemulihan diarahkan ke pembuatan `surat_pengajuan`, padahal task pengajuan tersebut seharusnya sudah terjadi sebelum tahap tanda tangan Pimpinan BAK. Jangan menganggap tindakan tersebut benar tanpa menelusuri urutan event dan kondisi kegagalannya.

- Petakan tiap status yang dapat dipulihkan ke job Sistem Cuti yang benar-benar belum selesai.
- Jangan menjalankan ulang task bisnis yang telah berhasil.
- Jangan membuat PDF, event, atau notifikasi duplikat.
- Jangan mengubah status bisnis hanya karena Admin menekan tombol pemulihan.
- Retry hanya menjalankan pekerjaan teknis yang gagal, dengan idempotency key/penanda yang sesuai.
- Jika tidak ada job tertunda pada status tertentu, jangan tampilkan tombol pemulihan pada kartu tersebut.
- Pimpinan BAK tidak boleh melihat atau menggunakan tombol pemulihan Admin.

### 6.3 Status dan ringkasan dashboard per role

Periksa seluruh penggunaan variabel data mahasiswa seperti `own` agar tidak dipakai untuk ringkasan petugas. Dashboard petugas harus menampilkan informasi yang relevan dengan tugas role-nya, bukan status pengajuan milik Mahasiswa yang kosong.

### 6.4 Konsistensi event, currentStep, dan status

- Setiap process event harus merujuk ke task yang benar-benar ada pada XML BPMN.
- Aktor event harus sesuai lane, termasuk `Sistem Cuti`, `Sistem Siakad`, `Mahasiswa`, `Pimpinan BAK`, `Kaprodi`, `Fakultas`, dan `Prodi/dosen wali` sesuai BPMN.
- Hindari event ganda, salah urutan, event yang tercatat sebelum aksi terjadi, dan task yang dicatat dengan aktor Admin.
- `currentStep`, status database, stepper, badge, notifikasi, dan timeline harus konsisten.
- Event yang hanya merupakan pekerjaan internal retry tidak boleh disamarkan sebagai task BPMN baru.

### 6.5 Transaksi dan kegagalan parsial

Audit khusus alur berikut:

- pembayaran UKT 25% → pembuatan Surat Pengajuan → pengiriman formulir → validasi otomatis;
- validasi lolos → snapshot biodata → perubahan status Siakad → notifikasi Pimpinan BAK;
- tanda tangan cuti → pembuatan arsip digital;
- unduhan arsip → mulai timer;
- timer selesai → status cuti berakhir → tagihan UKT aktif kembali → notifikasi mahasiswa;
- pembayaran dan pemeriksaan berkas → status aktif Siakad → draft surat pengaktifan → notifikasi persetujuan;
- tanda tangan surat pengaktifan → PDF final → notifikasi mahasiswa;
- pengajuan SKS → review Dosen Wali → penetapan SKS di Siakad → notifikasi SKS → KRS.

Status tidak boleh terlanjur berpindah apabila langkah wajib sesudahnya gagal tanpa mekanisme pemulihan yang aman. Operasi PDF/notifikasi wajib idempotent. Periksa penggunaan transaksi SQLite agar tidak terjadi transaksi yang bersarang atau efek samping eksternal yang tidak dapat dipulihkan.

---

## 7. Pengujian wajib — jangan hanya menguji fungsi policy

Tambahkan atau perbarui automated test dan `scripts/smoke-workflow.ts`. Gunakan database sementara/test. Jangan pernah menjalankan `db:fresh` pada database lokal yang berisi data pengguna.

### 7.1 Pengujian role dan UI

Login dan verifikasi tampilan aktual dengan akun demo:

1. `pimpinan@demo.id`: label **Pimpinan BAK**; hanya antrean tanda tangan cuti dan tanda tangan surat pengaktifan; tidak ada panel/kolom/tombol persetujuan Kaprodi atau Fakultas; tidak ada tombol Admin Sistem.
2. `admin@demo.id`: label **Admin Sistem**; pemantauan teknis sesuai kebijakan; tidak ada tombol persetujuan Kaprodi/Fakultas, tanda tangan Pimpinan BAK, atau persetujuan SKS.
3. `kaprodi@demo.id`: hanya persetujuan cabang Kaprodi untuk mahasiswa program studi yang sesuai.
4. `fakultas@demo.id`: hanya persetujuan cabang Fakultas untuk mahasiswa fakultas yang sesuai.
5. `dosenwali@demo.id`: hanya review SKS mahasiswa bimbingannya.
6. Akun petugas dari prodi/fakultas lain dan Dosen Wali non-pembimbing: tidak boleh melihat atau memproses pengajuan di luar cakupan.

Buat test render/component atau test integrasi halaman yang memeriksa bahwa untuk role `pimpinan_bak`:

- tidak ada input/form `approveKaprodi` maupun `approveFakultas`;
- tidak ada tombol/teks aksi `Setujui pengajuan` yang berasal dari cabang Kaprodi/Fakultas;
- tidak ada panel status cabang seolah Pimpinan BAK adalah reviewer cabang;
- hanya tombol tanda tangan yang sesuai dengan status kartu;
- ketika status bukan dua status tanda tangan, tidak ada aksi bisnis.

### 7.2 Pengujian negatif server-side

Panggil server action/workflow secara langsung menggunakan session role yang salah. Minimal uji:

- Pimpinan BAK memanggil `approveKaprodi` dan `approveFakultas`.
- Admin Sistem memanggil `approveKaprodi`, `approveFakultas`, `signLeave`, `signReturn`, dan `approveSks`.
- Kaprodi memanggil aksi Fakultas dan tanda tangan BAK.
- Fakultas memanggil aksi Kaprodi dan tanda tangan BAK.
- Dosen Wali memanggil tanda tangan BAK atau persetujuan cabang K/F.
- Petugas mencoba memproses pengajuan di luar cakupan.
- Mahasiswa mencoba memproses pengajuan milik mahasiswa lain atau mengubah flag bebas tanggungan.

Setiap percobaan harus ditolak tanpa perubahan database, tanpa event, dan tanpa notifikasi palsu.

### 7.3 Pengujian alur BPMN

Minimal skenario:

1. Happy path lengkap dari Pengisian Formulir hingga KRS dan `SELESAI`.
2. Loop tanggungan belum lunas dan pengecekan ulang setelah data sumber diperbarui.
3. Loop validasi formulir untuk masing-masing dari tiga pemeriksaan.
4. Persetujuan paralel Kaprodi dan Fakultas: tidak dapat lanjut sebelum kedua cabang selesai.
5. Pimpinan BAK hanya dapat tanda tangan pada dua status yang tepat.
6. Arsip digital: preview tidak memulai timer; unduhan Mahasiswa pemilik memulai timer tepat satu kali.
7. Timer: hanya pengajuan yang sudah jatuh tempo diproses; pengajuan lain tidak berubah.
8. Loop berkas pengaktifan: tidak meminta pembayaran ulang.
9. Surat pengaktifan: Pimpinan BAK menandatangani; PDF dan notifikasi tersedia; event penerimaan dicatat saat Mahasiswa benar-benar mengunduh surat.
10. SKS dan KRS: hanya Dosen Wali yang tepat bisa review; KRS hanya dapat dikirim setelah SKS ditetapkan.
11. Retry otomatisasi: retry tidak menggandakan dokumen, event, tagihan, atau notifikasi.
12. Semua transisi ilegal dan role yang salah ditolak.

### 7.4 Uji urutan event terhadap XML

Buat pemeriksaan yang membandingkan daftar `processEvents` dari smoke test dengan daftar task/event pada keempat XML. Untuk setiap event, verifikasi:

- file BPMN asal;
- nama persis sesuai atribut XML;
- lane/aktor yang benar;
- urutan terhadap task sebelumnya/berikutnya;
- status awal/akhir;
- jumlah kemunculan yang diharapkan.

Jangan hanya memeriksa bahwa event ada. Pastikan event tidak tercatat dua kali dan tidak melompati gateway/sequence flow.

---

## 8. Dokumentasi dan pemeriksaan akhir

### 8.1 Dokumentasi

Buat/perbarui `docs/AUDIT.md` dengan pemetaan seluruh BPMN ke implementasi. Minimal gunakan kolom:

| File BPMN | Element ID | Lane/aktor | Nama persis XML | Implementasi file/fungsi | Status awal | Perbaikan | Status akhir |
|---|---|---|---|---|---|---|---|

Jangan hanya mencantumkan bug; petakan semua task, call activity, gateway, event, timer, dan data store yang relevan.

Perbarui `README.md` jika diperlukan agar pemisahan role mudah dipahami, khususnya:

- Pimpinan BAK (`pimpinan_bak`) hanya melakukan dua tanda tangan pada Proses Utama;
- Kaprodi dan Fakultas adalah dua cabang persetujuan paralel pada Pengisian Formulir;
- Dosen Wali menangani persetujuan SKS;
- Sistem Cuti dan Sistem Siakad menjalankan pekerjaan otomatis;
- Admin (`admin`) adalah Admin Sistem di luar lane BPMN.

Jangan menambahkan asumsi bisnis baru jika BPMN sudah menjelaskan alurnya. Asumsi teknis yang memang tidak dijelaskan BPMN harus ditandai `ASSUMPTION` dan didokumentasikan.

### 8.2 Perintah pemeriksaan akhir

Jalankan semuanya dan laporkan hasil sebenarnya:

```bash
npx tsc --noEmit
npm run lint
npm run build
npm run db:fresh
npm run db:smoke
```

`db:fresh` wajib diarahkan ke database sementara/test. Jika perintah gagal karena masalah lingkungan, jelaskan penyebab dan jangan mengklaim berhasil. Jika ada test browser/E2E yang tidak dapat dijalankan, sebutkan dengan jelas.

Pastikan sebelum selesai:

- Tidak ada perubahan pada file BPMN, `design.md`, atau `AGENTS.md`.
- Tidak ada `.env.local`, secret, database lokal, atau file upload masuk Git.
- Tidak ada folder `src/` dibuat.
- Migrasi aman untuk database lama dan seed idempotent.
- Tidak ada tombol Kaprodi/Fakultas di dashboard Pimpinan BAK.
- Tidak ada keputusan bisnis yang dapat dilakukan Admin Sistem.
- Tidak ada task bisnis BPMN yang dicatat dengan aktor Admin.
- Tidak ada task, lane, timer, gateway, atau status bisnis baru yang tidak didukung XML.

---

## 9. Format laporan akhir Codex

Setelah seluruh pekerjaan selesai, berikan laporan terstruktur:

1. **Temuan yang terbukti:** masalah yang benar-benar ditemukan beserta file, fungsi, dan bukti.
2. **Pemisahan role:** perbedaan Pimpinan BAK, Admin Sistem, Kaprodi, Fakultas, Dosen Wali, dan Mahasiswa.
3. **Perubahan UI:** halaman, menu, antrean, kartu, ringkasan, dan tombol yang diperbaiki.
4. **Perubahan server-side:** policy, server action, workflow, API, dan pengujian penolakan akses.
5. **Penyelarasan BPMN:** daftar task/event yang disesuaikan dan bukti urutannya.
6. **Perubahan database:** migrasi, schema, seed, dan kompatibilitas data lama jika ada.
7. **Hasil pengujian:** hasil nyata TypeScript, lint, build, db:fresh, db:smoke, test role, dan test UI.
8. **Sisa masalah:** bagian yang belum selesai, alasan, dampak, serta tindakan lanjutan.
9. **Dokumentasi:** status `docs/AUDIT.md` dan `README.md`.

**Kriteria keberhasilan utama:** akun `pimpinan@demo.id` tampil sebagai **Pimpinan BAK** dan hanya memiliki dua pekerjaan tanda tangan sesuai `Proses_Utama.bpmn`. Akun `admin@demo.id` tampil sebagai **Admin Sistem** dan tidak dapat mengambil alih keputusan bisnis. Kaprodi dan Fakultas tetap memiliki persetujuan paralel masing-masing. Seluruh UI, server action, otorisasi, status, event, dokumen, notifikasi, dan timer harus konsisten dengan alur BPMN.
