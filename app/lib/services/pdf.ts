import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { and, eq } from "drizzle-orm";
import { db } from "@/app/db/client";
import { documents, leaveRequests, processEvents, students } from "@/app/db/schema";
import { kirimNotifikasi } from "@/app/lib/services/notifier";

export type DigitalDocumentKind = "surat_pengajuan" | "arsip_digital" | "surat_pengaktifan";
function safeText(text: string) { return text.replace(/[^\x20-\x7e]/g, "?"); }
export async function buatPdfRequest(requestId: string, kind: DigitalDocumentKind) {
 const request = db.select().from(leaveRequests).where(eq(leaveRequests.id, requestId)).get();
 if (!request) throw new Error("Pengajuan tidak ditemukan untuk membuat PDF.");
 const student = db.select().from(students).where(eq(students.id, request.studentId)).get();
 const snapshot = request.biodataSnapshot ? JSON.parse(request.biodataSnapshot) as { nim?: string; nama?: string; programStudi?: string; fakultas?: string } : null;
 const pdf = await PDFDocument.create();
 const page = pdf.addPage([595, 842]);
 const font = await pdf.embedFont(StandardFonts.Helvetica);
 const returning = kind === "surat_pengaktifan";
 const requestLetter = kind === "surat_pengajuan";
 const signer = returning ? request.ttdAktifNama : requestLetter ? null : request.ttdCutiNama;
 const verification = returning ? request.ttdAktifHash : requestLetter ? request.id : request.ttdCutiHash;
 const signedAt = returning ? request.ttdAktifWaktu : requestLetter ? null : request.ttdCutiWaktu;
 const title = returning ? "SURAT PENGAKTIFAN KEMBALI MAHASISWA" : requestLetter ? "SURAT PENGAJUAN CUTI AKADEMIK" : "ARSIP DIGITAL PENGAJUAN CUTI AKADEMIK";
 page.drawText(title, { x: 48, y: 780, size: 17, font, color: rgb(0.1, 0.1, 0.1) });
 page.drawText(`Mahasiswa: ${safeText(snapshot?.nama ?? "-")} (${safeText(snapshot?.nim ?? student?.nim ?? "-")})`, { x: 48, y: 735, size: 12, font });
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
 const existing = db.select().from(documents).where(and(eq(documents.requestId, requestId), eq(documents.jenis, kind))).get();
 if (existing) return existing;
 const { bytes, request, student } = await buatPdfRequest(requestId, kind);
 const directory = path.join(process.cwd(), "storage");
 await fs.mkdir(directory, { recursive: true });
 const name = `${randomUUID()}.pdf`;
 await fs.writeFile(path.join(directory, name), bytes);
 const id = randomUUID();
 const prefix = kind === "surat_pengajuan" ? "surat-pengajuan" : kind === "arsip_digital" ? "arsip-cuti" : "surat-pengaktifan";
 const displayName = `${prefix}-${student?.nim ?? requestId}.pdf`;
 db.insert(documents).values({ id, requestId, jenis: kind, namaFile: displayName, path: name, mime: "application/pdf", ukuran: bytes.byteLength, uploadedBy: student?.userId ?? "" }).run();
 const bpmnFile = kind === "surat_pengajuan" ? "Proses_Pengisian_Formulir.bpmn" : "Proses_Utama.bpmn";
 const task = kind === "surat_pengajuan" ? "Surat Pengajuan diterbitkan" : kind === "arsip_digital" ? "Mengarsip formulir menjadi arsip digital" : "Mengirim Surat Pengaktifan Digital (PDF) & Notifikasi";
 const hash = kind === "surat_pengaktifan" ? request.ttdAktifHash : request.ttdCutiHash;
 db.insert(processEvents).values({ id: randomUUID(), requestId, bpmnFile, bpmnTask: task, aktor: "Sistem Cuti", dariStatus: request.status, keStatus: request.status, catatan: `PDF dibuat. Kode verifikasi ${hash ?? request.id}.`, waktu: new Date().toISOString() }).run();
 if (kind === "surat_pengaktifan" && student) kirimNotifikasi(student.userId, "Surat pengaktifan tersedia", "Surat pengaktifan kembali telah ditandatangani dan dapat diunduh.", `/dashboard?requestId=${requestId}`);
 return db.select().from(documents).where(eq(documents.id, id)).get()!;
}
