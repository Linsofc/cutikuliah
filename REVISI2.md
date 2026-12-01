# REVISI 2 — Audit Hak Akses, Pemisahan Role, dan Penyelarasan Workflow dengan BPMN

**Repository:** https://github.com/Linsofc/cutikuliah.git  
**Stack yang terdeteksi:** Next.js App Router, TypeScript, Drizzle ORM, SQLite (`better-sqlite3`).  
**Tujuan utama:** memperbaiki bug yang masih tersisa setelah revisi pertama, terutama pemisahan role **Pimpinan BAK** dari **Kaprodi** dan **Fakultas**, serta memastikan implementasi aplikasi mengikuti alur BPMN secara konsisten dari awal sampai selesai.

---

## 0. Instruksi kerja dan prioritas acuan

Kerjakan sampai selesai tanpa meminta konfirmasi. Jangan hanya membuat daftar saran; audit, buktikan, perbaiki, uji, dan dokumentasikan hasilnya.

Sebelum mengubah kode:

1. Periksa `git status` dan pertahankan seluruh perubahan lokal yang sudah ada. Jangan melakukan reset, checkout paksa, atau menghapus perubahan pengguna.
2. Baca `AGENTS.md`, `design.md`, `README.md`, dan `REVISI1.md` secara utuh.
3. Baca serta analisis XML keempat BPMN berikut secara utuh:
   - `docs/bpmn/Proses_Utama.bpmn`
   - `docs/bpmn/Proses_Pengisian_Formulir.bpmn`
   - `docs/bpmn/Proses_Pengecekan_Formulir.bpmn`
   - `docs/bpmn/Proses_Persetujuan_SKS.bpmn`
4. Telusuri seluruh implementasi terkait: session/auth, role, middleware bila ada, server actions, dashboard, sidebar/navigation, komponen kartu pengajuan, komponen aksi workflow, notifikasi, document access, workflow engine, PDF, database schema, migrasi, seed, dan smoke test.

**Urutan prioritas kebenaran:**

1. XML BPMN adalah sumber kebenaran utama untuk aktor, lane, task, gateway, event, urutan, dan alur proses.
2. Instruksi dalam `REVISI2.md` ini menjelaskan koreksi yang wajib dilakukan agar kode kembali sesuai BPMN.
3. `REVISI1.md`, README, komentar kode, dan implementasi lama hanya menjadi referensi pendukung. Jika bertentangan dengan BPMN atau instruksi revisi kedua ini, ikuti BPMN dan revisi kedua.

**PENTING — koreksi terhadap REVISI1:** `REVISI1.md` sebelumnya meminta agar opsi penolakan Kaprodi/Fakultas dipertahankan sebagai asumsi. Namun, karena target sekarang adalah kesesuaian ketat dengan BPMN, jangan mempertahankan perilaku tambahan tersebut apabila XML memang tidak memiliki jalur penolakan. Pada BPMN `Proses_Pengisian_Formulir.bpmn`, kedua task persetujuan berjalan paralel lalu bergabung; tidak ada alur `Tolak` yang mengarah ke loop perbaikan. Hapus perluasan penolakan tersebut dari UI dan workflow. Loop perbaikan formulir hanya berjalan melalui hasil validasi Sistem Cuti sebagaimana dimodelkan BPMN.

Jangan mengubah file BPMN maupun `design.md`. Jangan membuat folder `src/`. Semua UI baru atau yang diperbaiki harus mengikuti `design.md` dan sistem style yang sudah ada. Hindari penambahan dependency kecuali benar-benar diperlukan.

---

## 1. Masalah prioritas: role Pimpinan BAK tidak boleh disamakan dengan Kaprodi/Fakultas

Ini adalah fokus utama revisi kedua. Audit seluruh halaman, menu, komponen, daftar antrean, tombol, server action, fungsi workflow, dan otorisasi API. Jangan hanya memperbaiki tampilan tombol; pembatasan wajib berlaku di sisi server.

### 1.1 Bedakan tiga role yang sering tertukar

Gunakan role yang sudah ada dan jangan menciptakan role baru tanpa dasar BPMN:

- `pimpinan_bak` = **Pimpinan BAK**. Jika UI saat ini menampilkan label “Admin BAK”, ubah label tampilannya menjadi **Pimpinan BAK** agar tidak rancu dengan role teknis `admin`.
- `admin` = **Admin Sistem Cuti / administrator teknis**. Role ini bukan lane atau aktor bisnis yang digambarkan pada keempat BPMN.
- `kaprodi` dan `fakultas` = dua aktor berbeda pada subprocess **Pengisian Formulir**.

Jangan menyatukan `pimpinan_bak` dan `admin`. Jangan memberikan kewenangan `kaprodi` atau `fakultas` kepada `pimpinan_bak` hanya karena ketiganya merupakan petugas universitas.

