import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';

if (!process.env.VITEST && process.env.NODE_ENV !== 'test') {
  dotenv.config({ quiet: true, override: true });
}

export function normalizeSupabaseUrl(rawUrl: string): string {
  let cleaned = rawUrl.trim().replace(/^["']|["']$/g, '');
  const secondHttpIdx = cleaned.search(/(?<=^https?:\/\/.+)https?:\/\//i);
  if (secondHttpIdx > 0) {
    cleaned = cleaned.slice(0, secondHttpIdx);
  }
  return cleaned.replace(/\/+$/, '');
}

export function getSupabaseUrl(): string {
  const url = normalizeSupabaseUrl(process.env.SUPABASE_URL || '');
  if (!url) {
    throw new Error('SUPABASE_URL is not configured in server environment.');
  }
  return url;
}

export function getSupabasePublishableKey(): string {
  const key = (process.env.SUPABASE_PUBLISHABLE_KEY || '').trim();
  if (!key) {
    throw new Error('SUPABASE_PUBLISHABLE_KEY is not configured in server environment.');
  }
  return key;
}

export function getSupabaseServiceKey(): string {
  return (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
}

export function hasServiceRoleKey(): boolean {
  return getSupabaseServiceKey().length > 0;
}

let anonClient: SupabaseClient | null = null;
let adminClient: SupabaseClient | null = null;

export function getAnonClient(): SupabaseClient {
  if (!anonClient) {
    anonClient = createClient(getSupabaseUrl(), getSupabasePublishableKey(), {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return anonClient;
}

export function createEphemeralAuthClient(): SupabaseClient {
  return createClient(getSupabaseUrl(), getSupabasePublishableKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function getUserClient(accessToken: string): SupabaseClient {
  return createClient(getSupabaseUrl(), getSupabasePublishableKey(), {
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function getAdminClient(): SupabaseClient | null {
  const serviceKey = getSupabaseServiceKey();
  if (!serviceKey) return null;
  if (!adminClient) {
    adminClient = createClient(getSupabaseUrl(), serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return adminClient;
}

export function getPrivilegedOrUserClient(accessToken?: string | null): SupabaseClient {
  const admin = getAdminClient();
  if (admin) return admin;
  if (accessToken) return getUserClient(accessToken);
  return getAnonClient();
}
