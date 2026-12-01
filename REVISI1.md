# TUGAS: Audit, perbaikan bug, dan penyelarasan alur repo `cutikuliah` dengan BPMN

Repo: https://github.com/Linsofc/cutikuliah.git (Next.js App Router, TypeScript, Drizzle ORM, SQLite via better-sqlite3, tanpa folder `src/`).

Kerjakan tugas ini sampai tuntas tanpa berhenti untuk bertanya. Untuk hal yang ambigu, ambil keputusan terbaik, beri komentar `// ASSUMPTION:` di kode, dan catat di bagian "Asumsi bisnis" pada `README.md` (sesuai aturan di `AGENTS.md`).

## 0. Aturan dasar

1. Baca berurutan sebelum mengubah apa pun: `AGENTS.md`, `design.md`, lalu keempat file di `docs/bpmn/` (`Proses_Utama.bpmn`, `Proses_Pengisian_Formulir.bpmn`, `Proses_Pengecekan_Formulir.bpmn`, `Proses_Persetujuan_SKS.bpmn`).
2. `design.md` (neubrutalism: palet kuning/merah/biru, garis hitam tebal, bayangan offset) adalah satu-satunya acuan tampilan. Semua UI baru harus konsisten dengan `app/globals.css` dan `app/workflow.css` yang sudah ada.
3. Jangan membuat folder `src/`. Jangan mengubah `design.md` maupun file BPMN. Jangan menyimpan berkas upload di `public/`.
4. **BPMN adalah sumber kebenaran.** Jika file BPMN tidak memuat sesuatu, jangan mengarang elemen baru (lihat bagian 1).
5. Daftar bug di bagian 3 adalah hasil membaca kode, belum dijalankan. Untuk setiap butir: reproduksi atau buktikan dulu lewat pembacaan kode/skrip kecil, baru perbaiki. Jika ternyata bukan bug, catat di laporan dan lewati.
6. Bekerja bertahap dalam commit-sized steps. Jalankan `npx tsc --noEmit` dan `npm run lint` setelah tiap fase.

## 1. Koreksi pemahaman BPMN (penting, jangan menambah yang tidak ada)

Model BPMN yang sebenarnya hanya memuat:

- **Aktor**: Mahasiswa; lane Universitas = Pimpinan BAK, Sistem Siakad, Sistem Cuti; pada Pengisian Formulir ada lane Fakultas, Kaprodi, Sistem Cuti; pada Persetujuan SKS ada lane Prodi/Dosen Wali dan Sistem Cuti. **Tidak ada** peran Dekan atau BAAK terpisah, dan "Sistem/SIAKAD" adalah `Sistem Siakad` (disimulasikan di `app/lib/services/siakad.ts`).
- **Satu-satunya timer** adalah intermediate timer "Menjalani masa cuti" (lalu "Masa cuti selesai"). **Tidak ada** timer boundary, SLA, atau status kedaluwarsa. Jangan menambahkannya.
- **Tidak ada** end event "ditolak" atau jalur penolakan permanen. Jalur tidak lolos selalu berupa loop: tanggungan tidak valid → Merevisi formulir; formulir tidak valid → Memperbaiki formulir; berkas kurang → Melengkapi berkas → Mengirim berkas.
- Opsi "Tolak" oleh Kaprodi/Fakultas yang sudah ada di kode adalah perluasan (asumsi). Pertahankan, tetapi arahkan selalu ke loop perbaikan (`PERLU_PERBAIKAN_FORMULIR`), wajib bercatatan, dan dokumentasikan sebagai asumsi. Jangan membuat status akhir `DITOLAK`/`KEDALUWARSA`.

Urutan Proses Utama yang harus dipatuhi (ringkas, verifikasi ulang terhadap XML):

