import type { SimulatedAttestationView } from './attestation';

function asciiBytes(text: string): Uint8Array {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i += 1) {
    out[i] = text.charCodeAt(i) & 0xff;
  }
  return out;
}

/**
 * Wraps raw JPEG bytes into a standards-compliant single-page A4 PDF 1.4 document.
 * Computes exact byte offsets for the xref table so any PDF reader opens it cleanly.
 */
export function wrapJpegBytesInPdf(
  jpegBytes: Uint8Array,
  pixelWidth: number,
  pixelHeight: number
): Uint8Array {
  // A4 portrait dimensions in PostScript points (72 dpi): 595 x 842
  const pageW = 595;
  const pageH = 842;

  const contentStream = `q\n${pageW} 0 0 ${pageH} 0 0 cm\n/Im0 Do\nQ\n`;
  const contentBytes = asciiBytes(contentStream);

  const obj1 = asciiBytes('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  const obj2 = asciiBytes('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');
  const obj3 = asciiBytes(
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`
  );
  const obj4Head = asciiBytes(
    `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${pixelWidth} /Height ${pixelHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`
  );
  const obj4Tail = asciiBytes('\nendstream\nendobj\n');
  const obj5 = asciiBytes(
    `5 0 obj\n<< /Length ${contentBytes.length} >>\nstream\n${contentStream}endstream\nendobj\n`
  );

  const header = asciiBytes('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');

  const offsets: number[] = [0];
  let cursor = header.length;

  const parts: Uint8Array[] = [header];
  const pushPart = (chunk: Uint8Array) => {
    parts.push(chunk);
    cursor += chunk.length;
  };

  offsets.push(cursor);
  pushPart(obj1);

  offsets.push(cursor);
  pushPart(obj2);

  offsets.push(cursor);
  pushPart(obj3);

  offsets.push(cursor);
  pushPart(obj4Head);
  pushPart(jpegBytes);
  pushPart(obj4Tail);

  offsets.push(cursor);
  pushPart(obj5);

  const xrefStart = cursor;
  const xrefLines = [
    'xref\n',
    `0 ${offsets.length}\n`,
    '0000000000 65535 f \n',
    ...offsets.slice(1).map((off) => `${String(off).padStart(10, '0')} 00000 n \n`),
  ];
  pushPart(asciiBytes(xrefLines.join('')));

  const trailer = asciiBytes(
    `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`
  );
  pushPart(trailer);

  const totalLength = parts.reduce((sum, p) => sum + p.length, 0);
  const pdf = new Uint8Array(totalLength);
  let pos = 0;
  for (const p of parts) {
    pdf.set(p, pos);
    pos += p.length;
  }
  return pdf;
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
): number {
  const words = text.split(/\s+/);
  let line = '';
  let curY = y;
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (ctx.measureText(candidate).width > maxWidth && line) {
      ctx.fillText(line, x, curY);
      line = word;
      curY += lineHeight;
    } else {
      line = candidate;
    }
  }
  if (line) {
    ctx.fillText(line, x, curY);
    curY += lineHeight;
  }
  return curY;
}

/**
 * Renders a crisp A4 Attestation de Vérification document onto an offscreen canvas
 * and exports it as a downloadable PDF Blob.
 */
export async function generateAttestationPdfBlob(params: {
  attestation: SimulatedAttestationView;
  filename: string;
  formattedTargetAmount: string | null;
}): Promise<Blob> {
  const { attestation, filename, formattedTargetAmount } = params;
  const width = 1240;
  const height = 1754;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable');
  }

  // White paper background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // Outer double institutional border
  ctx.strokeStyle = '#065F46';
  ctx.lineWidth = 4;
  ctx.strokeRect(48, 48, width - 96, height - 96);
  ctx.strokeStyle = '#B7AFA0';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(60, 60, width - 120, height - 120);

  // Subtle simulation top ribbon
  ctx.fillStyle = '#FEF3C7';
  ctx.fillRect(72, 72, width - 144, 44);
  ctx.fillStyle = '#78350F';
  ctx.font = 'bold 18px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(
    'DOCUMENT DE DÉMONSTRATION — SIMULATION (NON OFFICIEL)',
    width / 2,
    100
  );

  // Bilingual letterhead
  ctx.textAlign = 'left';
  ctx.fillStyle = '#065F46';
  ctx.font = 'bold 22px serif';
  ctx.fillText('PLATEFORME HUMANITAIRE SADAQATI', 92, 168);
  ctx.fillStyle = '#57534E';
  ctx.font = '18px sans-serif';
  ctx.fillText('Comité Indépendant de Vérification', 92, 196);
  ctx.fillText('Alger · Algérie', 92, 222);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#065F46';
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText('منصة صدقتي للعمل الإنساني', width - 92, 168);
  ctx.fillStyle = '#57534E';
  ctx.font = '18px sans-serif';
  ctx.fillText('اللجنة المستقلة للتحقق والحوكمة', width - 92, 196);

  // Header divider
  ctx.strokeStyle = '#065F46';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(92, 248);
  ctx.lineTo(width - 92, 248);
  ctx.stroke();

  // Reference and date line
  ctx.textAlign = 'left';
  ctx.fillStyle = '#1C1917';
  ctx.font = 'bold 19px monospace';
  ctx.fillText(`Réf. : ${attestation.formalRef}`, 92, 290);
  ctx.textAlign = 'right';
  ctx.font = '19px sans-serif';
  ctx.fillText(`Alger, le ${attestation.issuedDate}`, width - 92, 290);

  // Main title
  ctx.textAlign = 'center';
  ctx.fillStyle = '#065F46';
  ctx.font = 'bold 42px serif';
  ctx.fillText(attestation.certificateTitle, width / 2, 376);
  ctx.font = 'bold 26px sans-serif';
  ctx.fillStyle = '#1C1917';
  ctx.fillText(attestation.arabicTitle, width / 2, 418);

  // Underline rule under title
  ctx.strokeStyle = '#D6CEBE';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(320, 440);
  ctx.lineTo(width - 320, 440);
  ctx.stroke();

  // Kind subtitle
  ctx.fillStyle = '#065F46';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText(attestation.documentKindTitle, width / 2, 488);

  // Statement prose
  ctx.textAlign = 'left';
  ctx.fillStyle = '#292524';
  ctx.font = '22px serif';
  let curY = wrapCanvasText(ctx, attestation.statement, 96, 550, width - 192, 34);

  // Metadata Box
  curY += 26;
  const boxTop = curY;
  const rows: Array<[string, string]> = [
    ['Code du dossier / Case Code', attestation.caseCode],
    ['Fichier justificatif', filename],
    ['Wilaya / Pays', `${attestation.wilaya} · ${attestation.country}`],
    ['Organisme / Comité', attestation.organizerName],
    ...(formattedTargetAmount ? [['Montant objectif', formattedTargetAmount] as [string, string]] : []),
    ...(attestation.integrityScore !== null
      ? [['Score d’intégrité automatique', `${attestation.integrityScore}/100`] as [string, string]]
      : []),
    ['Empreinte de contrôle', attestation.verificationFingerprint],
  ];

  const rowH = 50;
  const boxH = rows.length * rowH + 24;
  ctx.fillStyle = '#FBF9F5';
  ctx.fillRect(96, boxTop, width - 192, boxH);
  ctx.strokeStyle = '#D6CEBE';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(96, boxTop, width - 192, boxH);

  rows.forEach(([k, v], idx) => {
    const ry = boxTop + 44 + idx * rowH;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#57534E';
    ctx.font = '19px sans-serif';
    ctx.fillText(k, 120, ry);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#1C1917';
    ctx.font = 'bold 19px monospace';
    ctx.fillText(v, width - 120, ry);
    if (idx < rows.length - 1) {
      ctx.strokeStyle = '#E7E2D8';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(120, ry + 16);
      ctx.lineTo(width - 120, ry + 16);
      ctx.stroke();
    }
  });

  curY = boxTop + boxH + 46;

  // Checklist
  ctx.textAlign = 'left';
  ctx.fillStyle = '#065F46';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('Contrôles effectués :', 96, curY);
  curY += 34;
  ctx.fillStyle = '#292524';
  ctx.font = '19px sans-serif';
  for (const item of attestation.checklist) {
    ctx.fillStyle = '#065F46';
    ctx.fillText('✓', 102, curY);
    ctx.fillStyle = '#292524';
    ctx.fillText(item, 132, curY);
    curY += 32;
  }

  curY += 16;
  ctx.fillStyle = '#44403C';
  ctx.font = 'italic 20px serif';
  wrapCanvasText(ctx, attestation.closingClause, 96, curY, width - 192, 30);

  // Bottom signature & circular stamp
  const stampX = width - 250;
  const stampY = height - 260;

  ctx.save();
  ctx.translate(stampX, stampY);
  ctx.rotate(-0.12);
  ctx.strokeStyle = '#065F46';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, 88, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(0, 0, 74, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#065F46';
  ctx.textAlign = 'center';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText('SADAQATI · VÉRIFICATION', 0, -26);
  ctx.font = 'bold 20px monospace';
  ctx.fillText('VÉRIFIÉ', 0, 4);
  ctx.font = 'bold 13px monospace';
  ctx.fillText('SPECIMEN SIMULÉ', 0, 28);
  ctx.font = '12px monospace';
  ctx.fillText(attestation.issuedDate, 0, 48);
  ctx.restore();

  // Signature block label
  ctx.textAlign = 'left';
  ctx.fillStyle = '#1C1917';
  ctx.font = 'bold 19px sans-serif';
  ctx.fillText('Pour le Comité de Vérification', width - 460, height - 360);
  ctx.fillStyle = '#57534E';
  ctx.font = '17px sans-serif';
  ctx.fillText('Direction de la Conformité · صدقتي', width - 460, height - 332);

  // Left verification footer box
  ctx.fillStyle = '#57534E';
  ctx.font = '16px monospace';
  ctx.fillText(`ID: ${attestation.referenceCode}`, 96, height - 220);
  ctx.fillText(`HASH: ${attestation.verificationFingerprint}`, 96, height - 192);
  ctx.fillText('MODE SIMULATION — DOCUMENT ILLUSTRATIF', 96, height - 164);

  const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
  const base64 = dataUrl.split(',')[1] || '';
  const binary = atob(base64);
  const jpegBytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    jpegBytes[i] = binary.charCodeAt(i);
  }

  const pdfBytes = wrapJpegBytesInPdf(jpegBytes, width, height);
  const pdfCopy = new Uint8Array(pdfBytes.byteLength);
  pdfCopy.set(pdfBytes);
  return new Blob([pdfCopy.buffer], { type: 'application/pdf' });
}
