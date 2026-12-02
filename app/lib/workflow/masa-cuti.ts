import { and, eq } from "drizzle-orm";
import { db } from "@/app/db/client";
import { documents, leaveRequests, processEvents, students } from "@/app/db/schema";
import type { Session } from "@/app/lib/auth/session";
import { catatProcessEvent } from "@/app/lib/services/process-events";
export { prosesMasaCutiBerakhir } from "@/app/lib/workflow/engine";

export function mencatatPenerimaanSuratPengaktifan(actor: Session, requestId: string) {
 if (actor.role !== "mahasiswa") throw new Error("Hanya mahasiswa yang dapat menerima surat pengaktifan.");
 return db.transaction(() => {
  const request = db.select().from(leaveRequests).where(eq(leaveRequests.id, requestId)).get();
  const student = request && db.select().from(students).where(eq(students.id, request.studentId)).get();
  if (!request || student?.userId !== actor.userId || !["PROSES_SKS", "MENUNGGU_REVIEW_SKS", "MENUNGGU_KRS", "SELESAI"].includes(request.status)) throw new Error("Surat pengaktifan tidak terkait dengan pengajuan Anda.");
  if (!db.select().from(documents).where(and(eq(documents.requestId, requestId), eq(documents.jenis, "surat_pengaktifan"))).get()) throw new Error("Surat pengaktifan belum tersedia.");
  const task = "Menerima Surat Pengaktifan Kembali";
  if (!db.select().from(processEvents).where(and(eq(processEvents.requestId, requestId), eq(processEvents.bpmnTask, task))).get()) return catatProcessEvent({ requestId, bpmnFile: "Proses_Utama.bpmn", bpmnTask: task, aktor: actor.nama, dariStatus: request.status, keStatus: request.status });
  return null;
 });
}

export function memulaiMasaCutiDariUnduhan(actor: Session, requestId: string) {
 if (actor.role !== "mahasiswa") throw new Error("Hanya mahasiswa yang dapat mengunduh arsip cuti.");
 return db.transaction(() => {
  const request = db.select().from(leaveRequests).where(eq(leaveRequests.id, requestId)).get();
  const student = request && db.select().from(students).where(eq(students.id, request.studentId)).get();
  if (!request || student?.userId !== actor.userId || request.status !== "MASA_CUTI") throw new Error("Arsip tidak terkait dengan masa cuti Anda.");
  if (!db.select().from(documents).where(and(eq(documents.requestId, requestId), eq(documents.jenis, "arsip_digital"))).get()) throw new Error("Arsip digital belum tersedia.");
  const startedAt = request.tanggalMulaiCuti ?? new Date().toISOString();
  if (!request.tanggalMulaiCuti || !request.tanggalAkhirCuti) {
   const end = new Date(startedAt);
   end.setMonth(end.getMonth() + request.lamaCuti * 6);
   db.update(leaveRequests).set({ tanggalMulaiCuti: startedAt, tanggalAkhirCuti: end.toISOString(), currentStep: "Menjalani Masa cuti", updatedAt: startedAt }).where(eq(leaveRequests.id, requestId)).run();
  }
  if (!db.select().from(processEvents).where(and(eq(processEvents.requestId, requestId), eq(processEvents.bpmnTask, "Mengunduh arsip digital"))).get()) catatProcessEvent({ requestId, bpmnFile: "Proses_Utama.bpmn", bpmnTask: "Mengunduh arsip digital", aktor: actor.nama, dariStatus: request.status, keStatus: request.status });
  if (!db.select().from(processEvents).where(and(eq(processEvents.requestId, requestId), eq(processEvents.bpmnTask, "Menjalani Masa cuti"))).get()) catatProcessEvent({ requestId, bpmnFile: "Proses_Utama.bpmn", bpmnTask: "Menjalani Masa cuti", aktor: actor.nama, dariStatus: request.status, keStatus: request.status });
  return startedAt;
 });
}
