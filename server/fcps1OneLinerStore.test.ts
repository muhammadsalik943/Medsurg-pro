import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { QuestionBankStore } from './questionBankStore.ts';
import { validateFcps1OneLinerRecord } from './fcps1OneLinerValidator.ts';
import { FCPS1_ONELINER_TARGET_TOTAL } from '../src/data/fcps1OneLinerPlan.ts';

test('validateFcps1OneLinerRecord rejects incomplete or placeholder records', () => {
  const bad = validateFcps1OneLinerRecord({
    subject: 'Pathology',
    topic: 'Neoplasia',
    question: 'Sample question placeholder',
    answer: 'TBD',
    difficultyLevel: 2,
    reference: 'Robbins',
  });
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.length >= 1);

  const good = validateFcps1OneLinerRecord({
    subject: 'Pathology',
    topic: 'Hemodynamic Disorders',
    question: 'What is the most common cause of non-traumatic subarachnoid haemorrhage?',
    answer: 'Rupture of a saccular (berry) aneurysm.',
    explanation: 'Most commonly occurs at arterial bifurcations around the circle of Willis.',
    pearl: 'Anterior communicating artery junction is the classic common site.',
    difficultyLevel: 1,
    reference: 'Robbins & Cotran Pathologic Basis of Disease',
  });
  assert.equal(good.valid, true);
  assert.deepEqual(good.errors, []);
});

test('QuestionBankStore auto-publishes FCPS1 one-liners without approval and blocks duplicates', () => {
  const store = new QuestionBankStore(null);
  const before = store.getFcps1OneLinerStats();
  assert.equal(before.target, FCPS1_ONELINER_TARGET_TOTAL);
  assert.ok(before.published >= 90);
  assert.equal(before.actuallyGenerated, before.published);
  assert.equal(before.remaining, 10000 - before.published);

  // Even if status is passed as 'generated', FCPS1 One-Liners force-publish immediately (zero manual approval)
  const batchRes = store.addOneLinerBatch(
    [
      {
        collection: 'FCPS1_OneLiners',
        academicLevel: 'FCPS Part 1',
        specialty: 'Forensic Medicine',
        subject: 'Forensic Medicine',
        topic: 'Thanatology & Postmortem Changes',
        difficulty: 'Moderate',
        difficultyLevel: 2,
        status: 'generated',
        question: 'Which muscle group shows rigor mortis earliest among voluntary skeletal muscles?',
        answer: 'Small muscles of the eyelids and jaw (orbicularis oculi and masseter).',
        explanation: 'Rigor mortis follows Nysten rule, beginning in myocardium then eyelids, jaw, neck, trunk, and limbs.',
        fact: 'Rigor mortis starts in eyelids and jaw before progressing caudally (Nysten rule).',
        pearl: 'Complete rigidity usually establishes by 12 hours and persists 12–24 hours in temperate climates.',
        reference: "Parikh's Textbook of Medical Jurisprudence",
      },
      {
        collection: 'FCPS1_OneLiners',
        academicLevel: 'FCPS Part 1',
        specialty: 'Forensic Medicine',
        subject: 'Forensic Medicine',
        topic: 'Thanatology & Postmortem Changes',
        difficulty: 'Moderate',
        difficultyLevel: 2,
        status: 'generated',
        // Exact duplicate within same batch must be blocked
        question: 'Which muscle group shows rigor mortis earliest among voluntary skeletal muscles?',
        answer: 'Small muscles of the eyelids and jaw (orbicularis oculi and masseter).',
        fact: 'Rigor mortis starts in eyelids and jaw before progressing caudally (Nysten rule).',
        reference: "Parikh's Textbook of Medical Jurisprudence",
      },
    ],
    'ai_generated'
  );

  assert.equal(batchRes.inserted.length, 1);
  assert.equal(batchRes.duplicates, 1);
  assert.equal(batchRes.inserted[0].status, 'published');

  const after = store.getFcps1OneLinerStats();
  assert.equal(after.published, before.published + 1);
  assert.equal(after.actuallyGenerated, before.actuallyGenerated + 1);
  assert.equal(after.duplicatesBlocked, before.duplicatesBlocked + 1);
});

test('QuestionBankStore queries, paginates, samples daily challenges, and persists FCPS1 one-liners on disk', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'medsurge-fcps1-ol-'));
  const dbPath = path.join(tmpDir, 'bank.json');

  try {
    const store1 = new QuestionBankStore(dbPath);
    const searchRes = store1.queryFcps1OneLiners({ q: 'berry aneurysm', page: 1, pageSize: 20 });
    assert.ok(searchRes.total >= 1);
    assert.ok(searchRes.items.some((it) => it.answer?.toLowerCase().includes('saccular')));

    const pathPage = store1.queryFcps1OneLiners({ subject: 'Pathology', page: 1, pageSize: 4 });
    assert.ok(pathPage.total >= 6);
    assert.equal(pathPage.items.length, 4);
    assert.ok(pathPage.totalPages >= 2);
    assert.ok(pathPage.items.every((it) => it.subject === 'Pathology'));

    const challenge50 = store1.sampleFcps1OneLinerChallenge({
      count: 50,
      wrongIds: [pathPage.items[0].id],
    });
    assert.ok(challenge50.items.length >= 50);
    assert.equal(challenge50.items[0].id, pathPage.items[0].id);

    const added = store1.addOneLiner(
      {
        collection: 'FCPS1_OneLiners',
        academicLevel: 'FCPS Part 1',
        specialty: 'Pharmacology',
        subject: 'Pharmacology',
        topic: 'Toxicology Antidotes',
        difficulty: 'Easy',
        difficultyLevel: 1,
        status: 'published',
        question: 'What is the specific chelating antidote for acute iron tablet overdose?',
        answer: 'Deferoxamine (intravenous).',
        explanation: 'Deferoxamine binds free ferric iron to form water-soluble ferrioxamine excreted by kidneys.',
        fact: 'Deferoxamine is the specific antidote for acute iron poisoning.',
        pearl: 'Produces classic vin-rose colored urine during chelation.',
        reference: 'Katzung Basic & Clinical Pharmacology',
      },
      'ai_generated'
    );
    assert.ok(added.added);

    // Reload from disk and verify item persisted
    const store2 = new QuestionBankStore(dbPath);
    const reloaded = store2.queryFcps1OneLiners({ q: 'deferoxamine', subject: 'Pharmacology' });
    assert.equal(reloaded.total, 1);
    assert.equal(reloaded.items[0].status, 'published');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
