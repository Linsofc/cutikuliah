import { transisi } from "@/app/lib/workflow/engine";
import type { Session } from "@/app/lib/auth/session";
export const merevisiTanggungan = (actor: Session, id: string) => transisi("reviseLiability", actor, id);
export const menguploadSuratOrangTua = (actor: Session, id: string) => transisi("submit", actor, id);
export const menyetujuiOlehKaprodi = (actor: Session, id: string, keputusan: "disetujui" | "ditolak", catatan: string) => transisi("approveKaprodi", actor, id, catatan, { decision: keputusan });
export const menyetujuiOlehFakultas = (actor: Session, id: string, keputusan: "disetujui" | "ditolak", catatan: string) => transisi("approveFakultas", actor, id, catatan, { decision: keputusan });
export const membayarUkt25 = (actor: Session, id: string) => transisi("pay25", actor, id);
export const menandatanganiPersetujuanCuti = (actor: Session, id: string) => transisi("signLeave", actor, id);
