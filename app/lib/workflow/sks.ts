import { transisi } from "@/app/lib/workflow/engine";
import { and, eq } from "drizzle-orm";
import { db } from "@/app/db/client";
import { leaveRequests, processEvents, students } from "@/app/db/schema";
import type { Session } from "@/app/lib/auth/session";
import { catatProcessEvent } from "@/app/lib/services/process-events";
export const mengajukanPersetujuanSks = (actor: Session, id: string) => transisi("requestSks", actor, id);
export const menyetujuiNominalSks = (actor: Session, id: string, nominal: number, alasan: string) => transisi("approveSks", actor, id, alasan, { nominalSks: nominal });
export const mengisiKrs = (actor: Session, id: string, mataKuliah: string[]) => transisi("submitKrs", actor, id, "Mahasiswa mengisi KRS.", { courseIds: mataKuliah });
export function mencatatPengecekanNotifikasiSks(actor: Session, id: string) {
 if (actor.role !== "mahasiswa") throw new Error("Hanya mahasiswa yang dapat memeriksa notifikasi SKS.");
 return db.transaction(() => {
  const request = db.select().from(leaveRequests).where(eq(leaveRequests.id, id)).get();
  const student = request && db.select().from(students).where(eq(students.id, request.studentId)).get();
  if (!request || student?.userId !== actor.userId || !["MENUNGGU_KRS", "SELESAI"].includes(request.status)) throw new Error("Notifikasi SKS tidak terkait dengan pengajuan Anda.");
  const existing = db.select().from(processEvents).where(and(eq(processEvents.requestId, id), eq(processEvents.bpmnTask, "Mengecek Notifikasi SKS"))).get();
  const checked = existing ?? catatProcessEvent({ requestId: id, bpmnFile: "Proses_Persetujuan_SKS.bpmn", bpmnTask: "Mengecek Notifikasi SKS", aktor: actor.nama, dariStatus: request.status, keStatus: request.status });
  if (!db.select().from(processEvents).where(and(eq(processEvents.requestId, id), eq(processEvents.bpmnTask, "Persetujuan SKS selesai"))).get()) catatProcessEvent({ requestId: id, bpmnFile: "Proses_Persetujuan_SKS.bpmn", bpmnTask: "Persetujuan SKS selesai", aktor: actor.nama, dariStatus: request.status, keStatus: request.status });
  return checked;
 });
}
