import type { CommunityStore } from './types';
import { createLocalStore } from './local';

let store: Promise<CommunityStore> | null = null;

/**
 * The live Supabase store when NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY
 * are set (see README), otherwise the demo store that keeps everything in this browser.
 */
export function getCommunityStore(): Promise<CommunityStore> {
  if (store) return store;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  store = url && key
    ? import('./supabase').then(m => m.createSupabaseStore(url, key))
    : Promise.resolve(createLocalStore());
  return store;
}

export * from './types';
export * from './rules';
