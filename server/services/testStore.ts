import crypto from 'node:crypto';
import type {
  Claim,
  ClaimStatus,
  EnrichedMatch,
  MatchStatus,
  Notification,
  Profile,
  Report,
  ReportStatus,
  ReportType,
} from '../../src/types.ts';
import { computeBreakdown, preFilterCandidatePair, scorePair } from '../agents/matchingDetective.ts';
import { buildNotification } from '../agents/notificationDetective.ts';
import { generateQuestions, reviewClaim, STATIC_QUESTIONS } from '../agents/verificationDetective.ts';
import { redactMatchForViewer, redactReport } from '../security/redactor.ts';

interface StoredUser {
  profile: Profile;
  password: string;
}

interface StoredMatch {
  id: string;
  lost_report_id: string;
  found_report_id: string;
  score: number;
  explanation: string;
  status: MatchStatus;
  questions: string[];
  created_at: string;
}

const usersById = new Map<string, StoredUser>();
const tokens = new Map<string, string>();
const reportsById = new Map<string, Report>();
const secretsByReportId = new Map<string, string>();
const matchesById = new Map<string, StoredMatch>();
const claimsById = new Map<string, Claim>();
const notificationsList: Notification[] = [];

const DEFAULT_ADMIN_ID = 'admin-0001';
const DEFAULT_ADMIN_EMAIL = 'admin@campus.edu';
const DEFAULT_ADMIN_PASS = 'AdminPass123!';

function seedDefaultAdmin(): void {
  if (!Array.from(usersById.values()).some((u) => u.profile.email === DEFAULT_ADMIN_EMAIL)) {
    usersById.set(DEFAULT_ADMIN_ID, {
      profile: {
        id: DEFAULT_ADMIN_ID,
        full_name: 'Campus Recovery Admin',
        email: DEFAULT_ADMIN_EMAIL,
        role: 'admin',
        created_at: new Date().toISOString(),
      },
      password: DEFAULT_ADMIN_PASS,
    });
  }
}

seedDefaultAdmin();

/**
 * Resets the offline deterministic store for isolated API integration tests.
 */
export function resetTestStore(): void {
  usersById.clear();
  tokens.clear();
  reportsById.clear();
  secretsByReportId.clear();
  matchesById.clear();
  claimsById.clear();
  notificationsList.length = 0;
  seedDefaultAdmin();
}

const campusWhitelist = new Map<string, string>(); // campus_id -> full_name
campusWhitelist.set('STUDENT001', 'Test Student');
campusWhitelist.set('CAMPUS123', 'Default Student');

export function getTestCampusWhitelist(): Array<{ campus_id: string; full_name: string; created_at: string }> {
  return Array.from(campusWhitelist.entries()).map(([campus_id, full_name]) => ({
    campus_id,
    full_name,
    created_at: new Date().toISOString(),
  }));
}

export function addTestCampusWhitelist(campusId: string, fullName: string): void {
  campusWhitelist.set(campusId.trim(), fullName.trim());
}

export function removeTestCampusWhitelist(campusId: string): void {
  campusWhitelist.delete(campusId.trim());
}

export function registerTestUser(params: {
  fullName: string;
  email: string;
  password: string;
}): { profile: Profile; token: string } {
  const normalizedEmail = params.email.trim().toLowerCase();
  for (const existing of usersById.values()) {
    if (existing.profile.email.toLowerCase() === normalizedEmail) {
      throw new Error('User already registered.');
    }
  }
  const id = `user-${crypto.randomUUID().slice(0, 8)}`;
  const profile: Profile = {
    id,
    full_name: params.fullName,
    email: normalizedEmail,
    role: 'user',
    created_at: new Date().toISOString(),
  };
  const token = `test-tok-${crypto.randomUUID()}`;
  usersById.set(id, { profile, password: params.password });
  tokens.set(token, id);
  return { profile, token };
}

