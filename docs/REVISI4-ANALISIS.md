# Analisis Kesenjangan REVISI4

Audit awal berdasarkan empat XML BPMN di `docs/bpmn/`, skema, workflow, policy, services, server actions, halaman dashboard, dan smoke script yang ada. Branch aktif `main`; `git status` awal menunjukkan hanya `REVISI4.md` sebagai untracked. Tidak ada perubahan lokal terlacak yang akan ditimpa.

## Traceability awal

| Proses BPMN | Elemen BPMN (nama persis) | Aktor/Lane | Kondisi di kode saat ini | Status | File terkait | Tindakan |
|---|---|---|---|---|---|---|
| Utama | `Pengisian Formulir` | Mahasiswa | Formulir tersedia di `/mahasiswa/ajukan` | Sudah sesuai | `app/(dashboard)/mahasiswa/ajukan/page.tsx`, `app/lib/actions.ts` | Pertahankan; sesuaikan event dan revisi |
| Pengisian | `Mengecek status bebas tanggungan` → `Apakah valid?` | Sistem Cuti | Ada pemeriksaan dan loop revisi tanggungan | Sudah sesuai | `app/lib/workflow/engine.ts` | Pastikan nama event dan riwayat attempt tepat |
| Pengisian | `Menerbitkan tagihan UKT 25%` | Sistem Cuti | Invoice diterbitkan pada jalur valid | Sudah sesuai | `app/lib/workflow/engine.ts`, `app/db/schema.ts` | Pertahankan, cek attempt setelah penolakan |
| Pengisian | `Mengecek pengajuan cuti`, `Menyetujui pengajuan cuti`, `Apakah disetujui?` | Kaprodi | Aksi hanya menyetujui; task dan cabang penolakan tidak terwakili | Beda | `app/lib/workflow/engine.ts`, `app/lib/auth/workflow-policy.ts`, dashboard | Tambah keputusan Ya/Tidak, catatan wajib saat menolak |
| Pengisian | `Mengecek pengajuan cuti`, `Menyetujui Pengajuan Cuti`, `Apakah disetujui?` | Fakultas | Aksi hanya menyetujui; task/cabang penolakan tidak terwakili | Beda | Sama seperti di atas | Tambah jalur penolakan dan event sesuai XML |
| Pengisian | `Mengirim Notifikasi revisi` → `Merevisi formulir` | Sistem Cuti → Mahasiswa | Belum ada perilaku penolakan cabang; submit ulang tidak mengakomodasi status revisi persetujuan | Belum ada | `engine.ts`, `actions.ts`, dashboard, form pengajuan | Tambahkan notifikasi, status revisi, serta percobaan baru dengan approval paralel bersih |
| Pengisian | Parallel fork/join Kaprodi dan Fakultas | Kaprodi + Fakultas | Dua approval dicatat dan jalur pembayaran menunggu dua persetujuan | Beda | `engine.ts`, `schema.ts` | Pertahankan join; perlu reset cabang per attempt dan salah satu penolakan memicu revisi |
| Utama | `Validasi formulir otomatis`, `Mengecek Formulir`, `Semester saat ini`, `Lama cuti`, `Alasan Cuti`, `Pengecekan Selesai` | Sistem Cuti | Validasi dan hasil cek tersedia melalui automation/helper | Sudah sesuai | `validasi.ts`, `rules.ts`, `automation.ts` | Verifikasi event berurutan dan label persis XML |
| Utama | `Menyimpan berkas ke database` | Sistem Cuti | Ada penyimpanan dokumen/form data, tetapi perlu cek nama event | Beda | `engine.ts`, `pengajuan.ts` | Catat label persis `Menyimpan berkas ke database` |
| Utama | `Mengubah status secara otomatis di siakad` | Sistem Siakad | Adapter Siakad tersedia | Sudah sesuai | `services/siakad.ts`, workflow | Pastikan event otomatis tercatat dengan aktor Sistem Siakad |
| Utama | `Mengrirm notifikasi ke pimpinan` | Sistem Cuti | Notifikasi pimpinan tersedia; label perlu dipastikan persis typo XML | Beda | `engine.ts`, `notifier.ts` | Cocokkan ejaan dengan atribut XML |
| Utama | `Menyetujui pengajuan cuti` → `Menanda tangani digital` | Pimpinan BAK | Satu aksi `signLeave` menggabungkan persetujuan dan tanda tangan | Beda | `engine.ts`, `workflow-policy.ts`, dashboard | Pisahkan state/aksi/event berurutan; hanya Pimpinan BAK |
| Utama | `Mengarsip formulir menjadi arsip digital` → `Mengunduh arsip digital` | Sistem Cuti → Mahasiswa | PDF arsip dan unduh privat telah tersedia | Sudah sesuai | `services/pdf.ts`, `api/files/[id]/route.ts`, dashboard | Pastikan event task exact dan akses terotorisasi |
| Utama | `Menjalani Masa cuti` → `Masa cuti selesai` → `Mengirim Notifikasi cuti berakhir` | Mahasiswa → Sistem Cuti | Timer tersedia, dipanggil helper/tick | Sudah sesuai | `masa-cuti.ts`, `api/tick/route.ts` | Cocokkan urutan event dan pemicu timer |
| Utama | `Membayar UKT` → `Memeriksa Berkas dari database` → `apakah Berkas lengkap ?` | Mahasiswa/Sistem Cuti | Pemeriksaan dan loop berkas tersedia | Sudah sesuai | `engine.ts`, `pengaktifan.ts`, `actions.ts` | Verifikasi nama task, event cabang, riwayat dokumen |
| Utama | `Mengubah status menjadi aktif`, `Menerbitkan Draft Surat Pengaktifan Digital`, `Mengirim Notifikasi Persetujuan` | Sistem Siakad/Cuti | Helper pengaktifan menangani sebagian langkah otomatis | Sudah sesuai | `pengaktifan.ts`, `services/siakad.ts`, `services/notifier.ts` | Pastikan urutan dan event setiap langkah |
| Utama | `Mengirim Surat Pengaktifan Digital (PDF)` → `Mengirim Notifikasi` | Sistem Cuti | PDF/notifikasi ada, kesesuaian pemisahan event belum ada | Beda | `pengaktifan.ts`, `services/pdf.ts`, `notifier.ts` | Catat dua task terpisah dan berurutan |
| SKS | `Menginput Berkas` → `menginput KTM` | Mahasiswa | Satu event gabungan `Input berkas dan KTM pada sistem` | Beda | `engine.ts`, `actions.ts`, dashboard | Pisahkan upload/event berkas dan KTM berurutan |
| SKS | `Mengambil Berkas Mahasiswa dalam database` → `Mengambil KTM Mahasiswa dalam database` | Sistem Cuti | Belum tercatat sebagai dua event eksplisit | Belum ada | `sks.ts`, `engine.ts` | Tambahkan dua event baca berkas yang berurutan |
| SKS | `Menghitung nominal sks otomatis` → `Mengirim notifikasi persetujuan prodi` | Sistem Cuti | Hitungan dan notifikasi tersedia | Sudah sesuai | `sks.ts`, `rules.ts`, `notifier.ts` | Pastikan urutan event persis XML |
| SKS | `Mereview nominal sks` → `Memberi persetujuan SKS` | Prodi/dosen wali | Persetujuan tersedia, event review/approval perlu dicek | Beda | `sks.ts`, dashboard | Pisahkan task review dan keputusan persetujuan |
| SKS | `Menetapkan SKS` → `Mengupdate SKS` → `Mengirim Notifikasi SKS` | Sistem Cuti | Penetapan/update masih satu rangkaian/event gabungan | Beda | `sks.ts`, `services/siakad.ts` | Catat ketiga task berurutan; update Siakad pada task update |

