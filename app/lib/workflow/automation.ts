import { and, eq } from "drizzle-orm";
import { db } from "@/app/db/client";
import { documents, leaveRequests, processEvents } from "@/app/db/schema";
import type { Session } from "@/app/lib/auth/session";
import { hasPendingSystemAutomation } from "@/app/lib/auth/workflow-policy";
import { arsipkanDokumen } from "@/app/lib/services/pdf";
import { melanjutkanSetelahBerkasLengkap } from "@/app/lib/workflow/pengaktifan";
import { melanjutkanSetelahPembayaran25 } from "@/app/lib/workflow/pengajuan";

export async function pulihkanJobSistemCuti(actor: Session, requestId: string) {
 if (actor.role !== "admin") throw new Error("Hanya Admin Sistem yang dapat menjalankan pemulihan teknis.");
 const request = db.select().from(leaveRequests).where(eq(leaveRequests.id, requestId)).get();
 if (!request) throw new Error("Pengajuan tidak ditemukan.");
 const requestDocuments = db.select().from(documents).where(eq(documents.requestId, requestId)).all();
 const signals = {
  hasValidationEvent: Boolean(db.select().from(processEvents).where(and(eq(processEvents.requestId, requestId), eq(processEvents.bpmnTask, "Validasi formulir otomatis"))).get()),
  hasArchive: requestDocuments.some((document) => document.jenis === "arsip_digital"),
  hasActivationPdf: requestDocuments.some((document) => document.jenis === "surat_pengaktifan"),
  hasRequiredReturnDocuments: requestDocuments.some((document) => document.jenis === "ktm") && requestDocuments.some((document) => document.jenis === "berkas_tambahan"),
  hasActivationDraft: requestDocuments.some((document) => document.jenis === "draft_surat_pengaktifan"),
 };
 if (!hasPendingSystemAutomation(actor.role, request.status, signals)) throw new Error("Tidak ada job Sistem Cuti yang tertunda untuk pengajuan ini.");
 if (request.status === "MENUNGGU_VALIDASI_FORMULIR") return melanjutkanSetelahPembayaran25(requestId);
 if (request.status === "MASA_CUTI") return arsipkanDokumen(requestId, "arsip_digital");
 if (request.status === "PROSES_SKS") return arsipkanDokumen(requestId, "surat_pengaktifan");
 if (request.status === "MENUNGGU_PEMERIKSAAN_BERKAS") return melanjutkanSetelahBerkasLengkap(requestId);
 throw new Error("Tidak ada job Sistem Cuti yang tertunda untuk pengajuan ini.");
}