### 1.2 Hak akses Pimpinan BAK berdasarkan BPMN

Pada `Proses_Utama.bpmn`, lane Pimpinan BAK hanya memiliki dua pekerjaan berikut:

1. **Menyetujui dan tanda tangan digital** — hanya ketika pengajuan berada pada tahap menunggu tanda tangan cuti (`MENUNGGU_TTD_PIMPINAN`).
2. **Menandatangani Surat Pengaktifan secara digital** — hanya ketika dokumen pengaktifan sudah lengkap dan pengajuan menunggu tanda tangan surat pengaktifan (`MENUNGGU_TTD_SURAT_PENGAKTIFAN`).

Karena itu, dashboard Pimpinan BAK wajib memiliki antrean dan panel aksi khusus untuk dua tahap tanda tangan tersebut. Riwayat pengajuan yang sudah pernah diproses boleh ditampilkan sebagai informasi baca-saja sesuai kebijakan akses dokumen, tetapi jangan menampilkan aksi milik role lain.

**Pimpinan BAK tidak boleh memiliki fitur berikut:**

- Antrean persetujuan formulir milik Kaprodi.
- Antrean persetujuan formulir milik Fakultas.
- Tombol atau form `approveKaprodi` maupun `approveFakultas`.
- Tombol `Tolak` untuk cabang persetujuan Kaprodi/Fakultas.
- Pemeriksaan status bebas tanggungan atau pengubahan data tanggungan mahasiswa.
- Tiga pemeriksaan otomatis formulir (semester, lama cuti, dan alasan cuti) sebagai aksi manual petugas.
- Persetujuan atau review nominal SKS milik Prodi/Dosen Wali.
- Pengisian KRS milik mahasiswa.
- Tombol simulasi timer yang merupakan utilitas pengujian Admin.

Untuk Pimpinan BAK, tampilkan tombol sesuai konteks:

- Tahap cuti: **Setujui & Tanda Tangani**.
- Tahap pengaktifan kembali: **Tandatangani Surat Pengaktifan**.

Jangan tampilkan pilihan keputusan `disetujui/ditolak` generik pada semua role. Task Pimpinan BAK adalah tanda tangan sesuai BPMN, bukan mengambil alih dua cabang persetujuan Kaprodi/Fakultas. Jangan menambahkan jalur penolakan Pimpinan BAK karena tidak dimodelkan pada BPMN.

Notifikasi untuk Pimpinan BAK hanya dikirim ketika Sistem Cuti mencapai tahap yang memang membutuhkan tanda tangan, yaitu setelah validasi formulir lolos dan ketika draft surat pengaktifan siap ditandatangani. Jangan kirim notifikasi antrean persetujuan formulir kepada Pimpinan BAK.

### 1.3 Hak akses Kaprodi dan Fakultas

Pada `Proses_Pengisian_Formulir.bpmn`, lane Kaprodi dan Fakultas masing-masing memiliki task **Mengecek dan menyetujui pengajuan cuti**. Kedua task ini berjalan paralel dan harus menyelesaikan cabangnya masing-masing sebelum proses bergabung.

Ketentuan:

- Kaprodi hanya melihat dan memproses pengajuan mahasiswa dari program studi yang ditugaskan kepadanya.
- Fakultas hanya melihat dan memproses pengajuan mahasiswa dari fakultas yang menjadi cakupannya.
- Keputusan Kaprodi tidak boleh mengisi atau menggantikan keputusan Fakultas, begitu juga sebaliknya.
- Setelah satu cabang selesai, sembunyikan form/tombol aksi cabang tersebut dan tampilkan hasilnya sebagai informasi baca-saja.
- Mahasiswa baru dapat melanjutkan ke pembayaran UKT 25% setelah kedua cabang persetujuan selesai sesuai alur BPMN.
- Kaprodi dan Fakultas tidak boleh melihat tombol tanda tangan Pimpinan BAK atau tombol review SKS Dosen Wali.
- Pertahankan cakupan program studi/fakultas di UI, query database, notifikasi, server action, dan pemeriksaan akses dokumen. Jangan hanya menyaring data di frontend.

**Tidak boleh ada aksi `Tolak` untuk Kaprodi/Fakultas jika XML BPMN tidak memuat alur tersebut.** Jangan membuat status `PERLU_PERBAIKAN_FORMULIR` akibat penolakan manual. Status/perbaikan formulir tersebut hanya boleh muncul dari proses validasi otomatis Sistem Cuti yang memang memiliki jalur tidak valid pada BPMN.

### 1.4 Hak akses Dosen Wali

Pada `Proses_Persetujuan_SKS.bpmn`, lane yang digunakan adalah **Prodi/dosen wali** dan **Sistem Cuti**. Dosen Wali bertugas melakukan review serta memberi persetujuan SKS untuk mahasiswa bimbingannya.