export function loginTestUser(params: {
  email: string;
  password: string;
}): { profile: Profile; token: string } | null {
  const normalizedEmail = params.email.trim().toLowerCase();
  for (const stored of usersById.values()) {
    if (stored.profile.email.toLowerCase() === normalizedEmail && stored.password === params.password) {
      const token = `test-tok-${crypto.randomUUID()}`;
      tokens.set(token, stored.profile.id);
      return { profile: stored.profile, token };
    }
  }
  return null;
}

export function getTestProfileByToken(token: string): Profile | null {
  const uid = tokens.get(token);
  if (!uid) return null;
  return usersById.get(uid)?.profile ?? null;
}

export function updateTestProfileName(userId: string, fullName: string): Profile | null {
  const stored = usersById.get(userId);
  if (!stored) return null;
  stored.profile = { ...stored.profile, full_name: fullName };
  return stored.profile;
}

export function createTestReport(params: {
  user: Profile;
  type: ReportType;
  item_name: string;
  category: string;
  description: string;
  image_path: string;
  location: string;
  event_time: string;
  latitude?: number;
  longitude?: number;
  ai_attributes: Report['ai_attributes'];
  secret_details?: string;
}): Report {
  const id = `rep-${crypto.randomUUID().slice(0, 8)}`;
  const report: Report = {
    id,
    user_id: params.user.id,
    reporter_name: params.user.full_name,
    type: params.type,
    item_name: params.item_name,
    category: params.category,
    description: params.description,
    image_path: params.image_path,
    location: params.location,
    event_time: params.event_time,
    latitude: params.latitude,
    longitude: params.longitude,
    ai_attributes: params.ai_attributes,
    status: 'open',
    created_at: new Date().toISOString(),
  };
  reportsById.set(id, report);
  if (params.type === 'found' && params.secret_details?.trim()) {
    secretsByReportId.set(id, params.secret_details.trim());
  }
  return redactReport(report);
}

export function fetchTestReports(typeFilter?: ReportType): Report[] {
  const all = Array.from(reportsById.values()).sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
  );
  const filtered = typeFilter ? all.filter((r) => r.type === typeFilter) : all;
  return filtered.map((r) => redactReport(r));
}

export async function scanTestMatches(
  reportId?: string,
  viewer?: Profile | null,
  onEvent?: (agent: 'Matching Detective' | 'Verification Detective' | 'Notification Detective', action: string, detail: string) => void,
): Promise<EnrichedMatch[]> {
  const minScore = Number(process.env.MIN_MATCH_SCORE ?? '40');
  const notifyMin = Number(process.env.NOTIFY_MIN_SCORE ?? '50');
  const openReports = fetchTestReports().filter((r) => r.status !== 'recovered');
  const targets = reportId ? openReports.filter((r) => r.id === reportId) : openReports;

  for (const source of targets) {
    const oppositeType = source.type === 'lost' ? 'found' : 'lost';
    const candidates = openReports.filter(
      (r) => r.type === oppositeType && r.user_id !== source.user_id,
    );

    for (const candidate of candidates) {
      const lost = source.type === 'lost' ? source : candidate;
      const found = source.type === 'found' ? source : candidate;

      if (!preFilterCandidatePair(lost, found)) continue;

      const existing = Array.from(matchesById.values()).find(
        (m) => m.lost_report_id === lost.id && m.found_report_id === found.id,
      );
      if (existing && existing.status === 'recovered') continue;

      const scored = await scorePair(lost, found);
      if (scored.score < minScore) continue;

      const foundSecret = secretsByReportId.get(found.id) ?? null;
      const questions =
        existing?.questions ?? (await generateQuestions(lost, found, foundSecret));

      if (existing) {
        existing.score = Math.round(scored.score);
        existing.explanation = scored.explanation;
        existing.questions = questions;
      } else {
        const matchId = `match-${crypto.randomUUID().slice(0, 8)}`;
        matchesById.set(matchId, {
          id: matchId,
          lost_report_id: lost.id,
          found_report_id: found.id,
          score: Math.round(scored.score),
          explanation: scored.explanation,
          status: 'pending',
          questions,
          created_at: new Date().toISOString(),
        });

        const lostRef = reportsById.get(lost.id);
        const foundRef = reportsById.get(found.id);
        if (lostRef && lostRef.status === 'open') lostRef.status = 'matched' as ReportStatus;
        if (foundRef && foundRef.status === 'open') foundRef.status = 'matched' as ReportStatus;

        if (scored.score >= notifyMin) {
          notificationsList.unshift(
            buildNotification({
              userId: lost.user_id,
              message: `Potential match (${Math.round(scored.score)}% similarity) found for "${lost.item_name}" near ${found.location}.`,
              type: 'match_found',
              relatedMatchId: matchId,
            }),
          );
          notificationsList.unshift(
            buildNotification({
              userId: found.user_id,
              message: `Your found item "${found.item_name}" matched a lost report (${Math.round(scored.score)}% similarity).`,
              type: 'match_found',
              relatedMatchId: matchId,
            }),
          );
          onEvent?.('Notification Detective', 'Dispatched match alerts', `Notified reporters for match ${matchId}.`);
        }

        onEvent?.('Matching Detective', `Identified ${Math.round(scored.score)}% match`, `Paired "${lost.item_name}" with "${found.item_name}".`);
        onEvent?.('Verification Detective', 'Prepared ownership questions', `Generated ${questions.length} verification prompts.`);
      }
    }
  }

  return getTestEnrichedMatches(viewer);
}

