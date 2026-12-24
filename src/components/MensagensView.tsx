import React, { useRef, useState } from 'react';
import { MensagemPadrao } from '../types.js';

interface MensagensViewProps {
  mensagens: MensagemPadrao[];
  onAddMensagem: (data: any) => Promise<void>;
  onUpdateMensagem: (id: string, data: any) => Promise<void>;
  onDeleteMensagem: (id: string) => Promise<void>;
  loading: boolean;
}

// Tipos usados pelo app (aniversário e mensal). Outros tipos são livres.
const PADRAO: Record<string, string> = { aniversario: 'Aniversário', oracao: 'Oração', mensal_membro: 'Mensal Obra' };
const rotulo = (t: string) => PADRAO[t] || t;
const exemplo = (t: string) => t.replace(/{{nome}}/g, 'João').replace(/{{data}}/g, new Date().toLocaleDateString('pt-BR')).replace(/{{conteudo}}/g, 'saúde da família');

// Mostra *negrito*, _itálico_ e ~riscado~ como no WhatsApp
function formatar(t: string): React.ReactNode[] {
  return t.split(/(\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~)/).map((p, i) => {
    const meio = p.slice(1, -1);
    if (/^\*[^*\n]+\*$/.test(p)) return <strong key={i}>{formatar(meio)}</strong>;
    if (/^_[^_\n]+_$/.test(p)) return <em key={i}>{formatar(meio)}</em>;
    if (/^~[^~\n]+~$/.test(p)) return <s key={i}>{formatar(meio)}</s>;
    return p;
  });
}

// Reduz a foto para no máximo 1000 px antes de salvar
function reduzir(file: File): Promise<string> {
  return new Promise((ok, falha) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 1000 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      const g = c.getContext('2d')!;
      g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      ok(c.toDataURL('image/jpeg', 0.8));
    };
    img.onerror = () => falha(new Error('Imagem inválida'));
    img.src = URL.createObjectURL(file);
  });
}

