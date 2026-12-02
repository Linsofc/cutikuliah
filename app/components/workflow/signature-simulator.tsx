"use client";
import { ActionStateForm, ActionSubmit } from "@/app/components/workflow/action-state-form";

type ServerAction = (form: FormData) => Promise<unknown>;

export function SignatureSimulator({ requestId, action, submitAction, documentTitle, description, signer, studentName, nim, requestNumber, successMessage }: { requestId: string; action: "signLeave" | "signReturn"; submitAction: ServerAction; documentTitle: string; description: string; signer: string; studentName: string; nim: string; requestNumber: string; successMessage: string }) {
 return <ActionStateForm action={submitAction} className="signature-simulation" successMessage={successMessage}>
  <input type="hidden" name="requestId" value={requestId}/><input type="hidden" name="action" value={action}/>
  <div className="signature-heading"><div><span className="eyebrow">TINJAU DOKUMEN SEBELUM TANDA TANGAN</span><h3>{documentTitle}</h3></div><span className="signature-seal">DIGITAL</span></div>
  <p className="signature-description">{description}</p>
  <dl className="signature-facts">
   <div><dt>Mahasiswa</dt><dd>{studentName}</dd></div>
   <div><dt>NIM</dt><dd>{nim}</dd></div>
   <div><dt>Nomor dokumen</dt><dd>{requestNumber}</dd></div>
   <div><dt>Penandatangan</dt><dd>{signer}</dd></div>
  </dl>
  <div className="signature-preview"><span>Persetujuan tanda tangan digital</span><strong>{signer}</strong><small>Waktu dan kode verifikasi dicatat otomatis setelah konfirmasi.</small></div>
  <label className="signature-confirm"><input type="checkbox" name="signatureConfirmed" value="yes" required/><span>Saya sudah meninjau dokumen dan menyetujui tanda tangan digital atas nama saya.</span></label>
  <ActionSubmit className="button">Tinjau dan tanda tangani digital</ActionSubmit>
 </ActionStateForm>;
}
