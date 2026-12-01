import { transisi } from "@/app/lib/workflow/engine";
import { eq } from "drizzle-orm";
import { db, sqlite } from "@/app/db/client";
import { documents, leaveRequests, students, users } from "@/app/db/schema";
import { arsipkanDokumen } from "@/app/lib/services/pdf";
import { kirimNotifikasi } from "@/app/lib/services/notifier";
import { ubahStatusSiakad } from "@/app/lib/services/siakad";
import { catatProcessEvent } from "@/app/lib/services/process-events";
import type { Session } from "@/app/lib/auth/session";
export const membayarUktPengaktifan = (actor: Session, id: string) => transisi("payReturn", actor, id);
export const mengirimBerkasPengaktifan = (actor: Session, id: string) => transisi("uploadReturnDocs", actor, id);
export const menandatanganiSuratPengaktifan = (actor: Session, id: string) => transisi("signReturn", actor, id);
export async function melanjutkanSetelahBerkasLengkap(id: string) {
 const request = db.select().from(leaveRequests).where(eq(leaveRequests.id, id)).get();
 if (!request) throw new Error("Pengajuan tidak ditemukan.");
 if (request.status === "MENUNGGU_TTD_SURAT_PENGAKTIFAN") return request.status;
 if (request.status !== "MENUNGGU_PEMERIKSAAN_BERKAS") throw new Error("Pemeriksaan berkas belum siap dilanjutkan.");
 const docs = db.select().from(documents).where(eq(documents.requestId, id)).all();
 if (!docs.some((doc) => doc.jenis === "ktm") || !docs.some((doc) => doc.jenis === "berkas_tambahan")) throw new Error("KTM dan berkas tambahan belum lengkap.");
 await arsipkanDokumen(id, "draft_surat_pengaktifan");
 return sqlite.transaction(() => {
  const current = db.select().from(leaveRequests).where(eq(leaveRequests.id, id)).get();
  if (!current) throw new Error("Pengajuan tidak ditemukan.");
  if (current.status === "MENUNGGU_TTD_SURAT_PENGAKTIFAN") return current.status;
  if (current.status !== "MENUNGGU_PEMERIKSAAN_BERKAS") throw new Error("Status pengajuan berubah saat pemeriksaan berkas.");
  const student = db.select().from(students).where(eq(students.id, current.studentId)).get();
  if (!student) throw new Error("Data mahasiswa tidak ditemukan.");
  const next = "MENUNGGU_TTD_SURAT_PENGAKTIFAN";
  ubahStatusSiakad(student.id, "aktif");
  catatProcessEvent({ requestId: id, bpmnFile: "Proses_Utama.bpmn", bpmnTask: "Mengubah status menjadi aktif", aktor: "Sistem Siakad", dariStatus: current.status, keStatus: next });
  catatProcessEvent({ requestId: id, bpmnFile: "Proses_Utama.bpmn", bpmnTask: "Menerbitkan Draft Surat Pengaktifan Digital", aktor: "Sistem Cuti", dariStatus: current.status, keStatus: next });
  db.update(leaveRequests).set({ status: next, currentStep: "Menunggu tanda tangan surat pengaktifan", updatedAt: new Date().toISOString() }).where(eq(leaveRequests.id, id)).run();
  catatProcessEvent({ requestId: id, bpmnFile: "Proses_Utama.bpmn", bpmnTask: "Mengirim Notifikasi Persetujuan", aktor: "Sistem Cuti", dariStatus: current.status, keStatus: next });
  const pimpinan = db.select().from(users).where(eq(users.role, "pimpinan_bak")).all();
  for (const user of pimpinan) kirimNotifikasi(user.id, "Surat pengaktifan menunggu tanda tangan", "Berkas pengaktifan lengkap dan draft surat siap ditandatangani.", `/dashboard?requestId=${id}#request-${id}`);
  return next;
 })();
}
