import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  FIRST_YEAR_DIFFICULTY_PLAN,
  FIRST_YEAR_MBBS_SEED_MCQS,
  FIRST_YEAR_MBBS_SUBJECTS,
  FIRST_YEAR_MBBS_TARGET_TOTAL,
  FIRST_YEAR_REFERENCE_BOOKS,
  normalizeFirstYearSubject,
} from '../src/data/firstYearMbbs.ts';
import { pickNextFirstYearPlanSlice } from './firstYearPlanner.ts';
import { validateMcqRecord } from './mcqValidator.ts';
import { QuestionBankStore } from './questionBankStore.ts';

test('First Year MBBS subject and difficulty allocations sum strictly to 10,000', () => {
  const subjectSum = FIRST_YEAR_MBBS_SUBJECTS.reduce((sum, s) => sum + s.target, 0);
  assert.equal(subjectSum, FIRST_YEAR_MBBS_TARGET_TOTAL);
  assert.equal(FIRST_YEAR_MBBS_SUBJECTS.length, 12);

  const diffPctSum = FIRST_YEAR_DIFFICULTY_PLAN.reduce((sum, d) => sum + d.targetPct, 0);
  const diffCountSum = FIRST_YEAR_DIFFICULTY_PLAN.reduce((sum, d) => sum + d.targetCount, 0);
  assert.equal(diffPctSum, 100);
  assert.equal(diffCountSum, 10000);
});

test('First Year MBBS curated seed MCQs strictly use 4 options, approved textbooks, and no invented page numbers', () => {
  const allowedBooks = [
    ...FIRST_YEAR_REFERENCE_BOOKS.ANATOMY,
    ...FIRST_YEAR_REFERENCE_BOOKS.PHYSIOLOGY,
    ...FIRST_YEAR_REFERENCE_BOOKS.BIOCHEMISTRY,
  ];

  assert.equal(FIRST_YEAR_MBBS_SEED_MCQS.length, 136);
  for (const mcq of FIRST_YEAR_MBBS_SEED_MCQS) {
    assert.equal(mcq.academicLevel, '1st Year MBBS');
    assert.equal(mcq.options.length, 4, `${mcq.id} must have 4 options`);
    assert.equal(mcq.incorrectExplanations.length, 4, `${mcq.id} must explain all 4 options`);
    assert.ok(mcq.correctIndex >= 0 && mcq.correctIndex <= 3);
    assert.ok(mcq.pearl && mcq.pearl.length > 5);
    assert.ok(
      allowedBooks.some((b) => mcq.reference.includes(b)),
      `${mcq.id} must cite an approved First Year textbook (${mcq.reference})`
    );
    assert.equal(/\bp\.\s*\d+|\bpage\s*\d+/i.test(mcq.reference), false, `${mcq.id} must not invent page numbers`);
    const v = validateMcqRecord(mcq);
    assert.equal(v.valid, true, `${mcq.id} validation errors: ${v.errors.join(', ')}`);
  }
});

test('pickNextFirstYearPlanSlice selects under-quota subjects and difficulty levels', () => {
  const store = new QuestionBankStore(null);
  const stats = store.getStats().firstYearMbbs;

  const expectedLowest = [...FIRST_YEAR_MBBS_SUBJECTS].sort(
    (a, b) => (stats.bySubject[a.subject]?.generated ?? 0) / a.target - (stats.bySubject[b.subject]?.generated ?? 0) / b.target
  )[0];

  const firstSlice = pickNextFirstYearPlanSlice(stats, 0);
  assert.equal(firstSlice.subject, expectedLowest.subject);
  assert.ok(firstSlice.difficultyLevel >= 1 && firstSlice.difficultyLevel <= 4);

  // If we saturate top 1500/1800 subjects, planner shifts to next lowest-ratio subject
  const modifiedStats = structuredClone(stats);
  modifiedStats.bySubject['Gross Anatomy'].generated = 1800;
  modifiedStats.bySubject['General Physiology'].generated = 1500;
  modifiedStats.bySubject['Biochemistry'].generated = 1500;
  const nextSlice = pickNextFirstYearPlanSlice(modifiedStats, 1);
  assert.notEqual(nextSlice.subject, 'Gross Anatomy');
  assert.notEqual(nextSlice.subject, 'General Physiology');
  assert.notEqual(nextSlice.subject, 'Biochemistry');
});