- Dosen Wali hanya dapat melihat pengajuan mahasiswa yang `dosenWaliId`-nya sesuai dengan akun login.
- Dosen Wali dapat melihat berkas KTM dan berkas pendukung SKS yang diperlukan sebelum review.
- Dosen Wali hanya memiliki aksi review/persetujuan SKS pada tahap yang tepat.
- Dosen Wali tidak boleh memiliki antrean tanda tangan cuti atau pengaktifan milik Pimpinan BAK.
- Dosen Wali tidak boleh menjalankan persetujuan Kaprodi/Fakultas.

### 1.5 Role Admin teknis

Role `admin` bukan aktor yang disebut pada lane BPMN. Pisahkan fungsi teknis administrasi dari alur bisnis cuti.

- Admin teknis tidak boleh memiliki tombol persetujuan Kaprodi/Fakultas, tanda tangan Pimpinan BAK, atau persetujuan SKS Dosen Wali.
- Jika Admin masih memiliki akses pemantauan seluruh data untuk keperluan operasional, tampilkan sebagai fungsi administrasi/baca-saja dan jangan menyamarkannya sebagai task proses BPMN.
- Jangan mencatat tindakan Admin sebagai aktor untuk task yang pada BPMN dilakukan oleh Sistem Cuti.
- Periksa aksi `clearLiability` pada `app/lib/workflow/engine.ts`. Saat ini aksi tersebut memakai role `admin` tetapi mencatat task **Mengecek status bebas tanggungan**. Pada BPMN, pemeriksaan itu dilakukan oleh lane **Sistem Cuti**, bukan Admin. Hilangkan aksi tersebut dari workflow bisnis dan timeline BPMN. Jika data tanggungan perlu diperbarui karena konfirmasi dari sistem keuangan/universitas, perlakukan sebagai sinkronisasi/pemeliharaan data sumber di luar workflow, bukan sebagai keputusan atau task Admin dalam proses cuti.
- Utilitas simulasi timer untuk pengujian boleh tetap menjadi alat teknis Admin, tetapi jangan ditampilkan sebagai langkah bisnis BPMN dan jangan memengaruhi pengajuan selain ID yang dipilih.

---

## 2. Cocokkan kembali seluruh alur BPMN — jangan sekadar mengikuti status lama

Buat pemetaan dari XML BPMN ke implementasi. Periksa `task`, `callActivity`, `gateway`, `startEvent`, `intermediateCatchEvent`, `endEvent`, `sequenceFlow`, `messageFlow`, `dataStore`, dan lane yang memilikinya. Gunakan nama task persis sesuai XML; jangan membuat nama event baru hanya agar lebih mudah diimplementasikan.

### 2.1 Proses Pengisian Formulir

Pastikan rangkaian ini berjalan sesuai sequence flow di `Proses_Pengisian_Formulir.bpmn`:

1. Mahasiswa membuka modul cuti dan mengunggah surat orang tua.
2. Sistem Cuti melakukan **Mengecek status bebas tanggungan** dari sumber data mahasiswa/database.
3. Jika tidak valid, Sistem Cuti mengirim notifikasi tanggungan; mahasiswa melakukan revisi dan mengunggah ulang sesuai loop BPMN. Mahasiswa tidak boleh mengubah sendiri flag bebas tanggungan.
4. Jika valid, Sistem Cuti menerbitkan tagihan UKT 25% dan mengirim notifikasi kepada Kaprodi serta Fakultas.
5. Kaprodi dan Fakultas memproses task **Mengecek dan menyetujui pengajuan cuti** secara paralel, masing-masing dengan cakupan yang sesuai.
6. Gateway paralel hanya bergabung setelah kedua cabang yang diwajibkan selesai.
7. Sistem Cuti mengirim notifikasi persetujuan dan tagihan. Mahasiswa membayar UKT 25%.
8. Proses mencapai end event **Surat Pengajuan diterbitkan**. Pastikan dokumen surat pengajuan dibuat dan dapat dilihat/diunduh.

Jangan mengubah urutan menjadi persetujuan Pimpinan BAK sebelum Kaprodi/Fakultas. Pimpinan BAK tidak berada di lane subprocess ini.

### 2.2 Proses Pengecekan Formulir

`Proses_Pengecekan_Formulir.bpmn` merupakan proses otomatis oleh Sistem Cuti. Pastikan:

- Sistem menerima formulir dan menjalankan task pemeriksaan.
- Tiga pemeriksaan berjalan paralel: **Semester saat ini**, **Lama cuti**, dan **Alasan Cuti**.
- Hasil ketiga pemeriksaan dikumpulkan pada gateway/join yang benar.
- Hasil tiap pemeriksaan disimpan sehingga alasan formulir tidak valid bisa ditampilkan secara spesifik kepada mahasiswa.
- Validasi tidak boleh dijalankan sebagai form keputusan manual Pimpinan BAK, Kaprodi, atau Fakultas.
- Ketika hasil tidak valid, Sistem Cuti mengirim notifikasi perbaikan dan mahasiswa kembali memperbaiki formulir sesuai loop pada `Proses_Utama.bpmn`.

