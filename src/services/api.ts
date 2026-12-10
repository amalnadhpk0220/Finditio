import type {
  AgentActivityEvent,
  AiAttributes,
  ApiErrorPayload,
  Claim,
  EnrichedMatch,
  Notification,
  Profile,
  Report,
  ReportType,
} from '../types';

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
    ...(options.headers as Record<string, string> | undefined),
  };

  const res = await fetch(url, {
    ...options,
    credentials: 'same-origin',
    headers,
  });
  const rawText = await res.text();
  let data: unknown = {};
  if (rawText) {
    try {
      data = JSON.parse(rawText);
    } catch {
      if (res.ok) {
        throw new Error(`Unexpected non-JSON response from ${url}`);
      }
      data = {};
    }
  }
  if (!res.ok) {
    const errPayload = (data && typeof data === 'object' ? data : {}) as Partial<ApiErrorPayload>;
    throw new Error(errPayload.error?.message || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  getHealth: () =>
    request<{
      status: string;
      version: string;
      ai: { agents: Record<string, boolean>; gemini_key_set: boolean };
    }>('/health'),

  getSession: () => request<{ authenticated: boolean; profile: Profile | null }>('/api/auth/session'),

  getMe: () => request<{ profile: Profile }>('/api/auth/me'),

  login: (payload: { email: string; password: string }) =>
    request<{ profile: Profile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  adminLogin: (payload: { email: string; password: string }) =>
    request<{ profile: Profile }>('/api/auth/admin-login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  register: (payload: { full_name: string; email: string; password: string }) =>
    request<{ needs_email_confirmation: boolean; profile?: Profile | null; message?: string }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  logout: () =>
    request<{ ok: boolean }>('/api/auth/logout', {
      method: 'POST',
    }),

  syncProfile: (full_name: string) =>
    request<{ profile: Profile }>('/api/auth/sync-profile', {
      method: 'POST',
      body: JSON.stringify({ full_name }),
    }),

  getReports: (type?: ReportType) =>
    request<{ reports: Report[] }>(type ? `/api/reports?type=${type}` : '/api/reports'),

  createReport: (payload: {
    type: ReportType;
    item_name: string;
    category: string;
    description: string;
    image_path: string;
    location: string;
    event_time: string;
    ai_attributes: AiAttributes | null;
    secret_details?: string;
  }) =>
    request<{ report: Report; matches: EnrichedMatch[] }>('/api/reports', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  analyzeImage: (payload: { imageBase64: string; mimeType?: string }) =>
    request<{ attributes: AiAttributes }>('/api/analyze', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getMatches: () => request<{ matches: EnrichedMatch[] }>('/api/matches'),

  getMatch: (id: string) => request<{ match: EnrichedMatch }>(`/api/matches/${encodeURIComponent(id)}`),

  scanMatches: (reportId?: string) =>
    request<{ matches: EnrichedMatch[] }>('/api/matches/scan', {
      method: 'POST',
      body: JSON.stringify(reportId ? { report_id: reportId } : {}),
    }),

  submitClaim: (payload: { match_id: string; answers: string[] }) =>
    request<{ claim: Claim }>('/api/claims', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getNotifications: () => request<{ notifications: Notification[] }>('/api/notifications'),

  markNotificationRead: (id?: string) =>
    request<{ ok: boolean }>('/api/notifications/read', {
      method: 'POST',
      body: JSON.stringify(id ? { id } : {}),
    }),

  getAdminOverview: () =>
    request<{
      claims: Array<Claim & { match: EnrichedMatch | null; secret_details: string | null }>;
      reports: Report[];
      matches: EnrichedMatch[];
      whitelist: Array<{ campus_id: string; full_name: string; created_at: string }>;
    }>('/api/admin/overview'),

  addWhitelistEntry: (payload: { campus_id: string; full_name: string }) =>
    request<{ ok: boolean; whitelist: Array<{ campus_id: string; full_name: string; created_at: string }> }>('/api/admin/whitelist', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  removeWhitelistEntry: (campusId: string) =>
    request<{ ok: boolean; whitelist: Array<{ campus_id: string; full_name: string; created_at: string }> }>(
      `/api/admin/whitelist/${encodeURIComponent(campusId)}`,
      { method: 'DELETE' },
    ),

  confirmRecovery: (claimId: string, decision: 'approve' | 'reject', note?: string) =>
    request<{ claim: Claim }>(`/api/recovery/${encodeURIComponent(claimId)}`, {
      method: 'POST',
      body: JSON.stringify({ decision, note }),
    }),

  getAgentActivity: () => request<{ events: AgentActivityEvent[] }>('/api/agent-activity'),

  clearAgentActivity: () => request<{ ok: boolean }>('/api/agent-activity/clear', { method: 'POST' }),
};
