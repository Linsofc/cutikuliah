"use client";
import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
type Course = { id: string; kode: string; nama: string; sks: number };
function Submit({ disabled }: { disabled: boolean }) { const { pending } = useFormStatus(); return <button className="button button-small" disabled={disabled || pending}>{pending ? "Mengirim…" : "Kirim KRS"}</button>; }
export function KrsPicker({ requestId, courses, limit, action }: { requestId: string; courses: Course[]; limit: number; action: (form: FormData) => Promise<void> }) {
 const [selected, setSelected] = useState<string[]>([]);
 const [result, submitAction] = useActionState(async (_: { ok: boolean; message: string } | null, form: FormData) => {
  try { await action(form); return { ok: true, message: "KRS berhasil dikirim." }; }
  catch (error) { return { ok: false, message: error instanceof Error ? error.message : "KRS tidak dapat dikirim." }; }
 }, null);
 const total = courses.filter((course) => selected.includes(course.id)).reduce((sum, course) => sum + course.sks, 0);
 return <form action={submitAction} className="stack krs-picker"><input type="hidden" name="requestId" value={requestId}/>
  {result && <p className={result.ok ? "notice action-success" : "notice action-error"} role={result.ok ? "status" : "alert"}>{result.message}</p>}
  <fieldset><legend>Mata kuliah · {total} dari {limit} SKS</legend>{courses.map((course) => <label className="course-choice" key={course.id}><input type="checkbox" name="courseIds" value={course.id} checked={selected.includes(course.id)} onChange={(event) => setSelected((rows) => event.target.checked ? [...rows, course.id] : rows.filter((id) => id !== course.id))}/><span><b>{course.kode} · {course.nama}</b><small>{course.sks} SKS</small></span></label>)}</fieldset>
  <Submit disabled={total !== limit}/>{total !== limit && <small>Pilih mata kuliah hingga total tepat {limit} SKS.</small>}
 </form>;
}