1. Mahasiswa: Periode dibuka → Mengakses link formulir online → **[Pengisian Formulir]** → Menyerahkan formulir secara online.
2. Sistem Cuti: **[Validasi formulir otomatis]** → gateway "Apakah Valid?". Tidak valid → Mengirim notifikasi perbaikan → Mahasiswa Memperbaiki formulir → kembali ke Mengakses link formulir.
3. Valid → Menyimpan biodata ke database → Sistem Siakad: Mengubah status (cuti) → Mengirim notifikasi ke pimpinan → Pimpinan BAK: Menyetujui dan tanda tangan digital → Sistem Cuti: Mengarsip formulir menjadi arsip digital → Mahasiswa: Mengunduh arsip digital.
4. Mahasiswa: Menjalani masa cuti (timer) → Masa cuti selesai → Sistem: Mengirim Notifikasi cuti berakhir → Mahasiswa: Membayar UKT → Sistem: Memeriksa berkas dari database → "apakah berkas lengkap?". Tidak → notifikasi berkas kurang → Melengkapi berkas → Mengirim berkas → kembali ke pemeriksaan. Lengkap → Siakad: status aktif → Draft Surat Pengaktifan → notifikasi persetujuan → Pimpinan BAK: Menandatangani Surat Pengaktifan → Mengirim Surat (PDF) & Notifikasi → Mahasiswa: Menerima Surat → **[Mengurus Persetujuan SKS]** → Mengisi KRS online → Selesai.

Subproses:
- **Pengisian Formulir**: Membuka modul cuti → Mengupload surat orang tua → Sistem: Mengecek status bebas tanggungan → valid? Tidak → notifikasi tanggungan → Merevisi formulir → upload ulang. Valid → Menerbitkan tagihan UKT 25% → notifikasi ke Kaprodi dan Fakultas → **parallel**: Kaprodi dan Fakultas masing-masing "Mengecek dan menyetujui" → join → notifikasi persetujuan dan tagihan → Membayar UKT 25% → end "Surat Pengajuan diterbitkan".
- **Pengecekan Formulir**: parallel tiga cek (Semester saat ini, Lama cuti, Alasan Cuti) → join → Pengecekan Selesai.
- **Persetujuan SKS**: Input berkas dan KTM → Sistem mengambil berkas dan KTM dari database → hitung nominal SKS otomatis → notifikasi ke prodi → Prodi/Dosen Wali mereview → memberi persetujuan → Sistem menetapkan dan update SKS → notifikasi SKS → Mahasiswa mengecek notifikasi.

## 2. Fase A: Audit tertulis (lakukan lebih dulu, sebelum mengubah kode)

Buat `docs/AUDIT.md` berisi tabel pemetaan: setiap elemen BPMN (task, gateway, event, message flow, data store) → fungsi/status di kode → status (`SESUAI` / `CELAH` / `BUG`) → rencana perbaikan. Gunakan nama task persis seperti di XML. Setelah itu kerjakan bagian 3 dan 4, lalu perbarui tabel dengan status akhir.

Catatan struktur: `app/lib/workflow/masa-cuti.ts`, `validasi.ts`, `pengajuan.ts`, `pengaktifan.ts`, `sks.ts` hanya pembungkus tipis; seluruh logika ada di `app/lib/workflow/engine.ts` (fungsi `transisi` berisi rantai `if (key === ...)` yang panjang). Boleh memecah logika ke berkas per fase selama nama export yang dipakai `actions.ts` dan `scripts/smoke-workflow.ts` tetap bekerja atau ikut diperbarui. Ini opsional dan dikerjakan paling akhir.

## 3. Bug yang sudah teridentifikasi (urut prioritas)

### P0. Fondasi data

**3.1 Default timestamp salah di semua tabel.** Di `app/db/schema.ts`, `.default("(datetime('now'))")` menyimpan teks literal `(datetime('now'))`, bukan waktu (terlihat di migrasi: `DEFAULT '(datetime(''now''))'`). Dampak: `created_at`/`updated_at`/`waktu` yang tidak diisi eksplisit berisi string itu, sehingga `orderBy(desc(leaveRequests.createdAt))` di dashboard tidak mengurutkan apa pun (pengajuan terbaru bisa salah tampil), notifikasi di `/notifikasi` tampil "Invalid Date" dan urutannya salah (`kirimNotifikasi` tidak mengisi `waktu`).
Perbaikan: ganti dengan ekspresi SQL sungguhan yang formatnya sama dengan yang ditulis kode (`new Date().toISOString()`), misalnya `sql\`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))\``. Buat migrasi Drizzle baru (SQLite perlu rebuild tabel; biarkan drizzle-kit menghasilkannya), tambahkan langkah backfill untuk baris lama yang berisi literal itu, dan pastikan `npm run db:fresh` serta `db:migrate` di database yang sudah berisi data sama-sama berjalan. Setelah itu urutan "pengajuan terbaru" di `dashboard/page.tsx` dan `ajukan/page.tsx` harus memakai `ORDER BY` SQL, bukan `sort` di memori.

