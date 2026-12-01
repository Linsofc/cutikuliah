import { createHash, randomUUID } from "node:crypto";
import { and, desc, eq, inArray, lte, ne } from "drizzle-orm";
import { db, sqlite } from "@/app/db/client";
import { approvals, courseCatalog, documents, invoices, krsSelections, leaveChecks, leaveRequests, processEvents, siakadRecords, sksRequests, students, users } from "@/app/db/schema";
import { cekFormulir, hitungSks, RULES } from "@/app/lib/rules";
import { kirimNotifikasi } from "@/app/lib/services/notifier";
import { tetapkanSksSiakad, ubahStatusSiakad } from "@/app/lib/services/siakad";
import type { Session } from "@/app/lib/auth/session";

type Task = { from: string[]; to: string; roles: Session["role"][]; task: string; bpmn: string };
const tasks = {
 reviseLiability: { from: ["PERLU_REVISI_TANGGUNGAN"], to: "PERLU_REVISI_TANGGUNGAN", roles: ["mahasiswa"], task: "Merevisi formulir", bpmn: "Proses_Pengisian_Formulir.bpmn" },
 clearLiability: { from: ["PERLU_REVISI_TANGGUNGAN"], to: "PERLU_REVISI_TANGGUNGAN", roles: ["admin"], task: "Mengecek status bebas tanggungan", bpmn: "Proses_Pengisian_Formulir.bpmn" },
 submit: { from: ["DRAFT", "PERLU_REVISI_TANGGUNGAN", "PERLU_PERBAIKAN_FORMULIR"], to: "MENUNGGU_CEK_TANGGUNGAN", roles: ["mahasiswa"], task: "Mengupload surat orang tua", bpmn: "Proses_Pengisian_Formulir.bpmn" },
 approveKaprodi: { from: ["MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS"], to: "MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS", roles: ["kaprodi"], task: "Mengecek dan menyetujui pengajuan cuti (Kaprodi)", bpmn: "Proses_Pengisian_Formulir.bpmn" },
 approveFakultas: { from: ["MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS"], to: "MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS", roles: ["fakultas"], task: "Mengecek dan menyetujui pengajuan cuti (Fakultas)", bpmn: "Proses_Pengisian_Formulir.bpmn" },
 pay25: { from: ["MENUNGGU_PEMBAYARAN_UKT_25"], to: "MENUNGGU_VALIDASI_FORMULIR", roles: ["mahasiswa"], task: "Membayar UKT 25%", bpmn: "Proses_Pengisian_Formulir.bpmn" },
 signLeave: { from: ["MENUNGGU_TTD_PIMPINAN"], to: "MASA_CUTI", roles: ["pimpinan_bak"], task: "Menyetujui dan tanda tangan digital", bpmn: "Proses_Utama.bpmn" },
 payReturn: { from: ["CUTI_BERAKHIR"], to: "MENUNGGU_PEMERIKSAAN_BERKAS", roles: ["mahasiswa"], task: "Membayar UKT", bpmn: "Proses_Utama.bpmn" },
 uploadReturnDocs: { from: ["PERLU_LENGKAPI_BERKAS"], to: "PERLU_LENGKAPI_BERKAS", roles: ["mahasiswa"], task: "Melengkapi berkas", bpmn: "Proses_Utama.bpmn" },
 signReturn: { from: ["MENUNGGU_TTD_SURAT_PENGAKTIFAN"], to: "PROSES_SKS", roles: ["pimpinan_bak"], task: "Menandatangani Surat Pengaktifan secara digital", bpmn: "Proses_Utama.bpmn" },
 requestSks: { from: ["PROSES_SKS"], to: "MENUNGGU_REVIEW_SKS", roles: ["mahasiswa"], task: "Input berkas dan KTM pada sistem", bpmn: "Proses_Persetujuan_SKS.bpmn" },
 approveSks: { from: ["MENUNGGU_REVIEW_SKS"], to: "MENUNGGU_KRS", roles: ["dosen_wali"], task: "Memberi persetujuan SKS", bpmn: "Proses_Persetujuan_SKS.bpmn" },
 submitKrs: { from: ["MENUNGGU_KRS"], to: "SELESAI", roles: ["mahasiswa"], task: "Mengisi KRS secara online", bpmn: "Proses_Utama.bpmn" },
} satisfies Record<string, Task>;
type ActionKey = keyof typeof tasks;
type ActionOptions = { decision?: "disetujui" | "ditolak"; nominalSks?: number; courseIds?: string[] };