async function enviar(corpo: string, imagem?: string) {
  const texto = exemplo(corpo).replace('João', '').replace(/ +([,!])/g, '$1');
  const nav = navigator as any;
  if (imagem) {
    const blob = await (await fetch(imagem)).blob();
    const arquivo = new File([blob], 'mensagem.jpg', { type: blob.type });
    if (nav.canShare?.({ files: [arquivo] })) {
      try { await nav.share({ files: [arquivo], text: texto }); } catch { /* cancelado */ }
      return;
    }
    alert('Este aparelho não compartilha a imagem. Só o texto será enviado.');
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(texto)}`, '_blank');
}

const VAZIO = { id: '', tipo: 'aniversario', titulo: '', corpo: '', imagem: '', ativo: true };

export default function MensagensView({ mensagens, onAddMensagem, onUpdateMensagem, onDeleteMensagem }: MensagensViewProps) {
  const [f, setF] = useState<any>(null);
  const [filtro, setFiltro] = useState('');
  const [galeria, setGaleria] = useState(false);
  const [novoTipo, setNovoTipo] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const set = (k: string, v: any) => setF((a: any) => ({ ...a, [k]: v }));
  const tipos = Array.from(new Set<string>([...Object.keys(PADRAO), ...mensagens.map(m => m.tipo as string)]));
  const imagens = Array.from(new Set(mensagens.map(m => (m as any).imagem).filter(Boolean))) as string[];

  const marcar = (sinal: string) => {
    const el = area.current!;
    const [i, j] = [el.selectionStart, el.selectionEnd];
    set('corpo', f.corpo.slice(0, i) + sinal + f.corpo.slice(i, j) + sinal + f.corpo.slice(j));
    setTimeout(() => { el.focus(); el.setSelectionRange(i + 1, j + 1); }, 0);
  };

  const salvar = async () => {
    if (!f.titulo.trim() || !f.corpo.trim() || !f.tipo.trim()) return alert('Preencha tipo, título e mensagem.');
    setSalvando(true);
    const dados = { tipo: f.tipo.trim(), titulo: f.titulo, corpo: f.corpo, imagem: f.imagem || null, ativo: f.ativo };
    if (f.id) await onUpdateMensagem(f.id, dados); else await onAddMensagem(dados);
    setSalvando(false); setF(null);
  };

  const abrir = (m: any) => { setNovoTipo(false); setF({ ...VAZIO, ...m }); };
  const botao = 'px-3 py-2 rounded-lg border border-gray-200 text-xs font-semibold';
  const campo = 'w-full border border-gray-200 rounded-lg p-2 text-sm';

  if (f) return (
    <div className="bg-white text-gray-800 rounded-2xl border border-gray-100 p-4 space-y-3">
      <h2 className="font-bold">{f.id ? 'Editar mensagem' : 'Nova mensagem'}</h2>
      {novoTipo
        ? <input autoFocus className={campo} placeholder="Nome do novo tipo" value={f.tipo} onChange={e => set('tipo', e.target.value)} />
        : <select className={campo} value={f.tipo} onChange={e => { if (e.target.value === '+') { setNovoTipo(true); set('tipo', ''); } else set('tipo', e.target.value); }}>
            {tipos.map(t => <option key={t} value={t}>{rotulo(t)}</option>)}
            <option value="+">+ Criar novo tipo</option>
          </select>}
      <input className={campo} placeholder="Título" value={f.titulo} onChange={e => set('titulo', e.target.value)} />
      <div className="flex gap-2">
        <button type="button" className={botao} onClick={() => marcar('*')}><b>Negrito</b></button>
        <button type="button" className={botao} onClick={() => marcar('_')}><i>Itálico</i></button>
        <button type="button" className={botao} onClick={() => marcar('~')}><s>Riscado</s></button>
        <button type="button" className={botao} onClick={() => set('corpo', f.corpo + '{{nome}}')}>Nome</button>
      </div>
      <textarea ref={area} rows={7} className={campo} placeholder="Escreva a mensagem" value={f.corpo} onChange={e => set('corpo', e.target.value)} />
      <label className="block text-xs font-semibold">Imagem (opcional)
        <input type="file" accept="image/*" className="block w-full mt-1" onChange={async e => {
          const file = e.target.files?.[0]; e.target.value = '';
          if (file) try { set('imagem', await reduzir(file)); } catch (err: any) { alert(err.message); }
        }} />
      </label>
      {imagens.length > 0 && (
        <div className="flex gap-2 overflow-x-auto">
          {imagens.map((src, i) => <img key={i} src={src} alt="Imagem salva" onClick={() => set('imagem', src)} className={`h-14 w-14 object-cover rounded-lg border-2 ${f.imagem === src ? 'border-amber-500' : 'border-transparent'}`} />)}
        </div>
      )}
      <div className="bg-[#DCF8C6] text-gray-800 rounded-xl p-3 text-sm">
        {f.imagem && <img src={f.imagem} alt="" className="rounded-lg mb-2 max-h-64 mx-auto" />}
        <p className="whitespace-pre-wrap">{formatar(exemplo(f.corpo)) }</p>
      </div>
      {f.imagem && <button type="button" className="text-xs text-red-600 underline" onClick={() => set('imagem', '')}>Tirar imagem</button>}
      <label className="flex gap-2 text-sm"><input type="checkbox" checked={f.ativo} onChange={e => set('ativo', e.target.checked)} />Ativa</label>
      <div className="flex gap-2">
        <button className={`${botao} flex-1`} onClick={() => setF(null)}>Cancelar</button>
        <button className="flex-1 bg-amber-600 text-white rounded-lg p-3 text-sm font-semibold" disabled={salvando} onClick={salvar}>{salvando ? 'Salvando...' : 'Salvar'}</button>
      </div>
    </div>
  );

  const lista = mensagens.filter(m => !filtro || (m.tipo as string) === filtro);
  return (
    <div className="bg-white text-gray-800 rounded-2xl border border-gray-100 p-4 space-y-3">
      <div className="flex gap-2">
        <button className="bg-amber-600 text-white rounded-lg px-3 py-2 text-xs font-semibold" onClick={() => abrir({})}>+ Nova mensagem</button>
        <button className={botao} onClick={() => setGaleria(g => !g)}>{galeria ? 'Ver mensagens' : `Imagens salvas (${imagens.length})`}</button>
      </div>
      {galeria ? (
        <div className="grid grid-cols-2 gap-2">
          {imagens.length === 0 && <p className="text-sm text-gray-500">Nenhuma imagem salva.</p>}
          {imagens.map((src, i) => (
            <div key={i} className="space-y-1">
              <img src={src} alt="Imagem salva" className="w-full h-36 object-cover rounded-lg" />
              <button className={`${botao} w-full`} onClick={() => abrir({ imagem: src })}>Usar em nova mensagem</button>
            </div>
          ))}
        </div>
      ) : (
        <>
          <select className={campo} value={filtro} onChange={e => setFiltro(e.target.value)}>
            <option value="">Todos os tipos ({mensagens.length})</option>
            {tipos.map(t => <option key={t} value={t}>{rotulo(t)}</option>)}
          </select>
          {lista.map(m => (
            <div key={m.id} className="border-t border-gray-100 pt-3 flex gap-3">
              {(m as any).imagem && <img src={(m as any).imagem} alt="" className="h-16 w-16 object-cover rounded-lg" />}
              <div className="flex-1 min-w-0">
                <p className="text-[10px] font-bold uppercase text-amber-600">{rotulo(m.tipo as string)}{!m.ativo && ' · inativa'}</p>
                <p className="text-sm font-bold">{m.titulo}</p>
                <p className="text-xs text-gray-500 line-clamp-2">{formatar(m.corpo)}</p>
                <div className="flex gap-3 text-xs font-semibold mt-1">
                  <button className="text-amber-700" onClick={() => abrir(m)}>Editar</button>
                  <button className="text-green-700" onClick={() => enviar(m.corpo, (m as any).imagem)}>Enviar</button>
                  <button className="text-red-600" onClick={() => { if (confirm('Excluir esta mensagem?')) onDeleteMensagem(m.id); }}>Excluir</button>
                </div>
              </div>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
