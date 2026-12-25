import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { importFinalYearMcqBatch } from './finalYearBatchImporter.ts';
import { QuestionBankStore } from './questionBankStore.ts';

function validSurgeryMcq(id: string, stemSuffix: string, topic = 'Trauma and ATLS') {
  return {
    id,
    subject: 'General Surgery',
    topic,
    category: 'Clinical vignette-based',
    difficulty: 'Moderate',
    difficultyLevel: 2,
    question: `A trauma patient arrives after a road traffic accident presenting with ${stemSuffix}. Which immediate intervention is most appropriate?`,
    options: [
      'Immediate airway and decompression stabilization',
      'Routine outpatient follow-up appointment',
      'Elective MRI after 48 hours',
      'Oral analgesic discharge protocol',
    ],
    correctIndex: 0,
    explanation: 'Unstable trauma requires immediate ATLS primary survey stabilization before delayed diagnostics.',
    incorrectExplanations: [
      'Correct: addresses immediate life-threatening physiology.',
      'Unsafe in acute trauma.',
      'Delays urgent resuscitation.',
      'Inappropriate for haemodynamic instability.',
    ],
    learningObjective: 'Prioritise ATLS primary survey interventions during trauma resuscitation.',
    pearl: 'Treat the greatest threat to life first during primary survey.',
    reference: "Bailey & Love's Short Practice of Surgery",
    tags: ['ATLS', 'Trauma', 'Surgery'],
  };
}

test('importFinalYearMcqBatch validates, blocks duplicates, auto-publishes, and persists resumable checkpoints', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'medsurge-fy100k-'));
  const dbPath = path.join(tmpDir, 'bank.json');

  try {
    const store = new QuestionBankStore(dbPath);
    const report = importFinalYearMcqBatch(store, {
      sourceName: 'surgery_batch_01.json',
      defaultSubject: 'General Surgery',
      items: [
        validSurgeryMcq('FY-SURG-1', 'absent left breath sounds and tracheal deviation'),
        validSurgeryMcq('FY-SURG-2', 'Beck triad with muffled heart sounds and elevated JVP', 'Shock and haemorrhage'),
        // Exact duplicate stem of FY-SURG-1
        validSurgeryMcq('FY-SURG-DUP', 'absent left breath sounds and tracheal deviation'),
        // Invalid: fabricated page number
        {
          ...validSurgeryMcq('FY-SURG-BADREF', 'acute epigastric tenderness with pneumoperitoneum'),
          reference: "Bailey & Love's p. 1124",
        },
        // Invalid: missing 4th option
        {
          ...validSurgeryMcq('FY-SURG-3OPT', 'isolated femur shaft deformity with swelling'),
          options: ['Splinting', 'CT scan', 'Discharge'],
        },
      ],
    });

    assert.equal(report.inserted, 2);
    assert.equal(report.duplicates, 1);
    assert.equal(report.invalid, 2);
    assert.equal(report.checkpoint.status, 'partial');
    assert.equal(report.checkpoint.lastProcessedIndex, 4);

    // Verify immediate automatic publication
    const saved = store.getMcqById('FY-SURG-1');
    assert.ok(saved);
    assert.equal(saved.status, 'published');
    assert.equal(saved.academicLevel, 'Final Year MBBS');
    assert.equal(saved.subject, 'General Surgery');

    // Verify strict querying and search by tag
    const queried = store.queryFinalYearMcqs({
      subject: 'General Surgery',
      topic: 'Shock and haemorrhage',
    });
    assert.equal(queried.total, 1);
    assert.equal(queried.items[0].id, 'FY-SURG-2');

    // Record student responses and check real analytics
    store.recordMcqResponse({ mcqId: 'FY-SURG-1', selectedIndex: 1, mode: 'exam', userId: 'stu-1' });
    store.recordMcqResponse({ mcqId: 'FY-SURG-1', selectedIndex: 0, mode: 'practice', userId: 'stu-1' });
    store.recordMcqResponse({ mcqId: 'FY-SURG-2', selectedIndex: 1, mode: 'exam', userId: 'stu-1' });

    const examResult = store.saveExamResult({
      title: 'Final Year Surgery Mini Mock',
      mode: 'mock',
      subject: 'General Surgery',
      userId: 'stu-1',
      userName: 'Test Student',
      total: 2,
      attempted: 2,
      correct: 1,
      incorrect: 1,
      unanswered: 0,
      totalMarks: 1,
      negativeMarking: false,
      percentage: 50,
      durationSec: 120,
      bySubject: [{ key: 'General Surgery', total: 2, attempted: 2, correct: 1, incorrect: 1, unanswered: 0, accuracyPct: 50 }],
      byTopic: [{ key: 'Trauma and ATLS', total: 1, attempted: 1, correct: 1, incorrect: 0, unanswered: 0, accuracyPct: 100 }],
      weakAreas: ['General Surgery'],
      recommendedTopics: ['Shock and haemorrhage'],
    });
    assert.ok(examResult.id);
    store.close();

    // Reload from disk and verify checkpoint + stats + exam history persisted
    const reloaded = new QuestionBankStore(dbPath);
    const checkpoints = reloaded.getFinalYearImportCheckpoints();
    assert.equal(checkpoints.length, 1);
    assert.equal(checkpoints[0].inserted, 2);

    const fyStats = reloaded.getFinalYear100kStats();
    assert.ok(fyStats.totalPublished >= 2);
    assert.equal(fyStats.studentAttempts, 3);
    assert.equal(fyStats.mostAttemptedQuestions[0].mcqId, 'FY-SURG-1');
    assert.equal(fyStats.mostDifficultQuestions[0].mcqId, 'FY-SURG-2');

    const history = reloaded.getExamHistory({ userId: 'stu-1' });
    assert.equal(history.length, 1);
    assert.equal(history[0].percentage, 50);
    reloaded.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
