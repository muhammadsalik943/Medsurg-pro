import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  BASE_100K_TARGET,
  EXPANSION_100K_SECTIONS,
  EXPANSION_100K_TARGET,
  TOTAL_200K_TARGET,
} from '../src/data/expansion200kPlan.ts';
import { ACADEMIC_LEVELS } from '../src/data/curriculum.ts';
import { validateMcqRecord } from './mcqValidator.ts';
import {
  buildFallbackMasterNodePool,
  generateMcqsForSlot,
  getCompiledSubjectEntityPools,
} from './bank200kKnowledge/compiler200k.ts';
import { populateBaseAndExpansion200k } from './expansion200kPopulator.ts';
import { parseBulkMcqText } from './bulkImportParser.ts';
import { QuestionBankStore } from './questionBankStore.ts';

test('200,000 MCQ expansion targets cover all 11 academic levels and sum strictly to 100k + 100k = 200k', () => {
  assert.equal(EXPANSION_100K_SECTIONS.length, 11);
  assert.equal(BASE_100K_TARGET, 100000);
  assert.equal(EXPANSION_100K_TARGET, 100000);
  assert.equal(TOTAL_200K_TARGET, 200000);

  const levelSum = EXPANSION_100K_SECTIONS.reduce((sum, s) => sum + s.target, 0);
  assert.equal(levelSum, EXPANSION_100K_TARGET);

  for (const sec of EXPANSION_100K_SECTIONS) {
    assert.ok(
      ACADEMIC_LEVELS.includes(sec.academicLevel),
      `Curriculum must include academic level ${sec.academicLevel}`
    );
    const subjSum = sec.subjects.reduce((s, sub) => s + sub.target, 0);
    assert.equal(
      subjSum,
      sec.target,
      `Subject allocations for ${sec.academicLevel} must equal ${sec.target}`
    );
  }
});

test('compiler200k generates valid 5-option MCQs across all 11 academic levels and 4 difficulty tiers', () => {
  const pools = getCompiledSubjectEntityPools();
  const fallbackPool = buildFallbackMasterNodePool();
  const usedFp = new Set<string>();
  const existingIds = new Set<string>();

  for (const sec of EXPANSION_100K_SECTIONS) {
    const firstSubject = sec.subjects[0].subject;
    const generated = generateMcqsForSlot(
      {
        idPrefix: `TEST-${sec.id}`,
        collection: sec.collection,
        academicLevel: sec.academicLevel,
        subject: firstSubject,
        examCategory: sec.examCategory,
        curriculumStandard: sec.curriculumStandard,
        bankBatch: 'expansion_100k',
        optionCount: 5,
        needed: 12,
      },
      usedFp,
      existingIds,
      pools,
      fallbackPool,
      12
    );

    assert.equal(generated.length, 12, `Expected 12 MCQs for ${sec.academicLevel}`);
    for (const mcq of generated) {
      assert.equal(mcq.options.length, 5);
      assert.equal(mcq.incorrectExplanations.length, 5);
      assert.equal(mcq.bankBatch, 'expansion_100k');
      assert.equal(mcq.academicLevel, sec.academicLevel);
      assert.ok(['Basic', 'Intermediate', 'Advanced', 'Expert'].includes(mcq.difficulty));
      const v = validateMcqRecord(mcq, {
        requireFiveOptions: true,
        requireLearningObjective: true,
      });
      assert.equal(v.valid, true, `${mcq.id} failed validation: ${v.errors.join('; ')}`);
    }
  }
});

