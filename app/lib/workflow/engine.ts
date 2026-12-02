import { createHash, randomUUID } from "node:crypto";
import { and, desc, eq, inArray, lte } from "drizzle-orm";
import { db, sqlite } from "@/app/db/client";
import { approvals, courseCatalog, documents, invoices, krsSelections, leaveChecks, leaveRequests, processEvents, siakadRecords, sksRequests, students, users } from "@/app/db/schema";
import { cekFormulir, hitungSks, RULES } from "@/app/lib/rules";
import { kirimNotifikasi } from "@/app/lib/services/notifier";
import { tetapkanSksSiakad, ubahStatusSiakad } from "@/app/lib/services/siakad";
import type { Session } from "@/app/lib/auth/session";
import { canAccessWorkflowScope, canPerformWorkflowAction, workflowActionStatuses, type WorkflowAction } from "@/app/lib/auth/workflow-policy";
import { catatProcessEvent } from "@/app/lib/services/process-events";

type Task = { from: string[]; to: string; task: string; bpmn: string };
const tasks = {
 submit: { from: [...workflowActionStatuses.submit], to: "MENUNGGU_CEK_TANGGUNGAN", task: "Mengupload surat orang tua,", bpmn: "Proses_Pengisian_Formulir.bpmn" },
 approveKaprodi: { from: [...workflowActionStatuses.approveKaprodi], to: "MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS", task: "Mengecek dan menyetujui pengajuan cuti", bpmn: "Proses_Pengisian_Formulir.bpmn" },
 approveFakultas: { from: [...workflowActionStatuses.approveFakultas], to: "MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS", task: "Mengecek dan menyetujui pengajuan cuti", bpmn: "Proses_Pengisian_Formulir.bpmn" },
 pay25: { from: [...workflowActionStatuses.pay25], to: "MENUNGGU_VALIDASI_FORMULIR", task: "Membayar ukt 25%", bpmn: "Proses_Pengisian_Formulir.bpmn" },
 signLeave: { from: [...workflowActionStatuses.signLeave], to: "MASA_CUTI", task: "Menyetujui dan tanda tangan digital", bpmn: "Proses_Utama.bpmn" },
 payReturn: { from: [...workflowActionStatuses.payReturn], to: "MENUNGGU_PEMERIKSAAN_BERKAS", task: "Membayar UKT", bpmn: "Proses_Utama.bpmn" },
 uploadReturnDocs: { from: [...workflowActionStatuses.uploadReturnDocs], to: "PERLU_LENGKAPI_BERKAS", task: "Melengkapi berkas", bpmn: "Proses_Utama.bpmn" },
 signReturn: { from: [...workflowActionStatuses.signReturn], to: "PROSES_SKS", task: "Menandatangani Surat Pengaktifan secara digital", bpmn: "Proses_Utama.bpmn" },
 requestSks: { from: [...workflowActionStatuses.requestSks], to: "MENUNGGU_REVIEW_SKS", task: "Input berkas dan KTM pada sistem", bpmn: "Proses_Persetujuan_SKS.bpmn" },
 approveSks: { from: [...workflowActionStatuses.approveSks], to: "MENUNGGU_KRS", task: "Memberi persetujuan SKS", bpmn: "Proses_Persetujuan_SKS.bpmn" },
 submitKrs: { from: [...workflowActionStatuses.submitKrs], to: "SELESAI", task: "Mengisi KRS secara online", bpmn: "Proses_Utama.bpmn" },
} satisfies Record<string, Task>;
type ActionKey = keyof typeof tasks & WorkflowAction;
type ActionOptions = { nominalSks?: number; courseIds?: string[] };

