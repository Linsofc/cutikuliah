import { transisi } from "@/app/lib/workflow/engine";
import { mengajukanPersetujuanSks } from "@/app/lib/workflow/sks";
import { and, eq } from "drizzle-orm";
import { db, sqlite } from "@/app/db/client";
import { documents, leaveRequests, processEvents, siakadRecords, students, users } from "@/app/db/schema";
import { arsipkanDokumen } from "@/app/lib/services/pdf";
import { kirimNotifikasi } from "@/app/lib/services/notifier";
import { ubahStatusSiakad } from "@/app/lib/services/siakad";
import { catatProcessEvent } from "@/app/lib/services/process-events";
import type { Session } from "@/app/lib/auth/session";
import { BERKAS_FORMULIR_AWAL_WAJIB } from "@/app/lib/rules";
export const membayarUktPengaktifan = (actor: Session, id: string, catatan = "") => {
 transisi("payReturn", actor, id, catatan);
 mengajukanPersetujuanSks(actor, id);
};
export const menandatanganiSuratPengaktifan = (actor: Session, id: string, catatan = "") => transisi("signReturn", actor, id, catatan);
const activeStatusesAfterLeave = ["MENUNGGU_TTD_SURAT_PENGAKTIFAN", "PROSES_SKS", "MENUNGGU_REVIEW_SKS", "MENUNGGU_NOTIFIKASI_SKS", "SELESAI"];

export function menyelaraskanStatusSiakad(requestId: string) {
 return sqlite.transaction(() => {
  const request = db.select().from(leaveRequests).where(eq(leaveRequests.id, requestId)).get();
  if (!request || !activeStatusesAfterLeave.includes(request.status)) return false;
  const student = db.select().from(students).where(eq(students.id, request.studentId)).get();
  if (!student) throw new Error("Data mahasiswa tidak ditemukan.");
  if (db.select().from(siakadRecords).where(eq(siakadRecords.studentId, student.id)).get()?.statusAkademik !== "aktif") ubahStatusSiakad(student.id, "aktif");
  if (!db.select().from(processEvents).where(and(eq(processEvents.requestId, requestId), eq(processEvents.bpmnTask, "Mengubah status menjadi aktif"))).get()) {
   catatProcessEvent({ requestId, bpmnFile: "Proses_Utama.bpmn", bpmnTask: "Mengubah status menjadi aktif", aktor: "Sistem Siakad", dariStatus: "MENUNGGU_PEMERIKSAAN_BERKAS", keStatus: request.status, catatan: "Sinkronisasi status Siakad pada tahap pengaktifan kembali." });
  }
  return true;
 });
}

export async function melanjutkanSetelahBerkasLengkap(id: string) {
 const request = db.select().from(leaveRequests).where(eq(leaveRequests.id, id)).get();
 if (!request) throw new Error("Pengajuan tidak ditemukan.");
 if (request.status === "MENUNGGU_TTD_SURAT_PENGAKTIFAN") return request.status;
 if (request.status !== "MENUNGGU_PEMERIKSAAN_BERKAS") throw new Error("Pemeriksaan berkas belum siap dilanjutkan.");
 const docs = db.select().from(documents).where(eq(documents.requestId, id)).all();
 const missingDocuments = BERKAS_FORMULIR_AWAL_WAJIB.filter((kind) => !docs.some((doc) => doc.jenis === kind));
 if (missingDocuments.length) throw new Error("Dokumen dari formulir awal belum lengkap: " + missingDocuments.join(", ") + ".");
 sqlite.transaction(() => {
  const current = db.select().from(leaveRequests).where(eq(leaveRequests.id, id)).get();
  if (!current) throw new Error("Pengajuan tidak ditemukan.");
  if (current.status === "MENUNGGU_TTD_SURAT_PENGAKTIFAN") return;
  if (current.status !== "MENUNGGU_PEMERIKSAAN_BERKAS") throw new Error("Status pengajuan berubah saat pemeriksaan berkas.");
  const student = db.select().from(students).where(eq(students.id, current.studentId)).get();
  if (!student) throw new Error("Data mahasiswa tidak ditemukan.");
  const siakad = db.select().from(siakadRecords).where(eq(siakadRecords.studentId, student.id)).get();
  if (!siakad) throw new Error("Rekaman mahasiswa tidak ditemukan di Siakad.");
  if (siakad.statusAkademik !== "aktif") ubahStatusSiakad(student.id, "aktif");
  if (!db.select().from(processEvents).where(and(eq(processEvents.requestId, id), eq(processEvents.bpmnTask, "Mengubah status menjadi aktif"))).get()) catatProcessEvent({ requestId: id, bpmnFile: "Proses_Utama.bpmn", bpmnTask: "Mengubah status menjadi aktif", aktor: "Sistem Siakad", dariStatus: current.status, keStatus: current.status });
 });
 await arsipkanDokumen(id, "draft_surat_pengaktifan");
 return sqlite.transaction(() => {
  const current = db.select().from(leaveRequests).where(eq(leaveRequests.id, id)).get();
  if (!current) throw new Error("Pengajuan tidak ditemukan.");
  if (current.status === "MENUNGGU_TTD_SURAT_PENGAKTIFAN") return current.status;
  if (current.status !== "MENUNGGU_PEMERIKSAAN_BERKAS") throw new Error("Status pengajuan berubah saat membuat draft surat.");
  const next = "MENUNGGU_TTD_SURAT_PENGAKTIFAN";
  if (!db.select().from(processEvents).where(and(eq(processEvents.requestId, id), eq(processEvents.bpmnTask, "Menerbitkan Draft Surat Pengaktifan Digital"))).get()) catatProcessEvent({ requestId: id, bpmnFile: "Proses_Utama.bpmn", bpmnTask: "Menerbitkan Draft Surat Pengaktifan Digital", aktor: "Sistem Cuti", dariStatus: current.status, keStatus: next });
  db.update(leaveRequests).set({ status: next, currentStep: "Menunggu tanda tangan surat pengaktifan", updatedAt: new Date().toISOString() }).where(eq(leaveRequests.id, id)).run();
  catatProcessEvent({ requestId: id, bpmnFile: "Proses_Utama.bpmn", bpmnTask: "Mengirim Notifikasi Persetujuan", aktor: "Sistem Cuti", dariStatus: current.status, keStatus: next });
  const pimpinan = db.select().from(users).where(eq(users.role, "pimpinan_bak")).all();
  for (const user of pimpinan) kirimNotifikasi(user.id, "Surat pengaktifan menunggu tanda tangan", "Berkas pengaktifan lengkap dan draft surat siap ditandatangani.", `/dashboard?requestId=${id}#request-${id}`);
  return next;
 })();
}