**3.2 Pola `db.select().from(x).all().filter(...)` di mana-mana** (engine, actions, dashboard, route files), termasuk query di dalam `map` pada dashboard. Ganti dengan `where`/`and`/`eq` dan join seperlunya. Beri indeks untuk `request_id` pada tabel yang sering dicari. Ini mengurangi bug konsistensi dan beban halaman.

**3.3 Efek samping saat render.** `requireUser()` di `app/lib/auth/session.ts` memanggil `prosesMasaCutiBerakhir()` (menulis ke DB) pada setiap render layout dan page. Pindahkan pemicu timer ke satu tempat yang tepat (misalnya sekali di layout dashboard atau lewat `/api/tick` + tombol admin), dan jangan menulis data dari helper otentikasi.

### P1. Lampiran dan pratinjau berkas (keluhan utama)

**3.4 Tidak ada pratinjau.** `app/api/files/[id]/route.ts` selalu mengirim `Content-Disposition: attachment`, jadi semua tautan hanya mengunduh. Perbaikan: default `inline` untuk PDF/JPG/PNG, dan `?download=1` untuk `attachment`. Header: `Content-Type` dari data `documents.mime`, `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`, nama file aman (`filename*=UTF-8''...`). Jangan memasang header yang memblokir iframe same-origin.

**3.5 Mahasiswa tidak bisa melihat berkasnya sendiri.** Di `dashboard/page.tsx` tombol "Lihat ..." hanya dirender untuk peran selain mahasiswa (`![“mahasiswa”].includes(user.role)`). Mahasiswa harus bisa melihat dan mengunduh surat orang tua, KTM, berkas tambahan, surat pengajuan, arsip digital, dan surat pengaktifan miliknya. Halaman `ajukan` juga harus menampilkan berkas yang sudah diunggah (nama, ukuran, waktu, tombol Lihat) dan memberi opsi mengganti.

**3.6 Komponen pratinjau.** Buat `app/components/workflow/document-viewer.tsx` (client component, gaya `design.md`): tombol **Lihat** membuka panel/modal dengan `<iframe src="/api/files/{id}">` untuk PDF dan `<img>` untuk gambar, dengan fallback bila gagal dimuat, tombol **Unduh** (`?download=1`), tutup via tombol dan Escape, bisa dioperasikan keyboard. Buat komponen daftar `DocumentList` yang menampilkan jenis dokumen (label Indonesia), nama file, ukuran, pengunggah, waktu, dan aksi Lihat/Unduh. Pakai di semua kartu pengajuan untuk semua peran.

**3.7 Otorisasi berkas terlalu sempit dan tidak ter-scope.** `allowedForRequest` mengizinkan Kaprodi/Fakultas hanya saat status `MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS` dan Dosen Wali hanya saat `MENUNGGU_REVIEW_SKS` (setelah itu mereka kehilangan akses ke riwayat), sementara Pimpinan BAK dan admin selalu lolos, dan tidak ada pembatasan program studi/fakultas/mahasiswa bimbingan. Ekstrak logikanya ke fungsi murni `app/lib/services/document-access.ts` (`canViewRequest`, `canViewDocument`) dan pakai di route files, dashboard, dan test. Matriks yang harus dipenuhi:

