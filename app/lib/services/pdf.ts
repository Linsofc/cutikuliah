import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/app/db/client";
import { documents, invoices, leaveRequests, processEvents, siakadRecords, students, users } from "@/app/db/schema";
import { kirimNotifikasi } from "@/app/lib/services/notifier";
import { catatProcessEvent } from "@/app/lib/services/process-events";
import { parseBiodataSnapshot } from "@/app/lib/services/submission-snapshot";

export type DigitalDocumentKind = "surat_pengajuan" | "arsip_digital" | "draft_surat_pengaktifan" | "surat_pengaktifan";
function safeText(text: string) { return text.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^\x20-\x7e]/g, "?").replace(/\s+/g, " ").trim(); }
function wrapPdfText(text: string, font: PDFFont, size: number, maxWidth: number) {
 const words = safeText(text).split(" ").filter(Boolean);
 const lines: string[] = [];
 let line = "";
 for (const word of words) {
  const candidate = line ? `${line} ${word}` : word;
  if (line && font.widthOfTextAtSize(candidate, size) > maxWidth) { lines.push(line); line = word; }
  else line = candidate;
 }
 if (line) lines.push(line);
 return lines.length ? lines : [""];
}
function centeredText(page: PDFPage, text: string, font: PDFFont, size: number, y: number, color = rgb(0.14, 0.14, 0.14)) {
 const clean = safeText(text);
 page.drawText(clean, { x: (595 - font.widthOfTextAtSize(clean, size)) / 2, y, size, font, color });
}

