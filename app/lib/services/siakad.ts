import { eq } from "drizzle-orm";
import { db } from "@/app/db/client";
import { siakadRecords } from "@/app/db/schema";
export function ubahStatusSiakad(studentId: string, status: "aktif" | "cuti") { const result = db.update(siakadRecords).set({ statusAkademik: status, updatedAt: new Date().toISOString() }).where(eq(siakadRecords.studentId, studentId)).run(); if (result.changes !== 1) throw new Error("Rekaman mahasiswa tidak ditemukan pada adapter Siakad."); }
export function tetapkanSksSiakad(studentId: string, sks: number) { const result = db.update(siakadRecords).set({ sksDitetapkan: sks, updatedAt: new Date().toISOString() }).where(eq(siakadRecords.studentId, studentId)).run(); if (result.changes !== 1) throw new Error("Rekaman mahasiswa tidak ditemukan pada adapter Siakad."); }
