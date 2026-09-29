// Leitor/gravador de ZIP mínimo, sem dependências (gravação sem compressão; leitura STORE e DEFLATE).
// Suficiente para comprovantes: PDFs/imagens já são comprimidos e o ZIP abre em qualquer sistema.

export interface ZipEntrada { nome: string; dados: Uint8Array; }
export interface ZipItem { nome: string; tamanho: number; ler: () => Promise<Uint8Array>; }

const TABELA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = TABELA_CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function dataDos(d: Date) {
  const hora = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const data = ((Math.max(d.getFullYear(), 1980) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return { hora, data };
}

export function criarZip(entradas: ZipEntrada[]): Blob {
  const enc = new TextEncoder();
  const partes: BlobPart[] = [];
  const central: Uint8Array[] = [];
  const { hora, data } = dataDos(new Date());
  let offset = 0;

  for (const e of entradas) {
    const nome = enc.encode(e.nome);
    const crc = crc32(e.dados);
    const tam = e.dados.length;
    if (tam >= 0xffffffff || offset >= 0xffffffff) throw new Error('ZIP grande demais (limite de 4 GB).');

    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true);
    lh.setUint16(4, 20, true);
    lh.setUint16(6, 0x0800, true); // nomes em UTF-8
    lh.setUint16(8, 0, true);      // sem compressão
    lh.setUint16(10, hora, true);
    lh.setUint16(12, data, true);
    lh.setUint32(14, crc, true);
    lh.setUint32(18, tam, true);
    lh.setUint32(22, tam, true);
    lh.setUint16(26, nome.length, true);
    lh.setUint16(28, 0, true);
    partes.push(new Uint8Array(lh.buffer), nome, e.dados as BlobPart);

    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true);
    ch.setUint16(4, 20, true);
    ch.setUint16(6, 20, true);
    ch.setUint16(8, 0x0800, true);
    ch.setUint16(10, 0, true);
    ch.setUint16(12, hora, true);
    ch.setUint16(14, data, true);
    ch.setUint32(16, crc, true);
    ch.setUint32(20, tam, true);
    ch.setUint32(24, tam, true);
    ch.setUint16(28, nome.length, true);
    ch.setUint32(42, offset, true);
    const reg = new Uint8Array(46 + nome.length);
    reg.set(new Uint8Array(ch.buffer), 0);
    reg.set(nome, 46);
    central.push(reg);

    offset += 30 + nome.length + tam;
  }

  const tamCentral = central.reduce((s, r) => s + r.length, 0);
  const fim = new DataView(new ArrayBuffer(22));
  fim.setUint32(0, 0x06054b50, true);
  fim.setUint16(8, entradas.length, true);
  fim.setUint16(10, entradas.length, true);
  fim.setUint32(12, tamCentral, true);
  fim.setUint32(16, offset, true);
  if (entradas.length > 0xffff) throw new Error('Arquivos demais para um único ZIP.');

  return new Blob([...partes, ...central as BlobPart[], new Uint8Array(fim.buffer)], { type: 'application/zip' });
}

async function inflar(comprimido: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') throw new Error('Este navegador não consegue abrir ZIP compactado. Use um ZIP sem compressão ou outro navegador.');
  const stream = new Blob([comprimido as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export function lerZip(buf: ArrayBuffer): ZipItem[] {
  const b = new Uint8Array(buf);
  const v = new DataView(buf);
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 65535); i--) {
    if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Arquivo não é um ZIP válido.');
  const total = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  if (total === 0xffff || p === 0xffffffff) throw new Error('ZIP64 não suportado.');

  const dec = new TextDecoder('utf-8');
  const itens: ZipItem[] = [];
  for (let n = 0; n < total; n++) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error('ZIP corrompido (diretório central).');
    const flags = v.getUint16(p + 8, true);
    const metodo = v.getUint16(p + 10, true);
    const csize = v.getUint32(p + 20, true);
    const usize = v.getUint32(p + 24, true);
    const nlen = v.getUint16(p + 28, true);
    const elen = v.getUint16(p + 30, true);
    const clen = v.getUint16(p + 32, true);
    const lho = v.getUint32(p + 42, true);
    const nome = dec.decode(b.subarray(p + 46, p + 46 + nlen));
    p += 46 + nlen + elen + clen;

    if (nome.endsWith('/')) continue; // pasta
    if (flags & 1) throw new Error(`ZIP protegido por senha não é suportado ("${nome}").`);
    if (csize === 0xffffffff || usize === 0xffffffff) throw new Error('ZIP64 não suportado.');

    itens.push({
      nome, tamanho: usize,
      ler: async () => {
        if (v.getUint32(lho, true) !== 0x04034b50) throw new Error(`ZIP corrompido ("${nome}").`);
        const ini = lho + 30 + v.getUint16(lho + 26, true) + v.getUint16(lho + 28, true);
        const bruto = b.subarray(ini, ini + csize);
        if (metodo === 0) return bruto.slice();
        if (metodo === 8) return inflar(bruto);
        throw new Error(`Método de compressão ${metodo} não suportado ("${nome}").`);
      }
    });
  }
  return itens;
}