function event(requestId: string, bpmnFile: string, bpmnTask: string, actor: string, from: string | null, to: string | null, note: string | null = null) {
 catatProcessEvent({ requestId, bpmnFile, bpmnTask, aktor: actor, dariStatus: from, keStatus: to, catatan: note });
}
function notifyRole(role: Session["role"], title: string, message: string, requestId: string) {
 const request = db.select().from(leaveRequests).where(eq(leaveRequests.id, requestId)).get();
 const student = request && db.select().from(students).where(eq(students.id, request.studentId)).get();
 if (!student) return;
 const recipients = role === "kaprodi" ? db.select().from(users).where(and(eq(users.role, role), eq(users.programStudi, student.programStudi))).all()
  : role === "fakultas" ? db.select().from(users).where(and(eq(users.role, role), eq(users.fakultas, student.fakultas))).all()
  : role === "dosen_wali" && student.dosenWaliId ? db.select().from(users).where(and(eq(users.role, role), eq(users.id, student.dosenWaliId))).all()
  : role === "dosen_wali" ? [] : db.select().from(users).where(eq(users.role, role)).all();
 for (const recipient of recipients) kirimNotifikasi(recipient.id, title, message, `/dashboard?requestId=${requestId}#request-${requestId}`);
}
function notifyStudent(studentId: string, title: string, message: string, requestId?: string) {
 const student = db.select().from(students).where(eq(students.id, studentId)).get();
 if (student) kirimNotifikasi(student.userId, title, message, requestId ? `/dashboard?requestId=${requestId}#request-${requestId}` : "/dashboard");
}
function ownerCheck(requestId: string, actor: Session) {
 const request = db.select().from(leaveRequests).where(eq(leaveRequests.id, requestId)).get();
 if (!request) throw new Error("Pengajuan tidak ditemukan.");
 const student = db.select().from(students).where(eq(students.id, request.studentId)).get();
 const staff = db.select().from(users).where(eq(users.id, actor.userId)).get();
 if (!canAccessWorkflowScope(actor.role, { actorId: actor.userId, ownerId: student?.userId, actorProgramStudi: staff?.programStudi, ownerProgramStudi: student?.programStudi, actorFakultas: staff?.fakultas, ownerFakultas: student?.fakultas, dosenWaliId: student?.dosenWaliId })) {
  throw new Error(actor.role === "mahasiswa" ? "Pengajuan bukan milik Anda." : "Pengajuan ini berada di luar cakupan tugas Anda.");
 }
 return request;
}

