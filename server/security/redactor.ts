import type { Claim, EnrichedMatch, Profile, Report } from '../../src/types.ts';

/**
 * Strips sensitive environment variables and external database hostnames from error strings.
 */
export function sanitizeErrorMessage(raw: string): string {
  let msg = raw || 'An unexpected error occurred.';
  const secrets = [
    process.env.GEMINI_API_KEY,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    process.env.SUPABASE_PUBLISHABLE_KEY,
    process.env.SUPABASE_URL,
    process.env.SESSION_SECRET,
    process.env.ADMIN_PASSWORD,
    process.env.ADMIN_PASSWORD_HASH,
  ];
  for (const s of secrets) {
    const trimmed = (s || '').trim();
    if (trimmed.length >= 6) {
      msg = msg.replaceAll(trimmed, '[redacted]');
    }
  }
  return msg.replace(/https?:\/\/[a-z0-9-]+\.supabase\.co/gi, '[database-host]');
}

/**
 * Redacts private profile fields before returning public user representations.
 */
export function redactProfileForPublic(profile: Profile): Omit<Profile, 'email'> & { email?: string } {
  return {
    id: profile.id,
    full_name: profile.full_name,
    role: profile.role,
    created_at: profile.created_at,
  };
}

/**
 * Redacts confidential report secrets or internal fields from Report DTOs.
 */
export function redactReport(report: Report & { secret_details?: unknown }): Report {
  const { secret_details: _dropped, ...safe } = report;
  return safe;
}

/**
 * Redacts claimant email, private answers, AI review flags, and admin notes unless the viewer
 * is an authorised admin or the claimant themselves.
 */
export function redactClaimForViewer(claim: Claim, viewer?: Profile | null): Claim {
  if (viewer && (viewer.role === 'admin' || viewer.id === claim.claimant_id)) {
    return claim;
  }
  return {
    id: claim.id,
    match_id: claim.match_id,
    claimant_id: claim.claimant_id,
    claimant_name: claim.claimant_name,
    questions: claim.questions,
    answers: [],
    ai_review: {
      status: claim.ai_review.status,
      consistent: null,
      flags: [],
      summary: 'Submitted for confidential admin review.',
    },
    status: claim.status,
    created_at: claim.created_at,
    updated_at: claim.updated_at,
  };
}

/**
 * Redacts sensitive nested claim fields inside an enriched match DTO for a given viewer.
 */
export function redactMatchForViewer(match: EnrichedMatch, viewer?: Profile | null): EnrichedMatch {
  return {
    ...match,
    lost_report: redactReport(match.lost_report),
    found_report: redactReport(match.found_report),
    claim: match.claim ? redactClaimForViewer(match.claim, viewer) : null,
  };
}
