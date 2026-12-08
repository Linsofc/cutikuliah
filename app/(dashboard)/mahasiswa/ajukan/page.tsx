import { and, desc, eq, inArray, ne } from "drizzle-orm";
import { db } from "@/app/db/client";
import { documents, leaveChecks, leaveRequests, processEvents, students, users } from "@/app/db/schema";
import { requireUser } from "@/app/lib/auth/session";
import { ajukanCutiAction } from "@/app/lib/actions";
import { RULES } from "@/app/lib/rules";
import { DocumentList, type DocumentItem } from "@/app/components/workflow/document-viewer";
import { ActionStateForm, ActionSubmit } from "@/app/components/workflow/action-state-form";

export const runtime = "nodejs";
export default async function Ajukan() {
 const user = await requireUser(["mahasiswa"]);
 const student = db.select().from(students).where(eq(students.userId, user.userId)).get();
 const request = student ? db.select().from(leaveRequests).where(and(eq(leaveRequests.studentId, student.id), ne(leaveRequests.status, "SELESAI"))).orderBy(desc(leaveRequests.createdAt)).get() : undefined;
 const latestChecks = request ? db.select().from(leaveChecks).where(and(eq(leaveChecks.requestId, request.id), eq(leaveChecks.percobaanKe, request.attempt), ne(leaveChecks.jenis, "bebas_tanggungan"))).orderBy(desc(leaveChecks.createdAt)).all() : [];
 const rejectionNote = request?.status === "PERLU_REVISI_PERSETUJUAN" ? db.select().from(processEvents).where(and(eq(processEvents.requestId, request.id), eq(processEvents.bpmnTask, "Mengirim Notifikasi revisi"))).orderBy(desc(processEvents.waktu)).get()?.catatan : null;
 const documentRows = request ? db.select().from(documents).where(eq(documents.requestId, request.id)).all() : [];
 const documentUsers = documentRows.length ? db.select().from(users).where(inArray(users.id, [...new Set(documentRows.map((doc) => doc.uploadedBy))])).all() : [];
 const docs: DocumentItem[] = documentRows.map((doc) => ({ ...doc, uploadedByName: documentUsers.find((account) => account.id === doc.uploadedBy)?.nama }));
 const editing = !request || ["DRAFT", "PERLU_REVISI_TANGGUNGAN", "PERLU_REVISI_PERSETUJUAN", "PERLU_PERBAIKAN_FORMULIR"].includes(request.status);
 return <div className="leave-application-page">
  <div className="page-heading leave-page-heading"><div><span className="eyebrow">MODUL CUTI · PENGAJUAN</span><h1>{request && ["PERLU_PERBAIKAN_FORMULIR", "PERLU_REVISI_PERSETUJUAN"].includes(request.status) ? "Revisi formulir cuti" : "Formulir pengajuan cuti"}</h1><p>Lengkapi data dan unggah surat orang tua untuk melanjutkan proses.</p></div></div>
  {rejectionNote && <section className="panel validation-panel"><h2>Catatan revisi dari reviewer</h2><p>{rejectionNote}</p></section>}
  {latestChecks.some((check) => !check.lolos) && <section className="panel validation-panel"><h2>Hasil pemeriksaan otomatis</h2><ul>{latestChecks.map((check) => <li key={check.id}><b>{check.jenis.replaceAll("_", " ")}:</b> {check.pesan}</li>)}</ul></section>}
  <nav className="leave-steps" aria-label="Tahapan pengajuan"><a href="#modul-bss"><span>01</span> Modul BSS</a><a href="#template-orang-tua"><span>02</span> Template orang tua</a><a href="#formulir-pengajuan"><span>03</span> Data pengajuan</a></nav>
  <section id="modul-bss" className="panel module-preview" aria-labelledby="module-preview-title">
   <div className="module-preview-heading"><div className="leave-section-heading"><span className="profile-section-index">01</span><div><span className="eyebrow">PANDUAN PENGAJUAN</span><h2 id="module-preview-title">Pelajari modul BSS</h2><p>Lihat panduan pengajuan sebelum mengisi data cuti.</p></div></div><a className="button button-small" href="/api/modul/bss" target="_blank" rel="noreferrer">Buka PDF di tab baru <span aria-hidden="true">↗</span></a></div>
   <iframe className="module-preview-frame" src="/api/modul/bss" title="Pratinjau Modul BSS dalam format PDF" />
  </section>
  <section id="template-orang-tua" className="panel form-panel template-card"><div className="module-preview-heading"><div className="leave-section-heading"><span className="profile-section-index">02</span><div><span className="eyebrow">SIAPKAN DOKUMEN</span><h2>Template surat orang tua</h2><p>Unduh dan lengkapi template ini, lalu unggah surat yang telah ditandatangani orang tua pada bagian data pengajuan.</p></div></div><a className="button button-small" href="/api/modul/template-surat-orang-tua" download>Unduh template PDF</a></div></section>
  <section id="formulir-pengajuan" className="panel form-panel"><div className="leave-form-heading"><span className="profile-section-index">03</span><div><span className="eyebrow">DATA PENGAJUAN</span><h2>{editing ? "Informasi cuti" : "Status formulir"}</h2><p>{editing ? "Isi detail pengajuan dengan lengkap sebelum dikirim." : "Formulir sedang berjalan dalam proses layanan."}</p></div></div>{!student ? <div className="notice"><b>Profil mahasiswa belum tersedia.</b><p>Pengajuan belum dapat dikirim karena akun ini belum terhubung ke data mahasiswa. Hubungi admin Sistem Cuti untuk melengkapi profil Anda.</p></div> : <><div className="notice"><b>Konfirmasi biodata</b><p>{user.nama} · {student.nim} · {student.programStudi} · Fakultas {student.fakultas} · Semester {student.semesterSaatIni} · UKT Rp{new Intl.NumberFormat("id-ID").format(student.ukt)}</p></div>{request && <div className="notice"><b>Status bebas tanggungan:</b> {student.bebasTanggungan ? "Tidak ada tanggungan tercatat." : "Masih ada tanggungan. Sistem akan meminta revisi sebelum pengajuan dilanjutkan."} {request.status === "PERLU_REVISI_TANGGUNGAN" && "Mahasiswa tidak dapat mengubah data tanggungan. Universitas memperbarui data setelah pelunasan."}</div>}
   {request && <><h2>Dokumen tersimpan</h2><DocumentList documents={docs}/></>}
   {editing && student && student.semesterSaatIni < RULES.minimalSemester && <div className="notice notice-error" role="alert"><b>Belum memenuhi syarat semester.</b><p>Pengajuan cuti dapat dikirim mulai semester {RULES.minimalSemester}. Semester pada profil Anda saat ini adalah {student.semesterSaatIni}. Silakan hubungi admin jika data profil perlu diperbarui.</p></div>}
   {editing && student && student.semesterSaatIni >= RULES.minimalSemester ? <ActionStateForm action={ajukanCutiAction} className="form-grid" successMessage="Formulir telah dikirim ke Sistem Cuti.">
    <label>Semester pengajuan<input type="text" value={`Semester ${student.semesterSaatIni} (mengikuti data profil)`} readOnly aria-readonly="true"/><small>Semester diambil otomatis dari data profil mahasiswa dan tidak dapat diubah di formulir.</small></label>
    <label>Lama cuti<select name="lama" defaultValue={String(request?.lamaCuti ?? 1)}><option value="1">1 semester</option><option value="2">2 semester</option></select></label>
    <label className="wide">Kategori alasan<select name="kategori" defaultValue={request?.kategoriAlasan ?? "kesehatan"}><option value="kesehatan">Kesehatan</option><option value="ekonomi">Ekonomi</option><option value="keluarga">Keluarga</option><option value="lainnya">Lainnya</option></select></label>
    <label className="wide">Alasan cuti<textarea name="alasan" rows={4} minLength={20} maxLength={2000} defaultValue={request?.alasan ?? ""} required placeholder="Jelaskan alasan pengajuan cuti Anda (minimal 20 karakter)."/><small>Minimal 20 karakter agar alasan dapat diperiksa dengan jelas.</small></label>
    <label className="wide">Surat orang tua (PDF/JPG/PNG, maksimal 5 MB)<input type="file" name="suratOrangTua" accept=".pdf,.jpg,.jpeg,.png" required/><small>File disimpan privat di luar folder publik.</small></label>
    <div className="wide form-footer"><ActionSubmit>{request && ["PERLU_PERBAIKAN_FORMULIR", "PERLU_REVISI_PERSETUJUAN"].includes(request.status) ? "Kirim ulang formulir" : "Kirim pengajuan"} <span>→</span></ActionSubmit></div>
  </ActionStateForm> : editing ? null : <div className="empty"><h3>Pengajuan sedang diproses</h3><p>Status saat ini: <b>{request?.status.replaceAll("_", " ")}</b>. Formulir dapat diubah kembali jika sistem atau reviewer meminta perbaikan.</p><p>Jika status ini tidak sesuai dengan kondisi pengajuan Anda, hubungi admin Sistem Cuti.</p></div>}
  </>}</section>
 </div>;
}
