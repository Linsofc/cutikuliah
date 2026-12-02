import type { Role } from "@/app/lib/auth/session";

export type WorkflowAction = "submit" | "approveKaprodi" | "approveFakultas" | "pay25" | "signLeave" | "payReturn" | "uploadReturnDocs" | "signReturn" | "requestSks" | "approveSks" | "submitKrs";
const actionRoles: Record<WorkflowAction, readonly Role[]> = {
 submit: ["mahasiswa"], approveKaprodi: ["kaprodi"], approveFakultas: ["fakultas"],
 pay25: ["mahasiswa"], signLeave: ["pimpinan_bak"], payReturn: ["mahasiswa"], uploadReturnDocs: ["mahasiswa"],
 signReturn: ["pimpinan_bak"], requestSks: ["mahasiswa"], approveSks: ["dosen_wali"], submitKrs: ["mahasiswa"],
};

export const workflowActionStatuses: Record<WorkflowAction, readonly string[]> = {
 submit: ["DRAFT", "PERLU_REVISI_TANGGUNGAN", "PERLU_PERBAIKAN_FORMULIR"],
 approveKaprodi: ["MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS"], approveFakultas: ["MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS"],
 pay25: ["MENUNGGU_PEMBAYARAN_UKT_25"], signLeave: ["MENUNGGU_TTD_PIMPINAN"],
 payReturn: ["CUTI_BERAKHIR"], uploadReturnDocs: ["PERLU_LENGKAPI_BERKAS"],
 signReturn: ["MENUNGGU_TTD_SURAT_PENGAKTIFAN"], requestSks: ["PROSES_SKS"],
 approveSks: ["MENUNGGU_REVIEW_SKS"], submitKrs: ["MENUNGGU_KRS"],
};

export function canPerformWorkflowAction(role: Role, action: WorkflowAction, status?: string) {
 return actionRoles[action].includes(role) && (status === undefined || workflowActionStatuses[action].includes(status));
}

export type WorkflowScope = { actorId: string; ownerId?: string; actorProgramStudi?: string | null; ownerProgramStudi?: string | null; actorFakultas?: string | null; ownerFakultas?: string | null; dosenWaliId?: string | null };
export function canAccessWorkflowScope(role: Role, scope: WorkflowScope) {
 if (role === "admin" || role === "pimpinan_bak") return true;
 if (role === "mahasiswa") return Boolean(scope.ownerId) && scope.actorId === scope.ownerId;
 if (role === "kaprodi") return Boolean(scope.actorProgramStudi) && scope.actorProgramStudi === scope.ownerProgramStudi;
 if (role === "fakultas") return Boolean(scope.actorFakultas) && scope.actorFakultas === scope.ownerFakultas;
 if (role === "dosen_wali") return Boolean(scope.dosenWaliId) && scope.dosenWaliId === scope.actorId;
 return false;
}

export function dashboardAction(role: Role, status: string, branchAlreadyApproved = false): WorkflowAction | null {
 if (role === "mahasiswa" && canPerformWorkflowAction(role, "pay25", status)) return "pay25";
 if (role === "mahasiswa" && canPerformWorkflowAction(role, "payReturn", status)) return "payReturn";
 if (role === "kaprodi" && canPerformWorkflowAction(role, "approveKaprodi", status) && !branchAlreadyApproved) return "approveKaprodi";
 if (role === "fakultas" && canPerformWorkflowAction(role, "approveFakultas", status) && !branchAlreadyApproved) return "approveFakultas";
 if (role === "pimpinan_bak" && canPerformWorkflowAction(role, "signLeave", status)) return "signLeave";
 if (role === "pimpinan_bak" && canPerformWorkflowAction(role, "signReturn", status)) return "signReturn";
 if (role === "dosen_wali" && canPerformWorkflowAction(role, "approveSks", status)) return "approveSks";
 return null;
}

export type AutomationSignals = { hasValidationEvent?: boolean; hasArchive?: boolean; hasActivationPdf?: boolean; hasRequiredReturnDocuments?: boolean; hasActivationDraft?: boolean };
export function hasPendingSystemAutomation(role: Role, status: string, signals: AutomationSignals) {
 if (role !== "admin") return false;
 if (status === "MENUNGGU_VALIDASI_FORMULIR") return !signals.hasValidationEvent;
 if (status === "MASA_CUTI") return !signals.hasArchive;
 if (status === "PROSES_SKS") return !signals.hasActivationPdf;
 if (status === "MENUNGGU_PEMERIKSAAN_BERKAS") return Boolean(signals.hasRequiredReturnDocuments) && !signals.hasActivationDraft;
 return false;
}

export const queueStatuses: Partial<Record<Role, readonly string[] | "all" | "owned">> = {
 mahasiswa: "owned", admin: "all", kaprodi: ["MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS"],
 fakultas: ["MENUNGGU_PERSETUJUAN_KAPRODI_FAKULTAS"],
 pimpinan_bak: ["MENUNGGU_TTD_PIMPINAN", "MENUNGGU_TTD_SURAT_PENGAKTIFAN"], dosen_wali: ["MENUNGGU_REVIEW_SKS"],
};
