import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { QuestionBankStore } from './questionBankStore.ts';

test('QuestionBankStore excludes sample items from completed stats and tracks workflow statuses separately', () => {
  const store = new QuestionBankStore(null);
  const initialStats = store.getStats();
  assert.ok(initialStats.mcqs.total >= 20);
  assert.ok(initialStats.oneLiners.total >= 16);
  assert.equal(initialStats.mcqs.sampleExcluded, 0);

  // Add a sample MCQ — must NOT count toward completed total
  const sampleRes = store.addMcq(
    {
      collection: 'MBBS_MCQs',
      academicLevel: '1st Year MBBS',
      specialty: 'Anatomy',
      subject: 'Anatomy',
      topic: 'Sample Topic',
      difficulty: 'Easy',
      difficultyLevel: 1,
      status: 'published',
      bankSource: 'sample',
      question: 'Sample-only demo stem about cranial nerve VIII vestibular schwannoma.',
      options: ['A', 'B', 'C', 'D'],
      correctIndex: 0,
      explanation: 'Demo',
      incorrectExplanations: ['Correct', 'No', 'No', 'No'],
      reference: 'Snell',
    },
    'sample'
  );
  assert.equal(sampleRes.duplicate, false);

  const afterSample = store.getStats();
  assert.equal(afterSample.mcqs.total, initialStats.mcqs.total);
  assert.equal(afterSample.mcqs.sampleExcluded, 1);

  // Add a generated MCQ and step it through generated -> reviewed -> approved -> published
  const genRes = store.addMcq(
    {
      collection: 'FCPS1_MCQs',
      academicLevel: 'FCPS Part 1',
      specialty: 'Physiology',
      subject: 'Physiology',
      topic: 'Respiratory Mechanics',
      difficulty: 'Difficult',
      difficultyLevel: 3,
      status: 'generated',
      bankSource: 'ai_generated',
      question: 'Which lung volume cannot be measured directly by simple spirometry in healthy adults?',
      options: ['Tidal volume', 'Inspiratory reserve volume', 'Residual volume', 'Vital capacity'],
      correctIndex: 2,
      explanation: 'Residual volume remains in the lungs after maximal expiration.',
      incorrectExplanations: ['Measured', 'Measured', 'Correct', 'Measured'],
      reference: 'Guyton and Hall Physiology',
    },
    'ai_generated'
  );
  assert.equal(genRes.duplicate, false);
  const createdId = genRes.added!.id;

  let stats = store.getStats();
  assert.equal(stats.mcqs.generated, initialStats.mcqs.generated + 1);
  assert.equal(stats.mcqs.pendingReview, initialStats.mcqs.pendingReview + 1);

  store.updateQuestion(createdId, { status: 'reviewed' });
  stats = store.getStats();
  assert.equal(stats.mcqs.reviewed, initialStats.mcqs.reviewed + 1);

  store.updateQuestion(createdId, { status: 'approved' });
  stats = store.getStats();
  assert.equal(stats.mcqs.approved, initialStats.mcqs.approved + 1);

  store.bulkUpdateStatus('published', { ids: [createdId] });
  stats = store.getStats();
  assert.equal(stats.mcqs.published, initialStats.mcqs.published + 1);
  assert.equal(stats.mcqs.pendingReview, initialStats.mcqs.pendingReview);
});

test('QuestionBankStore blocks near-duplicate MCQs and One-Liners and supports pagination/filtering', () => {
  const store = new QuestionBankStore(null);
  const beforeBlocked = store.getStats().duplicatesBlocked;

  // Age/gender swap of MCQ-001 should be blocked
  const dupAttempt = store.addMcq(
    {
      collection: 'MBBS_MCQs',
      academicLevel: '1st Year MBBS',
      specialty: 'Anatomy',
      subject: 'Anatomy',
      topic: 'Upper Limb',
      difficulty: 'Moderate',
      difficultyLevel: 2,
      status: 'published',
      question:
        'A 55-year-old woman sustains a humeral shaft fracture at the spiral groove. Which clinical deficit is most likely to be present?',
      options: ['A', 'B', 'C', 'D'],
      correctIndex: 1,
      explanation: 'Radial nerve',
      incorrectExplanations: ['No', 'Ok', 'No', 'No'],
      reference: 'Snell',
    },
    'curated'
  );
  assert.equal(dupAttempt.duplicate, true);
  assert.equal(store.getStats().duplicatesBlocked, beforeBlocked + 1);

  // Query by specialty & paginate
  const neuroPage = store.queryQuestions({
    type: 'mcq',
    specialty: 'Neurosurgery',
    page: 1,
    pageSize: 5,
  });
  assert.ok(neuroPage.total >= 1);
  assert.ok(neuroPage.items.every((r) => r.itemType === 'mcq' && r.item.specialty === 'Neurosurgery'));

  const paged = store.queryQuestions({ type: 'mcq', page: 2, pageSize: 5 });
  assert.equal(paged.page, 2);
  assert.equal(paged.items.length, 5);
});

test('QuestionBankStore persists to disk and marks previously running jobs interrupted on reload', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'medsurge-test-'));
  const dbPath = path.join(tmpDir, 'bank.json');

  try {
    const store1 = new QuestionBankStore(dbPath);
    const job = store1.createJob({
      collection: 'FCPS1_MCQs',
      academicLevel: 'FCPS Part 1',
      specialty: 'Anatomy',
      subject: 'Anatomy',
      topic: 'Thorax',
      type: 'mcq',
      difficultyLevel: 3,
      questionType: 'Clinical Scenario',
      requestedCount: 100,
    });
    store1.updateJob(job.id, { generatedCount: 20 });

    // Simulate server restart by loading fresh store instance from same file
    const store2 = new QuestionBankStore(dbPath);
    const reloaded = store2.getJob(job.id);
    assert.ok(reloaded);
    assert.equal(reloaded!.status, 'interrupted');
    assert.equal(reloaded!.generatedCount, 20);
    assert.equal(reloaded!.requestedCount, 100);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
