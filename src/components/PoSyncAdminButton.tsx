import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { triggerPoSync, shouldReloadAfterSync } from '../lib/poSync';

// Botão discreto, só para super_admin: "Sincronizar agora" e "Ressincronizar tudo" com o PO.
// Quem é super_admin é decidido pelo banco: bp_po_sync_status só responde a ele.
export default function PoSyncAdminButton() {
  const [isSuper, setIsSuper] = useState(false);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [info, setInfo] = useState('');

  const loadStatus = async (): Promise<boolean> => {
    const { data, error } = await supabase.rpc('bp_po_sync_status');
    if (error || !data) { return false; }
    const s = data.state || {};
    const when = s.last_ok_at ? new Date(s.last_ok_at).toLocaleString('pt-BR') : 'nunca';
    setInfo(`Último sync ok: ${when}\nStatus: ${s.last_status || '-'} (${s.last_mode || '-'})\nCursor: ${s.last_cursor ?? 0}\nMissões/regionais sem vínculo no PO: ${data.unmapped ?? 0}${s.last_error ? `\nErro: ${s.last_error}` : ''}`);
    return true;
  };

  useEffect(() => {
    let alive = true;
    const check = async (hasSession: boolean) => {
      if (!hasSession) { if (alive) setIsSuper(false); return; }
      const ok = await loadStatus();
      if (alive) setIsSuper(ok);
    };
    supabase.auth.getSession().then(({ data }) => check(!!data.session));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, s) => { setTimeout(() => check(!!s), 0); });
    return () => { alive = false; subscription.unsubscribe(); };
  }, []);

  const run = async (full: boolean) => {
    if (full && !window.confirm('Ressincronizar TUDO com o PO? Quem não estiver no PO perderá o acesso aqui.')) return;
    setBusy(true);
    const res = await triggerPoSync({ force: true, full });
    setBusy(false);
    await loadStatus();
    if (res.error) setInfo(prev => `Falha: ${res.error}\n${prev}`);
    else if (shouldReloadAfterSync(res)) window.location.reload();
  };

  if (!isSuper) return null;
  const btn = { fontSize: 12, padding: '6px 10px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer' } as const;
  return (
    <div style={{ position: 'fixed', left: 12, bottom: 12, zIndex: 60, fontFamily: 'system-ui, sans-serif' }}>
      {open && (
        <div style={{ background: '#fff', border: '1px solid #cbd5e1', borderRadius: 10, padding: 10, marginBottom: 6, width: 260, boxShadow: '0 4px 12px rgba(0,0,0,.15)' }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button style={btn} disabled={busy} onClick={() => run(false)}>{busy ? 'Sincronizando…' : 'Sincronizar agora'}</button>
            <button style={btn} disabled={busy} onClick={() => run(true)}>Ressincronizar tudo</button>
          </div>
          {info && <pre style={{ fontSize: 11, whiteSpace: 'pre-wrap', margin: '8px 0 0', color: '#334155' }}>{info}</pre>}
        </div>
      )}
      <button style={{ ...btn, background: '#032756', color: '#fff', border: 'none' }} onClick={() => { setOpen(o => !o); if (!open) loadStatus(); }}>
        Sync PO
      </button>
    </div>
  );
}
