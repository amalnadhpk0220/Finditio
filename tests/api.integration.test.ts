import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../server/app.ts';
import { resetTestStore } from '../server/services/testStore.ts';

describe('API Integration Workflow (Offline Deterministic)', () => {
  beforeEach(() => {
    resetTestStore();
  });

  it('returns 200 OK and helmet security headers on GET /api/health', async () => {
    const app = await createApp({ enableVite: false });
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('blocks sensitive paths such as /.env and /server.ts with 404', async () => {
    const app = await createApp({ enableVite: false });
    const envRes = await request(app).get('/.env');
    const serverRes = await request(app).get('/server.ts');

    expect(envRes.status).toBe(404);
    expect(serverRes.status).toBe(404);
  });

  it('returns HTTP 400 validation_error on malformed POST /api/reports and /api/analyze', async () => {
    const app = await createApp({ enableVite: false });
    const agent = request.agent(app);

    const regRes = await agent.post('/api/auth/register').send({
      full_name: 'Test Student',
      campus_id: 'STUDENT001',
      email: 'student@campus.edu',
      password: 'Password123!',
    });
    expect(regRes.status).toBe(201);

    const badReport = await agent.post('/api/reports').send({
      type: 'broken',
      item_name: '',
      description: '',
      location: '',
    });
    expect(badReport.status).toBe(400);
    expect(badReport.body.error.code).toBe('validation_error');
    expect(badReport.body.error.details).toBeDefined();

    const badAnalyze = await agent.post('/api/analyze').send({
      imageBase64: '',
      mimeType: 'image/jpeg',
    });
    expect(badAnalyze.status).toBe(400);
    expect(badAnalyze.body.error.code).toBe('validation_error');
  });

  it('executes full multi-agent flow: analyze -> report found/lost -> match scan -> claim -> RBAC -> admin recovery', async () => {
    const app = await createApp({ enableVite: false });
    const finderAgent = request.agent(app);
    const ownerAgent = request.agent(app);
    const adminAgent = request.agent(app);

    // 1. Image Detective analysis endpoint (offline deterministic fallback)
    const analyzeRes = await finderAgent.post('/api/analyze').send({
      imageBase64: Buffer.from('fake-jpeg-bytes').toString('base64'),
      mimeType: 'image/jpeg',
    });
    expect(analyzeRes.status).toBe(200);
    expect(analyzeRes.body.attributes.category).toBe('backpack');

    // 2. Register finder & submit Found report with confidential secret_details
    const finderReg = await finderAgent.post('/api/auth/register').send({
      full_name: 'Sam Finder',
      campus_id: 'STUDENT001',
      email: 'sam@campus.edu',
      password: 'Password123!',
    });
    expect(finderReg.status).toBe(201);

    const nowIso = new Date().toISOString();
    const foundRes = await finderAgent.post('/api/reports').send({
      type: 'found',
      item_name: 'Dark Blue Canvas Backpack',
      category: 'backpack',
      description: 'Found a dark blue canvas backpack with a brass zipper near Science Hall Room 204.',
      image_path: '',
      location: 'Science Hall Room 204',
      event_time: nowIso,
      ai_attributes: analyzeRes.body.attributes,
      secret_details: 'Spiral notebook with initials M.C. and silver locker key inside pocket',
    });
    expect(foundRes.status).toBe(201);
    expect(foundRes.body.report.secret_details).toBeUndefined();

    // 3. Register owner & submit matching Lost report
    const ownerReg = await ownerAgent.post('/api/auth/register').send({
      full_name: 'Maya Owner',
      campus_id: 'CAMPUS123',
      email: 'maya@campus.edu',
      password: 'Password123!',
    });
    expect(ownerReg.status).toBe(201);

    const lostRes = await ownerAgent.post('/api/reports').send({
      type: 'lost',
      item_name: 'Navy Canvas Backpack',
      category: 'backpack',
      description: 'Lost my navy canvas backpack with brass zipper at Science Hall Room 204.',
      image_path: '',
      location: 'Science Hall Room 204',
      event_time: nowIso,
      ai_attributes: analyzeRes.body.attributes,
    });
    expect(lostRes.status).toBe(201);
    expect(lostRes.body.matches.length).toBeGreaterThanOrEqual(1);

    const matchId = lostRes.body.matches[0].id as string;
    expect(lostRes.body.matches[0].score).toBeGreaterThanOrEqual(70);

    // 4. Verify non-admin cannot inspect admin overview (403)
    const forbiddenOverview = await ownerAgent.get('/api/admin/overview');
    expect(forbiddenOverview.status).toBe(403);

    // 5. Owner submits ownership claim
    const claimRes = await ownerAgent.post('/api/claims').send({
      match_id: matchId,
      answers: [
        'Scratch near top handle',
        'Spiral notebook and silver locker key inside pocket',
        'Initials M.C. on spiral notebook',
        'Science Hall Room 204',
      ],
    });
    expect(claimRes.status).toBe(201);
    const claimId = claimRes.body.claim.id as string;
    expect(claimRes.body.claim.ai_review.consistent).toBe(true);

    // 6. Unauthorized anonymous viewer sees redacted claim answers
    const anonMatchRes = await request(app).get(`/api/matches/${matchId}`);
    expect(anonMatchRes.status).toBe(200);
    expect(anonMatchRes.body.match.claim.answers).toEqual([]);
    expect(anonMatchRes.body.match.claim.claimant_email).toBeUndefined();

    // 7. Admin signs in, inspects confidential overview, and approves recovery
    const adminLogin = await adminAgent.post('/api/auth/login').send({
      email: 'admin@campus.edu',
      password: 'AdminPass123!',
    });
    expect(adminLogin.status).toBe(200);
    expect(adminLogin.body.profile.role).toBe('admin');

    const adminOverview = await adminAgent.get('/api/admin/overview');
    expect(adminOverview.status).toBe(200);
    expect(adminOverview.body.claims[0].secret_details).toContain('Spiral notebook');

    const approveRes = await adminAgent.post(`/api/recovery/${claimId}`).send({
      decision: 'approve',
      note: 'Verified student ID at Campus Service Desk.',
    });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.claim.status).toBe('approved');

    const finalMatchRes = await ownerAgent.get(`/api/matches/${matchId}`);
    expect(finalMatchRes.status).toBe(200);
    expect(finalMatchRes.body.match.status).toBe('recovered');
  });

  it('enforces admin RBAC on POST /api/auth/admin-login (401 invalid, 403 student, 200 admin)', async () => {
    const app = await createApp({ enableVite: false });
    const adminAgent = request.agent(app);

    await request(app).post('/api/auth/register').send({
      full_name: 'Regular Student',
      campus_id: 'STUDENT001',
      email: 'regular@campus.edu',
      password: 'Password123!',
    });

    const wrongPass = await adminAgent.post('/api/auth/admin-login').send({
      email: 'admin@campus.edu',
      password: 'WrongPassword!',
    });
    expect(wrongPass.status).toBe(401);

    const nonAdmin = await adminAgent.post('/api/auth/admin-login').send({
      email: 'regular@campus.edu',
      password: 'Password123!',
    });
    expect(nonAdmin.status).toBe(403);
    expect(nonAdmin.body.error.code).toBe('admin_only');

    const validAdmin = await adminAgent.post('/api/auth/admin-login').send({
      email: 'admin@campus.edu',
      password: 'AdminPass123!',
    });
    expect(validAdmin.status).toBe(200);
    expect(validAdmin.body.profile.role).toBe('admin');

    const overview = await adminAgent.get('/api/admin/overview');
    expect(overview.status).toBe(200);
  });
});
