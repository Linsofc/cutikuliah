"use server";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import fs from "node:fs/promises";
import path from "node:path";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/app/db/client";
import { documents, leaveRequests, notifications, students, users } from "@/app/db/schema";
import { clearSession, requireUser, setSession } from "@/app/lib/auth/session";
import { prosesMasaCutiBerakhir } from "@/app/lib/workflow/masa-cuti";
import { membayarUktPengaktifan, mengirimBerkasPengaktifan, menandatanganiSuratPengaktifan } from "@/app/lib/workflow/pengaktifan";
import { membayarUkt25, merevisiTanggungan, menguploadSuratOrangTua, menandatanganiPersetujuanCuti, menyetujuiOlehFakultas, menyetujuiOlehKaprodi } from "@/app/lib/workflow/pengajuan";
import { mengajukanPersetujuanSks, mengisiKrs, menyetujuiNominalSks } from "@/app/lib/workflow/sks";
import { menjalankanValidasiFormulir } from "@/app/lib/workflow/validasi";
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
async function saveUpload(file: FormDataEntryValue | null, requestId: string, jenis: string, actor: Session) {
 if (!(file instanceof File) || file.size === 0) return false;
 const ext = path.extname(file.name).toLowerCase();
 const allowed = fileTypes[ext];
 if (!allowed || file.size > MAX_FILE_SIZE || (file.type && file.type !== allowed.mime)) throw new Error("Berkas harus berupa PDF/JPG/PNG dan maksimal 5 MB.");
 const safeName = `${randomUUID()}${ext}`;
 const directory = path.join(process.cwd(), "storage");
 const filePath = path.join(directory, safeName);
 await fs.mkdir(directory, { recursive: true });
 const bytes = new Uint8Array(await file.arrayBuffer());
 const isPdf = allowed.kind === "pdf" && new TextDecoder().decode(bytes.slice(0, 5)) === "%PDF-";
 const isJpg = allowed.kind === "jpg" && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
 const isPng = allowed.kind === "png" && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((byte, index) => bytes[index] === byte);
 if (!isPdf && !isJpg && !isPng) throw new Error("Isi berkas tidak cocok dengan format PDF/JPG/PNG.");
 await fs.writeFile(filePath, bytes);
 const previous = db.select().from(documents).all().filter((doc) => doc.requestId === requestId && doc.jenis === jenis);
 for (const doc of previous) { await fs.rm(doc.path, { force: true }); db.delete(documents).where(eq(documents.id, doc.id)).run(); }
 db.insert(documents).values({ id: randomUUID(), requestId, jenis, namaFile: file.name, path: filePath, mime: allowed.mime, ukuran: file.size, uploadedBy: actor.userId }).run();
 return true;
}
function getOwnedRequest(requestId: string, actor: Session) {
 const request = db.select().from(leaveRequests).where(eq(leaveRequests.id, requestId)).get();
 if (!request) throw new Error("Pengajuan tidak ditemukan.");
 const student = db.select().from(students).where(eq(students.id, request.studentId)).get();
 if (!student || student.userId !== actor.userId) throw new Error("Pengajuan bukan milik Anda.");
 return { request, student };
}
function refresh() { revalidatePath("/dashboard"); revalidatePath("/notifikasi"); }

export async function loginAction(form: FormData) {
 const parsed = z.object({ email: z.string().email(), password: z.string().min(1) }).safeParse({ email: form.get("email"), password: form.get("password") });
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
 const student = db.select().from(students).where(eq(students.userId, actor.userId)).get();
 if (!student) throw new Error("Profil mahasiswa untuk akun ini belum tersedia. Hubungi admin Sistem Cuti untuk menghubungkan akun dengan data mahasiswa.");
 let request = db.select().from(leaveRequests).all().filter((item) => item.studentId === student.id && item.status !== "SELESAI").sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
 if (request && !["DRAFT", "PERLU_REVISI_TANGGUNGAN", "PERLU_PERBAIKAN_FORMULIR"].includes(request.status)) throw new Error("Pengajuan sudah melewati tahap pengisian dan tidak dapat diubah.");
 if (!request) {
  const id = randomUUID();
  db.insert(leaveRequests).values({ id, studentId: student.id, semesterCuti: input.data.semester, lamaCuti: input.data.lama, alasan: input.data.alasan, kategoriAlasan: input.data.kategori }).run();
  request = db.select().from(leaveRequests).where(eq(leaveRequests.id, id)).get()!;
 } else db.update(leaveRequests).set({ semesterCuti: input.data.semester, lamaCuti: input.data.lama, alasan: input.data.alasan, kategoriAlasan: input.data.kategori, updatedAt: new Date().toISOString() }).where(eq(leaveRequests.id, request.id)).run();
 if (!request) throw new Error("Pengajuan gagal dibuat.");
 await saveUpload(form.get("suratOrangTua"), request.id, "surat_orang_tua", actor);
 await saveUpload(form.get("ktm"), request.id, "ktm", actor);
 menguploadSuratOrangTua(actor, request.id);
 refresh();
 redirect("/dashboard");
}

