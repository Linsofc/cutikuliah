import { eq } from "drizzle-orm";
import { db } from "@/app/db/client";
import { siakadRecords } from "@/app/db/schema";
export function ubahStatusSiakad(studentId: string, status: "aktif" | "cuti") { db.update(siakadRecords).set({ statusAkademik: status, updatedAt: new Date().toISOString() }).where(eq(siakadRecords.studentId, studentId)).run(); }
export function tetapkanSksSiakad(studentId: string, sks: number) { db.update(siakadRecords).set({ sksDitetapkan: sks, updatedAt: new Date().toISOString() }).where(eq(siakadRecords.studentId, studentId)).run(); }
