import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { and, eq } from "drizzle-orm";
import { db } from "@/app/db/client";
import { documents, leaveRequests, processEvents, students, users } from "@/app/db/schema";
import { kirimNotifikasi } from "@/app/lib/services/notifier";
import { catatProcessEvent } from "@/app/lib/services/process-events";

export type DigitalDocumentKind = "surat_pengajuan" | "arsip_digital" | "draft_surat_pengaktifan" | "surat_pengaktifan";
function safeText(text: string) { return text.replace(/[^\x20-\x7e]/g, "?"); }
export async function buatPdfRequest(requestId: string, kind: DigitalDocumentKind) {
 const request = db.select().from(leaveRequests).where(eq(leaveRequests.id, requestId)).get();
 if (!request) throw new Error("Pengajuan tidak ditemukan untuk membuat PDF.");
 const student = db.select().from(students).where(eq(students.id, request.studentId)).get();
 const snapshot = request.biodataSnapshot ? JSON.parse(request.biodataSnapshot) as { nim?: string; nama?: string; programStudi?: string; fakultas?: string } : null;
 const pdf = await PDFDocument.create();
 const page = pdf.addPage([595, 842]);
 const font = await pdf.embedFont(StandardFonts.Helvetica);
 const returning = kind === "surat_pengaktifan" || kind === "draft_surat_pengaktifan";
 const requestLetter = kind === "surat_pengajuan";
 const signer = returning ? request.ttdAktifNama : requestLetter ? null : request.ttdCutiNama;
 const verification = returning ? request.ttdAktifHash : requestLetter ? request.id : request.ttdCutiHash;
 const signedAt = returning ? request.ttdAktifWaktu : requestLetter ? null : request.ttdCutiWaktu;
 const title = kind === "draft_surat_pengaktifan" ? "DRAFT SURAT PENGAKTIFAN KEMBALI MAHASISWA" : returning ? "SURAT PENGAKTIFAN KEMBALI MAHASISWA" : requestLetter ? "SURAT PENGAJUAN CUTI AKADEMIK" : "ARSIP DIGITAL PENGAJUAN CUTI AKADEMIK";
 page.drawText(title, { x: 48, y: 780, size: 17, font, color: rgb(0.1, 0.1, 0.1) });
 const account = student && db.select().from(users).where(eq(users.id, student.userId)).get();
 page.drawText(`Mahasiswa: ${safeText(snapshot?.nama ?? account?.nama ?? "-")} (${safeText(snapshot?.nim ?? student?.nim ?? "-")})`, { x: 48, y: 735, size: 12, font });
 page.drawText(`Program studi: ${safeText(snapshot?.programStudi ?? student?.programStudi ?? "-")} | Fakultas: ${safeText(snapshot?.fakultas ?? student?.fakultas ?? "-")}`, { x: 48, y: 715, size: 10, font });
 page.drawText(`Nomor surat: ${request.nomorSurat ?? `CUTI/${request.id.slice(0, 8).toUpperCase()}`} | Tanggal: ${new Date().toLocaleDateString("id-ID")}`, { x: 48, y: 695, size: 10, font });
 page.drawText(`Semester cuti: ${request.semesterCuti} | Durasi: ${request.lamaCuti} semester`, { x: 48, y: 670, size: 12, font });
 page.drawText(`Alasan: ${safeText(request.alasan.slice(0, 100))}`, { x: 48, y: 645, size: 12, font });
 page.drawText(`Penandatangan: ${safeText(signer ?? "Belum ditandatangani")}`, { x: 48, y: 605, size: 12, font });
 page.drawText(`Waktu tanda tangan: ${signedAt ?? "-"}`, { x: 48, y: 588, size: 10, font });
 page.drawText(`Kode verifikasi: ${verification ?? request.id}`, { x: 48, y: 570, size: 10, font });
 page.drawText(`Status proses: ${request.status}`, { x: 48, y: 553, size: 10, font });
 return { bytes: await pdf.save(), request, student };
}