function event(requestId: string, bpmnFile: string, bpmnTask: string, actor: string, from: string | null, to: string | null, note: string | null = null) {
 db.insert(processEvents).values({ id: randomUUID(), requestId, bpmnFile, bpmnTask, aktor: actor, dariStatus: from, keStatus: to, catatan: note, waktu: new Date().toISOString() }).run();
}
function notifyRole(role: Session["role"], title: string, message: string, requestId: string) {
 const request = db.select().from(leaveRequests).where(eq(leaveRequests.id, requestId)).get();
 const student = request && db.select().from(students).where(eq(students.id, request.studentId)).get();
 if (!student) return;
 const recipients = role === "kaprodi" ? db.select().from(users).where(and(eq(users.role, role), eq(users.programStudi, student.programStudi))).all()
  : role === "fakultas" ? db.select().from(users).where(and(eq(users.role, role), eq(users.fakultas, student.fakultas))).all()
  : role === "dosen_wali" && student.dosenWaliId ? db.select().from(users).where(and(eq(users.role, role), eq(users.id, student.dosenWaliId))).all()
  : role === "dosen_wali" ? [] : db.select().from(users).where(eq(users.role, role)).all();
 for (const recipient of recipients) kirimNotifikasi(recipient.id, title, message, `/dashboard?requestId=${requestId}`);
}
function notifyStudent(studentId: string, title: string, message: string, requestId?: string) {
 const student = db.select().from(students).where(eq(students.id, studentId)).get();
 if (student) kirimNotifikasi(student.userId, title, message, requestId ? `/dashboard?requestId=${requestId}` : "/dashboard");
}
function ownerCheck(requestId: string, actor: Session, allowed: Session["role"][]) {
 const request = db.select().from(leaveRequests).where(eq(leaveRequests.id, requestId)).get();
 if (!request) throw new Error("Pengajuan tidak ditemukan.");
 if (!allowed.includes(actor.role)) throw new Error("Peran Anda tidak diizinkan melakukan langkah ini.");
 if (actor.role === "mahasiswa") {
  const student = db.select().from(students).where(eq(students.id, request.studentId)).get();
  if (!student || student.userId !== actor.userId) throw new Error("Pengajuan bukan milik Anda.");
 }
 if (["kaprodi", "fakultas", "dosen_wali"].includes(actor.role)) {
  const student = db.select().from(students).where(eq(students.id, request.studentId)).get();
  const staff = db.select().from(users).where(eq(users.id, actor.userId)).get();
  const scoped = actor.role === "kaprodi" ? staff?.programStudi === student?.programStudi : actor.role === "fakultas" ? staff?.fakultas === student?.fakultas : student?.dosenWaliId === actor.userId;
  if (!scoped) throw new Error("Pengajuan ini berada di luar cakupan tugas Anda.");
 }
 return request;
}