export async function lengkapiBerkasAction(form: FormData) {
 const actor = await requireUser(["mahasiswa"]);
 const id = z.string().uuid().parse(form.get("requestId"));
 const { request } = getOwnedRequest(id, actor);
 if (request.status !== "PERLU_LENGKAPI_BERKAS") throw new Error("Pengajuan tidak sedang menunggu kelengkapan berkas.");
 await saveUpload(form.get("ktm"), id, "ktm", actor);
 await saveUpload(form.get("berkasTambahan"), id, "berkas_tambahan", actor);
 mengirimBerkasPengaktifan(actor, id);
 refresh();
}

export async function ajukanSksAction(form: FormData) {
 const actor = await requireUser(["mahasiswa"]);
 const id = z.string().uuid().parse(form.get("requestId"));
 const { request } = getOwnedRequest(id, actor);
 if (request.status !== "PROSES_SKS") throw new Error("Pengajuan belum berada pada tahap persetujuan SKS.");
 const ktm = await saveUpload(form.get("ktm"), id, "ktm", actor);
 const additional = await saveUpload(form.get("berkasTambahan"), id, "berkas_tambahan", actor);
 if (!ktm || !additional) throw new Error("Pilih KTM dan berkas pendukung untuk mengajukan persetujuan SKS.");
 mengajukanPersetujuanSks(actor, id);
 refresh();
}

const actionInput = z.enum(["reviseLiability", "approveKaprodi", "approveFakultas", "pay25", "signLeave", "payReturn", "signReturn", "approveSks"]);
export async function transisiAction(form: FormData) {
 const actor = await requireUser();
 const id = z.string().uuid().parse(form.get("requestId"));
 const action = actionInput.parse(form.get("action"));
 const decision = z.enum(["disetujui", "ditolak"]).optional().parse(form.get("decision") || undefined);
 const nominalSks = form.get("nominalSks") ? z.coerce.number().int().min(1).max(24).parse(form.get("nominalSks")) : undefined;
 const note = z.string().trim().max(1000).parse(String(form.get("note") ?? ""));
 if (decision === "ditolak" && !note) throw new Error("Catatan wajib diisi saat menolak pengajuan.");
 let status: string;
 switch (action) {
  case "reviseLiability": status = merevisiTanggungan(actor, id); break;
  case "approveKaprodi": status = menyetujuiOlehKaprodi(actor, id, decision ?? "disetujui", note); break;
  case "approveFakultas": status = menyetujuiOlehFakultas(actor, id, decision ?? "disetujui", note); break;
  case "pay25": status = membayarUkt25(actor, id); break;
  case "signLeave": status = menandatanganiPersetujuanCuti(actor, id); break;
  case "payReturn": status = membayarUktPengaktifan(actor, id); break;
  case "signReturn": status = menandatanganiSuratPengaktifan(actor, id); break;
  case "approveSks": status = menyetujuiNominalSks(actor, id, nominalSks ?? 0, note); break;
 }
 if (action === "pay25" && status === "MENUNGGU_VALIDASI_FORMULIR") menjalankanValidasiFormulir(id);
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
export async function simulasikanTimerAction() {
 await requireUser(["admin"]);
 const rows = db.select().from(leaveRequests).all().filter((request) => request.status === "MASA_CUTI");
 for (const request of rows) db.update(leaveRequests).set({ tanggalAkhirCuti: new Date(Date.now() - 1000).toISOString() }).where(eq(leaveRequests.id, request.id)).run();
 prosesMasaCutiBerakhir();
 revalidatePath("/dashboard");
}