export function transisi(key: ActionKey, actor: Session, requestId: string, note = "", options: ActionOptions = {}) {
 const task = tasks[key];
  if (!task || !canPerformWorkflowAction(actor.role, key)) throw new Error("Peran Anda tidak diizinkan melakukan langkah ini.");
 return sqlite.transaction(() => {
  const request = ownerCheck(requestId, actor);
   if (!canPerformWorkflowAction(actor.role, key, request.status) || !task.from.includes(request.status)) throw new Error("Transisi tidak diizinkan pada status saat ini.");
  let to = task.to;
  if (key === "submit") {
   const parentLetter = db.select().from(documents).all().some((doc) => doc.requestId === requestId && doc.jenis === "surat_orang_tua");
   if (!parentLetter) throw new Error("Unggah surat orang tua sebelum mengirim formulir.");
   const student = db.select().from(students).where(eq(students.id, request.studentId)).get();
   if (!student) throw new Error("Data mahasiswa tidak ditemukan.");
   if (!db.select().from(processEvents).where(and(eq(processEvents.requestId, requestId), eq(processEvents.bpmnTask, "Periode Pengajuan Cuti dibuka"))).get()) event(requestId, "Proses_Utama.bpmn", "Periode Pengajuan Cuti dibuka", "Sistem Cuti", request.status, request.status);
   event(requestId, "Proses_Utama.bpmn", "Mengakses link formulir online", actor.nama, request.status, request.status);
   event(requestId, "Proses_Utama.bpmn", "Pengisian Formulir", actor.nama, request.status, request.status);
   event(requestId, "Proses_Pengisian_Formulir.bpmn", "Mulai mengisi formulir", actor.nama, request.status, request.status);
   event(requestId, "Proses_Pengisian_Formulir.bpmn", "Membuka modul cuti", actor.nama, request.status, request.status);
   if (request.status === "PERLU_REVISI_TANGGUNGAN") event(requestId, "Proses_Pengisian_Formulir.bpmn", "Merevisi formulir", actor.nama, request.status, request.status);
   event(requestId, "Proses_Pengisian_Formulir.bpmn", "Mengupload surat orang tua,", actor.nama, request.status, request.status);
   if (request.status === "PERLU_PERBAIKAN_FORMULIR") event(requestId, "Proses_Utama.bpmn", "Memperbaiki formulir", actor.nama, request.status, request.status);
   event(requestId, "Proses_Pengisian_Formulir.bpmn", "Mengecek status bebas tanggungan", "Sistem Cuti", request.status, request.status);
   notifyStudent(student.id, "Pengajuan diterima", "Formulir dan surat orang tua diterima oleh Sistem Cuti.", requestId);
   const attempt = request.status === "DRAFT" ? request.attempt : request.attempt + 1;
   if (request.status !== "DRAFT") db.update(leaveRequests).set({ attempt }).where(eq(leaveRequests.id, requestId)).run();
   db.insert(leaveChecks).values({ id: randomUUID(), requestId, jenis: "bebas_tanggungan", lolos: student.bebasTanggungan, pesan: student.bebasTanggungan ? "Bebas tanggungan." : "Masih memiliki tanggungan.", percobaanKe: attempt }).run();
   if (!student.bebasTanggungan) {
    to = "PERLU_REVISI_TANGGUNGAN"; note ||= "Selesaikan tanggungan lalu kirim revisi.";
    event(requestId, "Proses_Pengisian_Formulir.bpmn", "Mengirim notifikasi tanggungan", "Sistem Cuti", request.status, to, note);
    notifyStudent(student.id, "Tanggungan belum lunas", "Revisi formulir dan unggah kembali surat orang tua setelah tanggungan diselesaikan oleh universitas.", requestId);
   } else {
    db.insert(invoices).values({ id: randomUUID(), requestId, jenis: "ukt_25_persen", attemptNo: attempt, nominal: Math.round(student.ukt * RULES.persentaseUktCuti) }).run();
    to = "MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS";
    event(requestId, "Proses_Pengisian_Formulir.bpmn", "Menerbitkan tagihan UKT 25%", "Sistem Cuti", request.status, to);
    event(requestId, "Proses_Pengisian_Formulir.bpmn", "Mengirim notifikasi pada kaprodi dan fakultas", "Sistem Cuti", request.status, to);
    notifyRole("kaprodi", "Pengajuan cuti menunggu review", `Pengajuan mahasiswa ${student.nim} menunggu persetujuan Kaprodi.`, requestId);
    notifyRole("fakultas", "Pengajuan cuti menunggu review", `Pengajuan mahasiswa ${student.nim} menunggu persetujuan Fakultas.`, requestId);
   }
  }
  if (key === "approveKaprodi" || key === "approveFakultas") {
   const stage = key === "approveKaprodi" ? "kaprodi" : "fakultas";
   const attempt = request.attempt;
   const branchApprovals = db.select().from(approvals).where(and(eq(approvals.requestId, requestId), eq(approvals.attemptNo, attempt))).all();
   if (branchApprovals.some((approval) => approval.tahap === stage)) throw new Error("Cabang persetujuan ini sudah diproses pada percobaan tersebut.");
   db.insert(approvals).values({ id: randomUUID(), requestId, tahap: stage, keputusan: "disetujui", olehUserId: actor.userId, catatan: note || null, attemptNo: attempt }).run();
   {
    const fresh = [...branchApprovals, { tahap: stage, keputusan: "disetujui" }];
    if (["kaprodi", "fakultas"].every((branch) => fresh.some((approval) => approval.tahap === branch && approval.keputusan === "disetujui"))) {
     to = "MENUNGGU_PEMBAYARAN_UKT_25";
     event(requestId, "Proses_Pengisian_Formulir.bpmn", "Mengirim notifikasi persetujuan dan tagihan", "Sistem Cuti", request.status, to);
     notifyStudent(request.studentId, "Persetujuan dan tagihan UKT", "Kaprodi dan Fakultas menyetujui pengajuan. Silakan bayar UKT 25%.", requestId);
    }
   }
  }
  if (key === "pay25") {
   const invoice = db.select().from(invoices).where(and(eq(invoices.requestId, requestId), eq(invoices.jenis, "ukt_25_persen"), eq(invoices.status, "terbit"))).orderBy(desc(invoices.createdAt)).get();
   if (!invoice) throw new Error("Tagihan UKT 25% yang belum dibayar tidak ditemukan.");
   db.update(invoices).set({ status: "dibayar", tanggalBayar: new Date().toISOString() }).where(eq(invoices.id, invoice.id)).run();
   event(requestId, "Proses_Pengisian_Formulir.bpmn", "Membayar ukt 25%", actor.nama, request.status, request.status);
  }
  if (key === "payReturn") {
   const invoice = db.select().from(invoices).where(and(eq(invoices.requestId, requestId), eq(invoices.jenis, "ukt_aktif_kembali"))).get();
   if (!invoice || invoice.status !== "terbit") throw new Error("Tagihan UKT aktif kembali belum tersedia atau sudah dibayar.");
   db.update(invoices).set({ status: "dibayar", tanggalBayar: new Date().toISOString() }).where(eq(invoices.id, invoice.id)).run();
   event(requestId, task.bpmn, task.task, actor.nama, request.status, "MENUNGGU_PEMERIKSAAN_BERKAS", note || null);
   const docs = db.select().from(documents).where(eq(documents.requestId, requestId)).all();
   const complete = docs.some((doc) => doc.jenis === "ktm") && docs.some((doc) => doc.jenis === "berkas_tambahan");
   to = complete ? "MENUNGGU_PEMERIKSAAN_BERKAS" : "PERLU_LENGKAPI_BERKAS";
   event(requestId, "Proses_Utama.bpmn", "Memeriksa Berkas dari database", "Sistem Cuti", "MENUNGGU_PEMERIKSAAN_BERKAS", "MENUNGGU_PEMERIKSAAN_BERKAS");
   event(requestId, "Proses_Utama.bpmn", "apakah Berkas lengkap ?", "Sistem Cuti", "MENUNGGU_PEMERIKSAAN_BERKAS", to, complete ? "Berkas lengkap" : "Berkas belum lengkap");
  }
  if (key === "uploadReturnDocs") {
   const hasKtm = db.select().from(documents).all().some((doc) => doc.requestId === requestId && doc.jenis === "ktm");
   const hasExtra = db.select().from(documents).all().some((doc) => doc.requestId === requestId && doc.jenis === "berkas_tambahan");
   if (!hasKtm || !hasExtra) { to = "PERLU_LENGKAPI_BERKAS"; note ||= "KTM dan berkas tambahan masih harus dilengkapi."; }
   else {
    to = "MENUNGGU_PEMERIKSAAN_BERKAS";
   }
   event(requestId, task.bpmn, task.task, actor.nama, request.status, to, note || null);
   event(requestId, "Proses_Utama.bpmn", "Mengirim Berkas", actor.nama, request.status, to);
   event(requestId, "Proses_Utama.bpmn", "Memeriksa Berkas dari database", "Sistem Cuti", request.status, request.status);
   event(requestId, "Proses_Utama.bpmn", "apakah Berkas lengkap ?", "Sistem Cuti", request.status, to, hasKtm && hasExtra ? "Berkas lengkap" : "Berkas belum lengkap");
  }
  if (key === "requestSks") {
   const docs = db.select().from(documents).where(eq(documents.requestId, requestId)).all();
   if (!docs.some((doc) => doc.jenis === "surat_pengaktifan")) throw new Error("Surat pengaktifan digital harus tersedia sebelum mengajukan SKS.");
   if (!docs.some((doc) => doc.jenis === "ktm_sks") || !docs.some((doc) => doc.jenis === "berkas_sks")) throw new Error("KTM dan berkas pendukung SKS harus tersedia sebelum meminta persetujuan SKS.");
   const existing = db.select().from(sksRequests).where(eq(sksRequests.requestId, requestId)).get();
   if (existing) throw new Error("Pengajuan persetujuan SKS sudah dikirim.");
   const student = db.select().from(students).where(eq(students.id, request.studentId)).get();
   if (!student) throw new Error("Data mahasiswa tidak ditemukan.");
   const calculated = hitungSks(student.ipk);
   event(requestId, "Proses_Utama.bpmn", "Mengurus Persetujuan SKS", actor.nama, request.status, to);
   event(requestId, "Proses_Persetujuan_SKS.bpmn", "Membutuhkan Persetujuan SKS", actor.nama, request.status, to);
   event(requestId, "Proses_Persetujuan_SKS.bpmn", "Input berkas dan KTM pada sistem", actor.nama, request.status, to);
   db.insert(sksRequests).values({ id: randomUUID(), requestId, nominalSksHitung: calculated, nominalSksFinal: calculated, status: "menunggu_review" }).run();
   event(requestId, "Proses_Persetujuan_SKS.bpmn", "Mengambil  Berkas dan KTM Mahasiswa dalam database", "Sistem Cuti", request.status, to);
   event(requestId, "Proses_Persetujuan_SKS.bpmn", "Menghitung nominal sks otomatis", "Sistem Cuti", request.status, to, `${calculated} SKS berdasarkan IPK.`);
   event(requestId, "Proses_Persetujuan_SKS.bpmn", "Mengirim notifikasi persetujuan prodi", "Sistem Cuti", request.status, to);
   notifyRole("dosen_wali", "Persetujuan SKS menunggu review", `Nominal SKS mahasiswa ${student.nim} perlu ditinjau.`, requestId);
  }
  if (key === "approveSks") {
   const sks = db.select().from(sksRequests).where(and(eq(sksRequests.requestId, requestId), eq(sksRequests.status, "menunggu_review"))).get();
   if (!sks) throw new Error("Pengajuan SKS untuk direview tidak ditemukan.");
   const finalSks = options.nominalSks ?? sks.nominalSksHitung;
   if (!Number.isInteger(finalSks) || finalSks < 12 || finalSks > 24) throw new Error("Nominal SKS final harus 12 sampai 24.");
   if (finalSks !== sks.nominalSksHitung && !note.trim()) throw new Error("Catatan alasan wajib diisi saat nominal SKS diubah.");
   event(requestId, "Proses_Persetujuan_SKS.bpmn", "Mereview nominal sks", actor.nama, request.status, request.status, note || `Menyetujui hitungan ${finalSks} SKS.`);
   event(requestId, "Proses_Persetujuan_SKS.bpmn", "Memberi persetujuan SKS", actor.nama, request.status, to, note || null);
   db.update(sksRequests).set({ nominalSksFinal: finalSks, status: "ditetapkan", reviewerId: actor.userId }).where(eq(sksRequests.id, sks.id)).run();
   tetapkanSksSiakad(request.studentId, finalSks);
   event(requestId, "Proses_Persetujuan_SKS.bpmn", "Menetapkan dan Update SKS", "Sistem Cuti", request.status, to);
   event(requestId, "Proses_Persetujuan_SKS.bpmn", "Mengirim Notifikasi SKS", "Sistem Cuti", request.status, to);
   notifyStudent(request.studentId, "Persetujuan SKS selesai", `Dosen Wali menetapkan ${finalSks} SKS. Silakan mengisi KRS.`, requestId);
  }
  if (key === "submitKrs") {
   const record = db.select().from(siakadRecords).where(eq(siakadRecords.studentId, request.studentId)).get();
   if (!record || record.sksDitetapkan < 1) throw new Error("SKS belum ditetapkan di Siakad.");
   const selectedIds = options.courseIds ?? [];
   if (new Set(selectedIds).size !== selectedIds.length) throw new Error("Mata kuliah yang sama tidak boleh dipilih dua kali.");
   const student = db.select().from(students).where(eq(students.id, request.studentId)).get();
   const chosen = db.select().from(courseCatalog).where(inArray(courseCatalog.id, selectedIds)).all();
   if (!student || chosen.length !== selectedIds.length || chosen.some((course) => !course.aktif || course.programStudi !== student.programStudi)) throw new Error("Pilih mata kuliah yang tersedia untuk program studi Anda.");
   const total = chosen.reduce((sum, course) => sum + course.sks, 0);
   if (total > record.sksDitetapkan) throw new Error(`Total pilihan ${total} SKS melebihi batas ${record.sksDitetapkan} SKS.`);
   if (total !== record.sksDitetapkan) throw new Error(`Pilih mata kuliah hingga tepat ${record.sksDitetapkan} SKS (saat ini ${total}).`);
   for (const course of chosen) db.insert(krsSelections).values({ id: randomUUID(), requestId, courseId: course.id }).run();
   db.update(siakadRecords).set({ krsTerisi: true, updatedAt: new Date().toISOString() }).where(eq(siakadRecords.studentId, request.studentId)).run();
  }
  if (key === "signReturn") {
   to = "PROSES_SKS";
  }
  if (key === "payReturn" || key === "uploadReturnDocs") {
   if (to === "PERLU_LENGKAPI_BERKAS") {
    event(requestId, "Proses_Utama.bpmn", "Mengirim notifikasi berkas kurang", "Sistem Cuti", request.status, to);
    notifyStudent(request.studentId, "Berkas pengaktifan belum lengkap", "Lengkapi KTM dan berkas tambahan untuk melanjutkan pengaktifan.", requestId);
   }
  }
  const time = new Date().toISOString();
  const signatureHash = key === "signLeave" || key === "signReturn" ? createHash("sha256").update(`${request.id}:${actor.userId}:${time}`).digest("hex") : undefined;
  const signature = key === "signLeave" ? { nomorSurat: request.nomorSurat ?? `CUTI/${new Date().getFullYear()}/${request.id.slice(0, 8).toUpperCase()}`, tandaTanganNama: actor.nama, tandaTanganHash: signatureHash, ttdCutiNama: actor.nama, ttdCutiHash: signatureHash, ttdCutiWaktu: time } : key === "signReturn" ? { tandaTanganNama: actor.nama, tandaTanganHash: signatureHash, ttdAktifNama: actor.nama, ttdAktifHash: signatureHash, ttdAktifWaktu: time } : {};
  db.update(leaveRequests).set({ status: to, currentStep: task.task, updatedAt: time, ...signature }).where(eq(leaveRequests.id, requestId)).run();
  if (key !== "submit" && key !== "pay25" && key !== "payReturn" && key !== "uploadReturnDocs" && key !== "requestSks" && key !== "approveSks") event(requestId, task.bpmn, task.task, actor.nama, request.status, to, note || null);
  if (key === "submitKrs") event(requestId, "Proses_Utama.bpmn", "Selesai", actor.nama, to, to);
  return to;
 })();
}