| Peran | Pengajuan yang boleh dilihat | Dokumen |
|---|---|---|
| Mahasiswa | Miliknya sendiri | Semua dokumen miliknya |
| Kaprodi | Mahasiswa pada program studi dalam cakupannya, sejak tahap persetujuan Kaprodi/Fakultas dan seterusnya (hanya baca setelah tahapnya lewat) | Surat orang tua, surat pengajuan |
| Fakultas | Mahasiswa pada fakultas dalam cakupannya, sejak tahap yang sama | Surat orang tua, surat pengajuan |
| Pimpinan BAK | Sejak `MENUNGGU_TTD_PIMPINAN` | Surat orang tua, surat pengajuan, arsip digital, KTM, berkas tambahan, surat pengaktifan (harus bisa melihat sebelum menandatangani) |
| Dosen Wali | Hanya mahasiswa bimbingannya, sejak `MENUNGGU_REVIEW_SKS` | Berkas KTM dan berkas pendukung SKS, surat pengaktifan |
| Admin | Semua | Semua |

Kembalikan 401 (belum login), 403 (tidak berwenang), 404 (tidak ada), dan 410/404 bila file fisik hilang, dengan pesan JSON yang jelas. Tolak path di luar `storage/`. Simpan `documents.path` sebagai path relatif terhadap `storage/` agar portabel, dan tangani data lama (path absolut) saat membaca.

**3.8 Log unduhan mencemari riwayat.** `logDownload` menulis event pada setiap GET berkas apa pun ("Mengunduh berkas"), termasuk saat admin/pimpinan melihat, dan memakai nama task milik Mahasiswa. Per BPMN hanya dua event yang sah: "Mengunduh arsip digital" dan "Menerima Surat Pengaktifan Kembali", keduanya aksi Mahasiswa pemilik pengajuan, dicatat sekali (idempotent) saat unduhan pertama dokumen yang bersangkutan. Pratinjau dan akses peran lain tidak mencatat event proses (boleh dicatat terpisah di log akses bila diperlukan, bukan di `process_events`).

**3.9 Unggahan.** (a) `saveUpload` menghapus dokumen lama dengan `jenis` sama beserta file fisiknya, sehingga riwayat hilang dan unggahan KTM di tahap SKS menimpa KTM tahap pengaktifan. Simpan versi (kolom `versi`/`aktif`, atau hapus hanya pada penggantian eksplisit) dan pakai jenis terpisah untuk SKS (`ktm_sks`, `berkas_sks`) karena BPMN memodelkan "Input berkas dan KTM" sebagai langkah tersendiri. (b) File ditulis ke disk sebelum seluruh validasi form selesai; validasi semua input dulu, lalu tulis file dan DB secara konsisten, dan bersihkan file yatim bila gagal. (c) `ajukanCutiAction` membaca field `ktm` yang tidak ada di form; hapus kode mati itu atau tambahkan field-nya bila memang dibutuhkan.

**3.10 "Surat Pengajuan diterbitkan" tidak menghasilkan dokumen.** End event Pengisian Formulir hanya dicatat sebagai event. Buat dokumen PDF `surat_pengajuan` (via `app/lib/services/pdf.ts`, isi: biodata, semester, lama cuti, alasan, tanggal, kode verifikasi) saat UKT 25% dibayar, dan tampilkan di daftar dokumen. Ini juga memberi Pimpinan BAK sesuatu untuk dilihat sebelum tanda tangan. Sempurnakan PDF arsip digital dan surat pengaktifan: tampilkan nama mahasiswa (bukan hanya NIM), program studi, fakultas, nomor surat (kolom `nomorSurat` sekarang belum pernah diisi), dan tanggal.

### P2. Penyelarasan alur dengan BPMN

**3.11 Mahasiswa bisa menghapus tanggungannya sendiri.** Aksi `reviseLiability` di `engine.ts` mengubah `students.bebasTanggungan = true` begitu mahasiswa menekan "Saya sudah melunasi tanggungan". Itu mem-bypass pengecekan Sistem Cuti. Menurut BPMN, mahasiswa hanya "Merevisi formulir" dan mengunggah ulang surat; sistem mengecek ulang status dari database. Perbaikan: hapus pembalikan flag oleh mahasiswa; tanggungan hanya diubah dari sisi universitas (tambahkan aksi admin "Tandai tanggungan lunas" yang tercatat di riwayat) atau dari data seed. Pertahankan `reviseLiability` hanya sebagai langkah yang mencatat revisi dan mengarahkan mahasiswa ke form unggah ulang. Perbarui smoke test yang sekarang bergantung pada perilaku keliru ini.

