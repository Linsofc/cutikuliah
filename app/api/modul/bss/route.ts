import { readFile } from "node:fs/promises";
import path from "node:path";
import { requireUser } from "@/app/lib/auth/session";

export const runtime = "nodejs";

export async function GET() {
 await requireUser(["mahasiswa"]);
 const filePath = path.join(process.cwd(), "docs", "modul", "BSS.pdf");
 const file = await readFile(filePath);
 return new Response(new Uint8Array(file), {
  headers: {
   "Content-Type": "application/pdf",
   "Content-Disposition": 'inline; filename="BSS.pdf"',
   "Cache-Control": "private, no-store",
   "X-Content-Type-Options": "nosniff",
  },
 });
}