export function prosesMasaCutiBerakhir(requestId?: string) {
 const now = new Date().toISOString();
 const due = db.select().from(leaveRequests).where(and(eq(leaveRequests.status, "MASA_CUTI"), lte(leaveRequests.tanggalAkhirCuti, now), ...(requestId ? [eq(leaveRequests.id, requestId)] : []))).all();
 let processed = 0;
 for (const request of due) sqlite.transaction(() => {
  const current = db.select().from(leaveRequests).where(and(eq(leaveRequests.id, request.id), eq(leaveRequests.status, "MASA_CUTI"), lte(leaveRequests.tanggalAkhirCuti, now))).get();
  if (!current) return;
  db.update(leaveRequests).set({ status: "CUTI_BERAKHIR", currentStep: "Masa cuti selesai", updatedAt: now }).where(and(eq(leaveRequests.id, current.id), eq(leaveRequests.status, "MASA_CUTI"))).run();
  const student = db.select().from(students).where(eq(students.id, current.studentId)).get();
  if (student && !db.select().from(invoices).where(and(eq(invoices.requestId, current.id), eq(invoices.jenis, "ukt_aktif_kembali"), eq(invoices.attemptNo, current.attempt))).get()) db.insert(invoices).values({ id: randomUUID(), requestId: current.id, jenis: "ukt_aktif_kembali", attemptNo: current.attempt, nominal: student.ukt, status: "terbit" }).run();
  event(current.id, "Proses_Utama.bpmn", "Masa cuti selesai", "Sistem Cuti", "MASA_CUTI", "CUTI_BERAKHIR");
  event(current.id, "Proses_Utama.bpmn", "Mengirim Notifikasi cuti berakhir", "Sistem Cuti", "MASA_CUTI", "CUTI_BERAKHIR");
  notifyStudent(current.studentId, "Masa cuti berakhir", "Silakan bayar UKT dan lengkapi dokumen untuk pengaktifan kembali.", current.id);
  processed++;
 })();
 return processed;
}

