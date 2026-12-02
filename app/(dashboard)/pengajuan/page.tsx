import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db } from "@/app/db/client";
import { leaveRequests, students, users } from "@/app/db/schema";
import { requireUser } from "@/app/lib/auth/session";
import { canViewRequest } from "@/app/lib/services/document-access";

export const runtime = "nodejs";

const statusLabels: Record<string, string> = {
 DRAFT: "Formulir belum dikirim",
 PERLU_REVISI_TANGGUNGAN: "Perlu revisi tanggungan",
 PERLU_REVISI_PERSETUJUAN: "Perlu revisi formulir setelah persetujuan",
 PERLU_PERBAIKAN_FORMULIR: "Perlu perbaikan formulir",
 MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS: "Menunggu persetujuan Kaprodi dan Fakultas",
 MENUNGGU_PERSETUJUAN_KAPRODI: "Menunggu persetujuan Kaprodi",
 MENUNGGU_PERSETUJUAN_FAKULTAS: "Menunggu persetujuan Fakultas",
 SELESAI: "Proses selesai",
};

export default async function DaftarPengajuan() {
 const actor = await requireUser();
 const staff = db.select().from(users).where(eq(users.id, actor.userId)).get();
 const requests = db.select().from(leaveRequests).orderBy(desc(leaveRequests.updatedAt)).all();
 const rows = requests.flatMap((request) => {
  const student = db.select().from(students).where(eq(students.id, request.studentId)).get();
  if (!student || !canViewRequest({
   role: actor.role,
   userId: actor.userId,
   ownerId: student.userId,
   status: request.status,
   programStudi: staff?.programStudi,
   fakultas: staff?.fakultas,
   studentProgramStudi: student.programStudi,
   studentFakultas: student.fakultas,
   dosenWaliId: student.dosenWaliId,
  })) return [];
  const account = db.select().from(users).where(eq(users.id, student.userId)).get();
  return account ? [{ request, student, account }] : [];
 });

 return <>
  <div className="page-heading"><div><span className="eyebrow">LAYANAN CUTI AKADEMIK</span><h1>{actor.role === "mahasiswa" ? "Pengajuan saya" : "Daftar pengajuan"}</h1><p>Pilih nama mahasiswa untuk melihat detail proses dan seluruh riwayat revisinya.</p></div></div>
  {rows.length === 0 ? <section className="panel empty"><span className="empty-icon">▤</span><h2>Belum ada pengajuan</h2><p>Pengajuan yang dapat Anda akses akan tampil di sini.</p>{actor.role === "mahasiswa" && <Link className="button button-small" href="/mahasiswa/ajukan">Ajukan cuti</Link>}</section> : <div className="request-list">{rows.map(({ request, student, account }) => <Link className="panel request-card request-list-link" href={`/pengajuan/${request.id}`} key={request.id}>
   <div className="request-top"><div><span className="eyebrow">{student.nim} · {student.programStudi}</span><h2>{account.nama}</h2><p>{student.fakultas} · Semester {request.semesterCuti} · Percobaan {request.attempt}</p></div><span className="badge">{statusLabels[request.status] ?? request.status.replaceAll("_", " ")}</span></div>
   <p>{request.currentStep} · Diperbarui {new Date(request.updatedAt).toLocaleString("id-ID")}</p>
   <span className="button button-small">Lihat detail dan riwayat</span>
  </Link>)}</div>}
 </>;
}
