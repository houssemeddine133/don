import test from 'node:test';
import assert from 'node:assert/strict';
import { wrapJpegBytesInPdf } from './pdf-attestation';

test('wrapJpegBytesInPdf generates a valid PDF 1.4 structure with accurate xref offsets', () => {
  const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9]);
  const pdfBytes = wrapJpegBytesInPdf(fakeJpeg, 1240, 1754);
  const text = Buffer.from(pdfBytes).toString('latin1');

  assert.ok(text.startsWith('%PDF-1.4\n'));
  assert.ok(text.includes('/Type /Catalog /Pages 2 0 R'));
  assert.ok(text.includes('/MediaBox [0 0 595 842]'));
  assert.ok(text.includes('/Subtype /Image /Width 1240 /Height 1754'));
  assert.ok(text.includes('/Filter /DCTDecode /Length 8'));
  assert.ok(text.includes('xref\n0 6\n'));
  assert.ok(text.trimEnd().endsWith('%%EOF'));

  const startXrefMatch = text.match(/startxref\n(\d+)\n%%EOF/);
  assert.ok(startXrefMatch);
  const xrefOffset = Number.parseInt(startXrefMatch[1], 10);
  assert.equal(text.slice(xrefOffset, xrefOffset + 4), 'xref');
});
