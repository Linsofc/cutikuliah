import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { eq } from "drizzle-orm";
import { db } from "@/app/db/client";
import { documents, leaveRequests, processEvents, students } from "@/app/db/schema";
import { kirimNotifikasi } from "@/app/lib/services/notifier";

export type DigitalDocumentKind = "arsip_digital" | "surat_pengaktifan";
function safeText(text: string) { return text.replace(/[^\x20-\x7e]/g, "?"); }
export async function buatPdfRequest(requestId: string, kind: DigitalDocumentKind) {
 const request = db.select().from(leaveRequests).where(eq(leaveRequests.id, requestId)).get();
 if (!request) throw new Error("Pengajuan tidak ditemukan untuk membuat PDF.");
 const student = db.select().from(students).where(eq(students.id, request.studentId)).get();
 const pdf = await PDFDocument.create();
 const page = pdf.addPage([595, 842]);
 const font = await pdf.embedFont(StandardFonts.Helvetica);
 const returning = kind === "surat_pengaktifan";
 const signer = returning ? request.ttdAktifNama : request.ttdCutiNama;
 const verification = returning ? request.ttdAktifHash : request.ttdCutiHash;
 const signedAt = returning ? request.ttdAktifWaktu : request.ttdCutiWaktu;
 page.drawText(returning ? "SURAT PENGAKTIFAN KEMBALI MAHASISWA" : "ARSIP DIGITAL PENGAJUAN CUTI AKADEMIK", { x: 48, y: 780, size: 17, font, color: rgb(0.1, 0.1, 0.1) });
 page.drawText(`Mahasiswa: ${safeText(student?.nim ?? "-")}`, { x: 48, y: 735, size: 12, font });
 page.drawText(`Semester cuti: ${request.semesterCuti} | Durasi: ${request.lamaCuti} semester`, { x: 48, y: 710, size: 12, font });
 page.drawText(`Alasan: ${safeText(request.alasan.slice(0, 100))}`, { x: 48, y: 685, size: 12, font });
 page.drawText(`Penandatangan: ${safeText(signer ?? "Belum ditandatangani")}`, { x: 48, y: 625, size: 12, font });
 page.drawText(`Waktu tanda tangan: ${signedAt ?? "-"}`, { x: 48, y: 608, size: 10, font });
 page.drawText(`Kode verifikasi: ${verification ?? request.id}`, { x: 48, y: 590, size: 10, font });
 page.drawText(`Status proses: ${request.status}`, { x: 48, y: 575, size: 10, font });
 const bytes = await pdf.save();
 return { bytes, request, student };
}

export async function arsipkanDokumen(requestId: string, kind: DigitalDocumentKind) {
 const existing = db.select().from(documents).all().find((doc) => doc.requestId === requestId && doc.jenis === kind);
 if (existing) return existing;
 const { bytes, request, student } = await buatPdfRequest(requestId, kind);
 const directory = path.join(process.cwd(), "storage");
 await fs.mkdir(directory, { recursive: true });
 const name = `${randomUUID()}.pdf`;
 const filePath = path.join(directory, name);
 await fs.writeFile(filePath, bytes);
 const id = randomUUID();
 const displayName = `${kind === "arsip_digital" ? "arsip-cuti" : "surat-pengaktifan"}-${student?.nim ?? requestId}.pdf`;
 db.insert(documents).values({ id, requestId, jenis: kind, namaFile: displayName, path: filePath, mime: "application/pdf", ukuran: bytes.byteLength, uploadedBy: student?.userId ?? "" }).run();
 db.insert(processEvents).values({ id: randomUUID(), requestId, bpmnFile: "Proses_Utama.bpmn", bpmnTask: kind === "arsip_digital" ? "Mengarsip formulir menjadi arsip digital" : "Mengirim Surat Pengaktifan Digital (PDF) & Notifikasi", aktor: "Sistem Cuti", dariStatus: request.status, keStatus: request.status, catatan: `PDF dibuat. Kode verifikasi ${kind === "arsip_digital" ? request.ttdCutiHash : request.ttdAktifHash ?? requestId}.`, waktu: new Date().toISOString() }).run();
 if (kind === "surat_pengaktifan") db.insert(processEvents).values({ id: randomUUID(), requestId, bpmnFile: "Proses_Utama.bpmn", bpmnTask: "Menerima Surat Pengaktifan Kembali", aktor: "Mahasiswa", dariStatus: request.status, keStatus: request.status, waktu: new Date().toISOString() }).run();
 if (student) kirimNotifikasi(student.userId, kind === "arsip_digital" ? "Arsip cuti tersedia" : "Surat pengaktifan tersedia", kind === "arsip_digital" ? "Arsip digital pengajuan cuti telah dibuat dan dapat diunduh." : "Surat pengaktifan kembali telah ditandatangani dan dapat diunduh.");
 return db.select().from(documents).where(eq(documents.id, id)).get()!;
}
