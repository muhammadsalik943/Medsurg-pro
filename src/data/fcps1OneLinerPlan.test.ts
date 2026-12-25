import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeFcps1OneLinerStats,
  FCPS1_ONELINER_SUBJECTS,
  FCPS1_ONELINER_TARGET_TOTAL,
  normalizeFcps1OneLinerSubject,
  pickNextFcps1OneLinerSlice,
} from './fcps1OneLinerPlan.ts';
import { FCPS1_ONELINERS_SEED } from './fcps1OneLinersSeed.ts';

test('FCPS1 One-Liner 15-subject quotas sum strictly to 10,000', () => {
  assert.equal(FCPS1_ONELINER_SUBJECTS.length, 15);
  const sum = FCPS1_ONELINER_SUBJECTS.reduce((acc, s) => acc + s.target, 0);
  assert.equal(sum, 10000);
  assert.equal(FCPS1_ONELINER_TARGET_TOTAL, 10000);

  const expectedTargets: Record<string, number> = {
    Anatomy: 1000,
    Physiology: 900,
    Biochemistry: 700,
    Pathology: 1000,
    Pharmacology: 900,
    Microbiology: 750,
    'Forensic Medicine': 500,
    'Community Medicine': 550,
    Medicine: 950,
    Surgery: 800,
    'Obstetrics & Gynaecology': 550,
    Paediatrics: 450,
    Ophthalmology: 350,
    ENT: 300,
    'Behavioural Sciences': 300,
  };

  for (const spec of FCPS1_ONELINER_SUBJECTS) {
    assert.equal(spec.target, expectedTargets[spec.subject]);
    assert.ok(spec.topics.length >= 5);
    assert.ok(spec.references.length >= 1);
  }
});

test('FCPS1_ONELINERS_SEED provides curated unique entries across all 15 subjects', () => {
  assert.ok(FCPS1_ONELINERS_SEED.length >= 90);

  const ids = new Set<string>();
  const questions = new Set<string>();
  const subjectCounts = new Map<string, number>();

  for (const item of FCPS1_ONELINERS_SEED) {
    assert.ok(!ids.has(item.id), `Duplicate ID ${item.id}`);
    ids.add(item.id);

    assert.ok(item.question && item.question.trim().length > 10);
    assert.ok(item.answer && item.answer.trim().length > 2);
    assert.ok(item.explanation && item.explanation.trim().length > 10);
    assert.ok(item.pearl && item.pearl.trim().length > 5);
    assert.ok(item.reference && item.reference.trim().length > 3);
    assert.equal(item.status, 'published');
    assert.equal(item.academicLevel, 'FCPS Part 1');
    assert.equal(item.collection, 'FCPS1_OneLiners');
    assert.ok(item.difficultyLevel >= 1 && item.difficultyLevel <= 4);

    const qKey = item.question.trim().toLowerCase();
    assert.ok(!questions.has(qKey), `Duplicate question ${item.question}`);
    questions.add(qKey);

    subjectCounts.set(item.subject, (subjectCounts.get(item.subject) || 0) + 1);
  }

  for (const spec of FCPS1_ONELINER_SUBJECTS) {
    assert.ok(
      (subjectCounts.get(spec.subject) || 0) >= 6,
      `Expected >= 6 seeded items for ${spec.subject}`
    );
  }
});

test('normalizeFcps1OneLinerSubject and pickNextFcps1OneLinerSlice balance under-quota subjects', () => {
  assert.equal(normalizeFcps1OneLinerSubject('Gross Anatomy'), 'Anatomy');
  assert.equal(normalizeFcps1OneLinerSubject('Cardiovascular Physiology'), 'Physiology');
  assert.equal(normalizeFcps1OneLinerSubject('Obstetrics and Gynecology'), 'Obstetrics & Gynaecology');
  assert.equal(normalizeFcps1OneLinerSubject('Pediatrics'), 'Paediatrics');
  assert.equal(normalizeFcps1OneLinerSubject('Ophthalmology'), 'Ophthalmology');
  assert.equal(normalizeFcps1OneLinerSubject('Otorhinolaryngology'), 'ENT');
  assert.equal(normalizeFcps1OneLinerSubject('Psychiatry'), 'Behavioural Sciences');

  const stats = computeFcps1OneLinerStats(FCPS1_ONELINERS_SEED, 0, {
    enabled: true,
    running: false,
    activeSection: 'Anatomy',
    batchesCompleted: 0,
    insertedCount: 0,
    targetTotal: 10000,
  });

  assert.equal(stats.target, 10000);
  assert.equal(stats.published, FCPS1_ONELINERS_SEED.length);
  assert.equal(stats.remaining, 10000 - FCPS1_ONELINERS_SEED.length);

  const nextSlice = pickNextFcps1OneLinerSlice(stats, 0);
  assert.ok(nextSlice);
  assert.ok(nextSlice!.topic.length > 0);
  assert.ok(nextSlice!.references.length >= 1);

  const forcedSlice = pickNextFcps1OneLinerSlice(stats, 2, 'Forensic Medicine');
  assert.ok(forcedSlice);
  assert.equal(forcedSlice!.subject, 'Forensic Medicine');
});