## Role/Lane BPMN vs role kode

| BPMN | Role di kode | Hasil |
|---|---|---|
| Mahasiswa / Pengaju Cuti | `mahasiswa` | Cocok |
| Pimpinan BAK | `pimpinan_bak` | Cocok dan terpisah dari admin |
| Sistem Cuti | Tidak menjadi akun; event memakai aktor string `Sistem Cuti` | Cocok sebagai aksi server |
| Sistem Siakad | Adapter; event memakai aktor string `Sistem Siakad` | Cocok sebagai aksi server |
| Kaprodi | `kaprodi` | Cocok, keputusan menolak belum ada |
| Fakultas | `fakultas` | Cocok, keputusan menolak belum ada |
| Prodi/dosen wali | `dosen_wali` | Cocok |
| Admin | `admin` | Operasional aplikasi, bukan lane BPMN; akses persetujuan bisnis harus tetap ditolak |

## Status/state saat ini vs kebutuhan

Kode sudah memiliki state pengajuan, validasi, cuti, aktivasi, SKS, dan KRS, termasuk `PERLU_REVISI_TANGGUNGAN`, `PERLU_PERBAIKAN_FORMULIR`, dan `PERLU_LENGKAPI_BERKAS`. Namun state `MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS` saat ini tidak membedakan hasil tiap cabang yang ditolak; belum ada status untuk `Merevisi formulir` akibat penolakan. `MENUNGGU_TTD_PIMPINAN` menggabungkan `Menyetujui pengajuan cuti` dan `Menanda tangani digital`. SKS juga menggabungkan task input berkas/KTM dan tidak menampilkan pembacaan serta penetapan/update sebagai event terpisah. Keadaan-keadaan ini akan direvisi tanpa menghapus riwayat event/attempt yang sudah tersimpan.

