import { randomUUID } from "node:crypto";
import { db } from "@/app/db/client";
import { notifications } from "@/app/db/schema";
export function kirimNotifikasi(userId: string, judul: string, isi: string, tautan = "/dashboard") { db.insert(notifications).values({ id: randomUUID(), userId, judul, isi, tautan }).run(); }