async function buatPdfFormal(requestId: string, kind: DigitalDocumentKind, request: typeof leaveRequests.$inferSelect, student: typeof students.$inferSelect | undefined, pdf: PDFDocument) {
 const regular = await pdf.embedFont(StandardFonts.TimesRoman);
 const bold = await pdf.embedFont(StandardFonts.TimesRomanBold);
 const mono = await pdf.embedFont(StandardFonts.Courier);
 const snapshot = parseBiodataSnapshot(request.biodataSnapshot);
 const submitted = snapshot?.submissions?.find((item) => item.attemptNo === request.attempt) ?? snapshot?.submittedForm;
 const profile = submitted?.profil ?? snapshot;
 const account = student && db.select().from(users).where(eq(users.id, student.userId)).get();
 const name = profile?.nama ?? account?.nama ?? "-";
 const nim = profile?.nim ?? student?.nim ?? "-";
 const program = profile?.programStudi ?? student?.programStudi ?? "-";
 const faculty = profile?.fakultas ?? student?.fakultas ?? "-";
 const studySemester = profile?.semester ?? student?.semesterSaatIni;
 const phone = profile?.nomorHp || "Tidak dicantumkan";
 const categoryNames: Record<string, string> = { kesehatan: "Kesehatan", ekonomi: "Ekonomi", keluarga: "Keluarga", lainnya: "Lainnya" };
 const category = categoryNames[submitted?.kategoriAlasan ?? request.kategoriAlasan] ?? "Lainnya";
 const reason = submitted?.alasan ?? request.alasan;
 const invoice = db.select().from(invoices).where(and(eq(invoices.requestId, requestId), eq(invoices.jenis, "ukt_25_persen"), eq(invoices.attemptNo, request.attempt))).get();
 const payment = db.select().from(processEvents).where(and(eq(processEvents.requestId, requestId), eq(processEvents.bpmnTask, "Membayar ukt 25%"))).orderBy(desc(processEvents.waktu)).get();
 const paymentDate = invoice?.tanggalBayar ? new Date(invoice.tanggalBayar) : new Date();
 const paymentMethod = payment?.catatan?.replace("Simulasi pembayaran dikonfirmasi melalui ", "").replace(/\.$/, "") || "Tercatat pada Sistem Cuti";
 const attachment = db.select().from(documents).where(and(eq(documents.requestId, requestId), eq(documents.jenis, "surat_orang_tua"))).orderBy(desc(documents.versi)).get();
 const isRequest = kind === "surat_pengajuan";
 const isArchive = kind === "arsip_digital";
 const isDraft = kind === "draft_surat_pengaktifan";
 const isActivation = kind === "surat_pengaktifan";
 const isSigned = isArchive || isActivation;
 const signer = isArchive ? request.ttdCutiNama : isActivation ? request.ttdAktifNama : null;
 const signatureTime = isArchive ? request.ttdCutiWaktu : isActivation ? request.ttdAktifWaktu : null;
 const signatureHash = isArchive ? request.ttdCutiHash : isActivation ? request.ttdAktifHash : null;
 const siakad = student ? db.select().from(siakadRecords).where(eq(siakadRecords.studentId, student.id)).get() : undefined;
 const issuedAt = isRequest && invoice?.tanggalBayar ? new Date(invoice.tanggalBayar) : isArchive && request.ttdCutiWaktu ? new Date(request.ttdCutiWaktu) : isActivation && request.ttdAktifWaktu ? new Date(request.ttdAktifWaktu) : new Date();
 const documentNumber = isRequest ? `CUTI/REG/${request.attempt}/${requestId.slice(0, 8).toUpperCase()}` : request.nomorSurat ?? `CUTI/${issuedAt.getFullYear()}/${requestId.slice(0, 8).toUpperCase()}`;
 const titles: Record<DigitalDocumentKind, string> = {
  surat_pengajuan: "SURAT PENGAJUAN CUTI AKADEMIK",
  arsip_digital: "ARSIP DIGITAL PENGAJUAN CUTI AKADEMIK",
  draft_surat_pengaktifan: "DRAFT SURAT PENGAKTIFAN KEMBALI",
  surat_pengaktifan: "SURAT PENGAKTIFAN KEMBALI MAHASISWA",
 };
 const subtitles: Record<DigitalDocumentKind, string> = {
  surat_pengajuan: "BUKTI PENGAJUAN TERCATAT",
  arsip_digital: "SALINAN DIGITAL DOKUMEN YANG TELAH DISETUJUI",
  draft_surat_pengaktifan: "DRAFT - BELUM DITANDATANGANI",
  surat_pengaktifan: "DOKUMEN FINAL - DITANDATANGANI DIGITAL",
 };

 const ink = rgb(0.14, 0.14, 0.14);
 const muted = rgb(0.39, 0.38, 0.34);
 const paper = rgb(1, 0.99, 0.96);
 const yellow = rgb(1, 0.92, 0.23);
 const light = rgb(0.99, 0.98, 0.93);
 const left = 54;
 const width = 595 - left * 2;
 let pageNo = 1;
 let page = pdf.addPage([595, 842]);
 let y = 0;

 const verificationCode = signatureHash ?? requestId;
 const drawFooter = (target: PDFPage, number: number) => {
  target.drawLine({ start: { x: left, y: 48 }, end: { x: 595 - left, y: 48 }, thickness: 0.8, color: ink });
  target.drawText(`SISTEM CUTI AKADEMIK  |  KODE VERIFIKASI ${safeText(verificationCode).toUpperCase()}`, { x: left, y: 33, size: 7, font: mono, color: muted });
  target.drawText(`Halaman ${number}`, { x: 595 - left - 50, y: 33, size: 8, font: regular, color: muted });
 };
 const drawHeader = (target: PDFPage, continued: boolean) => {
  target.drawRectangle({ x: left, y: 789, width: width, height: 34, color: yellow, borderColor: ink, borderWidth: 1.1 });
  target.drawText("UNIVERSITAS", { x: left + 10, y: 807, size: 9, font: bold, color: ink });
  target.drawText("LAYANAN ADMINISTRASI AKADEMIK", { x: left + 10, y: 795, size: 7, font: regular, color: ink });
  target.drawText(continued ? `${subtitles[kind]} - LANJUTAN` : subtitles[kind], { x: 595 - left - bold.widthOfTextAtSize(continued ? `${subtitles[kind]} - LANJUTAN` : subtitles[kind], 7), y: 802, size: 7, font: bold, color: ink });
  target.drawLine({ start: { x: left, y: 779 }, end: { x: 595 - left, y: 779 }, thickness: 1.8, color: ink });
 };
 const newPage = () => {
  drawFooter(page, pageNo);
  page = pdf.addPage([595, 842]);
  pageNo++;
  drawHeader(page, true);
  y = 760;
 };
 const ensureSpace = (height: number) => { if (y - height < 70) newPage(); };
 const drawParagraph = (text: string, options: { font?: PDFFont; size?: number; lineHeight?: number; indent?: number; gap?: number } = {}) => {
  const font = options.font ?? regular;
  const size = options.size ?? 10;
  const lineHeight = options.lineHeight ?? 15;
  const indent = options.indent ?? 0;
  const lines = wrapPdfText(text, font, size, width - indent);
  for (const line of lines) {
   ensureSpace(lineHeight);
   page.drawText(line, { x: left + indent, y: y - size, size, font, color: ink });
   y -= lineHeight;
  }
  y -= options.gap ?? 7;
 };
 drawHeader(page, false);
 y = 760;
 centeredText(page, titles[kind], bold, kind === "arsip_digital" ? 13 : 14, y - 4, ink);
 y -= 21;
 centeredText(page, subtitles[kind], regular, 8, y - 2, muted);
 y -= 24;
 page.drawLine({ start: { x: left + 105, y }, end: { x: 595 - left - 105, y }, thickness: 1, color: ink });
 y -= 22;
 const dateText = issuedAt.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
 page.drawText(`${isRequest ? "Nomor registrasi" : "Nomor dokumen"}: ${documentNumber}`, { x: left, y, size: 9, font: bold, color: ink });
 const dateLabel = `Tanggal: ${safeText(dateText)}`;
 page.drawText(dateLabel, { x: 595 - left - regular.widthOfTextAtSize(dateLabel, 9), y, size: 9, font: regular, color: ink });
 y -= 28;
 if (isRequest) {
  drawParagraph("Yth. Pimpinan Biro Administrasi Akademik (BAK)", { font: bold, size: 10, lineHeight: 15, gap: 1 });
  drawParagraph("di tempat", { size: 10, lineHeight: 15, gap: 10 });
  drawParagraph("Dengan hormat,", { size: 10, lineHeight: 15, gap: 8 });
  drawParagraph("Berikut adalah data pemohon yang tercatat pada pengajuan cuti akademik:", { size: 10, lineHeight: 15, gap: 7 });
 } else if (isArchive) {
  drawParagraph("KETERANGAN ARSIP", { font: bold, size: 9, lineHeight: 14, gap: 2 });
  drawParagraph("Arsip ini adalah salinan elektronik dari permohonan cuti akademik yang telah disetujui. Data dan jejak pengesahan di bawah merupakan bagian dari rekam administrasi pengajuan.", { size: 10, lineHeight: 15, gap: 8 });
 } else if (isDraft) {
  drawParagraph("DRAFT UNTUK PENINJAUAN", { font: bold, size: 10, lineHeight: 15, gap: 1 });
  drawParagraph("Rancangan surat ini diterbitkan setelah berkas pengaktifan dinyatakan lengkap. Surat belum berlaku sebagai dokumen final sebelum ditandatangani secara digital oleh Pimpinan BAK.", { size: 10, lineHeight: 15, gap: 8 });
 } else {
  drawParagraph("Dengan ini diterangkan bahwa mahasiswa berikut telah menyelesaikan pemeriksaan berkas pengaktifan kembali:", { size: 10, lineHeight: 15, gap: 8 });
 }

 const rows: [string, string][] = [
  ["Nama", name], ["Nomor Induk Mahasiswa", nim], ["Program studi", program], ["Fakultas", faculty],
  ["Semester saat pengajuan", studySemester ? String(studySemester) : "-"], ["Nomor telepon", phone],
  ["Semester yang diajukan", String(submitted?.semesterCuti ?? request.semesterCuti)],
  ["Lama cuti", `${submitted?.lamaCuti ?? request.lamaCuti} semester`], ["Kategori alasan", category],
 ];
 if (isDraft || isActivation) rows.push(["Status akademik di Siakad", siakad?.statusAkademik === "aktif" ? "Aktif" : "Belum aktif"]);
 for (let index = 0; index < rows.length; index++) {
  const [label, value] = rows[index]!;
  const valueLines = wrapPdfText(value, regular, 9, width - 171);
  const height = Math.max(23, valueLines.length * 12 + 9);
  ensureSpace(height + 2);
  page.drawRectangle({ x: left, y: y - height, width, height, color: index % 2 === 0 ? light : paper, borderColor: rgb(0.76, 0.74, 0.68), borderWidth: 0.55 });
  page.drawText(label, { x: left + 8, y: y - 15, size: 8.5, font: bold, color: muted });
  valueLines.forEach((line, lineIndex) => page.drawText(line, { x: left + 174, y: y - 15 - lineIndex * 12, size: 9, font: regular, color: ink }));
  y -= height + 2;
 }
 y -= 11;
 if (isRequest) {
  drawParagraph("Dengan ini saya mengajukan cuti akademik untuk semester dan durasi sebagaimana tercantum di atas. Pengajuan ini disampaikan untuk ditinjau dan diproses sesuai ketentuan akademik yang berlaku.", { size: 10, lineHeight: 15, gap: 6 });
  drawParagraph("Alasan pengajuan:", { font: bold, size: 9, lineHeight: 13, gap: 4 });
  const reasonLines = wrapPdfText(reason, regular, 9.5, width - 28);
  const reasonHeight = Math.max(38, reasonLines.length * 13 + 18);
  ensureSpace(reasonHeight + 5);
  page.drawRectangle({ x: left, y: y - reasonHeight, width, height: reasonHeight, color: light, borderColor: ink, borderWidth: 0.9 });
  reasonLines.forEach((line, lineIndex) => page.drawText(line, { x: left + 12, y: y - 15 - lineIndex * 13, size: 9.5, font: regular, color: ink }));
  y -= reasonHeight + 13;
  drawParagraph("Sebagai kelengkapan, surat orang tua telah disertakan pada formulir pengajuan.", { size: 9, lineHeight: 13, gap: 5 });
  if (attachment) drawParagraph(`Lampiran: ${attachment.namaFile}`, { size: 8.5, lineHeight: 12, gap: 5 });
  if (invoice) drawParagraph(`Pembayaran UKT 25%: Rp${new Intl.NumberFormat("id-ID").format(invoice.nominal)} - ${invoice.status === "dibayar" ? `dibayar pada ${safeText(paymentDate.toLocaleDateString("id-ID"))} melalui ${safeText(paymentMethod)}` : "tagihan tercatat"}.`, { size: 8.5, lineHeight: 12, gap: 7 });
  drawParagraph("Demikian surat pengajuan ini saya sampaikan. Atas perhatian dan proses yang diberikan, saya ucapkan terima kasih.", { size: 10, lineHeight: 15, gap: 13 });
  ensureSpace(72);
  page.drawText("Hormat saya,", { x: 595 - left - 145, y: y - 10, size: 9, font: regular, color: ink });
  page.drawText("Pemohon cuti akademik", { x: 595 - left - 145, y: y - 25, size: 8, font: regular, color: muted });
  page.drawText(safeText(name), { x: 595 - left - 145, y: y - 58, size: 10, font: bold, color: ink });
  page.drawLine({ start: { x: 595 - left - 145, y: y - 62 }, end: { x: 595 - left, y: y - 62 }, thickness: 0.7, color: ink });
  y -= 81;
  drawParagraph("Dokumen pengajuan elektronik. Persetujuan final mengikuti proses review dan tanda tangan Pimpinan BAK.", { size: 8, lineHeight: 12, gap: 0 });
 } else if (isArchive) {
  drawParagraph(`Permohonan tersebut telah memperoleh persetujuan Pimpinan BAK pada ${signatureTime ? safeText(new Date(signatureTime).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })) : "tanggal yang tercatat pada pengesahan"}. Arsip ini memuat ringkasan data pengajuan dan identitas pengesahan digital untuk keperluan administrasi dan verifikasi.`, { size: 10, lineHeight: 15, gap: 10 });
 } else if (isDraft) {
  drawParagraph(`Berdasarkan pemeriksaan berkas pada ${safeText(issuedAt.toLocaleDateString("id-ID"))}, berkas pengaktifan kembali dinyatakan lengkap. Status akademik mahasiswa telah diperbarui menjadi ${siakad?.statusAkademik === "aktif" ? "AKTIF" : "BELUM AKTIF"} pada Siakad.`, { size: 10, lineHeight: 15, gap: 10 });
  drawParagraph("Rancangan ini menunggu peninjauan dan tanda tangan digital Pimpinan BAK. Jangan digunakan sebagai surat final sebelum proses tersebut selesai.", { size: 9, lineHeight: 14, gap: 10 });
 } else {
  drawParagraph(`Berdasarkan pemeriksaan berkas, mahasiswa tersebut telah memenuhi kelengkapan untuk pengaktifan kembali. Status akademik di Siakad: ${siakad?.statusAkademik === "aktif" ? "AKTIF" : "BELUM AKTIF"}.`, { size: 10, lineHeight: 15, gap: 8 });
  drawParagraph("Sehubungan dengan hal tersebut, yang bersangkutan dinyatakan dapat melanjutkan kegiatan akademik sesuai ketentuan universitas. Surat ini diterbitkan sebagai bukti administrasi pengaktifan kembali.", { size: 10, lineHeight: 15, gap: 8 });
  drawParagraph("Demikian surat ini dibuat agar dapat dipergunakan sebagaimana mestinya.", { size: 10, lineHeight: 15, gap: 12 });
 }
 if (isSigned && signer && signatureTime && signatureHash) {
  ensureSpace(96);
  page.drawRectangle({ x: left, y: y - 83, width, height: 83, color: light, borderColor: ink, borderWidth: 1 });
  page.drawRectangle({ x: left, y: y - 22, width, height: 22, color: yellow, borderColor: ink, borderWidth: 0.5 });
  page.drawText("PENGESAHAN ELEKTRONIK", { x: left + 9, y: y - 15, size: 8, font: bold, color: ink });
  page.drawText(`Penandatangan: ${safeText(signer)}`, { x: left + 10, y: y - 39, size: 9, font: bold, color: ink });
  page.drawText(`Waktu: ${safeText(new Date(signatureTime).toLocaleString("id-ID"))}`, { x: left + 10, y: y - 54, size: 8, font: regular, color: ink });
  page.drawText(`Kode verifikasi: ${safeText(signatureHash)}`, { x: left + 10, y: y - 69, size: 7.5, font: mono, color: muted });
  y -= 98;
 } else if (isDraft) {
  ensureSpace(62);
  page.drawRectangle({ x: left, y: y - 52, width, height: 52, color: paper, borderColor: muted, borderWidth: 1, borderDashArray: [4, 3] });
  page.drawText("TANDA TANGAN DIGITAL BELUM DIBUBUHKAN", { x: left + 12, y: y - 20, size: 8.5, font: bold, color: muted });
  page.drawText("Menunggu persetujuan dan pengesahan Pimpinan BAK.", { x: left + 12, y: y - 36, size: 8, font: regular, color: muted });
  y -= 67;
 }
 ensureSpace(35);
 const notice = isRequest ? "BUKTI PENGAJUAN ELEKTRONIK - BELUM MERUPAKAN PERSETUJUAN CUTI." : isDraft ? "DRAFT - TIDAK BERLAKU SEBAGAI SURAT FINAL." : isArchive ? "ARSIP DIGITAL PENGAJUAN CUTI YANG TELAH DISETUJUI." : "SURAT FINAL PENGAKTIFAN KEMBALI - KODE VERIFIKASI TERCANTUM DI ATAS.";
 page.drawRectangle({ x: left, y: y - 30, width, height: 30, color: yellow, borderColor: ink, borderWidth: 0.8 });
 page.drawText(safeText(notice), { x: left + 9, y: y - 19, size: 7.5, font: bold, color: ink });
 drawFooter(page, pageNo);
 return await pdf.save();
}
export async function buatPdfRequest(requestId: string, kind: DigitalDocumentKind) {
 const request = db.select().from(leaveRequests).where(eq(leaveRequests.id, requestId)).get();
 if (!request) throw new Error("Pengajuan tidak ditemukan untuk membuat PDF.");
 const student = db.select().from(students).where(eq(students.id, request.studentId)).get();
 const pdf = await PDFDocument.create();
 return { bytes: await buatPdfFormal(requestId, kind, request, student, pdf), request, student };
}