**3.12 Urutan event tidak sesuai BPMN.** Event "Menyerahkan formulir secara online" dicatat di awal aksi `submit`, padahal menurut BPMN langkah itu terjadi setelah Pengisian Formulir selesai (setelah "Surat Pengajuan diterbitkan"), sebelum Validasi Formulir. Sesuaikan urutan pencatatan event agar timeline persis mengikuti BPMN, termasuk "Mengakses link formulir online" saat halaman/formulir benar-benar dibuka pertama kali atau saat pengajuan dibuat.

**3.13 Validasi berjalan di luar transaksi.** Di `transisiAction`, setelah `pay25` memindahkan status ke `MENUNGGU_VALIDASI_FORMULIR`, `menjalankanValidasiFormulir` dipanggil terpisah; bila gagal, pengajuan macet tanpa aksi apa pun di UI. Jadikan satu rangkaian atomik (Sistem Cuti berjalan otomatis dalam transaksi yang sama atau dengan pemulihan otomatis). Hal yang sama untuk `arsipkanDokumen` setelah `signLeave` dan `signReturn`: pembuatan PDF harus idempotent dan bisa diulang otomatis bila gagal, bukan membuat status `MASA_CUTI` tanpa arsip.

**3.14 Biodata tidak benar-benar disimpan.** Task "Menyimpan biodata ke database" hanya mencatat event. Simpan snapshot biodata (NIM, nama, program studi, fakultas, semester, nomor HP, UKT, IPK) saat validasi lolos, misalnya kolom JSON `biodata_snapshot` di `leave_requests` atau tabel `biodata_snapshots`, dan pakai snapshot itu untuk PDF. Tampilkan panel "Konfirmasi biodata" (hanya baca) pada form pengajuan sesuai langkah "Membuka modul cuti".

**3.15 Pembayaran UKT aktif kembali.** (a) Aksi `payReturn` diizinkan juga dari `PERLU_LENGKAPI_BERKAS`, padahal loop BPMN adalah Melengkapi berkas → Mengirim berkas → Memeriksa berkas, tanpa membayar ulang. Hapus status itu dari `from`. (b) Tagihan `ukt_aktif_kembali` dibuat langsung berstatus `dibayar`; seharusnya diterbitkan (`terbit`) saat "Mengirim Notifikasi cuti berakhir", lalu menjadi `dibayar` saat mahasiswa membayar. (c) Berkas wajib (`ktm`, `berkas_tambahan`) tidak pernah bisa diunggah sebelum pembayaran, sehingga jalur normal selalu terjebak satu kali di `PERLU_LENGKAPI_BERKAS`. Tambahkan unggah berkas pada langkah pembayaran di `CUTI_BERAKHIR` (opsional bagi mahasiswa); loop "berkas kurang" tetap berlaku bila ada yang belum terpenuhi. Catat definisi "berkas lengkap" sebagai asumsi.

**3.16 Persetujuan paralel Kaprodi dan Fakultas.** (a) Dashboard selalu merender form keputusan untuk Kaprodi/Fakultas, bahkan setelah cabangnya selesai; klik kedua menghasilkan error mentah. Sembunyikan aksi untuk cabang yang sudah diputuskan dan tampilkan keputusannya (Setuju/Tolak + catatan + waktu). (b) Label status cabang menyebut "Menunggu" untuk cabang yang `ditolak`. (c) Nomor percobaan (`attemptNo`) diturunkan dari jumlah cek `bebas_tanggungan`, rapuh; simpan sebagai kolom `attempt` eksplisit di `leave_requests` yang naik setiap pengajuan dikirim ulang dan dipakai oleh `leave_checks`, `approvals`, dan `invoices`. (d) Bila satu cabang menolak, cabang lain yang masih menunggu harus ditutup dengan jelas (status "dibatalkan karena revisi") agar tidak ada keputusan yatim pada percobaan berikutnya.

