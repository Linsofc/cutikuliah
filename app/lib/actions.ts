"use server";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import fs from "node:fs/promises";
import path from "node:path";
import { and, desc, eq, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/app/db/client";
import { documents, leaveRequests, notifications, students, users } from "@/app/db/schema";
import { clearSession, requireUser, setSession } from "@/app/lib/auth/session";
import { prosesMasaCutiBerakhir } from "@/app/lib/workflow/masa-cuti";
import { membayarUktPengaktifan, mengirimBerkasPengaktifan, menandatanganiSuratPengaktifan, melanjutkanSetelahBerkasLengkap } from "@/app/lib/workflow/pengaktifan";
import { membayarUkt25, melanjutkanSetelahPembayaran25, menguploadSuratOrangTua, menandatanganiPersetujuanCuti, menyetujuiOlehFakultas, menyetujuiOlehKaprodi } from "@/app/lib/workflow/pengajuan";
import { mengajukanPersetujuanSks, mengisiKrs, menyetujuiNominalSks, mencatatPengecekanNotifikasiSks } from "@/app/lib/workflow/sks";
import { arsipkanDokumen } from "@/app/lib/services/pdf";
import { RULES } from "@/app/lib/rules";
import type { Session } from "@/app/lib/auth/session";

const MAX_FILE_SIZE = RULES.ukuranMaksimalBerkas;
const fileTypes: Record<string, { mime: string; kind: string }> = {
 ".pdf": { mime: "application/pdf", kind: "pdf" },
 ".jpg": { mime: "image/jpeg", kind: "jpg" },
 ".jpeg": { mime: "image/jpeg", kind: "jpg" },
 ".png": { mime: "image/png", kind: "png" },
};
async function readValidatedUpload(file: FormDataEntryValue | null, required = false) {
 if (!(file instanceof File) || file.size === 0) {
  if (required) throw new Error("Pilih semua dokumen yang diwajibkan.");
  return null;
 }
 const ext = path.extname(file.name).toLowerCase();
 const allowed = fileTypes[ext];
 if (!allowed || file.size > MAX_FILE_SIZE || (file.type && file.type !== allowed.mime)) throw new Error("Berkas harus berupa PDF/JPG/PNG dan maksimal 5 MB.");
 const bytes = new Uint8Array(await file.arrayBuffer());
 const isPdf = allowed.kind === "pdf" && new TextDecoder().decode(bytes.slice(0, 5)) === "%PDF-";
 const isJpg = allowed.kind === "jpg" && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
 const isPng = allowed.kind === "png" && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((byte, index) => bytes[index] === byte);
 if (!isPdf && !isJpg && !isPng) throw new Error("Isi berkas tidak cocok dengan format PDF/JPG/PNG.");
 return { file, ext, allowed, bytes };
}
async function validateUploads(entries: (FormDataEntryValue | null)[], required: boolean) {
 for (const entry of entries) await readValidatedUpload(entry, required);
}
async function saveUpload(file: FormDataEntryValue | null, requestId: string, jenis: string, actor: Session) {
 const validated = await readValidatedUpload(file);
 if (!validated) return false;
 const { file: validFile, ext, allowed, bytes } = validated;
 const safeName = `${randomUUID()}${ext}`;
 const directory = path.join(process.cwd(), "storage");
 const filePath = path.join(directory, safeName);
 try {
  await fs.mkdir(directory, { recursive: true });
  await fs.writeFile(filePath, bytes);
  const previous = db.select().from(documents).where(and(eq(documents.requestId, requestId), eq(documents.jenis, jenis))).orderBy(desc(documents.versi)).get();
  db.insert(documents).values({ id: randomUUID(), requestId, jenis, versi: (previous?.versi ?? 0) + 1, namaFile: validFile.name, path: safeName, mime: allowed.mime, ukuran: validFile.size, uploadedBy: actor.userId }).run();
 }
 catch (error) { await fs.rm(filePath, { force: true }); throw error; }
 return true;
}
function getOwnedRequest(requestId: string, actor: Session) {
 const request = db.select().from(leaveRequests).where(eq(leaveRequests.id, requestId)).get();
 if (!request) throw new Error("Pengajuan tidak ditemukan.");
 const student = db.select().from(students).where(eq(students.id, request.studentId)).get();
 if (!student || student.userId !== actor.userId) throw new Error("Pengajuan bukan milik Anda.");
 return { request, student };
}
function refresh() { revalidatePath("/dashboard"); revalidatePath("/notifikasi"); revalidatePath("/mahasiswa/ajukan"); }

export async function loginAction(form: FormData) {
 const parsed = z.object({ email: z.string().trim().email().transform((email) => email.toLowerCase()), password: z.string().min(1) }).safeParse({ email: form.get("email"), password: form.get("password") });
 if (!parsed.success) redirect("/login?error=Masukkan%20email%20dan%20kata%20sandi");
 const user = db.select().from(users).where(eq(users.email, parsed.data.email)).get();
 if (!user || !(await bcrypt.compare(parsed.data.password, user.passwordHash))) redirect("/login?error=Email%20atau%20kata%20sandi%20salah");
 await setSession({ userId: user.id, nama: user.nama, role: user.role, email: user.email });
 redirect("/dashboard");
}
export async function logoutAction() { await clearSession(); redirect("/login"); }

const requestInput = z.object({ semester: z.coerce.number().int().min(1).max(20), lama: z.coerce.number().int().min(RULES.minimalLamaCuti).max(RULES.maksimalLamaCuti), alasan: z.string().trim().min(RULES.minimalKarakterAlasan, `Alasan minimal ${RULES.minimalKarakterAlasan} karakter.`).max(2000), kategori: z.enum(["kesehatan", "ekonomi", "keluarga", "lainnya"]) });
export async function ajukanCutiAction(form: FormData) {
 const actor = await requireUser(["mahasiswa"]);
 const input = requestInput.safeParse({ semester: form.get("semester"), lama: form.get("lama"), alasan: form.get("alasan"), kategori: form.get("kategori") });
 if (!input.success) throw new Error("Periksa kembali data pengajuan cuti.");
 await validateUploads([form.get("suratOrangTua")], true);
 const student = db.select().from(students).where(eq(students.userId, actor.userId)).get();
 if (!student) throw new Error("Profil mahasiswa untuk akun ini belum tersedia. Hubungi admin Sistem Cuti untuk menghubungkan akun dengan data mahasiswa.");
 let request = db.select().from(leaveRequests).where(and(eq(leaveRequests.studentId, student.id), ne(leaveRequests.status, "SELESAI"))).orderBy(desc(leaveRequests.createdAt)).get();
 if (request && !["DRAFT", "PERLU_REVISI_TANGGUNGAN", "PERLU_PERBAIKAN_FORMULIR"].includes(request.status)) throw new Error("Pengajuan sudah melewati tahap pengisian dan tidak dapat diubah.");
 if (!request) {
  const id = randomUUID();
  db.insert(leaveRequests).values({ id, studentId: student.id, semesterCuti: input.data.semester, lamaCuti: input.data.lama, alasan: input.data.alasan, kategoriAlasan: input.data.kategori }).run();
  request = db.select().from(leaveRequests).where(eq(leaveRequests.id, id)).get()!;
 } else db.update(leaveRequests).set({ semesterCuti: input.data.semester, lamaCuti: input.data.lama, alasan: input.data.alasan, kategoriAlasan: input.data.kategori, updatedAt: new Date().toISOString() }).where(eq(leaveRequests.id, request.id)).run();
 if (!request) throw new Error("Pengajuan gagal dibuat.");
 await saveUpload(form.get("suratOrangTua"), request.id, "surat_orang_tua", actor);
 menguploadSuratOrangTua(actor, request.id);
 refresh();
}

export async function lengkapiBerkasAction(form: FormData) {
 const actor = await requireUser(["mahasiswa"]);
 const id = z.string().uuid().parse(form.get("requestId"));
 const { request } = getOwnedRequest(id, actor);
 if (!["CUTI_BERAKHIR", "PERLU_LENGKAPI_BERKAS"].includes(request.status)) throw new Error("Berkas hanya dapat diunggah saat proses pengaktifan kembali.");
 await validateUploads([form.get("ktm"), form.get("berkasTambahan")], false);
 await saveUpload(form.get("ktm"), id, "ktm", actor);
 await saveUpload(form.get("berkasTambahan"), id, "berkas_tambahan", actor);
 if (request.status === "PERLU_LENGKAPI_BERKAS") mengirimBerkasPengaktifan(actor, id);
 const refreshed = db.select().from(leaveRequests).where(eq(leaveRequests.id, id)).get();
 if (refreshed?.status === "MENUNGGU_PEMERIKSAAN_BERKAS") await melanjutkanSetelahBerkasLengkap(id);
 refresh();
}

export async function ajukanSksAction(form: FormData) {
 const actor = await requireUser(["mahasiswa"]);
 const id = z.string().uuid().parse(form.get("requestId"));
 const { request } = getOwnedRequest(id, actor);
 if (request.status !== "PROSES_SKS") throw new Error("Pengajuan belum berada pada tahap persetujuan SKS.");
 await validateUploads([form.get("ktm"), form.get("berkasTambahan")], true);
 const ktm = await saveUpload(form.get("ktm"), id, "ktm_sks", actor);
 const additional = await saveUpload(form.get("berkasTambahan"), id, "berkas_sks", actor);
 if (!ktm || !additional) throw new Error("Pilih KTM dan berkas pendukung untuk mengajukan persetujuan SKS.");
 mengajukanPersetujuanSks(actor, id);
 refresh();
}

const actionInput = z.enum(["approveKaprodi", "approveFakultas", "pay25", "signLeave", "payReturn", "signReturn", "approveSks"]);
export async function transisiAction(form: FormData) {
 const actor = await requireUser();
 const id = z.string().uuid().parse(form.get("requestId"));
 const action = actionInput.parse(form.get("action"));
 const nominalSks = form.get("nominalSks") ? z.coerce.number().int().min(12).max(24).parse(form.get("nominalSks")) : undefined;
 const note = z.string().trim().max(1000).parse(String(form.get("note") ?? ""));
 switch (action) {
  case "approveKaprodi": menyetujuiOlehKaprodi(actor, id, note); break;
  case "approveFakultas": menyetujuiOlehFakultas(actor, id, note); break;
  case "pay25": membayarUkt25(actor, id); break;
  case "signLeave": menandatanganiPersetujuanCuti(actor, id); break;
  case "payReturn": membayarUktPengaktifan(actor, id); break;
  case "signReturn": menandatanganiSuratPengaktifan(actor, id); break;
  case "approveSks": menyetujuiNominalSks(actor, id, nominalSks ?? 0, note); break;
 }
 if (action === "pay25") await melanjutkanSetelahPembayaran25(id);
 if (action === "payReturn") await melanjutkanSetelahBerkasLengkap(id).catch((error) => { if (db.select().from(leaveRequests).where(eq(leaveRequests.id, id)).get()?.status !== "PERLU_LENGKAPI_BERKAS") throw error; });
 if (action === "signLeave") await arsipkanDokumen(id, "arsip_digital");
 if (action === "signReturn") await arsipkanDokumen(id, "surat_pengaktifan");
 refresh();
}

export async function isiKrsAction(form: FormData) {
 const actor = await requireUser(["mahasiswa"]);
 const id = z.string().uuid().parse(form.get("requestId"));
 const ids = z.array(z.string().uuid()).min(1).max(30).parse(form.getAll("courseIds"));
 mengisiKrs(actor, id, ids);
 refresh();
}

export async function tandaiNotifikasiAction(form: FormData) {
 const actor = await requireUser();
 const id = z.string().uuid().parse(form.get("id"));
 db.update(notifications).set({ dibaca: true }).where(and(eq(notifications.id, id), eq(notifications.userId, actor.userId))).run();
 revalidatePath("/notifikasi");
}
export async function bukaNotifikasiAction(form: FormData) {
 const actor = await requireUser(["mahasiswa"]);
 const id = z.string().uuid().parse(form.get("id"));
 const notification = db.select().from(notifications).where(and(eq(notifications.id, id), eq(notifications.userId, actor.userId))).get();
 if (!notification) throw new Error("Notifikasi tidak ditemukan.");
 const target = new URL(notification.tautan, "http://local");
 if (target.origin !== "http://local" || !target.pathname.startsWith("/")) throw new Error("Tautan notifikasi tidak valid.");
 const requestId = target.searchParams.get("requestId");
 db.update(notifications).set({ dibaca: true }).where(eq(notifications.id, id)).run();
 if (notification.judul.includes("Persetujuan SKS") && requestId) mencatatPengecekanNotifikasiSks(actor, requestId);
 redirect(target.pathname + target.search + target.hash);
}
export async function tandaiSemuaNotifikasiAction() {
 const actor = await requireUser();
 db.update(notifications).set({ dibaca: true }).where(eq(notifications.userId, actor.userId)).run();
 revalidatePath("/notifikasi");
}
export async function simulasikanTimerAction(form: FormData) {
 await requireUser(["admin"]);
 const id = z.string().uuid().parse(form.get("requestId"));
 const row = db.select().from(leaveRequests).where(eq(leaveRequests.id, id)).get();
 if (!row || row.status !== "MASA_CUTI" || !row.tanggalMulaiCuti) throw new Error("Timer baru dapat disimulasikan setelah mahasiswa mengunduh arsip cuti.");
 db.update(leaveRequests).set({ tanggalAkhirCuti: new Date(Date.now() - 1000).toISOString() }).where(eq(leaveRequests.id, id)).run();
 prosesMasaCutiBerakhir(id);
 revalidatePath("/dashboard");
}

export async function pulihkanOtomatisasiAction(form: FormData) {
 await requireUser(["admin"]);
 const id = z.string().uuid().parse(form.get("requestId"));
 const request = db.select().from(leaveRequests).where(eq(leaveRequests.id, id)).get();
 if (!request) throw new Error("Pengajuan tidak ditemukan.");
 if (request.status === "MENUNGGU_VALIDASI_FORMULIR") await melanjutkanSetelahPembayaran25(id);
 else if (request.status === "MENUNGGU_TTD_PIMPINAN") await arsipkanDokumen(id, "surat_pengajuan");
 else if (request.status === "MASA_CUTI") await arsipkanDokumen(id, "arsip_digital");
 else if (request.status === "PROSES_SKS") await arsipkanDokumen(id, "surat_pengaktifan");
 else if (request.status === "MENUNGGU_PEMERIKSAAN_BERKAS") await melanjutkanSetelahBerkasLengkap(id);
 else throw new Error("Tidak ada otomatisasi tertunda untuk status pengajuan ini.");
 refresh();
}

