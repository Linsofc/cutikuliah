import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { db, sqlite } from "@/app/db/client";
import { approvals, courseCatalog, documents, invoices, krsSelections, leaveChecks, leaveRequests, notifications, processEvents, siakadRecords, sksRequests, students, users } from "@/app/db/schema";
import type { Role, Session } from "@/app/lib/auth/session";
import { jalankanValidasi, prosesMasaCutiBerakhir, transisi } from "@/app/lib/workflow/engine";
import { arsipkanDokumen, buatPdfRequest } from "@/app/lib/services/pdf";

const testUsers: { id: string; email: string; nama: string; role: Role }[] = [];
const testStudents: string[] = [];
const testRequests: string[] = [];
const generatedFiles: string[] = [];
const notificationsBefore = new Set(db.select().from(notifications).all().map((row) => row.id));
function makeSession(userId: string, nama: string, role: Role): Session { return { userId, nama, role, email: `${userId}@smoke.test` }; }
function createIdentity(semester: number, bebas: boolean) {
 const userId = randomUUID(); const studentId = randomUUID();
 db.insert(users).values({ id: userId, nama: "Smoke Mahasiswa", email: `${userId}@smoke.test`, role: "mahasiswa", passwordHash: "smoke" }).run();
 db.insert(students).values({ id: studentId, userId, nim: userId.slice(0, 10), programStudi: "Informatika", fakultas: "Teknik", semesterSaatIni: semester, ukt: 6000000, ipk: 3.25, bebasTanggungan: bebas }).run();
 db.insert(siakadRecords).values({ id: randomUUID(), studentId, statusAkademik: "aktif" }).run();
 testUsers.push({ id: userId, email: `${userId}@smoke.test`, nama: "Smoke Mahasiswa", role: "mahasiswa" }); testStudents.push(studentId);
 return { userId, studentId, actor: makeSession(userId, "Smoke Mahasiswa", "mahasiswa") };
}
function createRequest(studentId: string, semester: number, alasan = "Keperluan keluarga yang membutuhkan waktu cukup lama.") {
 const id = randomUUID(); testRequests.push(id);
 db.insert(leaveRequests).values({ id, studentId, semesterCuti: semester, lamaCuti: 1, alasan, kategoriAlasan: "keluarga" }).run();
 db.insert(documents).values({ id: randomUUID(), requestId: id, jenis: "surat_orang_tua", namaFile: "surat-orang-tua.pdf", path: "storage/smoke-parent.pdf", mime: "application/pdf", ukuran: 10, uploadedBy: db.select().from(students).where(eq(students.id, studentId)).get()!.userId }).run();
 return id;
}
function status(id: string) { return db.select().from(leaveRequests).where(eq(leaveRequests.id, id)).get()!.status; }
function assertStatus(id: string, expected: string) { assert.equal(status(id), expected); }
function findCourses(goal: number) {
 const available = db.select().from(courseCatalog).all().filter((course) => course.programStudi === "Informatika" && course.aktif);
 const visit = (index: number, remaining: number): string[] | null => {
  if (remaining === 0) return [];
  if (remaining < 0 || index >= available.length) return null;
  const withCourse = visit(index + 1, remaining - available[index]!.sks);
  if (withCourse) return [available[index]!.id, ...withCourse];
  return visit(index + 1, remaining);
 };
 return visit(0, goal);
}
async function main() {
 const kaprodi = db.select().from(users).all().find((user) => user.role === "kaprodi")!;
 const fakultas = db.select().from(users).all().find((user) => user.role === "fakultas")!;
 const pimpinan = db.select().from(users).all().find((user) => user.role === "pimpinan_bak")!;
 const wali = db.select().from(users).all().find((user) => user.role === "dosen_wali")!;
 const { studentId, actor } = createIdentity(4, true);
 const requestId = createRequest(studentId, 4);
 transisi("submit", actor, requestId);
 assertStatus(requestId, "MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS");
 transisi("approveKaprodi", makeSession(kaprodi.id, kaprodi.nama, "kaprodi"), requestId);
 assertStatus(requestId, "MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS");
 transisi("approveFakultas", makeSession(fakultas.id, fakultas.nama, "fakultas"), requestId);
 assertStatus(requestId, "MENUNGGU_PEMBAYARAN_UKT_25");
 assert.equal(db.select().from(approvals).all().filter((row) => row.requestId === requestId && row.keputusan === "disetujui").length, 2);
 transisi("pay25", actor, requestId);
 assertStatus(requestId, "MENUNGGU_VALIDASI_FORMULIR");
 assert.equal(jalankanValidasi(requestId), "MENUNGGU_TTD_PIMPINAN");
 assertStatus(requestId, "MENUNGGU_TTD_PIMPINAN");
 assert.equal(db.select().from(leaveChecks).all().filter((row) => row.requestId === requestId && row.jenis !== "bebas_tanggungan" && row.lolos).length, 3);
 transisi("signLeave", makeSession(pimpinan.id, pimpinan.nama, "pimpinan_bak"), requestId);
 assertStatus(requestId, "MASA_CUTI");
 assert.ok(db.select().from(leaveRequests).where(eq(leaveRequests.id, requestId)).get()?.ttdCutiWaktu);
 const archivePdf = await buatPdfRequest(requestId, "arsip_digital");
 assert.equal(new TextDecoder().decode(archivePdf.bytes.slice(0, 5)), "%PDF-");
 generatedFiles.push((await arsipkanDokumen(requestId, "arsip_digital")).path);
 db.update(leaveRequests).set({ tanggalAkhirCuti: new Date(Date.now() - 1000).toISOString() }).where(eq(leaveRequests.id, requestId)).run();
 assert.equal(prosesMasaCutiBerakhir(), 1);
 assertStatus(requestId, "CUTI_BERAKHIR");
 transisi("payReturn", actor, requestId);
 assertStatus(requestId, "PERLU_LENGKAPI_BERKAS");
 for (const jenis of ["ktm", "berkas_tambahan"]) db.insert(documents).values({ id: randomUUID(), requestId, jenis, namaFile: `${jenis}.pdf`, path: `storage/${jenis}.pdf`, mime: "application/pdf", ukuran: 10, uploadedBy: actor.userId }).run();
 transisi("uploadReturnDocs", actor, requestId);
 assertStatus(requestId, "MENUNGGU_TTD_SURAT_PENGAKTIFAN");
 transisi("signReturn", makeSession(pimpinan.id, pimpinan.nama, "pimpinan_bak"), requestId);
 assertStatus(requestId, "PROSES_SKS");
 assert.ok(db.select().from(leaveRequests).where(eq(leaveRequests.id, requestId)).get()?.ttdAktifWaktu);
 const activationPdf = await buatPdfRequest(requestId, "surat_pengaktifan");
 assert.equal(new TextDecoder().decode(activationPdf.bytes.slice(0, 5)), "%PDF-");
 generatedFiles.push((await arsipkanDokumen(requestId, "surat_pengaktifan")).path);
 transisi("requestSks", actor, requestId);
 assertStatus(requestId, "MENUNGGU_REVIEW_SKS");
 const calculated = db.select().from(sksRequests).all().find((row) => row.requestId === requestId)!.nominalSksHitung;
 transisi("approveSks", makeSession(wali.id, wali.nama, "dosen_wali"), requestId, "", { nominalSks: calculated });
 assertStatus(requestId, "MENUNGGU_KRS");
 const courseIds = findCourses(calculated);
 assert.ok(courseIds, `Katalog demo harus dapat membentuk total ${calculated} SKS.`);
 transisi("submitKrs", actor, requestId, "Smoke test KRS", { courseIds: courseIds! });
 assertStatus(requestId, "SELESAI");
 assert.equal(db.select().from(siakadRecords).all().find((row) => row.studentId === studentId)?.krsTerisi, true);
 assert.ok(db.select().from(krsSelections).all().some((row) => row.requestId === requestId));

 const liability = createIdentity(4, false);
 const liabilityRequest = createRequest(liability.studentId, 4);
 transisi("submit", liability.actor, liabilityRequest);
 assertStatus(liabilityRequest, "PERLU_REVISI_TANGGUNGAN");
 transisi("reviseLiability", liability.actor, liabilityRequest);
 transisi("submit", liability.actor, liabilityRequest);
 assertStatus(liabilityRequest, "MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS");

 const invalid = createIdentity(4, true);
 const invalidRequest = createRequest(invalid.studentId, 4, "Keluarga.");
 transisi("submit", invalid.actor, invalidRequest);
 transisi("approveKaprodi", makeSession(kaprodi.id, kaprodi.nama, "kaprodi"), invalidRequest);
 transisi("approveFakultas", makeSession(fakultas.id, fakultas.nama, "fakultas"), invalidRequest);
 transisi("pay25", invalid.actor, invalidRequest);
 assert.equal(jalankanValidasi(invalidRequest), "PERLU_PERBAIKAN_FORMULIR");
 db.update(leaveRequests).set({ alasan: "Keperluan keluarga yang membutuhkan waktu cukup lama." }).where(eq(leaveRequests.id, invalidRequest)).run();
 transisi("submit", invalid.actor, invalidRequest);
 assertStatus(invalidRequest, "MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS");
 transisi("approveKaprodi", makeSession(kaprodi.id, kaprodi.nama, "kaprodi"), invalidRequest);
 transisi("approveFakultas", makeSession(fakultas.id, fakultas.nama, "fakultas"), invalidRequest);
 transisi("pay25", invalid.actor, invalidRequest);
 assert.equal(jalankanValidasi(invalidRequest), "MENUNGGU_TTD_PIMPINAN");
 assert.equal(db.select().from(leaveChecks).all().filter((row) => row.requestId === invalidRequest && row.jenis === "semester_saat_ini").length, 2);

 const rejected = createIdentity(4, true);
 const rejectedRequest = createRequest(rejected.studentId, 4);
 transisi("submit", rejected.actor, rejectedRequest);
 transisi("approveKaprodi", makeSession(kaprodi.id, kaprodi.nama, "kaprodi"), rejectedRequest);
 transisi("approveFakultas", makeSession(fakultas.id, fakultas.nama, "fakultas"), rejectedRequest, "Dokumen alasan perlu diperjelas.", { decision: "ditolak" });
 assertStatus(rejectedRequest, "PERLU_PERBAIKAN_FORMULIR");
 db.update(leaveRequests).set({ alasan: "Keperluan keluarga yang membutuhkan waktu cukup lama." }).where(eq(leaveRequests.id, rejectedRequest)).run();
 transisi("submit", rejected.actor, rejectedRequest);
 transisi("approveKaprodi", makeSession(kaprodi.id, kaprodi.nama, "kaprodi"), rejectedRequest);
 transisi("approveFakultas", makeSession(fakultas.id, fakultas.nama, "fakultas"), rejectedRequest);
 assertStatus(rejectedRequest, "MENUNGGU_PEMBAYARAN_UKT_25");
 console.log("Smoke workflow lulus: happy path, gateway paralel, timer, loop revisi, rejection recovery, dan PDF.");
}

async function run() {
 try { await main(); }
 finally {
 for (const file of generatedFiles) await fs.rm(file, { force: true });
 sqlite.transaction(() => {
  for (const item of db.select().from(notifications).all()) if (!notificationsBefore.has(item.id)) db.delete(notifications).where(eq(notifications.id, item.id)).run();
  for (const id of testRequests) {
   db.delete(krsSelections).where(eq(krsSelections.requestId, id)).run();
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
