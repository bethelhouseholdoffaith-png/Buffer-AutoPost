import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { attachAuthContext, registerAuthRoutes } from '../server/authRoutes.js';
import { verifyStripeWebhookSignature } from '../server/billingConfig.js';
import { initDatabase, resetDbClientForTests } from '../server/db.js';
import { initOrganizationSchema, registerOrganizationRoutes, resetOrganizationInitForTests } from '../server/organizationRoutes.js';
import { initWebsiteSchema, registerWebsiteRoutes, resetWebsiteInitForTests } from '../server/websiteRoutes.js';
import { DOC_ARTICLES } from '../src/features/website/docsData.js';
import { FAQ_ENTRIES } from '../src/features/website/faqData.js';
import { parseRoute, routeToPath } from '../src/utils/router.js';

function makeTempDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bufferplus-web-'));
  const filePath = path.join(dir, 'test.db');
  return { dir, url: `file:${filePath}` };
}

async function createTestServer() {
  const app = express();
  app.use(
    express.json({
      verify: (req: any, _res, buf) => {
        req.rawBody = buf;
      },
    })
  );
  app.use(attachAuthContext);
  registerAuthRoutes(app);
  registerOrganizationRoutes(app);
  registerWebsiteRoutes(app);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    baseUrl,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

async function runTests() {
  // 1. Router parsing & serialization across all BufferPlus public routes
  const routeExpectations: Array<[string, any, string]> = [
    ['/', { kind: 'public', slug: 'home' }, '/'],
    ['/features', { kind: 'public', slug: 'features' }, '/features'],
    ['/pricing', { kind: 'public', slug: 'pricing' }, '/pricing'],
    ['/about', { kind: 'public', slug: 'about' }, '/about'],
    ['/contact', { kind: 'public', slug: 'contact' }, '/contact'],
    ['/docs', { kind: 'docs' }, '/docs'],
    ['/docs/connecting-buffer-accounts', { kind: 'docs', docSlug: 'connecting-buffer-accounts' }, '/docs/connecting-buffer-accounts'],
    ['/roadmap', { kind: 'roadmap' }, '/roadmap'],
    ['/suggestions', { kind: 'suggestions' }, '/suggestions'],
    ['/faq', { kind: 'faq' }, '/faq'],
  ];

  for (const [inputPath, parsed, expectedPath] of routeExpectations) {
    assert.deepEqual(parseRoute(inputPath), parsed);
    assert.equal(routeToPath(parsed), expectedPath);
  }
  console.log('✓ BufferPlus public routes & slug round-trip passed');

  // 2. Docs & FAQ completeness check
  assert.equal(DOC_ARTICLES.length, 15, 'Expected all 15 required documentation articles');
  assert.equal(FAQ_ENTRIES.length, 12, 'Expected all 12 required FAQ questions');
  console.log('✓ Documentation (15 guides) & FAQ (12 questions) completeness verified');

  // 3. Backend public capabilities, contact, suggestions, billing & Stripe HMAC webhook tests
  const tmp = makeTempDb();
  const prevDbUrl = process.env.DATABASE_URL;
  const prevResend = process.env.RESEND_API_KEY;
  const prevSupportTo = process.env.SUPPORT_EMAIL_TO;
  const prevStripeKey = process.env.STRIPE_SECRET_KEY;
  const prevWebhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  process.env.DATABASE_URL = tmp.url;
  delete process.env.RESEND_API_KEY;
  delete process.env.SUPPORT_EMAIL_TO;
  delete process.env.STRIPE_SECRET_KEY;
  process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_bufferplus_secret';

  resetDbClientForTests();
  resetOrganizationInitForTests();
  resetWebsiteInitForTests();

  await initDatabase();
  await initOrganizationSchema();
  await initWebsiteSchema();

  const srv = await createTestServer();

  try {
    // Public capabilities endpoint returns BufferPlus brand & honest status
    const capRes = await fetch(`${srv.baseUrl}/api/public/capabilities`);
    assert.equal(capRes.status, 200);
    const capData: any = await capRes.json();
    assert.equal(capData.success, true);
    assert.equal(capData.brand.name, 'BufferPlus');
    assert.equal(capData.brand.tagline, 'Giving Buffer the tools it needs');
    assert.equal(capData.billing.plans.length, 4);
    assert.equal(capData.billing.plans[1].id, 'creator');
    assert.equal(capData.billing.plans[1].monthlyPriceUsd, 15);
    assert.equal(capData.billing.plans[2].id, 'pro');
    assert.equal(capData.billing.plans[2].monthlyPriceUsd, 5);
    assert.equal(capData.billing.providerConfigured, false);
    assert.equal(capData.mobile.androidAppStatus, 'coming_soon');
    console.log('✓ Public capabilities & pricing matrix metadata verified');

    // Contact form honeypot rejection
    const spamRes = await fetch(`${srv.baseUrl}/api/public/contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Bot',
        email: 'bot@example.com',
        subject: 'Buy links',
        category: 'general',
        message: 'Spam message content here',
        website: 'http://spam.example',
      }),
    });
    assert.equal(spamRes.status, 400);

    // Valid contact submission saves to Turso and reports emailDelivered=false when Resend unset
    const contactRes = await fetch(`${srv.baseUrl}/api/public/contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Jamie Rivera',
        email: 'jamie@example.com',
        subject: 'Team role question',
        category: 'technical',
        company: 'Northlight Media',
        message: 'How do Editor and Viewer permissions differ inside BufferPlus organizations?',
      }),
    });
    assert.equal(contactRes.status, 201);
    const contactJson: any = await contactRes.json();
    assert.equal(contactJson.success, true);
    assert.ok(contactJson.id);
    assert.equal(contactJson.emailConfigured, false);
    assert.equal(contactJson.emailDelivered, false);
    console.log('✓ Contact form validation, honeypot, DB persistence & honest Resend status passed');

    // Suggestions validation, persistence & duplicate check
    const sugBad = await fetch(`${srv.baseUrl}/api/public/suggestions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Hi', category: 'feature', description: 'Too short' }),
    });
    assert.equal(sugBad.status, 400);

    const sugOk = await fetch(`${srv.baseUrl}/api/public/suggestions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'CSV export for monthly Buffer analytics',
        category: 'feature',
        description: 'Allow teams to download a monthly CSV summary of verified Buffer metrics.',
        supportingInfo: 'Helpful for monthly client reporting.',
      }),
    });
    assert.equal(sugOk.status, 201);
    const sugJson: any = await sugOk.json();
    assert.equal(sugJson.success, true);
    assert.ok(sugJson.id);

    const sugDup = await fetch(`${srv.baseUrl}/api/public/suggestions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'CSV export for monthly Buffer analytics',
        category: 'feature',
        description: 'Duplicate submission within 15 minutes from same IP should return 409.',
      }),
    });
    assert.equal(sugDup.status, 409);
    console.log('✓ Suggestions intake validation, Turso persistence & duplicate check passed');

    // Register a real user and verify authenticated contact prefill fallback & billing checkout guard
    const regRes = await fetch(`${srv.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'creator@bufferplus.test',
        password: 'StrongPassword123!',
        displayName: 'Alex Creator',
        acceptLegalPolicies: true,
        legalVersion: '2026-12-20',
      }),
    });
    assert.equal(regRes.status, 201);
    const setCookie = regRes.headers.get('set-cookie') || '';
    const sessionCookie = setCookie.split(';')[0];
    assert.ok(sessionCookie.includes('autobuffer_session='));

    const subStatusRes = await fetch(`${srv.baseUrl}/api/billing/status`, {
      headers: { Cookie: sessionCookie },
    });
    assert.equal(subStatusRes.status, 200);
    const subStatusJson: any = await subStatusRes.json();
    assert.equal(subStatusJson.subscription.planId, 'free');

    // Checkout must fail honestly with 503 BILLING_NOT_CONFIGURED when Stripe keys are unset
    const checkoutRes = await fetch(`${srv.baseUrl}/api/billing/checkout`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: sessionCookie,
      },
      body: JSON.stringify({ planId: 'creator', interval: 'monthly' }),
    });
    assert.equal(checkoutRes.status, 503);
    const checkoutJson: any = await checkoutRes.json();
    assert.equal(checkoutJson.errorCode, 'BILLING_NOT_CONFIGURED');
    console.log('✓ Billing status & honest unconfigured checkout guard verified');

    // Stripe HMAC-SHA256 webhook verification unit & endpoint test
    const meRes = await fetch(`${srv.baseUrl}/api/auth/me`, {
      headers: { Cookie: sessionCookie },
    });
    const meJson: any = await meRes.json();
    const userId = meJson.user.id;

    const eventPayload = JSON.stringify({
      type: 'checkout.session.completed',
      data: {
        object: {
          customer: 'cus_test_123',
          subscription: 'sub_test_456',
          metadata: { userId, planId: 'creator', interval: 'yearly' },
        },
      },
    });
    const ts = Math.floor(Date.now() / 1000);
    const sig = crypto
      .createHmac('sha256', process.env.STRIPE_WEBHOOK_SECRET!)
      .update(`${ts}.${eventPayload}`, 'utf8')
      .digest('hex');

    assert.equal(
      verifyStripeWebhookSignature(
        eventPayload,
        `t=${ts},v1=${sig}`,
        process.env.STRIPE_WEBHOOK_SECRET!
      ),
      true
    );
    assert.equal(
      verifyStripeWebhookSignature(
        eventPayload,
        `t=${ts},v1=deadbeef`,
        process.env.STRIPE_WEBHOOK_SECRET!
      ),
      false
    );

    const badWebhook = await fetch(`${srv.baseUrl}/api/billing/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Stripe-Signature': `t=${ts},v1=0000`,
      },
      body: eventPayload,
    });
    assert.equal(badWebhook.status, 400);

    const goodWebhook = await fetch(`${srv.baseUrl}/api/billing/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Stripe-Signature': `t=${ts},v1=${sig}`,
      },
      body: eventPayload,
    });
    assert.equal(goodWebhook.status, 200);

    const updatedSubRes = await fetch(`${srv.baseUrl}/api/billing/status`, {
      headers: { Cookie: sessionCookie },
    });
    const updatedSubJson: any = await updatedSubRes.json();
    assert.equal(updatedSubJson.subscription.planId, 'creator');
    assert.equal(updatedSubJson.subscription.billingInterval, 'yearly');
    assert.equal(updatedSubJson.subscription.status, 'trialing');
    console.log('✓ Stripe webhook signature verification & billing subscription persistence passed');
  } finally {
    await srv.close();
    resetDbClientForTests();
    resetOrganizationInitForTests();
    resetWebsiteInitForTests();
    if (prevDbUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = prevDbUrl;
    if (prevResend === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = prevResend;
    if (prevSupportTo === undefined) delete process.env.SUPPORT_EMAIL_TO;
    else process.env.SUPPORT_EMAIL_TO = prevSupportTo;
    if (prevStripeKey === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = prevStripeKey;
    if (prevWebhookSecret === undefined) delete process.env.STRIPE_WEBHOOK_SECRET;
    else process.env.STRIPE_WEBHOOK_SECRET = prevWebhookSecret;
    fs.rmSync(tmp.dir, { recursive: true, force: true });
  }
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