### 2.3 Proses Utama

Periksa seluruh sequence flow pada `Proses_Utama.bpmn`. Rangkaian besar yang harus tercermin dalam implementasi:

1. Periode pengajuan dibuka dan mahasiswa mengakses link formulir online.
2. Mahasiswa menyelesaikan subprocess Pengisian Formulir.
3. Mahasiswa menyerahkan formulir secara online.
4. Sistem Cuti menjalankan Validasi formulir otomatis.
5. Gateway **Apakah Valid?**:
   - Tidak valid: Sistem Cuti mengirim notifikasi perbaikan; mahasiswa memperbaiki formulir dan kembali ke proses pengisian/pengiriman yang ditunjukkan BPMN.
   - Valid: proses berlanjut ke penyimpanan biodata.
6. Sistem Cuti menyimpan biodata ke database.
7. Sistem Siakad mengubah status mahasiswa menjadi cuti sesuai urutan BPMN.
8. Sistem Cuti mengirim notifikasi ke Pimpinan BAK.
9. Pimpinan BAK menjalankan task **Menyetujui dan tanda tangan digital**.
10. Sistem Cuti mengarsip formulir menjadi arsip digital.
11. Mahasiswa mengunduh arsip digital.
12. Mahasiswa menjalani masa cuti melalui satu-satunya timer proses, yaitu **Menjalani Masa cuti**, kemudian terjadi **Masa cuti selesai**.
13. Sistem Cuti mengirim notifikasi cuti berakhir.
14. Mahasiswa membayar UKT untuk proses pengaktifan kembali.
15. Sistem Cuti memeriksa berkas dari database dan mengevaluasi gateway **apakah Berkas lengkap?**.
16. Jika belum lengkap: Sistem Cuti mengirim notifikasi berkas kurang; mahasiswa melengkapi berkas dan mengirim berkas; proses kembali ke pemeriksaan berkas. Jangan meminta mahasiswa membayar ulang pada loop ini.
17. Jika lengkap: Sistem Siakad mengubah status menjadi aktif; Sistem Cuti menerbitkan draft Surat Pengaktifan Digital dan mengirim notifikasi persetujuan.
18. Pimpinan BAK menandatangani Surat Pengaktifan secara digital.
19. Sistem Cuti mengirim Surat Pengaktifan Digital (PDF) dan notifikasi.
20. Mahasiswa menerima surat, mengurus Persetujuan SKS, kemudian mengisi KRS secara online hingga end event **Selesai**.

Pastikan status aplikasi, `currentStep`, process event, notifikasi, dokumen, dan tombol aksi tidak menyimpang dari urutan tersebut. Status internal boleh dipakai untuk merepresentasikan state teknis, tetapi jangan sampai menambahkan aktor, task, jalur, timer, atau end event bisnis yang tidak ada di BPMN.

### 2.4 Proses Persetujuan SKS

Pastikan urutan `Proses_Persetujuan_SKS.bpmn` berjalan seperti ini:

1. Mahasiswa menginput/mengirim berkas dan KTM pada sistem.
2. Sistem Cuti mengambil berkas dan KTM mahasiswa dari database.
3. Sistem Cuti menghitung nominal SKS secara otomatis.
4. Sistem Cuti mengirim notifikasi persetujuan kepada Prodi.
5. Prodi/Dosen Wali melakukan **Mereview nominal sks**.
6. Prodi/Dosen Wali **Memberi persetujuan SKS**.
7. Sistem Cuti melakukan **Menetapkan dan Update SKS** pada Siakad.
8. Sistem Cuti mengirim **Mengirim Notifikasi SKS**.
9. Mahasiswa **Mengecek Notifikasi SKS**, kemudian melanjutkan ke pengisian KRS di Proses Utama.

Pimpinan BAK dan Fakultas bukan pengganti Dosen Wali pada tahap ini.

---

## 3. Bug dan ketidaksesuaian kode yang wajib diverifikasi

Jangan langsung mengubah semua hal berdasarkan dugaan. Buktikan dulu dari kode dan/atau reproduksi, kemudian perbaiki yang masih terjadi pada versi saat ini. Sebagian pekerjaan pada `REVISI1.md` mungkin sudah selesai; jangan merusak perbaikan yang sudah benar.

### 3.1 Hak akses dan komponen UI per role

