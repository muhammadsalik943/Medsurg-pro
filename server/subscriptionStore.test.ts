import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EXPANDED_SECTION_SEED_MCQS } from '../src/data/curriculumExpansion.ts';
import {
  DEFAULT_SUBSCRIPTION_PLANS,
  EASYPAISA_PAYMENT_DETAILS,
  FREE_DAILY_MCQ_LIMIT,
  getFreeQuotaRemaining,
  isPremiumAcademicLevel,
  isSubscriptionActive,
  resolveEffectivePlan,
  validateEasypaisaPaymentPayload,
} from '../src/utils/subscriptionAccess.ts';
import {
  computeMasterPlanProgress,
  MASTER_100K_SECTIONS,
  MASTER_100K_TOTAL_TARGET,
  pickNextMasterPlanSlice,
} from './masterPlanner.ts';
import { validateMcqRecord } from './mcqValidator.ts';
import { QuestionBankStore } from './questionBankStore.ts';
import { SubscriptionStore } from './subscriptionStore.ts';

const TINY_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

test('Master 100,000 MCQ Plan sums to 100,000 across 9 sections and all expanded seed MCQs pass strict 4-option validation', () => {
  assert.equal(MASTER_100K_SECTIONS.length, 9);
  assert.equal(MASTER_100K_TOTAL_TARGET, 100000);

  assert.ok(EXPANDED_SECTION_SEED_MCQS.length >= 20);
  for (const mcq of EXPANDED_SECTION_SEED_MCQS) {
    assert.equal(mcq.options.length, 4, `${mcq.id} must have 4 options`);
    assert.equal(mcq.incorrectExplanations.length, 4, `${mcq.id} must explain all 4 options`);
    assert.ok(mcq.correctIndex >= 0 && mcq.correctIndex <= 3);
    assert.equal(mcq.status, 'published');
    const v = validateMcqRecord(mcq);
    assert.equal(v.valid, true, `${mcq.id} validation failed: ${v.errors.join(', ')}`);
  }

  const store = new QuestionBankStore(null);
  const mcqs = store.getMcqs(false);
  const progress = computeMasterPlanProgress(mcqs);
  assert.equal(progress.length, 9);
  assert.ok(progress.every((p) => p.actual >= 1), 'Every one of the 9 master sections must have real saved MCQs');

  const nextSlice = pickNextMasterPlanSlice(mcqs, 0);
  assert.ok(nextSlice !== null);
  assert.ok(nextSlice!.difficultyLevel >= 1 && nextSlice!.difficultyLevel <= 4);
});

test('subscriptionAccess pure rules enforce Free daily quota, Easypaisa validation, and Premium level checks', () => {
  assert.equal(EASYPAISA_PAYMENT_DETAILS.method, 'Easypaisa');
  assert.equal(EASYPAISA_PAYMENT_DETAILS.accountTitle, 'Shams Ul Arifeen');
  assert.equal(EASYPAISA_PAYMENT_DETAILS.mobileNumber, '03478358247');

  const free0 = getFreeQuotaRemaining(0, false);
  assert.equal(free0.remaining, FREE_DAILY_MCQ_LIMIT);
  assert.equal(free0.exhausted, false);

  const freeMax = getFreeQuotaRemaining(FREE_DAILY_MCQ_LIMIT, false);
  assert.equal(freeMax.remaining, 0);
  assert.equal(freeMax.exhausted, true);

  const premMax = getFreeQuotaRemaining(500, true);
  assert.equal(premMax.exhausted, false);

  assert.equal(isPremiumAcademicLevel('1st Year MBBS'), false);
  assert.equal(isPremiumAcademicLevel('Final Year MBBS'), false);
  assert.equal(isPremiumAcademicLevel('FCPS Part 1'), true);
  assert.equal(isPremiumAcademicLevel('FCPS Part 2'), true);
  assert.equal(isPremiumAcademicLevel('Postgraduate Surgery'), true);
  assert.equal(isPremiumAcademicLevel('Postgraduate Medicine'), true);
  assert.equal(isPremiumAcademicLevel('Allied Specialties'), true);

  const badPay = validateEasypaisaPaymentPayload({
    customerName: 'Ali',
    customerEmail: 'bad-email',
    planId: 'monthly',
    transactionId: '12',
    screenshotDataUrl: 'not-an-image',
  });
  assert.equal(badPay.valid, false);
  assert.ok(badPay.errors.length >= 3);

  const goodPay = validateEasypaisaPaymentPayload({
    customerName: 'Dr. Ali',
    customerEmail: 'ali@example.com',
    planId: 'monthly',
    transactionId: 'EP-88441234',
    screenshotDataUrl: TINY_PNG_DATA_URL,
  });
  assert.equal(goodPay.valid, true);
});

