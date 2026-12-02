# Hasil REVISI4

## 1. File BPMN yang dipakai

Keempat XML dibaca dari repositori dan tidak diubah: `Proses_Utama.bpmn`, `Proses_Pengisian_Formulir.bpmn`, `Proses_Pengecekan_Formulir.bpmn`, dan `Proses_Persetujuan_SKS.bpmn`. Implementasi mengikuti perubahan yang tampak di XML terbaru: keputusan Kaprodi/Fakultas memiliki cabang `Ya`/`Tidak`; persetujuan dan tanda tangan cuti Pimpinan BAK menjadi dua task; pengiriman PDF pengaktifan dan notifikasinya terpisah; serta input/pengambilan berkas dan KTM dan penetapan/update SKS dicatat satu per satu.

## 2. Daftar perubahan

| Proses | Perubahan | File kode |
|---|---|---|
| Pengisian Formulir | Keputusan Kaprodi/Fakultas menerima `disetujui` atau `ditolak`; penolakan wajib punya catatan, mencatat task gateway dan `Mengirim Notifikasi revisi`, memberi notifikasi mahasiswa, lalu masuk status revisi. Submit ulang menaikkan attempt sehingga kedua cabang dimulai baru, sementara approval lama tetap tersimpan. | `app/lib/workflow/engine.ts`, `app/lib/workflow/pengajuan.ts`, `app/lib/auth/workflow-policy.ts`, `app/lib/actions.ts` |
| Pengisian Formulir | Setelah satu cabang menyetujui, status menyebut cabang yang masih menunggu (`MENUNGGU_PERSETUJUAN_KAPRODI` atau `MENUNGGU_PERSETUJUAN_FAKULTAS`). Migrasi 0006 memperbarui pengajuan lama yang masih memakai status gabungan. | `app/lib/workflow/engine.ts`, `app/lib/auth/workflow-policy.ts`, `app/db/migrations/0006_sequential_approval_statuses.sql` |
| Proses Utama: validasi | Event keberhasilan kini bernama `Menyimpan berkas ke database` sesuai XML. Validasi berhasil masuk ke status persetujuan Pimpinan BAK. | `app/lib/workflow/engine.ts` |
| Proses Utama: Pimpinan BAK | Task `Menyetujui pengajuan cuti` berpindah ke status tanda tangan. Aksi berikutnya mencatat `Menanda tangani digital`, membuat tanda tangan simulasi, lalu menerbitkan arsip. Hanya role `pimpinan_bak` yang dapat melakukan kedua aksi. | `app/lib/workflow/engine.ts`, `app/lib/workflow/pengajuan.ts`, `app/lib/auth/workflow-policy.ts`, `app/lib/actions.ts`, `app/(dashboard)/dashboard/page.tsx` |
| Proses Utama: surat pengaktifan | Event pembuatan PDF `Mengirim Surat Pengaktifan Digital (PDF)` terpisah dan diikuti event `Mengirim Notifikasi`. | `app/lib/services/pdf.ts` |
| Persetujuan SKS | Event mahasiswa `Menginput Berkas` → `menginput KTM`, pembacaan `Mengambil Berkas Mahasiswa dalam database` → `Mengambil KTM Mahasiswa dalam database`, dan task Sistem Cuti `Menetapkan SKS` → `Mengupdate SKS` dicatat terpisah. | `app/lib/workflow/engine.ts`, `app/lib/services/pdf.ts` |
| UI dan akses | Dashboard/form mendukung status revisi baru, menampilkan alasan revisi, menyediakan pilihan Ya/Tidak kepada Kaprodi/Fakultas, dan membedakan persetujuan dengan tanda tangan Pimpinan BAK. Guard dokumen mengenali status baru. | `app/(dashboard)/dashboard/page.tsx`, `app/(dashboard)/mahasiswa/ajukan/page.tsx`, `app/lib/services/document-access.ts` |
| Audit BPMN | Pengecekan event mengabaikan whitespace pinggir/berulang (termasuk spasi non-breaking di XML Bizagi), tetapi tetap mencocokkan nama, kapitalisasi, dan ejaan task setelah normalisasi. Typo `menyerahan` diperbaiki menjadi nama XML `menyerahkan formulir secara online`. | `scripts/verify-bpmn-events.ts`, `app/lib/workflow/pengajuan.ts` |
| Smoke | Menambahkan alur penolakan Kaprodi dan pemeriksaan urutan task Pimpinan BAK, pengiriman surat, dan input SKS. | `scripts/smoke-workflow.ts` |

