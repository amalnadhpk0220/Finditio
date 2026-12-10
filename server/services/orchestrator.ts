import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  AgentActivityEvent,
  AgentName,
  AiAttributes,
  Claim,
  ClaimReview,
  ClaimStatus,
  EnrichedMatch,
  MatchStatus,
  Notification,
  Profile,
  Report,
  ReportStatus,
  ReportType,
} from '../../src/types.ts';
import { analyzeImage } from '../agents/imageDetective.ts';
import { computeBreakdown, preFilterCandidatePair, scorePair } from '../agents/matchingDetective.ts';
import { generateQuestions, reviewClaim, STATIC_QUESTIONS } from '../agents/verificationDetective.ts';
import { isTestEnv } from '../security/middleware.ts';
import { redactMatchForViewer, redactReport } from '../security/redactor.ts';
import { getAdminClient, getAnonClient, getPrivilegedOrUserClient } from './supabase.ts';
import {
  confirmTestRecovery,
  fetchTestAdminOverview,
  fetchTestNotifications,
  fetchTestReports,
  getTestEnrichedMatches,
  getTestProfileByToken,
  getTestSingleEnrichedMatch,
  getTestCampusWhitelist,
  scanTestMatches,
  submitTestClaim,
} from './testStore.ts';

const UPLOAD_DIR = path.resolve(process.cwd(), '.data', 'uploads');
const activityLog: AgentActivityEvent[] = [];
const questionCache = new Map<string, string[]>();

/**
 * Returns recent multi-agent orchestration activity events.
 */
export function getAgentActivity(): AgentActivityEvent[] {
  return activityLog;
}

/**
 * Clears in-memory orchestration logs and cached verification prompts.
 */
export function clearActivityLog(): void {
  activityLog.length = 0;
  questionCache.clear();
}

export function recordActivity(
  agent: AgentName,
  action: string,
  detail: string,
  status: 'completed' | 'warning' | 'error' = 'completed',
): void {
  activityLog.unshift({
    id: `act-${crypto.randomUUID().slice(0, 8)}`,
    agent,
    action,
    detail,
    status,
    created_at: new Date().toISOString(),
  });
  if (activityLog.length > 40) {
    activityLog.length = 40;
  }
}

export async function resolveImageUrl(db: SupabaseClient, imagePath: string | null | undefined): Promise<string> {
  const raw = (imagePath ?? '').trim();
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw) || raw.startsWith('/uploads/') || /^data:image\/(jpeg|jpg|png|webp);base64,/i.test(raw)) {
    return raw;
  }
  if (!raw.startsWith('storage://item-images/') && !/^[a-zA-Z0-9_/-]+\.(jpg|jpeg|png|webp)$/i.test(raw)) {
    return '';
  }
  const objectPath = raw.startsWith('storage://item-images/')
    ? raw.slice('storage://item-images/'.length)
    : raw;

  try {
    const { data, error } = await db.storage.from('item-images').createSignedUrl(objectPath, 3600);
    if (!error && data?.signedUrl) {
      return data.signedUrl;
    }
    const pub = db.storage.from('item-images').getPublicUrl(objectPath);
    if (pub.data?.publicUrl) return pub.data.publicUrl;
  } catch {
    // Return empty fallback if signing fails
  }
  return '';
}