- Cari semua kondisi role yang terlalu generik, misalnya `isApprover`, `isStaff`, atau satu komponen aksi yang dipakai oleh Kaprodi, Fakultas, dan Pimpinan BAK tanpa membatasi jenis task.
- Pisahkan panel antrean dan panel aksi berdasarkan role serta status. Komponen tampilan umum boleh digunakan ulang, tetapi konfigurasi aksinya harus eksplisit per role.
- Pastikan menu/sidebar, dashboard summary, jumlah antrean, daftar pengajuan, notifikasi, detail pengajuan, dan tombol pada kartu tidak memperlihatkan fitur role lain.
- Periksa route dan server action langsung. User tidak boleh bisa melakukan aksi dengan mengirim request manual walaupun tombolnya disembunyikan.
- Terapkan satu sumber kebijakan akses yang konsisten untuk dashboard, server action/workflow engine, dan API dokumen. Hindari aturan berbeda di masing-masing layer.

### 3.2 Hapus penolakan yang tidak dimodelkan BPMN

Periksa `ActionOptions`, `approveKaprodi`, `approveFakultas`, `approvals`, `PERLU_PERBAIKAN_FORMULIR`, UI keputusan, dan smoke test.

- Jika tidak ditemukan sequence flow penolakan pada XML `Proses_Pengisian_Formulir.bpmn`, hapus opsi `ditolak` dari keputusan Kaprodi/Fakultas.
- Jangan menambahkan status penolakan final atau loop penolakan manual.
- Jangan menganggap catatan penolakan adalah bagian dari proses jika BPMN tidak memodelkannya.
- Pastikan status `PERLU_PERBAIKAN_FORMULIR` hanya berasal dari hasil validasi otomatis Sistem Cuti yang tidak lolos.
- Hapus test lama yang mengharapkan cabang penolakan manusia, lalu ganti dengan test kesesuaian gateway paralel dan loop validasi otomatis.

### 3.3 Pemeriksaan bebas tanggungan oleh Sistem Cuti

Periksa aksi `clearLiability` pada `app/lib/workflow/engine.ts` dan pemanggilnya.

- BPMN menempatkan **Mengecek status bebas tanggungan** pada lane Sistem Cuti.
- Jangan jadikan Admin atau Pimpinan BAK pelaku task itu.
- Jangan catat event Sistem Cuti dengan aktor Admin.
- Flag bebas tanggungan harus dibaca dari sumber data yang benar. Mahasiswa tidak dapat mengubahnya sendiri.
- Jika diperlukan mekanisme pembaruan data dari universitas, implementasikan sebagai integrasi/pemeliharaan data di luar aksi proses mahasiswa, bukan sebagai persetujuan workflow Admin.

### 3.4 Event SKS tercatat pada waktu yang salah

Pada kode saat ini, `app/lib/actions.ts` menangani **Mengecek Notifikasi SKS** ketika mahasiswa membaca notifikasi, tetapi `app/lib/workflow/engine.ts` juga mencatat event yang sama saat `submitKrs`.

- Hapus pencatatan **Mengecek Notifikasi SKS** dari aksi pengiriman KRS.
- Catat event hanya saat mahasiswa benar-benar membuka/memeriksa notifikasi SKS sesuai perilaku UI yang tersedia.
- Event harus idempotent: membuka notifikasi berulang tidak membuat event proses berulang.
- Jangan menandai event sudah terjadi hanya karena mahasiswa mengirim KRS.

### 3.5 Status Siakad dan tanda tangan cuti

Periksa `jalankanValidasi`, `signLeave`, dan `ubahStatusSiakad`.

- BPMN menempatkan task **Mengubah status secara otomatis di siakad** sebelum notifikasi ke Pimpinan BAK dan sebelum Pimpinan BAK tanda tangan.
- Jika validasi otomatis sudah menjalankan perubahan status cuti, jangan menjalankan perubahan yang sama lagi di `signLeave` tanpa alasan yang benar-benar dibutuhkan.
- Jangan memindahkan task Siakad ke lane Pimpinan BAK.
- Pastikan satu task BPMN menghasilkan satu event yang benar, dengan urutan dan aktor yang sesuai.
- Tanggal mulai/akhir masa cuti tetap ditetapkan secara konsisten pada langkah yang sesuai, menggunakan satu timer BPMN saja.

### 3.6 Transaksi, kegagalan proses, dan idempotensi

Audit semua operasi multi-langkah di workflow engine dan server action, khususnya:

- pembayaran UKT 25% → validasi formulir otomatis;
- hasil validasi lolos → snapshot biodata → perubahan status Siakad → notifikasi Pimpinan BAK;
- tanda tangan cuti → pembuatan arsip digital;
- berkas pengaktifan lengkap → status aktif Siakad → draft surat pengaktifan → notifikasi;
- tanda tangan surat pengaktifan → pembuatan PDF final → notifikasi mahasiswa;
- timer masa cuti selesai → penerbitan tagihan UKT aktif kembali → notifikasi.

