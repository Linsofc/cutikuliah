// ASSUMPTION: mahasiswa harus sudah mencapai semester dua sebelum mengambil cuti.
// ASSUMPTION: lama cuti per pengajuan dibatasi satu sampai dua semester.
// ASSUMPTION: alasan cuti wajib memiliki kategori dan panjang minimal 20 karakter.
// ASSUMPTION: ukuran dokumen dibatasi 5 MiB per berkas dan tipe yang diterima PDF/JPG/PNG.
export const RULES = { minimalSemester: 2, minimalLamaCuti: 1, maksimalLamaCuti: 2, minimalKarakterAlasan: 20, persentaseUktCuti: 0.25, ukuranMaksimalBerkas: 5 * 1024 * 1024 } as const;
// Dokumen yang diperiksa kembali saat cuti berakhir adalah surat orang tua yang dikirim bersama formulir awal.
export const BERKAS_FORMULIR_AWAL_WAJIB = ["surat_orang_tua"] as const;
// ASSUMPTION: nominal SKS memakai IPK × 6, lalu dibatasi pada 12–24 SKS.
export function hitungSks(ipk: number): number { return Math.max(12, Math.min(24, Math.floor(ipk * 6))); }
export function cekFormulir(input: { semester: number; lamaCuti: number; alasan: string; kategori: string }) {
 return [
  { jenis: "semester_saat_ini", lolos: input.semester >= RULES.minimalSemester, pesan: input.semester >= RULES.minimalSemester ? "Semester memenuhi syarat." : `Minimal semester ${RULES.minimalSemester}.` },
  { jenis: "lama_cuti", lolos: input.lamaCuti >= RULES.minimalLamaCuti && input.lamaCuti <= RULES.maksimalLamaCuti, pesan: `Lama cuti harus ${RULES.minimalLamaCuti}–${RULES.maksimalLamaCuti} semester.` },
  { jenis: "alasan_cuti", lolos: input.alasan.trim().length >= RULES.minimalKarakterAlasan && Boolean(input.kategori), pesan: `Alasan minimal ${RULES.minimalKarakterAlasan} karakter dan kategori wajib dipilih.` },
 ];
}
