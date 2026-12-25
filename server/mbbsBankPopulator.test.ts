import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  MBBS_10K_TARGET_TOTAL,
  MBBS_10K_YEAR_SPECS,
  MBBS_YEAR_TARGET_EACH,
} from '../src/data/mbbs10kPlan.ts';
import { validateMcqRecord } from './mcqValidator.ts';
import { populateMbbsMcqBank } from './mbbsBankPopulator.ts';
import { QuestionBankStore } from './questionBankStore.ts';

test('populateMbbsMcqBank inserts exactly 10,000 unique valid KMU MBBS MCQs (2,000 per year) with rollback & idempotency', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'medsurge-mbbs10k-'));
  const dbPath = path.join(tmpDir, 'bank.json');

  try {
    const store = new QuestionBankStore(dbPath);
    const report = await populateMbbsMcqBank(store, { batchSize: 400, maxRetries: 2 });

    assert.equal(report.targetTotal, MBBS_10K_TARGET_TOTAL);
    assert.equal(report.remaining, 0);
    assert.equal(report.afterPublished, 10000);
    assert.equal(report.invalid, 0);

    const stats = store.getMbbs10kStats();
    assert.equal(stats.publishedTotal, 10000);
    assert.equal(stats.remaining, 0);

    for (const yearSpec of MBBS_10K_YEAR_SPECS) {
      const yearRow = stats.byYear.find((y) => y.year === yearSpec.year);
      assert.ok(yearRow, `Missing year stats for ${yearSpec.year}`);
      assert.equal(yearRow.published, MBBS_YEAR_TARGET_EACH);
      assert.equal(yearRow.remaining, 0);
      for (const sSpec of yearSpec.subjects) {
        const sRow = yearRow.bySubject.find((s) => s.subject === sSpec.subject);
        assert.ok(sRow, `Missing subject stats for ${yearSpec.year} ${sSpec.subject}`);
        assert.ok(
          sRow.published >= sSpec.target - 20,
          `Expected ${yearSpec.year} ${sSpec.subject} >= ${sSpec.target - 20}, got ${sRow.published}`
        );
      }
    }

    // Verify zero duplicate IDs / questions and 100% KMU schema validity on all newly generated KMU MCQs
    const allMbbs = store
      .getMcqs(false)
      .filter((m) => m.id.startsWith('KMU-'));
    const seenIds = new Set<string>();
    const seenQuestions = new Set<string>();

    for (const m of allMbbs) {
      assert.equal(seenIds.has(m.id), false, `Duplicate ID: ${m.id}`);
      seenIds.add(m.id);
      const qKey = m.question.trim().toLowerCase();
      assert.equal(seenQuestions.has(qKey), false, `Duplicate stem: ${m.id}`);
      seenQuestions.add(qKey);

      const v = validateMcqRecord(m, { requireLearningObjective: true });
      assert.equal(v.valid, true, `${m.id} failed validation: ${v.errors.join('; ')}`);
    }

    // Verify persisted on disk after reload
    const reloaded = new QuestionBankStore(dbPath);
    const reloadedStats = reloaded.getMbbs10kStats();
    assert.equal(reloadedStats.publishedTotal, 10000);

    // Idempotent second run inserts 0
    const secondReport = await populateMbbsMcqBank(reloaded, { batchSize: 400 });
    assert.equal(secondReport.inserted, 0);
    assert.equal(secondReport.afterPublished, 10000);

    // Query & response analytics integration check
    const qRes = reloaded.queryMbbsMcqs({
      year: '3rd Year MBBS',
      subject: 'Pathology',
      page: 1,
      pageSize: 10,
    });
    assert.equal(qRes.total >= 650, true);
    assert.equal(qRes.items.length, 10);

    const sampleMcq = qRes.items[0];
    const rOk = reloaded.recordMcqResponse({
      mcqId: sampleMcq.id,
      selectedIndex: sampleMcq.correctIndex,
      mode: 'practice',
      userId: 'stu-1',
      userName: 'Ayesha Khan',
    });
    const rWrong = reloaded.recordMcqResponse({
      mcqId: sampleMcq.id,
      selectedIndex: (sampleMcq.correctIndex + 1) % 4,
      mode: 'exam',
      userId: 'stu-1',
      userName: 'Ayesha Khan',
    });
    assert.ok(rOk && rWrong);
    assert.equal(rOk.record.correct, true);
    assert.equal(rWrong.record.correct, false);
    assert.equal(rWrong.analytics.totalAttempts, 2);
    assert.equal(rWrong.analytics.correctAttempts, 1);
    assert.equal(rWrong.analytics.incorrectAttempts, 1);
    assert.equal(rWrong.analytics.overallAccuracyPct, 50);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('addMcqBatch rolls back in-memory mutations atomically if save() throws', () => {
  const store = new QuestionBankStore(null);
  const beforeCount = store.getMcqs(false).length;

  // Monkeypatch save to simulate disk write error
  const origSave = store.save.bind(store);
  store.save = () => {
    throw new Error('Simulated ENOSPC disk write failure');
  };

  assert.throws(() => {
    store.addMcqBatch(
      [
        {
          id: 'ROLLBACK-TEST-001',
          collection: 'MBBS_MCQs',
          academicLevel: '3rd Year MBBS',
          specialty: 'Pathology',
          subject: 'Pathology',
          topic: 'Cell Injury',
          questionType: 'Single Best Answer',
          difficulty: 'Easy',
          difficultyLevel: 1,
          status: 'published',
          bankSource: 'curated',
          question: 'Which reversible cellular adaptation replaces pseudostratified ciliated epithelium in chronic smokers?',
          options: [
            'Squamous metaplasia',
            'Coagulative necrosis',
            'Apoptotic shrinkage',
            'Dystrophic calcification',
          ],
          correctIndex: 0,
          explanation: 'Chronic bronchial irritation triggers reprogramming to stratified squamous epithelium.',
          incorrectExplanations: [
            'Correct answer.',
            'Coagulative necrosis is irreversible ischemic cell death.',
            'Apoptosis is programmed cell death rather than reversible reprogramming.',
            'Dystrophic calcification deposits calcium in necrotic tissue.',
          ],
          learningObjective: 'Differentiate reversible cellular metaplasia from irreversible injury.',
          reference: 'Robbins & Cotran Pathologic Basis of Disease',
        },
      ],
      'curated'
    );
  }, /ENOSPC/);

  store.save = origSave;
  assert.equal(store.getMcqs(false).length, beforeCount);
});
