import type { Role } from "@/app/lib/auth/session";

type Props = {
 role: Role;
 total: number;
 unread: number;
 leaveSignatures?: number;
 activationSignatures?: number;
 studentStatus?: string;
 currentStep?: string;
};

function Stat({ tone, title, value, detail }: { tone: string; title: string; value: string | number; detail: string }) {
 return <article className={`panel stat-card ${tone}`}><span>{title}</span><strong className={typeof value === "string" ? "status-value" : undefined}>{value}</strong><small>{detail}</small></article>;
}

export function RoleDashboardSummary({ role, total, unread, leaveSignatures = 0, activationSignatures = 0, studentStatus = "Belum ada", currentStep = "Belum ada pengajuan" }: Props) {
 if (role === "mahasiswa") return <div className="stats-grid">
  <Stat tone="yellow" title="Pengajuan saya" value={total} detail="Dalam sistem" />
  <Stat tone="blue" title="Status saat ini" value={studentStatus} detail={currentStep} />
  <Stat tone="red" title="Notifikasi baru" value={unread} detail="Perlu ditinjau" />
 </div>;
 if (role === "pimpinan_bak") return <div className="stats-grid" aria-label="Ringkasan antrean Pimpinan BAK">
  <Stat tone="yellow" title="Menunggu tanda tangan cuti" value={leaveSignatures} detail="Persetujuan Pimpinan BAK" />
  <Stat tone="blue" title="Menunggu tanda tangan pengaktifan" value={activationSignatures} detail="Surat pengaktifan digital" />
  <Stat tone="red" title="Notifikasi baru" value={unread} detail="Perlu ditinjau" />
 </div>;
 const roleLabels: Partial<Record<Role, string>> = { kaprodi: "Cabang persetujuan Kaprodi", fakultas: "Cabang persetujuan Fakultas", dosen_wali: "Review SKS mahasiswa bimbingan", admin: "Pengajuan dipantau" };
 const details: Partial<Record<Role, string>> = { kaprodi: "Sesuai program studi", fakultas: "Sesuai fakultas", dosen_wali: "Sesuai penugasan Dosen Wali", admin: "Pemantauan Admin Sistem" };
 return <div className="stats-grid" aria-label={`Ringkasan ${roleLabels[role]}`}>
  <Stat tone="yellow" title={roleLabels[role] ?? "Antrean"} value={total} detail={details[role] ?? "Dalam sistem"} />
  <Stat tone="blue" title={role === "admin" ? "Utilitas teknis" : "Status antrean"} value={role === "admin" ? "Pemantauan" : total ? "Menunggu tindakan" : "Tidak ada antrean"} detail={role === "admin" ? "Timer dan pemulihan job gagal" : "Hanya tugas sesuai kewenangan"} />
  <Stat tone="red" title="Notifikasi baru" value={unread} detail="Perlu ditinjau" />
 </div>;
}
