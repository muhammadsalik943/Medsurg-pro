import type {
  AutoGenState,
  DifficultyLabel,
  Mbbs10kBankStats,
  MbbsYearDifficultyStats,
  MbbsYearStats,
  McqItem,
} from '../types/medical.ts';

export type MbbsYearKey =
  | '1st Year MBBS'
  | '2nd Year MBBS'
  | '3rd Year MBBS'
  | '4th Year MBBS'
  | 'Final Year MBBS';

export interface MbbsYearSubjectAllocation {
  subject: string;
  target: number;
  references: string[];
  modules: string[];
}

export interface MbbsYearAllocationSpec {
  year: MbbsYearKey;
  target: number;
  curriculumFocus: string;
  subjects: MbbsYearSubjectAllocation[];
}

export const MBBS_10K_TARGET_TOTAL = 10000;
export const MBBS_YEAR_TARGET_EACH = 2000;

export const MBBS_10K_YEAR_SPECS: MbbsYearAllocationSpec[] = [
  {
    year: '1st Year MBBS',
    target: 2000,
    curriculumFocus:
      'KMU Modular Curriculum — Foundation, Blood & Immunity, Locomotor/MSK, Cardiovascular & Respiratory modules',
    subjects: [
      {
        subject: 'Anatomy',
        target: 700,
        references: [
          "Gray's Anatomy for Students",
          "Snell's Clinical Anatomy",
          "Junqueira's Basic Histology",
          "Langman's Medical Embryology",
        ],
        modules: [
          'General & Applied Anatomy',
          'Upper Limb & Brachial Plexus',
          'Lower Limb & Gluteal Region',
          'Thorax & Mediastinum',
          'General Histology & Epithelia',
          'General Embryology & Pharyngeal Arches',
        ],
      },
      {
        subject: 'Physiology',
        target: 700,
        references: ['Guyton and Hall Textbook of Medical Physiology', "Ganong's Review of Medical Physiology"],
        modules: [
          'Cell Membrane & Nerve-Muscle Physiology',
          'Blood & Immunity',
          'Cardiovascular Physiology & ECG',
          'Respiratory Mechanics & Gas Exchange',
          'Autonomic Homeostasis',
        ],
      },
      {
        subject: 'Biochemistry',
        target: 600,
        references: [
          "Harper's Illustrated Biochemistry",
          'Lippincott Illustrated Reviews: Biochemistry',
          'Satyanarayana Biochemistry',
        ],
        modules: [
          'Cell Organelles, Buffers & pH',
          'Enzymes & Bioenergetics',
          'Carbohydrate Metabolism & Glycolysis',
          'Lipid Metabolism & Lipoproteins',
          'Amino Acids, Proteins & Heme',
          'Vitamins, Minerals & Nucleotides',
        ],
      },
    ],
  },
  {
    year: '2nd Year MBBS',
    target: 2000,
    curriculumFocus:
      'KMU Integrated Modular Curriculum — GI & Hepatobiliary, Renal, Endocrinology & Reproduction, Neurosciences & Special Senses',
    subjects: [
      {
        subject: 'Anatomy',
        target: 750,
        references: [
          "Snell's Clinical Anatomy",
          "Gray's Anatomy for Students",
          "Langman's Medical Embryology",
          "Junqueira's Basic Histology",
        ],
        modules: [
          'Abdomen, GI Viscera & Peritoneum',
          'Pelvis, Perineum & Urogenital Tract',
          'Head & Neck, Cranial Nerves & Triangles',
          'Neuroanatomy, Brainstem & Tracts',
          'Systemic Histology & Organogenesis',
        ],
      },
      {
        subject: 'Physiology',
        target: 750,
        references: ['Guyton and Hall Textbook of Medical Physiology', "Ganong's Review of Medical Physiology"],
        modules: [
          'Gastrointestinal Motility & Secretions',
          'Renal Clearance, GFR & Countercurrent',
          'Acid-Base & Fluid-Electrolyte Balance',
          'Endocrinology & Pituitary-Thyroid-Adrenal Axes',
          'Reproductive Physiology & Pregnancy',
          'Neurophysiology, Special Senses & Motor Control',
        ],
      },
      {
        subject: 'Biochemistry',
        target: 500,
        references: [
          "Harper's Illustrated Biochemistry",
          'Lippincott Illustrated Reviews: Biochemistry',
          'Satyanarayana Biochemistry',
        ],
        modules: [
          'Molecular Biology, DNA Replication & Gene Expression',
          'Molecular Diagnostics, PCR & Genetics',
          'Hormone Signal Transduction & Receptors',
          'Hepatic Detoxification, Bilirubin & Porphyrias',
          'Inborn Errors of Metabolism & Organ Function Tests',
        ],
      },
    ],
  },
  {
    year: '3rd Year MBBS',
    target: 2000,
    curriculumFocus:
      'KMU 3rd Professional MBBS — General & Systemic Pathology, Pharmacology & Therapeutics, Forensic Medicine, Community Medicine',
    subjects: [
      {
        subject: 'Pathology',
        target: 650,
        references: [
          'Robbins & Cotran Pathologic Basis of Disease',
          'Levinson Review of Medical Microbiology and Immunology',
        ],
        modules: [
          'Cell Injury, Necrosis & Apoptosis',
          'Acute & Chronic Inflammation & Repair',
          'Hemodynamic Disorders, Thrombosis & Shock',
          'Neoplasia & Tumor Markers',
          'Immunopathology, Hypersensitivity & Microbiological Agents',
        ],
      },
      {
        subject: 'Pharmacology',
        target: 650,
        references: ['Katzung Basic & Clinical Pharmacology', 'Goodman & Gilman Pharmacological Basis'],
        modules: [
          'General Pharmacokinetics & Pharmacodynamics',
          'Autonomic Nervous System Pharmacology',
          'Cardiovascular & Renal Drugs',
          'Antimicrobials & Chemotherapy',
          'CNS, Endocrine & Autacoid Pharmacology',
        ],
      },
      {
        subject: 'Forensic Medicine',
        target: 350,
        references: ["Parikh's Textbook of Medical Jurisprudence and Toxicology", 'Simpson Forensic Medicine'],
        modules: [
          'Thanatology & Postmortem Changes',
          'Identification, Autopsy & Asphyxial Deaths',
          'Forensic Traumatology & Ballistics',
          'Medical Jurisprudence, Consent & Ethics',
          'Clinical & Forensic Toxicology',
        ],
      },
      {
        subject: 'Community Medicine',
        target: 350,
        references: ["Park's Textbook of Preventive and Social Medicine", 'Public Health & Epidemiology (KMU)'],
        modules: [
          'Epidemiological Study Designs & Screening',
          'Biostatistics & Demography',
          'Communicable Disease Control & EPI Vaccination',
          'Maternal, Neonatal & Child Health (MNCH)',
          'Nutrition, Occupational & Environmental Health',
        ],
      },
    ],
  },
  {
    year: '4th Year MBBS',
    target: 2000,
    curriculumFocus:
      'KMU 4th Professional MBBS — General Medicine, General Surgery, Obstetrics & Gynaecology, ENT, Ophthalmology',
    subjects: [
      {
        subject: 'General Medicine',
        target: 450,
        references: [
          "Davidson's Principles and Practice of Medicine",
          "Harrison's Principles of Internal Medicine",
        ],
        modules: [
          'Cardiology & Rheumatic Heart Disease',
          'Pulmonology, Asthma, COPD & Tuberculosis',
          'Gastroenterology & Hepatology',
          'Nephrology & Electrolyte Emergencies',
          'Endocrinology, Haematology & Infectious Diseases',
        ],
      },
      {
        subject: 'General Surgery',
        target: 450,
        references: ["Bailey & Love's Short Practice of Surgery", 'Sabiston Textbook of Surgery'],
        modules: [
          'Wound Healing, Fluids & Surgical Shock',
          'Surgical Infections, Sepsis & Nutrition',
          'Hernias, Abdominal Wall & Acute Abdomen',
          'Thyroid, Parathyroid & Breast Surgery',
          'Upper GI, Hepatobiliary & Colorectal Surgery',
        ],
      },
      {
        subject: 'Obstetrics and Gynaecology',
        target: 400,
        references: ['Ten Teachers: Obstetrics & Gynaecology', 'Williams Obstetrics'],
        modules: [
          'Antenatal Care & Normal Labour',
          'Hypertensive Disorders & Obstetric Emergencies',
          'Abnormal Uterine Bleeding & Pelvic Infections',
          'Contraception, Infertility & Early Pregnancy Loss',
        ],
      },
      {
        subject: 'ENT',
        target: 350,
        references: ['Dhingra Diseases of Ear, Nose and Throat', "Scott-Brown's Otorhinolaryngology"],
        modules: [
          'Otology, Otitis Media & Hearing Loss',
          'Rhinology, Sinusitis & Epistaxis',
          'Pharynx, Tonsillitis & Neck Spaces',
          'Larynx, Stridor & Tracheostomy',
        ],
      },
      {
        subject: 'Ophthalmology',
        target: 350,
        references: ["Kanski's Clinical Ophthalmology", 'Parsons Diseases of the Eye'],
        modules: [
          'Refractive Errors, Eyelids & Lacrimal System',
          'Conjunctiva, Cornea & Keratitis',
          'Uveitis, Lens & Cataract Surgery',
          'Glaucoma & Neuro-ophthalmology',
        ],
      },
    ],
  },
  {
    year: 'Final Year MBBS',
    target: 2000,
    curriculumFocus:
      'KMU Final Professional MBBS — Integrated Clinical Medicine, Surgery, Obstetrics & Gynaecology, Paediatrics, ENT, Ophthalmology & Allied Specialties',
    subjects: [
      {
        subject: 'General Medicine',
        target: 450,
        references: [
          "Harrison's Principles of Internal Medicine",
          "Davidson's Principles and Practice of Medicine",
        ],
        modules: [
          'Acute Coronary Syndromes & Arrhythmias',
          'Neurology, Stroke & Seizure Emergencies',
          'DKA, Thyroid Storm & Sepsis Bundles',
          'Autoimmune, Rheumatology & Haematologic Malignancies',
        ],
      },
      {
        subject: 'General Surgery',
        target: 450,
        references: ["Bailey & Love's Short Practice of Surgery", 'ATLS 10th Edition'],
        modules: [
          'ATLS Trauma, Pneumothorax & Head Injury',
          'Surgical Oncology & Hepatobiliary Emergencies',
          'Urology, Vascular Surgery & Transplant',
          'Preoperative Risk & Postoperative Complications',
        ],
      },
      {
        subject: 'Obstetrics and Gynaecology',
        target: 350,
        references: ['Williams Obstetrics', 'Ten Teachers: Obstetrics & Gynaecology'],
        modules: [
          'Antepartum & Postpartum Hemorrhage',
          'Obstructed Labour, Malpresentation & Instrumental Delivery',
          'Gynaecological Oncology & Screening',
          'Urogynaecology, Fibroids & Endometriosis',
        ],
      },
      {
        subject: 'Paediatrics',
        target: 350,
        references: ['Nelson Textbook of Pediatrics', 'Basis of Pediatrics (Pervez Akbar)'],
        modules: [
          'Neonatology, Resuscitation & Neonatal Jaundice',
          'Growth, Nutrition, PEM & Vitamin Deficiencies',
          'Paediatric Immunization & Infectious Diseases',
          'Congenital Heart Disease, Respiratory & Nephrotic Syndrome',
        ],
      },
      {
        subject: 'ENT',
        target: 125,
        references: ['Dhingra Diseases of Ear, Nose and Throat'],
        modules: [
          'Head & Neck Neoplasms & Nasopharyngeal Carcinoma',
          'Vertigo, Meniere Disease & Acoustic Neuroma',
          'Airway Obstruction & Foreign Bodies',
        ],
      },
      {
        subject: 'Ophthalmology',
        target: 125,
        references: ["Kanski's Clinical Ophthalmology"],
        modules: [
          'Diabetic & Hypertensive Retinopathy',
          'Retinal Detachment, Retinoblastoma & Ocular Trauma',
          'Optic Neuritis, Papilledema & Amblyopia',
        ],
      },
      {
        subject: 'Allied Clinical',
        target: 150,
        references: [
          "Apley's System of Orthopaedics",
          "Rook's Textbook of Dermatology",
          'Kaplan & Sadock Psychiatry',
          "Morgan & Mikhail's Clinical Anesthesiology",
        ],
        modules: [
          'Orthopaedics & Fracture Emergencies',
          'Dermatology & Cutaneous Manifestations',
          'Psychiatry & Behavioural Emergencies',
          'Radiology, Anaesthesia & Emergency Medicine',
        ],
      },
    ],
  },
];

