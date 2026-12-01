# Audit BPMN dan Implementasi Revisi 2

Pemetaan ini mencakup start/end event, call activity, task, gateway, timer, sequence flow/join, message flow, lane, dan data store dari keempat XML. Nama BPMN mengikuti ejaan XML, termasuk kapitalisasi/typo yang memang ada pada sumber. Status awal merujuk kode sebelum revisi ini; status akhir merujuk implementasi setelah revisi.

| BPMN file | Lane/aktor | Task/gateway/event persis dari XML | Implementasi saat ini | Status awal | Perbaikan |
|---|---|---|---|---|---|
| `Proses_Utama.bpmn` | Mahasiswa | `Periode Pengajuan Cuti dibuka`; `Mengakses link formulir online` | periode pada rules; event pengajuan | CELAH | Periode tetap menjadi asumsi karena tidak ada aturan kalender di BPMN; akses dan pengajuan dicatat pada event. |
| `Proses_Utama.bpmn` | Mahasiswa | `Pengisian Formulir` (call activity); `menyerahan formulir secara online` | `ajukanCutiAction`, `submit`, `melanjutkanSetelahPembayaran25` | BUG | Penyerahan dilakukan sesudah end subprocess dan PDF surat pengajuan, tepat sebelum validasi otomatis. |
| `Proses_Utama.bpmn` | Sistem Cuti | `Validasi formulir otomatis` (call activity); `Apakah Valid?` | `jalankanValidasi`, tiga `leaveChecks` dan gateway `checks.every` | SESUAI | Validasi hanya dipanggil setelah PDF terbit; retry tetap dapat melanjutkan status menunggu validasi. |
| `Proses_Utama.bpmn` | Sistem Cuti | `Menyimpan biodata ke database` | `biodataSnapshot` dalam `jalankanValidasi` | SESUAI | Snapshot disimpan hanya pada hasil valid. |
| `Proses_Utama.bpmn` | Sistem Siakad | `Mengubah status secara otomatis di siakad` | `ubahStatusSiakad` dalam validasi | BUG | Task cuti hanya dijalankan sekali saat validasi lolos; `signLeave` tidak mengubah status Siakad lagi. |
| `Proses_Utama.bpmn` | Sistem Cuti | `Mengrirm notifikasi ke pimpinan` (XML) | `notifyRole("pimpinan_bak")` | SESUAI | Hanya Pimpinan BAK yang menerima notifikasi tanda tangan cuti. |
| `Proses_Utama.bpmn` | Pimpinan BAK | `Menyetujui dan tanda tangan digital` | `signLeave` | SESUAI | Policy dan server action membolehkan aksi hanya pada `MENUNGGU_TTD_PIMPINAN`. |
| `Proses_Utama.bpmn` | Sistem Cuti | `Mengarsip formulir menjadi arsip digital` | `arsipkanDokumen("arsip_digital")` | CELAH | PDF idempoten; pemantauan Admin dapat mencoba ulang otomatisasi jika penyimpanan gagal setelah tanda tangan. |
| `Proses_Utama.bpmn` | Mahasiswa | `Mengunduh arsip digital` | `/api/files/[id]` | SESUAI | Preview tidak mencatat event unduh; unduhan mahasiswa pemilik mencatat satu event dan memulai timer. |
| `Proses_Utama.bpmn` | Mahasiswa | `Menjalani Masa cuti` (timer); `Masa cuti selesai` | `memulaiMasaCutiDariUnduhan`, `prosesMasaCutiBerakhir` | BUG | Tanggal timer baru diisi setelah unduhan arsip aktual; tick/simulasi per ID idempoten, event mulai dan selesai dicatat. |
| `Proses_Utama.bpmn` | Sistem Cuti | `Mengirim Notifikasi cuti berakhir` | `prosesMasaCutiBerakhir`, notifier idempoten | SESUAI | Tagihan aktif kembali dan notifikasi tertaut dibuat dalam satu transaksi idempoten. |
| `Proses_Utama.bpmn` | Mahasiswa | `Membayar UKT` | `payReturn` | SESUAI | Tagihan dibayar satu kali; pemeriksaan dan loop berkas tidak meminta pembayaran ulang. |
| `Proses_Utama.bpmn` | Sistem Cuti | `Memeriksa Berkas dari database`; `apakah Berkas lengkap ?` | `payReturn`, `uploadReturnDocs` | SESUAI | Cek KTM dan berkas tambahan yang benar-benar tersimpan di database. |
| `Proses_Utama.bpmn` | Sistem Cuti | `Mengirim notifikasi berkas kurang` | notifikasi pada hasil cek tidak lengkap | SESUAI | Notifikasi hanya dikirim saat berkas belum lengkap. |
| `Proses_Utama.bpmn` | Mahasiswa | `Melengkapi berkas`; `Mengirim Berkas` | `lengkapiBerkasAction`, `uploadReturnDocs` | SESUAI | Riwayat versi dokumen dipertahankan; berkas kemudian diperiksa ulang. |
| `Proses_Utama.bpmn` | Sistem Siakad | `Mengubah status menjadi aktif` | `melanjutkanSetelahBerkasLengkap`, adapter Siakad | BUG | Perubahan aktif menunggu berkas lengkap dan draft surat siap; event dan status dikerjakan satu kali. |
| `Proses_Utama.bpmn` | Sistem Cuti | `Menerbitkan Draft Surat Pengaktifan Digital` | `arsipkanDokumen("draft_surat_pengaktifan")` | CELAH | PDF draft privat dibuat sebelum notifikasi dan antrean tanda tangan. |
| `Proses_Utama.bpmn` | Sistem Cuti | `Mengirim Notifikasi Persetujuan` | `melanjutkanSetelahBerkasLengkap` | SESUAI | Notifikasi tertaut hanya dikirim ke Pimpinan BAK setelah draft tersedia. |
| `Proses_Utama.bpmn` | Pimpinan BAK | `Menandatangani Surat Pengaktifan secara digital` | `signReturn` | SESUAI | Satu aksi pada status yang ditetapkan; hash, nama, waktu dicatat. |
| `Proses_Utama.bpmn` | Sistem Cuti | `Mengirim Surat Pengaktifan Digital (PDF) & Notifikasi` | `arsipkanDokumen("surat_pengaktifan")` | CELAH | PDF final dan notifikasi idempoten; dapat dipulihkan melalui fungsi teknis Admin. |
| `Proses_Utama.bpmn` | Mahasiswa | `Menerima Surat Pengaktifan Kembali` | unduh PDF final di `/api/files/[id]` | SESUAI | Event hanya muncul pada unduhan aktual mahasiswa pemilik. |
| `Proses_Utama.bpmn` | Mahasiswa | `Mengurus Persetujuan SKS` (call activity); `Mengisi KRS secara online`; `Selesai` | `requestSks`, `submitKrs` | BUG | KRS tidak lagi mencatat event pemeriksaan notifikasi; end event dicatat setelah KRS sukses. |
| `Proses_Utama.bpmn` | Sistem Cuti | `Apakah Valid?`; `apakah Berkas lengkap ?` (gateways) | gateway di engine berbasis semua cek/berkas DB | SESUAI | Hanya hasil otomatis yang mengarahkan loop; tidak ada keputusan penolakan manual. |
| `Proses_Utama.bpmn` | Semua lane | sequence flow, message flow, data store `Database`, `Siakad` | status SQLite, `process_events`, notifier, adapter Siakad | BUG | Urutan event dan pengiriman ke lane penerima diselaraskan; aksi teknis Admin tidak dicatat sebagai task BPMN. |
| `Proses_Pengisian_Formulir.bpmn` | Mahasiswa | `Mulai mengisi formulir`; `Membuka modul cuti`; `Mengupload surat orang tua,` | halaman pengajuan, unggahan privat, event pengajuan | SESUAI | Validasi upload dan path privat dipertahankan; ejaan event disamakan dengan XML. |
| `Proses_Pengisian_Formulir.bpmn` | Sistem Cuti | `Mengecek status bebas tanggungan`; `Apakah valid?` | baca `students.bebasTanggungan` ketika mengirim formulir | BUG | Aksi Admin `clearLiability` dihapus; Mahasiswa tidak dapat mengubah flag, dan hasil sumber dicatat tiap attempt. |
| `Proses_Pengisian_Formulir.bpmn` | Sistem Cuti/Mahasiswa | `Mengirim notifikasi tanggungan`; `Merevisi formulir` | notifier dan pengiriman ulang formulir | SESUAI | Loop merekam attempt tanpa menimpa hasil lama; flag tanggungan tidak diubah oleh workflow. |
| `Proses_Pengisian_Formulir.bpmn` | Sistem Cuti | `Menerbitkan tagihan UKT 25%`; `Mengirim notifikasi pada kaprodi dan fakultas` | `submit`, tagihan attempt, `notifyRole` | SESUAI | Notifikasi hanya pada Kaprodi/Fakultas sesuai prodi/fakultas mahasiswa. |
| `Proses_Pengisian_Formulir.bpmn` | Kaprodi/Fakultas | `Mengecek dan menyetujui pengajuan cuti` (dua cabang paralel) | `approveKaprodi`, `approveFakultas` dan tabel `approvals` per attempt | BUG | Opsi tolak dan status buatan dihapus; persetujuan wajib dua cabang dan setiap aktor hanya dapat memproses cabangnya sekali. |
| `Proses_Pengisian_Formulir.bpmn` | Gateway paralel | gateway split/join persetujuan | approvals per tahap, attempt, cakupan staff | SESUAI | Join terjadi hanya setelah Kaprodi dan Fakultas sama-sama menyetujui. |
| `Proses_Pengisian_Formulir.bpmn` | Sistem Cuti/Mahasiswa | `Mengirim notifikasi persetujuan dan tagihan`; `Membayar ukt 25%`; `Surat Pengajuan diterbitkan` | notifier, invoice, `melanjutkanSetelahPembayaran25`, PDF surat | BUG | PDF surat terbit sebelum penyerahan/validasi utama; penyimpanan PDF, event end, dan retry idempoten. |
| `Proses_Pengecekan_Formulir.bpmn` | Sistem Cuti | `Menerima Formulir`; `Mengecek Formulir` | `jalankanValidasi` | SESUAI | Otomatis dan hanya berjalan setelah pembayaran serta surat pengajuan. |
| `Proses_Pengecekan_Formulir.bpmn` | Sistem Cuti | `Melakukan pengecekan` (parallel split); `Semester saat ini`; `Lama cuti`; `Alasan Cuti`; parallel join; `Pengecekan Selesai`; `selesai` | tiga hasil `leaveChecks`, `cekFormulir`, join `checks.every` | SESUAI | Ketiga pemeriksaan ditulis per attempt beserta pesan kegagalan. |
| `Proses_Pengecekan_Formulir.bpmn` | Semua lane | sequence flow parallel, data store Database | SQLite dan event timeline | SESUAI | Join menunggu seluruh hasil; tidak ada aksi keputusan manual petugas. |
| `Proses_Persetujuan_SKS.bpmn` | Mahasiswa | `Membutuhkan Persetujuan SKS`; `Input berkas dan KTM pada sistem` | upload KTM/berkas, `requestSks` | BUG | Task dicatat sebelum aktivitas Sistem Cuti, dengan dokumen tersimpan dan pemilik terverifikasi. |
| `Proses_Persetujuan_SKS.bpmn` | Sistem Cuti | `Mengambil  Berkas dan KTM Mahasiswa dalam database`; `Menghitung nominal sks otomatis`; `Mengirim notifikasi persetujuan prodi` | baca dokumen, `hitungSks`, notifier Dosen Wali | SESUAI | Notifikasi ditujukan hanya kepada pembimbing yang ditugaskan. |
| `Proses_Persetujuan_SKS.bpmn` | Prodi/dosen wali | `Mereview nominal sks`; `Memberi persetujuan SKS` | `approveSks` | BUG | Review dan persetujuan terpisah dalam timeline; hanya wali mahasiswa terkait, dalam rentang SKS valid. |
| `Proses_Persetujuan_SKS.bpmn` | Sistem Cuti/Siakad | `Menetapkan dan Update SKS`; `Mengirim Notifikasi SKS` | adapter Siakad, notifier | SESUAI | Update dan notifikasi setelah persetujuan, dijalankan dalam transaksi yang sama. |
| `Proses_Persetujuan_SKS.bpmn` | Mahasiswa | `Mengecek Notifikasi SKS`; `Persetujuan SKS selesai` | tombol buka notifikasi dan `mencatatPengecekanNotifikasiSks` | BUG | Event hanya ketika notifikasi dibuka, idempoten, dan tidak lagi ditulis oleh pengiriman KRS. |
| `Proses_Persetujuan_SKS.bpmn` | Semua lane | start/end event, sequence flow, data store Database/Siakad | status SKS, notifikasi, `process_events` | SESUAI | Urutan input → hitung → review → persetujuan → Siakad/notifikasi → pemeriksaan mahasiswa dijaga. |

