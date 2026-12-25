import type {
  AutoGenState,
  DifficultyLabel,
  Fcps1OneLinerBankStats,
  Fcps1OneLinerSubjectStats,
  OneLinerItem,
} from '../types/medical.ts';

export interface Fcps1OneLinerSubjectSpec {
  subject: string;
  target: number;
  topics: string[];
  references: string[];
}

export const FCPS1_ONELINER_TARGET_TOTAL = 10000;

export const FCPS1_ONELINER_SUBJECTS: Fcps1OneLinerSubjectSpec[] = [
  {
    subject: 'Anatomy',
    target: 1000,
    topics: [
      'Upper Limb & Brachial Plexus',
      'Lower Limb & Venous Drainage',
      'Thorax, Heart & Mediastinum',
      'Abdomen, Peritoneum & Inguinal Canal',
      'Pelvis & Perineum',
      'Head & Neck, Cranial Nerves & Triangles',
      'Neuroanatomy, Tracts & Circle of Willis',
      'Embryology & Pharyngeal Arches',
      'Histology & Epithelial Specializations',
    ],
    references: ["Snell's Clinical Anatomy", "Gray's Anatomy for Students", "Langman's Medical Embryology"],
  },
  {
    subject: 'Physiology',
    target: 900,
    topics: [
      'Cell Membrane & Nerve-Muscle Physiology',
      'Blood, Coagulation & Immunity',
      'Cardiovascular Cycle & Hemodynamics',
      'Respiratory Mechanics & Gas Transport',
      'Renal Clearance, Countercurrent & Acid-Base',
      'Gastrointestinal Secretions & Motility',
      'Endocrinology & Pituitary-Adrenal Axis',
      'Neurophysiology & Autonomic Control',
    ],
    references: ['Guyton and Hall Textbook of Medical Physiology', "Ganong's Review of Medical Physiology"],
  },
  {
    subject: 'Biochemistry',
    target: 700,
    topics: [
      'Enzymes, Kinetics & Coenzymes',
      'Glycolysis, TCA & Oxidative Phosphorylation',
      'Glycogen Storage & Gluconeogenesis',
      'Lipid Transport, Lipoproteins & Ketogenesis',
      'Amino Acid Disorders & Urea Cycle',
      'Heme Synthesis, Porphyrias & Jaundice',
      'Vitamins, Minerals & Nutrition',
      'Molecular Biology, DNA Repair & Genetics',
    ],
    references: ["Harper's Illustrated Biochemistry", 'Lippincott Illustrated Reviews: Biochemistry'],
  },
  {
    subject: 'Pathology',
    target: 1000,
    topics: [
      'Cell Injury, Necrosis & Apoptosis',
      'Acute & Chronic Inflammation',
      'Hemodynamic Disorders, Thrombosis & Shock',
      'Immunopathology & Hypersensitivity',
      'Neoplasia, Oncogenes & Tumor Markers',
      'Hematopathology, Anemias & Leukemias',
      'Cardiovascular & Pulmonary Pathology',
      'Renal, Hepatobiliary & GI Pathology',
      'Endocrine & CNS Pathology',
    ],
    references: ['Robbins & Cotran Pathologic Basis of Disease', 'Harsh Mohan Textbook of Pathology'],
  },
  {
    subject: 'Pharmacology',
    target: 900,
    topics: [
      'Pharmacokinetics & Pharmacodynamics',
      'Autonomic Nervous System Drugs',
      'Cardiovascular & Antihypertensive Drugs',
      'Diuretics & Renal Pharmacology',
      'CNS, Antiepileptics & Anaesthetics',
      'Antimicrobials & Resistance Mechanisms',
      'Anticancer & Immunosuppressant Drugs',
      'Endocrine Pharmacology & Toxicology Antidotes',
    ],
    references: ['Katzung Basic & Clinical Pharmacology', 'Goodman & Gilman Pharmacology'],
  },
  {
    subject: 'Microbiology',
    target: 750,
    topics: [
      'General Bacteriology & Sterilization',
      'Gram-Positive Cocci & Bacilli',
      'Gram-Negative Rods & Anaerobes',
      'Mycobacteria & Spirochetes',
      'Clinical Virology & Hepatitis Viruses',
      'Retroviruses & Arboviruses',
      'Medical Mycology',
      'Parasitology & Vector-Borne Infections',
    ],
    references: ['Levinson Review of Medical Microbiology & Immunology', 'Jawetz Medical Microbiology'],
  },
  {
    subject: 'Forensic Medicine',
    target: 500,
    topics: [
      'Personal Identification & Anthropometry',
      'Thanatology & Postmortem Changes',
      'Mechanical Injuries & Regional Trauma',
      'Forensic Ballistics & Thermal Injuries',
      'Asphyxial Deaths (Hanging, Strangulation, Drowning)',
      'Clinical & Analytical Toxicology',
      'Medical Jurisprudence & Ethics',
    ],
    references: ["Parikh's Textbook of Medical Jurisprudence", 'Reddy Essentials of Forensic Medicine'],
  },
  {
    subject: 'Community Medicine',
    target: 550,
    topics: [
      'Epidemiological Study Designs & Bias',
      'Biostatistics, Probability & Significance Tests',
      'Screening Test Validity & Predictive Values',
      'Communicable Disease Epidemiology & EPI Vaccines',
      'Nutrition, Demography & Family Planning',
      'Occupational & Environmental Health',
      'Health Systems & Disaster Management',
    ],
    references: ["Park's Textbook of Preventive and Social Medicine"],
  },
  {
    subject: 'Medicine',
    target: 950,
    topics: [
      'Cardiology & Acute Coronary Syndromes',
      'Pulmonology & Respiratory Failure',
      'Gastroenterology & Hepatology',
      'Nephrology & Electrolyte Emergencies',
      'Endocrinology & Metabolic Emergencies',
      'Neurology & Cerebrovascular Disease',
      'Rheumatology & Connective Tissue Diseases',
      'Infectious Diseases, Dermatology & Haematology',
    ],
    references: ["Davidson's Principles and Practice of Medicine", "Harrison's Principles of Internal Medicine"],
  },
  {
    subject: 'Surgery',
    target: 800,
    topics: [
      'Shock, ATLS Trauma & Burns Resuscitation',
      'Wound Healing, Surgical Nutrition & Sepsis',
      'Thyroid, Parathyroid & Breast Surgery',
      'Upper GI, Appendicitis & Hepatobiliary Surgery',
      'Colorectal & Abdominal Wall Hernias',
      'Vascular Surgery & Limb Ischemia',
      'Urology & Scrotal Emergencies',
      'Orthopaedics, Neurosurgical & Cardiothoracic Emergencies',
    ],
    references: ["Bailey & Love's Short Practice of Surgery", 'Sabiston Textbook of Surgery', 'ATLS 10th Edition'],
  },
  {
    subject: 'Obstetrics & Gynaecology',
    target: 550,
    topics: [
      'Physiological Changes in Pregnancy & Antenatal Care',
      'Hypertensive Disorders & Eclampsia',
      'Antepartum & Postpartum Hemorrhage',
      'Normal & Abnormal Labor, Pelvimetry',
      'Ectopic Pregnancy & Early Pregnancy Loss',
      'Gynaecological Oncology & Menstrual Disorders',
    ],
    references: ['Ten Teachers: Obstetrics & Gynaecology', 'Williams Obstetrics'],
  },
  {
    subject: 'Paediatrics',
    target: 450,
    topics: [
      'Neonatal Resuscitation & Neonatal Jaundice',
      'Neonatal Sepsis & Prematurity',
      'Congenital Heart Disease',
      'Developmental Milestones & Immunization',
      'Paediatric Respiratory & GI Emergencies',
      'Inborn Errors & Genetic Syndromes',
    ],
    references: ['Nelson Textbook of Pediatrics', 'Ghai Essential Pediatrics'],
  },
  {
    subject: 'Ophthalmology',
    target: 350,
    topics: [
      'Glaucoma & Aqueous Humor Dynamics',
      'Retinal Vascular Occlusions & Detachment',
      'Lens, Cataract & Corneal Pathologies',
      'Uveitis & Ocular Trauma',
      'Neuro-ophthalmology & Visual Pathway Lesions',
      'Refractive Errors, Orbit & Eyelid Disorders',
    ],
    references: ["Kanski's Clinical Ophthalmology", 'Parsons Diseases of the Eye'],
  },
  {
    subject: 'ENT',
    target: 300,
    topics: [
      'External & Middle Ear Pathologies',
      'Inner Ear, Vertigo & Tuning Fork Audiology',
      'Nose, Paranasal Sinuses & Epistaxis',
      'Pharynx, Tonsils & Deep Neck Spaces',
      'Larynx, Vocal Cord Palsies & Airway Emergencies',
      'Salivary Glands & Head-Neck Neoplasms',
    ],
    references: ['Dhingra Diseases of Ear, Nose and Throat', 'Scott-Brown Otorhinolaryngology'],
  },
  {
    subject: 'Behavioural Sciences',
    target: 300,
    topics: [
      'Medical Ethics, Consent & Confidentiality',
      'Doctor-Patient Communication & Breaking Bad News',
      'Learning Theories, Memory & Personality Psychology',
      'Stress, Coping, Defense Mechanisms & Grief',
      'Psychotic, Mood & Anxiety Disorders',
      'Substance Use, Delirium & Psychosomatic Medicine',
    ],
    references: ['Handbook of Behavioural Sciences (Mowadat H. Rana)', 'Kaplan & Sadock Synopsis of Psychiatry'],
  },
];

