import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AdminAuthManager } from './adminAuth.ts';
import { QuestionBankStore } from './questionBankStore.ts';
import { StudyRoomStore } from './studyRoomStore.ts';

test('AdminAuthManager enforces first-run claim, scrypt hashing, token lifecycle, and env override', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'medsurge-admin-auth-'));
  try {
    const authFile = path.join(tmpDir, 'admin.json');
    const auth = new AdminAuthManager(authFile, undefined);

    assert.deepEqual(auth.getStatus(), {
      configured: false,
      claimed: false,
      envOverride: false,
    });

    // Rejects short passcodes
    const shortClaim = auth.claim('short');
    assert.equal(shortClaim.ok, false);
    if (!shortClaim.ok) assert.equal(shortClaim.status, 400);

    // First-run claim succeeds and stores salted scrypt hash
    const claimRes = auth.claim('MedSurgStrong#2026');
    assert.equal(claimRes.ok, true);
    if (!claimRes.ok) return;
    assert.equal(auth.verifyToken(claimRes.token), true);

    const diskJson = JSON.parse(fs.readFileSync(authFile, 'utf-8'));
    assert.ok(String(diskJson.passcodeHash).startsWith('scrypt:'));
    assert.equal(String(diskJson.passcodeHash).includes('MedSurgStrong#2026'), false);

    // Duplicate claim rejected
    const secondClaim = auth.claim('AnotherPass#2026');
    assert.equal(secondClaim.ok, false);
    if (!secondClaim.ok) assert.equal(secondClaim.status, 409);

    // Reloaded manager validates against persisted hash & rejects wrong passcode
    const reloaded = new AdminAuthManager(authFile, undefined);
    assert.equal(reloaded.getStatus().configured, true);
    const badLogin = reloaded.login('WrongPass#999');
    assert.equal(badLogin.ok, false);
    if (!badLogin.ok) assert.equal(badLogin.status, 401);

    const goodLogin = reloaded.login('MedSurgStrong#2026');
    assert.equal(goodLogin.ok, true);
    if (!goodLogin.ok) return;
    assert.equal(reloaded.verifyToken(goodLogin.token), true);

    // Token revocation invalidates session immediately
    reloaded.revokeToken(goodLogin.token);
    assert.equal(reloaded.verifyToken(goodLogin.token), false);

    // Environment override locks claim and authenticates against ADMIN_PASSCODE
    const envAuth = new AdminAuthManager(path.join(tmpDir, 'unused.json'), 'EnvSecret#2026');
    assert.deepEqual(envAuth.getStatus(), {
      configured: true,
      claimed: false,
      envOverride: true,
    });
    const blockedClaim = envAuth.claim('AnotherPass#2026');
    assert.equal(blockedClaim.ok, false);
    if (!blockedClaim.ok) assert.equal(blockedClaim.status, 409);
    const envLogin = envAuth.login('EnvSecret#2026');
    assert.equal(envLogin.ok, true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('StudyRoomStore stores scrypt credentials and upgrades legacy SHA-256 hashes on login', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'medsurge-study-scrypt-'));
  try {
    const roomsFile = path.join(tmpDir, 'rooms.json');
    const legacyHash = crypto.createHash('sha256').update('legacy-pass').digest('hex');

    fs.writeFileSync(
      roomsFile,
      JSON.stringify(
        {
          accounts: [
            {
              id: 'stu_legacy1',
              name: 'Dr. Legacy',
              email: 'legacy@medsurge.edu',
              academicLevel: '3rd Year MBBS',
              passcodeHash: legacyHash,
              token: 'tok-legacy-1',
              createdAt: new Date().toISOString(),
              lastSeenAt: new Date().toISOString(),
            },
          ],
          sessions: [],
          personalGoals: {},
          soundPrefs: {},
          rooms: [],
        },
        null,
        2
      ),
      'utf-8'
    );

    const store = new StudyRoomStore(roomsFile);
    const failLegacy = store.authenticateAccount({
      name: 'Dr. Legacy',
      email: 'legacy@medsurge.edu',
      passcode: 'wrong-pass',
    });
    assert.equal(failLegacy.ok, false);

    const okLegacy = store.authenticateAccount({
      name: 'Dr. Legacy',
      email: 'legacy@medsurge.edu',
      passcode: 'legacy-pass',
    });
    assert.equal(okLegacy.ok, true);

    const afterDisk = JSON.parse(fs.readFileSync(roomsFile, 'utf-8'));
    assert.ok(String(afterDisk.accounts[0].passcodeHash).startsWith('scrypt:'));

    const okUpgraded = store.authenticateAccount({
      name: 'Dr. Legacy',
      email: 'legacy@medsurge.edu',
      passcode: 'legacy-pass',
    });
    assert.equal(okUpgraded.ok, true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('QuestionBankStore provides per-student SQL analytics isolation and safe SQLite VACUUM INTO backups', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'medsurge-bank-backup-'));
  try {
    const bankJsonPath = path.join(tmpDir, 'bank.json');
    const store = new QuestionBankStore(bankJsonPath);
    const samplePage = store.queryQuestions({ type: 'mcq', page: 1, pageSize: 2 });
    assert.ok(samplePage.items.length >= 2);
    const mcq1 = samplePage.items[0].item;
    const mcq2 = samplePage.items[1].item;
    if (!('correctIndex' in mcq1) || !('correctIndex' in mcq2)) {
      assert.fail('Expected MCQ items');
    }

    store.recordMcqResponse({
      mcqId: mcq1.id,
      selectedIndex: mcq1.correctIndex,
      mode: 'practice',
      userId: 'stu-a',
      userName: 'Student Alpha',
      userEmail: 'alpha@medsurge.edu',
    });
    store.recordMcqResponse({
      mcqId: mcq2.id,
      selectedIndex: (mcq2.correctIndex + 1) % mcq2.options.length,
      mode: 'exam',
      userId: 'stu-b',
      userName: 'Student Beta',
      userEmail: 'beta@medsurge.edu',
    });

    const overall = store.getResponseAnalytics();
    assert.equal(overall.totalAttempts, 2);
    assert.equal(overall.correctAttempts, 1);
    assert.equal(overall.incorrectAttempts, 1);
    assert.equal(overall.dailyActivity.length, 14);
    assert.equal(overall.monthlyActivity.length, 12);
    assert.ok(overall.byTopic.length >= 1);

    const alphaOnly = store.getResponseAnalytics({ userEmail: 'alpha@medsurge.edu' });
    assert.equal(alphaOnly.totalAttempts, 1);
    assert.equal(alphaOnly.correctAttempts, 1);

    const integrity = store.checkIntegrity();
    assert.equal(integrity.ok, true);
    assert.equal(integrity.integrityCheck.toLowerCase(), 'ok');

    const backup = store.createBackup();
    assert.equal(backup.integrityOk, true);
    assert.ok(backup.sizeBytes > 0);
    assert.ok(store.getBackupFilePath(backup.filename) !== null);
    assert.equal(store.getBackupFilePath('../../etc/passwd'), null);
    assert.equal(store.getBackupFilePath('../medsurge_bank.db'), null);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
