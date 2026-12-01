# Audit BPMN dan Kode

Audit dibuat sebelum perubahan berdasarkan empat file BPMN. Label task di kolom pertama mengikuti nama pada XML; status menunjukkan kondisi akhir implementasi ini.

| Elemen BPMN | Padanan kode | Status akhir | Catatan |
|---|---|---|---|
| Periode Pengajuan Cuti dibuka | Route formulir mahasiswa | CELAH | Periode selalu diasumsikan terbuka; BPMN tidak menyediakan konfigurasi periode. |
| Mengakses link formulir online | `submit` dan halaman pengajuan | CELAH | Dicatat saat formulir dikirim, bukan pada page view pertama. |
| Pengisian Formulir | `actions.ts`, `workflow/engine.ts` | SESUAI | Data dan unggahan disimpan di SQLite/storage privat. |
| Membuka modul cuti | Event pada `submit`; panel biodata | SESUAI | Biodata konfirmasi tampil sebelum pengiriman. |
| Mengupload surat orang tua | `saveUpload`, event upload | SESUAI | Path relatif, tipe/ukuran diperiksa, versi lama dipertahankan. |
| Mengecek status bebas tanggungan | `transisi("submit")` | SESUAI | Dibaca dari baris mahasiswa; attempt pengajuan eksplisit. |
| Apakah valid? (tanggungan) | Cabang `submit` | SESUAI | Cabang tidak lolos menuju loop revisi. |
| Mengirim notifikasi tanggungan | `notifyStudent` | SESUAI | Tautan mengarah ke pengajuan terkait. |
| Merevisi formulir | `reviseLiability` | SESUAI | Tidak mengubah flag tanggungan; admin mencatat konfirmasi universitas. |
| Menerbitkan tagihan UKT 25% | `submit` | SESUAI | Tagihan bernilai 25% dan memakai nomor attempt. |
| Mengirim notifikasi pada kaprodi dan fakultas | `notifyRole` | SESUAI | Penerima difilter dengan prodi/fakultas. |
| Mengecek dan menyetujui pengajuan cuti (Kaprodi/Fakultas) | `approveKaprodi`, `approveFakultas` | SESUAI | Server memeriksa cakupan; aksi cabang selesai tidak ditampilkan lagi. |
| Gateway join persetujuan | Approval per `attempt` | SESUAI | Join hanya setelah kedua cabang menyetujui; cabang menunggu dibatalkan saat cabang lain menolak. |
| Mengirim notifikasi persetujuan dan tagihan | `approve*`, `notifyStudent` | SESUAI | URL menyertakan ID pengajuan. |
| Membayar UKT 25% | `pay25` | SESUAI | Membayar satu tagihan terbit, lalu validasi otomatis berjalan sebagai nested transaction. |
| Surat Pengajuan diterbitkan | `arsipkanDokumen("surat_pengajuan")` | SESUAI | PDF idempoten disimpan privat dan tampil di daftar dokumen. |
| Menyerahkan formulir secara online | event di `pay25` | SESUAI | Diletakkan setelah pembayaran dan sebelum validasi. |
| Validasi formulir otomatis | `jalankanValidasi` | SESUAI | Dipanggil otomatis di dalam transaksi alur `pay25`. |
| Menerima Formulir; Mengecek Formulir | `jalankanValidasi` | SESUAI | Event masuk ke timeline. |
| Semester saat ini; Lama cuti; Alasan Cuti; Pengecekan Selesai | Pemeriksaan `cekFormulir` | SESUAI | Semua hasil dan pesan disimpan untuk attempt yang berlaku. |
| Apakah Valid? (formulir) | Gateway `checks.every` | SESUAI | Lanjut hanya jika ketiga cek berhasil. |
| Mengirim notifikasi perbaikan; Memperbaiki formulir | engine dan form aksi | SESUAI | Loop mempertahankan hasil pemeriksaan sebelumnya. |
| Menyimpan biodata ke database | `biodataSnapshot` saat valid | SESUAI | Snapshot menjadi sumber informasi PDF. |
| Mengubah status secara otomatis di siakad | adapter `siakad.ts` | SESUAI | Dijalankan ketika validasi lolos dan dicatat sebagai Sistem Siakad. |
| Mengirim notifikasi ke pimpinan | `notifyRole("pimpinan_bak")` | SESUAI | Ditautkan ke pengajuan. |
| Menyetujui dan tanda tangan digital | `signLeave` | SESUAI | Menyimpan nama, waktu, hash, dan nomor surat. |
| Mengarsip formulir menjadi arsip digital | `arsipkanDokumen` | CELAH | Pembuatan idempoten; kegagalan PDF setelah transisi tanda tangan belum punya worker retry otomatis. |
| Mengunduh arsip digital | `/api/files/[id]` | SESUAI | Hanya unduhan pertama pemilik menulis event BPMN; preview tidak mencatat event. |
| Menjalani masa cuti; Masa cuti selesai | `prosesMasaCutiBerakhir` | SESUAI | Query hanya mengambil tanggal yang jatuh tempo; transisi idempoten. |
| Mengirim Notifikasi cuti berakhir | fungsi timer | SESUAI | Membuat tagihan aktif kembali berstatus `terbit` dan mengirim notifikasi tertaut. |
| Membayar UKT | `payReturn` | SESUAI | Pembayaran hanya sekali dari status `CUTI_BERAKHIR`; loop berkas tidak membayar ulang. |
| Memeriksa Berkas dari database; Apakah berkas lengkap? | `payReturn`, `uploadReturnDocs` | SESUAI | Cek KTM dan berkas tambahan yang tersimpan. |
| Mengirim notifikasi berkas kurang; Melengkapi berkas; Mengirim Berkas | engine dan aksi unggah | SESUAI | Unggah boleh sebelum pemeriksaan atau setelah diminta, versi dokumen disimpan. |
| Mengubah status menjadi aktif | adapter `siakad.ts` | SESUAI | Hanya sesudah berkas lengkap. |
| Menerbitkan Draft Surat Pengaktifan Digital; Mengirim Notifikasi Persetujuan | engine/notifier | SESUAI | Pimpinan menerima antrean bertaut sebelum tanda tangan. |
| Menandatangani Surat Pengaktifan secara digital | `signReturn` | SESUAI | Hash, nama, dan waktu tersimpan. |
| Mengirim Surat Pengaktifan Digital (PDF) & Notifikasi | `arsipkanDokumen` | SESUAI | PDF dibuat idempoten; mahasiswa diberi tautan. |
| Menerima Surat Pengaktifan Kembali | `/api/files/[id]` | SESUAI | Dicatat pada unduhan pertama mahasiswa pemilik. |
| Mengurus Persetujuan SKS | `requestSks` | SESUAI | Tahap SKS memakai jenis dokumen terpisah. |
| Input berkas dan KTM pada sistem; Mengambil Berkas dan KTM Mahasiswa dalam database | `ajukanSksAction`, `requestSks` | SESUAI | KTM/berkas SKS dibaca dari DB dan dapat dipratinjau reviewer. |
| Menghitung nominal sks otomatis | `hitungSks` | SESUAI | Rentang hasil dan review sama-sama 12–24. |
| Mengirim notifikasi persetujuan prodi | `notifyRole("dosen_wali")` | SESUAI | Hanya Dosen Wali mahasiswa terkait yang diberi notifikasi. |
| Mereview nominal sks; Memberi persetujuan SKS | `approveSks` | SESUAI | Memeriksa relasi bimbingan dan alasan saat nominal disesuaikan. |
| Menetapkan dan Update SKS; Mengirim Notifikasi SKS | engine dan adapter Siakad | SESUAI | Menetapkan SKS dan mengirim notifikasi tertaut. |
| Mengecek Notifikasi SKS | aksi tandai telah dibaca | CELAH | Event idempoten dicatat saat mahasiswa menandai notifikasi SKS dibaca, belum otomatis saat sekadar membuka halaman. |
| Mengisi KRS secara online; End event Selesai | `KrsPicker`, `submitKrs` | SESUAI | Checkbox menampilkan total; server juga mensyaratkan total tepat. |
| Message flow antarpool | event workflow dan notifier | SESUAI | Pesan antarpelaku direpresentasikan oleh transisi/event dan notifikasi in-app. |
| Data store Database dan Siakad | Drizzle/SQLite, `siakad.ts` | SESUAI | Migrasi 0004 mempertahankan data lama; data Siakad disimpan lewat adapter lokal. |

## Celah yang tersisa

- Tidak ada pengaturan periode pengajuan pada BPMN; form saat ini selalu tersedia.
- Event `Mengakses link formulir online` belum direkam pada kunjungan pertama halaman.
- Jika generasi PDF gagal setelah status tanda tangan berhasil berubah, belum ada retry otomatis terjadwal.
- Event `Mengecek Notifikasi SKS` direkam pada aksi tandai dibaca, bukan pada page view.
- Pemeriksaan HTTP end-to-end dengan cookie sesi belum dijalankan; smoke menguji fungsi akses murni, sementara endpoint menerapkan matriks yang sama.