const SUBJECT_ALIAS_MAP: Record<string, string> = {
  anatomy: 'Anatomy',
  'gross anatomy': 'Anatomy',
  histology: 'Anatomy',
  embryology: 'Anatomy',
  neuroanatomy: 'Anatomy',
  physiology: 'Physiology',
  'general physiology': 'Physiology',
  'blood and immunity': 'Physiology',
  'cardiovascular physiology': 'Physiology',
  'respiratory physiology': 'Physiology',
  'renal physiology': 'Physiology',
  'gastrointestinal physiology': 'Physiology',
  biochemistry: 'Biochemistry',
  'cell biology and genetics': 'Biochemistry',
  pathology: 'Pathology',
  'special pathology': 'Pathology',
  pharmacology: 'Pharmacology',
  anaesthesia: 'Pharmacology',
  anesthesia: 'Pharmacology',
  'anaesthesia and critical care': 'Pharmacology',
  microbiology: 'Microbiology',
  'forensic medicine': 'Forensic Medicine',
  'community medicine': 'Community Medicine',
  medicine: 'Medicine',
  'general medicine': 'Medicine',
  cardiology: 'Medicine',
  pulmonology: 'Medicine',
  nephrology: 'Medicine',
  neurology: 'Medicine',
  gastroenterology: 'Medicine',
  endocrinology: 'Medicine',
  rheumatology: 'Medicine',
  dermatology: 'Medicine',
  radiology: 'Medicine',
  'emergency medicine': 'Medicine',
  surgery: 'Surgery',
  'general surgery': 'Surgery',
  'trauma and emergency surgery': 'Surgery',
  neurosurgery: 'Surgery',
  urology: 'Surgery',
  'vascular surgery': 'Surgery',
  'colorectal surgery': 'Surgery',
  'upper gi and hepatobiliary surgery': 'Surgery',
  orthopaedics: 'Surgery',
  orthopedics: 'Surgery',
  'obstetrics & gynaecology': 'Obstetrics & Gynaecology',
  'obstetrics and gynaecology': 'Obstetrics & Gynaecology',
  'obstetrics and gynecology': 'Obstetrics & Gynaecology',
  'ob/gyn': 'Obstetrics & Gynaecology',
  paediatrics: 'Paediatrics',
  pediatrics: 'Paediatrics',
  ophthalmology: 'Ophthalmology',
  eye: 'Ophthalmology',
  ent: 'ENT',
  otorhinolaryngology: 'ENT',
  'ear nose throat': 'ENT',
  'behavioural sciences': 'Behavioural Sciences',
  'behavioral sciences': 'Behavioural Sciences',
  psychiatry: 'Behavioural Sciences',
  'psychiatry & behavioural sciences': 'Behavioural Sciences',
};

