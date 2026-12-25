import type { McqItem } from '../types/medical.ts';

export const FINAL_YEAR_100K_TARGET = 100000;

export const FINAL_YEAR_QUESTION_CATEGORIES = [
  'Clinical vignette-based',
  'Diagnosis-based',
  'Investigation-based',
  'Management-based',
  'Treatment and drug-of-choice',
  'Emergency and trauma',
  'Applied anatomy and physiology',
  'Pathology-based',
  'Laboratory interpretation',
  'Radiology and imaging interpretation',
  'Postoperative complications',
  'Differential diagnosis',
  'Best next step in management',
  'Most appropriate investigation',
  'Prognosis and complications',
  'Screening and prevention',
] as const;

export type FinalYearQuestionCategory = (typeof FINAL_YEAR_QUESTION_CATEGORIES)[number];

export type FinalYearDifficultyLabel = 'Easy' | 'Moderate' | 'Difficult';

export interface FinalYearSubjectSpec {
  subject: string;
  target: number;
  aliases: string[];
  references: string[];
  topics: string[];
}

export const FINAL_YEAR_100K_SUBJECTS: FinalYearSubjectSpec[] = [
  {
    subject: 'General Surgery',
    target: 20000,
    aliases: ['surgery', 'general surgery', 'gen surgery', 'trauma', 'urology', 'vascular'],
    references: [
      "Bailey & Love's Short Practice of Surgery",
      'Sabiston Textbook of Surgery',
      'Campbell-Walsh-Wein Urology',
      'ATLS Student Course Manual',
    ],
    topics: [
      'General principles of surgery',
      'Trauma and ATLS',
      'Shock and haemorrhage',
      'Surgical infections and sepsis',
      'Wounds and wound healing',
      'Burns',
      'Breast diseases',
      'Thyroid and parathyroid',
      'Oesophagus',
      'Stomach and duodenum',
      'Small intestine',
      'Large intestine',
      'Appendix',
      'Hernias',
      'Hepatobiliary system',
      'Pancreas',
      'Spleen',
      'Vascular surgery',
      'Urology',
      'Neurosurgery basics',
      'Surgical oncology',
      'Perioperative care',
      'Surgical emergencies',
    ],
  },
  {
    subject: 'General Medicine',
    target: 20000,
    aliases: ['medicine', 'general medicine', 'internal medicine', 'gen medicine'],
    references: [
      "Davidson's Principles and Practice of Medicine",
      "Harrison's Principles of Internal Medicine",
      'KMU & UHS Final Professional MBBS Curriculum',
    ],
    topics: [
      'Cardiology',
      'Respiratory medicine',
      'Gastroenterology',
      'Hepatology',
      'Nephrology',
      'Endocrinology',
      'Diabetes mellitus',
      'Neurology',
      'Haematology',
      'Rheumatology',
      'Infectious diseases',
      'Dermatological medicine',
      'Electrolyte disorders',
      'Acid-base disorders',
      'Emergency medicine',
      'Clinical pharmacology',
    ],
  },
  {
    subject: 'Obstetrics & Gynaecology',
    target: 15000,
    aliases: [
      'obstetrics & gynaecology',
      'obstetrics and gynaecology',
      'obstetrics and gynecology',
      'obs & gynae',
      'obs and gynae',
      'obgyn',
      'gynaecology',
      'gynecology',
      'obstetrics',
    ],
    references: [
      'Williams Obstetrics',
      "Berek & Novak's Gynecology",
      'Ten Teachers: Obstetrics & Gynaecology',
    ],
    topics: [
      'Normal pregnancy',
      'Antenatal care',
      'High-risk pregnancy',
      'Hypertensive disorders',
      'Preeclampsia and eclampsia',
      'Gestational diabetes',
      'Obstetric haemorrhage',
      'Labour and delivery',
      'Abnormal labour',
      'Fetal monitoring',
      'Puerperium',
      'Infertility',
      'Menstrual disorders',
      'PCOS',
      'Gynaecological malignancies',
      'Benign gynaecological diseases',
      'Contraception',
    ],
  },
  {
    subject: 'Paediatrics',
    target: 10000,
    aliases: ['paediatrics', 'pediatrics', 'paeds', 'peds', 'child health'],
    references: [
      'Nelson Textbook of Pediatrics',
      'KMU & UHS Final Professional MBBS Curriculum',
    ],
    topics: [
      'Neonatology',
      'Neonatal resuscitation',
      'Growth and development',
      'Nutrition',
      'Immunization',
      'Respiratory disorders',
      'Cardiovascular disorders',
      'Gastrointestinal disorders',
      'Renal disorders',
      'Neurology',
      'Paediatric infections',
      'Haematology',
      'Endocrinology',
      'Congenital disorders',
      'Paediatric emergencies',
    ],
  },
  {
    subject: 'Orthopaedics',
    target: 8000,
    aliases: ['orthopaedics', 'orthopedics', 'ortho', 'orthopaedic surgery', 'trauma & orthopaedics'],
    references: [
      "Apley's System of Orthopaedics and Fractures",
      "Rockwood and Green's Fractures in Adults",
    ],
    topics: [
      'Fracture healing and principles',
      'Open fractures and compartment syndrome',
      'Upper limb fractures and dislocations',
      'Lower limb fractures and hip trauma',
      'Paediatric orthopaedics',
      'Spine trauma and disc disease',
      'Osteomyelitis and septic arthritis',
      'Bone tumours',
      'Degenerative and inflammatory arthritis',
      'Peripheral nerve injuries',
    ],
  },
  {
    subject: 'Ophthalmology',
    target: 6000,
    aliases: ['ophthalmology', 'ophth', 'eye'],
    references: [
      "Kanski's Clinical Ophthalmology",
      "Parsons' Diseases of the Eye",
    ],
    topics: [
      'Refractive errors and optics',
      'Eyelids, orbit and lacrimal system',
      'Conjunctiva and trachoma',
      'Cornea, keratitis and corneal ulcer',
      'Uveitis and episcleritis',
      'Lens and cataract surgery',
      'Glaucoma (open-angle and acute angle-closure)',
      'Retinal disorders and diabetic retinopathy',
      'Retinal detachment and retinoblastoma',
      'Neuro-ophthalmology and ocular trauma',
    ],
  },
  {
    subject: 'ENT',
    target: 6000,
    aliases: ['ent', 'otorhinolaryngology', 'otolaryngology', 'ear nose throat', 'ear, nose and throat'],
    references: [
      'Dhingra Diseases of Ear, Nose and Throat',
      "Scott-Brown's Otorhinolaryngology",
    ],
    topics: [
      'Otitis media and cholesteatoma',
      'Hearing loss and audiometry',
      'Vertigo, Meniere disease and vestibular disorders',
      'Facial nerve palsy and mastoiditis',
      'Sinusitis, nasal polyps and epistaxis',
      'Nasal trauma and deviated septum',
      'Tonsillitis, pharyngitis and deep neck infections',
      'Larynx, hoarseness, stridor and tracheostomy',
      'Head and neck malignancies',
      'Airway and oesophageal foreign bodies',
    ],
  },
  {
    subject: 'Psychiatry',
    target: 4000,
    aliases: ['psychiatry', 'psych', 'mental health', 'behavioural sciences'],
    references: [
      'Kaplan & Sadock Comprehensive Textbook of Psychiatry',
      'Oxford Textbook of Psychiatry',
    ],
    topics: [
      'Psychiatric assessment and MSE',
      'Schizophrenia and psychotic disorders',
      'Depressive and bipolar mood disorders',
      'Anxiety, OCD and PTSD',
      'Delirium, dementia and neurocognitive disorders',
      'Substance use disorders and withdrawal',
      'Psychopharmacology and toxicity',
      'Suicide risk and psychiatric emergencies',
      'Personality and somatic symptom disorders',
    ],
  },
  {
    subject: 'Dermatology',
    target: 3000,
    aliases: ['dermatology', 'derm', 'skin', 'venereology'],
    references: [
      "Rook's Textbook of Dermatology",
      "Fitzpatrick's Color Atlas and Synopsis of Clinical Dermatology",
    ],
    topics: [
      'Eczema, atopic and contact dermatitis',
      'Psoriasis and papulosquamous disorders',
      'Cutaneous bacterial, viral and fungal infections',
      'Acne vulgaris and rosacea',
      'Bullous autoimmune disorders',
      'Drug eruptions, SJS and TEN',
      'Skin malignancies and melanoma',
      'Cutaneous manifestations of systemic disease',
    ],
  },
  {
    subject: 'Radiology',
    target: 3000,
    aliases: ['radiology', 'diagnostic radiology', 'imaging', 'radio'],
    references: [
      "Grainger & Allison's Diagnostic Radiology",
      "Felson's Principles of Chest Roentgenology",
    ],
    topics: [
      'Chest radiograph interpretation',
      'Abdominal X-ray and acute abdomen imaging',
      'CT head in stroke and trauma',
      'Hepatobiliary and renal ultrasound',
      'Musculoskeletal trauma imaging',
      'CT pulmonary angiography and chest CT',
      'MRI brain and spine fundamentals',
      'Radiation safety and contrast reactions',
    ],
  },
  {
    subject: 'Anaesthesia',
    target: 2000,
    aliases: ['anaesthesia', 'anesthesia', 'anaesthesiology', 'anesthesiology', 'critical care'],
    references: [
      "Morgan & Mikhail's Clinical Anesthesiology",
      "Miller's Basics of Anesthesia",
    ],
    topics: [
      'Preoperative assessment and ASA grading',
      'Airway assessment and management',
      'General anaesthetics and neuromuscular blockers',
      'Regional, spinal and epidural anaesthesia',
      'Local anaesthetic toxicity',
      'Perioperative monitoring and capnography',
      'Malignant hyperthermia and anaesthetic emergencies',
      'Postoperative pain and recovery care',
    ],
  },
  {
    subject: 'Community Medicine',
    target: 3000,
    aliases: ['community medicine', 'public health', 'preventive medicine', 'epidemiology', 'psm'],
    references: [
      "Park's Textbook of Preventive and Social Medicine",
      'KMU & UHS Final Professional MBBS Curriculum',
    ],
    topics: [
      'Epidemiological study designs',
      'Screening, sensitivity and specificity',
      'Biostatistics and hypothesis testing',
      'Communicable disease control and surveillance',
      'EPI vaccination schedule and cold chain',
      'Maternal, neonatal and child health',
      'Nutrition and deficiency diseases',
      'Occupational and environmental health',
      'Health systems and primary healthcare',
    ],
  },
];

