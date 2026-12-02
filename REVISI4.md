# REVISI4 — Revisi Website Mengikuti Alur BPMN Terbaru

> Dokumen ini adalah instruksi kerja untuk Codex. Baca seluruhnya sebelum mengubah kode apa pun.

## 1. Tujuan

Merevisi website yang sudah ada di repositori ini agar **alur, aktor/lane, status, gateway, dan task-nya sama persis dengan 4 file BPMN terbaru** di folder `docs/bpmn/`:

- `docs/bpmn/Proses_Utama.bpmn`
- `docs/bpmn/Proses_Pengisian_Formulir.bpmn`
- `docs/bpmn/Proses_Pengecekan_Formulir.bpmn`
- `docs/bpmn/Proses_Persetujuan_SKS.bpmn`

Hasil akhir harus:
- **100% sesuai XML BPMN terbaru** (bukan alur lama dan bukan tebakan),
- **berjalan tanpa error** (`npm run lint`, `npm run build`, `npm run db:smoke`, runtime, console browser, dan log server bersih),
- **tampilan rapi, konsisten** dengan `design.md`, responsif, serta nyaman dipakai,
- **tidak berisi fitur, data, status, atau istilah karangan**.

---

## 2. Sumber Kebenaran & Batasan Repositori

Urutan prioritas jika ada pertentangan:
1. **4 file XML BPMN di `docs/bpmn/*.bpmn`** (sumber kebenaran tertinggi untuk alur, aktor, task, gateway, dan message flow).
2. **`AGENTS.md` & `design.md`** (aturan arsitektur, tech stack, struktur folder tanpa `src/`, dan desain UI).
3. **Kode yang sudah ada** (konvensi TypeScript, Drizzle ORM + SQLite, Server Actions, policy, workflow engine).
4. **Instruksi di dokumen ini**.

Batasan wajib yang tidak boleh dilanggar:
- **Jangan mengubah, memformat ulang, atau menghapus** file di `docs/bpmn/`, `design.md`, maupun `AGENTS.md`.
- **Jangan membuat folder `src/`**. Semua kode aplikasi tetap di `app/`.
- **Jangan menyimpan berkas upload di `public/`**. Gunakan `storage/` + route handler berotorisasi.
- **Jangan menambah dependency baru** kecuali benar-benar terpaksa (jika ada, wajib jelaskan alasannya di laporan).
- **Jangan membuat data dummy/hardcoded di UI**. Semua data berasal dari SQLite melalui Drizzle.

---

## 3. Aturan Anti-Ngarang (WAJIB)

1. Jangan menambah fitur, halaman, role, status, field, atau tombol di luar kebutuhan BPMN dan operasional dasar sistem.
2. Gunakan **nama task, nama gateway, dan label cabang persis seperti di XML BPMN** untuk `process_events`, log timeline, dan label status/aksi yang relevan.
3. Jangan menebak. Jika menemukan elemen BPMN yang ambigu (misal: label kurang jelas, flow menggantung, atau aturan kriteria tidak tertulis di BPMN), **catat sebagai pertanyaan terbuka**, pilih opsi paling konservatif yang tidak merusak data, dan tandai `// BPMN-AMBIGU: ...` di kode.
4. Jangan memalsukan proses otomatis atau validasi. Validasi transisi status dan hak akses role wajib dijalankan **di server** (dalam transaksi database).
5. Jangan menghapus atau merusak perbaikan keamanan/otorisasi yang sudah benar dari revisi sebelumnya (`pimpinan_bak` terpisah dari `admin`, `kaprodi`, `fakultas`, `dosen_wali`).
6. Jangan mengklaim sesuatu sudah dites jika belum dijalankan. Laporkan hasil perintah dan pengujian apa adanya.

---

## 4. Ringkasan Alur BPMN Terbaru (Wajib Diverifikasi Ulang dari XML)

Codex tetap wajib membaca langsung XML keempat file di `docs/bpmn/` pada Fase 0. Berikut peta alur terbaru hasil pembacaan XML BPMN yang harus dicocokkan dengan kode saat ini:

### 4.1 `Proses_Utama.bpmn`
**Pool:** `Mahasiswa` dan `Universitas` (Lane: `Pimpinan BAK`, `Sistem Siakad`, `Sistem Cuti`).