export function transisi(key: ActionKey, actor: Session, requestId: string, note = "", options: ActionOptions = {}) {
 const task = tasks[key];
 return sqlite.transaction(() => {
 const resultingStatus = sqlite.transaction(() => {
  const request = ownerCheck(requestId, actor, task.roles);
  if (!task.from.includes(request.status)) throw new Error("Transisi tidak diizinkan pada status saat ini.");
  let to = task.to;
  if (key === "reviseLiability") {
   note ||= "Mahasiswa merevisi formulir dan mengirim ulang dokumen. Status tanggungan diperiksa kembali oleh Sistem Cuti.";
  }
  if (key === "clearLiability") {
   db.update(students).set({ bebasTanggungan: true, updatedAt: new Date().toISOString() }).where(eq(students.id, request.studentId)).run();
   note ||= "Universitas mengonfirmasi tanggungan telah lunas.";
  }
  if (key === "submit") {
   const parentLetter = db.select().from(documents).all().some((doc) => doc.requestId === requestId && doc.jenis === "surat_orang_tua");
   if (!parentLetter) throw new Error("Unggah surat orang tua sebelum mengirim formulir.");
   const student = db.select().from(students).where(eq(students.id, request.studentId)).get();
   if (!student) throw new Error("Data mahasiswa tidak ditemukan.");
   event(requestId, "Proses_Utama.bpmn", "Mengakses link formulir online", actor.nama, request.status, request.status);
   event(requestId, "Proses_Pengisian_Formulir.bpmn", "Membuka modul cuti", actor.nama, request.status, request.status);
   event(requestId, "Proses_Pengisian_Formulir.bpmn", "Mengupload surat orang tua", actor.nama, request.status, request.status);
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
   const decision = options.decision ?? "disetujui";
   db.insert(approvals).values({ id: randomUUID(), requestId, tahap: stage, keputusan: decision, olehUserId: actor.userId, catatan: note, attemptNo: attempt }).run();
   if (decision === "ditolak") {
    to = "PERLU_PERBAIKAN_FORMULIR";
    note ||= "Persetujuan ditolak; mahasiswa perlu memperbaiki pengajuan.";
    const otherStage = stage === "kaprodi" ? "fakultas" : "kaprodi";
    const relatedStudent = db.select().from(students).where(eq(students.id, request.studentId)).get();
    const counterpart = otherStage === "kaprodi" ? (relatedStudent?.programStudi ? db.select().from(users).where(and(eq(users.role, "kaprodi"), eq(users.programStudi, relatedStudent.programStudi))).get() : undefined) : (relatedStudent?.fakultas ? db.select().from(users).where(and(eq(users.role, "fakultas"), eq(users.fakultas, relatedStudent.fakultas))).get() : undefined);
    if (counterpart && !branchApprovals.some((approval) => approval.tahap === otherStage)) db.insert(approvals).values({ id: randomUUID(), requestId, tahap: otherStage, keputusan: "dibatalkan", olehUserId: counterpart.id, attemptNo: attempt, catatan: "Dibatalkan karena cabang lain meminta revisi." }).run();
    notifyStudent(request.studentId, "Pengajuan perlu diperbaiki", `${stage === "kaprodi" ? "Kaprodi" : "Fakultas"} menolak pengajuan. Catatan: ${note}`, requestId);
   } else {
    const fresh = [...branchApprovals, { tahap: stage, keputusan: decision }];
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
   event(requestId, "Proses_Pengisian_Formulir.bpmn", "Membayar UKT 25%", actor.nama, request.status, request.status);
   event(requestId, "Proses_Pengisian_Formulir.bpmn", "Surat Pengajuan diterbitkan", "Sistem Cuti", request.status, to);
   event(requestId, "Proses_Utama.bpmn", "Menyerahkan formulir secara online", actor.nama, request.status, to);
  }
  if (key === "payReturn") {
   const invoice = db.select().from(invoices).where(and(eq(invoices.requestId, requestId), eq(invoices.jenis, "ukt_aktif_kembali"))).get();
   if (!invoice || invoice.status !== "terbit") throw new Error("Tagihan UKT aktif kembali belum tersedia atau sudah dibayar.");
   db.update(invoices).set({ status: "dibayar", tanggalBayar: new Date().toISOString() }).where(eq(invoices.id, invoice.id)).run();
   const docs = db.select().from(documents).where(eq(documents.requestId, requestId)).all();
   const complete = docs.some((doc) => doc.jenis === "ktm") && docs.some((doc) => doc.jenis === "berkas_tambahan");
   to = complete ? "MENUNGGU_TTD_SURAT_PENGAKTIFAN" : "PERLU_LENGKAPI_BERKAS";
   if (complete) { ubahStatusSiakad(request.studentId, "aktif"); event(requestId, "Proses_Utama.bpmn", "Mengubah status menjadi aktif", "Sistem Siakad", request.status, to); event(requestId, "Proses_Utama.bpmn", "Menerbitkan Draft Surat Pengaktifan Digital", "Sistem Cuti", request.status, to); }
  }
  if (key === "uploadReturnDocs") {
   const hasKtm = db.select().from(documents).all().some((doc) => doc.requestId === requestId && doc.jenis === "ktm");
   const hasExtra = db.select().from(documents).all().some((doc) => doc.requestId === requestId && doc.jenis === "berkas_tambahan");
   if (!hasKtm || !hasExtra) { to = "PERLU_LENGKAPI_BERKAS"; note ||= "KTM dan berkas tambahan masih harus dilengkapi."; }
   else {
    to = "MENUNGGU_TTD_SURAT_PENGAKTIFAN";
    ubahStatusSiakad(request.studentId, "aktif");
    event(requestId, "Proses_Utama.bpmn", "Mengubah status menjadi aktif", "Sistem Siakad", request.status, to);
    event(requestId, "Proses_Utama.bpmn", "Menerbitkan Draft Surat Pengaktifan Digital", "Sistem Cuti", request.status, to);
   }
  }
  if (key === "requestSks") {
   const docs = db.select().from(documents).where(eq(documents.requestId, requestId)).all();
   if (!docs.some((doc) => doc.jenis === "ktm_sks") || !docs.some((doc) => doc.jenis === "berkas_sks")) throw new Error("KTM dan berkas pendukung SKS harus tersedia sebelum meminta persetujuan SKS.");
   const existing = db.select().from(sksRequests).where(and(eq(sksRequests.requestId, requestId), ne(sksRequests.status, "ditolak"))).get();
   if (existing) throw new Error("Pengajuan persetujuan SKS sudah dikirim.");
   const student = db.select().from(students).where(eq(students.id, request.studentId)).get();
   if (!student) throw new Error("Data mahasiswa tidak ditemukan.");
   const calculated = hitungSks(student.ipk);
   event(requestId, "Proses_Persetujuan_SKS.bpmn", "Membutuhkan Persetujuan SKS", actor.nama, request.status, to);
   db.insert(sksRequests).values({ id: randomUUID(), requestId, nominalSksHitung: calculated, nominalSksFinal: calculated, status: "menunggu_review" }).run();
   event(requestId, "Proses_Persetujuan_SKS.bpmn", "Mengambil Berkas dan KTM Mahasiswa dalam database", "Sistem Cuti", request.status, to);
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
   event(requestId, "Proses_Persetujuan_SKS.bpmn", "Mengecek Notifikasi SKS", actor.nama, request.status, request.status);
  }
  if (key === "signLeave") {
   ubahStatusSiakad(request.studentId, "cuti");
   const start = new Date(); const end = new Date(start); end.setMonth(end.getMonth() + request.lamaCuti * 6);
   db.update(leaveRequests).set({ tanggalMulaiCuti: start.toISOString(), tanggalAkhirCuti: end.toISOString() }).where(eq(leaveRequests.id, requestId)).run();
  }
  if (key === "signReturn") {
   to = "PROSES_SKS";
  }
  if (key === "payReturn" || key === "uploadReturnDocs") {
   const statusAfterPayment = key === "payReturn" ? "MENUNGGU_PEMERIKSAAN_BERKAS" : request.status;
   event(requestId, "Proses_Utama.bpmn", "Memeriksa Berkas dari database", "Sistem Cuti", statusAfterPayment, to, note || null);
   if (to === "PERLU_LENGKAPI_BERKAS") {
    event(requestId, "Proses_Utama.bpmn", "Mengirim notifikasi berkas kurang", "Sistem Cuti", statusAfterPayment, to);
    notifyStudent(request.studentId, "Berkas pengaktifan belum lengkap", "Lengkapi KTM dan berkas tambahan untuk melanjutkan pengaktifan.", requestId);
   }
   if (to === "MENUNGGU_TTD_SURAT_PENGAKTIFAN") notifyRole("pimpinan_bak", "Surat pengaktifan menunggu tanda tangan", "Berkas pengaktifan lengkap dan siap ditandatangani.", requestId);
   if (to === "MENUNGGU_TTD_SURAT_PENGAKTIFAN") event(requestId, "Proses_Utama.bpmn", "Mengirim Notifikasi Persetujuan", "Sistem Cuti", statusAfterPayment, to);
   if (key === "uploadReturnDocs") event(requestId, "Proses_Utama.bpmn", "Mengirim Berkas", actor.nama, request.status, to);
  }
  const time = new Date().toISOString();
  const signatureHash = key === "signLeave" || key === "signReturn" ? createHash("sha256").update(`${request.id}:${actor.userId}:${time}`).digest("hex") : undefined;
  const signature = key === "signLeave" ? { nomorSurat: request.nomorSurat ?? `CUTI/${new Date().getFullYear()}/${request.id.slice(0, 8).toUpperCase()}`, tandaTanganNama: actor.nama, tandaTanganHash: signatureHash, ttdCutiNama: actor.nama, ttdCutiHash: signatureHash, ttdCutiWaktu: time } : key === "signReturn" ? { tandaTanganNama: actor.nama, tandaTanganHash: signatureHash, ttdAktifNama: actor.nama, ttdAktifHash: signatureHash, ttdAktifWaktu: time } : {};
  db.update(leaveRequests).set({ status: to, currentStep: task.task, updatedAt: time, ...signature }).where(eq(leaveRequests.id, requestId)).run();
  if (key !== "submit" && key !== "pay25") event(requestId, task.bpmn, task.task, actor.nama, request.status, to, note || null);
  if (key === "submitKrs") notifyStudent(request.studentId, "KRS berhasil dikirim", "Pengisian KRS selesai. Siklus pengajuan cuti telah berakhir.", requestId);
 return to;
 })();
 if (key === "pay25" && resultingStatus === "MENUNGGU_VALIDASI_FORMULIR") jalankanValidasi(requestId);
 return resultingStatus;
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
  const checks = cekFormulir({ semester: student.semesterSaatIni, lamaCuti: request.lamaCuti, alasan: request.alasan, kategori: request.kategoriAlasan });
  const attempt = request.attempt;
  for (const check of checks) {
   db.insert(leaveChecks).values({ id: randomUUID(), requestId, jenis: check.jenis, lolos: check.lolos, pesan: check.pesan, percobaanKe: attempt }).run();
   event(requestId, "Proses_Pengecekan_Formulir.bpmn", check.jenis === "semester_saat_ini" ? "Semester saat ini" : check.jenis === "lama_cuti" ? "Lama cuti" : "Alasan Cuti", "Sistem Cuti", request.status, request.status, check.pesan);
  }
  event(requestId, "Proses_Pengecekan_Formulir.bpmn", "Pengecekan Selesai", "Sistem Cuti", request.status, request.status, `Percobaan ${attempt}.`);
  const valid = checks.every((check) => check.lolos);
  const to = valid ? "MENUNGGU_TTD_PIMPINAN" : "PERLU_PERBAIKAN_FORMULIR";
  event(requestId, "Proses_Utama.bpmn", valid ? "Menyimpan biodata ke database" : "Mengirim notifikasi perbaikan", "Sistem Cuti", request.status, to, checks.filter((check) => !check.lolos).map((check) => check.pesan).join(" ") || null);
  if (valid) {
   const biodata = { nim: student.nim, nama: db.select().from(users).where(eq(users.id, student.userId)).get()?.nama ?? "", programStudi: student.programStudi, fakultas: student.fakultas, semester: student.semesterSaatIni, nomorHp: student.nomorHp, ukt: student.ukt, ipk: student.ipk };
   db.update(leaveRequests).set({ biodataSnapshot: JSON.stringify(biodata) }).where(eq(leaveRequests.id, requestId)).run();
   event(requestId, "Proses_Utama.bpmn", "Mengubah status secara otomatis di siakad", "Sistem Siakad", request.status, to);
   ubahStatusSiakad(request.studentId, "cuti");
   event(requestId, "Proses_Utama.bpmn", "Mengirim notifikasi ke pimpinan", "Sistem Cuti", request.status, to);
   notifyRole("pimpinan_bak", "Pengajuan cuti menunggu tanda tangan", "Formulir mahasiswa lolos validasi dan siap ditandatangani.", requestId);
  } else notifyStudent(request.studentId, "Formulir perlu diperbaiki", checks.filter((check) => !check.lolos).map((check) => check.pesan).join(" "), requestId);
  db.update(leaveRequests).set({ status: to, currentStep: valid ? "Menunggu tanda tangan Pimpinan BAK" : "Perbaiki formulir", updatedAt: new Date().toISOString() }).where(eq(leaveRequests.id, requestId)).run();
  return to;
 })();
}
