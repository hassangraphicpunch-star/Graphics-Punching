import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import crypto from 'node:crypto';
import http from 'node:http';
import request from 'supertest';
import app, {
  configureStorageForTests,
  resetInMemoryStateForTests,
  setGeminiClientForTests,
  setMailTransporterForTests,
  normalizeEmailAttachment,
  flushBackgroundTasksForTests,
} from '../server';

const ORIGINAL_ENV = { ...process.env };

function extractSessionCookie(setCookieHeaders: string[] | string | undefined): string {
  const headers = Array.isArray(setCookieHeaders)
    ? setCookieHeaders
    : setCookieHeaders
    ? [setCookieHeaders]
    : [];
  const sessionCookie = headers.find((c) => c.startsWith('gp_admin_session='));
  return sessionCookie ? sessionCookie.split(';')[0] : '';
}

describe('Graphics Punching Security, Persistence, Chatbot, AI & Email API', () => {
  beforeEach(() => {
    process.env = { ...ORIGINAL_ENV };
    delete process.env.ADMIN_PASSWORD;
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.NETLIFY;
    process.env.NODE_ENV = 'test';
    process.env.SESSION_SECRET = 'test-session-secret-graphics-punching-2026';

    configureStorageForTests({ forceLocalInMemory: true });
    resetInMemoryStateForTests();
    setGeminiClientForTests(null);
    setMailTransporterForTests(null);
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
    configureStorageForTests({});
    setGeminiClientForTests(null);
    setMailTransporterForTests(null);
  });

  describe('1. Admin Authentication & Session Management', () => {
    it('supports first-run password setup, blocks duplicate setup, and issues signed HttpOnly cookie + token', async () => {
      const statusBefore = await request(app).get('/api/admin/auth/status');
      expect(statusBefore.status).toBe(200);
      expect(statusBefore.body.requiresSetup).toBe(true);
      expect(statusBefore.body.authenticated).toBe(false);

      const setupWeak = await request(app)
        .post('/api/admin/auth/setup')
        .send({ password: 'short' });
      expect(setupWeak.status).toBe(400);

      const setupRes = await request(app)
        .post('/api/admin/auth/setup')
        .send({ password: 'StrongAdminPassword!2026' });
      expect(setupRes.status).toBe(200);
      expect(setupRes.body.success).toBe(true);
      expect(typeof setupRes.body.token).toBe('string');

      const cookie = extractSessionCookie(setupRes.headers['set-cookie']);
      expect(cookie).toContain('gp_admin_session=');

      const duplicateSetup = await request(app)
        .post('/api/admin/auth/setup')
        .send({ password: 'AnotherPassword123' });
      expect(duplicateSetup.status).toBe(409);

      const badLogin = await request(app)
        .post('/api/admin/auth/login')
        .send({ password: 'WrongPassword123' });
      expect(badLogin.status).toBe(401);

      const goodLogin = await request(app)
        .post('/api/admin/auth/login')
        .send({ password: 'StrongAdminPassword!2026' });
      expect(goodLogin.status).toBe(200);
      expect(goodLogin.body.token).toBeTruthy();

      const adminDataOk = await request(app)
        .get('/api/admin/data')
        .set('Authorization', `Bearer ${goodLogin.body.token}`);
      expect(adminDataOk.status).toBe(200);

      const logoutRes = await request(app)
        .post('/api/admin/auth/logout')
        .set('Authorization', `Bearer ${goodLogin.body.token}`);
      expect(logoutRes.status).toBe(200);

      const revokedRes = await request(app)
        .get('/api/admin/data')
        .set('Authorization', `Bearer ${goodLogin.body.token}`);
      expect(revokedRes.status).toBe(401);
    });

    it('supports ADMIN_PASSWORD env login and password rotation for persisted scrypt accounts', async () => {
      await request(app)
        .post('/api/admin/auth/setup')
        .send({ password: 'InitialAdminPass!1' });

      const login1 = await request(app)
        .post('/api/admin/auth/login')
        .send({ password: 'InitialAdminPass!1' });
      expect(login1.status).toBe(200);

      const changeRes = await request(app)
        .post('/api/admin/auth/change-password')
        .set('Authorization', `Bearer ${login1.body.token}`)
        .send({
          currentPassword: 'InitialAdminPass!1',
          newPassword: 'RotatedAdminPass!2',
        });
      expect(changeRes.status).toBe(200);
      expect(changeRes.body.token).toBeTruthy();

      const oldPassLogin = await request(app)
        .post('/api/admin/auth/login')
        .send({ password: 'InitialAdminPass!1' });
      expect(oldPassLogin.status).toBe(401);

      const newPassLogin = await request(app)
        .post('/api/admin/auth/login')
        .send({ password: 'RotatedAdminPass!2' });
      expect(newPassLogin.status).toBe(200);

      process.env.ADMIN_PASSWORD = 'EnvManagedPassword!99';
      const envStatus = await request(app).get('/api/admin/auth/status');
      expect(envStatus.body.envManaged).toBe(true);
      expect(envStatus.body.requiresSetup).toBe(false);

      const envLogin = await request(app)
        .post('/api/admin/auth/login')
        .send({ password: 'EnvManagedPassword!99' });
      expect(envLogin.status).toBe(200);
    });
  });

  describe('2. Protected Routes & Authentication Bypass Prevention', () => {
    it('rejects unauthenticated and forged bypass headers/tokens across every admin endpoint', async () => {
      const randomHex64 = 'a'.repeat(64);
      const bypassAttempts = [
        {},
        { Authorization: 'Bearer admin-authenticated' },
        { 'X-Admin-Auth': 'admin-authenticated' },
        { 'X-Admin-Auth': randomHex64 },
        { 'X-Admin-Portal': 'true' },
        { Cookie: 'gp_admin_auth=true' },
        { Cookie: `gp_admin_auth=${randomHex64}` },
      ];

      const protectedPosts = [
        '/api/admin/reset',
        '/api/reset',
        '/api/publish',
        '/api/site/publish',
        '/api/admin/publish',
        '/api/site/data',
        '/api/email/send',
        '/api/gemini/email-assistant',
        '/api/chatbot/reply',
        '/api/leads/update',
        '/api/events',
      ];

      for (const headers of bypassAttempts) {
        const getAdminData = await request(app).get('/api/admin/data').set(headers);
        expect(getAdminData.status).toBe(401);

        const getConvs = await request(app).get('/api/chatbot/conversations').set(headers);
        expect(getConvs.status).toBe(401);

        const getAdminSse = await request(app).get('/api/site/events?role=admin').set(headers);
        expect(getAdminSse.status).toBe(401);

        for (const route of protectedPosts) {
          const res = await request(app).post(route).set(headers).send({});
          expect(res.status).toBe(401);
        }
      }

      // GET /api/reset must not reset DB
      const getReset = await request(app).get('/api/reset');
      expect(getReset.status).toBe(404);
    });

    it('sanitizes adminAuthHash, leads, and emailLogs from public GET /api/site/data', async () => {
      await request(app)
        .post('/api/admin/auth/setup')
        .send({ password: 'SecretAdminPassword!1' });

      await request(app).post('/api/leads/submit').send({
        name: 'Private Customer',
        email: 'customer@private-shop.com',
        phone: '555-0199',
        serviceInterested: 'Vector Artwork',
      });

      const publicRes = await request(app).get('/api/site/data');
      expect(publicRes.status).toBe(200);
      expect(publicRes.body.data.settings.adminAuthHash).toBeUndefined();
      expect(publicRes.body.data.leads).toBeUndefined();
      expect(publicRes.body.data.emailLogs).toBeUndefined();
    });
  });

  describe('3. Strict CORS Allowlist', () => {
    it('blocks untrusted cross-origin API requests with 403 and allows approved production origins', async () => {
      const evilRes = await request(app)
        .get('/api/site/data')
        .set('Origin', 'https://evil-attacker.example');
      expect(evilRes.status).toBe(403);

      const allowedRes = await request(app)
        .get('/api/site/data')
        .set('Origin', 'https://www.graphicspunching.com');
      expect(allowedRes.status).toBe(200);
      expect(allowedRes.headers['access-control-allow-origin']).toBe('https://www.graphicspunching.com');
    });
  });

  describe('4. Database Failure Propagation (No Silent Memory Fallback)', () => {
    it('returns HTTP 503 when Supabase is required in production without credentials', async () => {
      configureStorageForTests({ forceLocalInMemory: false });
      process.env.NETLIFY = 'true';

      const healthRes = await request(app).get('/api/health');
      expect(healthRes.status).toBe(503);
      expect(healthRes.body.dbConnected).toBe(false);

      const siteRes = await request(app).get('/api/site/data');
      expect(siteRes.status).toBe(503);

      const chatRes = await request(app)
        .post('/api/chatbot/message')
        .send({ visitorId: 'vis-prod-test', message: 'Hello?' });
      expect(chatRes.status).toBe(503);
    });

    it('returns HTTP 503 when Supabase query fails with database error', async () => {
      process.env.SUPABASE_URL = 'https://example-project.supabase.co';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'fake-service-role-key';
      configureStorageForTests({
        forceLocalInMemory: false,
        supabaseFetchOverride: async () =>
          new Response(JSON.stringify({ message: 'permission denied for table site_state' }), {
            status: 500,
            headers: { 'Content-Type': 'application/json' },
          }),
      });

      const siteRes = await request(app).get('/api/site/data');
      expect(siteRes.status).toBe(503);
      expect(siteRes.body.success).toBe(false);
    });
  });

  describe('5. Cross-Browser Visitor Chat Persistence & Ownership Isolation', () => {
    it('persists visitor messages, enforces visitor ownership, and delivers admin replies end-to-end', async () => {
      await request(app)
        .post('/api/admin/auth/setup')
        .send({ password: 'AdminChatPassword!1' });
      const loginRes = await request(app)
        .post('/api/admin/auth/login')
        .send({ password: 'AdminChatPassword!1' });
      const adminToken = loginRes.body.token;

      // Visitor sends message from Browser A
      const visitorSend = await request(app)
        .post('/api/chatbot/message')
        .send({
          id: 'msg-edge-001',
          conversationId: 'conv-edge-001',
          visitorId: 'visitor-edge-001',
          visitorName: 'Visitor #0001',
          message: 'Need 3D puff cap digitizing quote',
          role: 'user',
        });
      expect(visitorSend.status).toBe(200);
      expect(visitorSend.body.success).toBe(true);
      expect(visitorSend.body.conversation.status).toBe('open');
      expect(visitorSend.body.conversation.unreadForAdmin).toBe(1);

      // Forged admin/assistant role from unauthenticated caller is rejected
      const forgedRole = await request(app)
        .post('/api/chatbot/message')
        .send({
          conversationId: 'conv-edge-001',
          visitorId: 'visitor-edge-001',
          message: 'Spoofed reply',
          role: 'admin',
        });
      expect(forgedRole.status).toBe(403);

      // Cross-visitor hijack is rejected
      const otherVisitorRead = await request(app).get(
        '/api/chatbot/conversation?conversationId=conv-edge-001&visitorId=visitor-attacker'
      );
      expect(otherVisitorRead.status).toBe(403);

      const otherVisitorPost = await request(app)
        .post('/api/chatbot/message')
        .send({
          conversationId: 'conv-edge-001',
          visitorId: 'visitor-attacker',
          message: 'Injected into someone else chat',
          role: 'user',
        });
      expect(otherVisitorPost.status).toBe(403);

      // Admin in Chrome fetches inbox and sees message
      const adminInbox = await request(app)
        .get('/api/chatbot/conversations')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(adminInbox.status).toBe(200);
      expect(adminInbox.body.conversations).toHaveLength(1);
      expect(adminInbox.body.conversations[0].messages[0].content).toBe(
        'Need 3D puff cap digitizing quote'
      );

      // Admin sends reply
      const adminReply = await request(app)
        .post('/api/chatbot/reply')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          conversationId: 'conv-edge-001',
          replyText: 'Flat $15 for 3D puff cap digitizing with 4-hour rush available!',
        });
      expect(adminReply.status).toBe(200);
      expect(adminReply.body.conversation.unreadForVisitor).toBe(1);
      expect(adminReply.body.conversation.unreadForAdmin).toBe(0);

      // Visitor in Browser A retrieves admin reply via conversation endpoint
      const visitorPoll = await request(app).get(
        '/api/chatbot/conversation?conversationId=conv-edge-001&visitorId=visitor-edge-001'
      );
      expect(visitorPoll.status).toBe(200);
      expect(visitorPoll.body.conversation.messages).toHaveLength(2);
      expect(visitorPoll.body.conversation.messages[1].role).toBe('admin');
    });
  });

  describe('6. Gemini 4 Hydrogen AI Integration & Honest Failure', () => {
    it('returns 503 when Gemini API key is not configured instead of fabricated AI text', async () => {
      delete process.env.GEMINI_API_KEY;
      delete process.env.GOOGLE_API_KEY;
      const res = await request(app)
        .post('/api/gemini/chat')
        .send({ messages: [{ role: 'user', content: 'What are your cap rates?' }] });
      expect(res.status).toBe(503);
      expect(res.body.success).toBe(false);
    });

    it('invokes gemini-4-hydrogen without temperature and persists assistant reply for visitor conversation', async () => {
      let capturedArgs: any = null;
      setGeminiClientForTests({
        models: {
          generateContent: async (args: any) => {
            capturedArgs = args;
            return { text: 'Left chest and cap digitizing is $15 flat with 12-24h delivery.' };
          },
        },
      });

      await request(app).post('/api/chatbot/message').send({
        conversationId: 'conv-ai-1',
        visitorId: 'visitor-ai-1',
        message: 'How much is cap digitizing?',
        role: 'user',
      });

      const chatRes = await request(app)
        .post('/api/gemini/chat')
        .send({
          conversationId: 'conv-ai-1',
          visitorId: 'visitor-ai-1',
          messages: [{ role: 'user', content: 'How much is cap digitizing?' }],
        });
      expect(chatRes.status).toBe(200);
      expect(chatRes.body.success).toBe(true);
      expect(chatRes.body.modelUsed).toBe('gemini-4-hydrogen');
      expect(capturedArgs.model).toBe('gemini-4-hydrogen');
      expect(capturedArgs.config?.temperature).toBeUndefined();
      expect(chatRes.body.assistantMessage?.role).toBe('assistant');
    });

    it('returns 502 when Gemini upstream throws an error', async () => {
      setGeminiClientForTests({
        models: {
          generateContent: async () => {
            throw new Error('Upstream quota exceeded');
          },
        },
      });
      const chatRes = await request(app)
        .post('/api/gemini/chat')
        .send({ messages: [{ role: 'user', content: 'Hello' }] });
      expect(chatRes.status).toBe(502);
      expect(chatRes.body.success).toBe(false);
    });
  });

  describe('7. Real Email Dispatch, Attachment Buffers & Lead Notification', () => {
    it('converts base64 data URL attachments to binary Buffers', () => {
      const normalized = normalizeEmailAttachment({
        name: 'proof.txt',
        type: 'text/plain',
        data: `data:text/plain;base64,${Buffer.from('DST-STITCH-DATA').toString('base64')}`,
      });
      expect(Buffer.isBuffer(normalized.content)).toBe(true);
      expect(normalized.content.toString('utf8')).toBe('DST-STITCH-DATA');
      expect(normalized.filename).toBe('proof.txt');
    });

    it('dispatches admin emails with Buffer attachments and logs sent status', async () => {
      await request(app)
        .post('/api/admin/auth/setup')
        .send({ password: 'EmailAdminPassword!1' });
      const login = await request(app)
        .post('/api/admin/auth/login')
        .send({ password: 'EmailAdminPassword!1' });
      const adminToken = login.body.token;

      let sentMailPayload: any = null;
      setMailTransporterForTests({
        sendMail: async (mail: any) => {
          sentMailPayload = mail;
          return { messageId: '<smtp-msg-123@graphicspunching.com>' };
        },
      });

      const sendRes = await request(app)
        .post('/api/email/send')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          to: 'client@apparelshop.example',
          recipientName: 'Client Shop',
          subject: 'Your DST File',
          body: 'Attached is your machine-tested DST file.',
          attachments: [
            {
              name: 'logo.dst',
              type: 'application/octet-stream',
              size: 128,
              data: `data:application/octet-stream;base64,${Buffer.from('TAJIMA-DST').toString('base64')}`,
            },
          ],
        });

      expect(sendRes.status).toBe(200);
      expect(sendRes.body.deliveryStatus).toBe('sent');
      expect(Buffer.isBuffer(sentMailPayload.attachments[0].content)).toBe(true);

      const adminData = await request(app)
        .get('/api/admin/data')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(adminData.body.data.emailLogs).toHaveLength(1);
      expect(adminData.body.data.emailLogs[0].status).toBe('sent');
    });

    it('records customer quote leads and delivers notification email when SMTP is active', async () => {
      let sentMailCount = 0;
      setMailTransporterForTests({
        sendMail: async () => {
          sentMailCount++;
          return { messageId: '<lead-msg-01@graphicspunching.com>' };
        },
      });

      const leadRes = await request(app)
        .post('/api/leads/submit')
        .send({
          name: 'Alex Rivera',
          email: 'alex@printshop.example',
          phone: '555-1234',
          serviceInterested: 'Embroidery Digitizing',
          projectDetails: 'Left chest crest 3.5 inches',
          estimateTotal: 15,
        });

      expect(leadRes.status).toBe(200);
      expect(leadRes.body.success).toBe(true);
      expect(leadRes.body.emailDeliveryStatus).toBe('sent');
      expect(sentMailCount).toBe(1);
    });
  });

  describe('8. Admin Auth Legacy Hash Compatibility, Recovery & SSE Query Token', () => {
    it('authenticates legacy stored SHA-256 admin password hashes in Supabase, preserves hash on bad login, and upgrades to scrypt', async () => {
      const legacyPassword = 'LegacyStudioPassword2025!';
      const legacySha256Hex = crypto.createHash('sha256').update(legacyPassword).digest('hex');

      let storedRow: any = {
        id: 'production',
        settings: {
          adminAuthHash: legacySha256Hex,
        },
        portfolio_items: [],
        leads: [],
        email_logs: [],
        version: 1,
        published_at: new Date().toISOString(),
      };

      process.env.SUPABASE_URL = 'https://mock-project.supabase.co';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'mock-service-role-key';

      configureStorageForTests({
        forceLocalInMemory: false,
        supabaseFetchOverride: async (input: any, init?: any) => {
          const urlStr = String(input);
          if (urlStr.includes('/rest/v1/site_state')) {
            if (!init?.method || init.method === 'GET') {
              return new Response(JSON.stringify([storedRow]), {
                status: 200,
                headers: { 'Content-Type': 'application/json' },
              });
            }
            if (init.method === 'POST') {
              const payload = JSON.parse(String(init.body || '{}'));
              storedRow = { ...storedRow, ...payload };
              return new Response(JSON.stringify([storedRow]), {
                status: 200,
                headers: { 'Content-Type': 'application/json' },
              });
            }
          }
          return new Response('[]', {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        },
      });

      // Wrong password must return 401 and NOT overwrite legacy hash
      const badLogin = await request(app)
        .post('/api/admin/auth/login')
        .send({ password: 'WrongPassword123' });
      expect(badLogin.status).toBe(401);
      expect(storedRow.settings.adminAuthHash).toBe(legacySha256Hex);

      // Valid legacy password succeeds AND upgrades stored hash to scrypt$
      const okLogin = await request(app)
        .post('/api/admin/auth/login')
        .send({ password: legacyPassword });
      expect(okLogin.status).toBe(200);
      expect(okLogin.body.success).toBe(true);
      expect(String(storedRow.settings.adminAuthHash).startsWith('scrypt$')).toBe(true);

      // Subsequent login against upgraded scrypt$ hash also succeeds
      const secondLogin = await request(app)
        .post('/api/admin/auth/login')
        .send({ password: legacyPassword });
      expect(secondLogin.status).toBe(200);
      expect(secondLogin.body.success).toBe(true);
    });

    it('supports SMTP-verified admin password recovery and rejects replay codes', async () => {
      await request(app)
        .post('/api/admin/auth/setup')
        .send({ password: 'OriginalAdminPassword!1' });

      let resetMail: any = null;
      setMailTransporterForTests({
        sendMail: async (mail: any) => {
          resetMail = mail;
          return { messageId: '<reset-code@graphicspunching.com>' };
        },
      });

      const reqReset = await request(app)
        .post('/api/admin/auth/request-reset')
        .send({});
      expect(reqReset.status).toBe(200);
      expect(reqReset.body.success).toBe(true);
      expect(resetMail?.text).toBeTruthy();

      // Code must never be leaked in HTTP response
      expect(JSON.stringify(reqReset.body)).not.toMatch(/RECOVERY CODE:/);

      const codeMatch = String(resetMail.text).match(/RECOVERY CODE:\s*([A-Z0-9]{8})/);
      expect(codeMatch).not.toBeNull();
      const recoveryCode = codeMatch![1];

      const confirmRes = await request(app)
        .post('/api/admin/auth/confirm-reset')
        .send({
          resetToken: reqReset.body.resetToken,
          code: recoveryCode,
          newPassword: 'RecoveredAdminPassword!2',
        });
      expect(confirmRes.status).toBe(200);
      expect(confirmRes.body.success).toBe(true);
      expect(confirmRes.body.token).toBeTruthy();

      // Replay must be rejected
      const replayRes = await request(app)
        .post('/api/admin/auth/confirm-reset')
        .send({
          resetToken: reqReset.body.resetToken,
          code: recoveryCode,
          newPassword: 'AnotherPassword!3',
        });
      expect(replayRes.status).toBe(401);

      // Login works with new password and fails with old password
      const oldLogin = await request(app)
        .post('/api/admin/auth/login')
        .send({ password: 'OriginalAdminPassword!1' });
      expect(oldLogin.status).toBe(401);

      const newLogin = await request(app)
        .post('/api/admin/auth/login')
        .send({ password: 'RecoveredAdminPassword!2' });
      expect(newLogin.status).toBe(200);
    });

    it('authenticates SSE /api/site/events?role=admin&token=... via query token and rejects invalid tokens', async () => {
      await request(app)
        .post('/api/admin/auth/setup')
        .send({ password: 'SseTokenPassword!1' });
      const login = await request(app)
        .post('/api/admin/auth/login')
        .send({ password: 'SseTokenPassword!1' });
      const adminToken = login.body.token;

      const invalidSse = await request(app).get('/api/site/events?role=admin&token=bad-token');
      expect(invalidSse.status).toBe(401);

      const server = http.createServer(app);
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
      try {
        const addr = server.address() as any;
        const packetReceived = await new Promise<string>((resolve, reject) => {
          const req = http.get(
            `http://127.0.0.1:${addr.port}/api/site/events?role=admin&token=${encodeURIComponent(adminToken)}`,
            (res) => {
              expect(res.statusCode).toBe(200);
              let buf = '';
              res.on('data', (chunk) => {
                buf += chunk.toString('utf8');
                if (buf.includes('"type":"connected"')) {
                  req.destroy();
                  res.destroy();
                  resolve(buf);
                }
              });
              res.on('error', () => resolve(buf));
            }
          );
          req.on('error', reject);
        });
        expect(packetReceived).toContain('"type":"connected"');
        expect(packetReceived).toContain('"role":"admin"');
      } finally {
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    });
  });

  describe('9. Non-Blocking Punchy AI Notifications, Exact Template & Retry Recovery', () => {
    it('returns HTTP 200 immediately without awaiting slow SMTP, sends exact email template with deep link, skips non-user roles, and deduplicates retries', async () => {
      process.env.EMAIL_TO = 'graphicspunching264@gmail.com';
      process.env.EMAIL_FROM = 'graphicspunching264@gmail.com';
      process.env.APP_URL = 'https://www.graphicspunching.com';

      await request(app)
        .post('/api/admin/auth/setup')
        .send({ password: 'ChatbotAlertAdmin!1' });
      const login = await request(app)
        .post('/api/admin/auth/login')
        .send({ password: 'ChatbotAlertAdmin!1' });
      const adminToken = login.body.token;

      const dispatchedMails: any[] = [];
      let smtpAttempts = 0;
      setMailTransporterForTests({
        sendMail: async (mail: any) => {
          smtpAttempts++;
          // Delay 350ms on first real attempt + test transient retry recovery
          await new Promise((r) => setTimeout(r, 150));
          if (smtpAttempts === 1) {
            const transientErr: any = new Error('Temporary ETIMEDOUT');
            transientErr.code = 'ETIMEDOUT';
            throw transientErr;
          }
          dispatchedMails.push(mail);
          return { messageId: `<punchy-alert-${smtpAttempts}@graphicspunching.com>` };
        },
      });

      const convId = 'conv-alert-e2e-1';
      const msgId = 'msg-user-e2e-1';
      const startedAt = Date.now();
      const postRes = await request(app)
        .post('/api/chatbot/message')
        .send({
          id: msgId,
          conversationId: convId,
          visitorId: 'visitor-alert-1',
          visitorName: 'Sarah Jenkins',
          visitorEmail: 'sarah@embroiderystudio.example',
          message: 'Need 500 left-chest DST logos digitized by Friday.',
          role: 'user',
          sessionInfo: {
            url: 'https://www.graphicspunching.com/pricing',
          },
        });
      const elapsedMs = Date.now() - startedAt;

      expect(postRes.status).toBe(200);
      expect(postRes.body.success).toBe(true);
      expect(elapsedMs).toBeLessThan(200);
      expect(postRes.body.adminAlert?.deliveryStatus).toBe('queued');

      // Duplicate retry with identical message ID must not append duplicate message or trigger extra email
      const retryRes = await request(app)
        .post('/api/chatbot/message')
        .send({
          id: msgId,
          conversationId: convId,
          visitorId: 'visitor-alert-1',
          visitorName: 'Sarah Jenkins',
          visitorEmail: 'sarah@embroiderystudio.example',
          message: 'Need 500 left-chest DST logos digitized by Friday.',
          role: 'user',
        });
      expect(retryRes.status).toBe(200);
      expect(retryRes.body.deduplicated).toBe(true);

      // Assistant / admin messages must NOT send notification emails
      await request(app)
        .post('/api/chatbot/message')
        .send({
          id: 'msg-assistant-e2e-1',
          conversationId: convId,
          visitorId: 'visitor-alert-1',
          message: 'Sure! Our left-chest flat rate is $10.',
          role: 'assistant',
        });

      await flushBackgroundTasksForTests();

      // Should have retried transient failure once and delivered exactly 1 email
      expect(smtpAttempts).toBe(2);
      expect(dispatchedMails).toHaveLength(1);

      const alertMail = dispatchedMails[0];
      expect(alertMail.to).toBe('graphicspunching264@gmail.com');
      expect(alertMail.subject).toBe('New Punchy AI Customer Message — Graphics Punching');
      expect(alertMail.text).toContain('Sarah Jenkins');
      expect(alertMail.text).toContain('sarah@embroiderystudio.example');
      expect(alertMail.text).toContain(convId);
      expect(alertMail.text).toContain('Need 500 left-chest DST logos digitized by Friday.');
      expect(alertMail.text).toContain('https://www.graphicspunching.com');
      expect(alertMail.text).toContain(`https://www.graphicspunching.com/admin/#/live-chat?conv=${convId}`);

      // Verify single user message persisted and email log recorded as 'sent'
      const convRes = await request(app)
        .get(`/api/chatbot/conversations`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(convRes.status).toBe(200);
      const savedConv = convRes.body.conversations.find((c: any) => c.id === convId);
      expect(savedConv.unreadForAdmin).toBe(1);
      expect(savedConv.messages.filter((m: any) => m.role === 'user')).toHaveLength(1);

      const adminData = await request(app)
        .get('/api/admin/data')
        .set('Authorization', `Bearer ${adminToken}`);
      const alertLog = adminData.body.data.emailLogs.find(
        (l: any) => l.subject === 'New Punchy AI Customer Message — Graphics Punching'
      );
      expect(alertLog?.status).toBe('sent');
    });
  });
});
