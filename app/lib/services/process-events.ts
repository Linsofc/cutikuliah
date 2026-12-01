import { desc, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { db } from "@/app/db/client";
import { processEvents } from "@/app/db/schema";

export type ProcessEventInput = {
 requestId: string;
 bpmnFile: string;
 bpmnTask: string;
 aktor: string;
 dariStatus: string | null;
 keStatus: string | null;
 catatan?: string | null;
};

export function catatProcessEvent(input: ProcessEventInput) {
 const latest = db.select({ waktu: processEvents.waktu }).from(processEvents).where(eq(processEvents.requestId, input.requestId)).orderBy(desc(processEvents.waktu)).get();
 const lastTime = latest ? Date.parse(latest.waktu) : 0;
 const waktu = new Date(Math.max(Date.now(), Number.isFinite(lastTime) ? lastTime + 1 : 0)).toISOString();
 const row = { id: randomUUID(), ...input, catatan: input.catatan ?? null, waktu };
 db.insert(processEvents).values(row).run();
 return row;
}