**Fase A — Pengajuan & Validasi:**
1. `[Mahasiswa]` Start `Periode Pengajuan Cuti dibuka` → `Mengakses link formulir online` → Call Activity `Pengisian Formulir` → `menyerahkan formulir secara online` (kirim message ke `Validasi formulir otomatis`).
2. `[Sistem Cuti]` Call Activity `Validasi formulir otomatis` → Gateway `Apakah Valid?`:
   - Cabang **`Tidak Valid`**: `[Sistem Cuti]` `Mengirim notifikasi perbaikan` → message ke `[Mahasiswa]` `Memperbaiki formulir` → kembali ke `Mengakses link formulir online` (loop).
   - Cabang **`Valid`**: lanjut berurutan:
     1. `[Sistem Cuti]` `Menyimpan berkas ke database` *(perhatikan: di BPMN terbaru tertulis "berkas", bukan hanya "biodata")*
     2. `[Sistem Siakad]` `Mengubah status secara otomatis di siakad`
     3. `[Sistem Cuti]` `Mengrirm notifikasi ke pimpinan`
     4. `[Pimpinan BAK]` **`Menyetujui pengajuan cuti`**
     5. `[Pimpinan BAK]` **`Menanda tangani digital`** *(di BPMN terbaru, persetujuan dan tanda tangan digital Pimpinan BAK adalah **2 task berurutan yang terpisah**, bukan 1 task gabungan!)*
     6. `[Sistem Cuti]` `Mengarsip formulir menjadi arsip digital` → message ke `[Mahasiswa]` `Mengunduh arsip digital`.

**Fase B — Masa Cuti:**
3. `[Mahasiswa]` `Mengunduh arsip digital` → Intermediate Timer `Menjalani Masa cuti` → `Masa cuti selesai` → message ke `[Sistem Cuti]` `Mengirim Notifikasi cuti berakhir` → message ke `[Mahasiswa]` `Membayar UKT`.

**Fase C — Pengaktifan Kembali:**
4. `[Mahasiswa]` `Membayar UKT` → message ke `[Sistem Cuti]` `Memeriksa Berkas dari database` → Gateway `apakah Berkas lengkap ?`:
   - Cabang **`Tidak`**: `[Sistem Cuti]` `Mengirim notifikasi berkas kurang` → message ke `[Mahasiswa]` `Melengkapi berkas` → `Mengirim Berkas` → message ke `Memeriksa Berkas dari database` (loop).
   - Cabang **`Lengkap`**: lanjut berurutan:
     1. `[Sistem Siakad]` `Mengubah status menjadi aktif`
     2. `[Sistem Cuti]` `Menerbitkan Draft Surat Pengaktifan Digital`
     3. `[Sistem Cuti]` `Mengirim Notifikasi Persetujuan`
     4. `[Pimpinan BAK]` `Menandatangani Surat Pengaktifan secara digital`
     5. `[Sistem Cuti]` **`Mengirim Surat Pengaktifan Digital (PDF)`**
     6. `[Sistem Cuti]` **`Mengirim Notifikasi`** *(di BPMN terbaru dipisah menjadi 2 task berurutan sebelum diterima mahasiswa)* → message ke `[Mahasiswa]` `Menerima Surat Pengaktifan Kembali`.

**Fase D — SKS & KRS:**
5. `[Mahasiswa]` `Menerima Surat Pengaktifan Kembali` → Call Activity `Mengurus Persetujuan SKS` → `Mengisi KRS secara online` → End `Selesai`.

### 4.2 `Proses_Pengisian_Formulir.bpmn`
**Pool:** `Pengaju Cuti` (Lane: `Mahasiswa`) dan `Universitas` (Lane: `Fakultas`, `Kaprodi`, `Sistem Cuti`).