export async function uploadReportImage(
  db: SupabaseClient,
  userId: string,
  dataUrl: string,
): Promise<string> {
  const raw = dataUrl.trim();
  if (!raw) return '';
  const match = raw.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) {
    if (/^https?:\/\//i.test(raw) || raw.startsWith('/uploads/')) return raw;
    return '';
  }

  const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const base64Body = match[2];
  const ext = mimeType.includes('png') ? 'png' : mimeType.includes('webp') ? 'webp' : 'jpg';
  const buffer = Buffer.from(base64Body, 'base64');
  if (buffer.length > 5 * 1024 * 1024) {
    throw new Error('Image upload exceeds 5 MB limit.');
  }
  const objectPath = `${userId}/${Date.now()}_${crypto.randomUUID().slice(0, 8)}.${ext}`;

  try {
    const { error } = await db.storage.from('item-images').upload(objectPath, buffer, {
      contentType: mimeType,
      upsert: false,
    });
    if (!error) {
      return `storage://item-images/${objectPath}`;
    }
  } catch {
    // Fall back to local upload directory if bucket policy rejects upload
  }

  if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  const filename = `upload_${Date.now()}_${crypto.randomUUID().slice(0, 6)}.${ext}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, filename), buffer);
  return `/uploads/${filename}`;
}

/**
 * Coordinates the Image Detective agent to catalogue physical attributes from an uploaded image.
 */
export async function runImageAnalysis(imageBase64: string, mimeType: string): Promise<AiAttributes> {
  try {
    const attrs = await analyzeImage(imageBase64, mimeType);
    recordActivity(
      'Image Detective',
      'Analysed item photograph via Gemini Vision',
      `Detected "${attrs.category}" (${attrs.colors.join(', ') || 'no dominant colour'}) — ${attrs.summary}`,
    );
    return attrs;
  } catch (err) {
    recordActivity(
      'Image Detective',
      'Image analysis failed',
      err instanceof Error ? err.message : 'Unknown error',
      'error',
    );
    throw err;
  }
}

interface RawReportRow {
  id: string;
  user_id: string;
  type: ReportType;
  item_name: string;
  category: string;
  description: string;
  image_path: string | null;
  location: string;
  event_time: string;
  ai_attributes: AiAttributes | null;
  status: ReportStatus;
  created_at: string;
}

interface RawMatchRow {
  id: string;
  lost_report_id: string;
  found_report_id: string;
  score: number;
  explanation: string;
  status: MatchStatus;
  created_at: string;
}

interface RawClaimRow {
  id: string;
  match_id: string;
  claimant_id: string;
  answers: unknown;
  status: ClaimStatus;
  created_at: string;
  updated_at?: string;
}

function normalizeClaimRow(row: RawClaimRow, profileMap: Map<string, Profile>): Claim {
  const claimant = profileMap.get(row.claimant_id);
  let questions: string[] = [];
  let answers: string[] = [];
  let aiReview: ClaimReview = {
    status: 'unavailable',
    consistent: null,
    flags: [],
    summary: 'Automatic review unavailable.',
  };
  let adminNote: string | undefined;
  let reviewedBy: string | undefined;

  if (Array.isArray(row.answers)) {
    answers = row.answers.map((a) => String(a ?? ''));
  } else if (row.answers && typeof row.answers === 'object') {
    const obj = row.answers as Record<string, unknown>;
    if (Array.isArray(obj.questions)) questions = obj.questions.map((q) => String(q ?? ''));
    if (Array.isArray(obj.answers)) answers = obj.answers.map((a) => String(a ?? ''));
    if (obj.ai_review && typeof obj.ai_review === 'object') {
      aiReview = obj.ai_review as ClaimReview;
    }
    if (typeof obj.admin_note === 'string') adminNote = obj.admin_note;
    if (typeof obj.reviewed_by === 'string') reviewedBy = obj.reviewed_by;
  }

  return {
    id: row.id,
    match_id: row.match_id,
    claimant_id: row.claimant_id,
    claimant_name: claimant?.full_name || 'Campus Member',
    claimant_email: claimant?.email || undefined,
    questions,
    answers,
    ai_review: aiReview,
    status: row.status,
    admin_note: adminNote,
    reviewed_by: reviewedBy,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

async function fetchProfileMap(db: SupabaseClient): Promise<Map<string, Profile>> {
  const map = new Map<string, Profile>();
  try {
    const { data } = await db.from('profiles').select('id,full_name,email,role,created_at');
    for (const row of (data ?? []) as Profile[]) {
      map.set(row.id, row);
    }
  } catch {
    // Ignore if RLS hides other users' profiles
  }
  return map;
}

export async function fetchReports(db: SupabaseClient | null, typeFilter?: ReportType): Promise<Report[]> {
  if (isTestEnv() || !db) {
    return fetchTestReports(typeFilter);
  }

  let query = db
    .from('reports')
    .select('id,user_id,type,item_name,category,description,image_path,location,event_time,ai_attributes,status,created_at')
    .order('created_at', { ascending: false });

  if (typeFilter) {
    query = query.eq('type', typeFilter);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`Supabase reports query failed: ${error.message}`);
  }

  const profileMap = await fetchProfileMap(db);
  const rows = (data ?? []) as RawReportRow[];

  const hydrated = await Promise.all(
    rows.map(async (row) =>
      redactReport({
        ...row,
        image_path: await resolveImageUrl(db, row.image_path),
        reporter_name: profileMap.get(row.user_id)?.full_name || 'Campus Reporter',
      }),
    ),
  );
  return hydrated;
}

async function readSecretForReport(db: SupabaseClient, reportId: string): Promise<string | null> {
  const reader = getAdminClient() ?? db;
  try {
    const { data, error } = await reader
      .from('report_secrets')
      .select('secret_details')
      .eq('report_id', reportId)
      .limit(1)
      .maybeSingle();
    if (error || !data) return null;
    return typeof data.secret_details === 'string' ? data.secret_details : null;
  } catch {
    return null;
  }
}

async function insertNotificationSafe(
  db: SupabaseClient,
  params: { userId: string; message: string; primaryType: string; fallbackType: string; relatedMatchId?: string },
): Promise<void> {
  const writer = getAdminClient() ?? db;
  const payload = {
    user_id: params.userId,
    message: params.message,
    type: params.primaryType,
    related_match_id: params.relatedMatchId ?? null,
    is_read: false,
  };
  const { error } = await writer.from('notifications').insert(payload);
  if (error && error.code === '23514') {
    await writer.from('notifications').insert({ ...payload, type: params.fallbackType });
  }
}

/**
 * Orchestrates candidate pre-filtering, Matching Detective scoring, Verification Detective
 * prompt generation, and Notification Detective alerts across open lost/found reports.
 */
export async function scanMatchesForReport(
  userDb: SupabaseClient | null,
  reportId?: string,
  accessToken?: string | null,
  viewer?: Profile | null,
): Promise<EnrichedMatch[]> {
  if (isTestEnv() || !userDb) {
    return scanTestMatches(reportId, viewer, (agent, action, detail) => recordActivity(agent, action, detail));
  }

  const db = getPrivilegedOrUserClient(accessToken) ?? userDb;
  const minScore = Number(process.env.MIN_MATCH_SCORE ?? '40');
  const notifyMin = Number(process.env.NOTIFY_MIN_SCORE ?? '50');

  const allReports = await fetchReports(db);
  const openReports = allReports.filter((r) => r.status !== 'recovered');
  const targets = reportId ? openReports.filter((r) => r.id === reportId) : openReports;

  const { data: existingMatchRows } = await db
    .from('matches')
    .select('id,lost_report_id,found_report_id,score,explanation,status,created_at');
  const existingMatches = (existingMatchRows ?? []) as RawMatchRow[];

  let newMatchCount = 0;

  for (const source of targets) {
    const oppositeType = source.type === 'lost' ? 'found' : 'lost';
    const candidates = openReports.filter(
      (r) => r.type === oppositeType && r.user_id !== source.user_id,
    );

    for (const candidate of candidates) {
      const lost = source.type === 'lost' ? source : candidate;
      const found = source.type === 'found' ? source : candidate;

      if (!preFilterCandidatePair(lost, found)) continue;

      const existing = existingMatches.find(
        (m) => m.lost_report_id === lost.id && m.found_report_id === found.id,
      );
      if (existing && existing.status === 'recovered') continue;

      const scored = await scorePair(lost, found);
      if (scored.score < minScore) continue;

      const foundSecret = await readSecretForReport(db, found.id);
      const questions =
        (existing ? questionCache.get(existing.id) : undefined) ??
        (await generateQuestions(lost, found, foundSecret));

      if (existing) {
        await db
          .from('matches')
          .update({
            score: Math.round(scored.score),
            explanation: scored.explanation,
          })
          .eq('id', existing.id);
        questionCache.set(existing.id, questions);
      } else {
        const { data: inserted, error: insertErr } = await db
          .from('matches')
          .insert({
            lost_report_id: lost.id,
            found_report_id: found.id,
            score: Math.round(scored.score),
            explanation: scored.explanation,
            status: 'pending',
          })
          .select('id,lost_report_id,found_report_id,score,explanation,status,created_at')
          .single();

        if (insertErr || !inserted) {
          recordActivity(
            'Matching Detective',
            'Match persistence skipped',
            insertErr?.message || 'Unable to save match row under current database policy.',
            'warning',
          );
          continue;
        }

        const insertedMatch = inserted as RawMatchRow;
        existingMatches.push(insertedMatch);
        questionCache.set(insertedMatch.id, questions);
        newMatchCount += 1;

        if (lost.status === 'open') {
          await db.from('reports').update({ status: 'matched' }).eq('id', lost.id);
        }
        if (found.status === 'open') {
          await db.from('reports').update({ status: 'matched' }).eq('id', found.id);
        }

        if (scored.score >= notifyMin) {
          await insertNotificationSafe(db, {
            userId: lost.user_id,
            message: `Potential match (${Math.round(scored.score)}% similarity) found for "${lost.item_name}" near ${found.location}.`,
            primaryType: 'match_found',
            fallbackType: 'match',
            relatedMatchId: insertedMatch.id,
          });
          await insertNotificationSafe(db, {
            userId: found.user_id,
            message: `Your found item "${found.item_name}" matched a lost report (${Math.round(scored.score)}% similarity).`,
            primaryType: 'match_found',
            fallbackType: 'match',
            relatedMatchId: insertedMatch.id,
          });
        }

        recordActivity(
          'Matching Detective',
          `Identified ${Math.round(scored.score)}% match`,
          `Paired lost "${lost.item_name}" with found "${found.item_name}".`,
        );
        recordActivity(
          'Verification Detective',
          'Prepared ownership questions',
          `Generated ${questions.length} non-leaking verification prompts for match ${insertedMatch.id.slice(0, 8)}.`,
        );
        if (scored.score >= notifyMin) {
          recordActivity(
            'Notification Detective',
            'Dispatched match alerts',
            `Created match notifications for "${lost.item_name}" and "${found.item_name}".`,
          );
        }
      }
    }
  }

  if (newMatchCount === 0) {
    recordActivity(
      'Central Orchestrator',
      'Completed match scan',
      'Evaluated open lost and found pairs in Supabase; no new candidate matches exceeded threshold.',
    );
  }

  return getEnrichedMatches(db, viewer);
}

export async function getEnrichedMatches(db: SupabaseClient | null, viewer?: Profile | null): Promise<EnrichedMatch[]> {
  if (isTestEnv() || !db) {
    return getTestEnrichedMatches(viewer);
  }

  const [reports, matchRes, claimRes, profileMap] = await Promise.all([
    fetchReports(db),
    db
      .from('matches')
      .select('id,lost_report_id,found_report_id,score,explanation,status,created_at')
      .order('score', { ascending: false }),
    db
      .from('claims')
      .select('id,match_id,claimant_id,answers,status,created_at,updated_at')
      .order('created_at', { ascending: false }),
    fetchProfileMap(db),
  ]);

  if (matchRes.error) {
    throw new Error(`Supabase matches query failed: ${matchRes.error.message}`);
  }

  const reportById = new Map<string, Report>(reports.map((r) => [r.id, r]));
  const claims = ((claimRes.data ?? []) as RawClaimRow[]).map((c) => normalizeClaimRow(c, profileMap));
  const out: EnrichedMatch[] = [];

  for (const m of (matchRes.data ?? []) as RawMatchRow[]) {
    const lost = reportById.get(m.lost_report_id);
    const found = reportById.get(m.found_report_id);
    if (!lost || !found) continue;

    const { breakdown } = computeBreakdown(lost, found);
    const rawClaim = claims.find((c) => c.match_id === m.id) ?? null;
    const cachedQs = questionCache.get(m.id);
    const questions =
      (rawClaim?.questions.length ? rawClaim.questions : undefined) ??
      cachedQs ??
      [...STATIC_QUESTIONS];

    out.push(
      redactMatchForViewer(
        {
          ...m,
          score: Number(m.score),
          breakdown,
          questions,
          lost_report: lost,
          found_report: found,
          claim: rawClaim,
        },
        viewer,
      ),
    );
  }

  return out;
}

export async function getSingleEnrichedMatch(
  db: SupabaseClient | null,
  matchId: string,
  viewer?: Profile | null,
): Promise<EnrichedMatch | null> {
  if (isTestEnv() || !db) {
    return getTestSingleEnrichedMatch(matchId, viewer);
  }

  const matches = await getEnrichedMatches(db, viewer);
  const match = matches.find((m) => m.id === matchId);
  if (!match) return null;

  if (!questionCache.has(match.id) && !match.claim?.questions.length) {
    const secret = await readSecretForReport(db, match.found_report_id);
    const qs = await generateQuestions(match.lost_report, match.found_report, secret);
    questionCache.set(match.id, qs);
    match.questions = qs;
  }
  return match;
}

/**
 * Evaluates and stores an ownership claim via Verification Detective and dispatches notifications.
 */
export async function submitOwnershipClaim(params: {
  db: SupabaseClient | null;
  matchId: string;
  claimant: Profile;
  answers: string[];
}): Promise<Claim> {
  if (isTestEnv() || !params.db) {
    const claim = await submitTestClaim({
      matchId: params.matchId,
      claimant: params.claimant,
      answers: params.answers,
    });
    recordActivity('Verification Detective', 'Evaluated ownership claim', claim.ai_review.summary);
    return claim;
  }

  const match = await getSingleEnrichedMatch(params.db, params.matchId);
  if (!match) throw new Error('NOT_FOUND: Match not found.');
  if (match.status === 'recovered') throw new Error('CONFLICT: This item has already been recovered.');
  if (params.claimant.id === match.found_report.user_id) {
    throw new Error('FORBIDDEN: The finder of an item cannot submit an ownership claim on their own found report.');
  }

  const existing = match.claim;
  if (existing && (existing.status === 'pending' || existing.status === 'pending_review')) {
    throw new Error('CONFLICT: An ownership claim for this match is already awaiting admin review.');
  }

  const writer = getAdminClient() ?? params.db;
  const secret = await readSecretForReport(writer, match.found_report_id);
  const aiReview = await reviewClaim(match.questions, params.answers, secret);
  const trimmedAnswers = params.answers.map((a) => a.trim());

  const { data: inserted, error } = await writer
    .from('claims')
    .insert({
      match_id: match.id,
      claimant_id: params.claimant.id,
      answers: {
        questions: match.questions,
        answers: trimmedAnswers,
        ai_review: aiReview,
      },
      status: 'pending',
    })
    .select('id,match_id,claimant_id,answers,status,created_at,updated_at')
    .single();

  if (error || !inserted) {
    throw new Error(`Failed to persist claim: ${error?.message || 'Unknown database error'}`);
  }

  await writer.from('matches').update({ status: 'claim_submitted' }).eq('id', match.id);
  await writer.from('reports').update({ status: 'claimed' }).eq('id', match.lost_report_id);

  const profileMap = await fetchProfileMap(writer);
  for (const p of profileMap.values()) {
    if (p.role === 'admin') {
      await insertNotificationSafe(writer, {
        userId: p.id,
        message: `New ownership claim submitted by ${params.claimant.full_name} for "${match.found_report.item_name}" (${Math.round(match.score)}% match).`,
        primaryType: 'claim_submitted',
        fallbackType: 'claim',
        relatedMatchId: match.id,
      });
    }
  }
  await insertNotificationSafe(writer, {
    userId: match.found_report.user_id,
    message: `A claimant submitted verification answers for "${match.found_report.item_name}". Campus admin review is in progress.`,
    primaryType: 'claim_submitted',
    fallbackType: 'claim',
    relatedMatchId: match.id,
  });

  recordActivity(
    'Verification Detective',
    'Evaluated ownership claim',
    `Claim by ${params.claimant.full_name}: consistent=${String(aiReview.consistent)}. ${aiReview.summary}`,
    aiReview.flags.length > 0 ? 'warning' : 'completed',
  );
  recordActivity(
    'Notification Detective',
    'Notified admin & finder of claim',
    `Claim ${(inserted as RawClaimRow).id.slice(0, 8)} queued for final admin decision.`,
  );

  return normalizeClaimRow(inserted as RawClaimRow, profileMap);
}

/**
 * Applies an authorised administrator recovery decision (approve or reject) to a claim and linked reports.
 */
export async function confirmClaimRecovery(params: {
  db: SupabaseClient | null;
  claimId: string;
  admin: Profile;
  decision: 'approve' | 'reject';
  note?: string;
}): Promise<Claim> {
  if (isTestEnv() || !params.db) {
    const updated = confirmTestRecovery({
      claimId: params.claimId,
      admin: params.admin,
      decision: params.decision,
      note: params.note,
    });
    recordActivity('Central Orchestrator', `Recovery ${params.decision}`, `Admin ${params.admin.full_name} updated claim ${params.claimId}.`);
    return updated;
  }

  if (params.admin.role !== 'admin') {
    throw new Error('FORBIDDEN: This action requires an admin account.');
  }

  const writer = getAdminClient() ?? params.db;
  const { data: claimData, error: claimErr } = await writer
    .from('claims')
    .select('id,match_id,claimant_id,answers,status,created_at,updated_at')
    .eq('id', params.claimId)
    .single();

  if (claimErr || !claimData) throw new Error('NOT_FOUND: Claim not found.');
  const rawClaim = claimData as RawClaimRow;
  if (rawClaim.status !== 'pending' && rawClaim.status !== 'pending_review') {
    throw new Error('CONFLICT: This claim has already been finalised.');
  }

  const match = await getSingleEnrichedMatch(writer, rawClaim.match_id);
  if (!match) throw new Error('NOT_FOUND: Match not found.');

  const profileMap = await fetchProfileMap(writer);
  const normalized = normalizeClaimRow(rawClaim, profileMap);

  const nextStatus: ClaimStatus = params.decision === 'approve' ? 'approved' : 'rejected';
  const nextAnswersPayload = {
    questions: normalized.questions,
    answers: normalized.answers,
    ai_review: normalized.ai_review,
    admin_note: params.note?.trim() || undefined,
    reviewed_by: params.admin.full_name,
  };

  const { data: updated, error: updateErr } = await writer
    .from('claims')
    .update({
      status: nextStatus,
      answers: nextAnswersPayload,
      updated_at: new Date().toISOString(),
    })
    .eq('id', rawClaim.id)
    .select('id,match_id,claimant_id,answers,status,created_at,updated_at')
    .single();

  if (updateErr || !updated) {
    throw new Error(`Failed to update claim: ${updateErr?.message || 'Database error'}`);
  }

  if (params.decision === 'approve') {
    await writer.from('matches').update({ status: 'recovered' }).eq('id', match.id);
    await writer.from('reports').update({ status: 'recovered' }).eq('id', match.lost_report_id);
    await writer.from('reports').update({ status: 'recovered' }).eq('id', match.found_report_id);

    await insertNotificationSafe(writer, {
      userId: rawClaim.claimant_id,
      message: `Recovery confirmed by ${params.admin.full_name}! You may collect "${match.found_report.item_name}" at the Campus Service Desk.`,
      primaryType: 'recovery_confirmed',
      fallbackType: 'recovery',
      relatedMatchId: match.id,
    });
    await insertNotificationSafe(writer, {
      userId: match.found_report.user_id,
      message: `Confirmed recovery: "${match.found_report.item_name}" has been verified and returned to its owner (${normalized.claimant_name ?? 'claimant'}).`,
      primaryType: 'recovery_confirmed',
      fallbackType: 'recovery',
      relatedMatchId: match.id,
    });

    recordActivity(
      'Central Orchestrator',
      'Confirmed item recovery',
      `${params.admin.full_name} approved claim ${rawClaim.id.slice(0, 8)}; both reports marked recovered.`,
    );
    recordActivity(
      'Notification Detective',
      'Sent recovery confirmation alerts',
      `Notified ${normalized.claimant_name ?? 'owner'} and ${match.found_report.reporter_name ?? 'finder'} of confirmed recovery.`,
    );
  } else {
    await writer.from('matches').update({ status: 'pending' }).eq('id', match.id);
    await writer.from('reports').update({ status: 'matched' }).eq('id', match.lost_report_id);

    await insertNotificationSafe(writer, {
      userId: rawClaim.claimant_id,
      message: `Your ownership claim for "${match.found_report.item_name}" was not approved.${params.note?.trim() ? ` Note: ${params.note.trim()}` : ''}`,
      primaryType: 'claim_rejected',
      fallbackType: 'claim',
      relatedMatchId: match.id,
    });

    recordActivity(
      'Central Orchestrator',
      'Rejected ownership claim',
      `${params.admin.full_name} rejected claim ${rawClaim.id.slice(0, 8)}; match returned to pending state.`,
      'warning',
    );
  }

  return normalizeClaimRow(updated as RawClaimRow, profileMap);
}

export async function fetchAdminOverview(db: SupabaseClient | null, admin?: Profile): Promise<{
  claims: Array<Claim & { match: EnrichedMatch | null; secret_details: string | null }>;
  reports: Report[];
  matches: EnrichedMatch[];
  whitelist: Array<{ campus_id: string; full_name: string; created_at: string }>;
}> {
  if (isTestEnv() || !db) {
    if (!admin) throw new Error('FORBIDDEN: Admin required');
    const testAdmin = fetchTestAdminOverview(admin);
    return { ...testAdmin, whitelist: getTestCampusWhitelist() };
  }

  const reader = getAdminClient() ?? db;
  const [reports, matches, claimRes, secretRes, profileMap] = await Promise.all([
    fetchReports(reader),
    getEnrichedMatches(reader, admin),
    reader
      .from('claims')
      .select('id,match_id,claimant_id,answers,status,created_at,updated_at')
      .order('created_at', { ascending: false }),
    reader.from('report_secrets').select('report_id,secret_details'),
    fetchProfileMap(reader),
  ]);

  let whitelist: Array<{ campus_id: string; full_name: string; created_at: string }> = [];
  try {
    const whitelistRes = await reader
      .from('campus_whitelist')
      .select('campus_id,full_name,created_at')
      .order('created_at', { ascending: false });
    if (!whitelistRes.error && Array.isArray(whitelistRes.data)) {
      whitelist = whitelistRes.data;
    } else {
      whitelist = getTestCampusWhitelist();
    }
  } catch {
    whitelist = getTestCampusWhitelist();
  }

  const secretByReport = new Map<string, string>();
  for (const s of (secretRes.data ?? []) as Array<{ report_id: string; secret_details: string }>) {
    secretByReport.set(s.report_id, s.secret_details);
  }

  const claims = ((claimRes.data ?? []) as RawClaimRow[]).map((row) => {
    const normalized = normalizeClaimRow(row, profileMap);
    const match = matches.find((m) => m.id === normalized.match_id) ?? null;
    const secret = match ? secretByReport.get(match.found_report_id) ?? null : null;
    return {
      ...normalized,
      match,
      secret_details: secret,
    };
  });

  return { claims, reports, matches, whitelist };
}

export async function verifyBearerToken(token: string): Promise<Profile | null> {
  if (isTestEnv()) {
    return getTestProfileByToken(token);
  }

  const anon = getAnonClient();
  const { data, error } = await anon.auth.getUser(token);
  const sbUser = !error ? data.user : null;
  if (!sbUser) return null;

  const db = getPrivilegedOrUserClient(token);
  const { data: existing } = await db
    .from('profiles')
    .select('id,full_name,email,role,created_at')
    .eq('id', sbUser.id)
    .limit(1)
    .maybeSingle();

  if (existing) {
    return existing as Profile;
  }

  const fallbackName =
    (sbUser.user_metadata?.full_name as string | undefined)?.trim() ||
    sbUser.email?.split('@')[0] ||
    'Campus Member';

  const { data: created } = await db
    .from('profiles')
    .upsert(
      {
        id: sbUser.id,
        full_name: fallbackName,
        email: sbUser.email ?? '',
        role: 'user',
      },
      { onConflict: 'id' },
    )
    .select('id,full_name,email,role,created_at')
    .single();

  if (created) return created as Profile;

  return {
    id: sbUser.id,
    full_name: fallbackName,
    email: sbUser.email ?? '',
    role: 'user',
    created_at: new Date().toISOString(),
  };
}

export async function fetchNotificationsForUser(db: SupabaseClient | null, userId: string): Promise<Notification[]> {
  if (isTestEnv() || !db) {
    return fetchTestNotifications(userId);
  }

  const { data, error } = await db
    .from('notifications')
    .select('id,user_id,message,type,related_match_id,is_read,created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(`Supabase notifications query failed: ${error.message}`);
  }
  return (data ?? []) as Notification[];
}

export { getAnonClient };