export const FINAL_YEAR_SUBJECT_NAMES: string[] = FINAL_YEAR_100K_SUBJECTS.map((s) => s.subject);

export function getFinalYearSubjectSpec(subject: string): FinalYearSubjectSpec | undefined {
  const norm = normalizeFinalYearSubject(subject);
  return FINAL_YEAR_100K_SUBJECTS.find((s) => s.subject === norm);
}

/**
 * Maps a raw subject or specialty string to one of the exact 12 canonical
 * Final Year MBBS subject names. Returns null if the string cannot be
 * confidently mapped (e.g. generic 'Allied Clinical' or empty), so records are
 * NEVER randomly assigned to the wrong subject.
 */
export function normalizeFinalYearSubject(
  subject?: string,
  specialty?: string,
  topic?: string
): string | null {
  const candidates = [subject, specialty, topic]
    .map((v) => String(v || '').trim().toLowerCase())
    .filter(Boolean);

  for (const raw of candidates) {
    if (raw === 'allied clinical' || raw === 'unclassified') return null;
    for (const spec of FINAL_YEAR_100K_SUBJECTS) {
      if (raw === spec.subject.toLowerCase()) return spec.subject;
      if (spec.aliases.some((alias) => raw === alias)) return spec.subject;
    }
  }

  for (const raw of candidates) {
    if (raw === 'allied clinical' || raw === 'unclassified') return null;
    if (raw.includes('obs') || raw.includes('gyn') || raw.includes('preeclamp') || raw.includes('puerper')) {
      return 'Obstetrics & Gynaecology';
    }
    if (/\b(paed|pediat|neonat)/i.test(raw)) return 'Paediatrics';
    if (raw.includes('ortho') || raw.includes('fracture') || raw.includes('compartment')) {
      return 'Orthopaedics';
    }
    if (raw.includes('ophth') || /\beye\b|glaucoma|cataract|retin/i.test(raw)) {
      return 'Ophthalmology';
    }
    if (/\bent\b|otolar|otitis|sinusitis|laryn|tonsil|mastoid/i.test(raw)) {
      return 'ENT';
    }
    if (raw.includes('psych') || raw.includes('schizo') || raw.includes('bipolar') || raw.includes('delirium')) {
      return 'Psychiatry';
    }
    if (raw.includes('derma') || raw.includes('psoria') || raw.includes('eczema') || raw.includes('bullous')) {
      return 'Dermatology';
    }
    if (raw.includes('radio') || raw.includes('imaging') || raw.includes('x-ray') || raw.includes('angiograph')) {
      return 'Radiology';
    }
    if (raw.includes('anaes') || raw.includes('anes') || raw.includes('airway') || raw.includes('epidural')) {
      return 'Anaesthesia';
    }
    if (raw.includes('commun') || raw.includes('epidem') || raw.includes('biostat') || raw.includes('prevent') || raw.includes('epi vaccin')) {
      return 'Community Medicine';
    }
    if (raw.includes('surg') || raw.includes('urolog') || raw.includes('hernia') || raw.includes('appendi') || raw.includes('atls')) {
      return 'General Surgery';
    }
    if (raw.includes('medicine') || raw.includes('cardio') || raw.includes('nephro') || raw.includes('hepat') || raw.includes('neuro') || raw.includes('rheum') || raw.includes('endocrin') || raw.includes('haemat') || raw.includes('hemat') || raw.includes('gastro') || raw.includes('pulm') || raw.includes('respir')) {
      return 'General Medicine';
    }
  }

  return null;
}

