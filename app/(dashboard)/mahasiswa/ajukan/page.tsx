import { eq } from "drizzle-orm";
import { db } from "@/app/db/client";
import { leaveChecks, leaveRequests, students } from "@/app/db/schema";
import { requireUser } from "@/app/lib/auth/session";
import { ajukanCutiAction } from "@/app/lib/actions";

export const runtime = "nodejs";
export default async function Ajukan() {
 const user = await requireUser(["mahasiswa"]);
 const student = db.select().from(students).where(eq(students.userId, user.userId)).get();
 const request = student ? db.select().from(leaveRequests).all().filter((item) => item.studentId === student.id && item.status !== "SELESAI").sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] : undefined;
 const checks = request ? db.select().from(leaveChecks).all().filter((check) => check.requestId === request.id && check.jenis !== "bebas_tanggungan").sort((a,b) => b.percobaanKe-a.percobaanKe) : [];
 const latestAttempt = checks[0]?.percobaanKe;
 const latestChecks = latestAttempt ? checks.filter((check) => check.percobaanKe === latestAttempt) : [];
 const editing = !request || ["DRAFT", "PERLU_REVISI_TANGGUNGAN", "PERLU_PERBAIKAN_FORMULIR"].includes(request.status);
 return <>
  <div className="page-heading"><div><span className="eyebrow">MODUL CUTI · PENGAJUAN</span><h1>{request?.status === "PERLU_PERBAIKAN_FORMULIR" ? "Perbaiki formulir" : "Formulir pengajuan cuti"}</h1><p>Lengkapi data dan unggah surat orang tua untuk melanjutkan proses.</p></div></div>
  {latestChecks.some((check) => !check.lolos) && <section className="panel validation-panel"><h2>Hasil pemeriksaan otomatis</h2><ul>{latestChecks.map((check) => <li key={check.id}><b>{check.jenis.replaceAll("_", " ")}:</b> {check.pesan}</li>)}</ul></section>}
  <section className="panel form-panel">{!student ? <div className="notice"><b>Profil mahasiswa belum tersedia.</b><p>Pengajuan belum dapat dikirim karena akun ini belum terhubung ke data mahasiswa. Hubungi admin Sistem Cuti untuk melengkapi profil Anda.</p></div> : <>{request && <div className="notice"><b>Status bebas tanggungan:</b> {student.bebasTanggungan ? "Tidak ada tanggungan tercatat." : "Masih ada tanggungan. Sistem akan meminta revisi sebelum pengajuan dilanjutkan."}</div>}
   {editing ? <form action={ajukanCutiAction} className="form-grid">
    <label>Semester cuti<input type="number" name="semester" min="1" max="20" defaultValue={request?.semesterCuti ?? student?.semesterSaatIni ?? 1} required/></label>
    <label>Lama cuti<select name="lama" defaultValue={String(request?.lamaCuti ?? 1)}><option value="1">1 semester</option><option value="2">2 semester</option></select></label>
    <label className="wide">Kategori alasan<select name="kategori" defaultValue={request?.kategoriAlasan ?? "kesehatan"}><option value="kesehatan">Kesehatan</option><option value="ekonomi">Ekonomi</option><option value="keluarga">Keluarga</option><option value="lainnya">Lainnya</option></select></label>
    <label className="wide">Alasan cuti<textarea name="alasan" rows={4} minLength={20} maxLength={2000} defaultValue={request?.alasan ?? ""} required placeholder="Jelaskan alasan pengajuan cuti Anda (minimal 20 karakter)."/><small>Minimal 20 karakter agar alasan dapat diperiksa dengan jelas.</small></label>
    <label className="wide">Surat orang tua (PDF/JPG/PNG, maksimal 5 MB)<input type="file" name="suratOrangTua" accept=".pdf,.jpg,.jpeg,.png" required/><small>File disimpan privat di luar folder publik.</small></label>
    <div className="wide form-footer"><button className="button">Kirim pengajuan <span>→</span></button></div>
  </form> : <div className="empty"><h3>Pengajuan sedang diproses</h3><p>Status saat ini: <b>{request?.status.replaceAll("_", " ")}</b>. Formulir dapat diubah kembali jika sistem atau reviewer meminta perbaikan.</p><p>Jika status ini tidak sesuai dengan kondisi pengajuan Anda, hubungi admin Sistem Cuti.</p></div>}
  </>}</section>
 </>;
}
