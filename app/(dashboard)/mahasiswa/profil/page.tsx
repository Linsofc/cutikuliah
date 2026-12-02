import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db } from "@/app/db/client";
import { leaveRequests, siakadRecords, students, users } from "@/app/db/schema";
import { requireUser } from "@/app/lib/auth/session";
import { prosesMasaCutiBerakhir } from "@/app/lib/workflow/masa-cuti";
import { menyelaraskanStatusSiakad } from "@/app/lib/workflow/pengaktifan";

export const runtime = "nodejs";

const requestLabels: Record<string, string> = {
 DRAFT: "Formulir belum dikirim",
 MENUNGGU_CEK_TANGGUNGAN: "Pemeriksaan tanggungan",
 PERLU_REVISI_TANGGUNGAN: "Perlu revisi tanggungan",
 MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS: "Menunggu persetujuan Kaprodi dan Fakultas",
 MENUNGGU_PERSETUJUAN_KAPRODI: "Menunggu persetujuan Kaprodi",
 MENUNGGU_PERSETUJUAN_FAKULTAS: "Menunggu persetujuan Fakultas",
 MENUNGGU_PEMBAYARAN_UKT_25: "Menunggu pembayaran UKT 25%",
 MENUNGGU_VALIDASI_FORMULIR: "Validasi formulir",
 PERLU_PERBAIKAN_FORMULIR: "Perlu perbaikan formulir",
 MENUNGGU_PERSETUJUAN_PIMPINAN: "Menunggu persetujuan Pimpinan BAK",
 MENUNGGU_TTD_PIMPINAN: "Menunggu tanda tangan cuti",
 MASA_CUTI: "Menjalani masa cuti",
 CUTI_BERAKHIR: "Masa cuti selesai",
 MENUNGGU_PEMERIKSAAN_BERKAS: "Pemeriksaan dokumen awal",
 PERLU_LENGKAPI_BERKAS: "Dokumen pengajuan awal perlu diperiksa",
 MENUNGGU_TTD_SURAT_PENGAKTIFAN: "Menunggu tanda tangan surat pengaktifan",
 PROSES_SKS: "Proses persetujuan SKS",
 MENUNGGU_REVIEW_SKS: "Menunggu review Dosen Wali",
 MENUNGGU_NOTIFIKASI_SKS: "Menunggu mahasiswa membuka notifikasi SKS",
 SELESAI: "Proses selesai",
};

function ProfileFact({ label, children }: { label: string; children: React.ReactNode }) {
 return <div className="profile-fact"><dt>{label}</dt><dd>{children}</dd></div>;
}