test('QuestionBankStore excludes rejected First Year MCQs from generated/published counts and supports level filtering and export', () => {
  const store = new QuestionBankStore(null);
  const before = store.getStats().firstYearMbbs;

  const added = store.addMcq(
    {
      collection: 'MBBS_MCQs',
      academicLevel: '1st Year MBBS',
      specialty: 'Biochemistry',
      subject: 'Biochemistry',
      topic: 'Glycolysis',
      difficulty: 'Moderate',
      difficultyLevel: 2,
      status: 'generated',
      bankSource: 'ai_generated',
      question: 'Which enzyme catalyzes the committed rate-limiting step of glycolysis converting fructose-6-phosphate to fructose-1,6-bisphosphate?',
      options: ['Hexokinase', 'Phosphofructokinase-1', 'Pyruvate kinase', 'Aldolase'],
      correctIndex: 1,
      explanation: 'PFK-1 catalyzes the committed, rate-limiting step of glycolysis.',
      incorrectExplanations: ['Step 1', 'Correct', 'Final step', 'Cleaves F-1,6-BP'],
      pearl: 'Fructose-2,6-bisphosphate is the most potent allosteric activator of PFK-1.',
      reference: "Harper's Illustrated Biochemistry — Glycolysis",
    },
    'ai_generated'
  );
  assert.equal(added.duplicate, false);

  const afterAdd = store.getStats().firstYearMbbs;
  assert.equal(afterAdd.generatedTotal, before.generatedTotal + 1);
  assert.equal(afterAdd.pendingReview, before.pendingReview + 1);

  // Reject it — must NOT count in generatedTotal or published
  store.updateQuestion(added.added!.id, { status: 'rejected' });
  const afterReject = store.getStats().firstYearMbbs;
  assert.equal(afterReject.generatedTotal, before.generatedTotal);
  assert.equal(afterReject.rejected, before.rejected + 1);

  const rejectedQuery = store.queryQuestions({
    type: 'mcq',
    academicLevel: '1st Year MBBS',
    status: 'rejected',
  });
  assert.equal(rejectedQuery.total, 1);
  assert.equal(rejectedQuery.items[0].item.id, added.added!.id);

  // Filter by difficultyLevel & export scoped to 1st Year MBBS
  const l3Query = store.queryQuestions({
    type: 'mcq',
    academicLevel: '1st Year MBBS',
    difficultyLevel: 3,
    status: 'published',
  });
  assert.ok(l3Query.total >= 1);
  assert.ok(l3Query.items.every((row) => row.item.difficultyLevel === 3));

  const exportedFirstYear = store.exportData('mcq', '1st Year MBBS');
  assert.ok(exportedFirstYear.every((m) => m.academicLevel === '1st Year MBBS'));
  assert.equal(normalizeFirstYearSubject('Cardiovascular Physiology'), 'Cardiovascular Physiology');
});

test('QuestionBankStore enforces validation, supports parent-group subject queries, and persists merged defaults to existing JSON files', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'medsurge-fy-test-'));
  const dbPath = path.join(tmpDir, 'bank.json');
  try {
    // Write a sparse existing DB (simulating the earlier 2-item disk file)
    fs.writeFileSync(
      dbPath,
      JSON.stringify({ mcqs: [], oneLiners: [], duplicatesBlocked: 0, firstYearDuplicatesBlocked: 0, jobs: [] }),
      'utf8'
    );

    const store = new QuestionBankStore(dbPath);
    const savedOnDisk = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
    const savedFy = savedOnDisk.mcqs.filter((m: { academicLevel: string }) => m.academicLevel === '1st Year MBBS');
    assert.equal(savedFy.length, 138);

    // Parent-group query for Anatomy returns Gross Anatomy + Histology + Embryology + Neuroanatomy (+ legacy Anatomy)
    const anatomyQuery = store.queryQuestions({
      type: 'mcq',
      academicLevel: '1st Year MBBS',
      subject: 'Anatomy',
      status: 'published',
      pageSize: 500,
    });
    assert.ok(anatomyQuery.total >= 60);

    // Invalid MCQ (placeholder stem & only 2 options) is rejected
    const badRes = store.addMcq(
      {
        collection: 'MBBS_MCQs',
        academicLevel: '1st Year MBBS',
        specialty: 'Histology',
        subject: 'Histology',
        topic: 'Epithelial tissue',
        difficulty: 'Easy',
        difficultyLevel: 1,
        status: 'published',
        question: 'Placeholder question',
        options: ['Only A', 'Only B'],
        correctIndex: 0,
        explanation: 'Short',
        incorrectExplanations: [],
        reference: "Junqueira's Basic Histology",
      },
      'curated'
    );
    assert.equal(badRes.duplicate, false);
    assert.ok(badRes.validationErrors && badRes.validationErrors.length > 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