Jangan sampai status sudah berpindah tetapi langkah otomatis berikutnya gagal permanen dan tidak ada cara pemulihan. Operasi PDF dan notifikasi harus idempotent serta dapat dilanjutkan/dicoba ulang dengan aman. Jangan membuat dokumen atau notifikasi ganda saat retry. Pastikan transaksi database tidak bersarang secara keliru dan tidak mengandalkan efek samping render halaman.

### 3.7 Dokumen, hak akses, dan riwayat

Audit kembali `document-access.ts`, route `/api/files/[id]`, `saveUpload`, dan `arsipkanDokumen`.

- Mahasiswa dapat melihat dan mengunduh dokumen miliknya sendiri.
- Kaprodi/Fakultas hanya dapat melihat jenis dokumen yang relevan dan hanya untuk mahasiswa dalam lingkupnya.
- Pimpinan BAK hanya dapat mengakses pengajuan mulai tahap tugas tanda tangan cuti dan tahap berikutnya sesuai kebijakan dokumen; akses dokumennya tidak berarti mendapat hak persetujuan Kaprodi/Fakultas.
- Dosen Wali hanya dapat mengakses berkas SKS dan surat pengaktifan yang relevan untuk mahasiswa bimbingannya.
- Admin teknis, bila tetap diberi akses pemantauan, tidak otomatis mendapat hak untuk mengubah status bisnis.
- Pratinjau tidak boleh membuat event unduh. Event unduh hanya dicatat untuk tindakan Mahasiswa yang sesuai dengan task BPMN dan tidak boleh tercatat berulang.
- Riwayat versi dokumen tidak boleh hilang ketika mahasiswa mengunggah versi baru.
- File harus tetap berada di `storage/`, bukan `public/`, dengan validasi tipe/ukuran, path aman, dan respons HTTP yang sesuai.

### 3.8 Notifikasi dan timeline

- Cocokkan penerima setiap notifikasi dengan lane dan task BPMN.
- Notifikasi persetujuan pengisian formulir dikirim hanya ke Kaprodi dan Fakultas sesuai cakupan masing-masing.
- Notifikasi tanda tangan cuti dan tanda tangan surat pengaktifan dikirim kepada Pimpinan BAK saja pada tahap yang benar.
- Notifikasi review SKS dikirim kepada Prodi/Dosen Wali yang berwenang.
- Notifikasi hasil SKS dan surat pengaktifan dikirim kepada mahasiswa yang bersangkutan.
- Tautan notifikasi harus menuju pengajuan yang tepat, bukan selalu dashboard umum.
- Timeline harus menampilkan task BPMN dengan aktor, waktu, catatan, dan urutan yang benar. Jangan tampilkan aksi teknis Admin sebagai task BPMN.
- Pastikan tidak ada nama event ganda, event yang dipicu dua kali, event dengan aktor salah, atau event yang dicatat sebelum task benar-benar terjadi.

### 3.9 Data dan status

- Cocokkan seluruh status workflow dengan task/gateway/event BPMN. Pertahankan status internal yang memang diperlukan, tetapi dokumentasikan pemetaannya.
- Jangan membuat status `DITOLAK`, `KEDALUWARSA`, atau state bisnis lain yang tidak ada pada BPMN.
- Pastikan status dan tagihan tidak memungkinkan pembayaran UKT aktif kembali lebih dari sekali pada loop melengkapi berkas.
- Pastikan persetujuan paralel menggunakan identitas percobaan/attempt yang stabil dan tidak mencampur persetujuan percobaan lama dengan pengajuan ulang.
- Pastikan dashboard, badge, stepper, daftar terbaru, dan detail pengajuan membaca status yang sama dari database.
- Periksa migrasi dan seed agar tetap idempotent dan tidak merusak data yang sudah ada.

---

## 4. Matriks otorisasi wajib diuji

Buat test terpusat untuk kombinasi **role × action × status × cakupan mahasiswa**. Minimal hasil yang harus benar:

| Role | Aksi yang boleh dilakukan | Aksi yang wajib ditolak |
|---|---|---|
| Mahasiswa | Aksi pengajuan miliknya, revisi, pembayaran, unggah/unduh dokumen miliknya, pengajuan SKS, KRS | Mengubah flag bebas tanggungan, memproses pengajuan mahasiswa lain, persetujuan petugas |
| Kaprodi | Persetujuan cabang Kaprodi untuk mahasiswa pada prodi cakupannya | Cabang Fakultas, tanda tangan BAK, review SKS, data di luar prodi |
| Fakultas | Persetujuan cabang Fakultas untuk mahasiswa pada fakultas cakupannya | Cabang Kaprodi, tanda tangan BAK, review SKS, data di luar fakultas |
| Pimpinan BAK (`pimpinan_bak`) | `signLeave` pada `MENUNGGU_TTD_PIMPINAN`; `signReturn` pada `MENUNGGU_TTD_SURAT_PENGAKTIFAN` | `approveKaprodi`, `approveFakultas`, penolakan K/F, pemeriksaan tanggungan, review SKS, KRS, aksi Admin |
| Dosen Wali | Review dan persetujuan SKS bagi mahasiswa bimbingannya | Tanda tangan BAK, persetujuan K/F, mahasiswa di luar bimbingan |
| Admin (`admin`) | Hanya utilitas teknis yang memang sudah ditetapkan dan bukan keputusan bisnis BPMN | Semua persetujuan/tanda tangan bisnis dan perubahan status melalui aksi role lain |