1. `[Mahasiswa]` Start `Mulai mengisi formulir` → `Membuka modul cuti` → `Mengupload surat orang tua,` → message ke `[Sistem Cuti]`.
2. `[Sistem Cuti]` `Mengecek status bebas tanggungan` → Gateway `Apakah valid?`:
   - Cabang **`Tidak`**: `[Sistem Cuti]` `Mengirim notifikasi tanggungan` → message ke `[Mahasiswa]` `Merevisi formulir` → kembali ke `Mengupload surat orang tua,` (loop).
   - Cabang **`Valid`**: `[Sistem Cuti]` `Menerbitkan tagihan UKT 25%` → `Mengirim notifikasi pada kaprodi dan fakultas` → **Parallel Gateway (Fork)**:
     - **Cabang `Kaprodi`**: `Mengecek Pengajuan Cuti` → `Menyetujui pengajuan cuti` → **Exclusive Gateway `Apakah disetujui?`** (`Ya` / `Tidak`).
     - **Cabang `Fakultas`**: `Mengecek pengajuan cuti` → `Menyetujui Pengajuan Cuti` → **Exclusive Gateway `Apakah disetujui?`** (`Ya` / `Tidak`).
   - **PENTING (Perubahan dari alur lama):**
     - Jika **salah satu atau kedua cabang memilih `Tidak`**: alur masuk ke `[Sistem Cuti]` **`Mengirim Notifikasi revisi`** → message ke `[Mahasiswa]` **`Merevisi formulir`** → kembali ke `Mengupload surat orang tua,` (loop revisi, simpan riwayat percobaan / `attempt`, dan reset persetujuan cabang untuk percobaan baru!).
     - Jika **kedua cabang memilih `Ya`** (Parallel Join terpenuhi): `[Sistem Cuti]` `Mengirim notifikasi persetujuan dan tagihan` → message ke `[Mahasiswa]` `Membayar ukt 25%` → End `Surat Pengajuan diterbitkan`.

### 4.3 `Proses_Pengecekan_Formulir.bpmn`
**Pool:** `Sistem Cuti`.
- Start `Menerima Formulir` → `Mengecek Formulir` → Parallel Gateway `Melakukan pengecekan` (3 task paralel: `Semester saat ini`, `Lama cuti`, `Alasan Cuti`) → Parallel Join → `Pengecekan Selesai` → End `selesai`.
- Hasil akhir (valid hanya jika ketiganya lolos) menentukan cabang gateway `Apakah Valid?` di `Proses_Utama.bpmn`.

### 4.4 `Proses_Persetujuan_SKS.bpmn`
**Pool:** `Mahasiswa` dan `Universitas` (Lane: `Prodi/dosen wali`, `Sistem Cuti`).

1. `[Mahasiswa]` Start `Membutuhkan Persetujuan SKS` → **`Menginput Berkas`** → **`menginput KTM`** *(2 task berurutan)* → message ke `[Sistem Cuti]`.
2. `[Sistem Cuti]` **`Mengambil Berkas Mahasiswa dalam database`** → **`Mengambil KTM Mahasiswa dalam database`** *(2 task berurutan)* → `Menghitung nominal sks otomatis` → `Mengirim notifikasi persetujuan prodi`.
3. `[Prodi/dosen wali]` `Mereview nominal sks` → `Memberi persetujuan SKS`.
4. `[Sistem Cuti]` **`Menetapkan SKS`** → **`Mengupdate SKS`** *(2 task berurutan)* → `Mengirim Notifikasi SKS` → message ke `[Mahasiswa]`.
5. `[Mahasiswa]` `Mengecek Notifikasi SKS` → End `Persetujuan SKS selesai`.

---

## 5. Fase 0 — Audit Repositori & XML (Sebelum Mengubah Kode)

1. Periksa `git status` dan branch aktif. Jangan hapus/reset pekerjaan yang ada.
2. Baca keempat file XML di `docs/bpmn/` secara utuh (pool, lane, task, gateway, kondisi cabang, sequence flow, message flow, timer, data store).
3. Audit implementasi saat ini di:
   - `app/db/schema.ts`, `app/db/seed.ts`, migrasi di `app/db/migrations/`
   - `app/lib/auth/session.ts`, `app/lib/auth/workflow-policy.ts`
   - `app/lib/workflow/` (`engine.ts`, `pengajuan.ts`, `validasi.ts`, `masa-cuti.ts`, `pengaktifan.ts`, `sks.ts`, `automation.ts`)
   - `app/lib/services/` (`pdf.ts`, `siakad.ts`, `notifier.ts`, `process-events.ts`, `storage.ts`)
   - `app/lib/rules.ts` dan `app/lib/validations/`
   - Halaman & komponen UI di `app/(dashboard)/`, `app/components/`, serta `scripts/smoke-workflow.ts`.

---

## 6. Fase 1 — Analisis Kesenjangan (`docs/REVISI4-ANALISIS.md`)

Buat file **`docs/REVISI4-ANALISIS.md`** sebelum mengubah kode aplikasi. Wajib memuat:
1. Tabel traceability:
   `| Proses BPMN | Elemen BPMN (nama persis) | Aktor/Lane | Kondisi di kode saat ini | Status | File terkait | Tindakan |`
   Nilai **Status**: `Sudah sesuai` / `Beda` / `Belum ada` / `Ada di kode tapi tidak di BPMN`.
