import { and, eq, lte } from "drizzle-orm";
import { db, sqlite } from "@/app/db/client";
import { documents, leaveRequests, processEvents, siakadRecords, students } from "@/app/db/schema";
import type { Session } from "@/app/lib/auth/session";
import { catatProcessEvent } from "@/app/lib/services/process-events";
import { kirimNotifikasi } from "@/app/lib/services/notifier";
import { ubahStatusSiakad } from "@/app/lib/services/siakad";
import { melanjutkanSetelahBerkasLengkap } from "@/app/lib/workflow/pengaktifan";
import { BERKAS_FORMULIR_AWAL_WAJIB } from "@/app/lib/rules";

export function mulaiMasaCuti(requestId: string, actor = "Sistem Cuti") {
 return sqlite.transaction(() => {
  const request = db.select().from(leaveRequests).where(eq(leaveRequests.id, requestId)).get();
  if (!request || request.status !== "MASA_CUTI") return null;
  const startedAt = request.tanggalMulaiCuti ?? new Date().toISOString();
  const end = new Date(startedAt);
  end.setMonth(end.getMonth() + request.lamaCuti * 6);
  const endsAt = request.tanggalAkhirCuti ?? end.toISOString();
  if (!request.tanggalMulaiCuti || !request.tanggalAkhirCuti) {
   db.update(leaveRequests).set({ tanggalMulaiCuti: startedAt, tanggalAkhirCuti: endsAt, currentStep: "Menjalani masa cuti", updatedAt: startedAt }).where(eq(leaveRequests.id, requestId)).run();
  }
  if (!db.select().from(processEvents).where(and(eq(processEvents.requestId, requestId), eq(processEvents.bpmnTask, "Menjalani Masa cuti"))).get()) catatProcessEvent({ requestId, bpmnFile: "Proses_Utama.bpmn", bpmnTask: "Menjalani Masa cuti", aktor: actor, dariStatus: request.status, keStatus: request.status });
  return endsAt;
 });
}

export async function prosesMasaCutiBerakhir(requestId?: string) {
 const now = new Date().toISOString();
 const due = db.select().from(leaveRequests).where(and(eq(leaveRequests.status, "MASA_CUTI"), lte(leaveRequests.tanggalAkhirCuti, now), ...(requestId ? [eq(leaveRequests.id, requestId)] : []))).all();
 const awaitingCheck = db.select().from(leaveRequests).where(and(eq(leaveRequests.status, "CUTI_BERAKHIR"), ...(requestId ? [eq(leaveRequests.id, requestId)] : []))).all();
 let processed = 0;
 for (const request of [...due, ...awaitingCheck]) {
  const complete = sqlite.transaction((): boolean | null => {
   const current = db.select().from(leaveRequests).where(eq(leaveRequests.id, request.id)).get();
   if (!current || (current.status !== "CUTI_BERAKHIR" && (current.status !== "MASA_CUTI" || !current.tanggalAkhirCuti || current.tanggalAkhirCuti > now))) return null;
   const owner = db.select().from(students).where(eq(students.id, current.studentId)).get();
   const docs = db.select().from(documents).where(eq(documents.requestId, current.id)).all();
   const missingDocuments = BERKAS_FORMULIR_AWAL_WAJIB.filter((kind) => !docs.some((doc) => doc.jenis === kind));
   const isComplete = missingDocuments.length === 0;
   const next = isComplete ? "MENUNGGU_PEMERIKSAAN_BERKAS" : "PERLU_LENGKAPI_BERKAS";
   db.update(leaveRequests).set({ status: next, currentStep: isComplete ? "Pemeriksaan berkas pengaktifan" : "Melengkapi berkas pengaktifan", updatedAt: now }).where(eq(leaveRequests.id, current.id)).run();
   if (!db.select().from(processEvents).where(and(eq(processEvents.requestId, current.id), eq(processEvents.bpmnTask, "Masa cuti selesai"))).get()) catatProcessEvent({ requestId: current.id, bpmnFile: "Proses_Utama.bpmn", bpmnTask: "Masa cuti selesai", aktor: "Sistem Cuti", dariStatus: "MASA_CUTI", keStatus: "CUTI_BERAKHIR" });
   if (!db.select().from(processEvents).where(and(eq(processEvents.requestId, current.id), eq(processEvents.bpmnTask, "Mengirim Notifikasi cuti berakhir"))).get()) {
    catatProcessEvent({ requestId: current.id, bpmnFile: "Proses_Utama.bpmn", bpmnTask: "Mengirim Notifikasi cuti berakhir", aktor: "Sistem Cuti", dariStatus: "MASA_CUTI", keStatus: "CUTI_BERAKHIR" });
   if (owner) kirimNotifikasi(owner.userId, "Masa cuti berakhir", "Masa cuti selesai. Sistem sedang memeriksa surat orang tua dan dokumen yang Anda kirim saat pengajuan awal.", `/dashboard?requestId=${current.id}#request-${current.id}`);
   }
   catatProcessEvent({ requestId: current.id, bpmnFile: "Proses_Utama.bpmn", bpmnTask: "Memeriksa Berkas dari database", aktor: "Sistem Cuti", dariStatus: "CUTI_BERAKHIR", keStatus: "CUTI_BERAKHIR" });
   catatProcessEvent({ requestId: current.id, bpmnFile: "Proses_Utama.bpmn", bpmnTask: "apakah Berkas lengkap ?", aktor: "Sistem Cuti", dariStatus: "CUTI_BERAKHIR", keStatus: next, catatan: isComplete ? "Dokumen formulir awal lengkap: surat orang tua tersedia." : "Dokumen formulir awal belum lengkap: " + missingDocuments.join(", ") + "." });
   if (isComplete && owner) {
    const siakad = db.select().from(siakadRecords).where(eq(siakadRecords.studentId, owner.id)).get();
    if (!siakad) throw new Error("Rekaman mahasiswa tidak ditemukan di Siakad.");
    if (siakad.statusAkademik !== "aktif") ubahStatusSiakad(owner.id, "aktif");
    if (!db.select().from(processEvents).where(and(eq(processEvents.requestId, current.id), eq(processEvents.bpmnTask, "Mengubah status menjadi aktif"))).get()) catatProcessEvent({ requestId: current.id, bpmnFile: "Proses_Utama.bpmn", bpmnTask: "Mengubah status menjadi aktif", aktor: "Sistem Siakad", dariStatus: "CUTI_BERAKHIR", keStatus: next, catatan: "Berkas pengajuan awal lengkap; status mahasiswa diaktifkan sebelum tanda tangan surat pengaktifan." });
   }
   if (!isComplete && owner) kirimNotifikasi(owner.userId, "Dokumen pengajuan awal tidak lengkap", "Sistem tidak menemukan dokumen wajib dari pengajuan awal: " + missingDocuments.join(", ") + ". Hubungi admin Sistem Cuti untuk pemeriksaan data.", `/dashboard?requestId=${current.id}#request-${current.id}`);
   return isComplete;
  })();
  if (complete === null) continue;
  if (complete) await melanjutkanSetelahBerkasLengkap(request.id);
  processed++;
 }
 return processed;
}

