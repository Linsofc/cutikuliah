import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import fs from "node:fs/promises";
import fsSync from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { db, sqlite } from "@/app/db/client";
import { approvals, documents, invoices, leaveChecks, leaveRequests, notifications, processEvents, siakadRecords, sksRequests, students, users } from "@/app/db/schema";
import type { Role, Session } from "@/app/lib/auth/session";
import { transisi } from "@/app/lib/workflow/engine";
import { arsipkanDokumen, buatPdfRequest } from "@/app/lib/services/pdf";
import { canViewDocument, canViewRequest, isActualStudentDownload } from "@/app/lib/services/document-access";
import { kirimNotifikasi } from "@/app/lib/services/notifier";
import { canAccessWorkflowScope, canPerformWorkflowAction, dashboardAction, hasPendingSystemAutomation } from "@/app/lib/auth/workflow-policy";
import { RoleDashboardSummary } from "@/app/components/workflow/role-dashboard-summary";
import { mencatatPengecekanNotifikasiSks } from "@/app/lib/workflow/sks";
import { melanjutkanSetelahBerkasLengkap } from "@/app/lib/workflow/pengaktifan";
import { melanjutkanSetelahPembayaran25 } from "@/app/lib/workflow/pengajuan";
import { pulihkanJobSistemCuti } from "@/app/lib/workflow/automation";
import { mencatatPenerimaanSuratPengaktifan, memulaiMasaCutiDariUnduhan, prosesMasaCutiBerakhir } from "@/app/lib/workflow/masa-cuti";
import { assertEventsExistInBpmn } from "@/scripts/verify-bpmn-events";
import { GET as tickGet } from "@/app/api/tick/route";

