import { jsPDF } from 'jspdf';
import { VIREEK_PDF_BRAND } from '@/lib/pdfBrand';
import { blockText, plain, type MethodologyDoc } from './markdown';

// Vector text only, Vireek brand (this is a Vireek-issued document, not tenant-branded).
const INK: [number, number, number] = [23, 23, 23];
const MUTED: [number, number, number] = [110, 110, 120];
const PAGE_W = 595.28, PAGE_H = 841.89, M = 48, W = PAGE_W - M * 2, BOTTOM = PAGE_H - 60;

// jsPDF's built-in Helvetica is WinAnsi: replace characters it cannot draw instead of printing garbage.
const safe = (s: string): string => s.replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/[\u2013\u2014]/g, '-').replace(/\u2026/g, '...').replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, '?');

export function buildMethodologyPdf(d: MethodologyDoc): jsPDF {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const footerText = safe(`${d.meta.title ?? 'Methodology'} - version ${d.meta.version ?? '?'} (${d.meta.status ?? '?'}). Not independently audited.`);
  let y = 0;
  const header = () => {
    doc.setFillColor(...VIREEK_PDF_BRAND.primary); doc.rect(0, 0, PAGE_W, 6, 'F');
    doc.setFont('helvetica', 'bold').setFontSize(11).setTextColor(...VIREEK_PDF_BRAND.primary); doc.text(VIREEK_PDF_BRAND.wordmark, M, 40);
    doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(...MUTED); doc.text(footerText, M, PAGE_H - 30, { maxWidth: W });
    y = 70;
  };
  const para = (text: string, size = 10, bold = false, color = INK, gap = 4) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size).setTextColor(...color);
    for (const line of doc.splitTextToSize(safe(text), W) as string[]) {
      if (y + size * 1.4 > BOTTOM) { doc.addPage(); header(); doc.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size).setTextColor(...color); }
      doc.text(line, M, y); y += size * 1.4;
    }
    y += gap;
  };
  header();
  for (const b of d.blocks) {
    if (b.type === 'h1') para(plain(b.inline), 20, true, INK, 8);
    else if (b.type === 'h2') { y += 6; para(plain(b.inline), 13, true, VIREEK_PDF_BRAND.primary, 4); }
    else for (const t of blockText(b)) para(t, 10, false, INK, b.type === 'p' ? 6 : 2);
  }
  doc.setProperties({ title: safe(d.meta.title ?? 'Methodology'), subject: `Version ${d.meta.version ?? ''}`, creator: 'Vireek' });
  return doc;
}