test('SQLite QuestionBankStore supports 5-option MCQs, Option E responses, retries, duplicate scan, and bulk import', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'medsurge-200k-'));
  const dbPath = path.join(tmpDir, 'bank.json');

  try {
    const store = new QuestionBankStore(dbPath);
    const baselineCount = store.getStats().mcqs.total;

    // Preserve a custom pre-existing MCQ
    const custom = store.addMcq(
      {
        id: 'PRESERVED-TEST-MCQ-1',
        collection: 'MBBS_MCQs',
        academicLevel: 'House Officer / Internship',
        specialty: 'Emergency Medicine',
        subject: 'Emergency Medicine',
        topic: 'Anaphylaxis Ward Triage',
        category: 'House Job Emergency Assessment',
        difficulty: 'Intermediate',
        difficultyLevel: 2,
        status: 'published',
        bankSource: 'curated',
        bankBatch: 'expansion_100k',
        question:
          'A 28-year-old patient develops stridor, hypotension (BP 76/48 mmHg), and diffuse urticaria minutes after receiving IV ceftriaxone on the ward. What is the immediate first-line drug and route?',
        options: [
          'IV hydrocortisone 200 mg bolus',
          'IV chlorpheniramine 10 mg slow push',
          'Nebulized salbutamol 5 mg alone',
          'Oral cetirizine 10 mg with IV saline',
          'Intramuscular adrenaline (epinephrine) 0.5 mg (0.5 mL of 1:1000) into anterolateral thigh',
        ],
        correctIndex: 4,
        explanation:
          'IM adrenaline 0.5 mg into the anterolateral thigh is the immediate life-saving first-line treatment in adult anaphylaxis.',
        incorrectExplanations: [
          'Steroids have slow onset and do not reverse acute bronchospasm or shock.',
          'Antihistamines treat cutaneous symptoms only.',
          'Nebulized bronchodilators do not address distributive shock or laryngeal edema.',
          'Oral agents are inadequate in hypotensive anaphylaxis.',
          'Correct answer: IM adrenaline acts rapidly via alpha and beta receptors.',
        ],
        learningObjective:
          'Prioritize intramuscular epinephrine in ward anaphylactic shock emergencies.',
        reference: 'British National Formulary / Resuscitation Council UK',
      },
      'curated'
    );
    assert.equal(custom.duplicate, false);

    // Record Option E response (selectedIndex: 4)
    const rsp = store.recordMcqResponse({
      mcqId: 'PRESERVED-TEST-MCQ-1',
      selectedIndex: 4,
      mode: 'exam',
      userId: 'ho-tester',
      userName: 'Dr. Hamza',
    });
    assert.ok(rsp);
    assert.equal(rsp.record.selectedIndex, 4);
    assert.equal(rsp.record.correct, true);

    // Populate a bounded chunk of 5-option expansion MCQs with a transient simulated batch error to test retry
    let failOnce = true;
    const popReport = await populateBaseAndExpansion200k(store, {
      includeBase100k: false,
      includeExpansion100k: true,
      maxItemsToInsert: 600,
      batchSize: 300,
      maxRetries: 2,
      yieldBetweenBatches: false,
      insertBatchFn: (batch, source) => {
        if (failOnce) {
          failOnce = false;
          throw new Error('Transient SQLite busy retry test');
        }
        return store.addMcqBatch(batch, source, {
          requireLearningObjective: true,
          skipNearDuplicateCheck: true,
        });
      },
    });

    assert.equal(popReport.inserted, 600);
    assert.equal(popReport.retriesUsed, 1);
    assert.equal(popReport.afterTotal, baselineCount + 1 + 600);

    // Bulk import 2 MCQs (1 valid 5-option + 1 invalid 2-option)
    const importRes = store.bulkImportMcqs([
      {
        academicLevel: 'FCPS Part 2',
        subject: 'General Surgery',
        topic: 'Acute Cholecystitis',
        difficultyLevel: 3,
        question:
          'A 49-year-old woman presents with right upper quadrant pain, positive Murphy sign, fever, and leukocytosis with ultrasound showing pericholecystic fluid. When should laparoscopic cholecystectomy be performed?',
        options: [
          'Wait 12 weeks for interval surgery in all cases',
          'Immediate open common bile duct exploration',
          'Early laparoscopic cholecystectomy during the index admission within 72 hours',
          'Percutaneous cholecystostomy for young fit patients',
          'Oral ursodeoxycholic acid monotherapy',
        ],
        correctIndex: 2,
        explanation:
          'Early laparoscopic cholecystectomy within 72 hours of presentation lowers morbidity and hospital stay compared with delayed interval surgery.',
        learningObjective: 'Determine optimal timing of laparoscopic cholecystectomy in acute calculous cholecystitis.',
        reference: "Bailey & Love's Short Practice of Surgery",
      },
      {
        question: 'Too short invalid',
        options: ['A', 'B'],
      },
    ]);
    assert.equal(importRes.imported, 1);
    assert.equal(importRes.invalid, 1);

    // Reload from disk and verify SQLite durability + preserved record + duplicate scan
    const reloaded = new QuestionBankStore(dbPath);
    const preserved = reloaded.getMcqById('PRESERVED-TEST-MCQ-1');
    assert.ok(preserved);
    assert.equal(preserved!.options.length, 5);

    const fiveOptQuery = reloaded.queryQuestions({
      type: 'mcq',
      optionsCount: 5,
      bankBatch: 'expansion_100k',
      pageSize: 20,
    });
    assert.ok(fiveOptQuery.total >= 602);
    assert.ok(fiveOptQuery.items.every((r) => (r.item as { options: string[] }).options.length === 5));

    const dupReport = reloaded.detectDuplicates();
    assert.equal(dupReport.extraDuplicateRows, 0);

    const storage = reloaded.getStorageStats();
    assert.equal(storage.engine, 'sqlite');
    assert.ok(storage.totalMcqs >= baselineCount + 602);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('parseBulkMcqText parses 5-option JSON arrays and CSV rows with letter or numeric answers', () => {
  const csv = [
    'question,optionA,optionB,optionC,optionD,optionE,correctAnswer,explanation,subject,topic,academicLevel,difficulty,learningObjective',
    '"A 55-year-old man has epigastric pain relieved by food. Best initial diagnostic test?",Abdominal X-ray,Barium swallow,Urea breath test,ERCP,Upper GI endoscopy (OGD),E,"Upper GI endoscopy visualizes duodenal ulceration directly and excludes malignancy.",General Medicine,Peptic Ulcer Disease,4th Year MBBS,Intermediate,"Select OGD in older patients with dyspepsia alarm features."',
  ].join('\n');

  const csvParsed = parseBulkMcqText(csv, 'csv');
  assert.equal(csvParsed.error, undefined);
  assert.equal(csvParsed.items.length, 1);
  assert.equal(csvParsed.items[0].options?.length, 5);
  assert.equal(csvParsed.items[0].correctIndex, 4);
  assert.equal(csvParsed.items[0].academicLevel, '4th Year MBBS');

  const jsonParsed = parseBulkMcqText(
    JSON.stringify([
      {
        question: 'Which vessel runs through the anatomical snuffbox floor?',
        optionA: 'Ulnar artery',
        optionB: 'Radial artery',
        optionC: 'Cephalic vein',
        optionD: 'Median nerve',
        optionE: 'Brachial artery',
        correctAnswer: 'B',
        explanation: 'The radial artery traverses the floor of the anatomical snuffbox over the scaphoid and trapezium.',
        subject: 'Anatomy',
        topic: 'Upper Limb Vessels',
        academicLevel: '1st Year MBBS',
        difficulty: 'Basic',
        learningObjective: 'Identify anatomical relations of the radial artery at the wrist.',
      },
    ]),
    'json'
  );
  assert.equal(jsonParsed.error, undefined);
  assert.equal(jsonParsed.items.length, 1);
  assert.equal(jsonParsed.items[0].correctIndex, 1);
  assert.equal(jsonParsed.items[0].options?.length, 5);
});