export function getTestEnrichedMatches(viewer?: Profile | null): EnrichedMatch[] {
  const out: EnrichedMatch[] = [];
  const sorted = Array.from(matchesById.values()).sort((a, b) => b.score - a.score);
  for (const m of sorted) {
    const lost = reportsById.get(m.lost_report_id);
    const found = reportsById.get(m.found_report_id);
    if (!lost || !found) continue;
    const { breakdown } = computeBreakdown(lost, found);
    const claim =
      Array.from(claimsById.values())
        .filter((c) => c.match_id === m.id)
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0] ?? null;

    out.push(
      redactMatchForViewer(
        {
          id: m.id,
          lost_report_id: m.lost_report_id,
          found_report_id: m.found_report_id,
          score: m.score,
          explanation: m.explanation,
          breakdown,
          questions: m.questions.length ? m.questions : [...STATIC_QUESTIONS],
          status: m.status,
          created_at: m.created_at,
          lost_report: lost,
          found_report: found,
          claim,
        },
        viewer,
      ),
    );
  }
  return out;
}

export function getTestSingleEnrichedMatch(matchId: string, viewer?: Profile | null): EnrichedMatch | null {
  return getTestEnrichedMatches(viewer).find((m) => m.id === matchId) ?? null;
}

export async function submitTestClaim(params: {
  matchId: string;
  claimant: Profile;
  answers: string[];
}): Promise<Claim> {
  const match = getTestSingleEnrichedMatch(params.matchId, params.claimant);
  if (!match) throw new Error('NOT_FOUND: Match not found.');
  if (match.status === 'recovered') throw new Error('CONFLICT: This item has already been recovered.');
  if (params.claimant.id === match.found_report.user_id) {
    throw new Error('FORBIDDEN: The finder of an item cannot submit an ownership claim on their own found report.');
  }
  if (match.claim && (match.claim.status === 'pending' || match.claim.status === 'pending_review')) {
    throw new Error('CONFLICT: An ownership claim for this match is already awaiting admin review.');
  }

  const secret = secretsByReportId.get(match.found_report_id) ?? null;
  const aiReview = await reviewClaim(match.questions, params.answers, secret);
  const claimId = `claim-${crypto.randomUUID().slice(0, 8)}`;
  const claim: Claim = {
    id: claimId,
    match_id: match.id,
    claimant_id: params.claimant.id,
    claimant_name: params.claimant.full_name,
    claimant_email: params.claimant.email,
    questions: match.questions,
    answers: params.answers.map((a) => a.trim()),
    ai_review: aiReview,
    status: 'pending',
    created_at: new Date().toISOString(),
  };
  claimsById.set(claimId, claim);

  const storedMatch = matchesById.get(match.id);
  if (storedMatch) storedMatch.status = 'claim_submitted';
  const lostRep = reportsById.get(match.lost_report_id);
  if (lostRep) lostRep.status = 'claimed';

  for (const u of usersById.values()) {
    if (u.profile.role === 'admin') {
      notificationsList.unshift(
        buildNotification({
          userId: u.profile.id,
          message: `New ownership claim submitted by ${params.claimant.full_name} for "${match.found_report.item_name}".`,
          type: 'claim_submitted',
          relatedMatchId: match.id,
        }),
      );
    }
  }
  notificationsList.unshift(
    buildNotification({
      userId: match.found_report.user_id,
      message: `A claimant submitted verification answers for "${match.found_report.item_name}".`,
      type: 'claim_submitted',
      relatedMatchId: match.id,
    }),
  );

  return claim;
}