Tambahkan test negatif yang mencoba memanggil server action secara langsung, bukan hanya menguji apakah tombol disembunyikan. Pastikan pemanggilan lintas role menghasilkan penolakan yang aman dan tidak mengubah database.

### Test UI per role

Verifikasi dengan akun demo yang sudah tersedia di README (jangan menghapus atau mengganti akun yang ada):

- Login `pimpinan@demo.id`: tidak ada menu/antrean/tombol persetujuan Kaprodi atau Fakultas. Hanya ada pekerjaan tanda tangan yang relevan dengan status.
- Login `kaprodi@demo.id`: hanya cabang Kaprodi untuk program studi Informatika; tidak ada aksi Fakultas atau BAK.
- Login `fakultas@demo.id`: hanya cabang Fakultas untuk lingkup Teknik; tidak ada aksi Kaprodi atau BAK.
- Login akun Kaprodi/Fakultas dari prodi/fakultas lain: tidak dapat membuka atau memproses pengajuan di luar cakupannya.
- Login `dosenwali@demo.id`: hanya review SKS mahasiswa bimbingan; tidak ada antrean tanda tangan cuti.
- Login `admin@demo.id`: tidak mendapat tombol keputusan bisnis milik role lain.

Jika UI menggunakan layout/dashboard bersama, pastikan yang dipakai bersama hanya struktur visual. Data antrean dan `availableActions` wajib ditentukan dari policy role/status yang eksplisit.

---

## 5. Pengujian alur menyeluruh

Perbarui `scripts/smoke-workflow.ts` atau test yang sudah tersedia. Gunakan database sementara agar database pengguna tidak terhapus. Test minimal:

1. **Happy path lengkap:** Pengisian Formulir → persetujuan paralel Kaprodi/Fakultas → pembayaran UKT 25% → validasi otomatis tiga pemeriksaan → tanda tangan cuti Pimpinan BAK → arsip digital → masa cuti selesai → pembayaran UKT aktif kembali → pemeriksaan berkas → tanda tangan surat pengaktifan Pimpinan BAK → pengajuan/review SKS oleh Dosen Wali → KRS → `SELESAI`.
2. **Loop tanggungan:** tanggungan belum lunas menghasilkan notifikasi dan revisi; mahasiswa tidak dapat mengubah status bebas tanggungan sendiri; pengecekan ulang membaca data sumber.
3. **Loop validasi formulir:** masing-masing dari tiga pemeriksaan dapat gagal dengan pesan yang tepat; mahasiswa memperbaiki dan mengirim ulang; tidak ada penolakan manual Kaprodi/Fakultas yang dibuat-buat.
4. **Persetujuan paralel:** Kaprodi dan Fakultas hanya memproses cabang masing-masing; proses tidak lanjut ke pembayaran sebelum kedua cabang selesai; cabang tidak bisa diproses dua kali.
5. **Pemisahan Pimpinan BAK:** Pimpinan BAK dapat menandatangani pada dua status yang tepat, tetapi semua aksi Kaprodi/Fakultas/Dosen Wali/Admin ditolak.
6. **Loop berkas pengaktifan:** berkas kurang memicu notifikasi dan proses melengkapi/mengirim berkas; tidak meminta pembayaran ulang; setelah lengkap proses lanjut ke status aktif Siakad dan draft surat.
7. **SKS dan KRS:** dokumen SKS tersedia sebelum review, Dosen Wali yang benar menerima notifikasi, SKS ditetapkan di Siakad, event pengecekan notifikasi tercatat saat notifikasi dibuka saja, dan KRS hanya berhasil jika total SKS sesuai.
8. **Timer:** hanya satu timer masa cuti; hanya pengajuan yang jatuh tempo yang diproses; pemanggilan berulang tidak menggandakan event, tagihan, dan notifikasi.
9. **Dokumen:** PDF `surat_pengajuan`, `arsip_digital`, dan `surat_pengaktifan` benar-benar terbentuk, dapat dipratinjau/diunduh oleh role yang sah, dan tidak dapat dibuka role yang tidak berwenang.
10. **Transisi ilegal:** status salah, role salah, request bukan milik mahasiswa, cakupan prodi/fakultas salah, serta Dosen Wali bukan pembimbing harus ditolak tanpa mengubah data.
11. **Urutan event:** bandingkan timeline hasil smoke test dengan urutan task pada keempat XML BPMN; pastikan task tidak hilang, ganda, salah aktor, atau salah urutan.

