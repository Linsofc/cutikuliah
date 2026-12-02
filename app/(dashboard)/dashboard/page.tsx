import Link from "next/link";
import { and, asc, count, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/app/db/client";
import { approvals, courseCatalog, documents, invoices, leaveRequests, notifications, processEvents, sksRequests, students, siakadRecords, users } from "@/app/db/schema";
import { requireUser } from "@/app/lib/auth/session";
import { dashboardAction, hasPendingSystemAutomation, queueStatuses } from "@/app/lib/auth/workflow-policy";
import { ajukanSksAction, isiKrsAction, lengkapiBerkasAction, pulihkanOtomatisasiAction, simulasikanTimerAction, transisiAction } from "@/app/lib/actions";
import { Countdown } from "@/app/components/workflow/countdown";
import { DocumentList, type DocumentItem } from "@/app/components/workflow/document-viewer";
import { KrsPicker } from "@/app/components/workflow/krs-picker";
import { ActionStateForm, ActionSubmit } from "@/app/components/workflow/action-state-form";
import { canViewDocument } from "@/app/lib/services/document-access";
import { RoleDashboardSummary } from "@/app/components/workflow/role-dashboard-summary";

const phases = ["Pengisian Formulir", "Validasi", "Persetujuan", "Masa Cuti", "Pengaktifan", "SKS & KRS"];
const statusLabels: Record<string, string> = {
 DRAFT: "Formulir belum dikirim", MENUNGGU_CEK_TANGGUNGAN: "Pemeriksaan tanggungan", PERLU_REVISI_TANGGUNGAN: "Perlu revisi tanggungan",
 MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS: "Menunggu persetujuan Kaprodi dan Fakultas", MENUNGGU_PEMBAYARAN_UKT_25: "Menunggu pembayaran UKT 25%",
 MENUNGGU_VALIDASI_FORMULIR: "Validasi formulir", PERLU_PERBAIKAN_FORMULIR: "Perlu perbaikan formulir", MENUNGGU_TTD_PIMPINAN: "Menunggu tanda tangan Pimpinan BAK",
 MASA_CUTI: "Menjalani masa cuti", CUTI_BERAKHIR: "Masa cuti selesai", MENUNGGU_PEMERIKSAAN_BERKAS: "Pemeriksaan berkas pengaktifan",
 PERLU_LENGKAPI_BERKAS: "Perlu melengkapi berkas", MENUNGGU_TTD_SURAT_PENGAKTIFAN: "Menunggu tanda tangan surat pengaktifan",
 PROSES_SKS: "Siap mengajukan persetujuan SKS", MENUNGGU_REVIEW_SKS: "Menunggu review Dosen Wali", MENUNGGU_KRS: "Menunggu pengisian KRS", SELESAI: "Proses selesai",
};
const phaseForStatus = (status: string) => {
 if (["DRAFT", "MENUNGGU_CEK_TANGGUNGAN", "PERLU_REVISI_TANGGUNGAN", "MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS", "MENUNGGU_PEMBAYARAN_UKT_25"].includes(status)) return 0;
 if (["MENUNGGU_VALIDASI_FORMULIR", "PERLU_PERBAIKAN_FORMULIR"].includes(status)) return 1;
 if (status === "MENUNGGU_TTD_PIMPINAN") return 2;
 if (["MASA_CUTI", "CUTI_BERAKHIR"].includes(status)) return 3;
 if (["MENUNGGU_PEMERIKSAAN_BERKAS", "PERLU_LENGKAPI_BERKAS", "MENUNGGU_TTD_SURAT_PENGAKTIFAN"].includes(status)) return 4;
 return 5;
};

export default async function Dashboard() {
 const user = await requireUser();
 const student = user.role === "mahasiswa" ? db.select().from(students).where(eq(students.userId, user.userId)).get() : undefined;
 const own = student ? db.select().from(leaveRequests).where(eq(leaveRequests.studentId, student.id)).orderBy(desc(leaveRequests.createdAt)).get() : undefined;
 const unread = db.select({ value: count() }).from(notifications).where(and(eq(notifications.userId, user.userId), eq(notifications.dibaca, false))).get()?.value ?? 0;
 const staff = db.select().from(users).where(eq(users.id, user.userId)).get();
 let queue: (typeof leaveRequests.$inferSelect)[] = [];
 if (user.role === "mahasiswa") queue = own ? [own] : [];
 else if (user.role === "admin") queue = db.select().from(leaveRequests).orderBy(desc(leaveRequests.updatedAt)).all();
 else if (user.role === "kaprodi" || user.role === "fakultas") {
  const ownerRows = user.role === "kaprodi" && staff?.programStudi ? db.select({ id: students.id }).from(students).where(eq(students.programStudi, staff.programStudi)).all() : user.role === "fakultas" && staff?.fakultas ? db.select({ id: students.id }).from(students).where(eq(students.fakultas, staff.fakultas)).all() : [];
  const scopedQueue = ownerRows.length ? db.select().from(leaveRequests).where(and(inArray(leaveRequests.studentId, ownerRows.map((row) => row.id)), inArray(leaveRequests.status, [...(queueStatuses[user.role] ?? [])]))).orderBy(desc(leaveRequests.updatedAt)).all() : [];
  const branch = user.role;
  queue = scopedQueue.filter((request) => !db.select().from(approvals).where(and(eq(approvals.requestId, request.id), eq(approvals.attemptNo, request.attempt), eq(approvals.tahap, branch))).get());
 } else if (user.role === "pimpinan_bak") queue = db.select().from(leaveRequests).where(inArray(leaveRequests.status, [...(queueStatuses.pimpinan_bak ?? [])])).orderBy(desc(leaveRequests.updatedAt)).all();
 else if (user.role === "dosen_wali") {
  const assigned = db.select({ id: students.id }).from(students).where(eq(students.dosenWaliId, user.userId)).all();
  queue = assigned.length ? db.select().from(leaveRequests).where(and(inArray(leaveRequests.studentId, assigned.map((row) => row.id)), inArray(leaveRequests.status, [...(queueStatuses.dosen_wali ?? [])]))).orderBy(desc(leaveRequests.updatedAt)).all() : [];
 }
 const courses = student ? db.select().from(courseCatalog).where(and(eq(courseCatalog.programStudi, student.programStudi), eq(courseCatalog.aktif, true))).all() : [];
 const siakad = student ? db.select().from(siakadRecords).where(eq(siakadRecords.studentId, student.id)).get() : undefined;
 const currentPhase = own ? (own.status === "SELESAI" ? phases.length : phaseForStatus(own.status)) : -1;
 const signingLeave = queue.filter((request) => request.status === "MENUNGGU_TTD_PIMPINAN").length;
 const signingActivation = queue.filter((request) => request.status === "MENUNGGU_TTD_SURAT_PENGAKTIFAN").length;
 const description: Record<string, string> = {
  mahasiswa: "Berikut ringkasan proses layanan cuti akademik Anda.", pimpinan_bak: "Antrean khusus tanda tangan dokumen cuti dan pengaktifan.",
  kaprodi: "Antrean cabang persetujuan Kaprodi sesuai program studi Anda.", fakultas: "Antrean cabang persetujuan Fakultas sesuai cakupan Anda.",
  dosen_wali: "Review persetujuan SKS untuk mahasiswa bimbingan Anda.", admin: "Pemantauan teknis seluruh proses layanan cuti.",
 };
 return <>
  <div className="page-heading"><div><span className="eyebrow">DASHBOARD · SEMESTER BERJALAN</span><h1>Halo, {user.nama.split(" ")[0]}.</h1><p>{description[user.role]}</p></div><Link className="button" href={user.role === "mahasiswa" ? "/mahasiswa/ajukan" : "/notifikasi"}>{user.role === "mahasiswa" ? "Ajukan cuti" : `${unread} notifikasi`}</Link></div>
  {user.role === "mahasiswa" && <section className="phase-strip">{phases.map((phase, index) => <div className={`phase ${index < currentPhase ? "done" : index === currentPhase ? "current" : ""}`} key={phase}><span className="phase-dot">{index < currentPhase ? "✓" : index + 1}</span><span>{phase}</span></div>)}</section>}
  {user.role === "admin" && <section className="notice"><b>Administrasi Teknis.</b> Timer diproses melalui endpoint tick terproteksi; simulasi timer dan pemulihan job gagal tersedia pada pengajuan terkait.</section>}
  <RoleDashboardSummary role={user.role} total={queue.length} unread={unread} leaveSignatures={signingLeave} activationSignatures={signingActivation} studentStatus={own ? statusLabels[own.status] ?? "Dalam proses" : "Belum ada"} currentStep={own?.currentStep ?? "Belum ada pengajuan"} />
  <section className="section"><div className="section-title"><span className="eyebrow">PEMANTAUAN PROSES</span><h2>{user.role === "mahasiswa" ? "Pengajuan saya" : "Antrean pengajuan"}</h2></div>
   {queue.length === 0 ? <div className="empty panel"><span className="empty-icon">□</span><h3>{user.role === "mahasiswa" ? "Belum ada pengajuan" : "Belum ada tugas dalam antrean"}</h3><p>{user.role === "pimpinan_bak" ? "Pengajuan lolos validasi dan surat pengaktifan siap ditandatangani akan tampil di sini." : user.role === "admin" ? "Pengajuan yang dipantau akan tampil di sini." : "Pengajuan sesuai kewenangan Anda akan tampil di sini."}</p>{user.role === "mahasiswa" && <Link className="button button-small" href="/mahasiswa/ajukan">Mulai pengajuan</Link>}</div> : <div className="request-list">{queue.map((request) => {
    const owner = db.select().from(students).where(eq(students.id, request.studentId)).get();
    if (!owner) return null;
    const branchApprovals = db.select().from(approvals).where(and(eq(approvals.requestId, request.id), eq(approvals.attemptNo, request.attempt))).all();
    const allDocuments = db.select().from(documents).where(eq(documents.requestId, request.id)).all();
    const visibleDocs = allDocuments.filter((doc) => canViewDocument({ role: user.role, userId: user.userId, ownerId: owner.userId, status: request.status, documentKind: doc.jenis, programStudi: staff?.programStudi, fakultas: staff?.fakultas, studentProgramStudi: owner.programStudi, studentFakultas: owner.fakultas, dosenWaliId: owner.dosenWaliId }));
    const documentUsers = visibleDocs.length ? db.select().from(users).where(inArray(users.id, [...new Set(visibleDocs.map((doc) => doc.uploadedBy))])).all() : [];
    const docItems: DocumentItem[] = visibleDocs.map((doc) => ({ ...doc, uploadedByName: documentUsers.find((account) => account.id === doc.uploadedBy)?.nama }));
    const events = db.select().from(processEvents).where(eq(processEvents.requestId, request.id)).orderBy(asc(processEvents.waktu)).all();
    const sks = db.select().from(sksRequests).where(and(eq(sksRequests.requestId, request.id), eq(sksRequests.status, "menunggu_review"))).get();
    const latestBill = db.select().from(invoices).where(eq(invoices.requestId, request.id)).orderBy(desc(invoices.createdAt)).get();
    const myBranch = user.role === "kaprodi" ? "kaprodi" : user.role === "fakultas" ? "fakultas" : null;
    const myApproval = myBranch ? branchApprovals.find((approval) => approval.tahap === myBranch) : undefined;
    const hasRequiredReturnDocuments = allDocuments.some((doc) => doc.jenis === "ktm") && allDocuments.some((doc) => doc.jenis === "berkas_tambahan");
    const retryAvailable = hasPendingSystemAutomation(user.role, request.status, { hasValidationEvent: events.some((event) => event.bpmnTask === "Validasi formulir otomatis"), hasArchive: allDocuments.some((doc) => doc.jenis === "arsip_digital"), hasActivationPdf: allDocuments.some((doc) => doc.jenis === "surat_pengaktifan"), hasRequiredReturnDocuments, hasActivationDraft: allDocuments.some((doc) => doc.jenis === "draft_surat_pengaktifan") });
    const action = dashboardAction(user.role, request.status, Boolean(myApproval));
    const resolvedAction = action;
    const labels: Record<string, string> = { pay25: "Bayar UKT 25%", payReturn: "Bayar UKT untuk aktif kembali", approveKaprodi: "Setujui pengajuan", approveFakultas: "Setujui pengajuan", approveSks: "Tinjau & tetapkan SKS", signLeave: "Setujui & tanda tangani", signReturn: "Tandatangani surat pengaktifan" };
    const latestNotes = events.filter((event) => event.catatan && (event.bpmnTask.includes("perbaikan") || event.bpmnTask.includes("menolak") || (event.bpmnTask.includes("Mengecek dan menyetujui") && ["kaprodi", "fakultas", "admin"].includes(user.role)))).slice(-4);
    return <article className="panel request-card" id={`request-${request.id}`} key={request.id}>
     <div className="request-top"><div><span className="eyebrow">{owner.nim} · {request.semesterCuti} SEMESTER</span><h3>{owner.programStudi}</h3></div><span className="badge">{statusLabels[request.status] ?? "Dalam proses"}</span></div>
     <p>{request.currentStep} · {request.alasan}</p>
     {user.role === "mahasiswa" && request.status === "MASA_CUTI" && request.tanggalAkhirCuti && <Countdown endsAt={request.tanggalAkhirCuti}/>}
     {latestBill && <p className="branch-state">Tagihan {latestBill.jenis === "ukt_25_persen" ? "UKT 25%" : "UKT aktif kembali"}: Rp{new Intl.NumberFormat("id-ID").format(latestBill.nominal)} · {latestBill.status === "dibayar" ? "Dibayar" : "Belum dibayar"}</p>}
     {myBranch && <p className="branch-state">Kaprodi: {branchApprovals.find((approval) => approval.tahap === "kaprodi")?.keputusan ?? "Menunggu"} · Fakultas: {branchApprovals.find((approval) => approval.tahap === "fakultas")?.keputusan ?? "Menunggu"}{myApproval && ` · Catatan: ${myApproval.catatan ?? "-"} · ${new Date(myApproval.waktu).toLocaleString("id-ID")}`}</p>}
     {user.role === "mahasiswa" && request.status === "PERLU_PERBAIKAN_FORMULIR" && <div className="notice">{events.filter((event) => event.bpmnTask === "Mengirim notifikasi perbaikan").at(-1)?.catatan ?? "Silakan periksa kembali isian pengajuan."} <Link href="/mahasiswa/ajukan">Perbaiki formulir</Link></div>}
     {user.role === "mahasiswa" && request.status === "PERLU_LENGKAPI_BERKAS" && <ActionStateForm action={lengkapiBerkasAction} className="form-grid compact-form" successMessage="Berkas pengaktifan telah disimpan."><input type="hidden" name="requestId" value={request.id}/><label>KTM (bila belum tersedia)<input type="file" name="ktm" accept=".pdf,.jpg,.jpeg,.png"/></label><label>Berkas tambahan (bila belum tersedia)<input type="file" name="berkasTambahan" accept=".pdf,.jpg,.jpeg,.png"/></label><div className="wide"><ActionSubmit className="button button-small">Unggah berkas pengaktifan</ActionSubmit></div></ActionStateForm>}
     {user.role === "mahasiswa" && request.status === "PROSES_SKS" && <ActionStateForm action={ajukanSksAction} className="form-grid compact-form" successMessage="Permohonan persetujuan SKS telah dikirim."><input type="hidden" name="requestId" value={request.id}/><label>KTM<input type="file" name="ktm" accept=".pdf,.jpg,.jpeg,.png" required/></label><label>Berkas pendukung<input type="file" name="berkasTambahan" accept=".pdf,.jpg,.jpeg,.png" required/></label><div className="wide"><ActionSubmit className="button button-small">Ajukan persetujuan SKS</ActionSubmit></div></ActionStateForm>}
     {user.role === "mahasiswa" && request.status === "MENUNGGU_KRS" && <KrsPicker requestId={request.id} courses={courses} limit={siakad?.sksDitetapkan ?? 0} action={isiKrsAction}/>}
     {user.role === "dosen_wali" && sks && <p className="branch-state">Hitungan sistem: {sks.nominalSksHitung} SKS. Masukkan nominal final; alasan wajib bila menyesuaikan.</p>}
     {user.role === "admin" && request.status === "MASA_CUTI" && request.tanggalMulaiCuti && <ActionStateForm action={simulasikanTimerAction} successMessage="Masa cuti untuk pengajuan ini diproses."><input type="hidden" name="requestId" value={request.id}/><ActionSubmit className="button button-small">Simulasikan masa cuti berakhir</ActionSubmit></ActionStateForm>}
     {user.role === "admin" && retryAvailable && <ActionStateForm action={pulihkanOtomatisasiAction} successMessage="Pemulihan teknis Sistem Cuti berhasil."><input type="hidden" name="requestId" value={request.id}/><ActionSubmit className="button button-small">Administrasi Teknis: pulihkan job Sistem Cuti</ActionSubmit></ActionStateForm>}
     {latestNotes.map((event) => <p className="branch-state" key={event.id}>{event.aktor} · {new Date(event.waktu).toLocaleString("id-ID")}: {event.catatan}</p>)}
     <h4>Dokumen</h4><DocumentList documents={docItems}/>
     <div className="request-actions">{resolvedAction && <ActionStateForm action={transisiAction} className="inline-action"><input type="hidden" name="requestId" value={request.id}/><input type="hidden" name="action" value={resolvedAction}/>
       {(resolvedAction === "approveKaprodi" || resolvedAction === "approveFakultas") && <input name="note" aria-label="Catatan review" placeholder="Catatan review (opsional)"/>}
       {resolvedAction === "approveSks" && <><input type="number" name="nominalSks" min="12" max="24" defaultValue={sks?.nominalSksHitung ?? 12} aria-label="Nominal SKS final"/><input name="note" aria-label="Alasan penyesuaian SKS" placeholder="Alasan bila nominal diubah"/></>}
       <ActionSubmit className="button button-small">{labels[resolvedAction]}</ActionSubmit></ActionStateForm>}</div>
     <details className="timeline"><summary>Riwayat proses ({events.length} aktivitas)</summary><ol>{events.map((event) => <li key={event.id}><b>{event.bpmnTask}</b><small>{event.aktor} · {new Date(event.waktu).toLocaleString("id-ID")}</small>{event.catatan && <p>{event.catatan}</p>}</li>)}</ol></details>
    </article>;
   })}</div>}
  </section>
 </>;
}