export function mencatatPenerimaanSuratPengaktifan(actor: Session, requestId: string) {
 if (actor.role !== "mahasiswa") throw new Error("Hanya mahasiswa yang dapat menerima surat pengaktifan.");
 return db.transaction(() => {
  const request = db.select().from(leaveRequests).where(eq(leaveRequests.id, requestId)).get();
  const student = request && db.select().from(students).where(eq(students.id, request.studentId)).get();
  if (!request || student?.userId !== actor.userId || !["PROSES_SKS", "MENUNGGU_REVIEW_SKS", "MENUNGGU_NOTIFIKASI_SKS", "SELESAI"].includes(request.status)) throw new Error("Surat pengaktifan tidak terkait dengan pengajuan Anda.");
  if (!db.select().from(documents).where(and(eq(documents.requestId, requestId), eq(documents.jenis, "surat_pengaktifan"))).get()) throw new Error("Surat pengaktifan belum tersedia.");
  const task = "Menerima Surat Pengaktifan Kembali";
  if (!db.select().from(processEvents).where(and(eq(processEvents.requestId, requestId), eq(processEvents.bpmnTask, task))).get()) return catatProcessEvent({ requestId, bpmnFile: "Proses_Utama.bpmn", bpmnTask: task, aktor: actor.nama, dariStatus: request.status, keStatus: request.status });
  return null;
 });
}

export function memulaiMasaCutiDariUnduhan(actor: Session, requestId: string) {
 if (actor.role !== "mahasiswa") throw new Error("Hanya mahasiswa yang dapat mengunduh arsip cuti.");
 const request = db.select().from(leaveRequests).where(eq(leaveRequests.id, requestId)).get();
 const student = request && db.select().from(students).where(eq(students.id, request.studentId)).get();
 if (!request || student?.userId !== actor.userId || request.status !== "MASA_CUTI") throw new Error("Arsip tidak terkait dengan masa cuti Anda.");
 if (!db.select().from(documents).where(and(eq(documents.requestId, requestId), eq(documents.jenis, "arsip_digital"))).get()) throw new Error("Arsip digital belum tersedia.");
 mulaiMasaCuti(requestId, actor.nama);
 return db.transaction(() => {
  const request = db.select().from(leaveRequests).where(eq(leaveRequests.id, requestId)).get();
  const student = request && db.select().from(students).where(eq(students.id, request.studentId)).get();
  if (!request || student?.userId !== actor.userId || request.status !== "MASA_CUTI") throw new Error("Arsip tidak terkait dengan masa cuti Anda.");
  const startedAt = request.tanggalMulaiCuti ?? new Date().toISOString();
  if (!db.select().from(processEvents).where(and(eq(processEvents.requestId, requestId), eq(processEvents.bpmnTask, "Mengunduh arsip digital"))).get()) catatProcessEvent({ requestId, bpmnFile: "Proses_Utama.bpmn", bpmnTask: "Mengunduh arsip digital", aktor: actor.nama, dariStatus: request.status, keStatus: request.status });
  return startedAt;
 });
}