2. Perbandingan **Role/Lane BPMN vs Role di kode**.
3. Perbandingan **Status/State di kode saat ini vs kebutuhan alur BPMN terbaru** (terutama pemisahan task Pimpinan BAK `Menyetujui pengajuan cuti` → `Menanda tangani digital`, penolakan `Apakah disetujui?` di Kaprodi/Fakultas → `Mengirim Notifikasi revisi`, dan pemisahan task di `Proses_Persetujuan_SKS.bpmn`).
4. Daftar pertanyaan terbuka / hal ambigu (`BPMN-AMBIGU`) jika ada.

---

## 7. Fase 2 — Rencana & Aturan Implementasi

Kerjakan bertahap dengan urutan aman:

### Langkah 1: Skema Database & Migrasi (jika diperlukan)
- Pastikan kolom/status mendukung seluruh state baru tanpa merusak data lama (migrasi aman & idempotent).
- Pastikan riwayat percobaan (`attempt` / `attemptNo`) di `leave_checks`, `approvals`, `invoices`, dan `documents` tetap terjaga untuk setiap loop revisi (termasuk revisi akibat penolakan Kaprodi/Fakultas).

### Langkah 2: State Machine, Workflow Policy & Engine (`app/lib/workflow/` & `app/lib/auth/workflow-policy.ts`)
- Setiap transisi wajib dijalankan dalam `sqlite.transaction(...)`, memeriksa status saat ini, memeriksa role & cakupan data (ownership/prodi/fakultas/dosen wali) di server, menulis `process_events` dengan nama `bpmn_file` dan `bpmn_task` **persis seperti di XML BPMN**, serta memicu notifikasi sesuai message flow.
- **Kaprodi & Fakultas (`Proses_Pengisian_Formulir.bpmn`)**:
  - Tambahkan jalur penolakan (`Apakah disetujui?` → `Tidak`) untuk Kaprodi dan Fakultas.
  - Catat keputusan `ditolak` beserta catatan alasan di tabel `approvals` untuk `attemptNo` berjalan.
  - Jalankan aksi otomatis `[Sistem Cuti]` `Mengirim Notifikasi revisi`, ubah status ke status revisi yang jelas (mis. `PERLU_REVISI_KAPRODI_FAKULTAS` atau status revisi yang mengarah ke `Merevisi formulir`), dan kirim notifikasi ke Mahasiswa.
  - Saat Mahasiswa memperbaiki/mengirim ulang (`Merevisi formulir` → `Mengupload surat orang tua,`), naikkan `attempt` sehingga pengecekan dan persetujuan paralel Kaprodi & Fakultas pada `attemptNo` baru berjalan bersih dari awal.
- **Pimpinan BAK (`Proses_Utama.bpmn`)**:
  - Implementasikan kedua task berurutan: `Menyetujui pengajuan cuti` lalu `Menanda tangani digital`.
  - Pastikan Pimpinan BAK hanya memiliki aksi yang sesuai di BPMN (tidak ada panel/tombol milik Kaprodi, Fakultas, atau Admin).
- **Pengaktifan & SKS (`Proses_Utama.bpmn` & `Proses_Persetujuan_SKS.bpmn`)**:
  - Pastikan event timeline (`process_events`) mencatat secara berurutan dan persis:
    - `Mengirim Surat Pengaktifan Digital (PDF)` lalu `Mengirim Notifikasi`.
    - `Menginput Berkas` lalu `menginput KTM`.
    - `Mengambil Berkas Mahasiswa dalam database` lalu `Mengambil KTM Mahasiswa dalam database`.
    - `Menetapkan SKS` lalu `Mengupdate SKS`.

### Langkah 3: Server Actions, Route Handlers & Services
- Cek semua Server Actions dan Route Handlers (`/api/files/[id]`, `/api/tick`) untuk otorisasi role + ownership dan validasi `zod`.
- Pastikan tidak ada `password_hash` atau secret yang bocor ke client.
- Perbaiki typo label task jika masih ada (mis. `"menyerahan"` → `"menyerahkan formulir secara online"`).

