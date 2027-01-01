// A page of text as a PDF: enough for a receipt, and nothing more. Letters outside Western Europe become a question mark.
const esc = (s) => Array.from(String(s)).map((ch) => { const c = ch.codePointAt(0); return c > 255 || c < 32 ? '?' : '()\\'.includes(ch) ? '\\' + ch : ch; }).join('');
// lines: [{ x, y, text, size, bold, grey }] with y from the top, on A4, in points; rules: [y]
export function pdf(lines, rules = [], title = '') {
  const H = 842, body = [...rules.map((y) => `0.85 G 0.75 w 64 ${H - y} m 531 ${H - y} l S`), ...lines.map((l) => `BT ${l.grey ? '0.45' : '0.07'} g /${l.bold ? 'B' : 'R'} ${l.size || 11} Tf ${l.x} ${H - l.y} Td (${esc(l.text)}) Tj ET`)].join('\n');
  const font = (name) => `<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`;
  const parts = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /R 5 0 R /B 6 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${Buffer.byteLength(body, 'latin1')} >>\nstream\n${body}\nendstream`, font('Helvetica'), font('Helvetica-Bold'), `<< /Title (${esc(title)}) /Producer (alts.sc) >>`];
  let out = '%PDF-1.4\n'; const at = parts.map((p, i) => { const n = Buffer.byteLength(out, 'latin1'); out += `${i + 1} 0 obj\n${p}\nendobj\n`; return n; }), x = Buffer.byteLength(out, 'latin1');
  out += `xref\n0 ${parts.length + 1}\n0000000000 65535 f \n${at.map((n) => String(n).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${parts.length + 1} /Root 1 0 R /Info 7 0 R >>\nstartxref\n${x}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}