export function jalankanValidasi(requestId: string) {
 return sqlite.transaction(() => {
  const request = db.select().from(leaveRequests).where(eq(leaveRequests.id, requestId)).get();
  if (!request || request.status !== "MENUNGGU_VALIDASI_FORMULIR") throw new Error("Formulir belum siap divalidasi.");
  const student = db.select().from(students).where(eq(students.id, request.studentId)).get();
  if (!student) throw new Error("Data mahasiswa tidak ditemukan untuk validasi.");
  event(requestId, "Proses_Utama.bpmn", "Validasi formulir otomatis", "Sistem Cuti", request.status, request.status);
  event(requestId, "Proses_Pengecekan_Formulir.bpmn", "Menerima Formulir", "Sistem Cuti", request.status, request.status);
  event(requestId, "Proses_Pengecekan_Formulir.bpmn", "Mengecek Formulir", "Sistem Cuti", request.status, request.status);
  event(requestId, "Proses_Pengecekan_Formulir.bpmn", "Melakukan pengecekan", "Sistem Cuti", request.status, request.status);
  const checks = cekFormulir({ semester: student.semesterSaatIni, lamaCuti: request.lamaCuti, alasan: request.alasan, kategori: request.kategoriAlasan });
  const attempt = request.attempt;
  for (const check of checks) {
   db.insert(leaveChecks).values({ id: randomUUID(), requestId, jenis: check.jenis, lolos: check.lolos, pesan: check.pesan, percobaanKe: attempt }).run();
   event(requestId, "Proses_Pengecekan_Formulir.bpmn", check.jenis === "semester_saat_ini" ? "Semester saat ini" : check.jenis === "lama_cuti" ? "Lama cuti" : "Alasan Cuti", "Sistem Cuti", request.status, request.status, check.pesan);
  }
  event(requestId, "Proses_Pengecekan_Formulir.bpmn", "Pengecekan Selesai", "Sistem Cuti", request.status, request.status, `Percobaan ${attempt}.`);
  const valid = checks.every((check) => check.lolos);
  const to = valid ? "MENUNGGU_TTD_PIMPINAN" : "PERLU_PERBAIKAN_FORMULIR";
  event(requestId, "Proses_Pengecekan_Formulir.bpmn", "selesai", "Sistem Cuti", request.status, to);
  event(requestId, "Proses_Utama.bpmn", "Apakah Valid?", "Sistem Cuti", request.status, to, valid ? "Valid" : "Tidak valid");
  event(requestId, "Proses_Utama.bpmn", valid ? "Menyimpan biodata ke database" : "Mengirim notifikasi perbaikan", "Sistem Cuti", request.status, to, checks.filter((check) => !check.lolos).map((check) => check.pesan).join(" ") || null);
  if (valid) {
   const biodata = { nim: student.nim, nama: db.select().from(users).where(eq(users.id, student.userId)).get()?.nama ?? "", programStudi: student.programStudi, fakultas: student.fakultas, semester: student.semesterSaatIni, nomorHp: student.nomorHp, ukt: student.ukt, ipk: student.ipk };
   db.update(leaveRequests).set({ biodataSnapshot: JSON.stringify(biodata) }).where(eq(leaveRequests.id, requestId)).run();
   event(requestId, "Proses_Utama.bpmn", "Mengubah status secara otomatis di siakad", "Sistem Siakad", request.status, to);
   ubahStatusSiakad(request.studentId, "cuti");
   event(requestId, "Proses_Utama.bpmn", "Mengrirm notifikasi ke pimpinan", "Sistem Cuti", request.status, to);
   notifyRole("pimpinan_bak", "Pengajuan cuti menunggu tanda tangan", "Formulir mahasiswa lolos validasi dan siap ditandatangani.", requestId);
  } else notifyStudent(request.studentId, "Formulir perlu diperbaiki", checks.filter((check) => !check.lolos).map((check) => check.pesan).join(" "), requestId);
  db.update(leaveRequests).set({ status: to, currentStep: valid ? "Menunggu tanda tangan Pimpinan BAK" : "Perbaiki formulir", updatedAt: new Date().toISOString() }).where(eq(leaveRequests.id, requestId)).run();
  return to;
 })();
}
