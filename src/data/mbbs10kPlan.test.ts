import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeMbbs10kStats,
  MBBS_10K_TARGET_TOTAL,
  MBBS_10K_YEAR_SPECS,
  MBBS_YEAR_TARGET_EACH,
  matchesMbbsSubjectFilter,
  normalizeMbbsSubjectForYear,
} from './mbbs10kPlan.ts';
import type { AutoGenState, McqItem } from '../types/medical.ts';

test('MBBS 10,000 plan sums strictly to 2,000 per year and 10,000 total', () => {
  assert.equal(MBBS_10K_YEAR_SPECS.length, 5);
  let grandTotal = 0;
  for (const yearSpec of MBBS_10K_YEAR_SPECS) {
    assert.equal(yearSpec.target, MBBS_YEAR_TARGET_EACH);
    const subjSum = yearSpec.subjects.reduce((s, x) => s + x.target, 0);
    assert.equal(subjSum, MBBS_YEAR_TARGET_EACH, `${yearSpec.year} subject targets must sum to 2,000`);
    grandTotal += yearSpec.target;
  }
  assert.equal(grandTotal, MBBS_10K_TARGET_TOTAL);
});

test('MBBS subject normalization maps KMU aliases cleanly', () => {
  assert.equal(normalizeMbbsSubjectForYear('1st Year MBBS', 'Histology'), 'Anatomy');
  assert.equal(normalizeMbbsSubjectForYear('1st Year MBBS', 'Cardiovascular Physiology'), 'Physiology');
  assert.equal(normalizeMbbsSubjectForYear('1st Year MBBS', 'Cell Biology and Genetics'), 'Biochemistry');
  assert.equal(normalizeMbbsSubjectForYear('3rd Year MBBS', 'Microbiology'), 'Pathology');
  assert.equal(
    normalizeMbbsSubjectForYear('4th Year MBBS', 'Gynaecology and Obstetrics'),
    'Obstetrics and Gynaecology'
  );
  assert.equal(normalizeMbbsSubjectForYear('Final Year MBBS', 'Orthopaedics'), 'Allied Clinical');

  assert.equal(
    matchesMbbsSubjectFilter(
      { academicLevel: '4th Year MBBS', subject: 'Obstetrics and Gynaecology', specialty: 'Obstetrics and Gynaecology' },
      'Gynaecology and Obstetrics'
    ),
    true
  );
});

test('computeMbbs10kStats excludes rejected/sample MCQs and counts published per year accurately', () => {
  const autoState: AutoGenState = {
    enabled: true,
    running: false,
    activeSection: 'Idle',
    batchesCompleted: 0,
    insertedCount: 0,
    targetTotal: 10000,
  };
  const mcqs: McqItem[] = [
    {
      id: 'M1',
      collection: 'MBBS_MCQs',
      academicLevel: '1st Year MBBS',
      specialty: 'Gross Anatomy',
      subject: 'Gross Anatomy',
      topic: 'Upper limb',
      difficulty: 'Easy',
      difficultyLevel: 1,
      status: 'published',
      bankSource: 'curated',
      question: 'Sample published question about brachial plexus roots?',
      options: ['C5-T1', 'C1-C4', 'T2-T6', 'L1-L4'],
      correctIndex: 0,
      explanation: 'Brachial plexus derives from C5 to T1.',
      incorrectExplanations: ['Correct', 'Cervical plexus', 'Intercostal', 'Lumbar'],
      learningObjective: 'Identify spinal root origin of brachial plexus.',
      reference: "Snell's Clinical Anatomy",
    },
    {
      id: 'M2',
      collection: 'MBBS_MCQs',
      academicLevel: '1st Year MBBS',
      specialty: 'Anatomy',
      subject: 'Anatomy',
      topic: 'Upper limb',
      difficulty: 'Easy',
      difficultyLevel: 1,
      status: 'rejected',
      bankSource: 'curated',
      question: 'Rejected item should not count',
      options: ['A', 'B', 'C', 'D'],
      correctIndex: 0,
      explanation: 'Rejected',
      incorrectExplanations: ['Correct', 'x', 'y', 'z'],
      reference: "Snell's Clinical Anatomy",
    },
  ];
  const stats = computeMbbs10kStats(mcqs, 3, autoState);
  assert.equal(stats.publishedTotal, 1);
  assert.equal(stats.savedTotal, 1);
  assert.equal(stats.duplicatesBlocked, 3);
  assert.equal(stats.byYear[0].published, 1);
  assert.equal(stats.byYear[0].bySubject.find((s) => s.subject === 'Anatomy')?.published, 1);
});
