import { ComprovanteCB } from '../types.js';

export const COMPROVANTES_BUCKET = 'comprovantes-cb';
export const MAX_COMPROVANTE_BYTES = 10 * 1024 * 1024;

export const COMPROVANTE_EXTENSIONS = [
  'pdf', 'jpg', 'jpeg', 'png', 'webp', 'heic', 'doc', 'docx'
] as const;

const MIME_BY_EXTENSION: Record<string, string[]> = {
  pdf: ['application/pdf'],
  jpg: ['image/jpeg'],
  jpeg: ['image/jpeg'],
  png: ['image/png'],
  webp: ['image/webp'],
  heic: ['image/heic', 'image/heif'],
  doc: ['application/msword', 'application/octet-stream'],
  docx: [
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/octet-stream'
  ]
};

export const ACCEPT_COMPROVANTES = [
  ...COMPROVANTE_EXTENSIONS.map(ext => `.${ext}`),
  ...Object.values(MIME_BY_EXTENSION).flat()
].join(',');

export type ComprovanteValidationInput = Pick<File, 'name' | 'type' | 'size'>;

export function extensaoComprovante(nome: string): string {
  return nome.toLowerCase().split('.').pop() || '';
}

export function validarComprovante(file: ComprovanteValidationInput): string | null {
  if (!file || file.size <= 0) return 'O arquivo está vazio.';
  if (file.size > MAX_COMPROVANTE_BYTES) return 'O comprovante deve ter no máximo 10 MB.';

  const ext = extensaoComprovante(file.name);
  if (!COMPROVANTE_EXTENSIONS.includes(ext as typeof COMPROVANTE_EXTENSIONS[number])) {
    return 'Tipo de arquivo não permitido. Use PDF, JPG, JPEG, PNG, WebP, HEIC, DOC ou DOCX.';
  }

  const tiposPermitidos = MIME_BY_EXTENSION[ext] || [];
  if (file.type && !tiposPermitidos.includes(file.type.toLowerCase())) {
    return `O MIME "${file.type}" não corresponde à extensão .${ext}.`;
  }
  return null;
}

export async function sha256Hex(bytes: ArrayBuffer | Uint8Array): Promise<string> {
  const buffer = bytes instanceof Uint8Array
    ? bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
    : bytes;
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest))
    .map(byte => byte.toString(16).padStart(2, '0'))
    .join('');
}

export function comprovantePublico(row: any): ComprovanteCB {
  return {
    id: row.id,
    missao_id: row.missao_id,
    lancamento_id: row.lancamento_id,
    nome_original: row.nome_original,
    mime_type: row.mime_type,
    tamanho_bytes: Number(row.tamanho_bytes || 0),
    sha256: row.sha256,
    storage_path: row.storage_path,
    anexado_por: row.anexado_por || undefined,
    created_at: row.created_at,
    updated_at: row.updated_at || undefined
  };
}