export const MBBS_10K_YEAR_KEYS: MbbsYearKey[] = MBBS_10K_YEAR_SPECS.map((y) => y.year);

export function isMbbsYearKey(level?: string): level is MbbsYearKey {
  return MBBS_10K_YEAR_KEYS.includes(level as MbbsYearKey);
}

/**
 * Strictly validates and classifies an MBBS MCQ's subject against the KMU year syllabus.
 * Returns { canonicalSubject, valid: false } when a subject belongs to a different academic year.
 */
export function classifyMbbsSubjectForYear(
  year: string,
  subject?: string,
  specialty?: string
): { canonicalSubject: string; valid: boolean } {
  const cleanSubject = String(subject || '').trim();
  const cleanSpecialty = String(specialty || '').trim();
  const rawFallback = cleanSubject || cleanSpecialty;
  const combined = (cleanSubject || cleanSpecialty).toLowerCase();

  if (year === '1st Year MBBS' || year === '2nd Year MBBS') {
    if (
      combined.includes('anat') ||
      combined.includes('histolog') ||
      combined.includes('embryolog') ||
      combined.includes('neuroanatom')
    ) {
      return { canonicalSubject: 'Anatomy', valid: true };
    }
    if (
      combined.includes('physio') ||
      combined.includes('blood') ||
      combined.includes('immun') ||
      combined.includes('cardio') ||
      combined.includes('respir') ||
      combined.includes('renal') ||
      combined.includes('gastro')
    ) {
      return { canonicalSubject: 'Physiology', valid: true };
    }
    if (
      combined.includes('biochem') ||
      combined.includes('cell') ||
      combined.includes('genetic') ||
      combined.includes('molecular')
    ) {
      return { canonicalSubject: 'Biochemistry', valid: true };
    }
    return { canonicalSubject: rawFallback || 'Unclassified', valid: false };
  }

  if (year === '3rd Year MBBS') {
    if (combined.includes('path') || combined.includes('micro')) {
      return { canonicalSubject: 'Pathology', valid: true };
    }
    if (combined.includes('pharm')) {
      return { canonicalSubject: 'Pharmacology', valid: true };
    }
    if (combined.includes('forens') || combined.includes('toxic') || combined.includes('juris')) {
      return { canonicalSubject: 'Forensic Medicine', valid: true };
    }
    if (combined.includes('commun') || combined.includes('epidem') || combined.includes('prevent')) {
      return { canonicalSubject: 'Community Medicine', valid: true };
    }
    return { canonicalSubject: rawFallback || 'Unclassified', valid: false };
  }

  if (year === '4th Year MBBS') {
    if (combined.includes('obs') || combined.includes('gyn')) {
      return { canonicalSubject: 'Obstetrics and Gynaecology', valid: true };
    }
    if (
      /\bent\b/i.test(combined) ||
      combined.includes('otolar') ||
      /\bear\b/i.test(combined) ||
      /\bnose\b/i.test(combined)
    ) {
      return { canonicalSubject: 'ENT', valid: true };
    }
    if (combined.includes('ophth') || /\beye\b/i.test(combined)) {
      return { canonicalSubject: 'Ophthalmology', valid: true };
    }
    if (combined.includes('surg')) {
      return { canonicalSubject: 'General Surgery', valid: true };
    }
    if (
      combined.includes('medicine') ||
      combined.includes('internal med') ||
      combined.includes('cardio') ||
      combined.includes('pulm') ||
      combined.includes('gastro') ||
      combined.includes('hepat') ||
      combined.includes('nephro') ||
      combined.includes('endocrin') ||
      combined.includes('haemat') ||
      combined.includes('hemat') ||
      combined.includes('infect')
    ) {
      return { canonicalSubject: 'General Medicine', valid: true };
    }
    return { canonicalSubject: rawFallback || 'Unclassified', valid: false };
  }

  if (year === 'Final Year MBBS') {
    if (combined.includes('obs') || combined.includes('gyn')) {
      return { canonicalSubject: 'Obstetrics and Gynaecology', valid: true };
    }
    if (
      combined.includes('ortho') ||
      combined.includes('derma') ||
      combined.includes('psych') ||
      combined.includes('radio') ||
      combined.includes('anaes') ||
      combined.includes('anes') ||
      combined.includes('emerg') ||
      combined.includes('allied')
    ) {
      return { canonicalSubject: 'Allied Clinical', valid: true };
    }
    if (/\b(paed|pediat)/i.test(combined)) {
      return { canonicalSubject: 'Paediatrics', valid: true };
    }
    if (/\bent\b/i.test(combined) || combined.includes('otolar')) {
      return { canonicalSubject: 'ENT', valid: true };
    }
    if (combined.includes('ophth') || /\beye\b/i.test(combined)) {
      return { canonicalSubject: 'Ophthalmology', valid: true };
    }
    if (combined.includes('surg')) {
      return { canonicalSubject: 'General Surgery', valid: true };
    }
    if (
      combined.includes('medicine') ||
      combined.includes('internal med') ||
      combined.includes('cardio') ||
      combined.includes('neuro') ||
      combined.includes('rheumat') ||
      combined.includes('endocrin') ||
      combined.includes('haemat') ||
      combined.includes('hemat')
    ) {
      return { canonicalSubject: 'General Medicine', valid: true };
    }
    return { canonicalSubject: rawFallback || 'Unclassified', valid: false };
  }

  return { canonicalSubject: rawFallback || 'General Medicine', valid: Boolean(rawFallback) };
}

