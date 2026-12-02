"use client";
import { useEffect, useState } from "react";
import Image from "next/image";

export type DocumentItem = { id: string; jenis: string; namaFile: string; mime: string; ukuran: number; versi?: number; uploadedByName?: string; createdAt: string };
const labels: Record<string, string> = { surat_orang_tua: "Surat orang tua", ktm: "KTM", berkas_tambahan: "Berkas tambahan", ktm_sks: "KTM untuk SKS", berkas_sks: "Berkas pendukung SKS", surat_pengajuan: "Surat pengajuan", arsip_digital: "Arsip digital", surat_pengaktifan: "Surat pengaktifan" };
const sizeLabel = (size: number) => size < 1024 * 1024 ? `${Math.max(1, Math.round(size / 1024))} KB` : `${(size / 1024 / 1024).toFixed(1)} MB`;

export function DocumentViewer({ document }: { document: DocumentItem }) {
 const [open, setOpen] = useState(false);
 useEffect(() => {
  if (!open) return;
  const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
  window.addEventListener("keydown", closeOnEscape);
  return () => window.removeEventListener("keydown", closeOnEscape);
 }, [open]);
 const imageFile = document.mime.startsWith("image/");
 return <>
  <button type="button" className="button button-small" onClick={() => setOpen(true)}>Lihat</button>
  {open && <div className="document-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false); }}>
   <section className="document-dialog panel" role="dialog" aria-modal="true" aria-label={`Pratinjau ${document.namaFile}`}>
    <header className="document-dialog-head"><div><span className="eyebrow">{labels[document.jenis] ?? document.jenis}</span><h2>{document.namaFile}</h2></div><button type="button" className="button button-small" onClick={() => setOpen(false)} aria-label="Tutup pratinjau">Tutup ✕</button></header>
    {imageFile ? <Image unoptimized width={1600} height={1200} className="document-preview-image" src={`/api/files/${document.id}`} alt={`Pratinjau ${document.namaFile}`} /> : document.mime === "application/pdf" ? <iframe className="document-preview-frame" src={`/api/files/${document.id}`} title={`Pratinjau ${document.namaFile}`} /> : <p>Format ini tidak dapat dipratinjau. Silakan unduh berkas.</p>}
    <footer className="document-dialog-foot"><a className="button" href={`/api/files/${document.id}?download=1`}>Unduh berkas ↓</a></footer>
   </section>
  </div>}
 </>;
}

export function DocumentList({ documents }: { documents: DocumentItem[] }) {
 if (!documents.length) return <p className="document-empty">Belum ada dokumen.</p>;
 return <ul className="document-list">{documents.map((document) => <li key={document.id}>
  <div><b>{labels[document.jenis] ?? document.jenis}</b><span>{document.namaFile} · {sizeLabel(document.ukuran)}</span><small>{document.uploadedByName ? `Diunggah oleh ${document.uploadedByName} · ` : ""}{new Date(document.createdAt).toLocaleString("id-ID")}</small></div>
  <div className="document-actions"><DocumentViewer document={document}/><a className="button button-small" href={`/api/files/${document.id}?download=1`}>Unduh</a></div>
 </li>)}</ul>;
}
