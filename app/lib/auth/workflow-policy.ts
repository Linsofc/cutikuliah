import type { Role } from "@/app/lib/auth/session";

export type WorkflowAction = "submit" | "approveKaprodi" | "approveFakultas" | "pay25" | "signLeave" | "payReturn" | "uploadReturnDocs" | "signReturn" | "requestSks" | "approveSks" | "submitKrs";
const actionRoles: Record<WorkflowAction, readonly Role[]> = {
 submit: ["mahasiswa"], approveKaprodi: ["kaprodi"], approveFakultas: ["fakultas"],
 pay25: ["mahasiswa"], signLeave: ["pimpinan_bak"], payReturn: ["mahasiswa"], uploadReturnDocs: ["mahasiswa"],
 signReturn: ["pimpinan_bak"], requestSks: ["mahasiswa"], approveSks: ["dosen_wali"], submitKrs: ["mahasiswa"],
};

export function canPerformWorkflowAction(role: Role, action: WorkflowAction) { return actionRoles[action].includes(role); }

export function dashboardAction(role: Role, status: string, branchAlreadyApproved = false): WorkflowAction | null {
 if (role === "mahasiswa") {
  if (status === "MENUNGGU_PEMBAYARAN_UKT_25") return "pay25";
  if (status === "CUTI_BERAKHIR") return "payReturn";
 }
 if (role === "kaprodi" && status === "MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS" && !branchAlreadyApproved) return "approveKaprodi";
 if (role === "fakultas" && status === "MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS" && !branchAlreadyApproved) return "approveFakultas";
 if (role === "pimpinan_bak" && status === "MENUNGGU_TTD_PIMPINAN") return "signLeave";
 if (role === "pimpinan_bak" && status === "MENUNGGU_TTD_SURAT_PENGAKTIFAN") return "signReturn";
 if (role === "dosen_wali" && status === "MENUNGGU_REVIEW_SKS") return "approveSks";
 return null;
}

export const queueStatuses: Partial<Record<Role, readonly string[] | "all" | "owned">> = {
 mahasiswa: "owned", admin: "all", kaprodi: ["MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS"],
 fakultas: ["MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS"],
 pimpinan_bak: ["MENUNGGU_TTD_PIMPINAN", "MENUNGGU_TTD_SURAT_PENGAKTIFAN"], dosen_wali: ["MENUNGGU_REVIEW_SKS"],
};