/**
 * Normalizes any MBBS MCQ subject/specialty string into its canonical KMU year subject bucket.
 */
export function normalizeMbbsSubjectForYear(
  year: string,
  subject?: string,
  specialty?: string
): string {
  const res = classifyMbbsSubjectForYear(year, subject, specialty);
  if (res.valid) return res.canonicalSubject;
  if (year === '1st Year MBBS' || year === '2nd Year MBBS') return 'Anatomy';
  if (year === '3rd Year MBBS') return 'Pathology';
  if (year === '4th Year MBBS' || year === 'Final Year MBBS') return 'General Medicine';
  return res.canonicalSubject;
}

export function matchesMbbsSubjectFilter(
  mcq: Pick<McqItem, 'academicLevel' | 'subject' | 'specialty'>,
  filterSubject?: string
): boolean {
  if (!filterSubject || filterSubject === 'All') return true;
  if (mcq.subject === filterSubject || mcq.specialty === filterSubject) return true;
  if (isMbbsYearKey(mcq.academicLevel)) {
    const norm = normalizeMbbsSubjectForYear(mcq.academicLevel, mcq.subject, mcq.specialty);
    if (norm.toLowerCase() === filterSubject.toLowerCase()) return true;
    const fLower = filterSubject.toLowerCase();
    if (
      (fLower.includes('gyn') || fLower.includes('obs')) &&
      norm === 'Obstetrics and Gynaecology'
    ) {
      return true;
    }
    if (fLower === 'medicine' && norm === 'General Medicine') return true;
    if (fLower === 'surgery' && norm === 'General Surgery') return true;
  }
  return false;
}

