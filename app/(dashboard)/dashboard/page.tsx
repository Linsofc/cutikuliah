import Link from "next/link";
import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/app/db/client";
import { approvals, courseCatalog, documents, invoices, leaveRequests, notifications, processEvents, sksRequests, students, siakadRecords } from "@/app/db/schema";
import { requireUser } from "@/app/lib/auth/session";
import { ajukanSksAction, isiKrsAction, lengkapiBerkasAction, simulasikanTimerAction, transisiAction } from "@/app/lib/actions";
import { Countdown } from "@/app/components/workflow/countdown";

const phases = ["Pengisian", "Validasi", "Persetujuan", "Masa cuti", "Pengaktifan", "SKS & KRS"];
const phaseForStatus = (status: string) => {
 if (["DRAFT", "MENUNGGU_CEK_TANGGUNGAN", "PERLU_REVISI_TANGGUNGAN", "MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS", "MENUNGGU_PEMBAYARAN_UKT_25"].includes(status)) return 0;
 if (["FORMULIR_DISERAHKAN", "MENUNGGU_VALIDASI_FORMULIR", "PERLU_PERBAIKAN_FORMULIR", "MENUNGGU_TTD_PIMPINAN"].includes(status)) return 1;
 if (["MASA_CUTI", "CUTI_BERAKHIR"].includes(status)) return 3;
 if (["PERLU_LENGKAPI_BERKAS", "MENUNGGU_PEMERIKSAAN_BERKAS", "MENUNGGU_TTD_SURAT_PENGAKTIFAN"].includes(status)) return 4;
 return 5;
};