**3.17 Cakupan peran (Kaprodi, Fakultas, Dosen Wali).** `notifyRole` mengirim notifikasi ke semua pengguna dengan peran itu, dan antrean dashboard menampilkan semua pengajuan ke semua Kaprodi/Fakultas/Dosen Wali tanpa melihat program studi, fakultas, atau bimbingan; `ownerCheck` di engine juga tidak membatasinya. Tambahkan cakupan di schema (misalnya kolom `program_studi`/`fakultas` pada `users` untuk Kaprodi dan Fakultas, dan `students.dosen_wali_id` untuk Dosen Wali), perbarui seed (tambahkan setidaknya satu program studi/fakultas lain beserta stafnya agar pembatasan teruji), dan terapkan di antrean, notifikasi, otorisasi transisi, dan otorisasi berkas. Buat migrasi tanpa merusak data seed.

**3.18 Persetujuan SKS.** (a) Rentang validasi di `approveSks` (1–24) tidak konsisten dengan `hitungSks` (12–24); samakan. (b) Pastikan Dosen Wali dapat melihat berkas yang dikirim mahasiswa pada langkah SKS (lihat 3.7 dan 3.9) sebelum menyetujui. (c) Event "Mengecek Notifikasi SKS" harus dicatat saat mahasiswa membuka notifikasi SKS/halamannya, bukan saat KRS dikirim.

**3.19 Timer masa cuti.** Hitungan akhir cuti `lamaCuti * 6` bulan sudah ada; pertahankan sebagai asumsi tercatat. Pastikan `Countdown` tampil di kartu pengajuan mahasiswa selama `MASA_CUTI`, `prosesMasaCutiBerakhir` benar-benar idempotent dan tidak berjalan ganda, dan tombol simulasi admin hanya mempercepat pengajuan yang dipilih (sekarang memengaruhi semua pengajuan `MASA_CUTI`). Tidak ada timer lain.

### P3. UI dan formulir

**3.20 Error ditampilkan lewat halaman error.** Banyak server action (`ajukanCutiAction`, `lengkapiBerkasAction`, `ajukanSksAction`, `transisiAction`, `isiKrsAction`) melempar `Error` mentah sehingga pengguna melihat `error.tsx` dan kehilangan konteks. Ubah menjadi `useActionState` dengan hasil `{ ok, message, fieldErrors }` yang ditampilkan inline (gaya notice dari `design.md`), disertai status loading pada tombol (`useFormStatus`).

**3.21 Stepper fase salah.** `phaseForStatus` di dashboard tidak pernah mengembalikan indeks 2 ("Persetujuan"); status `MENUNGGU_TTD_PIMPINAN` jatuh ke fase 1, dan fase aktif ditandai "done". Petakan ulang ke Proses Utama: Pengisian Formulir → Validasi → Persetujuan Pimpinan → Masa Cuti → Pengaktifan → SKS & KRS, dengan penanda terpisah untuk selesai, sedang berjalan, dan belum.

**3.22 Kartu pengajuan.** Setiap kartu harus menampilkan: status BPMN terkini (label Indonesia yang ramah, bukan `replaceAll("_"," ")` mentah), daftar dokumen dengan Lihat/Unduh, catatan revisi/penolakan terbaru dari tiap aktor (siapa, kapan, isi), tagihan dan statusnya, dan hanya tombol aksi yang sah untuk peran dan status saat itu. Pecah file `dashboard/page.tsx` yang sekarang satu blok panjang menjadi komponen di `app/components/workflow/` (kartu pengajuan, timeline, daftar dokumen, panel aksi) tanpa mengubah tampilan dasar.

**3.23 Pengisian KRS.** `<select multiple>` sulit dipakai. Ganti dengan daftar kotak centang yang menampilkan total SKS berjalan terhadap batas yang ditetapkan, dan nonaktifkan tombol kirim sampai totalnya tepat.