const testUsers: { id: string; email: string; nama: string; role: Role }[] = [];
const testStudents: string[] = [];
const testRequests: string[] = [];
const generatedFiles: string[] = [];
const notificationsBefore = new Set(db.select().from(notifications).all().map((row) => row.id));
function makeSession(userId: string, nama: string, role: Role): Session { return { userId, nama, role, email: `${userId}@smoke.test` }; }
function createIdentity(semester: number, bebas: boolean) {
 const userId = randomUUID(); const studentId = randomUUID();
 const wali = db.select().from(users).all().find((row) => row.role === "dosen_wali" && row.email === "dosenwali@demo.id");
 db.insert(users).values({ id: userId, nama: "Smoke Mahasiswa", email: `${userId}@smoke.test`, role: "mahasiswa", passwordHash: "smoke" }).run();
 const createdUser = db.select().from(users).where(eq(users.id, userId)).get()!;
 assert.ok(Date.parse(createdUser.createdAt) && !createdUser.createdAt.includes("datetime"), "Timestamp default pengguna harus berupa ISO date, bukan SQL literal.");
 kirimNotifikasi(userId, "Timestamp smoke", "Memeriksa waktu notifikasi.");
 const notification = db.select().from(notifications).all().find((row) => row.userId === userId)!;
 assert.ok(Date.parse(notification.waktu) && !notification.waktu.includes("datetime"), "Timestamp notifikasi harus berupa ISO date.");
 db.insert(students).values({ id: studentId, userId, nim: userId.slice(0, 10), programStudi: "Informatika", fakultas: "Teknik", dosenWaliId: wali?.id, semesterSaatIni: semester, ukt: 6000000, ipk: 3.25, bebasTanggungan: bebas }).run();
 db.insert(siakadRecords).values({ id: randomUUID(), studentId, statusAkademik: "aktif" }).run();
 testUsers.push({ id: userId, email: `${userId}@smoke.test`, nama: "Smoke Mahasiswa", role: "mahasiswa" }); testStudents.push(studentId);
 return { userId, studentId, actor: makeSession(userId, "Smoke Mahasiswa", "mahasiswa") };
}
function createRequest(studentId: string, semester: number, alasan = "Keperluan keluarga yang membutuhkan waktu cukup lama.") {
 const id = randomUUID(); testRequests.push(id);
 db.insert(leaveRequests).values({ id, studentId, semesterCuti: semester, lamaCuti: 1, alasan, kategoriAlasan: "keluarga" }).run();
 const name = `${randomUUID()}.pdf`; fsSync.mkdirSync(path.join(process.cwd(), "storage"), { recursive: true }); fsSync.writeFileSync(path.join(process.cwd(), "storage", name), "%PDF-1.4\n% smoke fixture\n"); generatedFiles.push(path.join(process.cwd(), "storage", name));
 db.insert(documents).values({ id: randomUUID(), requestId: id, jenis: "surat_orang_tua", namaFile: "surat-orang-tua.pdf", path: name, mime: "application/pdf", ukuran: 10, uploadedBy: db.select().from(students).where(eq(students.id, studentId)).get()!.userId }).run();
 return id;
}
function status(id: string) { return db.select().from(leaveRequests).where(eq(leaveRequests.id, id)).get()!.status; }
function assertStatus(id: string, expected: string) { assert.equal(status(id), expected); }
function assertRejectedWithoutWrites(action: Parameters<typeof transisi>[0], actor: Session, requestId: string) {
 const before = { request: db.select().from(leaveRequests).where(eq(leaveRequests.id, requestId)).get(), events: db.select().from(processEvents).all().length, notifications: db.select().from(notifications).all().length, approvals: db.select().from(approvals).all().length, invoices: db.select().from(invoices).all().length };
 assert.throws(() => transisi(action, actor, requestId));
 assert.deepEqual(db.select().from(leaveRequests).where(eq(leaveRequests.id, requestId)).get(), before.request);
 assert.equal(db.select().from(processEvents).all().length, before.events);
 assert.equal(db.select().from(notifications).all().length, before.notifications);
 assert.equal(db.select().from(approvals).all().length, before.approvals);
 assert.equal(db.select().from(invoices).all().length, before.invoices);
}
async function payAndValidate(actor: Session, requestId: string) {
 transisi("pay25", actor, requestId);
 assertStatus(requestId, "MENUNGGU_VALIDASI_FORMULIR");
 await melanjutkanSetelahPembayaran25(requestId);
 const letter = db.select().from(documents).all().find((doc) => doc.requestId === requestId && doc.jenis === "surat_pengajuan");
 assert.ok(letter);
 generatedFiles.push(path.join(process.cwd(), "storage", letter.path));
}
async function main() {
 const kaprodi = db.select().from(users).all().find((user) => user.role === "kaprodi")!;
 const kaprodiOther = db.select().from(users).all().find((user) => user.email === "kaprodi.si@demo.id")!;
 const fakultas = db.select().from(users).all().find((user) => user.role === "fakultas")!;
 const fakultasOther = db.select().from(users).all().find((user) => user.email === "fakultas.bisnis@demo.id")!;
 const pimpinan = db.select().from(users).all().find((user) => user.role === "pimpinan_bak")!;
 const wali = db.select().from(users).all().find((user) => user.role === "dosen_wali")!;
 const waliOther = db.select().from(users).all().find((user) => user.email === "dosenwali.si@demo.id")!;
 const admin = db.select().from(users).all().find((user) => user.role === "admin")!;
 const pimpinanUi = renderToStaticMarkup(createElement(RoleDashboardSummary, { role: "pimpinan_bak", total: 5, unread: 1, leaveSignatures: 2, activationSignatures: 3 }));
 assert.match(pimpinanUi, /Menunggu tanda tangan cuti/);
 assert.match(pimpinanUi, /Menunggu tanda tangan pengaktifan/);
 assert.doesNotMatch(pimpinanUi, /Kaprodi|Fakultas|Admin Sistem|Setujui pengajuan|Tinjau & tetapkan SKS/);
 assert.match(renderToStaticMarkup(createElement(RoleDashboardSummary, { role: "kaprodi", total: 2, unread: 0 })), /Cabang persetujuan Kaprodi/);
 assert.match(renderToStaticMarkup(createElement(RoleDashboardSummary, { role: "fakultas", total: 1, unread: 0 })), /Cabang persetujuan Fakultas/);
 assert.match(renderToStaticMarkup(createElement(RoleDashboardSummary, { role: "dosen_wali", total: 3, unread: 0 })), /Review SKS mahasiswa bimbingan/);
 assert.match(renderToStaticMarkup(createElement(RoleDashboardSummary, { role: "admin", total: 8, unread: 0 })), /Administrasi|Pemantauan/);
 assert.equal(canAccessWorkflowScope("mahasiswa", { actorId: "other", ownerId: "owner" }), false);
 assert.equal(canAccessWorkflowScope("dosen_wali", { actorId: "wali-2", dosenWaliId: "wali-1" }), false);
 assert.equal(hasPendingSystemAutomation("admin", "MENUNGGU_TTD_PIMPINAN", {}), false);
 assert.equal(hasPendingSystemAutomation("pimpinan_bak", "MASA_CUTI", {}), false);
 assert.equal(hasPendingSystemAutomation("admin", "MASA_CUTI", { hasArchive: false }), true);
 assert.equal(hasPendingSystemAutomation("admin", "MENUNGGU_TTD_PIMPINAN", { hasArchive: false }), false);
 for (const [email, role] of [["pimpinan@demo.id", "pimpinan_bak"], ["admin@demo.id", "admin"], ["kaprodi@demo.id", "kaprodi"], ["fakultas@demo.id", "fakultas"], ["dosenwali@demo.id", "dosen_wali"]] as const) {
  assert.equal(db.select().from(users).all().find((user) => user.email === email)?.role, role, `${email} harus memakai role yang ditentukan.`);
 }
 assert.equal(canAccessWorkflowScope("kaprodi", { actorId: "k2", actorProgramStudi: "SI", ownerProgramStudi: "Informatika" }), false);
 assert.equal(canAccessWorkflowScope("fakultas", { actorId: "f2", actorFakultas: "Bisnis", ownerFakultas: "Teknik" }), false);
 const { studentId, actor } = createIdentity(4, true);
 const requestId = createRequest(studentId, 4);
 const adminActor = makeSession(admin.id, admin.nama, "admin");
 const roleForgeryAttempts: [Parameters<typeof transisi>[0], Session][] = [
  ["approveKaprodi", makeSession(pimpinan.id, pimpinan.nama, "pimpinan_bak")], ["approveFakultas", makeSession(pimpinan.id, pimpinan.nama, "pimpinan_bak")], ["approveSks", makeSession(pimpinan.id, pimpinan.nama, "pimpinan_bak")],
  ["approveKaprodi", adminActor], ["approveFakultas", adminActor], ["signLeave", adminActor], ["signReturn", adminActor], ["approveSks", adminActor],
  ["approveFakultas", makeSession(kaprodi.id, kaprodi.nama, "kaprodi")], ["signLeave", makeSession(kaprodi.id, kaprodi.nama, "kaprodi")],
  ["approveKaprodi", makeSession(fakultas.id, fakultas.nama, "fakultas")], ["signReturn", makeSession(fakultas.id, fakultas.nama, "fakultas")],
  ["approveKaprodi", makeSession(wali.id, wali.nama, "dosen_wali")], ["approveFakultas", makeSession(wali.id, wali.nama, "dosen_wali")], ["signLeave", makeSession(wali.id, wali.nama, "dosen_wali")],
 ];
 for (const [forgedAction, forgedActor] of roleForgeryAttempts) assertRejectedWithoutWrites(forgedAction, forgedActor, requestId);
 assert.throws(() => transisi("pay25", actor, requestId), /Transisi tidak diizinkan/);
 assert.throws(() => transisi("submit", makeSession(kaprodi.id, kaprodi.nama, "kaprodi"), requestId), /Peran Anda/);
 const otherStudent = createIdentity(4, true);
 assert.throws(() => transisi("submit", otherStudent.actor, requestId), /bukan milik Anda/);
 transisi("submit", actor, requestId);
 assertStatus(requestId, "MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS");
 assert.throws(() => transisi("approveKaprodi", makeSession(pimpinan.id, pimpinan.nama, "pimpinan_bak"), requestId), /Peran Anda/);
 assert.throws(() => transisi("approveFakultas", makeSession(pimpinan.id, pimpinan.nama, "pimpinan_bak"), requestId), /Peran Anda/);
 assert.throws(() => transisi("pay25", makeSession(db.select().from(users).all().find((user) => user.role === "admin")!.id, "Admin", "admin"), requestId), /Peran Anda/);
 assert.throws(() => transisi("approveKaprodi", makeSession(kaprodiOther.id, kaprodiOther.nama, "kaprodi"), requestId), /di luar cakupan/);
 assert.throws(() => transisi("approveFakultas", makeSession(fakultasOther.id, fakultasOther.nama, "fakultas"), requestId), /di luar cakupan/);
 transisi("approveKaprodi", makeSession(kaprodi.id, kaprodi.nama, "kaprodi"), requestId);
  assertStatus(requestId, "MENUNGGU_PERSETUJUAN_FAKULTAS");
  assert.throws(() => transisi("approveKaprodi", makeSession(kaprodi.id, kaprodi.nama, "kaprodi"), requestId), /Transisi tidak diizinkan/);
 transisi("approveFakultas", makeSession(fakultas.id, fakultas.nama, "fakultas"), requestId);
 assertStatus(requestId, "MENUNGGU_PEMBAYARAN_UKT_25");
 assert.equal(db.select().from(invoices).all().find((row) => row.requestId === requestId && row.jenis === "ukt_25_persen")?.attemptNo, 1);
 assert.equal(db.select().from(approvals).all().filter((row) => row.requestId === requestId && row.keputusan === "disetujui").length, 2);
 transisi("pay25", actor, requestId);
 assertStatus(requestId, "MENUNGGU_VALIDASI_FORMULIR");
 await pulihkanJobSistemCuti(adminActor, requestId);
 const retriedLetter = db.select().from(documents).all().find((doc) => doc.requestId === requestId && doc.jenis === "surat_pengajuan");
 assert.ok(retriedLetter);
 generatedFiles.push(path.join(process.cwd(), "storage", retriedLetter.path));
 assertStatus(requestId, "MENUNGGU_PERSETUJUAN_PIMPINAN");
 assertRejectedWithoutWrites("signReturn", makeSession(pimpinan.id, pimpinan.nama, "pimpinan_bak"), requestId);
 const beforeInvalidRetry = db.select().from(processEvents).all().filter((row) => row.requestId === requestId).length;
 await assert.rejects(pulihkanJobSistemCuti(adminActor, requestId), /Tidak ada job Sistem Cuti/);
 await assert.rejects(pulihkanJobSistemCuti(makeSession(pimpinan.id, pimpinan.nama, "pimpinan_bak"), requestId), /Hanya Admin Sistem/);
 assert.equal(db.select().from(processEvents).all().filter((row) => row.requestId === requestId).length, beforeInvalidRetry);
 const firstSubmissionEvents = db.select().from(processEvents).all().filter((row) => row.requestId === requestId);
 const timeOf = (task: string) => firstSubmissionEvents.find((row) => row.bpmnTask === task)?.waktu ?? "";
 assert.ok(timeOf("Membayar ukt 25%") < timeOf("Surat Pengajuan diterbitkan"));
  assert.ok(timeOf("Surat Pengajuan diterbitkan") < timeOf("menyerahkan formulir secara online"));
  assert.ok(timeOf("menyerahkan formulir secara online") < timeOf("Validasi formulir otomatis"));
 assert.ok(timeOf("Mengubah status secara otomatis di siakad") < timeOf("Mengrirm notifikasi ke pimpinan"));
 assert.ok(db.select().from(documents).where(eq(documents.requestId, requestId)).all().some((doc) => doc.jenis === "surat_pengajuan"));
 assert.equal(db.select().from(leaveChecks).all().filter((row) => row.requestId === requestId && row.jenis !== "bebas_tanggungan" && row.lolos).length, 3);
 transisi("approveLeave", makeSession(pimpinan.id, pimpinan.nama, "pimpinan_bak"), requestId);
 assertStatus(requestId, "MENUNGGU_TTD_PIMPINAN");
 transisi("signLeave", makeSession(pimpinan.id, pimpinan.nama, "pimpinan_bak"), requestId);
  const leaveApprovalEvents = db.select().from(processEvents).all().filter((row) => row.requestId === requestId);
  const leaveApprovalTime = (task: string) => leaveApprovalEvents.find((row) => row.bpmnTask === task)?.waktu ?? "";
  assert.ok(leaveApprovalTime("Menyetujui pengajuan cuti") < leaveApprovalTime("Menanda tangani digital"));
 assertStatus(requestId, "MASA_CUTI");
 assert.equal(db.select().from(processEvents).all().filter((row) => row.requestId === requestId && row.bpmnTask === "Mengubah status secara otomatis di siakad").length, 1);
 assert.ok(db.select().from(leaveRequests).where(eq(leaveRequests.id, requestId)).get()?.ttdCutiWaktu);
 assert.equal(db.select().from(leaveRequests).where(eq(leaveRequests.id, requestId)).get()?.tanggalMulaiCuti, null);
 assert.equal(status(requestId), "MASA_CUTI", "Pemulihan file tidak boleh mengubah status bisnis.");
 await pulihkanJobSistemCuti(adminActor, requestId);
 assert.equal(status(requestId), "MASA_CUTI", "Pemulihan PDF arsip tidak boleh mengubah status bisnis.");
 const afterArchiveRetry = db.select().from(processEvents).all().filter((row) => row.requestId === requestId).length;
 await assert.rejects(pulihkanJobSistemCuti(adminActor, requestId), /Tidak ada job Sistem Cuti/);
 assert.equal(db.select().from(processEvents).all().filter((row) => row.requestId === requestId).length, afterArchiveRetry);
 const archivePdf = await buatPdfRequest(requestId, "arsip_digital");
 assert.equal(new TextDecoder().decode(archivePdf.bytes.slice(0, 5)), "%PDF-");
 generatedFiles.push((await arsipkanDokumen(requestId, "arsip_digital")).path);
 assert.equal(isActualStudentDownload(false, actor.role, actor.userId, actor.userId), false, "Preview inline bukan unduhan.");
 assert.equal(isActualStudentDownload(true, actor.role, actor.userId, otherStudent.userId), false, "Unduhan pengajuan orang lain tidak memicu event mahasiswa.");
 assert.equal(isActualStudentDownload(true, actor.role, actor.userId, actor.userId), true);
 memulaiMasaCutiDariUnduhan(actor, requestId);
 memulaiMasaCutiDariUnduhan(actor, requestId);
 const afterArchiveDownload = db.select().from(processEvents).all().filter((row) => row.requestId === requestId);
 assert.equal(afterArchiveDownload.filter((row) => row.bpmnTask === "Mengunduh arsip digital").length, 1);
 assert.equal(afterArchiveDownload.filter((row) => row.bpmnTask === "Menjalani Masa cuti").length, 1);
 const archiveTaskIndex = afterArchiveDownload.findIndex((row) => row.bpmnTask === "Mengarsip formulir menjadi arsip digital");
 const downloadTaskIndex = afterArchiveDownload.findIndex((row) => row.bpmnTask === "Mengunduh arsip digital");
 const timerTaskIndex = afterArchiveDownload.findIndex((row) => row.bpmnTask === "Menjalani Masa cuti");
 assert.ok(archiveTaskIndex < downloadTaskIndex && downloadTaskIndex < timerTaskIndex);
 assert.ok(db.select().from(leaveRequests).where(eq(leaveRequests.id, requestId)).get()?.tanggalMulaiCuti);
 db.update(leaveRequests).set({ tanggalAkhirCuti: new Date(Date.now() - 1000).toISOString() }).where(eq(leaveRequests.id, requestId)).run();
 const futureId = createRequest(studentId, 4); db.update(leaveRequests).set({ status: "MASA_CUTI", tanggalAkhirCuti: new Date(Date.now() + 86400000).toISOString() }).where(eq(leaveRequests.id, futureId)).run();
 assert.equal(prosesMasaCutiBerakhir(), 1);
 assertStatus(futureId, "MASA_CUTI");
 assertStatus(requestId, "CUTI_BERAKHIR");
 assert.equal(prosesMasaCutiBerakhir(), 0);
 assert.equal(db.select().from(processEvents).all().filter((row) => row.requestId === requestId && row.bpmnTask === "Masa cuti selesai").length, 1);
 const timerEvents = db.select().from(processEvents).all().filter((row) => row.requestId === requestId);
 const timerTime = (task: string) => timerEvents.find((row) => row.bpmnTask === task)?.waktu ?? "";
 assert.ok(timerTime("Masa cuti selesai") < timerTime("Mengirim Notifikasi cuti berakhir"));
 assertRejectedWithoutWrites("uploadReturnDocs", actor, requestId);
 for (const jenis of ["ktm", "berkas_tambahan"]) { const name = `${randomUUID()}.pdf`; fsSync.writeFileSync(path.join(process.cwd(), "storage", name), "%PDF-1.4\n% smoke fixture\n"); generatedFiles.push(path.join(process.cwd(), "storage", name)); db.insert(documents).values({ id: randomUUID(), requestId, jenis, namaFile: `${jenis}.pdf`, path: name, mime: "application/pdf", ukuran: 10, uploadedBy: actor.userId }).run(); }
 transisi("payReturn", actor, requestId);
 await melanjutkanSetelahBerkasLengkap(requestId);
 assertStatus(requestId, "MENUNGGU_TTD_SURAT_PENGAKTIFAN");
 const draftReturn = db.select().from(documents).all().find((doc) => doc.requestId === requestId && doc.jenis === "draft_surat_pengaktifan");
 assert.ok(draftReturn);
 generatedFiles.push(path.join(process.cwd(), "storage", draftReturn.path));
 assert.equal(new TextDecoder().decode(fsSync.readFileSync(path.join(process.cwd(), "storage", draftReturn.path)).slice(0, 5)), "%PDF-");
 assert.equal(db.select().from(siakadRecords).all().find((row) => row.studentId === studentId)?.statusAkademik, "aktif");
 const activationTasks = db.select().from(processEvents).all().filter((row) => row.requestId === requestId);
 const activationTime = (task: string) => activationTasks.find((row) => row.bpmnTask === task)?.waktu ?? "";
 assert.ok(activationTime("Mengubah status menjadi aktif") < activationTime("Menerbitkan Draft Surat Pengaktifan Digital"));
 assert.ok(activationTime("Menerbitkan Draft Surat Pengaktifan Digital") < activationTime("Mengirim Notifikasi Persetujuan"));
 assert.ok(activationTime("Membayar UKT") < activationTime("Memeriksa Berkas dari database"));
 assert.ok(activationTime("Memeriksa Berkas dari database") < activationTime("apakah Berkas lengkap ?"));
 assert.ok(activationTime("apakah Berkas lengkap ?") < activationTime("Mengubah status menjadi aktif"));
 assert.throws(() => transisi("payReturn", actor, requestId), /Transisi tidak diizinkan/);
 transisi("signReturn", makeSession(pimpinan.id, pimpinan.nama, "pimpinan_bak"), requestId);
 assertStatus(requestId, "PROSES_SKS");
 assert.ok(db.select().from(leaveRequests).where(eq(leaveRequests.id, requestId)).get()?.ttdAktifWaktu);
 const activationPdf = await buatPdfRequest(requestId, "surat_pengaktifan");
 assert.equal(new TextDecoder().decode(activationPdf.bytes.slice(0, 5)), "%PDF-");
 generatedFiles.push((await pulihkanJobSistemCuti(adminActor, requestId) as { path: string }).path);
  const activationDeliveryEvents = db.select().from(processEvents).all().filter((row) => row.requestId === requestId);
  const activationDeliveryTime = (task: string) => activationDeliveryEvents.find((row) => row.bpmnTask === task)?.waktu ?? "";
  assert.ok(activationDeliveryTime("Mengirim Surat Pengaktifan Digital (PDF)") < activationDeliveryTime("Mengirim Notifikasi"));
 assert.throws(() => mencatatPenerimaanSuratPengaktifan(otherStudent.actor, requestId), /tidak terkait/);
 mencatatPenerimaanSuratPengaktifan(actor, requestId);
 mencatatPenerimaanSuratPengaktifan(actor, requestId);
 assert.equal(db.select().from(processEvents).all().filter((row) => row.requestId === requestId && row.bpmnTask === "Menerima Surat Pengaktifan Kembali").length, 1);
 transisi("requestSks", actor, requestId);
 assertStatus(requestId, "MENUNGGU_REVIEW_SKS");
 assert.throws(() => transisi("approveSks", makeSession(waliOther.id, waliOther.nama, "dosen_wali"), requestId, "", { nominalSks: 12 }), /di luar cakupan/);
 const calculated = db.select().from(sksRequests).all().find((row) => row.requestId === requestId)!.nominalSksHitung;
 transisi("approveSks", makeSession(wali.id, wali.nama, "dosen_wali"), requestId, "", { nominalSks: calculated });
 assertStatus(requestId, "MENUNGGU_NOTIFIKASI_SKS");
 assert.equal(db.select().from(processEvents).all().filter((row) => row.requestId === requestId && row.bpmnTask === "Mengecek Notifikasi SKS").length, 0);
 mencatatPengecekanNotifikasiSks(actor, requestId);
 mencatatPengecekanNotifikasiSks(actor, requestId);
 assert.equal(db.select().from(processEvents).all().filter((row) => row.requestId === requestId && row.bpmnTask === "Mengecek Notifikasi SKS").length, 1);
 assertStatus(requestId, "SELESAI");
 assert.ok(db.select().from(processEvents).all().some((row) => row.requestId === requestId && row.bpmnTask === "Persetujuan SKS selesai"));
 assert.equal(db.select().from(processEvents).all().filter((row) => row.requestId === requestId && row.bpmnTask === "Mengecek Notifikasi SKS").length, 1);
 const sksEvents = db.select().from(processEvents).all().filter((row) => row.requestId === requestId);
 const sksTime = (task: string) => sksEvents.find((row) => row.bpmnTask === task)?.waktu ?? "";
 assert.ok(sksTime("Menerima Surat Pengaktifan Kembali") < sksTime("Mengurus Persetujuan SKS"));
 const retrieveFilesTime = sksEvents.find((row) => row.bpmnTask.startsWith("Mengambil"))?.waktu ?? "";
 assert.ok(sksTime("Mengurus Persetujuan SKS") < retrieveFilesTime);
 assert.ok(retrieveFilesTime < sksTime("Menghitung nominal sks otomatis"));
 assert.ok(sksTime("Menghitung nominal sks otomatis") < sksTime("Mengirim notifikasi persetujuan prodi"));
 assert.ok(sksTime("Mengirim notifikasi persetujuan prodi") < sksTime("Mereview nominal sks"));
 assert.ok(sksTime("Mereview nominal sks") < sksTime("Memberi persetujuan SKS"));
  assert.ok(sksTime("Memberi persetujuan SKS") < sksTime("Menetapkan SKS"));
  assert.ok(sksTime("Menetapkan SKS") < sksTime("Mengupdate SKS"));
  assert.ok(sksTime("Mengupdate SKS") < sksTime("Mengirim Notifikasi SKS"));
 assert.ok(sksTime("Mengirim Notifikasi SKS") < sksTime("Mengecek Notifikasi SKS"));
 assert.ok(sksTime("Mengecek Notifikasi SKS") < sksTime("Persetujuan SKS selesai"));

 const liability = createIdentity(4, false);
 const liabilityRequest = createRequest(liability.studentId, 4);
 transisi("submit", liability.actor, liabilityRequest);
 assertStatus(liabilityRequest, "PERLU_REVISI_TANGGUNGAN");
 transisi("submit", liability.actor, liabilityRequest);
 assertStatus(liabilityRequest, "PERLU_REVISI_TANGGUNGAN");
 assert.equal(db.select().from(students).where(eq(students.id, liability.studentId)).get()?.bebasTanggungan, false);
 assert.throws(() => transisi("pay25", liability.actor, liabilityRequest), /Transisi tidak diizinkan/);
 const retiredAction = transisi as unknown as (action: string, actor: Session, id: string) => string;
 assert.throws(() => retiredAction("clearLiability", adminActor, liabilityRequest), /Peran Anda/);
 assert.equal(db.select().from(students).where(eq(students.id, liability.studentId)).get()?.bebasTanggungan, false);
 db.update(students).set({ bebasTanggungan: true }).where(eq(students.id, liability.studentId)).run(); // Sumber data universitas diperbarui di luar workflow.
 transisi("submit", liability.actor, liabilityRequest);
 assertStatus(liabilityRequest, "MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS");
 assert.equal(db.select().from(leaveRequests).where(eq(leaveRequests.id, liabilityRequest)).get()?.attempt, 3);

  const rejected = createIdentity(4, true);
  const rejectedRequest = createRequest(rejected.studentId, 4);
  transisi("submit", rejected.actor, rejectedRequest);
  transisi("approveKaprodi", makeSession(kaprodi.id, kaprodi.nama, "kaprodi"), rejectedRequest, "Perbaiki dokumen pendukung.", { decision: "ditolak" });
  assertStatus(rejectedRequest, "PERLU_REVISI_PERSETUJUAN");
  assert.throws(() => transisi("approveFakultas", makeSession(fakultas.id, fakultas.nama, "fakultas"), rejectedRequest), /Transisi tidak diizinkan/);
  const rejectedApproval = db.select().from(approvals).all().find((row) => row.requestId === rejectedRequest)!;
  assert.equal(rejectedApproval.keputusan, "ditolak");
  assert.equal(rejectedApproval.attemptNo, 1);
  transisi("submit", rejected.actor, rejectedRequest);
  assert.equal(db.select().from(leaveRequests).where(eq(leaveRequests.id, rejectedRequest)).get()?.attempt, 2);
  assertStatus(rejectedRequest, "MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS");
  transisi("approveFakultas", makeSession(fakultas.id, fakultas.nama, "fakultas"), rejectedRequest);
  assertStatus(rejectedRequest, "MENUNGGU_PERSETUJUAN_KAPRODI");
  transisi("approveKaprodi", makeSession(kaprodi.id, kaprodi.nama, "kaprodi"), rejectedRequest);
  assertStatus(rejectedRequest, "MENUNGGU_PEMBAYARAN_UKT_25");
  assert.ok(db.select().from(processEvents).all().some((row) => row.requestId === rejectedRequest && row.bpmnTask === "Mengirim Notifikasi revisi"));

 const invalid = createIdentity(4, true);
 const invalidRequest = createRequest(invalid.studentId, 4, "Keluarga.");
 transisi("submit", invalid.actor, invalidRequest);
 transisi("approveKaprodi", makeSession(kaprodi.id, kaprodi.nama, "kaprodi"), invalidRequest);
 transisi("approveFakultas", makeSession(fakultas.id, fakultas.nama, "fakultas"), invalidRequest);
 await payAndValidate(invalid.actor, invalidRequest);
 assertStatus(invalidRequest, "PERLU_PERBAIKAN_FORMULIR");
 db.update(leaveRequests).set({ alasan: "Keperluan keluarga yang membutuhkan waktu cukup lama." }).where(eq(leaveRequests.id, invalidRequest)).run();
 transisi("submit", invalid.actor, invalidRequest);
 assertStatus(invalidRequest, "MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS");
 transisi("approveKaprodi", makeSession(kaprodi.id, kaprodi.nama, "kaprodi"), invalidRequest);
 transisi("approveFakultas", makeSession(fakultas.id, fakultas.nama, "fakultas"), invalidRequest);
 await payAndValidate(invalid.actor, invalidRequest);
  assertStatus(invalidRequest, "MENUNGGU_PERSETUJUAN_PIMPINAN");
 assert.equal(db.select().from(leaveChecks).all().filter((row) => row.requestId === invalidRequest && row.jenis === "semester_saat_ini").length, 2);
 const invalidChecks = db.select().from(leaveChecks).all().filter((row) => row.requestId === invalidRequest && row.percobaanKe === 1 && row.jenis !== "bebas_tanggungan");
 assert.equal(invalidChecks.length, 3);
 assert.ok(invalidChecks.some((check) => !check.lolos && check.pesan.length > 0));

 const missing = createIdentity(4, true);
 const missingRequest = createRequest(missing.studentId, 4);
 db.update(leaveRequests).set({ status: "MASA_CUTI", tanggalAkhirCuti: new Date(Date.now() - 1000).toISOString() }).where(eq(leaveRequests.id, missingRequest)).run();
 assert.equal(prosesMasaCutiBerakhir(missingRequest), 1);
 assert.equal(db.select().from(invoices).all().filter((row) => row.requestId === missingRequest && row.jenis === "ukt_aktif_kembali").length, 1);
 transisi("payReturn", missing.actor, missingRequest);
 assertStatus(missingRequest, "PERLU_LENGKAPI_BERKAS");
 assert.equal(db.select().from(invoices).all().filter((row) => row.requestId === missingRequest && row.jenis === "ukt_aktif_kembali" && row.status === "dibayar").length, 1);
 for (const jenis of ["ktm", "berkas_tambahan"]) { const name = `${randomUUID()}.pdf`; fsSync.writeFileSync(path.join(process.cwd(), "storage", name), "%PDF-1.4\n% smoke fixture\n"); generatedFiles.push(path.join(process.cwd(), "storage", name)); db.insert(documents).values({ id: randomUUID(), requestId: missingRequest, jenis, namaFile: `${jenis}.pdf`, path: name, mime: "application/pdf", ukuran: 10, uploadedBy: missing.actor.userId }).run(); }
 transisi("uploadReturnDocs", missing.actor, missingRequest);
 await melanjutkanSetelahBerkasLengkap(missingRequest);
 assertStatus(missingRequest, "MENUNGGU_TTD_SURAT_PENGAKTIFAN");
 const retryDraft = db.select().from(documents).all().find((doc) => doc.requestId === missingRequest && doc.jenis === "draft_surat_pengaktifan");
 assert.ok(retryDraft);
 generatedFiles.push(path.join(process.cwd(), "storage", retryDraft.path));
 assert.equal(db.select().from(invoices).all().filter((row) => row.requestId === missingRequest && row.jenis === "ukt_aktif_kembali").length, 1);

 const accessStatuses = ["DRAFT", "MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS", "MENUNGGU_PERSETUJUAN_KAPRODI", "MENUNGGU_PERSETUJUAN_FAKULTAS", "MENUNGGU_TTD_PIMPINAN", "MASA_CUTI", "CUTI_BERAKHIR", "MENUNGGU_REVIEW_SKS", "MENUNGGU_NOTIFIKASI_SKS", "SELESAI"];
 const accessKinds = ["surat_orang_tua", "ktm", "berkas_tambahan", "ktm_sks", "berkas_sks", "surat_pengajuan", "arsip_digital", "surat_pengaktifan"];
 const accessRoles = ["mahasiswa", "kaprodi", "fakultas", "pimpinan_bak", "dosen_wali", "admin"] as const;
 for (const role of accessRoles) for (const status of accessStatuses) for (const scopeVariant of ["own", "same", "other"] as const) for (const documentKind of accessKinds) {
  const context = { role, userId: scopeVariant === "own" ? actor.userId : scopeVariant === "same" ? wali.id : randomUUID(), ownerId: actor.userId, status, documentKind, programStudi: scopeVariant === "other" ? "Program Lain" : "Informatika", fakultas: scopeVariant === "other" ? "Fakultas Lain" : "Teknik", studentProgramStudi: "Informatika", studentFakultas: "Teknik", dosenWaliId: wali.id };
  assert.equal(typeof canViewRequest(context), "boolean");
  assert.equal(typeof canViewDocument(context), "boolean");
 }
 const baseScope = { userId: actor.userId, ownerId: actor.userId, status: "MENUNGGU_REVIEW_SKS", studentProgramStudi: "Informatika", studentFakultas: "Teknik", dosenWaliId: wali.id };
 assert.equal(canViewRequest({ ...baseScope, role: "kaprodi", status: "DRAFT", programStudi: "Informatika" }), false);
 assert.equal(canViewRequest({ ...baseScope, role: "kaprodi", programStudi: "Informatika" }), true);
 assert.equal(canViewRequest({ ...baseScope, role: "fakultas", fakultas: "Fakultas Lain" }), false);
 assert.equal(canViewRequest({ ...baseScope, role: "pimpinan_bak", status: "MENUNGGU_TTD_PIMPINAN" }), true);
 assert.equal(canViewRequest({ ...baseScope, role: "pimpinan_bak", status: "MENUNGGU_PEMBAYARAN_UKT_25" }), false);
 assert.equal(canViewRequest({ ...baseScope, role: "dosen_wali", status: "PROSES_SKS" }), false);
 assert.equal(canViewDocument({ ...baseScope, role: "kaprodi", userId: kaprodi.id, programStudi: "Program Lain", documentKind: "surat_orang_tua" }), false);
 assert.equal(canViewDocument({ ...baseScope, role: "dosen_wali", userId: randomUUID(), documentKind: "ktm_sks" }), false);
 assert.equal(canViewDocument({ ...baseScope, role: "dosen_wali", userId: wali.id, documentKind: "ktm_sks" }), true);
 assert.equal(canViewDocument({ ...baseScope, role: "kaprodi", userId: kaprodi.id, programStudi: "Informatika", documentKind: "ktm_sks" }), false);
 const allRoles: Role[] = ["mahasiswa", "kaprodi", "fakultas", "pimpinan_bak", "dosen_wali", "admin"];
 const businessActions = ["approveKaprodi", "approveFakultas", "signLeave", "signReturn", "approveSks"] as const;
 for (const role of allRoles) for (const action of businessActions) assert.equal(canPerformWorkflowAction(role, action), role === ({ approveKaprodi: "kaprodi", approveFakultas: "fakultas", signLeave: "pimpinan_bak", signReturn: "pimpinan_bak", approveSks: "dosen_wali" } as const)[action]);
 assert.equal(dashboardAction("pimpinan_bak", "MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS"), null);
 assert.equal(dashboardAction("pimpinan_bak", "MENUNGGU_TTD_PIMPINAN"), "signLeave");
 assert.equal(dashboardAction("pimpinan_bak", "MENUNGGU_TTD_SURAT_PENGAKTIFAN"), "signReturn");
 assert.equal(dashboardAction("admin", "MENUNGGU_TTD_PIMPINAN"), null);
 const dashboardSource = await fs.readFile(path.join(process.cwd(), "app", "(dashboard)", "dashboard", "page.tsx"), "utf8");
 assert.doesNotMatch(dashboardSource, /prosesMasaCutiBerakhir\s*\(/, "Render dashboard tidak boleh menjalankan mutasi timer.");
 const previousTickSecret = process.env.TICK_SECRET;
 delete process.env.TICK_SECRET;
 assert.equal((await tickGet(new Request("http://localhost/api/tick"))).status, 401);
 process.env.TICK_SECRET = "smoke-tick-secret";
 const tickResponse = await tickGet(new Request("http://localhost/api/tick", { headers: { authorization: "Bearer smoke-tick-secret" } }));
 assert.equal(tickResponse.status, 200);
 assert.equal((await tickResponse.json() as { processed: number }).processed, 0);
 if (previousTickSecret === undefined) delete process.env.TICK_SECRET; else process.env.TICK_SECRET = previousTickSecret;
 const smokeEvents = db.select().from(processEvents).all().filter((row) => testRequests.includes(row.requestId));
 const bpmnCheck = assertEventsExistInBpmn(smokeEvents);
 assert.equal(smokeEvents.some((row) => row.aktor === admin.nama), false, "Admin Sistem tidak boleh tercatat sebagai pelaku task BPMN.");
 console.log(`Smoke workflow lulus: happy path, gateway paralel, timer, loop, UI role render, penolakan akses tanpa efek samping, dan ${bpmnCheck.eventCount} event cocok dengan ${bpmnCheck.elementCount} elemen BPMN.`);
}

async function run() {
 try { await main(); }
 finally {
 for (const file of generatedFiles) await fs.rm(file, { force: true });
 sqlite.transaction(() => {
  for (const item of db.select().from(notifications).all()) if (!notificationsBefore.has(item.id)) db.delete(notifications).where(eq(notifications.id, item.id)).run();
  for (const id of testRequests) {
   db.delete(approvals).where(eq(approvals.requestId, id)).run();
   db.delete(invoices).where(eq(invoices.requestId, id)).run();
   db.delete(documents).where(eq(documents.requestId, id)).run();
   db.delete(leaveChecks).where(eq(leaveChecks.requestId, id)).run();
   db.delete(processEvents).where(eq(processEvents.requestId, id)).run();
   db.delete(sksRequests).where(eq(sksRequests.requestId, id)).run();
   db.delete(leaveRequests).where(eq(leaveRequests.id, id)).run();
  }
  for (const id of testStudents) { db.delete(siakadRecords).where(eq(siakadRecords.studentId, id)).run(); db.delete(students).where(eq(students.id, id)).run(); }
  for (const user of testUsers) db.delete(users).where(eq(users.id, user.id)).run();
 })();
 sqlite.close();
 }
}
run().catch((error) => { console.error(error); process.exitCode = 1; });
