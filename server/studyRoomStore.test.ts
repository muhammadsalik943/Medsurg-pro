import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { StudyRoomStore } from './studyRoomStore.ts';

test('StudyRoomStore enforces account passcode, 2-student capacity, independent leave/rejoin, and idempotent timer cycles', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'medsurg-rooms-test-'));
  const filePath = path.join(tmpDir, 'rooms.json');
  const store = new StudyRoomStore(filePath);

  const authA = store.authenticateAccount({
    name: 'Dr. Ali',
    email: 'ali@medsurg.edu',
    academicLevel: '4th Year MBBS',
    passcode: '1234',
  });
  assert.equal(authA.ok, true);
  if (!authA.ok) return;

  const badRetry = store.authenticateAccount({
    name: 'Dr. Ali',
    email: 'ali@medsurg.edu',
    passcode: 'wrong',
  });
  assert.equal(badRetry.ok, false);

  const authB = store.authenticateAccount({
    name: 'Dr. Ayesha',
    email: 'ayesha@medsurg.edu',
    academicLevel: '4th Year MBBS',
  });
  const authC = store.authenticateAccount({
    name: 'Dr. Bilal',
    email: 'bilal@medsurg.edu',
    academicLevel: '4th Year MBBS',
  });
  assert.equal(authB.ok && authC.ok, true);
  if (!authB.ok || !authC.ok) return;

  // Create 2-student room
  const created = store.createRoom(authA.auth.account, {
    kind: 'duo',
    name: 'Surgery Partner Sprint',
    category: '4th Year MBBS',
    passcode: '9999',
    focusMinutes: 25,
    breakMinutes: 5,
    initialGoal: 'Solve 30 GI Surgery MCQs',
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assert.equal(created.room.maxParticipants, 2);
  assert.equal(created.room.visibility, 'private');

  // Wrong passcode blocked
  const badJoin = store.joinRoom(authB.auth.account, {
    code: created.room.code,
    passcode: '0000',
  });
  assert.equal(badJoin.ok, false);

  // Student B joins cleanly
  const joinB = store.joinRoom(authB.auth.account, {
    code: created.room.code,
    passcode: '9999',
  });
  assert.equal(joinB.ok, true);

  // 3rd student blocked at capacity 2
  const joinC = store.joinRoom(authC.auth.account, {
    code: created.room.code,
    passcode: '9999',
  });
  assert.equal(joinC.ok, false);

  // Synchronized timer start, pause, and idempotent complete_cycle
  const started = store.updateRoomTimer(authB.auth.account, created.room.id, 'start', {}, 100000);
  assert.equal(started.ok, true);
  if (!started.ok) return;
  assert.equal(started.room.timer.status, 'running');

  const done1 = store.updateRoomTimer(
    authA.auth.account,
    created.room.id,
    'complete_cycle',
    { expectedCycleVersion: 0 },
    1600000
  );
  const done2 = store.updateRoomTimer(
    authB.auth.account,
    created.room.id,
    'complete_cycle',
    { expectedCycleVersion: 0 },
    1600001
  );
  assert.equal(done1.ok && done2.ok, true);
  if (done1.ok && done2.ok) {
    // Must only increment once despite 2 clients reporting version 0
    assert.equal(done2.room.timer.completedCycles, 1);
    assert.equal(done2.room.timer.phase, 'break');
  }

  // Student A leaves independently, Student C can now take the open slot or A can rejoin
  const leaveA = store.leaveRoom(authA.auth.account, created.room.id);
  assert.equal(leaveA.ok, true);
  const rejoinA = store.joinRoom(authA.auth.account, {
    code: created.room.code,
    passcode: '9999',
  });
  assert.equal(rejoinA.ok, true);

  // Reload from disk verifies persistence & clears online presence
  const reloaded = new StudyRoomStore(filePath);
  const persistedRoom = reloaded.getRoomById(created.room.id);
  assert.ok(persistedRoom);
  assert.equal(persistedRoom.timer.completedCycles, 1);
  assert.equal(persistedRoom.members.every((m) => m.online === false), true);

  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('StudyRoomStore enforces group classroom owner/moderator permissions and sound preferences persistence', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'medsurg-group-test-'));
  const filePath = path.join(tmpDir, 'rooms.json');
  const store = new StudyRoomStore(filePath);

  const owner = store.authenticateAccount({ name: 'Owner', email: 'owner@med.edu' });
  const student = store.authenticateAccount({ name: 'Member', email: 'member@med.edu' });
  assert.equal(owner.ok && student.ok, true);
  if (!owner.ok || !student.ok) return;

  const grp = store.createRoom(owner.auth.account, {
    kind: 'group',
    name: 'FCPS Part 1 Physiology Class',
    category: 'FCPS Part 1',
    visibility: 'public',
    maxParticipants: 40,
  });
  assert.equal(grp.ok, true);
  if (!grp.ok) return;

  const joined = store.joinRoom(student.auth.account, { roomId: grp.room.id });
  assert.equal(joined.ok, true);

  // Standard member cannot start group timer
  const deniedTimer = store.updateRoomTimer(student.auth.account, grp.room.id, 'start');
  assert.equal(deniedTimer.ok, false);

  // Owner promotes member to moderator -> now member can start group timer
  const promoted = store.moderateMember(
    owner.auth.account,
    grp.room.id,
    student.auth.account.id,
    'promote'
  );
  assert.equal(promoted.ok, true);
  const allowedTimer = store.updateRoomTimer(student.auth.account, grp.room.id, 'start');
  assert.equal(allowedTimer.ok, true);

  // Sound preferences & session persistence
  const savedSound = store.saveSoundPreferences(owner.auth.account.id, {
    masterVolume: 0.8,
    activeTracks: [{ soundId: 'rainfall', volume: 0.6, loop: true }],
    favorites: [
      {
        id: 'fav1',
        name: 'Rainy Night',
        tracks: [{ soundId: 'rainfall', volume: 0.6, loop: true }],
        createdAt: new Date().toISOString(),
      },
    ],
  });
  assert.equal(savedSound.activeTracks.length, 1);
  assert.equal(savedSound.favorites[0].name, 'Rainy Night');

  fs.rmSync(tmpDir, { recursive: true, force: true });
});
