// Gerador de PDF simples (sem biblioteca): cabeçalho + tabela com bordas
export function gerarPdf(cabecalho: string[], linhas: Record<string, any>[]): Blob {
  const colunas = Object.keys(linhas[0] || {});
  const deitado = colunas.length > 4;
  const [W, H] = deitado ? [842, 595] : [595, 842];
  const M = 28, fs = colunas.length > 10 ? 6 : colunas.length > 5 ? 8 : 10, alt = fs + 8;
  const esc = (s: any) => String(s ?? '').replace(/[—–]/g, '-').replace(/[^\x20-\x7e\xa0-\xff]/g, ' ').replace(/([\\()])/g, '\\$1');
  const pesos = colunas.map(c => Math.min(34, Math.max(c.length + 2, ...linhas.map(l => String(l[c] ?? '').length))));
  const soma = pesos.reduce((a, b) => a + b, 0) || 1;
  const larg = pesos.map(p => (p / soma) * (W - 2 * M));
  const texto = (x: number, y: number, s: string, t: number, negrito = false) => `BT /F${negrito ? 2 : 1} ${t} Tf ${x.toFixed(1)} ${y.toFixed(1)} Td (${esc(s)}) Tj ET\n`;
  const paginas: string[] = [];
  let p = '', y = 0;
  const linha = (valores: any[], negrito: boolean, fundo?: string) => {
    let x = M;
    valores.forEach((v, i) => {
      const cabe = Math.max(1, Math.floor((larg[i] - 4) / (fs * (negrito ? 0.56 : 0.52))));
      if (fundo) p += `${fundo} rg ${x.toFixed(1)} ${y - alt} ${larg[i].toFixed(1)} ${alt} re f 0 g\n`;
      p += `0.6 G ${x.toFixed(1)} ${y - alt} ${larg[i].toFixed(1)} ${alt} re S\n` + texto(x + 2, y - alt + 5, String(v ?? '').slice(0, cabe), fs, negrito);
      x += larg[i];
    });
    y -= alt;
  };
  const nova = () => {
    if (p) paginas.push(p);
    p = '0.5 w\n'; y = H - M;
    cabecalho.forEach((c, i) => { y -= i ? 15 : 14; p += texto(M, y, c, i ? 10 : 13, i < 2); });
    y -= 12;
    linha(colunas, true, '0.98 0.82 0.35');
  };
  nova();
  linhas.forEach(l => {
    if (y - alt < M) nova();
    const total = Object.values(l)[0] === 'TOTAL';
    linha(colunas.map(c => l[c]), total, total ? '0.9 0.9 0.9' : undefined);
  });
  paginas.push(p);

  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Count ${paginas.length} /Kids [${paginas.map((_, i) => `${5 + i * 2} 0 R`).join(' ')}] >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
  ];
  paginas.forEach((c, i) => objs.push(
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`,
    `<< /Length ${c.length} >>\nstream\n${c}endstream`));
  let pdf = '%PDF-1.4\n';
  const pos = objs.map((o, i) => { const at = pdf.length; pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; return at; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${pos.map(n => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new Blob([Uint8Array.from(pdf, ch => ch.charCodeAt(0))], { type: 'application/pdf' });
}

export function baixar(blob: Blob, nome: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = nome; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// Abre o compartilhamento do celular com o PDF anexado; sem suporte, baixa o arquivo
export async function compartilhar(blob: Blob, nome: string, texto: string) {
  const arquivo = new File([blob], nome, { type: 'application/pdf' });
  const nav = navigator as any;
  if (nav.canShare?.({ files: [arquivo] })) {
    try { await nav.share({ files: [arquivo], text: texto }); return; }
    catch (e: any) { if (e?.name === 'AbortError') return; }
  }
  baixar(blob, nome);
}