## Policy akses

| Role | Antrean/aksi yang tersedia |
|---|---|
| Mahasiswa | Pengajuan milik sendiri, pembayaran, berkas, SKS/KRS, dokumen milik sendiri. |
| Kaprodi | Cabang persetujuan Kaprodi saja untuk program studi yang sama; tanpa penolakan atau tanda tangan BAK. |
| Fakultas | Cabang persetujuan Fakultas saja untuk fakultas yang sama; tanpa penolakan atau tanda tangan BAK. |
| Pimpinan BAK | Tanda tangan cuti dan surat pengaktifan pada status yang tepat; tanpa aksi Kaprodi/Fakultas, review SKS, atau timer. |
| Dosen Wali | Review/persetujuan SKS untuk mahasiswa bimbingan; dokumen SKS dan surat pengaktifan yang relevan. |
| Admin Sistem | Pemantauan baca-saja, simulasi timer per ID, dan pemulihan otomatisasi; tidak dapat menjalankan persetujuan bisnis atau mengubah flag tanggungan. |

Policy aksi ada di `app/lib/auth/workflow-policy.ts`; cakupan dokumen dan pengajuan diperiksa server-side di `document-access.ts`, route berkas, dan workflow engine.

## Sisa pemeriksaan

- BPMN tidak menentukan jadwal periode pengajuan; konfigurasi masih menganggap periode terbuka.
- Pemeriksaan HTTP end-to-end dengan cookie sesi dan uji browser langsung tidak dijalankan dalam smoke test; fungsi policy dan backend diuji langsung, route dibangun oleh Next.js.
- Recovery otomatisasi membutuhkan Admin memilih aksi teknis setelah kegagalan; tidak ada worker terjadwal karena stack proyek tidak menjalankan worker latar belakang.
