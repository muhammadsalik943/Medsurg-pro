import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FINAL_YEAR_100K_SUBJECTS,
  FINAL_YEAR_100K_TARGET,
  FINAL_YEAR_QUESTION_CATEGORIES,
  getFinalYearSubjectDbAliases,
  normalizeFinalYearSubject,
  validateFinalYearMcq,
} from './finalYear100kPlan.ts';

test('FINAL_YEAR_100K_SUBJECTS sums to exact 100,000 across 12 required subjects', () => {
  assert.equal(FINAL_YEAR_100K_SUBJECTS.length, 12);
  const total = FINAL_YEAR_100K_SUBJECTS.reduce((sum, s) => sum + s.target, 0);
  assert.equal(total, FINAL_YEAR_100K_TARGET);
  assert.equal(total, 100000);

  const expected = new Map<string, number>([
    ['General Surgery', 20000],
    ['General Medicine', 20000],
    ['Obstetrics & Gynaecology', 15000],
    ['Paediatrics', 10000],
    ['Orthopaedics', 8000],
    ['Ophthalmology', 6000],
    ['ENT', 6000],
    ['Psychiatry', 4000],
    ['Dermatology', 3000],
    ['Radiology', 3000],
    ['Anaesthesia', 2000],
    ['Community Medicine', 3000],
  ]);

  for (const spec of FINAL_YEAR_100K_SUBJECTS) {
    assert.equal(spec.target, expected.get(spec.subject), `Unexpected target for ${spec.subject}`);
    assert.ok(spec.topics.length >= 8, `Expected rich topics for ${spec.subject}`);
    assert.ok(spec.references.length >= 2, `Expected references for ${spec.subject}`);
  }
  assert.equal(FINAL_YEAR_QUESTION_CATEGORIES.length, 16);
});

test('normalizeFinalYearSubject maps aliases accurately and refuses generic Allied Clinical', () => {
  assert.equal(normalizeFinalYearSubject('Obstetrics and Gynaecology'), 'Obstetrics & Gynaecology');
  assert.equal(normalizeFinalYearSubject('Obs & Gynae'), 'Obstetrics & Gynaecology');
  assert.equal(normalizeFinalYearSubject('Pediatrics'), 'Paediatrics');
  assert.equal(normalizeFinalYearSubject('Orthopedics'), 'Orthopaedics');
  assert.equal(normalizeFinalYearSubject('Anesthesiology'), 'Anaesthesia');
  assert.equal(normalizeFinalYearSubject('Otolaryngology'), 'ENT');
  assert.equal(normalizeFinalYearSubject('Public Health'), 'Community Medicine');
  assert.equal(normalizeFinalYearSubject('Allied Clinical'), null);
  assert.equal(normalizeFinalYearSubject(''), null);

  assert.ok(getFinalYearSubjectDbAliases('Obstetrics & Gynaecology').includes('Obstetrics and Gynaecology'));
});

test('validateFinalYearMcq enforces 4 distinct options, per-option rationales, and no page numbers', () => {
  const valid = validateFinalYearMcq({
    subject: 'General Surgery',
    topic: 'Trauma and ATLS',
    question:
      'A 32-year-old man arrives after blunt chest trauma with hypotension, distended neck veins, absent left breath sounds, and tracheal shift to the right. What is the best immediate step?',
    options: [
      'Immediate left needle decompression followed by tube thoracostomy',
      'Urgent portable chest radiograph',
      'Contrast CT thorax',
      'Endotracheal intubation before decompression',
    ],
    correctIndex: 0,
    explanation:
      'Clinical findings establish tension pneumothorax, which is immediately life-threatening and requires decompression before imaging.',
    incorrectExplanations: [
      'Correct: relieves intrathoracic pressure and restores venous return immediately.',
      'Delays life-saving decompression in unstable tension pneumothorax.',
      'Contraindicated in a haemodynamically unstable patient.',
      'Positive-pressure ventilation worsens tension pneumothorax if performed before decompression.',
    ],
    pearl: 'Tension pneumothorax is a clinical diagnosis; never wait for a chest X-ray.',
    learningObjective: 'Prioritise immediate decompression for tension pneumothorax during primary survey.',
    difficulty: 'Moderate',
    difficultyLevel: 2,
    reference: "Bailey & Love's Short Practice of Surgery",
  });
  assert.equal(valid.valid, true);
  assert.equal(valid.canonicalSubject, 'General Surgery');

  const badPageRef = validateFinalYearMcq({
    subject: 'General Medicine',
    topic: 'Cardiology',
    question:
      'A 60-year-old smoker presents with central crushing chest pain radiating to the jaw for 30 minutes and ST elevations in leads II, III, and aVF. Which artery is most likely occluded?',
    options: ['RCA', 'LAD', 'LCx', 'Left main'],
    correctIndex: 0,
    explanation: 'Inferior wall STEMI in leads II, III, and aVF is most commonly caused by right coronary artery occlusion.',
    incorrectExplanations: ['Correct', 'Anterior leads', 'Lateral leads', 'Diffuse ST depression'],
    pearl: 'Check right-sided leads V4R for RV infarction.',
    learningObjective: 'Localize culprit coronary artery in acute STEMI.',
    difficulty: 'Easy',
    difficultyLevel: 1,
    reference: "Davidson's Principles and Practice of Medicine p. 512",
  });
  assert.equal(badPageRef.valid, false);
  assert.ok(badPageRef.errors.some((e) => e.includes('page numbers')));
});
