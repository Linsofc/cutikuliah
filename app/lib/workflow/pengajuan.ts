import { jalankanValidasi, transisi } from "@/app/lib/workflow/engine";
import { and, eq } from "drizzle-orm";
import { db } from "@/app/db/client";
import { leaveRequests, processEvents, students, users } from "@/app/db/schema";
import { arsipkanDokumen } from "@/app/lib/services/pdf";
import { catatProcessEvent } from "@/app/lib/services/process-events";
import type { Session } from "@/app/lib/auth/session";
export const menguploadSuratOrangTua = (actor: Session, id: string) => transisi("submit", actor, id);
export const menyetujuiOlehKaprodi = (actor: Session, id: string, catatan: string, decision: "disetujui" | "ditolak" = "disetujui") => transisi("approveKaprodi", actor, id, catatan, { decision });
export const menyetujuiOlehFakultas = (actor: Session, id: string, catatan: string, decision: "disetujui" | "ditolak" = "disetujui") => transisi("approveFakultas", actor, id, catatan, { decision });
export const menyetujuiPengajuanCuti = (actor: Session, id: string) => transisi("approveLeave", actor, id);
export const membayarUkt25 = (actor: Session, id: string, catatan = "") => transisi("pay25", actor, id, catatan);
export const menandatanganiPersetujuanCuti = (actor: Session, id: string, catatan = "") => transisi("signLeave", actor, id, catatan);
export async function melanjutkanSetelahPembayaran25(id: string) {
 const request = db.select().from(leaveRequests).where(eq(leaveRequests.id, id)).get();
 if (!request) throw new Error("Pengajuan tidak ditemukan.");
 if (request.status !== "MENUNGGU_VALIDASI_FORMULIR") throw new Error("Pembayaran UKT 25% belum siap dilanjutkan.");
 await arsipkanDokumen(id, "surat_pengajuan");
 const student = db.select().from(students).where(eq(students.id, request.studentId)).get();
 const user = student && db.select().from(users).where(eq(users.id, student.userId)).get();
 if (!student || !user) throw new Error("Data mahasiswa tidak ditemukan untuk pengiriman formulir.");
 const attemptNote = `Percobaan ${request.attempt}.`;
 db.transaction(() => {
  if (!db.select().from(processEvents).where(and(eq(processEvents.requestId, id), eq(processEvents.bpmnTask, "menyerahkan formulir secara online"), eq(processEvents.catatan, attemptNote))).get()) catatProcessEvent({ requestId: id, bpmnFile: "Proses_Utama.bpmn", bpmnTask: "menyerahkan formulir secara online", aktor: user.nama, dariStatus: request.status, keStatus: request.status, catatan: attemptNote });
 });
 return jalankanValidasi(id);
}
