import Link from "next/link";
import { and, asc, count, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/app/db/client";
import { approvals, documents, invoices, leaveRequests, notifications, processEvents, sksRequests, students, users } from "@/app/db/schema";
import { requireUser } from "@/app/lib/auth/session";
import { dashboardAction, hasPendingSystemAutomation, queueStatuses } from "@/app/lib/auth/workflow-policy";
import { pulihkanOtomatisasiAction, simulasikanTimerAction, transisiAction } from "@/app/lib/actions";
import { Countdown } from "@/app/components/workflow/countdown";
import { DocumentList, type DocumentItem } from "@/app/components/workflow/document-viewer";
import { ActionStateForm, ActionSubmit } from "@/app/components/workflow/action-state-form";
import { PaidInvoice, PaymentSimulator } from "@/app/components/workflow/payment-simulator";
import { SignatureSimulator } from "@/app/components/workflow/signature-simulator";
import { canViewDocument } from "@/app/lib/services/document-access";
import { RoleDashboardSummary } from "@/app/components/workflow/role-dashboard-summary";
import { mulaiMasaCuti, prosesMasaCutiBerakhir } from "@/app/lib/workflow/masa-cuti";
import { BERKAS_FORMULIR_AWAL_WAJIB } from "@/app/lib/rules";

export const runtime = "nodejs";

const phases = ["Pengisian Formulir", "Validasi", "Persetujuan", "Masa Cuti", "Pengaktifan", "Persetujuan SKS"];
const statusLabels: Record<string, string> = {
 DRAFT: "Formulir belum dikirim", MENUNGGU_CEK_TANGGUNGAN: "Pemeriksaan tanggungan", PERLU_REVISI_TANGGUNGAN: "Perlu revisi tanggungan", PERLU_REVISI_PERSETUJUAN: "Perlu revisi formulir setelah persetujuan",
 MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS: "Menunggu persetujuan Kaprodi dan Fakultas", MENUNGGU_PERSETUJUAN_KAPRODI: "Menunggu persetujuan Kaprodi", MENUNGGU_PERSETUJUAN_FAKULTAS: "Menunggu persetujuan Fakultas", MENUNGGU_PEMBAYARAN_UKT_25: "Menunggu pembayaran UKT 25%",
 MENUNGGU_VALIDASI_FORMULIR: "Validasi formulir", PERLU_PERBAIKAN_FORMULIR: "Perlu perbaikan formulir", MENUNGGU_PERSETUJUAN_PIMPINAN: "Menunggu persetujuan Pimpinan BAK", MENUNGGU_TTD_PIMPINAN: "Menunggu tanda tangan Pimpinan BAK",
 MASA_CUTI: "Menjalani masa cuti", CUTI_BERAKHIR: "Masa cuti selesai", MENUNGGU_PEMERIKSAAN_BERKAS: "Pemeriksaan berkas pengaktifan",
 PERLU_LENGKAPI_BERKAS: "Perlu melengkapi berkas", MENUNGGU_TTD_SURAT_PENGAKTIFAN: "Menunggu tanda tangan surat pengaktifan",
 PROSES_SKS: "Siap mengajukan persetujuan SKS", MENUNGGU_REVIEW_SKS: "Menunggu review Dosen Wali", MENUNGGU_NOTIFIKASI_SKS: "Menunggu mahasiswa membuka notifikasi SKS", SELESAI: "Persetujuan SKS selesai",
};
const phaseForStatus = (status: string) => {
 if (["DRAFT", "MENUNGGU_CEK_TANGGUNGAN", "PERLU_REVISI_TANGGUNGAN", "PERLU_REVISI_PERSETUJUAN", "MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS", "MENUNGGU_PERSETUJUAN_KAPRODI", "MENUNGGU_PERSETUJUAN_FAKULTAS", "MENUNGGU_PEMBAYARAN_UKT_25"].includes(status)) return 0;
 if (["MENUNGGU_VALIDASI_FORMULIR", "PERLU_PERBAIKAN_FORMULIR"].includes(status)) return 1;
 if (["MENUNGGU_PERSETUJUAN_PIMPINAN", "MENUNGGU_TTD_PIMPINAN"].includes(status)) return 2;
 if (["MASA_CUTI", "CUTI_BERAKHIR"].includes(status)) return 3;
 if (["MENUNGGU_PEMERIKSAAN_BERKAS", "PERLU_LENGKAPI_BERKAS", "MENUNGGU_TTD_SURAT_PENGAKTIFAN"].includes(status)) return 4;
 return 5;
};

export default async function Dashboard() {
 const user = await requireUser();
 await prosesMasaCutiBerakhir();
 const student = user.role === "mahasiswa" ? db.select().from(students).where(eq(students.userId, user.userId)).get() : undefined;
 let own = student ? db.select().from(leaveRequests).where(eq(leaveRequests.studentId, student.id)).orderBy(desc(leaveRequests.createdAt)).get() : undefined;
 if (own?.status === "MASA_CUTI" && (!own.tanggalMulaiCuti || !own.tanggalAkhirCuti)) {
  mulaiMasaCuti(own.id);
  await prosesMasaCutiBerakhir(own.id);
  own = db.select().from(leaveRequests).where(eq(leaveRequests.id, own.id)).get();
 }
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
 const currentPhase = own ? (own.status === "SELESAI" ? phases.length : phaseForStatus(own.status)) : -1;
 const signingLeave = queue.filter((request) => request.status === "MENUNGGU_TTD_PIMPINAN").length;
 const signingActivation = queue.filter((request) => request.status === "MENUNGGU_TTD_SURAT_PENGAKTIFAN").length;
 const description: Record<string, string> = {
  mahasiswa: "Berikut ringkasan proses layanan cuti akademik Anda.", pimpinan_bak: "Antrean khusus tanda tangan dokumen cuti dan pengaktifan.",
  kaprodi: "Antrean cabang persetujuan Kaprodi sesuai program studi Anda.", fakultas: "Antrean cabang persetujuan Fakultas sesuai cakupan Anda.",
  dosen_wali: "Review persetujuan SKS untuk mahasiswa bimbingan Anda.", admin: "Pemantauan teknis seluruh proses layanan cuti.",
 };
 return <>
  <div className="page-heading dashboard-heading"><div><span className="eyebrow">PORTAL LAYANAN AKADEMIK</span><h1>Halo, {user.nama.split(" ")[0]}.</h1><p>{description[user.role]}</p></div><Link className="button" href={user.role === "mahasiswa" ? "/mahasiswa/ajukan" : "/notifikasi"}>{user.role === "mahasiswa" ? "Ajukan cuti" : `${unread} notifikasi`}</Link></div>
  {user.role === "mahasiswa" && <section className="phase-strip">{phases.map((phase, index) => <div className={`phase ${index < currentPhase ? "done" : index === currentPhase ? "current" : ""}`} key={phase}><span className="phase-dot">{index < currentPhase ? "✓" : index + 1}</span><span>{phase}</span></div>)}</section>}
  {user.role === "admin" && <section className="notice"><b>Administrasi Teknis.</b> Timer diproses melalui endpoint tick terproteksi; simulasi timer dan pemulihan job gagal tersedia pada pengajuan terkait.</section>}
  <RoleDashboardSummary role={user.role} total={queue.length} unread={unread} leaveSignatures={signingLeave} activationSignatures={signingActivation} studentStatus={own ? statusLabels[own.status] ?? "Dalam proses" : "Belum ada"} currentStep={own?.currentStep ?? "Belum ada pengajuan"} />
  <section className="section"><div className="section-title"><span className="eyebrow">PEMANTAUAN PROSES</span><h2>{user.role === "mahasiswa" ? "Pengajuan saya" : "Antrean pengajuan"}</h2></div>
   {queue.length === 0 ? <div className="empty panel"><span className="empty-icon">□</span><h3>{user.role === "mahasiswa" ? "Belum ada pengajuan" : "Belum ada tugas dalam antrean"}</h3><p>{user.role === "pimpinan_bak" ? "Pengajuan lolos validasi dan surat pengaktifan siap ditandatangani akan tampil di sini." : user.role === "admin" ? "Pengajuan yang dipantau akan tampil di sini." : "Pengajuan sesuai kewenangan Anda akan tampil di sini."}</p>{user.role === "mahasiswa" && <Link className="button button-small" href="/mahasiswa/ajukan">Mulai pengajuan</Link>}</div> : <div className="request-list">{queue.map((request) => {
    const owner = db.select().from(students).where(eq(students.id, request.studentId)).get();
    if (!owner) return null;
     const ownerUser = db.select().from(users).where(eq(users.id, owner.userId)).get();
    const branchApprovals = db.select().from(approvals).where(and(eq(approvals.requestId, request.id), eq(approvals.attemptNo, request.attempt))).all();
    const allDocuments = db.select().from(documents).where(eq(documents.requestId, request.id)).all();
    const visibleDocs = allDocuments.filter((doc) => canViewDocument({ role: user.role, userId: user.userId, ownerId: owner.userId, status: request.status, documentKind: doc.jenis, programStudi: staff?.programStudi, fakultas: staff?.fakultas, studentProgramStudi: owner.programStudi, studentFakultas: owner.fakultas, dosenWaliId: owner.dosenWaliId }));
    const documentUsers = visibleDocs.length ? db.select().from(users).where(inArray(users.id, [...new Set(visibleDocs.map((doc) => doc.uploadedBy))])).all() : [];
    const docItems: DocumentItem[] = visibleDocs.map((doc) => ({ ...doc, uploadedByName: documentUsers.find((account) => account.id === doc.uploadedBy)?.nama }));
    const events = db.select().from(processEvents).where(eq(processEvents.requestId, request.id)).orderBy(asc(processEvents.waktu)).all();
    const sks = db.select().from(sksRequests).where(and(eq(sksRequests.requestId, request.id), eq(sksRequests.status, "menunggu_review"))).get();
    const latestBill = db.select().from(invoices).where(eq(invoices.requestId, request.id)).orderBy(desc(invoices.createdAt)).get();
    const activationInvoice = db.select().from(invoices).where(and(eq(invoices.requestId, request.id), eq(invoices.jenis, "ukt_aktif_kembali"))).orderBy(desc(invoices.createdAt)).get();
    const currentBill = request.status === "PROSES_SKS" ? activationInvoice ?? latestBill : request.status === "MENUNGGU_PEMBAYARAN_UKT_25" ? db.select().from(invoices).where(and(eq(invoices.requestId, request.id), eq(invoices.jenis, "ukt_25_persen"), eq(invoices.attemptNo, request.attempt), eq(invoices.status, "terbit"))).orderBy(desc(invoices.createdAt)).get() ?? latestBill : latestBill;
    const myBranch = user.role === "kaprodi" ? "kaprodi" : user.role === "fakultas" ? "fakultas" : null;
    const myApproval = myBranch ? branchApprovals.find((approval) => approval.tahap === myBranch) : undefined;
    const hasInitialSubmissionDocuments = BERKAS_FORMULIR_AWAL_WAJIB.every((kind) => allDocuments.some((doc) => doc.jenis === kind));
    const retryAvailable = hasPendingSystemAutomation(user.role, request.status, { hasValidationEvent: events.some((event) => event.bpmnTask === "Validasi formulir otomatis"), hasArchive: allDocuments.some((doc) => doc.jenis === "arsip_digital"), hasActivationPdf: allDocuments.some((doc) => doc.jenis === "surat_pengaktifan"), hasInitialSubmissionDocuments, hasActivationDraft: allDocuments.some((doc) => doc.jenis === "draft_surat_pengaktifan") });
    const activationUktPaid = activationInvoice?.status === "dibayar";
    const action = dashboardAction(user.role, request.status, Boolean(myApproval), activationUktPaid);
    const resolvedAction = action;
    const labels: Record<string, string> = { pay25: "Bayar UKT 25%", payReturn: "Bayar UKT untuk aktif kembali", approveKaprodi: "Kirim keputusan Kaprodi", approveFakultas: "Kirim keputusan Fakultas", approveLeave: "Setujui pengajuan cuti", approveSks: "Tinjau & tetapkan SKS", signLeave: "Menanda tangani digital", signReturn: "Tandatangani surat pengaktifan" };
    const latestNotes = events.filter((event) => event.catatan && (event.bpmnTask.toLowerCase().includes("revisi") || event.bpmnTask.includes("perbaikan") || event.bpmnTask.includes("menolak") || (event.bpmnTask.includes("Menyetujui") && ["kaprodi", "fakultas", "admin"].includes(user.role)))).slice(-4);
    return <article className="panel request-card" id={`request-${request.id}`} key={request.id}>
     <div className="request-top"><div><span className="eyebrow">{owner.nim} · {request.semesterCuti} SEMESTER</span><h3><Link href={`/pengajuan/${request.id}`}>{ownerUser?.nama ?? owner.programStudi}</Link></h3><small>{owner.programStudi}</small></div><span className="badge">{statusLabels[request.status] ?? "Dalam proses"}</span></div>
     <p>{request.currentStep} · {request.alasan}</p>
     {user.role === "mahasiswa" && request.status === "MENUNGGU_NOTIFIKASI_SKS" && <div className="notice"><b>Persetujuan Dosen Wali sudah selesai.</b><p>Dosen Wali telah menetapkan SKS dan Sistem Cuti sudah mengirim notifikasi. Buka notifikasi tersebut untuk menyelesaikan proses.</p><Link className="button button-small" href="/notifikasi">Buka notifikasi persetujuan SKS</Link></div>}
     {user.role === "mahasiswa" && request.status === "MASA_CUTI" && <Countdown endsAt={request.tanggalAkhirCuti ?? ""}/>}
     {user.role === "mahasiswa" && request.status === "MASA_CUTI" && <div className="leave-demo-control"><p>Mode demo: akhiri masa cuti sekarang untuk melanjutkan ke proses pengaktifan.</p><ActionStateForm action={simulasikanTimerAction} className="inline-action" successMessage="Masa cuti diakhiri. Anda dapat melanjutkan ke proses pengaktifan."><input type="hidden" name="requestId" value={request.id}/><ActionSubmit className="button button-small">Akhiri masa cuti (demo)</ActionSubmit></ActionStateForm></div>}
     {user.role === "mahasiswa" && request.status === "PROSES_SKS" && !activationUktPaid && currentBill && <PaymentSimulator invoice={{ id: currentBill.id, title: "UKT aktif kembali", nominal: currentBill.nominal, attempt: currentBill.attemptNo, issuedAt: new Date(currentBill.createdAt).toLocaleString("id-ID") }} studentName={ownerUser?.nama ?? owner.programStudi} nim={owner.nim} requestId={request.id} action="payReturn" submitAction={transisiAction} successMessage="Pembayaran berhasil. Sistem Cuti mengambil berkas, menghitung SKS, lalu mengirimkannya ke Dosen Wali."/>}
     {user.role === "mahasiswa" && currentBill?.status === "dibayar" && <PaidInvoice title={currentBill.jenis === "ukt_25_persen" ? "UKT cuti 25%" : "UKT aktif kembali"} nominal={currentBill.nominal} paidAt={currentBill.tanggalBayar ? new Date(currentBill.tanggalBayar).toLocaleString("id-ID") : "Pembayaran tercatat"} method={events.filter((event) => event.bpmnTask === (currentBill.jenis === "ukt_25_persen" ? "Membayar ukt 25%" : "Membayar UKT")).at(-1)?.catatan?.replace("Simulasi pembayaran dikonfirmasi melalui ", "").replace(/\.$/, "")}/>}
     {myBranch && <p className="branch-state">Kaprodi: {branchApprovals.find((approval) => approval.tahap === "kaprodi")?.keputusan ?? "Menunggu"} · Fakultas: {branchApprovals.find((approval) => approval.tahap === "fakultas")?.keputusan ?? "Menunggu"}{myApproval && ` · Catatan: ${myApproval.catatan ?? "-"} · ${new Date(myApproval.waktu).toLocaleString("id-ID")}`}</p>}
     {user.role === "mahasiswa" && ["PERLU_PERBAIKAN_FORMULIR", "PERLU_REVISI_PERSETUJUAN"].includes(request.status) && <div className="notice"><p>{events.filter((event) => ["Mengirim notifikasi perbaikan", "Mengirim Notifikasi revisi"].includes(event.bpmnTask)).at(-1)?.catatan ?? "Silakan periksa kembali isian pengajuan."}</p><Link className="button button-small" href="/mahasiswa/ajukan#formulir-pengajuan">Revisi formulir</Link></div>}
     {user.role === "mahasiswa" && request.status === "PERLU_LENGKAPI_BERKAS" && <div className="notice"><b>Dokumen pengajuan awal perlu diperiksa.</b><p>Sistem tidak menemukan surat orang tua dari berkas yang dikirim saat pengajuan cuti. Hubungi admin Sistem Cuti untuk memeriksa arsip Anda.</p></div>}
     {user.role === "dosen_wali" && sks && <p className="branch-state">Hitungan sistem: {sks.nominalSksHitung} SKS. Masukkan nominal final; alasan wajib bila menyesuaikan.</p>}
     {user.role === "admin" && request.status === "MASA_CUTI" && <div className="leave-demo-control"><p>Mode demo: percepat timer masa cuti.</p><ActionStateForm action={simulasikanTimerAction} successMessage="Masa cuti untuk pengajuan ini diproses."><input type="hidden" name="requestId" value={request.id}/><ActionSubmit className="button button-small">Akhiri masa cuti (demo)</ActionSubmit></ActionStateForm></div>}
     {user.role === "admin" && retryAvailable && <ActionStateForm action={pulihkanOtomatisasiAction} successMessage="Pemulihan teknis Sistem Cuti berhasil."><input type="hidden" name="requestId" value={request.id}/><ActionSubmit className="button button-small">Administrasi Teknis: pulihkan job Sistem Cuti</ActionSubmit></ActionStateForm>}
     {latestNotes.map((event) => <p className="branch-state" key={event.id}>{event.aktor} · {new Date(event.waktu).toLocaleString("id-ID")}: {event.catatan}</p>)}
     <h4>Dokumen</h4><DocumentList documents={docItems}/>
     <div className="request-actions">{resolvedAction === "pay25" && currentBill && user.role === "mahasiswa" && <PaymentSimulator invoice={{ id: currentBill.id, title: "UKT cuti 25%", nominal: currentBill.nominal, attempt: currentBill.attemptNo, issuedAt: new Date(currentBill.createdAt).toLocaleString("id-ID") }} studentName={ownerUser?.nama ?? owner.programStudi} nim={owner.nim} requestId={request.id} action="pay25" submitAction={transisiAction} successMessage="Pembayaran UKT 25% berhasil dicatat. Sistem melanjutkan formulir ke tahap validasi."/>}
       {(resolvedAction === "signLeave" || resolvedAction === "signReturn") && <SignatureSimulator requestId={request.id} action={resolvedAction} submitAction={transisiAction} documentTitle={resolvedAction === "signLeave" ? "Persetujuan cuti akademik" : "Surat pengaktifan kembali"} description={resolvedAction === "signLeave" ? `Tinjau pengajuan cuti semester ${request.semesterCuti} selama ${request.lamaCuti} semester. Alasan mahasiswa: ${request.alasan}` : `Tinjau surat pengaktifan kembali untuk mahasiswa. Status Siakad sudah aktif setelah berkas dinyatakan lengkap.`} signer={user.nama} studentName={ownerUser?.nama ?? owner.programStudi} nim={owner.nim} requestNumber={request.nomorSurat ?? `CUTI/${new Date().getFullYear()}/${request.id.slice(0, 8).toUpperCase()}`} successMessage="Tanda tangan digital berhasil dicatat. Sistem Cuti sedang menyiapkan dokumen resmi."/>}
       {resolvedAction && !["pay25", "payReturn", "signLeave", "signReturn"].includes(resolvedAction) && <ActionStateForm action={transisiAction} className="inline-action"><input type="hidden" name="requestId" value={request.id}/><input type="hidden" name="action" value={resolvedAction}/>
       {(resolvedAction === "approveKaprodi" || resolvedAction === "approveFakultas") && <><label>Keputusan<select name="decision" defaultValue="disetujui"><option value="disetujui">Ya — setujui pengajuan</option><option value="ditolak">Tidak — minta revisi</option></select></label><label>Catatan alasan penolakan<input name="note" aria-label="Catatan alasan penolakan" placeholder="Wajib diisi jika memilih Tidak"/></label></>}
       {resolvedAction === "approveSks" && <><input type="number" name="nominalSks" min="12" max="24" defaultValue={sks?.nominalSksHitung ?? 12} aria-label="Nominal SKS final"/><input name="note" aria-label="Alasan penyesuaian SKS" placeholder="Alasan bila nominal diubah"/></>}
       <ActionSubmit className="button button-small">{labels[resolvedAction]}</ActionSubmit></ActionStateForm>}</div>
     <details className="timeline"><summary>Riwayat proses ({events.length} aktivitas)</summary><ol>{events.map((event) => <li key={event.id}><b>{event.bpmnTask}</b><small>{event.aktor} · {new Date(event.waktu).toLocaleString("id-ID")}</small>{event.catatan && <p>{event.catatan}</p>}</li>)}</ol></details>
    </article>;
   })}</div>}
  </section>
 </>;
}