Jika memungkinkan, tambahkan test halaman/API untuk memastikan role Pimpinan BAK benar-benar tidak menerima elemen UI aksi Kaprodi/Fakultas. Jangan menganggap test fungsi workflow saja sudah membuktikan pemisahan UI.

---

## 6. Dokumentasi audit dan hasil implementasi

Sebelum coding, buat atau perbarui `docs/AUDIT.md` dengan tabel minimal:

| BPMN file | Lane/aktor | Task/gateway/event persis dari XML | Implementasi saat ini | Status awal | Perbaikan |
|---|---|---|---|---|---|

Status awal: `SESUAI`, `CELAH`, atau `BUG`. Setelah perbaikan, tambahkan status akhir dan referensi file/fungsi yang sudah disesuaikan. Jangan hanya memasukkan task yang bermasalah; seluruh elemen proses harus terpetakan.

Perbarui `README.md` apabila matriks role, alur, status, atau skenario uji berubah. Dokumentasi harus membedakan:

- Pimpinan BAK (`pimpinan_bak`) sebagai penanda tangan pada dua tahap utama;
- Kaprodi dan Fakultas sebagai dua cabang persetujuan paralel pada Pengisian Formulir;
- Dosen Wali sebagai reviewer/pemberi persetujuan SKS;
- Sistem Cuti dan Sistem Siakad sebagai pelaksana proses otomatis;
- Admin sebagai fungsi teknis di luar lane BPMN.

Jangan menambahkan asumsi bisnis baru jika XML sudah menentukan perilakunya. Jika memang ada detail implementasi yang tidak dijelaskan BPMN, catat secara eksplisit sebagai asumsi teknis/bisnis di README dan jangan mengubah alur inti.

---

## 7. Pemeriksaan akhir wajib

Jalankan seluruh perintah berikut pada lingkungan proyek dan laporkan output/hasil sebenarnya:

```bash
npx tsc --noEmit
npm run lint
npm run build
npm run db:fresh
npm run db:smoke
```

`db:fresh` wajib menggunakan database sementara/test, bukan database aktif yang berisi data pengguna. Jika ada perintah yang gagal karena lingkungan, jelaskan penyebab dan jangan mengklaim lulus.

Sebelum selesai:

- Pastikan tidak ada perubahan pada file BPMN dan `design.md`.
- Pastikan tidak ada secret, `.env.local`, database lokal, atau file upload yang masuk Git.
- Pastikan tidak ada folder `src/` yang dibuat.
- Pastikan migrasi baru aman untuk database lama dan seed tetap idempotent.
- Pastikan Pimpinan BAK tidak memiliki fitur persetujuan Kaprodi/Fakultas, baik di UI maupun server.
- Pastikan tidak ada `Tolak` atau alur bisnis baru yang tidak ada di XML BPMN.

## 8. Format laporan akhir Codex

Setelah implementasi dan test selesai, berikan laporan dengan format:

1. **Temuan audit:** daftar ketidaksesuaian yang benar-benar ditemukan pada repository, termasuk file/fungsi dan bukti singkat.
2. **Pemisahan role:** perubahan untuk Pimpinan BAK, Kaprodi, Fakultas, Dosen Wali, dan Admin; jelaskan fitur yang dihilangkan/dibatasi untuk masing-masing role.
3. **Penyelarasan BPMN:** task/gateway/event yang diperbaiki dan bagaimana urutannya sekarang sesuai XML.
4. **Perubahan teknis:** file yang diubah, migrasi, perubahan schema, seed, API, UI, dan workflow.
5. **Pengujian:** hasil setiap test role, test alur, dan lima perintah pemeriksaan akhir; jangan menulis “berhasil” tanpa menjalankannya.
6. **Sisa masalah:** bagian yang belum dapat diselesaikan, alasan, dampak, dan langkah lanjut yang diperlukan.
7. **Dokumentasi:** konfirmasi bahwa `docs/AUDIT.md` dan `README.md` sudah diperbarui.

**Target akhir:** aplikasi memiliki pembagian kewenangan yang tegas dan tidak tumpang tindih. Pimpinan BAK hanya melakukan dua tanda tangan pada Proses Utama; Kaprodi dan Fakultas hanya menjalankan persetujuan paralel pada Pengisian Formulir; Dosen Wali hanya menangani persetujuan SKS. Seluruh status, event, notifikasi, dokumen, dan transisi harus mengikuti empat file BPMN, bukan mengikuti kebiasaan atau asumsi dari implementasi lama.
