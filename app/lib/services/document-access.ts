import type { Role } from "@/app/lib/auth/session";

export type AccessContext = {
 role: Role;
 userId: string;
 ownerId: string;
 status: string;
 documentKind?: string;
 programStudi?: string | null;
 fakultas?: string | null;
 studentProgramStudi?: string;
 studentFakultas?: string;
 dosenWaliId?: string | null;
};

export function isActualStudentDownload(download: boolean, role: Role, userId: string, ownerId: string) {
 return download && role === "mahasiswa" && userId === ownerId;
}

const phases: Record<string, number> = {
 DRAFT: 0, MENUNGGU_CEK_TANGGUNGAN: 0, PERLU_REVISI_TANGGUNGAN: 0, PERLU_REVISI_PERSETUJUAN: 0,
 MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS: 0, MENUNGGU_PERSETUJUAN_KAPRODI: 0, MENUNGGU_PERSETUJUAN_FAKULTAS: 0, MENUNGGU_PEMBAYARAN_UKT_25: 0,
 MENUNGGU_VALIDASI_FORMULIR: 1, PERLU_PERBAIKAN_FORMULIR: 1,
 MENUNGGU_PERSETUJUAN_PIMPINAN: 2, MENUNGGU_TTD_PIMPINAN: 2, MASA_CUTI: 3, CUTI_BERAKHIR: 3,
 MENUNGGU_PEMERIKSAAN_BERKAS: 4, PERLU_LENGKAPI_BERKAS: 4,
 MENUNGGU_TTD_SURAT_PENGAKTIFAN: 4, PROSES_SKS: 5,
 MENUNGGU_REVIEW_SKS: 5, MENUNGGU_NOTIFIKASI_SKS: 5, SELESAI: 5,
};
const documentKinds: Record<Role, string[]> = {
 mahasiswa: ["surat_orang_tua", "ktm", "berkas_tambahan", "ktm_sks", "berkas_sks", "surat_pengajuan", "arsip_digital", "draft_surat_pengaktifan", "surat_pengaktifan"],
 kaprodi: ["surat_orang_tua", "surat_pengajuan"],
 fakultas: ["surat_orang_tua", "surat_pengajuan"],
 pimpinan_bak: ["surat_orang_tua", "surat_pengajuan", "arsip_digital", "ktm", "berkas_tambahan", "draft_surat_pengaktifan", "surat_pengaktifan"],
 dosen_wali: ["ktm_sks", "berkas_sks", "surat_pengaktifan"],
 admin: ["surat_orang_tua", "ktm", "berkas_tambahan", "ktm_sks", "berkas_sks", "surat_pengajuan", "arsip_digital", "surat_pengaktifan"],
};
const approvalStarted = new Set(["MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS", "MENUNGGU_PERSETUJUAN_KAPRODI", "MENUNGGU_PERSETUJUAN_FAKULTAS", "PERLU_REVISI_PERSETUJUAN", "MENUNGGU_PEMBAYARAN_UKT_25", "MENUNGGU_VALIDASI_FORMULIR", "PERLU_PERBAIKAN_FORMULIR", "MENUNGGU_PERSETUJUAN_PIMPINAN", "MENUNGGU_TTD_PIMPINAN", "MASA_CUTI", "CUTI_BERAKHIR", "MENUNGGU_PEMERIKSAAN_BERKAS", "PERLU_LENGKAPI_BERKAS", "MENUNGGU_TTD_SURAT_PENGAKTIFAN", "PROSES_SKS", "MENUNGGU_REVIEW_SKS", "MENUNGGU_NOTIFIKASI_SKS", "SELESAI"]);

export function canViewRequest(ctx: AccessContext): boolean {
 if (ctx.role === "admin") return true;
 if (ctx.role === "mahasiswa") return ctx.userId === ctx.ownerId;
 const phase = phases[ctx.status] ?? -1;
 if (ctx.role === "kaprodi") return approvalStarted.has(ctx.status) && Boolean(ctx.programStudi) && ctx.programStudi === ctx.studentProgramStudi;
 if (ctx.role === "fakultas") return approvalStarted.has(ctx.status) && Boolean(ctx.fakultas) && ctx.fakultas === ctx.studentFakultas;
 if (ctx.role === "pimpinan_bak") return phase >= 2;
 if (ctx.role === "dosen_wali") return ["PROSES_SKS", "MENUNGGU_REVIEW_SKS", "MENUNGGU_NOTIFIKASI_SKS", "SELESAI"].includes(ctx.status) && ctx.dosenWaliId === ctx.userId;
 return false;
}
export function canViewDocument(ctx: AccessContext): boolean {
 if (!canViewRequest(ctx)) return false;
 if (ctx.role === "admin") return true;
 if (!ctx.documentKind || !documentKinds[ctx.role].includes(ctx.documentKind)) return false;
 if (ctx.role === "kaprodi" || ctx.role === "fakultas") return (phases[ctx.status] ?? -1) >= 0;
 if (ctx.role === "pimpinan_bak") return (phases[ctx.status] ?? -1) >= 2;
 if (ctx.role === "dosen_wali") return (phases[ctx.status] ?? -1) >= 5;
 return true;
}
