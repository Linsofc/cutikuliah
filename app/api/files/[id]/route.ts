import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import { db } from "@/app/db/client";
import { documents, leaveRequests, processEvents, students } from "@/app/db/schema";
import { getSession } from "@/app/lib/auth/session";
import { buatPdfRequest, type DigitalDocumentKind } from "@/app/lib/services/pdf";
export const runtime = "nodejs";

function allowedForRequest(role: string, ownerId: string | undefined, userId: string, status: string) {
 if (["admin", "pimpinan_bak"].includes(role) || ownerId === userId) return true;
 if (["kaprodi", "fakultas"].includes(role) && status === "MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS") return true;
 return role === "dosen_wali" && status === "MENUNGGU_REVIEW_SKS";
}
function logDownload(requestId: string, actor: string, status: string, task = "Mengunduh arsip digital") {
 db.insert(processEvents).values({ id: randomUUID(), requestId, bpmnFile: "Proses_Utama.bpmn", bpmnTask: task, aktor: actor, dariStatus: status, keStatus: status, waktu: new Date().toISOString() }).run();
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
 const user = await getSession();
 if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
 const { id } = await params;
 const document = db.select().from(documents).where(eq(documents.id, id)).get();
 if (document) {
  const request = db.select().from(leaveRequests).where(eq(leaveRequests.id, document.requestId)).get();
  if (!request) return NextResponse.json({ error: "Pengajuan tidak ditemukan." }, { status: 404 });
  const student = db.select().from(students).where(eq(students.id, request.studentId)).get();
  if (!allowedForRequest(user.role, student?.userId, user.userId, request.status)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const storageRoot = path.resolve(process.cwd(), "storage") + path.sep;
  const filePath = path.resolve(document.path);
  if (!filePath.startsWith(storageRoot)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
   const content = await fs.readFile(filePath);
   const label = document.jenis === "arsip_digital" ? "Mengunduh arsip digital" : document.jenis === "surat_pengaktifan" ? "Menerima Surat Pengaktifan Kembali" : "Mengunduh berkas";
   logDownload(request.id, user.nama, request.status, label);
   return new NextResponse(content, { headers: { "Content-Type": document.mime, "Content-Disposition": `attachment; filename="${path.basename(document.namaFile)}"`, "X-Content-Type-Options": "nosniff" } });
  } catch { return NextResponse.json({ error: "Berkas tidak ditemukan di penyimpanan." }, { status: 404 }); }
 }

 const request = db.select().from(leaveRequests).where(eq(leaveRequests.id, id)).get();
 if (!request) return NextResponse.json({ error: "Not found" }, { status: 404 });
 const student = db.select().from(students).where(eq(students.id, request.studentId)).get();
 if (!allowedForRequest(user.role, student?.userId, user.userId, request.status)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
 if (!["MASA_CUTI", "CUTI_BERAKHIR", "PROSES_SKS", "MENUNGGU_REVIEW_SKS", "MENUNGGU_KRS", "SELESAI"].includes(request.status)) return NextResponse.json({ error: "Dokumen belum tersedia." }, { status: 409 });
 const returning = ["PROSES_SKS", "MENUNGGU_REVIEW_SKS", "MENUNGGU_KRS", "SELESAI"].includes(request.status);
 const kind: DigitalDocumentKind = returning ? "surat_pengaktifan" : "arsip_digital";
 const archived = db.select().from(documents).all().find((row) => row.requestId === request.id && row.jenis === kind);
 let bytes: Uint8Array;
 if (archived) {
  const storageRoot = path.resolve(process.cwd(), "storage") + path.sep;
  const filePath = path.resolve(archived.path);
  if (!filePath.startsWith(storageRoot)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  bytes = await fs.readFile(filePath);
 } else bytes = (await buatPdfRequest(request.id, kind)).bytes;
 const body = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
 logDownload(request.id, user.nama, request.status, returning ? "Menerima Surat Pengaktifan Kembali" : "Mengunduh arsip digital");
 return new NextResponse(body, { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${returning ? "surat-pengaktifan" : "arsip-cuti"}-${student?.nim ?? id}.pdf"` } });
}