Tidak ada dependency atau perubahan skema baru. Migrasi data 0006 menormalkan status pengajuan lama setelah satu approval. Kolom `attempt`, `approvals.attempt_no`, `invoices.attempt_no`, dan versi dokumen yang telah ada cukup untuk mempertahankan riwayat revisi.

## 3. Traceability akhir

Nama elemen BPMN yang memiliki spasi non-breaking di XML ditampilkan setelah whitespace tepi/berulang dinormalisasi. Nama dan kapitalisasi selain normalisasi whitespace dipertahankan. Setiap baris di bawah dicatat pada `process_events` kecuali elemen yang memang hanya struktur/gateway fork/join tanpa nama pada XML.

| Elemen BPMN | Status/Fungsi/UI di kode |
|---|---|
| Utama: `Periode Pengajuan Cuti dibuka`, `Mengakses link formulir online`, `Pengisian Formulir`, `menyerahkan formulir secara online` | `DRAFT` dan `submit` di `engine.ts`/`pengajuan.ts`; modul mahasiswa `/mahasiswa/ajukan` |
| Pengisian: `Mulai mengisi formulir`, `Membuka modul cuti`, `Mengupload surat orang tua,` | Event submit; server action menyimpan upload privat, form pengajuan mahasiswa |
| Pengisian: `Mengecek status bebas tanggungan`, `Apakah valid?`, `Mengirim notifikasi tanggungan`, `Merevisi formulir` | `submit`; state `PERLU_REVISI_TANGGUNGAN`; revisi disimpan sebagai attempt baru |
| Pengisian: `Menerbitkan tagihan UKT 25%`, `Mengirim notifikasi pada kaprodi dan fakultas` | `submit`; invoice per attempt dan notifikasi role dalam cakupan mahasiswa |
| Pengisian: `Mengecek Pengajuan Cuti`, `Menyetujui pengajuan cuti`, `Apakah disetujui?` (Kaprodi) | `approveKaprodi`, keputusan Ya/Tidak, catatan penolakan wajib; dashboard Kaprodi |
| Pengisian: `Mengecek pengajuan cuti`, `Menyetujui Pengajuan Cuti`, `Apakah disetujui?` (Fakultas) | `approveFakultas`, keputusan Ya/Tidak, catatan penolakan wajib; dashboard Fakultas |
| Pengisian: `Mengirim Notifikasi revisi`, `Merevisi formulir` | Penolakan memasuki `PERLU_REVISI_PERSETUJUAN`; notifikasi mahasiswa; submit ulang menaikkan attempt dan mengulang fork dua persetujuan |
| Pengisian: `Mengirim notifikasi persetujuan dan tagihan`, `Membayar ukt 25%`, `Surat Pengajuan diterbitkan` | Join hanya lolos jika kedua approval pada attempt aktif disetujui; invoice dibayar; PDF surat pengajuan |
| Pengecekan: `Menerima Formulir`, `Mengecek Formulir`, `Melakukan pengecekan`, `Semester saat ini`, `Lama cuti`, `Alasan Cuti`, `Pengecekan Selesai`, `selesai` | `jalankanValidasi`; tiga hasil tersimpan pada `leave_checks` dan attempt aktif |
| Utama: `Validasi formulir otomatis`, `Apakah Valid?`, `Mengirim notifikasi perbaikan`, `Memperbaiki formulir` | `MENUNGGU_VALIDASI_FORMULIR` / `PERLU_PERBAIKAN_FORMULIR`; alasan cek ditampilkan dan mahasiswa dapat mengirim revisi |
| Utama: `Menyimpan berkas ke database`, `Mengubah status secara otomatis di siakad`, `Mengrirm notifikasi ke pimpinan` | Snapshot formulir, adapter Siakad dan notifikasi dijalankan server setelah validasi sukses |
| Utama: `Menyetujui pengajuan cuti`, `Menanda tangani digital`, `Mengarsip formulir menjadi arsip digital`, `Mengunduh arsip digital` | Status `MENUNGGU_PERSETUJUAN_PIMPINAN` → `MENUNGGU_TTD_PIMPINAN` → `MASA_CUTI`; PDF privat dan event unduh mahasiswa |
| Utama: `Menjalani Masa cuti`, `Masa cuti selesai`, `Mengirim Notifikasi cuti berakhir`, `Membayar UKT` | `masa-cuti.ts`, timer `/api/tick`, bayar invoice pengaktifan; aksi admin simulasi tersedia |
| Utama: `Memeriksa Berkas dari database`, `apakah Berkas lengkap ?`, `Mengirim notifikasi berkas kurang`, `Melengkapi berkas`, `Mengirim Berkas` | `payReturn`/`uploadReturnDocs`; status `PERLU_LENGKAPI_BERKAS` dan loop upload |
| Utama: `Mengubah status menjadi aktif`, `Menerbitkan Draft Surat Pengaktifan Digital`, `Mengirim Notifikasi Persetujuan` | `melanjutkanSetelahBerkasLengkap`; adapter Siakad, draft PDF dan notifikasi Pimpinan BAK |
| Utama: `Menandatangani Surat Pengaktifan secara digital`, `Mengirim Surat Pengaktifan Digital (PDF)`, `Mengirim Notifikasi`, `Menerima Surat Pengaktifan Kembali` | `signReturn`, PDF surat aktif, notifikasi terpisah dan event penerimaan mahasiswa |
| Utama: `Mengurus Persetujuan SKS`, `Mengisi KRS secara online`, `Selesai` | Call activity, `submitKrs`, validasi total SKS, dan penyelesaian |
| SKS: `Membutuhkan Persetujuan SKS`, `Menginput Berkas`, `menginput KTM` | `requestSks`; upload privat dua jenis dokumen dan event berurutan |
| SKS: `Mengambil Berkas Mahasiswa dalam database`, `Mengambil KTM Mahasiswa dalam database`, `Menghitung nominal sks otomatis`, `Mengirim notifikasi persetujuan prodi` | Pembacaan dokumen dari tabel, kalkulasi SKS, serta antrean dosen wali |
| SKS: `Mereview nominal sks`, `Memberi persetujuan SKS`, `Menetapkan SKS`, `Mengupdate SKS`, `Mengirim Notifikasi SKS` | `approveSks`; reviewer/catatan tercatat, Siakad diperbarui, notifikasi mahasiswa |
| SKS: `Mengecek Notifikasi SKS`, `Persetujuan SKS selesai` | `mencatatPengecekanNotifikasiSks`; event dibatasi ke mahasiswa pemilik |

