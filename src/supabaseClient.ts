import { createClient, SupabaseClient } from '@supabase/supabase-js';

function isValidSupabaseConfig(url: string, key: string): boolean {
  const cleanUrl = url.trim();
  const cleanKey = key.trim();
  const hasValidUrl =
    cleanUrl.startsWith('https://') &&
    cleanUrl !== 'https://your-project-id.supabase.co' &&
    !cleanUrl.includes('your-project-id');
  const hasValidKey =
    cleanKey.length > 20 &&
    cleanKey !== 'your-anon-public-api-key' &&
    !cleanKey.includes('your-anon-public-api-key');
  return Boolean(hasValidUrl && hasValidKey);
}

function buildSupabaseClient(url: string, key: string): SupabaseClient {
  // Tắt Realtime & Auto-refresh session để tránh kết nối WebSocket chạy ngầm và tiết kiệm quota Supabase Free Tier
  return createClient(url.trim(), key.trim(), {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    realtime: {
      params: {
        eventsPerSecond: 0,
      },
    },
  });
}

const initialUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const initialKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

export let isSupabaseConfigured: boolean = isValidSupabaseConfig(initialUrl, initialKey);
export let supabase: SupabaseClient | null = isSupabaseConfigured
  ? buildSupabaseClient(initialUrl, initialKey)
  : null;

let runtimeConfigPromise: Promise<boolean> | null = null;

/**
 * Fallback đọc cấu hình Supabase công khai từ máy chủ (/api/supabase-config)
 * giúp nhận tự động cả biến Secrets đặt ở runtime (SUPABASE_URL / VITE_SUPABASE_URL).
 */
export async function initRuntimeSupabaseConfig(): Promise<boolean> {
  if (isSupabaseConfigured && supabase) return true;
  if (runtimeConfigPromise) return runtimeConfigPromise;

  runtimeConfigPromise = (async () => {
    try {
      const resp = await fetch('/api/supabase-config', { cache: 'no-store' });
      if (!resp.ok) return false;
      const data = await resp.json();
      if (data?.configured && isValidSupabaseConfig(data.url || '', data.anonKey || '')) {
        supabase = buildSupabaseClient(data.url, data.anonKey);
        isSupabaseConfigured = true;
        return true;
      }
      return false;
    } catch {
      return false;
    }
  })();

  return runtimeConfigPromise;
}