export function isFcps1OneLiner(item: Pick<OneLinerItem, 'collection' | 'academicLevel' | 'bankSource' | 'status'>): boolean {
  if (item.bankSource === 'sample' || item.status === 'rejected') return false;
  return item.collection === 'FCPS1_OneLiners' || item.academicLevel === 'FCPS Part 1';
}

export function normalizeFcps1OneLinerSubject(subject?: string, specialty?: string, topic?: string): string {
  const candidates = [subject, specialty, topic]
    .map((s) => String(s || '').trim().toLowerCase())
    .filter(Boolean);

  for (const cand of candidates) {
    if (SUBJECT_ALIAS_MAP[cand]) return SUBJECT_ALIAS_MAP[cand];
    if (cand.includes('ophthalm')) return 'Ophthalmology';
    if (cand === 'ent' || cand.includes('otorhino') || cand.includes('epistaxis, ear')) return 'ENT';
    if (cand.includes('behaviour') || cand.includes('behavior') || cand.includes('psychiatr')) {
      return 'Behavioural Sciences';
    }
    if (cand.includes('orthopaed') || cand.includes('orthoped')) return 'Surgery';
    if (cand.includes('anaesthes') || cand.includes('anesthes')) return 'Pharmacology';
    if (cand.includes('dermatol')) return 'Medicine';
  }
  return 'Medicine';
}

