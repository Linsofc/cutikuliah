import { transisi } from "@/app/lib/workflow/engine";
import type { Session } from "@/app/lib/auth/session";
export const mengajukanPersetujuanSks = (actor: Session, id: string) => transisi("requestSks", actor, id);
export const menyetujuiNominalSks = (actor: Session, id: string, nominal: number, alasan: string) => transisi("approveSks", actor, id, alasan, { nominalSks: nominal });
export const mengisiKrs = (actor: Session, id: string, mataKuliah: string[]) => transisi("submitKrs", actor, id, "Mahasiswa mengisi KRS.", { courseIds: mataKuliah });