**3.24 Notifikasi.** Pastikan setiap notifikasi yang disebut BPMN terkirim ke penerima yang benar dan ber-`tautan` ke pengajuan terkait (bukan selalu `/dashboard`): notifikasi tanggungan, perbaikan formulir, ke Kaprodi dan Fakultas, persetujuan dan tagihan, ke pimpinan, persetujuan (draft surat pengaktifan), berkas kurang, cuti berakhir, surat pengaktifan, ke prodi untuk SKS, dan notifikasi SKS. Tambahkan notifikasi konfirmasi saat mahasiswa mengirim pengajuan. Tampilkan badge jumlah belum dibaca di sidebar/topbar, dan sediakan "Tandai semua dibaca". Format waktu harus valid setelah perbaikan 3.1.

## 4. Pengujian dan verifikasi

1. Perbarui `scripts/smoke-workflow.ts` agar tidak lagi memakai dokumen palsu (`path: "storage/smoke-parent.pdf"`). Buat file nyata kecil di `storage/` dan hapus setelah selesai. Skenario wajib: (a) jalur normal sampai `SELESAI` dengan semua dokumen terbentuk (`surat_pengajuan`, `arsip_digital`, `surat_pengaktifan`); (b) loop tanggungan, termasuk bukti bahwa mahasiswa **tidak** bisa melunasi sendiri; (c) loop perbaikan formulir (tiga cek paralel, pesan per cek); (d) Kaprodi menolak lalu pengajuan ulang dengan `attempt` baru; (e) loop berkas kurang tanpa pembayaran ganda; (f) timer: hanya pengajuan yang jatuh tempo yang berpindah; (g) transisi ilegal ditolak (status salah, peran salah, bukan pemilik).
2. Uji matriks otorisasi dokumen (bagian 3.7) lewat fungsi murni `document-access.ts` untuk semua kombinasi peran × status × cakupan, termasuk Kaprodi program studi lain (harus ditolak) dan Dosen Wali non-bimbingan (harus ditolak).
3. Uji HTTP end-to-end terhadap `/api/files/[id]` bila memungkinkan: jalankan `next start`, buat cookie sesi dengan `jose` memakai `AUTH_SECRET` dari `.env.local`, lalu periksa kode status 200/401/403/404, header `Content-Disposition` (inline vs `?download=1`), dan `Content-Type`. Jadikan opsional lewat variabel `SMOKE_BASE_URL`.
4. Pastikan skenario uji manual berikut berjalan di browser dengan akun demo (`CutiDemo123!`): Mahasiswa mengunggah surat lalu bisa mempratinjau dan mengunduhnya; Kaprodi dan Fakultas bisa mempratinjau surat sebelum memutuskan; Pimpinan bisa mempratinjau sebelum menandatangani; Dosen Wali bisa mempratinjau berkas SKS.
5. Perintah wajib lulus bersih: `npx tsc --noEmit`, `npm run lint`, `npm run build`, `npm run db:fresh`, `npm run db:smoke`.

## 5. Larangan

- Jangan menambah status akhir, aktor, atau timer yang tidak ada di BPMN.
- Jangan menghapus atau melewati langkah BPMN agar lebih mudah.
- Jangan memakai `localStorage` untuk state proses; sumber kebenaran adalah SQLite.
- Jangan menaruh secret atau berkas upload di repo; `data/`, `storage/`, `.env*` tetap di `.gitignore`.
- Jangan menghapus data seed yang ada; perluasan seed harus idempotent.
- Jangan menambah dependency kecuali benar-benar perlu, dan sebutkan alasannya di laporan.

## 6. Format laporan akhir

Setelah selesai, balas dengan: (1) daftar bug yang dikonfirmasi beserta penyebab, file yang diubah, dan cara memverifikasi; (2) butir bagian 3 yang ternyata bukan bug atau tidak dikerjakan, beserta alasan; (3) migrasi baru yang dibuat dan dampaknya pada data lama; (4) daftar asumsi baru yang ditambahkan ke README; (5) hasil lima perintah verifikasi di bagian 4; (6) sisa celah terhadap BPMN yang sengaja dibiarkan. Perbarui juga `docs/AUDIT.md` dan `README.md` (peta status ↔ task BPMN, matriks akses dokumen, cara menjalankan smoke test).