export async function arsipkanDokumen(requestId: string, kind: DigitalDocumentKind) {
 const { bytes, request, student } = await buatPdfRequest(requestId, kind);
 if (!student) throw new Error("Data mahasiswa untuk dokumen tidak ditemukan.");
 if (kind === "arsip_digital" && !request.ttdCutiHash) throw new Error("Arsip cuti hanya dapat dibuat setelah tanda tangan Pimpinan BAK.");
 if (kind === "surat_pengaktifan" && !request.ttdAktifHash) throw new Error("Surat pengaktifan hanya dapat dibuat setelah ditandatangani.");
 if (kind === "draft_surat_pengaktifan" && request.ttdAktifHash) throw new Error("Draft hanya boleh dibuat sebelum tanda tangan pengaktifan.");
 const task = kind === "surat_pengajuan" ? "Surat Pengajuan diterbitkan" : kind === "arsip_digital" ? "Mengarsip formulir menjadi arsip digital" : kind === "draft_surat_pengaktifan" ? "Menerbitkan Draft Surat Pengaktifan Digital" : "Mengirim Surat Pengaktifan Digital (PDF)";
 const bpmnFile = kind === "surat_pengajuan" ? "Proses_Pengisian_Formulir.bpmn" : "Proses_Utama.bpmn";
 const completionNote = `${kind === "surat_pengajuan" ? `Percobaan ${request.attempt}. ` : ""}PDF tersedia. Kode verifikasi ${kind === "surat_pengaktifan" ? request.ttdAktifHash : kind === "draft_surat_pengaktifan" ? request.id : request.ttdCutiHash ?? request.id}.`;
 const ensureCompletionEvent = () => {
  if (kind !== "draft_surat_pengaktifan" && !db.select().from(processEvents).where(and(eq(processEvents.requestId, requestId), eq(processEvents.bpmnTask, task), eq(processEvents.catatan, completionNote))).get()) catatProcessEvent({ requestId, bpmnFile, bpmnTask: task, aktor: "Sistem Cuti", dariStatus: request.status, keStatus: request.status, catatan: completionNote });
  if (kind === "surat_pengaktifan") {
   const notificationTask = "Mengirim Notifikasi";
   if (!db.select().from(processEvents).where(and(eq(processEvents.requestId, requestId), eq(processEvents.bpmnTask, notificationTask))).get()) catatProcessEvent({ requestId, bpmnFile, bpmnTask: notificationTask, aktor: "Sistem Cuti", dariStatus: request.status, keStatus: request.status, catatan: "Surat pengaktifan tersedia untuk mahasiswa." });
   kirimNotifikasi(student.userId, "Surat pengaktifan tersedia", "Surat pengaktifan kembali telah ditandatangani dan dapat diunduh. Tagihan UKT aktif kembali tersedia sebagai langkah awal persetujuan SKS.", `/dashboard?requestId=${requestId}#request-${requestId}`);
  }
 };
 const documentVersion = kind === "surat_pengajuan" ? request.attempt : 1;
 const existing = db.select().from(documents).where(and(eq(documents.requestId, requestId), eq(documents.jenis, kind), eq(documents.versi, documentVersion))).get();
 if (existing) { db.transaction(ensureCompletionEvent); return existing; }
 const directory = path.join(process.cwd(), "storage");
 await fs.mkdir(directory, { recursive: true });
 const name = `${randomUUID()}.pdf`;
 const filePath = path.join(directory, name);
 const id = randomUUID();
 const prefix = kind === "surat_pengajuan" ? "surat-pengajuan" : kind === "arsip_digital" ? "arsip-cuti" : kind === "draft_surat_pengaktifan" ? "draft-surat-pengaktifan" : "surat-pengaktifan";
 const displayName = `${prefix}-${student.nim}.pdf`;
 let inserted = false;
 try {
  await fs.writeFile(filePath, bytes, { flag: "wx" });
  db.transaction(() => {
   const latest = db.select().from(documents).where(and(eq(documents.requestId, requestId), eq(documents.jenis, kind), eq(documents.versi, documentVersion))).get();
   if (!latest) {
    db.insert(documents).values({ id, requestId, jenis: kind, versi: documentVersion, namaFile: displayName, path: name, mime: "application/pdf", ukuran: bytes.byteLength, uploadedBy: student.userId }).run();
    inserted = true;
   }
   ensureCompletionEvent();
  });
 } catch (error) { await fs.rm(filePath, { force: true }); throw error; }
 if (!inserted) await fs.rm(filePath, { force: true });
 return db.select().from(documents).where(and(eq(documents.requestId, requestId), eq(documents.jenis, kind), eq(documents.versi, documentVersion))).get()!;
}
