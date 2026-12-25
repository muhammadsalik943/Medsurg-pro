import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type express from 'express';
import { QuestionBankStore } from './questionBankStore.ts';
import {
  AdminAuthManager,
  ADMIN_SESSION_COOKIE,
  extractBearerToken,
  verifySameOriginForCookieMutation,
} from './adminAuth.ts';
import {
  isPremiumMcq,
  redactLockedMcq,
  resolveEffectivePlan,
  resolveMcqAccessTier,
  resolveMcqCourse,
} from '../src/utils/subscriptionAccess.ts';

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function makeMcqInput(overrides: Partial<Parameters<QuestionBankStore['addMcq']>[0]> = {}) {
  return {
    collection: 'MBBS_MCQs' as const,
    academicLevel: '1st Year MBBS',
    specialty: 'Anatomy',
    subject: 'Anatomy',
    topic: 'Brachial Plexus',
    chapter: 'Upper Limb',
    questionType: 'Clinical Scenario' as const,
    category: '1st Year MBBS',
    difficulty: 'Moderate',
    difficultyLevel: 2,
    status: 'published' as const,
    question: `A 24-year-old patient presents after shoulder dislocation with deltoid paralysis (${Math.random().toString(36).slice(2)}). Which nerve is injured?`,
    options: ['Axillary nerve', 'Radial nerve', 'Ulnar nerve', 'Median nerve'],
    correctIndex: 0,
    explanation: 'The axillary nerve winds around the surgical neck of the humerus and innervates the deltoid.',
    incorrectExplanations: ['Correct', 'Posterior cord distal branch', 'Medial cord', 'Lateral and medial cords'],
    learningObjective: 'Identify axillary nerve injury following proximal humeral fracture.',
    pearl: 'Regimental badge sensory loss accompanies deltoid weakness.',
    reference: "Snell's Clinical Anatomy",
    ...overrides,
  };
}

