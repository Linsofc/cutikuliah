import { createHash, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { db, sqlite } from "@/app/db/client";
import { approvals, courseCatalog, documents, invoices, krsSelections, leaveChecks, leaveRequests, processEvents, siakadRecords, sksRequests, students, users } from "@/app/db/schema";
import { cekFormulir, hitungSks, RULES } from "@/app/lib/rules";
import { kirimNotifikasi } from "@/app/lib/services/notifier";
import { tetapkanSksSiakad, ubahStatusSiakad } from "@/app/lib/services/siakad";
import type { Session } from "@/app/lib/auth/session";

type Task = { from: string[]; to: string; roles: Session["role"][]; task: string; bpmn: string };
const tasks = {
 reviseLiability: { from: ["PERLU_REVISI_TANGGUNGAN"], to: "PERLU_REVISI_TANGGUNGAN", roles: ["mahasiswa"], task: "Merevisi formulir", bpmn: "Proses_Pengisian_Formulir.bpmn" },
 submit: { from: ["DRAFT", "PERLU_REVISI_TANGGUNGAN", "PERLU_PERBAIKAN_FORMULIR"], to: "MENUNGGU_CEK_TANGGUNGAN", roles: ["mahasiswa"], task: "Mengupload surat orang tua", bpmn: "Proses_Pengisian_Formulir.bpmn" },
 approveKaprodi: { from: ["MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS"], to: "MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS", roles: ["kaprodi"], task: "Mengecek dan menyetujui pengajuan cuti (Kaprodi)", bpmn: "Proses_Pengisian_Formulir.bpmn" },
 approveFakultas: { from: ["MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS"], to: "MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS", roles: ["fakultas"], task: "Mengecek dan menyetujui pengajuan cuti (Fakultas)", bpmn: "Proses_Pengisian_Formulir.bpmn" },
 pay25: { from: ["MENUNGGU_PEMBAYARAN_UKT_25"], to: "MENUNGGU_VALIDASI_FORMULIR", roles: ["mahasiswa"], task: "Membayar UKT 25%", bpmn: "Proses_Pengisian_Formulir.bpmn" },
 signLeave: { from: ["MENUNGGU_TTD_PIMPINAN"], to: "MASA_CUTI", roles: ["pimpinan_bak"], task: "Menyetujui dan tanda tangan digital", bpmn: "Proses_Utama.bpmn" },
 payReturn: { from: ["CUTI_BERAKHIR", "PERLU_LENGKAPI_BERKAS"], to: "MENUNGGU_PEMERIKSAAN_BERKAS", roles: ["mahasiswa"], task: "Membayar UKT", bpmn: "Proses_Utama.bpmn" },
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
function notifyRole(role: Session["role"], title: string, message: string, href = "/dashboard") {
 for (const recipient of db.select().from(users).all().filter((user) => user.role === role)) kirimNotifikasi(recipient.id, title, message, href);
}
function notifyStudent(studentId: string, title: string, message: string, href = "/dashboard") {
 const student = db.select().from(students).where(eq(students.id, studentId)).get();
 if (student) kirimNotifikasi(student.userId, title, message, href);
}
function ownerCheck(requestId: string, actor: Session, allowed: Session["role"][]) {
 const request = db.select().from(leaveRequests).where(eq(leaveRequests.id, requestId)).get();
 if (!request) throw new Error("Pengajuan tidak ditemukan.");
 if (!allowed.includes(actor.role)) throw new Error("Peran Anda tidak diizinkan melakukan langkah ini.");
 if (actor.role === "mahasiswa") {
  const student = db.select().from(students).where(eq(students.id, request.studentId)).get();
  if (!student || student.userId !== actor.userId) throw new Error("Pengajuan bukan milik Anda.");
 }
 return request;
}

export function transisi(key: ActionKey, actor: Session, requestId: string, note = "", options: ActionOptions = {}) {
 const task = tasks[key];
 return sqlite.transaction(() => {
  const request = ownerCheck(requestId, actor, task.roles);
  if (!task.from.includes(request.status)) throw new Error("Transisi tidak diizinkan pada status saat ini.");
  let to = task.to;
  if (key === "reviseLiability") {
   // ASSUMPTION: revisi mahasiswa merupakan pernyataan bahwa tunggakan telah dilunasi.
   db.update(students).set({ bebasTanggungan: true, updatedAt: new Date().toISOString() }).where(eq(students.id, request.studentId)).run();
   note ||= "Mahasiswa menyatakan tanggungan telah diselesaikan.";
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
   event(requestId, "Proses_Utama.bpmn", "Menyerahkan formulir secara online", actor.nama, request.status, request.status);
   event(requestId, "Proses_Pengisian_Formulir.bpmn", "Mengecek status bebas tanggungan", "Sistem Cuti", request.status, request.status);
   const attempt = db.select().from(leaveChecks).all().filter((check) => check.requestId === requestId && check.jenis === "bebas_tanggungan").length + 1;
   db.insert(leaveChecks).values({ id: randomUUID(), requestId, jenis: "bebas_tanggungan", lolos: student.bebasTanggungan, pesan: student.bebasTanggungan ? "Bebas tanggungan." : "Masih memiliki tanggungan.", percobaanKe: attempt }).run();
   if (!student.bebasTanggungan) {
    to = "PERLU_REVISI_TANGGUNGAN"; note ||= "Selesaikan tanggungan lalu kirim revisi.";
    event(requestId, "Proses_Pengisian_Formulir.bpmn", "Mengirim notifikasi tanggungan", "Sistem Cuti", request.status, to, note);
    notifyStudent(student.id, "Tanggungan belum lunas", "Perbarui status tanggungan Anda setelah menyelesaikannya, lalu kirim formulir kembali.");
   } else {
    db.insert(invoices).values({ id: randomUUID(), requestId, jenis: "ukt_25_persen", nominal: Math.round(student.ukt * RULES.persentaseUktCuti) }).run();
    to = "MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS";
    event(requestId, "Proses_Pengisian_Formulir.bpmn", "Menerbitkan tagihan UKT 25%", "Sistem Cuti", request.status, to);
    event(requestId, "Proses_Pengisian_Formulir.bpmn", "Mengirim notifikasi pada kaprodi dan fakultas", "Sistem Cuti", request.status, to);
    notifyRole("kaprodi", "Pengajuan cuti menunggu review", `Pengajuan mahasiswa ${student.nim} menunggu persetujuan Kaprodi.`);
    notifyRole("fakultas", "Pengajuan cuti menunggu review", `Pengajuan mahasiswa ${student.nim} menunggu persetujuan Fakultas.`);
   }
  }
  if (key === "approveKaprodi" || key === "approveFakultas") {
   const stage = key === "approveKaprodi" ? "kaprodi" : "fakultas";
   const attempt = Math.max(1, ...db.select().from(leaveChecks).all().filter((check) => check.requestId === requestId && check.jenis === "bebas_tanggungan").map((check) => check.percobaanKe));
   const branchApprovals = db.select().from(approvals).all().filter((approval) => approval.requestId === requestId && approval.attemptNo === attempt);
   if (branchApprovals.some((approval) => approval.tahap === stage)) throw new Error("Cabang persetujuan ini sudah diproses pada percobaan tersebut.");
   const decision = options.decision ?? "disetujui";
   db.insert(approvals).values({ id: randomUUID(), requestId, tahap: stage, keputusan: decision, olehUserId: actor.userId, catatan: note, attemptNo: attempt }).run();
   if (decision === "ditolak") {
    to = "PERLU_PERBAIKAN_FORMULIR";
    note ||= "Persetujuan ditolak; mahasiswa perlu memperbaiki pengajuan.";
    notifyStudent(request.studentId, "Pengajuan perlu diperbaiki", `${stage === "kaprodi" ? "Kaprodi" : "Fakultas"} menolak pengajuan. Catatan: ${note}`);
   } else {
    const fresh = [...branchApprovals, { tahap: stage, keputusan: decision }];
    if (["kaprodi", "fakultas"].every((branch) => fresh.some((approval) => approval.tahap === branch && approval.keputusan === "disetujui"))) {
     to = "MENUNGGU_PEMBAYARAN_UKT_25";
     event(requestId, "Proses_Pengisian_Formulir.bpmn", "Mengirim notifikasi persetujuan dan tagihan", "Sistem Cuti", request.status, to);
     notifyStudent(request.studentId, "Persetujuan dan tagihan UKT", "Kaprodi dan Fakultas menyetujui pengajuan. Silakan bayar UKT 25%.", "/dashboard");
    }
   }
  }
  if (key === "pay25") {
   const invoice = db.select().from(invoices).all().filter((item) => item.requestId === requestId && item.jenis === "ukt_25_persen" && item.status === "terbit").at(-1);
   if (!invoice) throw new Error("Tagihan UKT 25% yang belum dibayar tidak ditemukan.");
   db.update(invoices).set({ status: "dibayar", tanggalBayar: new Date().toISOString() }).where(eq(invoices.id, invoice.id)).run();
   event(requestId, "Proses_Pengisian_Formulir.bpmn", "Surat Pengajuan diterbitkan", "Sistem Cuti", request.status, to);
  }
  if (key === "payReturn") {
   const student = db.select().from(students).where(eq(students.id, request.studentId)).get();
   if (!student) throw new Error("Data mahasiswa tidak ditemukan.");
   const paid = db.select().from(invoices).all().some((invoice) => invoice.requestId === requestId && invoice.jenis === "ukt_aktif_kembali" && invoice.status === "dibayar");
   if (!paid) db.insert(invoices).values({ id: randomUUID(), requestId, jenis: "ukt_aktif_kembali", nominal: student.ukt, status: "dibayar", tanggalBayar: new Date().toISOString() }).run();
   const docs = db.select().from(documents).all().filter((doc) => doc.requestId === requestId);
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
   const docs = db.select().from(documents).all().filter((doc) => doc.requestId === requestId);
   if (!docs.some((doc) => doc.jenis === "ktm") || !docs.some((doc) => doc.jenis === "berkas_tambahan")) throw new Error("KTM dan berkas pendukung harus tersedia sebelum meminta persetujuan SKS.");
   const existing = db.select().from(sksRequests).all().find((item) => item.requestId === requestId && item.status !== "ditolak");
   if (existing) throw new Error("Pengajuan persetujuan SKS sudah dikirim.");
   const student = db.select().from(students).where(eq(students.id, request.studentId)).get();
   if (!student) throw new Error("Data mahasiswa tidak ditemukan.");
   const calculated = hitungSks(student.ipk);
   event(requestId, "Proses_Persetujuan_SKS.bpmn", "Membutuhkan Persetujuan SKS", actor.nama, request.status, to);
   db.insert(sksRequests).values({ id: randomUUID(), requestId, nominalSksHitung: calculated, nominalSksFinal: calculated, status: "menunggu_review" }).run();
   event(requestId, "Proses_Persetujuan_SKS.bpmn", "Mengambil Berkas dan KTM Mahasiswa dalam database", "Sistem Cuti", request.status, to);
   event(requestId, "Proses_Persetujuan_SKS.bpmn", "Menghitung nominal sks otomatis", "Sistem Cuti", request.status, to, `${calculated} SKS berdasarkan IPK.`);
   event(requestId, "Proses_Persetujuan_SKS.bpmn", "Mengirim notifikasi persetujuan prodi", "Sistem Cuti", request.status, to);
   notifyRole("dosen_wali", "Persetujuan SKS menunggu review", `Nominal SKS mahasiswa ${student.nim} perlu ditinjau.`);
  }
  if (key === "approveSks") {
   const sks = db.select().from(sksRequests).all().find((item) => item.requestId === requestId && item.status === "menunggu_review");
   if (!sks) throw new Error("Pengajuan SKS untuk direview tidak ditemukan.");
   const finalSks = options.nominalSks ?? sks.nominalSksHitung;
   if (!Number.isInteger(finalSks) || finalSks < 1 || finalSks > 24) throw new Error("Nominal SKS final harus 1 sampai 24.");
   if (finalSks !== sks.nominalSksHitung && !note.trim()) throw new Error("Catatan alasan wajib diisi saat nominal SKS diubah.");
   event(requestId, "Proses_Persetujuan_SKS.bpmn", "Mereview nominal sks", actor.nama, request.status, request.status, note || `Menyetujui hitungan ${finalSks} SKS.`);
   db.update(sksRequests).set({ nominalSksFinal: finalSks, status: "ditetapkan", reviewerId: actor.userId }).where(eq(sksRequests.id, sks.id)).run();
   tetapkanSksSiakad(request.studentId, finalSks);
   event(requestId, "Proses_Persetujuan_SKS.bpmn", "Menetapkan dan Update SKS", "Sistem Cuti", request.status, to);
   event(requestId, "Proses_Persetujuan_SKS.bpmn", "Mengirim Notifikasi SKS", "Sistem Cuti", request.status, to);
   notifyStudent(request.studentId, "Persetujuan SKS selesai", `Dosen Wali menetapkan ${finalSks} SKS. Silakan mengisi KRS.`);
  }
  if (key === "submitKrs") {
   const record = db.select().from(siakadRecords).all().find((row) => row.studentId === request.studentId);
   if (!record || record.sksDitetapkan < 1) throw new Error("SKS belum ditetapkan di Siakad.");
   const selectedIds = options.courseIds ?? [];
   if (new Set(selectedIds).size !== selectedIds.length) throw new Error("Mata kuliah yang sama tidak boleh dipilih dua kali.");
   const chosen = selectedIds.map((id) => db.select().from(courseCatalog).where(eq(courseCatalog.id, id)).get()).filter((row) => row?.aktif && row.programStudi === (db.select().from(students).where(eq(students.id, request.studentId)).get()?.programStudi));
   if (!chosen.length || chosen.some((course) => !course)) throw new Error("Pilih mata kuliah yang tersedia.");
   const total = chosen.reduce((sum, course) => sum + (course?.sks ?? 0), 0);
   if (total > record.sksDitetapkan) throw new Error(`Total pilihan ${total} SKS melebihi batas ${record.sksDitetapkan} SKS.`);
   if (total !== record.sksDitetapkan) throw new Error(`Pilih mata kuliah hingga tepat ${record.sksDitetapkan} SKS (saat ini ${total}).`);
   for (const course of chosen) if (course) db.insert(krsSelections).values({ id: randomUUID(), requestId, courseId: course.id }).run();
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
    notifyStudent(request.studentId, "Berkas pengaktifan belum lengkap", "Lengkapi KTM dan berkas tambahan untuk melanjutkan pengaktifan.");
   }
   if (to === "MENUNGGU_TTD_SURAT_PENGAKTIFAN") notifyRole("pimpinan_bak", "Surat pengaktifan menunggu tanda tangan", "Berkas pengaktifan lengkap dan siap ditandatangani.");
   if (to === "MENUNGGU_TTD_SURAT_PENGAKTIFAN") event(requestId, "Proses_Utama.bpmn", "Mengirim Notifikasi Persetujuan", "Sistem Cuti", statusAfterPayment, to);
   if (key === "uploadReturnDocs") event(requestId, "Proses_Utama.bpmn", "Mengirim Berkas", actor.nama, request.status, to);
  }
  const time = new Date().toISOString();
  const signatureHash = key === "signLeave" || key === "signReturn" ? createHash("sha256").update(`${request.id}:${actor.userId}:${time}`).digest("hex") : undefined;
  const signature = key === "signLeave" ? { tandaTanganNama: actor.nama, tandaTanganHash: signatureHash, ttdCutiNama: actor.nama, ttdCutiHash: signatureHash, ttdCutiWaktu: time } : key === "signReturn" ? { tandaTanganNama: actor.nama, tandaTanganHash: signatureHash, ttdAktifNama: actor.nama, ttdAktifHash: signatureHash, ttdAktifWaktu: time } : {};
  db.update(leaveRequests).set({ status: to, currentStep: task.task, updatedAt: time, ...signature }).where(eq(leaveRequests.id, requestId)).run();
  if (key !== "submit") event(requestId, task.bpmn, task.task, actor.nama, request.status, to, note || null);
  if (key === "submitKrs") notifyStudent(request.studentId, "KRS berhasil dikirim", "Pengisian KRS selesai. Siklus pengajuan cuti telah berakhir.");
 return to;
 })();
}

export function prosesMasaCutiBerakhir() {
 const now = new Date().toISOString();
 const due = db.select().from(leaveRequests).all().filter((request) => request.status === "MASA_CUTI" && request.tanggalAkhirCuti && request.tanggalAkhirCuti <= now);
 for (const request of due) sqlite.transaction(() => {
  const current = db.select().from(leaveRequests).where(eq(leaveRequests.id, request.id)).get();
  if (!current || current.status !== "MASA_CUTI") return;
  db.update(leaveRequests).set({ status: "CUTI_BERAKHIR", currentStep: "Masa cuti selesai", updatedAt: now }).where(eq(leaveRequests.id, current.id)).run();
  event(current.id, "Proses_Utama.bpmn", "Masa cuti selesai", "Sistem Cuti", "MASA_CUTI", "CUTI_BERAKHIR");
  event(current.id, "Proses_Utama.bpmn", "Mengirim Notifikasi cuti berakhir", "Sistem Cuti", "MASA_CUTI", "CUTI_BERAKHIR");
  notifyStudent(current.studentId, "Masa cuti berakhir", "Silakan bayar UKT dan lengkapi dokumen untuk pengaktifan kembali.");
 })();
 return due.length;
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
  const attempt = Math.floor(db.select().from(leaveChecks).all().filter((check) => check.requestId === requestId && check.jenis === "semester_saat_ini").length) + 1;
  for (const check of checks) {
   db.insert(leaveChecks).values({ id: randomUUID(), requestId, jenis: check.jenis, lolos: check.lolos, pesan: check.pesan, percobaanKe: attempt }).run();
   event(requestId, "Proses_Pengecekan_Formulir.bpmn", check.jenis === "semester_saat_ini" ? "Semester saat ini" : check.jenis === "lama_cuti" ? "Lama cuti" : "Alasan Cuti", "Sistem Cuti", request.status, request.status, check.pesan);
  }
  event(requestId, "Proses_Pengecekan_Formulir.bpmn", "Pengecekan Selesai", "Sistem Cuti", request.status, request.status, `Percobaan ${attempt}.`);
  const valid = checks.every((check) => check.lolos);
  const to = valid ? "MENUNGGU_TTD_PIMPINAN" : "PERLU_PERBAIKAN_FORMULIR";
  event(requestId, "Proses_Utama.bpmn", valid ? "Menyimpan biodata ke database" : "Mengirim notifikasi perbaikan", "Sistem Cuti", request.status, to, checks.filter((check) => !check.lolos).map((check) => check.pesan).join(" ") || null);
  if (valid) {
   event(requestId, "Proses_Utama.bpmn", "Mengubah status secara otomatis di siakad", "Sistem Siakad", request.status, to);
   ubahStatusSiakad(request.studentId, "cuti");
   event(requestId, "Proses_Utama.bpmn", "Mengirim notifikasi ke pimpinan", "Sistem Cuti", request.status, to);
   notifyRole("pimpinan_bak", "Pengajuan cuti menunggu tanda tangan", "Formulir mahasiswa lolos validasi dan siap ditandatangani.");
  } else notifyStudent(request.studentId, "Formulir perlu diperbaiki", checks.filter((check) => !check.lolos).map((check) => check.pesan).join(" "));
  db.update(leaveRequests).set({ status: to, currentStep: valid ? "Menunggu tanda tangan Pimpinan BAK" : "Perbaiki formulir", updatedAt: new Date().toISOString() }).where(eq(leaveRequests.id, requestId)).run();
  return to;
 })();
}
