import { transisi } from "@/app/lib/workflow/engine";
import type { Session } from "@/app/lib/auth/session";
export const membayarUktPengaktifan = (actor: Session, id: string) => transisi("payReturn", actor, id);
export const mengirimBerkasPengaktifan = (actor: Session, id: string) => transisi("uploadReturnDocs", actor, id);
export const menandatanganiSuratPengaktifan = (actor: Session, id: string) => transisi("signReturn", actor, id);
