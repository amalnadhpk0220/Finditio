import { describe, expect, it } from 'vitest';
import type { Claim, Report } from '../src/types.ts';
import { computeBreakdown, haversineDistanceKm, preFilterCandidatePair } from '../server/agents/matchingDetective.ts';
import {
  analyzeImageSchema,
  createReportSchema,
  sanitizeText,
  submitClaimSchema,
} from '../server/schemas/apiSchemas.ts';
import { redactClaimForViewer, redactReport } from '../server/security/redactor.ts';
import { LruCache } from '../server/services/lruCache.ts';

function makeReport(overrides: Partial<Report>): Report {
  return {
    id: 'rep-1',
    user_id: 'user-1',
    reporter_name: 'Alex',
    type: 'lost',
    item_name: 'Navy Canvas Backpack',
    category: 'backpack',
    description: 'Navy canvas backpack with brass zipper near Science Hall.',
    image_path: '',
    location: 'Science Hall Room 204',
    event_time: '2026-04-10T10:00:00.000Z',
    ai_attributes: {
      category: 'backpack',
      colors: ['navy', 'blue'],
      features: ['brass zipper', 'padded straps'],
      brand: null,
      material: 'canvas',
      condition: 'good',
      text_visible: [],
      summary: 'Dark blue canvas backpack with brass zipper.',
      confidence: 0.92,
    },
    status: 'open',
    created_at: '2026-04-10T10:05:00.000Z',
    ...overrides,
  };
}

describe('Matching Detective spatial math, pre-filtering & weighted scoring', () => {
  it('computes accurate Haversine distance between campus coordinates', () => {
    const sameSpot = haversineDistanceKm(37.4275, -122.1697, 37.4275, -122.1697);
    expect(sameSpot).toBe(0);

    const distKm = haversineDistanceKm(37.4275, -122.1697, 37.4365, -122.1697);
    expect(distKm).toBeGreaterThan(0.95);
    expect(distKm).toBeLessThan(1.05);
  });

  it('pre-filters candidates that are too far apart spatially or temporally', () => {
    const lost = makeReport({ type: 'lost', latitude: 37.4275, longitude: -122.1697 });
    const nearbyFound = makeReport({ id: 'rep-2', user_id: 'user-2', type: 'found', latitude: 37.428, longitude: -122.17 });
    const distantFound = makeReport({ id: 'rep-3', user_id: 'user-2', type: 'found', latitude: 34.0522, longitude: -118.2437 });

    expect(preFilterCandidatePair(lost, nearbyFound)).toBe(true);
    expect(preFilterCandidatePair(lost, distantFound)).toBe(false);
  });

  it('computes deterministic 35/30/20/15 similarity breakdown', () => {
    const lost = makeReport({ type: 'lost' });
    const found = makeReport({
      id: 'rep-2',
      user_id: 'user-2',
      type: 'found',
      item_name: 'Dark Blue Backpack',
      location: 'Science Hall 204',
      event_time: '2026-04-10T10:30:00.000Z',
    });

    const result = computeBreakdown(lost, found);
    expect(result.breakdown.weights).toEqual({
      attributes: 0.35,
      description: 0.3,
      location: 0.2,
      time: 0.15,
    });
    expect(result.score).toBeGreaterThan(75);
    expect(result.score).toBeLessThanOrEqual(100);
  });
});

describe('Bounded LruCache', () => {
  it('evicts the least recently used entry when capacity is reached', () => {
    const cache = new LruCache<string>(2, 60_000);
    cache.set('a', '1');
    cache.set('b', '2');
    expect(cache.get('a')).toBe('1'); // 'a' becomes MRU, 'b' becomes LRU
    cache.set('c', '3');

    expect(cache.get('b')).toBeUndefined();
    expect(cache.get('a')).toBe('1');
    expect(cache.get('c')).toBe('3');
    expect(cache.stats.maxEntries).toBe(2);
  });

  it('expires entries after TTL and computes deterministic SHA-256 keys', async () => {
    const cache = new LruCache<string>(4, 20);
    const k1 = LruCache.sha256Key('prompt-a', 'image/jpeg');
    const k2 = LruCache.sha256Key('prompt-a', 'image/jpeg');
    expect(k1).toBe(k2);
    expect(k1).toHaveLength(64);

    cache.set(k1, 'cached');
    expect(cache.get(k1)).toBe('cached');
    await new Promise((resolve) => setTimeout(resolve, 35));
    expect(cache.get(k1)).toBeUndefined();
  });
});

describe('XSS Sanitization & Zod Input Validation', () => {
  it('strips <script>, HTML tags, and control characters cleanly', () => {
    const dirty = '  Hello <script>alert(1)</script><b>World</b>\u0007\u001F!  ';
    expect(sanitizeText(dirty)).toBe('Hello World!');
  });

  it('rejects malformed payloads with Zod', () => {
    const badReport = createReportSchema.safeParse({
      type: 'invalid_type',
      item_name: '',
      description: 'desc',
      location: 'Library',
    });
    expect(badReport.success).toBe(false);

    const badAnalyze = analyzeImageSchema.safeParse({ imageBase64: '' });
    expect(badAnalyze.success).toBe(false);

    const badClaim = submitClaimSchema.safeParse({ match_id: '', answers: [] });
    expect(badClaim.success).toBe(false);
  });
});

describe('DTO Redactor', () => {
  const sampleClaim: Claim = {
    id: 'claim-1',
    match_id: 'match-1',
    claimant_id: 'owner-1',
    claimant_name: 'Jordan Lee',
    claimant_email: 'jordan@campus.edu',
    questions: ['What was inside?'],
    answers: ['TI-84 calculator with initials J.L.'],
    ai_review: {
      status: 'reviewed',
      consistent: true,
      flags: [],
      summary: 'Matched secret keywords.',
    },
    status: 'pending',
    admin_note: 'Internal review note',
    created_at: '2026-04-10T11:00:00.000Z',
  };

  it('strips confidential answers, email, and AI flags from unauthorized viewers', () => {
    const redacted = redactClaimForViewer(sampleClaim, {
      id: 'other-student',
      full_name: 'Other',
      email: 'other@campus.edu',
      role: 'user',
      created_at: '2026-04-01T00:00:00.000Z',
    });
    expect(redacted.claimant_email).toBeUndefined();
    expect(redacted.answers).toEqual([]);
    expect(redacted.ai_review.consistent).toBeNull();
    expect(redacted.admin_note).toBeUndefined();
  });

  it('preserves full claim details for admin and claimant', () => {
    const forAdmin = redactClaimForViewer(sampleClaim, {
      id: 'admin-1',
      full_name: 'Admin',
      email: 'admin@campus.edu',
      role: 'admin',
      created_at: '2026-04-01T00:00:00.000Z',
    });
    expect(forAdmin.answers).toEqual(['TI-84 calculator with initials J.L.']);
    expect(forAdmin.claimant_email).toBe('jordan@campus.edu');
  });

  it('strips unexpected secret_details property from public Report DTOs', () => {
    const reportWithLeak = {
      ...makeReport({}),
      secret_details: 'Must never appear on report DTOs',
    };
    const cleaned = redactReport(reportWithLeak);
    expect('secret_details' in cleaned).toBe(false);
  });
});