export function confirmTestRecovery(params: {
  claimId: string;
  admin: Profile;
  decision: 'approve' | 'reject';
  note?: string;
}): Claim {
  if (params.admin.role !== 'admin') {
    throw new Error('FORBIDDEN: This action requires an admin account.');
  }
  const existing = claimsById.get(params.claimId);
  if (!existing) throw new Error('NOT_FOUND: Claim not found.');
  if (existing.status !== 'pending' && existing.status !== 'pending_review') {
    throw new Error('CONFLICT: This claim has already been finalised.');
  }

  const storedMatch = matchesById.get(existing.match_id);
  if (!storedMatch) throw new Error('NOT_FOUND: Match not found.');

  const nextStatus: ClaimStatus = params.decision === 'approve' ? 'approved' : 'rejected';
  const updated: Claim = {
    ...existing,
    status: nextStatus,
    admin_note: params.note?.trim() || undefined,
    reviewed_by: params.admin.full_name,
    updated_at: new Date().toISOString(),
  };
  claimsById.set(existing.id, updated);

  const lostRep = reportsById.get(storedMatch.lost_report_id);
  const foundRep = reportsById.get(storedMatch.found_report_id);

  if (params.decision === 'approve') {
    storedMatch.status = 'recovered';
    if (lostRep) lostRep.status = 'recovered';
    if (foundRep) foundRep.status = 'recovered';

    notificationsList.unshift(
      buildNotification({
        userId: updated.claimant_id,
        message: `Recovery confirmed by ${params.admin.full_name}!`,
        type: 'recovery_confirmed',
        relatedMatchId: storedMatch.id,
      }),
    );
  } else {
    storedMatch.status = 'pending';
    if (lostRep) lostRep.status = 'matched';
  }

  return updated;
}

export function fetchTestAdminOverview(admin: Profile) {
  const matches = getTestEnrichedMatches(admin);
  const claims = Array.from(claimsById.values()).map((c) => {
    const match = matches.find((m) => m.id === c.match_id) ?? null;
    const secret = match ? secretsByReportId.get(match.found_report_id) ?? null : null;
    return { ...c, match, secret_details: secret };
  });
  return {
    claims,
    reports: fetchTestReports(),
    matches,
  };
}

export function fetchTestNotifications(userId: string): Notification[] {
  return notificationsList.filter((n) => n.user_id === userId);
}

export function markTestNotificationsRead(userId: string, id?: string): void {
  for (const n of notificationsList) {
    if (n.user_id === userId && (!id || n.id === id)) {
      n.is_read = true;
    }
  }
}