export function computeMbbs10kStats(
  mcqs: McqItem[],
  duplicatesBlocked: number,
  autoGenState: AutoGenState
): Mbbs10kBankStats {
  const validMbbs = mcqs.filter(
    (m) => m.bankSource !== 'sample' && m.status !== 'rejected' && isMbbsYearKey(m.academicLevel)
  );

  const byYear: MbbsYearStats[] = MBBS_10K_YEAR_SPECS.map((yearSpec) => {
    const yearMcqs = validMbbs.filter((m) => m.academicLevel === yearSpec.year);
    const subjMap = new Map<string, { saved: number; published: number }>();
    for (const s of yearSpec.subjects) {
      subjMap.set(s.subject, { saved: 0, published: 0 });
    }

    const diffCounts: Record<1 | 2 | 3 | 4, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };

    for (const m of yearMcqs) {
      const normSubj = normalizeMbbsSubjectForYear(yearSpec.year, m.subject, m.specialty);
      const bucket = subjMap.get(normSubj) || { saved: 0, published: 0 };
      bucket.saved++;
      if (m.status === 'published') bucket.published++;
      subjMap.set(normSubj, bucket);

      const lvl = Math.min(4, Math.max(1, Number(m.difficultyLevel) || 2)) as 1 | 2 | 3 | 4;
      diffCounts[lvl]++;
    }

    const bySubject = yearSpec.subjects.map((s) => {
      const counts = subjMap.get(s.subject) || { saved: 0, published: 0 };
      const remaining = Math.max(0, s.target - counts.published);
      return {
        subject: s.subject,
        target: s.target,
        saved: counts.saved,
        published: counts.published,
        remaining,
        pct: Math.min(100, Math.round((counts.published / s.target) * 100)),
      };
    });

    const published = yearMcqs.filter((m) => m.status === 'published').length;
    const saved = yearMcqs.length;
    const remaining = Math.max(0, yearSpec.target - published);

    const byDifficulty: MbbsYearDifficultyStats[] = [
      { level: 1, label: 'Easy', count: diffCounts[1] },
      { level: 2, label: 'Moderate', count: diffCounts[2] },
      { level: 3, label: 'Difficult', count: diffCounts[3] },
      { level: 4, label: 'Very Difficult', count: diffCounts[4] },
    ];

    return {
      year: yearSpec.year,
      target: yearSpec.target,
      saved,
      published,
      remaining,
      pct: Math.min(100, Math.round((published / yearSpec.target) * 100)),
      bySubject,
      byDifficulty,
    };
  });

  const savedTotal = byYear.reduce((s, y) => s + y.saved, 0);
  const publishedTotal = byYear.reduce((s, y) => s + y.published, 0);
  const remaining = Math.max(0, MBBS_10K_TARGET_TOTAL - publishedTotal);

  const totalDiff: Record<1 | 2 | 3 | 4, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
  for (const y of byYear) {
    for (const d of y.byDifficulty) {
      totalDiff[d.level] += d.count;
    }
  }

  const labels: Record<1 | 2 | 3 | 4, DifficultyLabel> = {
    1: 'Easy',
    2: 'Moderate',
    3: 'Difficult',
    4: 'Very Difficult',
  };

  return {
    targetTotal: MBBS_10K_TARGET_TOTAL,
    savedTotal,
    publishedTotal,
    remaining,
    duplicatesBlocked,
    byYear,
    byDifficulty: ([1, 2, 3, 4] as const).map((lvl) => ({
      level: lvl,
      label: labels[lvl],
      count: totalDiff[lvl],
    })),
    autoGenState,
  };
}
