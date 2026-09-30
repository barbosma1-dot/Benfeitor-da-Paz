/**
 * Regras compartilhadas para anexos de comprovantes.
 *
 * Este módulo não depende de APIs do navegador ou do Node para poder ser
 * importado tanto pelo frontend quanto pelas Functions do Cloudflare.
 */

export const MAX_COMPROVANTE_BYTES = 10 * 1024 * 1024;

export const COMPROVANTE_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
] as const;

export const COMPROVANTE_EXTENSIONS = [
  '.pdf', '.jpg', '.jpeg', '.png', '.webp', '.heic', '.heif', '.doc', '.docx'
] as const;

export const ACCEPT_COMPROVANTES = [
  ...COMPROVANTE_MIME_TYPES,
  ...COMPROVANTE_EXTENSIONS,
].join(',');

const mimeSet = new Set<string>(COMPROVANTE_MIME_TYPES);
const extSet = new Set<string>(COMPROVANTE_EXTENSIONS);

export function extensaoComprovante(nome: string): string {
  const ponto = nome.lastIndexOf('.');
  return ponto >= 0 ? nome.slice(ponto).toLowerCase() : '';
}

export function nomeComprovanteSeguro(nome: string, max = 140): string {
  const limpo = (nome || 'comprovante')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim() || 'comprovante';
  if (limpo.length <= max) return limpo;
  const ext = extensaoComprovante(limpo);
  return limpo.slice(0, Math.max(1, max - ext.length)) + ext;
}

/**
 * Retorna uma mensagem de erro para arquivo inválido ou null quando aceito.
 * Alguns celulares enviam MIME vazio para HEIC/DOC; nesses casos a extensão
 * conhecida é suficiente para não bloquear um arquivo legítimo.
 */
export function validarComprovante(
  nome: string,
  mimeType: string | undefined,
  tamanho: number,
): string | null {
  if (!Number.isFinite(tamanho) || tamanho <= 0) return 'O arquivo está vazio.';
  if (tamanho > MAX_COMPROVANTE_BYTES) return 'O comprovante deve ter no máximo 10 MB.';

  const mime = (mimeType || '').toLowerCase().split(';', 1)[0];
  const extensao = extensaoComprovante(nome);
  if (!mimeSet.has(mime) && !extSet.has(extensao)) {
    return 'Formato não aceito. Use PDF, JPG, PNG, WebP, HEIC, DOC ou DOCX.';
  }
  return null;
}