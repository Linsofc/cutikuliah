import Link from "next/link";
import { asc, desc, eq, inArray } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db } from "@/app/db/client";
import { approvals, documents, invoices, leaveChecks, leaveRequests, processEvents, sksRequests, students, users } from "@/app/db/schema";
import { requireUser } from "@/app/lib/auth/session";
import { canViewDocument, canViewRequest } from "@/app/lib/services/document-access";
import { DocumentList, type DocumentItem } from "@/app/components/workflow/document-viewer";
import { parseBiodataSnapshot } from "@/app/lib/services/submission-snapshot";

export const runtime = "nodejs";

const checkLabels: Record<string, string> = {
 bebas_tanggungan: "Status bebas tanggungan",
 semester_saat_ini: "Semester saat ini",
 lama_cuti: "Lama cuti",
 alasan_cuti: "Alasan cuti",
};
const statusLabels: Record<string, string> = {
 MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS: "Menunggu persetujuan Kaprodi dan Fakultas",
 MENUNGGU_PERSETUJUAN_KAPRODI: "Menunggu persetujuan Kaprodi",
 MENUNGGU_PERSETUJUAN_FAKULTAS: "Menunggu persetujuan Fakultas",
};

export default async function DetailPengajuan({ params }: { params: Promise<{ id: string }> }) {
 const actor = await requireUser();
 const { id } = await params;
 const request = db.select().from(leaveRequests).where(eq(leaveRequests.id, id)).get();
 const student = request && db.select().from(students).where(eq(students.id, request.studentId)).get();
 const studentUser = student && db.select().from(users).where(eq(users.id, student.userId)).get();
 const staff = db.select().from(users).where(eq(users.id, actor.userId)).get();
 if (!request || !student || !studentUser || !canViewRequest({ role: actor.role, userId: actor.userId, ownerId: student.userId, status: request.status, programStudi: staff?.programStudi, fakultas: staff?.fakultas, studentProgramStudi: student.programStudi, studentFakultas: student.fakultas, dosenWaliId: student.dosenWaliId })) notFound();

 const checks = db.select().from(leaveChecks).where(eq(leaveChecks.requestId, request.id)).orderBy(asc(leaveChecks.createdAt)).all();
 const requestApprovals = db.select().from(approvals).where(eq(approvals.requestId, request.id)).orderBy(asc(approvals.waktu)).all();
 const reviewers = requestApprovals.length ? db.select().from(users).where(inArray(users.id, [...new Set(requestApprovals.map((approval) => approval.olehUserId))])).all() : [];
 const bills = db.select().from(invoices).where(eq(invoices.requestId, request.id)).orderBy(desc(invoices.createdAt)).all();
 const allDocuments = db.select().from(documents).where(eq(documents.requestId, request.id)).orderBy(asc(documents.createdAt)).all();
 const visibleDocuments = allDocuments.filter((document) => canViewDocument({ role: actor.role, userId: actor.userId, ownerId: student.userId, status: request.status, documentKind: document.jenis, programStudi: staff?.programStudi, fakultas: staff?.fakultas, studentProgramStudi: student.programStudi, studentFakultas: student.fakultas, dosenWaliId: student.dosenWaliId }));
 const uploaders = visibleDocuments.length ? db.select().from(users).where(inArray(users.id, [...new Set(visibleDocuments.map((document) => document.uploadedBy))])).all() : [];
 const documentItems: DocumentItem[] = visibleDocuments.map((document) => ({ ...document, versi: document.versi, uploadedByName: uploaders.find((uploader) => uploader.id === document.uploadedBy)?.nama }));
 const events = db.select().from(processEvents).where(eq(processEvents.requestId, request.id)).orderBy(asc(processEvents.waktu)).all();
 const sks = db.select().from(sksRequests).where(eq(sksRequests.requestId, request.id)).get();
 const biodataSnapshot = parseBiodataSnapshot(request.biodataSnapshot);
 const submissionHistory = biodataSnapshot?.submissions?.length ? biodataSnapshot.submissions : [{ attemptNo: request.attempt, semesterCuti: request.semesterCuti, lamaCuti: request.lamaCuti, alasan: request.alasan, kategoriAlasan: request.kategoriAlasan, submittedAt: request.updatedAt, profil: biodataSnapshot ?? { nim: student.nim, nama: studentUser.nama, programStudi: student.programStudi, fakultas: student.fakultas, semester: student.semesterSaatIni, nomorHp: student.nomorHp, ukt: student.ukt, ipk: student.ipk } }];
 const knownSubmissionAttempts = new Set(submissionHistory.map((submission) => submission.attemptNo));
 const unlinkedParentLetters = documentItems.filter((document) => document.jenis === "surat_orang_tua" && !knownSubmissionAttempts.has(document.versi ?? 0));
 const otherDocuments = documentItems.filter((document) => document.jenis !== "surat_orang_tua");
 const attempts = Array.from(new Set([...checks.map((check) => check.percobaanKe), ...requestApprovals.map((approval) => approval.attemptNo), ...bills.map((bill) => bill.attemptNo), request.attempt])).sort((a, b) => a - b);

 return <>
  <div className="page-heading"><div><span className="eyebrow">DETAIL PENGAJUAN · {student.nim}</span><h1>{studentUser.nama}</h1><p>{student.programStudi} · Fakultas {student.fakultas} · Semester cuti {request.semesterCuti}</p></div><Link className="button button-small" href={`/dashboard#request-${request.id}`}>Buka ringkasan dan aksi</Link></div>
  <section className="detail-facts">
   <article className="panel"><span className="eyebrow">STATUS</span><h2>{statusLabels[request.status] ?? request.status.replaceAll("_", " ")}</h2><p>{request.currentStep}</p></article>
   <article className="panel"><span className="eyebrow">PENGAJUAN</span><h2>{request.lamaCuti} semester</h2><p>{request.kategoriAlasan.replaceAll("_", " ")} · Attempt aktif {request.attempt}</p></article>
   <article className="panel detail-reason"><span className="eyebrow">ALASAN CUTI</span><p>{request.alasan}</p></article>
  </section>

  <section className="panel detail-section"><span className="eyebrow">FORMULIR MAHASISWA</span><h2>Semua data yang dikirim</h2><p>Data biodata dan isian formulir disimpan per percobaan pengiriman.</p>{submissionHistory.map((submission) => {
   const profile = submission.profil;
   const parentLetter = documentItems.filter((document) => document.jenis === "surat_orang_tua" && document.versi === submission.attemptNo);
   return <article className="submission-card" key={`submission-${submission.attemptNo}`}>
    <header className="submission-card-heading"><div className="submission-number">{String(submission.attemptNo).padStart(2, "0")}</div><div className="submission-card-title"><span className="eyebrow">DATA PENGIRIMAN</span><h3>Percobaan {submission.attemptNo}</h3><p>Dikirim {new Date(submission.submittedAt).toLocaleString("id-ID")}</p></div><span className="badge">{submission.attemptNo === request.attempt ? "Terbaru" : "Riwayat revisi"}</span></header>
    <div className="submission-data-groups">
     <section className="submission-data-group"><div className="submission-group-heading"><span>01</span><h4>Biodata mahasiswa</h4></div><dl className="submission-data-grid identity-grid">
      <div className="submission-primary"><dt>Nama mahasiswa</dt><dd>{profile.nama ?? studentUser.nama}</dd></div><div><dt>NIM</dt><dd className="submission-mono">{profile.nim ?? student.nim}</dd></div>
      <div><dt>Program studi</dt><dd>{profile.programStudi ?? student.programStudi}</dd></div><div><dt>Fakultas</dt><dd>{profile.fakultas ?? student.fakultas}</dd></div>
      <div><dt>Semester saat pengajuan</dt><dd>{profile.semester ?? student.semesterSaatIni}</dd></div><div><dt>Nomor HP</dt><dd className={!profile.nomorHp ? "submission-muted" : ""}>{profile.nomorHp || "Tidak dicantumkan"}</dd></div>
      <div><dt>UKT mahasiswa</dt><dd>{profile.ukt === undefined ? "—" : `Rp${new Intl.NumberFormat("id-ID").format(profile.ukt)}`}</dd></div><div><dt>IPK</dt><dd>{profile.ipk ?? "—"}</dd></div>
     </dl></section>
     <section className="submission-data-group"><div className="submission-group-heading"><span>02</span><h4>Rincian cuti</h4></div><dl className="submission-data-grid leave-grid">
      <div className="submission-highlight"><dt>Semester cuti</dt><dd>{submission.semesterCuti}</dd></div><div className="submission-highlight"><dt>Lama cuti</dt><dd>{submission.lamaCuti} semester</dd></div>
      <div><dt>Kategori alasan</dt><dd>{submission.kategoriAlasan.charAt(0).toUpperCase() + submission.kategoriAlasan.slice(1)}</dd></div><div className="submission-reason"><dt>Alasan cuti</dt><dd>{submission.alasan}</dd></div>
     </dl></section>
    </div>
    <section className="submission-attachment"><div><span className="eyebrow">LAMPIRAN · PERCOBAAN {submission.attemptNo}</span><h4>Surat orang tua</h4></div><DocumentList documents={parentLetter}/></section>
   </article>;
  })}</section>

  <section className="panel detail-section"><span className="eyebrow">RIWAYAT REVISI</span><h2>Percobaan pengajuan</h2>{attempts.map((attempt) => {
   const attemptChecks = checks.filter((check) => check.percobaanKe === attempt);
   const attemptApprovals = requestApprovals.filter((approval) => approval.attemptNo === attempt);
   const attemptBills = bills.filter((bill) => bill.attemptNo === attempt);
   return <article className="attempt-card" key={attempt}><div className="request-top"><div><h3>Percobaan {attempt}</h3></div><span className="badge">{attempt === request.attempt ? "Percobaan aktif" : "Riwayat"}</span></div>
    {attemptChecks.length > 0 && <><h4>Pemeriksaan</h4><ul className="detail-list">{attemptChecks.map((check) => <li key={check.id}><b>{checkLabels[check.jenis] ?? check.jenis}:</b> {check.lolos ? "Lolos" : "Perlu diperbaiki"} · {check.pesan}</li>)}</ul></>}
    {attemptApprovals.length > 0 && <><h4>Keputusan reviewer</h4><ul className="detail-list">{attemptApprovals.map((approval) => <li key={approval.id}><b>{approval.tahap.replaceAll("_", " ")}:</b> {approval.keputusan} · {reviewers.find((reviewer) => reviewer.id === approval.olehUserId)?.nama ?? "Reviewer"}{approval.catatan && <> · Catatan: {approval.catatan}</>} · {new Date(approval.waktu).toLocaleString("id-ID")}</li>)}</ul></>}
    {attemptBills.length > 0 && <><h4>Tagihan</h4><ul className="detail-list">{attemptBills.map((bill) => <li key={bill.id}>{bill.jenis.replaceAll("_", " ")} · Rp{new Intl.NumberFormat("id-ID").format(bill.nominal)} · {bill.status === "dibayar" ? `Dibayar ${bill.tanggalBayar ? new Date(bill.tanggalBayar).toLocaleString("id-ID") : ""}` : "Belum dibayar"}</li>)}</ul></>}
   </article>;
  })}</section>

  {sks && <section className="panel detail-section"><span className="eyebrow">PERSETUJUAN SKS</span><h2>{sks.nominalSksFinal} SKS</h2><p>Hasil hitung: {sks.nominalSksHitung} SKS · Status: {sks.status.replaceAll("_", " ")}</p></section>}
  {(otherDocuments.length > 0 || unlinkedParentLetters.length > 0) && <section className="panel detail-section"><span className="eyebrow">BERKAS PENGAJUAN</span><h2>Dokumen tahap lain</h2>{otherDocuments.length > 0 && <DocumentList documents={otherDocuments} />}{unlinkedParentLetters.length > 0 && <div className="unlinked-documents"><h3>Lampiran formulir lama yang belum memiliki snapshot percobaan</h3><p>Berkas ini tetap ditampilkan dan dikelompokkan menurut versinya.</p>{Array.from(new Set(unlinkedParentLetters.map((document) => document.versi ?? 1))).sort((a, b) => a - b).map((version) => <div className="unlinked-document-attempt" key={version}><h4>Versi lampiran {version}</h4><DocumentList documents={unlinkedParentLetters.filter((document) => (document.versi ?? 1) === version)} /></div>)}</div>}</section>}
  <section className="panel detail-section"><span className="eyebrow">AUDIT PROSES</span><h2>Timeline lengkap ({events.length} aktivitas)</h2>{events.length === 0 ? <p>Belum ada aktivitas yang tercatat.</p> : <ol className="detail-timeline">{events.map((event) => <li key={event.id}><div><b>{event.bpmnTask}</b><small>{event.aktor} · {new Date(event.waktu).toLocaleString("id-ID")}</small>{event.catatan && <p>{event.catatan}</p>}</div></li>)}</ol>}</section>
 </>;
}