### Langkah 4: Tampilan (UI/UX) & Aksesibilitas
- Ikuti `design.md` secara ketat (warna, tipografi, spacing, komponen).
- Sediakan aksi penolakan (dengan input catatan alasan wajib) untuk Kaprodi & Fakultas, serta tampilan alasan penolakan yang jelas di dashboard/form Mahasiswa saat status revisi.
- Sediakan UI yang jelas untuk 2 langkah Pimpinan BAK (`Menyetujui pengajuan cuti` dan `Menanda tangani digital`) serta pemisahan input Berkas & KTM pada pengajuan persetujuan SKS jika relevan di form mahasiswa.
- Pastikan semua halaman memiliki `loading`, `empty`, dan `error` state yang rapi, tombol submit disabled saat loading (cegah double submit), label form aksesibel, dan seluruh teks berbahasa Indonesia.
- Tidak ada `console.log` sisa debug, kode mati, atau `any` untuk membungkam error TypeScript.

---

## 8. Fase 3 — Verifikasi (WAJIB Lulus Semua)

Jalankan seluruh perintah berikut setelah perubahan final dan perbaiki semua error yang muncul:

1. `npm run lint` — harus lulus tanpa error.
2. `npx tsc --noEmit` — harus lulus tanpa error TypeScript.
3. `npm run build` — build produksi harus sukses.
4. `npm run db:fresh` (atau `npm run db:migrate` + `npm run db:seed`) — migrasi & seed dari database bersih harus sukses.
5. `npm run db:smoke` — perbarui `scripts/smoke-workflow.ts` agar menguji:
   - **Happy path lengkap** dari `DRAFT` hingga `SELESAI`,
   - **Semua loop penolakan/revisi**:
     1. Tanggungan tidak valid → `Merevisi formulir` → lanjut,
     2. **Penolakan Kaprodi atau Fakultas** (`Apakah disetujui?` = `Tidak`) → `Mengirim Notifikasi revisi` → `Merevisi formulir` → submit ulang → disetujui paralel,
     3. Validasi formulir gagal (`Apakah Valid?` = `Tidak`) → `Memperbaiki formulir` → lanjut,
     4. Berkas pengaktifan kurang (`apakah Berkas lengkap ?` = `Tidak`) → `Melengkapi berkas` → `Mengirim Berkas` → lanjut,
   - **Pemisahan task Pimpinan BAK** (`Menyetujui pengajuan cuti` → `Menanda tangani digital`),
   - **Penolakan akses lintas role** (mis. `pimpinan_bak` tidak bisa approve Kaprodi/Fakultas; `mahasiswa` lain tidak bisa akses pengajuan orang lain).
6. Uji aplikasi berjalan (`npm run dev` / `npm run start`) dan pastikan tidak ada error pada console browser maupun log server.

---

## 9. Laporan Akhir (`docs/REVISI4-HASIL.md`)

Setelah semua verifikasi lulus, tulis ringkasan hasil akhir ke **`docs/REVISI4-HASIL.md`** dengan format wajib:
1. **File BPMN yang dipakai** (nama file & ringkasan perubahan dari versi sebelumnya).
2. **Daftar perubahan** per proses BPMN beserta file kode yang diubah.
3. **Tabel traceability akhir**: Elemen BPMN → Status/Fungsi/UI di kode.
4. **Fitur/perilaku lama yang diubah atau dinonaktifkan** karena bertentangan dengan BPMN terbaru.
5. **Migrasi/perubahan database** dan dampaknya terhadap data lama.
6. **Hasil verifikasi**: output nyata dari `npm run lint`, `npx tsc --noEmit`, `npm run build`, `npm run db:fresh`, `npm run db:smoke`, serta hasil uji manual.
7. **Pertanyaan terbuka (`BPMN-AMBIGU`)** beserta opsi konservatif yang dipilih.
8. **Hal yang tidak bisa dikerjakan atau diuji** (jika ada) beserta alasannya.

---

## 10. Checklist Selesai

- [ ] Semua 4 file XML di `docs/bpmn/` sudah dibaca utuh dan tidak diubah
- [ ] `docs/REVISI4-ANALISIS.md` dibuat sebelum implementasi
- [ ] Alur, aktor/lane, gateway (termasuk `Apakah disetujui?` Kaprodi/Fakultas), dan task sesuai BPMN terbaru
- [ ] Tidak ada fitur, data, atau istilah yang dikarang
- [ ] Validasi transisi status & otorisasi role dilakukan di server dalam transaksi DB
- [ ] Loading, empty, dan error state tersedia di halaman yang diubah
- [ ] `npm run lint`, `npx tsc --noEmit`, `npm run build`, `npm run db:fresh`, dan `npm run db:smoke` lulus tanpa error
- [ ] Tidak ada folder `src/` dan tidak ada file upload di `public/`
- [ ] `docs/REVISI4-HASIL.md` ditulis lengkap dan jujur sesuai hasil verifikasi nyata