export default async function ProfilMahasiswaPage() {
 const user = await requireUser(["mahasiswa"]);
 await prosesMasaCutiBerakhir();
 const student = db.select().from(students).where(eq(students.userId, user.userId)).get();
 if (!student) return <>
  <div className="page-heading"><div><span className="eyebrow">AKUN MAHASISWA</span><h1>Profil</h1><p>Informasi identitas dan status akademik Anda.</p></div></div>
  <section className="panel notice"><b>Profil mahasiswa belum tersedia.</b><p>Akun Anda belum terhubung dengan data mahasiswa. Hubungi admin Sistem Cuti untuk melengkapi data profil.</p></section>
 </>;

 const request = db.select().from(leaveRequests).where(eq(leaveRequests.studentId, student.id)).orderBy(desc(leaveRequests.createdAt)).get();
 if (request) menyelaraskanStatusSiakad(request.id);
 const siakad = db.select().from(siakadRecords).where(eq(siakadRecords.studentId, student.id)).get();
 const advisor = student.dosenWaliId ? db.select().from(users).where(eq(users.id, student.dosenWaliId)).get() : undefined;
 const academicStatus = siakad?.statusAkademik === "aktif" ? "Aktif" : siakad?.statusAkademik === "cuti" ? "Cuti" : "Belum tersinkron";

 return <>
  <section className="profile-hero panel">
   <div className="profile-person">
    <span className="profile-avatar" aria-hidden="true">{user.nama.slice(0, 1).toUpperCase()}</span>
    <div><span className="eyebrow">PROFIL MAHASISWA</span><h1>{user.nama}</h1><p>{student.nim} <span aria-hidden="true">·</span> {student.programStudi} <span aria-hidden="true">·</span> {student.fakultas}</p></div>
   </div>
   <section className="profile-live-status" aria-label="Status keaktifan mahasiswa">
    <div className="profile-live-copy">
     <span className="eyebrow">STATUS KEAKTIFAN DI SIAKAD</span>
     <p>{siakad?.statusAkademik === "aktif" ? "Anda terdaftar sebagai mahasiswa aktif." : siakad?.statusAkademik === "cuti" ? "Status akademik Anda sedang cuti." : "Status akademik belum tersinkron."}</p>
    </div>
    <strong className={"profile-status-value " + (siakad?.statusAkademik === "aktif" ? "is-active" : siakad?.statusAkademik === "cuti" ? "is-leave" : "")}>{academicStatus}</strong>
    <div className="profile-updated">
     <span>Pembaruan terakhir</span>
     <time dateTime={siakad?.updatedAt}>{siakad ? new Date(siakad.updatedAt).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" }) : "Belum tersedia"}</time>
    </div>
   </section>
  </section>

  <div className="profile-layout">
   <div className="profile-main-column">
    <section className="panel profile-card">
     <div className="profile-section-heading"><span className="profile-section-index">01</span><div><span className="eyebrow">AKADEMIK</span><h2>Informasi studi</h2></div></div>
     <dl className="profile-facts">
      <ProfileFact label="Program studi">{student.programStudi}</ProfileFact>
      <ProfileFact label="Fakultas">{student.fakultas}</ProfileFact>
      <ProfileFact label="Semester saat ini">{student.semesterSaatIni}</ProfileFact>
      <ProfileFact label="Dosen wali">{advisor?.nama || "Belum ditetapkan"}</ProfileFact>
      <ProfileFact label="SKS ditetapkan">{siakad?.sksDitetapkan ?? 0} SKS</ProfileFact>
     </dl>
    </section>

    <section className="panel profile-card">
     <div className="profile-section-heading"><span className="profile-section-index">02</span><div><span className="eyebrow">IDENTITAS</span><h2>Data kontak</h2></div></div>
     <dl className="profile-facts">
      <ProfileFact label="Nama lengkap">{user.nama}</ProfileFact>
      <ProfileFact label="NIM">{student.nim}</ProfileFact>
      <ProfileFact label="Email">{user.email}</ProfileFact>
      <ProfileFact label="Nomor HP">{student.nomorHp || "Belum dicantumkan"}</ProfileFact>
     </dl>
    </section>
   </div>

   <aside className="profile-side-column">
    <section className="panel profile-card profile-finance">
     <div className="profile-section-heading"><span className="profile-section-index">03</span><div><span className="eyebrow">DATA MAHASISWA</span><h2>Biaya dan kelengkapan</h2></div></div>
     <dl className="profile-facts profile-facts-stack">
      <ProfileFact label="UKT">Rp{new Intl.NumberFormat("id-ID").format(student.ukt)}</ProfileFact>
      <ProfileFact label="IPK">{student.ipk.toFixed(2)}</ProfileFact>
      <ProfileFact label="Status tanggungan">{student.bebasTanggungan ? "Bebas tanggungan" : "Masih tercatat memiliki tanggungan"}</ProfileFact>
     </dl>
    </section>

    <section className="panel profile-request">
     <span className="eyebrow">PENGAJUAN TERAKHIR</span>
     <h2>{request ? requestLabels[request.status] ?? "Dalam proses" : "Belum ada pengajuan cuti"}</h2>
     {request && <p>{request.semesterCuti} semester cuti <span aria-hidden="true">·</span> durasi {request.lamaCuti} semester</p>}
     {request && <Link className="button button-small" href={"/pengajuan/" + request.id}>Lihat detail pengajuan</Link>}
    </section>
   </aside>
  </div>
 </>;
}