test('SQLite auto-recovers from corrupt/stale -wal and -shm sidecar files without losing committed data', () => {
  const dir = makeTempDir('medsurge-wal-test-');
  const dbJsonPath = path.join(dir, 'test_bank.json');
  const dbPath = path.join(dir, 'test_bank.db');

  try {
    const store1 = new QuestionBankStore(dbJsonPath);
    const addRes = store1.addMcq(
      makeMcqInput({ id: 'TEST-WAL-1', question: 'Unique WAL recovery stem about brachial plexus roots C5-T1?' }),
      'curated'
    );
    assert.ok(addRes.added);
    store1.close();

    // Simulate corrupt out-of-sync -wal and -shm sidecar files left behind during a snapshot restart
    fs.writeFileSync(`${dbPath}-wal`, Buffer.from('CORRUPT_WAL_HEADER_BYTES_INVALID_SQLITE_FRAME_1234567890'));
    fs.writeFileSync(`${dbPath}-shm`, Buffer.from('CORRUPT_SHM_BYTES'));

    const store2 = new QuestionBankStore(dbJsonPath);
    const recovered = store2.getMcqById('TEST-WAL-1');
    assert.ok(recovered, 'Expected committed MCQ to survive stale WAL sidecar recovery');
    assert.equal(recovered.id, 'TEST-WAL-1');
    assert.equal(store2.checkIntegrity().ok, true);
    store2.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Strict MBBS subject separation isolates Anatomy vs Physiology and quarantines mismatched subjects instead of coercing', () => {
  const store = new QuestionBankStore(null);
  try {
    const anat = store.addMcq(
      makeMcqInput({
        id: 'ANAT-STRICT-1',
        academicLevel: '1st Year MBBS',
        subject: 'Anatomy',
        specialty: 'Upper Limb',
        question: 'Which bone articulates with the glenoid cavity at the glenohumeral joint?',
      })
    );
    assert.ok(anat.added);

    const phys = store.addMcq(
      makeMcqInput({
        id: 'PHYS-STRICT-1',
        academicLevel: '1st Year MBBS',
        subject: 'Physiology',
        specialty: 'General Physiology',
        question: 'Which ion gradient primarily establishes the resting membrane potential?',
      })
    );
    assert.ok(phys.added);

    // Deliberate year-subject mismatch: 2nd Year MBBS with Pathology must be quarantined as unclassified, NOT coerced to Anatomy
    const mismatched2nd = store.addMcq(
      makeMcqInput({
        id: 'MISMATCH-2ND-1',
        academicLevel: '2nd Year MBBS',
        subject: 'Pathology',
        specialty: 'Pathology',
        question: 'Caseating granulomatous inflammation is characteristic of which condition?',
      })
    );
    assert.ok(mismatched2nd.added);

    // Deliberate year-subject mismatch: 4th Year MBBS with Special Pathology must be quarantined as unclassified, NOT coerced to General Medicine
    const mismatched4th = store.addMcq(
      makeMcqInput({
        id: 'MISMATCH-4TH-1',
        academicLevel: '4th Year MBBS',
        subject: 'Special Pathology',
        specialty: 'Special Pathology',
        question: 'Reed-Sternberg cells are pathognomonic for which lymphoma?',
      })
    );
    assert.ok(mismatched4th.added);

    const anatQuery = store.queryMbbsMcqs({ year: '1st Year MBBS', subject: 'Anatomy', pageSize: 100 });
    assert.ok(anatQuery.items.some((m) => m.id === 'ANAT-STRICT-1'));
    assert.ok(!anatQuery.items.some((m) => m.id === 'PHYS-STRICT-1'));

    const physQuery = store.queryMbbsMcqs({ year: '1st Year MBBS', subject: 'Physiology', pageSize: 100 });
    assert.ok(physQuery.items.some((m) => m.id === 'PHYS-STRICT-1'));
    assert.ok(!physQuery.items.some((m) => m.id === 'ANAT-STRICT-1'));

    const secondYrAnat = store.queryMbbsMcqs({ year: '2nd Year MBBS', subject: 'Anatomy', pageSize: 100 });
    assert.ok(!secondYrAnat.items.some((m) => m.id === 'MISMATCH-2ND-1'));

    const fourthYrMed = store.queryMbbsMcqs({ year: '4th Year MBBS', subject: 'General Medicine', pageSize: 100 });
    assert.ok(!fourthYrMed.items.some((m) => m.id === 'MISMATCH-4TH-1'));

    const quarantined = store.queryQuestions({
      classificationStatus: 'unclassified',
      pageSize: 50,
    });
    const qIds = quarantined.items.map((r) => r.item.id);
    assert.ok(qIds.includes('MISMATCH-2ND-1'));
    assert.ok(qIds.includes('MISMATCH-4TH-1'));

    // Reclassify 2nd Year Pathology into 3rd Year MBBS -> moves from unclassified to valid
    const moved = store.reclassifyMcq('MISMATCH-2ND-1', {
      academicLevel: '3rd Year MBBS',
      subject: 'Pathology',
      classificationStatus: 'valid',
    });
    assert.ok(moved);
    assert.equal(moved.academicLevel, '3rd Year MBBS');
    assert.equal(moved.classificationStatus, 'valid');

    const thirdYrPath = store.queryMbbsMcqs({ year: '3rd Year MBBS', subject: 'Pathology', pageSize: 100 });
    assert.ok(thirdYrPath.items.some((m) => m.id === 'MISMATCH-2ND-1'));
  } finally {
    store.close();
  }
});

test('Premium tier derivation, answer/explanation redaction, and Owner bypass work consistently', () => {
  const premiumMcq = {
    ...makeMcqInput({
      collection: 'FCPS1_MCQs' as const,
      academicLevel: 'FCPS Part 1',
      subject: 'Anatomy',
      specialty: 'Anatomy',
    }),
    id: 'PREM-1',
    bankSource: 'curated' as const,
  };

  assert.equal(resolveMcqCourse(premiumMcq.academicLevel, premiumMcq.collection), 'FCPS Part 1');
  assert.equal(resolveMcqAccessTier(premiumMcq), 'premium');
  assert.equal(isPremiumMcq(premiumMcq), true);

  const redacted = redactLockedMcq(premiumMcq);
  assert.equal(redacted.accessLocked, true);
  assert.equal(redacted.correctIndex, -1);
  assert.equal(redacted.explanation, '');
  assert.deepEqual(redacted.incorrectExplanations, []);
  assert.equal(redacted.pearl, undefined);

  const studentPlan = resolveEffectivePlan({ role: 'student', plan: 'Free' }, null, Date.now(), false);
  assert.equal(studentPlan.isPremium, false);

  // Spoofed student role cannot trigger owner bypass unless server verified isOwner=true
  const ownerPlan = resolveEffectivePlan({ role: 'student', plan: 'Free' }, null, Date.now(), true);
  assert.equal(ownerPlan.isPremium, true);
  assert.equal(ownerPlan.planLabel, 'Owner Full Access');
});

test('AdminAuthManager persists sessions across restarts and enforces cookie/CSRF checks', () => {
  const dir = makeTempDir('medsurge-auth-test-');
  const authPath = path.join(dir, 'admin.json');

  try {
    const auth1 = new AdminAuthManager(authPath);
    const claimRes = auth1.claim('OwnerSecretPass123!');
    assert.equal(claimRes.ok, true);
    if (!claimRes.ok) return;

    // Simulate server restart with new AdminAuthManager loading persisted session file
    const auth2 = new AdminAuthManager(authPath);
    assert.equal(auth2.verifyToken(claimRes.token), true);

    const cookieReq = {
      headers: {
        cookie: `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(claimRes.token)}`,
        host: 'localhost:3000',
        origin: 'http://localhost:3000',
      },
      method: 'POST',
    } as unknown as express.Request;
    assert.equal(extractBearerToken(cookieReq), claimRes.token);
    assert.equal(verifySameOriginForCookieMutation(cookieReq), true);

    const crossOriginReq = {
      headers: {
        cookie: `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(claimRes.token)}`,
        host: 'localhost:3000',
        origin: 'https://evil.example.com',
      },
      method: 'POST',
    } as unknown as express.Request;
    assert.equal(verifySameOriginForCookieMutation(crossOriginReq), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('getSubjectAnalytics aggregates real SQLite MCQ counts and response accuracy', () => {
  const store = new QuestionBankStore(null);
  try {
    const res = store.addMcq(
      makeMcqInput({
        id: 'ANALYTIC-MCQ-1',
        academicLevel: '1st Year MBBS',
        subject: 'Biochemistry',
        correctIndex: 0,
        question: 'Rate-limiting enzyme of glycolysis is which enzyme?',
      })
    );
    assert.ok(res.added);

    store.recordMcqResponse({ mcqId: 'ANALYTIC-MCQ-1', selectedIndex: 0, userId: 'u1', userName: 'Tester' });
    store.recordMcqResponse({ mcqId: 'ANALYTIC-MCQ-1', selectedIndex: 1, userId: 'u1', userName: 'Tester' });

    const analytics = store.getSubjectAnalytics({ course: 'MBBS', academicLevel: '1st Year MBBS' });
    const biochemRow = analytics.rows.find((r) => r.subject === 'Biochemistry');
    assert.ok(biochemRow);
    assert.ok(biochemRow.totalMcqs >= 1);
    assert.equal(biochemRow.attemptedCount, 2);
    assert.equal(biochemRow.correctCount, 1);
    assert.equal(biochemRow.incorrectCount, 1);
    assert.equal(biochemRow.accuracyPct, 50);
  } finally {
    store.close();
  }
});

test('SQLite removes orphaned -wal and -shm sidecars when base .db file is missing or zero bytes', () => {
  const dir = makeTempDir('medsurge-orphan-wal-');
  const dbJsonPath = path.join(dir, 'orphan_bank.json');
  const dbPath = path.join(dir, 'orphan_bank.db');

  try {
    // Seed legacy JSON, then simulate missing/zero .db with orphaned -wal and -shm sidecars
    const s1 = new QuestionBankStore(dbJsonPath);
    s1.addMcq(
      makeMcqInput({ id: 'ORPHAN-1', question: 'Orphan WAL sidecar test question on brachial plexus?' }),
      'curated'
    );
    s1.close();

    fs.rmSync(dbPath, { force: true });
    fs.writeFileSync(`${dbPath}-wal`, Buffer.from('ORPHAN_WAL_DATA_SHOULD_NOT_BRICK_STARTUP'));
    fs.writeFileSync(`${dbPath}-shm`, Buffer.from('ORPHAN_SHM_DATA'));

    const s2 = new QuestionBankStore(dbJsonPath);
    assert.ok(s2.getMcqById('ORPHAN-1'), 'Expected JSON fallback items to load after orphan sidecar cleanup');
    assert.equal(s2.checkIntegrity().ok, true);
    s2.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('QuestionBankStore deferBootstrap opens immediately and loads full data via ensureReady()', async () => {
  const dir = makeTempDir('medsurge-defer-boot-');
  const dbJsonPath = path.join(dir, 'defer_bank.json');

  try {
    const s1 = new QuestionBankStore(dbJsonPath);
    s1.addMcq(
      makeMcqInput({ id: 'DEFER-1', question: 'Deferred bootstrap persistence question on portal triad?' }),
      'curated'
    );
    s1.close();

    const s2 = new QuestionBankStore(dbJsonPath, { deferBootstrap: true });
    assert.equal(s2.isReady(), false);
    await s2.ensureReady();
    assert.equal(s2.isReady(), true);
    const loaded = s2.getMcqById('DEFER-1');
    assert.ok(loaded);
    assert.equal(loaded.id, 'DEFER-1');
    s2.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

