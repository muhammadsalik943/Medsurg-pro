import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateStudyStreakDays,
  clampGroupCapacity,
  computeFocusDashboardSummary,
  computeRemainingSeconds,
  createInitialTimer,
  DEFAULT_SOUND_PREFERENCES,
  formatCountdown,
  formatFocusedSeconds,
} from './focusEngine.ts';
import type { FocusSessionRecord } from '../types/medical.ts';

test('computeRemainingSeconds calculates drift-free countdown while running and preserves paused seconds', () => {
  const timer = createInitialTimer(25, 5);
  assert.equal(computeRemainingSeconds(timer, 10000), 1500);

  const running = {
    ...timer,
    status: 'running' as const,
    anchorTimestampMs: 100000,
    remainingSecAtAnchor: 1500,
  };
  assert.equal(computeRemainingSeconds(running, 165000), 1435);
  assert.equal(computeRemainingSeconds(running, 2000000), 0);
  assert.equal(formatCountdown(1435), '23:55');
  assert.equal(formatCountdown(3665), '01:01:05');
  assert.equal(formatFocusedSeconds(0), '0m');
  assert.equal(formatFocusedSeconds(18), '18s');
  assert.equal(formatFocusedSeconds(1500), '25m');
});

test('clampGroupCapacity enforces 2 for duo rooms and 3..50 for group classrooms', () => {
  assert.equal(clampGroupCapacity('duo', 10), 2);
  assert.equal(clampGroupCapacity('duo', 1), 2);
  assert.equal(clampGroupCapacity('group', 1), 3);
  assert.equal(clampGroupCapacity('group', 120), 50);
  assert.equal(clampGroupCapacity('group', 24), 24);
});

test('calculateStudyStreakDays and computeFocusDashboardSummary compute honest daily/weekly totals', () => {
  const now = new Date('2026-12-08T12:00:00.000Z');
  const sessions: FocusSessionRecord[] = [
    {
      id: 's1',
      userId: 'u1',
      userName: 'Sara',
      mode: 'solo',
      phase: 'focus',
      plannedMinutes: 25,
      focusedSeconds: 1500,
      completedPomodoros: 1,
      subjectTag: 'Anatomy',
      startedAt: '2026-12-08T09:00:00.000Z',
      endedAt: '2026-12-08T09:25:00.000Z',
    },
    {
      id: 's2',
      userId: 'u1',
      userName: 'Sara',
      mode: 'duo',
      phase: 'focus',
      plannedMinutes: 50,
      focusedSeconds: 3000,
      completedPomodoros: 1,
      subjectTag: 'Physiology',
      startedAt: '2026-12-07T15:00:00.000Z',
      endedAt: '2026-12-07T15:50:00.000Z',
    },
  ];

  assert.equal(calculateStudyStreakDays(sessions, now), 2);
  const summary = computeFocusDashboardSummary(
    sessions,
    [],
    [],
    DEFAULT_SOUND_PREFERENCES,
    now
  );
  assert.equal(summary.todaySeconds, 1500);
  assert.equal(summary.todayMinutes, 25);
  assert.equal(summary.weeklyMinutes, 75);
  assert.equal(summary.completedPomodoros, 2);
  assert.equal(summary.streakDays, 2);
  assert.equal(summary.weeklyBreakdown.length, 7);
});