/**
 * Returns database-matchable alias variants for a canonical Final Year subject
 * so SQL queries retrieve both 'Obstetrics & Gynaecology' and legacy 'Obstetrics and Gynaecology'.
 */
export function getFinalYearSubjectDbAliases(subject: string): string[] {
  const canonical = normalizeFinalYearSubject(subject);
  if (!canonical) return [subject.trim()].filter(Boolean);
  const set = new Set<string>([canonical]);
  if (canonical === 'Obstetrics & Gynaecology') {
    set.add('Obstetrics and Gynaecology');
    set.add('Obstetrics and Gynecology');
    set.add('Obs & Gynae');
  } else if (canonical === 'General Surgery') {
    set.add('Surgery');
  } else if (canonical === 'General Medicine') {
    set.add('Medicine');
    set.add('Internal Medicine');
  } else if (canonical === 'Anaesthesia') {
    set.add('Anaesthesia and Critical Care');
    set.add('Anesthesia');
  } else if (canonical === 'Paediatrics') {
    set.add('Pediatrics');
  } else if (canonical === 'Orthopaedics') {
    set.add('Orthopedics');
  }
  return Array.from(set);
}

const PLACEHOLDER_RE = /\b(placeholder|lorem ipsum|sample question|demo stem|todo|tbd)\b|^option [a-d]$/i;

