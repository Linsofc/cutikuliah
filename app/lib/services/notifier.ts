import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db } from "@/app/db/client";
import { notifications } from "@/app/db/schema";
export function kirimNotifikasi(userId: string, judul: string, isi: string, tautan = "/dashboard") {
 const existing = db.select().from(notifications).where(and(eq(notifications.userId, userId), eq(notifications.judul, judul), eq(notifications.isi, isi), eq(notifications.tautan, tautan))).get();
 if (existing) return existing;
 const id = randomUUID();
 db.insert(notifications).values({ id, userId, judul, isi, tautan }).run();
 return db.select().from(notifications).where(eq(notifications.id, id)).get();
}