## 4. Perilaku lama yang diubah

- Aksi gabungan `Setujui & tanda tangani` diganti dua langkah Pimpinan BAK berurutan.
- Approval hanya-Ya diganti keputusan Ya/Tidak. Penolakan memicu notifikasi dan revisi dengan attempt baru; approval terdahulu tidak ditimpa.
- Event gabungan SKS dan `PDF & Notifikasi` dipecah mengikuti task XML.
- Label event typo `menyerahan formulir secara online` diganti dengan label XML `menyerahkan formulir secara online`.

## 5. Migrasi dan dampak database

Tidak ada perubahan skema. Migrasi data `0006_sequential_approval_statuses.sql` mengubah status pengajuan lama yang masih gabungan apabila tepat satu cabang pada attempt aktif sudah disetujui; `current_step` disesuaikan ke cabang yang masih menunggu. Approval dan event lama tidak dihapus. `npm run db:migrate` berhasil menerapkan migrasi yang tersedia pada database lokal; seed idempoten berhasil. Data `PERLU_REVISI_PERSETUJUAN` hanya digunakan untuk revisi yang dibuat setelah perubahan ini.

## 6. Hasil verifikasi

| Pemeriksaan | Hasil nyata |
|---|---|
| `npm run lint` | Lulus (`eslint`, exit code 0). Dijalankan melalui npm CLI Node karena PowerShell memblokir wrapper `npm.ps1`. |
| `npx tsc --noEmit` | Pemeriksaan TypeScript ekuivalen lulus (`node node_modules/typescript/bin/tsc --noEmit`, exit code 0); wrapper `npx.ps1` diblokir Execution Policy. |
| `npm run build` | Lulus, Next.js 16.4.6; compile, type check, static generation, dan optimization selesai. |
| `npm run db:fresh` | Tidak dijalankan karena menghapus database lokal yang sudah ada. |
| `npm run db:migrate` | Lulus: `migrations applied successfully`. |
| `npm run db:seed` | Lulus: `Seed demo idempoten selesai.` |
| `npm run db:smoke` | Lulus: `Smoke workflow lulus: happy path, gateway paralel, timer, loop, UI role render, penolakan akses tanpa efek samping, dan 195 event cocok dengan 78 elemen BPMN.` Termasuk loop tanggungan, penolakan Kaprodi, validasi gagal, berkas aktivasi kurang, kontrol lintas role, dan urutan task yang dipisah. |
| `git diff --check` | Exit code 0; Git memberi peringatan konversi LF/CRLF pada beberapa file, tanpa whitespace error. |
| Runtime produksi | `npm run start` pada port 3100 siap; `/` memberi 307, `/login` 200, `/dashboard` 307 (belum login), `/api/tick` 401 tanpa secret. Port 3000 telah dipakai proses lain sehingga tidak dihentikan. |
| Console browser | Tidak dapat diperiksa: sesi ini tidak menyediakan browser/Playwright. Pemeriksaan HTTP dan log startup server dilakukan; tidak ada error startup. |

