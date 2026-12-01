import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import { db } from "@/app/db/client";
import { documents, leaveRequests, processEvents, students, users } from "@/app/db/schema";
import { getSession } from "@/app/lib/auth/session";
import { canViewDocument } from "@/app/lib/services/document-access";
import { catatProcessEvent } from "@/app/lib/services/process-events";
import { memulaiMasaCutiDariUnduhan } from "@/app/lib/workflow/masa-cuti";
export const runtime = "nodejs";

const jsonError = (error: string, status: number) => NextResponse.json({ error }, { status });
function storagePath(storedPath: string) {
 const root = path.resolve(process.cwd(), "storage");
 const legacyRelative = storedPath.replace(/^storage[\\/]/, "");
 const resolved = path.isAbsolute(storedPath) ? path.resolve(storedPath) : path.resolve(root, legacyRelative);
 if (resolved !== root && !resolved.startsWith(root + path.sep)) return null;
 return resolved;
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
 const user = await getSession();
 if (!user) return jsonError("Anda harus masuk untuk melihat berkas.", 401);
 const { id } = await params;
 const document = db.select().from(documents).where(eq(documents.id, id)).get();
 if (!document) return jsonError("Berkas tidak ditemukan.", 404);
 const leaveRequest = db.select().from(leaveRequests).where(eq(leaveRequests.id, document.requestId)).get();
 if (!leaveRequest) return jsonError("Pengajuan terkait tidak ditemukan.", 404);
 const student = db.select().from(students).where(eq(students.id, leaveRequest.studentId)).get();
 const account = db.select().from(users).where(eq(users.id, user.userId)).get();
 if (!student) return jsonError("Data mahasiswa tidak ditemukan.", 404);
 const scope = {
  role: user.role, userId: user.userId, ownerId: student.userId, status: leaveRequest.status,
  documentKind: document.jenis, programStudi: account?.programStudi, fakultas: account?.fakultas,
  studentProgramStudi: student.programStudi, studentFakultas: student.fakultas, dosenWaliId: student.dosenWaliId,
 };
 if (!canViewDocument(scope)) return jsonError("Anda tidak berwenang melihat berkas ini.", 403);
 const filePath = storagePath(document.path);
 if (!filePath) return jsonError("Lokasi berkas tidak valid.", 403);
 let content: Buffer;
 try { content = await fs.readFile(/*turbopackIgnore: true*/ filePath); }
 catch { return jsonError("Berkas tercatat, tetapi file fisiknya tidak tersedia.", 410); }

 const url = new URL(request.url);
 const download = url.searchParams.get("download") === "1";
 const disposition = download ? "attachment" : "inline";
 const encodedName = encodeURIComponent(path.basename(document.namaFile)).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
 if (download && user.role === "mahasiswa" && student.userId === user.userId && document.jenis === "arsip_digital") {
  memulaiMasaCutiDariUnduhan(user, leaveRequest.id);
 }
 if (download && user.role === "mahasiswa" && student.userId === user.userId && document.jenis === "surat_pengaktifan") {
  const task = "Menerima Surat Pengaktifan Kembali";
  const exists = db.select().from(processEvents).where(and(eq(processEvents.requestId, leaveRequest.id), eq(processEvents.bpmnTask, task), eq(processEvents.aktor, user.nama))).get();
  if (!exists) db.transaction(() => {
   const duplicate = db.select().from(processEvents).where(and(eq(processEvents.requestId, leaveRequest.id), eq(processEvents.bpmnTask, task), eq(processEvents.aktor, user.nama))).get();
   if (!duplicate) catatProcessEvent({ requestId: leaveRequest.id, bpmnFile: "Proses_Utama.bpmn", bpmnTask: task, aktor: user.nama, dariStatus: leaveRequest.status, keStatus: leaveRequest.status });
  });
 }
 return new NextResponse(new Uint8Array(content), { headers: {
  "Content-Type": document.mime, "Content-Disposition": `${disposition}; filename*=UTF-8''${encodedName}`,
  "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store",
 } });
}