test('SubscriptionStore keeps user Free on Easypaisa submission, activates on admin approval, and auto-expires', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'medsurge-sub-test-'));
  const dbPath = path.join(tmpDir, 'subs.json');

  try {
    const store = new SubscriptionStore(dbPath);
    assert.equal(store.getPlans().length, DEFAULT_SUBSCRIPTION_PLANS.length);

    // Admin updates plan pricing
    const updatedPlan = store.updatePlan('annual', { pricePkr: 13500 });
    assert.equal(updatedPlan?.pricePkr, 13500);

    // Student submits Easypaisa request -> MUST NOT become Premium yet
    const submitRes = store.submitPaymentRequest({
      customerName: 'Dr. Sara Khan',
      customerEmail: 'sara@medsurge.edu',
      planId: 'monthly',
      transactionId: 'EP99887766',
      screenshotDataUrl: TINY_PNG_DATA_URL,
    });
    assert.ok(submitRes.request);
    assert.equal(submitRes.request!.status, 'pending');

    // Duplicate TID is blocked
    const dupRes = store.submitPaymentRequest({
      customerName: 'Dr. Sara Khan',
      customerEmail: 'sara@medsurge.edu',
      planId: 'monthly',
      transactionId: 'EP99887766',
      screenshotDataUrl: TINY_PNG_DATA_URL,
    });
    assert.equal(dupRes.status, 409);

    const beforeApproval = store.getUserSubscriptionStatus('sara@medsurge.edu', 'Dr. Sara Khan');
    assert.equal(beforeApproval.isPremium, false);
    assert.equal(beforeApproval.activeSubscription, null);
    assert.equal(beforeApproval.paymentRequests.length, 1);

    const resolvedBefore = resolveEffectivePlan(
      { role: 'student', plan: 'Free' },
      beforeApproval.activeSubscription
    );
    assert.equal(resolvedBefore.isPremium, false);
    assert.equal(resolvedBefore.planLabel, 'Free');

    // Admin approves with explicit expiry timestamp
    const nowMs = Date.UTC(2026, 0, 1, 10, 0, 0);
    const expiryIso = new Date(nowMs + 30 * 24 * 60 * 60 * 1000).toISOString();
    const approveRes = store.approvePaymentRequest(submitRes.request!.id, {
      expiresAt: expiryIso,
      nowMs,
    });
    assert.equal(approveRes.request?.status, 'verified');
    assert.equal(approveRes.subscription?.status, 'active');

    const activeCheck = store.getUserSubscriptionStatus('sara@medsurge.edu', 'Dr. Sara Khan', nowMs + 1000);
    assert.equal(activeCheck.isPremium, true);
    assert.equal(isSubscriptionActive(activeCheck.activeSubscription, nowMs + 1000), true);

    // Reload from disk and check expiry transition once end date passes
    const reloaded = new SubscriptionStore(dbPath);
    const afterExpiry = reloaded.getUserSubscriptionStatus(
      'sara@medsurge.edu',
      'Dr. Sara Khan',
      nowMs + 31 * 24 * 60 * 60 * 1000
    );
    assert.equal(afterExpiry.isPremium, false);
    assert.equal(afterExpiry.subscriptions[0].status, 'expired');

    // Admin can manually revoke or reactivate a subscription
    const reactivated = reloaded.updateSubscription(afterExpiry.subscriptions[0].id, {
      status: 'active',
      expiresAt: '2027-06-30',
    });
    assert.equal(reactivated.subscription?.status, 'active');
    const revoked = reloaded.updateSubscription(afterExpiry.subscriptions[0].id, { status: 'revoked' });
    assert.equal(revoked.subscription?.status, 'revoked');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