## Pertanyaan terbuka / BPMN-AMBIGU

1. Pada XML, beberapa nama task memiliki spasi/non-breaking space di tepi (`Menanda tangani digital`, `Mengambil  Berkas Mahasiswa dalam database`, `Menetapkan SKS `), sementara ringkasan revisi menormalkan spasi. Untuk event, gunakan teks nama XML setelah trim whitespace tepi; pertahankan ejaan dan kapitalisasi internal.
2. XML Pengisian Formulir menghubungkan cabang penolakan paralel menuju notifikasi revisi; tidak dijelaskan apakah keputusan cabang lain yang sudah `Ya` dibatalkan. Opsi konservatif: simpan approval lama di attempt lama dan mulai ulang kedua cabang di attempt baru.
3. XML tidak menetapkan isi/format berkas yang membuat gateway `apakah Berkas lengkap ?` bernilai lengkap. Pertahankan daftar berkas yang disyaratkan implementasi yang sudah ada dan tampilkan secara eksplisit.
4. XML tidak menetapkan kapan durasi timer cuti dihitung. Pertahankan tanggal mulai/akhir yang saat ini tersimpan; perubahan aturan memerlukan keputusan bisnis di luar XML.

## Rencana implementasi

1. Tambah migrasi aman untuk kolom attempt/state atau metadata yang benar-benar diperlukan.
2. Perbaiki workflow/policy agar seluruh aksi melakukan pemeriksaan role, cakupan, dan status di server serta menyimpan event task XML.
3. Tambahkan aksi revisi penolakan Kaprodi/Fakultas dan pemisahan persetujuan/tanda tangan Pimpinan BAK.
4. Pisahkan event upload/pembacaan berkas dan KTM, serta penetapan/update SKS.
5. Sesuaikan server actions dan UI yang terkait; perbarui smoke workflow untuk happy path, loop, dan kontrol akses.
6. Jalankan seluruh perintah verifikasi yang diminta dan catat output apa adanya di `docs/REVISI4-HASIL.md`.