export default async function Dashboard() {
 const user = await requireUser();
 const student = user.role === "mahasiswa" ? db.select().from(students).where(eq(students.userId, user.userId)).get() : undefined;
 const own = student ? db.select().from(leaveRequests).where(eq(leaveRequests.studentId, student.id)).orderBy(desc(leaveRequests.createdAt)).get() : undefined;
 const allRequests = db.select().from(leaveRequests).orderBy(desc(leaveRequests.updatedAt)).all();
 const queue = user.role === "mahasiswa" ? (own ? [own] : []) : allRequests.filter((request) =>
  user.role === "admin" ||
  ((user.role === "kaprodi" || user.role === "fakultas") && request.status === "MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS") ||
  (user.role === "pimpinan_bak" && ["MENUNGGU_TTD_PIMPINAN", "MENUNGGU_TTD_SURAT_PENGAKTIFAN"].includes(request.status)) ||
  (user.role === "dosen_wali" && request.status === "MENUNGGU_REVIEW_SKS"));
 const unread = db.select().from(notifications).where(eq(notifications.userId, user.userId)).all().filter((notification) => !notification.dibaca).length;
 const courses = student ? db.select().from(courseCatalog).all().filter((course) => course.aktif && course.programStudi === student.programStudi) : [];
 const siakad = student ? db.select().from(siakadRecords).all().find((row) => row.studentId === student.id) : undefined;
 return <>
  <div className="page-heading"><div><span className="eyebrow">DASHBOARD · SEMESTER BERJALAN</span><h1>Halo, {user.nama.split(" ")[0]}.</h1><p>Berikut ringkasan proses layanan cuti akademik Anda.</p></div><Link className="button" href={user.role === "mahasiswa" ? "/mahasiswa/ajukan" : "/notifikasi"}>{user.role === "mahasiswa" ? "＋ Ajukan cuti" : `◉ ${unread} notifikasi`}</Link></div>
  {user.role === "admin" && <section className="panel" style={{ marginBottom: 20 }}><b>Simulasi masa cuti</b><p>Percepat akhir masa cuti untuk seluruh pengajuan yang sedang berjalan.</p><form action={simulasikanTimerAction}><button className="button button-small">Simulasikan masa cuti berakhir</button></form></section>}
  {user.role === "mahasiswa" && <section className="phase-strip">{phases.map((phase, index) => <div className={`phase ${own && index <= phaseForStatus(own.status) ? "done" : ""}`} key={phase}><span className="phase-dot">{index + 1}</span><span>{phase}</span></div>)}</section>}
  <div className="stats-grid"><article className="panel stat-card yellow"><span>Pengajuan aktif</span><strong>{queue.length}</strong><small>Dalam sistem</small></article><article className="panel stat-card blue"><span>Status saat ini</span><strong className="status-value">{own?.status.replaceAll("_", " ") ?? "Belum ada"}</strong><small>{own?.currentStep ?? "Pengajuan cuti Anda muncul di sini"}</small></article><article className="panel stat-card red"><span>Notifikasi baru</span><strong>{unread}</strong><small>Perlu ditinjau</small></article></div>
  <section className="section"><div className="section-title"><span className="eyebrow">PEMANTAUAN PROSES</span><h2>{user.role === "mahasiswa" ? "Pengajuan saya" : "Antrean pengajuan"}</h2></div>
   {queue.length === 0 ? <div className="empty panel"><span className="empty-icon">□</span><h3>Belum ada pengajuan</h3><p>Data proses akan tampil saat pengajuan dibuat.</p>{user.role === "mahasiswa" && <Link className="button button-small" href="/mahasiswa/ajukan">Mulai pengajuan</Link>}</div> : <div className="request-list">{queue.map((request) => {
    const owner = db.select().from(students).where(eq(students.id, request.studentId)).get();
    const branchApprovals = db.select().from(approvals).all().filter((approval) => approval.requestId === request.id);
    const requestDocuments = db.select().from(documents).all().filter((document) => document.requestId === request.id);
    const events = db.select().from(processEvents).where(eq(processEvents.requestId, request.id)).orderBy(asc(processEvents.waktu)).all();
    const sks = db.select().from(sksRequests).all().find((item) => item.requestId === request.id && item.status === "menunggu_review");
    const bill = db.select().from(invoices).all().filter((item) => item.requestId === request.id && item.status === "terbit").at(-1);
    const action = user.role === "mahasiswa"
      ? (request.status === "PERLU_REVISI_TANGGUNGAN" ? "reviseLiability" : request.status === "MENUNGGU_PEMBAYARAN_UKT_25" ? "pay25" : request.status === "CUTI_BERAKHIR" ? "payReturn" : null)
      : user.role === "kaprodi" ? "approveKaprodi"
      : user.role === "fakultas" ? "approveFakultas"
      : user.role === "dosen_wali" ? "approveSks"
      : user.role === "pimpinan_bak" ? (request.status === "MENUNGGU_TTD_PIMPINAN" ? "signLeave" : "signReturn") : null;
    const labels: Record<string, string> = { reviseLiability: "Saya sudah melunasi tanggungan", pay25: "Bayar UKT 25%", payReturn: "Bayar UKT untuk aktif kembali", approveKaprodi: "Proses persetujuan", approveFakultas: "Proses persetujuan", approveSks: "Tinjau & tetapkan SKS", signLeave: "Setujui & tanda tangani", signReturn: "Tandatangani surat pengaktifan" };
    const downloadAvailable = ["MASA_CUTI", "CUTI_BERAKHIR", "PROSES_SKS", "MENUNGGU_REVIEW_SKS", "MENUNGGU_KRS", "SELESAI"].includes(request.status);
    return <article className="panel request-card" key={request.id}>
     <div className="request-top"><div><span className="eyebrow">{owner?.nim ?? "PENGAJUAN"} · {request.semesterCuti} SEMESTER</span><h3>{owner?.programStudi ?? request.currentStep}</h3></div><span className="badge">{request.status.replaceAll("_", " ")}</span></div>
     <p>{request.currentStep} · {request.alasan}</p>
     {user.role === "mahasiswa" && request.status === "MASA_CUTI" && request.tanggalAkhirCuti && <Countdown endsAt={request.tanggalAkhirCuti}/>}
     {user.role === "mahasiswa" && request.status === "MENUNGGU_PEMBAYARAN_UKT_25" && bill && <p className="branch-state">Tagihan UKT 25%: Rp{new Intl.NumberFormat("id-ID").format(bill.nominal)}</p>}
     {(["kaprodi", "fakultas"].includes(user.role)) && <p className="branch-state">Kaprodi: {branchApprovals.some((approval) => approval.tahap === "kaprodi" && approval.keputusan === "disetujui") ? "Selesai" : "Menunggu"} · Fakultas: {branchApprovals.some((approval) => approval.tahap === "fakultas" && approval.keputusan === "disetujui") ? "Selesai" : "Menunggu"}</p>}
     {user.role === "mahasiswa" && request.status === "PERLU_PERBAIKAN_FORMULIR" && <div className="notice">{db.select().from(processEvents).all().filter((event) => event.requestId === request.id && event.bpmnTask === "Mengirim notifikasi perbaikan").at(-1)?.catatan ?? "Silakan periksa kembali isian pengajuan."}<Link href="/mahasiswa/ajukan"> Perbaiki formulir</Link></div>}
     {user.role === "mahasiswa" && request.status === "PERLU_LENGKAPI_BERKAS" && <form action={lengkapiBerkasAction} className="form-grid compact-form"><input type="hidden" name="requestId" value={request.id}/><label>KTM<input type="file" name="ktm" accept=".pdf,.jpg,.jpeg,.png" required/></label><label>Berkas tambahan<input type="file" name="berkasTambahan" accept=".pdf,.jpg,.jpeg,.png" required/></label><div className="wide"><button className="button button-small">Kirim berkas pengaktifan</button></div></form>}
     {user.role === "mahasiswa" && request.status === "PROSES_SKS" && <form action={ajukanSksAction} className="form-grid compact-form"><input type="hidden" name="requestId" value={request.id}/><label>KTM<input type="file" name="ktm" accept=".pdf,.jpg,.jpeg,.png" required/></label><label>Berkas pendukung<input type="file" name="berkasTambahan" accept=".pdf,.jpg,.jpeg,.png" required/></label><div className="wide"><button className="button button-small">Ajukan persetujuan SKS</button></div></form>}
     {user.role === "mahasiswa" && request.status === "MENUNGGU_KRS" && <form action={isiKrsAction} className="stack"><input type="hidden" name="requestId" value={request.id}/><label>Mata kuliah (batas total {siakad?.sksDitetapkan ?? 0} SKS)<select name="courseIds" multiple required size={Math.min(8, Math.max(3, courses.length))}>{courses.map((course) => <option key={course.id} value={course.id}>{course.kode} · {course.nama} · {course.sks} SKS</option>)}</select></label><small>Gunakan Ctrl/Cmd untuk memilih beberapa mata kuliah. Total harus sama dengan SKS yang ditetapkan.</small><button className="button button-small">Kirim KRS</button></form>}
     {user.role === "dosen_wali" && sks && <p className="branch-state">Hitungan sistem: {sks.nominalSksHitung} SKS. Masukkan nominal final; alasan wajib bila menyesuaikan.</p>}
     <div className="request-actions">
      {action && <form action={transisiAction} className="inline-action"><input type="hidden" name="requestId" value={request.id}/><input type="hidden" name="action" value={action}/>
       {(action === "approveKaprodi" || action === "approveFakultas") && <><select name="decision" aria-label="Keputusan"><option value="disetujui">Setujui</option><option value="ditolak">Tolak</option></select><input name="note" aria-label="Catatan keputusan" placeholder="Catatan untuk mahasiswa"/></>}
       {action === "approveSks" && <><input type="number" name="nominalSks" min="1" max="24" defaultValue={sks?.nominalSksHitung ?? 0} aria-label="Nominal SKS final"/><input name="note" aria-label="Alasan penyesuaian SKS" placeholder="Alasan bila nominal diubah"/></>}
       <button className="button button-small">{labels[action]}</button>
      </form>}
      {user.role === "mahasiswa" && downloadAvailable && <a className="button button-small" href={`/api/files/${request.id}`}>Unduh dokumen PDF</a>}
      {!["mahasiswa"].includes(user.role) && requestDocuments.map((document) => <a className="button button-small" href={`/api/files/${document.id}`} key={document.id}>Lihat {document.jenis.replaceAll("_", " ")}</a>)}
     </div>
     <details className="timeline"><summary>Riwayat proses ({events.length} aktivitas)</summary><ol>{events.map((event) => <li key={event.id}><b>{event.bpmnTask}</b><small>{event.aktor} · {new Date(event.waktu).toLocaleString("id-ID")}</small>{event.catatan && <p>{event.catatan}</p>}</li>)}</ol></details>
    </article>;
   })}</div>}
  </section>
 </>;
}