export async function arsipkanDokumen(requestId: string, kind: DigitalDocumentKind) {
 const { bytes, request, student } = await buatPdfRequest(requestId, kind);
 if (!student) throw new Error("Data mahasiswa untuk dokumen tidak ditemukan.");
 if (kind === "arsip_digital" && !request.ttdCutiHash) throw new Error("Arsip cuti hanya dapat dibuat setelah tanda tangan Pimpinan BAK.");
 if (kind === "surat_pengaktifan" && !request.ttdAktifHash) throw new Error("Surat pengaktifan hanya dapat dibuat setelah ditandatangani.");
 if (kind === "draft_surat_pengaktifan" && request.ttdAktifHash) throw new Error("Draft hanya boleh dibuat sebelum tanda tangan pengaktifan.");
 const task = kind === "surat_pengajuan" ? "Surat Pengajuan diterbitkan" : kind === "arsip_digital" ? "Mengarsip formulir menjadi arsip digital" : kind === "draft_surat_pengaktifan" ? "Menerbitkan Draft Surat Pengaktifan Digital" : "Mengirim Surat Pengaktifan Digital (PDF)";
 const bpmnFile = kind === "surat_pengajuan" ? "Proses_Pengisian_Formulir.bpmn" : "Proses_Utama.bpmn";
 const completionNote = `${kind === "surat_pengajuan" ? `Percobaan ${request.attempt}. ` : ""}PDF tersedia. Kode verifikasi ${kind === "surat_pengaktifan" ? request.ttdAktifHash : kind === "draft_surat_pengaktifan" ? request.id : request.ttdCutiHash ?? request.id}.`;
 const ensureCompletionEvent = () => {
  if (kind !== "draft_surat_pengaktifan" && !db.select().from(processEvents).where(and(eq(processEvents.requestId, requestId), eq(processEvents.bpmnTask, task), eq(processEvents.catatan, completionNote))).get()) catatProcessEvent({ requestId, bpmnFile, bpmnTask: task, aktor: "Sistem Cuti", dariStatus: request.status, keStatus: request.status, catatan: completionNote });
  if (kind === "surat_pengaktifan") {
   const notificationTask = "Mengirim Notifikasi";
   if (!db.select().from(processEvents).where(and(eq(processEvents.requestId, requestId), eq(processEvents.bpmnTask, notificationTask))).get()) catatProcessEvent({ requestId, bpmnFile, bpmnTask: notificationTask, aktor: "Sistem Cuti", dariStatus: request.status, keStatus: request.status, catatan: "Surat pengaktifan tersedia untuk mahasiswa." });
   kirimNotifikasi(student.userId, "Surat pengaktifan tersedia", "Surat pengaktifan kembali telah ditandatangani dan dapat diunduh. Tagihan UKT aktif kembali tersedia sebagai langkah awal persetujuan SKS.", `/dashboard?requestId=${requestId}#request-${requestId}`);
  }
 };
 const documentVersion = kind === "surat_pengajuan" ? request.attempt : 1;
 const existing = db.select().from(documents).where(and(eq(documents.requestId, requestId), eq(documents.jenis, kind), eq(documents.versi, documentVersion))).get();
 if (existing) { db.transaction(ensureCompletionEvent); return existing; }
 const directory = path.join(process.cwd(), "storage");
 await fs.mkdir(directory, { recursive: true });
 const name = `${randomUUID()}.pdf`;
 const filePath = path.join(directory, name);
 const id = randomUUID();
 const prefix = kind === "surat_pengajuan" ? "surat-pengajuan" : kind === "arsip_digital" ? "arsip-cuti" : kind === "draft_surat_pengaktifan" ? "draft-surat-pengaktifan" : "surat-pengaktifan";
 const displayName = `${prefix}-${student.nim}.pdf`;
 let inserted = false;
 try {
  await fs.writeFile(filePath, bytes, { flag: "wx" });
  db.transaction(() => {
   const latest = db.select().from(documents).where(and(eq(documents.requestId, requestId), eq(documents.jenis, kind), eq(documents.versi, documentVersion))).get();
   if (!latest) {
    db.insert(documents).values({ id, requestId, jenis: kind, versi: documentVersion, namaFile: displayName, path: name, mime: "application/pdf", ukuran: bytes.byteLength, uploadedBy: student.userId }).run();
    inserted = true;
   }
   ensureCompletionEvent();
  });
 } catch (error) { await fs.rm(filePath, { force: true }); throw error; }
 if (!inserted) await fs.rm(filePath, { force: true });
 return db.select().from(documents).where(and(eq(documents.requestId, requestId), eq(documents.jenis, kind), eq(documents.versi, documentVersion))).get()!;
}
