import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateBMI,
  calculateMAP,
  computeStats,
  gradeExamAttempt,
  isNearDuplicate,
} from './medicalEngine.ts';
import type { McqItem, UserAnswerRecord } from '../types/medical.ts';

test('isNearDuplicate detects exact, near-duplicate, and age/gender-swapped scenarios while allowing distinct ones', () => {
  const existing = [
    'A 24-year-old man sustains a humeral shaft fracture at the spiral groove. Which clinical deficit is most likely to be present?',
  ];

  assert.equal(
    isNearDuplicate(
      'A 24-year-old man sustains a humeral shaft fracture at the spiral groove. Which clinical deficit is most likely to be present?',
      existing
    ),
    true
  );

  // Changing only age and gender must still be caught as duplicate
  assert.equal(
    isNearDuplicate(
      'A 47-year-old woman sustains a humeral shaft fracture at the spiral groove. Which clinical deficit is most likely to be present?',
      existing
    ),
    true
  );

  assert.equal(
    isNearDuplicate(
      'During which phase of the cardiac cycle does the aortic valve open?',
      existing
    ),
    false
  );
});

test('computeStats returns zeroed metrics on empty history and identifies weak subjects (<70%)', () => {
  const empty = computeStats([], [], [], '2026-12-07');
  assert.equal(empty.totalAttempted, 0);
  assert.equal(empty.accuracy, 0);
  assert.equal(empty.weakSubjects.length, 0);

  const answers: UserAnswerRecord[] = [
    { mcqId: 'MCQ-001', subject: 'Anatomy', topic: 'Upper Limb', selectedIndex: 1, correct: true, timestamp: '2026-12-07T08:00:00Z' },
    { mcqId: 'MCQ-002', subject: 'Physiology', topic: 'Cardiac', selectedIndex: 0, correct: false, timestamp: '2026-12-07T08:05:00Z' },
    { mcqId: 'MCQ-003', subject: 'Physiology', topic: 'Renal', selectedIndex: 1, correct: false, timestamp: '2026-12-06T08:05:00Z' },
  ];

  const stats = computeStats(answers, [], [], '2026-12-07');
  assert.equal(stats.totalAttempted, 3);
  assert.equal(stats.correctCount, 1);
  assert.equal(stats.incorrectCount, 2);
  assert.equal(stats.accuracy, 33);
  assert.equal(stats.todayAnswers, 2);
  assert.equal(stats.streakDays, 2);
  assert.equal(stats.weakSubjects.length, 1);
  assert.equal(stats.weakSubjects[0].subject, 'Physiology');
  assert.equal(stats.weakSubjects[0].acc, 0);
});

test('gradeExamAttempt computes standard and negative-marking scores accurately', () => {
  const qs: McqItem[] = [
    {
      id: 'Q1',
      collection: 'MBBS_MCQs',
      academicLevel: '1st Year MBBS',
      specialty: 'Anatomy',
      subject: 'Anatomy',
      topic: 'Limb',
      difficulty: 'Easy',
      difficultyLevel: 1,
      status: 'published',
      question: 'Q1',
      options: ['A', 'B'],
      correctIndex: 0,
      explanation: 'Exp',
      incorrectExplanations: ['Ok', 'No'],
      reference: 'Snell',
    },
    {
      id: 'Q2',
      collection: 'MBBS_MCQs',
      academicLevel: '1st Year MBBS',
      specialty: 'Physiology',
      subject: 'Physiology',
      topic: 'Heart',
      difficulty: 'Easy',
      difficultyLevel: 1,
      status: 'published',
      question: 'Q2',
      options: ['A', 'B'],
      correctIndex: 1,
      explanation: 'Exp',
      incorrectExplanations: ['No', 'Ok'],
      reference: 'Guyton',
    },
  ];

  const standard = gradeExamAttempt(qs, { Q1: 0, Q2: 0 }, false, 45);
  assert.equal(standard.correct, 1);
  assert.equal(standard.pct, 50);

  const negative = gradeExamAttempt(qs, { Q1: 0, Q2: 0 }, true, 45);
  assert.equal(negative.pct, 38);
});

test('clinical calculators compute BMI and MAP accurately', () => {
  const bmi = calculateBMI(70, 175);
  assert.deepEqual(bmi, { bmi: 22.9, category: 'Normal weight' });
  assert.equal(calculateBMI(0, 175), null);

  const map = calculateMAP(120, 80);
  assert.deepEqual(map, { map: 93, status: 'Normal perfusion (70–100 mmHg)' });
  assert.equal(calculateMAP(80, 120), null);
});