export interface FinalYearValidationResult {
  valid: boolean;
  canonicalSubject: string | null;
  difficulty: FinalYearDifficultyLabel;
  difficultyLevel: 1 | 2 | 3;
  errors: string[];
}

export function normalizeFinalYearDifficulty(
  difficulty?: string,
  difficultyLevel?: number
): { label: FinalYearDifficultyLabel; level: 1 | 2 | 3 } {
  const raw = String(difficulty || '').trim().toLowerCase();
  if (raw === 'easy' || raw === 'basic' || difficultyLevel === 1) {
    return { label: 'Easy', level: 1 };
  }
  if (raw === 'difficult' || raw === 'very difficult' || raw === 'advanced' || raw === 'expert' || (difficultyLevel && difficultyLevel >= 3)) {
    return { label: 'Difficult', level: 3 };
  }
  return { label: 'Moderate', level: 2 };
}

/**
 * Strict validator for Final Year MBBS 100k batch imports:
 * requires exactly 4 distinct options (A-D), verified answer key, full explanation,
 * per-option incorrect explanations, pearl, learning objective, textbook reference
 * without fabricated page numbers, and a valid subject from the 12-subject distribution.
 */
export function validateFinalYearMcq(raw: Partial<McqItem>): FinalYearValidationResult {
  const errors: string[] = [];

  const canonicalSubject = normalizeFinalYearSubject(raw.subject, raw.specialty);
  if (!canonicalSubject) {
    errors.push(
      `Subject "${String(raw.subject || raw.specialty || '')}" does not match one of the 12 Final Year MBBS subjects.`
    );
  }

  const topic = String(raw.topic || '').trim();
  if (topic.length < 2) {
    errors.push('Topic is required.');
  }

  const question = String(raw.question || '').trim();
  if (question.length < 20) {
    errors.push('Question stem must be at least 20 characters.');
  } else if (PLACEHOLDER_RE.test(question)) {
    errors.push('Question stem contains placeholder text.');
  }

  const opts = Array.isArray(raw.options)
    ? raw.options.map((o) => String(o).trim()).filter(Boolean)
    : [];
  if (opts.length !== 4) {
    errors.push(`Final Year MBBS 100k MCQs require exactly 4 options A–D (received ${opts.length}).`);
  }
  if (opts.some((o) => PLACEHOLDER_RE.test(o))) {
    errors.push('Options must not contain placeholder text.');
  }
  if (new Set(opts.map((o) => o.toLowerCase())).size !== opts.length) {
    errors.push('All 4 options must be distinct.');
  }

  const correctIndex = Number(raw.correctIndex);
  if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex > 3) {
    errors.push('correctIndex must be an integer 0–3 corresponding to A–D.');
  }

  const explanation = String(raw.explanation || '').trim();
  if (explanation.length < 15) {
    errors.push('Detailed explanation of the correct answer is required (min 15 chars).');
  }

  const incExp = Array.isArray(raw.incorrectExplanations)
    ? raw.incorrectExplanations.map((x) => String(x).trim())
    : [];
  if (incExp.length !== 4 || incExp.some((x) => x.length < 3)) {
    errors.push('Explanations for all 4 options (A–D) are required.');
  }

  const pearl = String(raw.pearl || '').trim();
  if (pearl.length < 5) {
    errors.push('Clinical pearl is required.');
  }

  const obj = String(raw.learningObjective || '').trim();
  if (obj.length < 10) {
    errors.push('Learning objective is required (min 10 chars).');
  }

  const reference = String(raw.reference || '').trim();
  if (!reference) {
    errors.push('Authoritative textbook/reference is required.');
  } else if (/\bp\.\s*\d+|\bpage\s*\d+/i.test(reference)) {
    errors.push('Reference must not include fabricated page numbers.');
  }

  const { label: difficulty, level: difficultyLevel } = normalizeFinalYearDifficulty(
    raw.difficulty,
    raw.difficultyLevel
  );

  return {
    valid: errors.length === 0,
    canonicalSubject,
    difficulty,
    difficultyLevel,
    errors,
  };
}