export function getFcps1OneLinerSubjectSpec(subject: string): Fcps1OneLinerSubjectSpec | undefined {
  const canonical = normalizeFcps1OneLinerSubject(subject);
  return FCPS1_ONELINER_SUBJECTS.find((s) => s.subject === canonical);
}

export function difficultyLabelFromLevel(level: number): DifficultyLabel {
  if (level <= 1) return 'Easy';
  if (level === 2) return 'Moderate';
  if (level === 3) return 'Difficult';
  return 'Very Difficult';
}

export function computeFcps1OneLinerStats(
  oneLiners: OneLinerItem[],
  duplicatesBlocked: number,
  autoGenState: AutoGenState
): Fcps1OneLinerBankStats {
  const fcps1Items = oneLiners.filter((o) => isFcps1OneLiner(o));

  const subjectBuckets = new Map<string, { generated: number; published: number }>();
  for (const spec of FCPS1_ONELINER_SUBJECTS) {
    subjectBuckets.set(spec.subject, { generated: 0, published: 0 });
  }

  const diffBuckets: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
  let actuallyGenerated = 0;
  let published = 0;

  for (const item of fcps1Items) {
    actuallyGenerated++;
    if (item.status === 'published') published++;

    const subj = normalizeFcps1OneLinerSubject(item.subject, item.specialty, item.topic);
    const bucket = subjectBuckets.get(subj);
    if (bucket) {
      bucket.generated++;
      if (item.status === 'published') bucket.published++;
    }

    const lvl = Math.min(4, Math.max(1, Number(item.difficultyLevel) || 2));
    diffBuckets[lvl] = (diffBuckets[lvl] || 0) + 1;
  }

  const bySubject: Fcps1OneLinerSubjectStats[] = FCPS1_ONELINER_SUBJECTS.map((spec) => {
    const counts = subjectBuckets.get(spec.subject) || { generated: 0, published: 0 };
    const remaining = Math.max(0, spec.target - counts.published);
    return {
      subject: spec.subject,
      target: spec.target,
      generated: counts.generated,
      published: counts.published,
      remaining,
      pct: Math.min(100, Number(((counts.published / spec.target) * 100).toFixed(3))),
    };
  });

  return {
    target: FCPS1_ONELINER_TARGET_TOTAL,
    actuallyGenerated,
    published,
    remaining: Math.max(0, FCPS1_ONELINER_TARGET_TOTAL - published),
    duplicatesBlocked,
    bySubject,
    byDifficulty: [
      { level: 1, label: 'Easy', count: diffBuckets[1] || 0 },
      { level: 2, label: 'Moderate', count: diffBuckets[2] || 0 },
      { level: 3, label: 'Difficult', count: diffBuckets[3] || 0 },
      { level: 4, label: 'Very Difficult', count: diffBuckets[4] || 0 },
    ],
    autoGenState,
  };
}

export interface Fcps1OneLinerSlice {
  subject: string;
  topic: string;
  difficultyLevel: number;
  difficulty: DifficultyLabel;
  references: string[];
}

const DIFF_CYCLE = [1, 2, 2, 3, 4];

export function pickNextFcps1OneLinerSlice(
  stats: Fcps1OneLinerBankStats,
  stepIndex: number,
  preferredSubject?: string
): Fcps1OneLinerSlice | null {
  let chosenSpec: Fcps1OneLinerSubjectSpec | undefined;

  if (preferredSubject && preferredSubject !== 'All' && !preferredSubject.startsWith('All (')) {
    chosenSpec = getFcps1OneLinerSubjectSpec(preferredSubject);
  }

  if (!chosenSpec) {
    const underQuota = stats.bySubject
      .filter((s) => s.published < s.target)
      .sort((a, b) => a.published / a.target - b.published / b.target);
    if (underQuota.length === 0) return null;
    chosenSpec = FCPS1_ONELINER_SUBJECTS.find((s) => s.subject === underQuota[0].subject);
  }

  if (!chosenSpec) return null;

  const topic = chosenSpec.topics[stepIndex % chosenSpec.topics.length] || chosenSpec.subject;
  const difficultyLevel = DIFF_CYCLE[stepIndex % DIFF_CYCLE.length];

  return {
    subject: chosenSpec.subject,
    topic,
    difficultyLevel,
    difficulty: difficultyLabelFromLevel(difficultyLevel),
    references: [...chosenSpec.references],
  };
}
