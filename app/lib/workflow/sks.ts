import { transisi } from "@/app/lib/workflow/engine";
import { and, eq } from "drizzle-orm";
import { db } from "@/app/db/client";
import { leaveRequests, processEvents, students } from "@/app/db/schema";
import type { Session } from "@/app/lib/auth/session";
import { catatProcessEvent } from "@/app/lib/services/process-events";
export const mengajukanPersetujuanSks = (actor: Session, id: string) => transisi("requestSks", actor, id);
export const menyetujuiNominalSks = (actor: Session, id: string, nominal: number, alasan: string) => transisi("approveSks", actor, id, alasan, { nominalSks: nominal });
export function mencatatPengecekanNotifikasiSks(actor: Session, id: string) {
 if (actor.role !== "mahasiswa") throw new Error("Hanya mahasiswa yang dapat memeriksa notifikasi SKS.");
 return db.transaction(() => {
  const request = db.select().from(leaveRequests).where(eq(leaveRequests.id, id)).get();
  const student = request && db.select().from(students).where(eq(students.id, request.studentId)).get();
  if (!request || student?.userId !== actor.userId || !["MENUNGGU_NOTIFIKASI_SKS", "SELESAI"].includes(request.status)) throw new Error("Notifikasi SKS tidak terkait dengan pengajuan Anda.");
  const completed = db.select().from(processEvents).where(and(eq(processEvents.requestId, id), eq(processEvents.bpmnTask, "Persetujuan SKS selesai"))).get();
  if (request.status === "SELESAI" && completed) return completed;
  if (request.status !== "MENUNGGU_NOTIFIKASI_SKS") throw new Error("Persetujuan SKS belum menunggu konfirmasi mahasiswa.");
  const checked = catatProcessEvent({ requestId: id, bpmnFile: "Proses_Persetujuan_SKS.bpmn", bpmnTask: "Mengecek Notifikasi SKS", aktor: actor.nama, dariStatus: request.status, keStatus: request.status });
  catatProcessEvent({ requestId: id, bpmnFile: "Proses_Persetujuan_SKS.bpmn", bpmnTask: "Persetujuan SKS selesai", aktor: actor.nama, dariStatus: request.status, keStatus: "SELESAI" });
  db.update(leaveRequests).set({ status: "SELESAI", currentStep: "Persetujuan SKS selesai", updatedAt: new Date().toISOString() }).where(eq(leaveRequests.id, id)).run();
  return checked;
 });
}
