"use client";
import { ActionStateForm, ActionSubmit } from "@/app/components/workflow/action-state-form";

type InvoiceInfo = { id: string; title: string; nominal: number; attempt: number; issuedAt: string };
type ServerAction = (form: FormData) => Promise<unknown>;

export function PaymentSimulator({ invoice, studentName, nim, requestId, action, submitAction, successMessage }: { invoice: InvoiceInfo; studentName: string; nim: string; requestId: string; action: "pay25" | "payReturn"; submitAction: ServerAction; successMessage: string }) {
 return <ActionStateForm action={submitAction} className="payment-simulation" successMessage={successMessage}>
  <input type="hidden" name="requestId" value={requestId}/><input type="hidden" name="action" value={action}/>
  <div className="payment-heading"><div><span className="eyebrow">TAGIHAN RESMI SISTEM CUTI</span><h3>{invoice.title}</h3></div><span className="payment-open-label">Belum dibayar</span></div>
  <div className="payment-amount"><span>Total tagihan</span><strong>Rp{new Intl.NumberFormat("id-ID").format(invoice.nominal)}</strong><small>Tagihan percobaan ke-{invoice.attempt}</small></div>
  <dl className="payment-facts">
   <div><dt>Nomor tagihan</dt><dd>UCT-{invoice.id.slice(0, 8).toUpperCase()}</dd></div>
   <div><dt>Tanggal diterbitkan</dt><dd>{invoice.issuedAt}</dd></div>
   <div><dt>Nama mahasiswa</dt><dd>{studentName}</dd></div>
   <div><dt>NIM</dt><dd>{nim}</dd></div>
  </dl>
  <fieldset className="payment-methods"><legend>Pilih metode pembayaran simulasi</legend>
   <label><input type="radio" name="paymentMethod" value="va_bni" defaultChecked required/><span><b>Virtual Account BNI</b><small>Konfirmasi otomatis pada simulasi</small></span></label>
   <label><input type="radio" name="paymentMethod" value="va_bri"/><span><b>Virtual Account BRI</b><small>Konfirmasi otomatis pada simulasi</small></span></label>
   <label><input type="radio" name="paymentMethod" value="qris"/><span><b>QRIS</b><small>Konfirmasi otomatis pada simulasi</small></span></label>
   <label><input type="radio" name="paymentMethod" value="transfer"/><span><b>Transfer bank</b><small>Konfirmasi otomatis pada simulasi</small></span></label>
  </fieldset>
  <label className="payment-confirm"><input type="checkbox" name="paymentConfirmed" value="yes" required/><span>Saya menyetujui pembayaran simulasi sebesar <b>Rp{new Intl.NumberFormat("id-ID").format(invoice.nominal)}</b>.</span></label>
  <div className="payment-footer"><p>Mode demo: sistem mencatat pembayaran dan metode yang dipilih tanpa transaksi bank sungguhan.</p><ActionSubmit className="button">Konfirmasi dan bayar</ActionSubmit></div>
 </ActionStateForm>;
}

export function PaidInvoice({ title, nominal, paidAt, method }: { title: string; nominal: number; paidAt: string; method?: string }) {
 return <section className="paid-invoice panel"><div className="paid-invoice-mark" aria-hidden="true">✓</div><div><span className="eyebrow">PEMBAYARAN TERCATAT</span><h3>{title}</h3><p>Rp{new Intl.NumberFormat("id-ID").format(nominal)}{method ? ` · ${method}` : ""}</p><small>{paidAt}</small></div><span className="payment-open-label is-paid">Lunas</span></section>;
}
