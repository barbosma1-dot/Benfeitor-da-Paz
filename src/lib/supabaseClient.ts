import { createClient } from '@supabase/supabase-js';

// No frontend Vite, expõe-se variáveis que começam com VITE_ ou lê-se de forma dinâmica.
const supabaseUrl = (import.meta as any).env?.VITE_SUPABASE_URL;
const supabaseAnonKey = (import.meta as any).env?.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  console.warn(
    'Aviso: As variáveis de ambiente VITE_SUPABASE_URL ou VITE_SUPABASE_ANON_KEY não estão configuradas no build. O cliente Supabase poderá não funcionar corretamente.'
  );
}

export const supabase = createClient(
  supabaseUrl || 'https://placeholder-project.supabase.co',
  supabaseAnonKey || 'placeholder-key'
  // Sem a opção `lock`: ela está obsoleta no supabase-js 2.116 (o próprio aviso
  // do console diz que o cliente agora coordena a renovação da sessão sem lock),
  // então o workaround antigo para o travamento do navigator.locks no Chrome
  // Android não é mais necessário.
);
