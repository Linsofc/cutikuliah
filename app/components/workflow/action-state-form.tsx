"use client";
import { useActionState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";

type ActionResult = { ok: boolean; message: string; fieldErrors?: Record<string, string[]> };
type ServerAction = (form: FormData) => Promise<unknown>;
function PendingFeedback() {
 const { pending } = useFormStatus();
 return pending ? <p className="notice action-pending" role="status">Menyimpan perubahan…</p> : null;
}
export function ActionSubmit({ children, className = "button" }: { children: ReactNode; className?: string }) {
 const { pending } = useFormStatus();
 return <button className={className} disabled={pending}>{pending ? "Memproses…" : children}</button>;
}
export function ActionStateForm({ action, children, className, successMessage = "Aksi berhasil disimpan." }: { action: ServerAction; children: ReactNode; className?: string; successMessage?: string }) {
 const reducer = async (_state: ActionResult | null, formData: FormData): Promise<ActionResult> => {
  try { await action(formData); return { ok: true, message: successMessage }; }
  catch (error) {
   const digest = (error as { digest?: string })?.digest;
   if (digest?.startsWith("NEXT_REDIRECT")) throw error;
   const issues = (error as { issues?: { path: (string | number)[]; message: string }[] })?.issues;
   const fieldErrors = issues?.reduce<Record<string, string[]>>((all, issue) => { const key = issue.path.join(".") || "form"; (all[key] ??= []).push(issue.message); return all; }, {});
   return { ok: false, message: error instanceof Error ? error.message : "Aksi tidak dapat diproses.", fieldErrors };
  }
 };
 const [state, formAction] = useActionState(reducer, null);
 return <form action={formAction} className={className}>
  <PendingFeedback />
  {state && <div className={state.ok ? "notice action-success" : "notice action-error"} role={state.ok ? "status" : "alert"}><p>{state.message}</p>{state.fieldErrors && <ul>{Object.entries(state.fieldErrors).flatMap(([field, errors]) => errors.map((message, index) => <li key={`${field}-${index}`}>{field}: {message}</li>))}</ul>}</div>}
  {children}
 </form>;
}