Seed dijalankan dan smoke dibersihkan setelah pengujian. `db:fresh` sengaja dihindari agar `data/app.db` dan data lokal tidak terhapus.

## 7. Pertanyaan terbuka (`BPMN-AMBIGU`)

1. **Spasi dalam nama XML:** beberapa task memiliki spasi/non-breaking space di awal/akhir atau di tengah. Kode verifier menormalkan whitespace; nama dan ejaan lainnya dipertahankan. Ini menjaga event terbaca tanpa mengubah XML.
2. **Penolakan pada satu cabang parallel:** XML meminta revisi tetapi tidak menjelaskan nasib approval cabang yang sudah Ya. Opsi konservatif yang dipilih: approval lama tetap ada di attempt lama; kedua cabang dimulai ulang pada attempt baru.
3. **Definisi berkas lengkap:** XML tidak merinci jenis berkas untuk gateway pengaktifan. Implementasi yang ada tetap mensyaratkan KTM dan berkas tambahan; keduanya dibaca dari tabel dokumen.
4. **Durasi timer cuti:** XML tidak menentukan durasi. Konfigurasi tanggal yang tersedia pada aplikasi dipertahankan; admin dapat mensimulasikan akhir masa cuti.
5. **Ejaan task `Mengrirm notifikasi ke pimpinan`:** typo memang ada pada atribut nama XML; label event mempertahankannya agar cocok dengan BPMN.

## 8. Yang tidak dapat dikerjakan atau diuji

- Console browser dan alur klik end-to-end melalui browser tidak diuji karena tidak ada browser automation tool di sesi ini. Smoke workflow menguji fungsi, otorisasi, dan rendering server-side; runtime dicek melalui HTTP.
- `db:fresh` tidak dijalankan karena akan menghapus database lokal yang sudah berisi data; sebagai gantinya `db:migrate` dan seed idempoten dijalankan berhasil.
