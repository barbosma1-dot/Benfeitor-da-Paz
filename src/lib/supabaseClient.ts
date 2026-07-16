import { createClient } from '@supabase/supabase-js';

// No frontend Vite, expõe-se variáveis que começam com VITE_ ou lê-se de forma dinâmica.
const supabaseUrl = (import.meta as any).env?.VITE_SUPABASE_URL || 'https://placeholder-project.supabase.co';
const supabaseAnonKey = (import.meta as any).env?.VITE_SUPABASE_ANON_KEY || 'placeholder-key';

export const supabase = createClient(supabaseUrl, supabaseAnonKey);
