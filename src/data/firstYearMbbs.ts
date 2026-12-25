import type { McqItem } from '../types/medical.ts';
import { FIRST_YEAR_MBBS_BATCH_100 } from './firstYearBatch100.ts';

export interface FirstYearSubjectSpec {
  subject: string;
  parentGroup: 'Anatomy' | 'Physiology' | 'Biochemistry' | 'Integrated';
  target: number;
  references: string[];
  topics: string[];
}

export const FIRST_YEAR_MBBS_TARGET_TOTAL = 10000;

export const FIRST_YEAR_MBBS_SUBJECTS: FirstYearSubjectSpec[] = [
  {
    subject: 'Gross Anatomy',
    parentGroup: 'Anatomy',
    target: 1800,
    references: ["Gray's Anatomy for Students", "Snell's Clinical Anatomy"],
    topics: [
      'Anatomical terminology and planes',
      'Upper limb',
      'Lower limb',
      'Thorax',
      'Abdomen',
      'Pelvis and perineum',
      'Head and neck',
      'Back',
      'Bones and joints',
      'Muscles and their actions',
      'Arterial supply',
      'Venous drainage',
      'Lymphatic drainage',
      'Peripheral nerves',
      'Cranial nerves',
      'Applied anatomy',
      'Anatomical relations',
      'Clinical correlations',
    ],
  },
  {
    subject: 'Histology',
    parentGroup: 'Anatomy',
    target: 700,
    references: ["Junqueira's Basic Histology"],
    topics: [
      'Epithelial tissue',
      'Connective tissue',
      'Cartilage and bone',
      'Muscle tissue',
      'Nervous tissue',
      'Blood cells',
      'Microscopic organ structure',
    ],
  },
  {
    subject: 'Embryology',
    parentGroup: 'Anatomy',
    target: 600,
    references: ["Langman's Medical Embryology"],
    topics: [
      'Gametogenesis',
      'Fertilization',
      'Implantation',
      'Germ layers',
      'Organogenesis',
      'Congenital anomalies',
      'Placenta and fetal development',
    ],
  },
  {
    subject: 'Neuroanatomy',
    parentGroup: 'Anatomy',
    target: 500,
    references: ["Snell's Clinical Anatomy", "Gray's Anatomy for Students"],
    topics: [
      'Spinal cord and ascending/descending tracts',
      'Brainstem and cranial nerve nuclei',
      'Cerebellum and basal ganglia',
      'Cerebral cortex and Brodmann areas',
      'Diencephalon, thalamus, and hypothalamus',
      'Ventricular system, CSF, and meninges',
      'Blood supply of brain and Circle of Willis',
    ],
  },
  {
    subject: 'General Physiology',
    parentGroup: 'Physiology',
    target: 1500,
    references: ['Guyton and Hall', "Ganong's Review of Medical Physiology"],
    topics: [
      'Cell physiology',
      'Membrane transport',
      'Action potentials',
      'Muscle physiology',
      'Nerve physiology',
      'Endocrinology',
      'Reproductive physiology',
      'Temperature regulation',
    ],
  },
  {
    subject: 'Blood and Immunity',
    parentGroup: 'Physiology',
    target: 700,
    references: ['Guyton and Hall', "Ganong's Review of Medical Physiology"],
    topics: [
      'Blood physiology',
      'Erythropoiesis and hemoglobin',
      'White blood cells and granulocytes',
      'Haemostasis and coagulation cascade',
      'Blood groups and transfusion reactions',
      'Innate and adaptive immunity',
    ],
  },
  {
    subject: 'Cardiovascular Physiology',
    parentGroup: 'Physiology',
    target: 700,
    references: ['Guyton and Hall', "Ganong's Review of Medical Physiology"],
    topics: [
      'Cardiac muscle action potential and pacemaker',
      'Cardiac cycle and pressure-volume loops',
      'ECG waveforms and arrhythmias',
      'Cardiac output, Frank-Starling law, and venous return',
      'Hemodynamics, Poiseuille law, and microcirculation',
      'Baroreceptor reflex and arterial blood pressure regulation',
    ],
  },
  {
    subject: 'Respiratory Physiology',
    parentGroup: 'Physiology',
    target: 500,
    references: ['Guyton and Hall', "Ganong's Review of Medical Physiology"],
    topics: [
      'Pulmonary mechanics, compliance, and surfactant',
      'Lung volumes, capacities, and dead space',
      'Ventilation-perfusion (V/Q) matching',
      'Oxygen-hemoglobin dissociation curve and Bohr effect',
      'Carbon dioxide transport and Haldane effect',
      'Neural and chemical control of breathing',
    ],
  },
  {
    subject: 'Renal Physiology',
    parentGroup: 'Physiology',
    target: 500,
    references: ['Guyton and Hall', "Ganong's Review of Medical Physiology"],
    topics: [
      'Glomerular filtration rate and Starling forces',
      'Renal clearance and autoregulation',
      'Tubular reabsorption and secretion',
      'Countercurrent multiplier and urine concentration',
      'Acid-base balance and renal compensation',
      'Renin-angiotensin-aldosterone system and ADH',
    ],
  },
  {
    subject: 'Gastrointestinal Physiology',
    parentGroup: 'Physiology',
    target: 500,
    references: ['Guyton and Hall', "Ganong's Review of Medical Physiology"],
    topics: [
      'Enteric nervous system and GI motility',
      'Salivary and gastric acid secretion',
      'Pancreatic and biliary secretions',
      'Digestion and absorption of carbohydrates, proteins, and lipids',
      'GI hormones (gastrin, CCK, secretin, GIP, motilin)',
      'Hepatic physiology and bilirubin metabolism',
    ],
  },
  {
    subject: 'Biochemistry',
    parentGroup: 'Biochemistry',
    target: 1500,
    references: [
      "Harper's Illustrated Biochemistry",
      'Lippincott Illustrated Reviews: Biochemistry',
      'Satyanarayana Biochemistry',
    ],
    topics: [
      'Carbohydrate metabolism',
      'Glycolysis',
      'Gluconeogenesis',
      'Glycogen metabolism',
      'TCA cycle',
      'Electron transport chain',
      'Lipid metabolism',
      'Protein metabolism',
      'Amino acids',
      'Enzymes',
      'Vitamins',
      'Minerals',
      'Metabolic disorders',
      'Clinical biochemistry',
      'Acid-base biochemistry',
    ],
  },
  {
    subject: 'Cell Biology and Genetics',
    parentGroup: 'Biochemistry',
    target: 500,
    references: [
      "Harper's Illustrated Biochemistry",
      'Lippincott Illustrated Reviews: Biochemistry',
      'Satyanarayana Biochemistry',
    ],
    topics: [
      'Nucleic acids and purine/pyrimidine metabolism',
      'DNA replication and repair mechanisms',
      'Transcription and RNA processing',
      'Translation and post-translational modifications',
      'Gene regulation (lac operon, epigenetics)',
      'Molecular biology techniques (PCR, blotting, CRISPR)',
      'Chromosomal disorders and Mendelian genetics',
    ],
  },
];

export const FIRST_YEAR_DIFFICULTY_PLAN = [
  {
    level: 1,
    label: 'Easy',
    description: 'Basic recall and definitions',
    targetPct: 25,
    targetCount: 2500,
  },
  {
    level: 2,
    label: 'Moderate',
    description: 'Understanding and conceptual questions',
    targetPct: 35,
    targetCount: 3500,
  },
  {
    level: 3,
    label: 'Difficult',
    description: 'Applied anatomy, clinical and mechanism-based questions',
    targetPct: 25,
    targetCount: 2500,
  },
  {
    level: 4,
    label: 'Very Difficult',
    description: 'Difficult university examination and integrated conceptual questions',
    targetPct: 15,
    targetCount: 1500,
  },
] as const;

export const FIRST_YEAR_REFERENCE_BOOKS = {
  ANATOMY: [
    "Gray's Anatomy for Students",
    "Snell's Clinical Anatomy",
    "Langman's Medical Embryology",
    "Junqueira's Basic Histology",
  ],
  PHYSIOLOGY: [
    'Guyton and Hall',
    "Ganong's Review of Medical Physiology",
  ],
  BIOCHEMISTRY: [
    "Harper's Illustrated Biochemistry",
    'Lippincott Illustrated Reviews: Biochemistry',
    'Satyanarayana Biochemistry',
  ],
} as const;

export const FIRST_YEAR_SUBJECT_NAMES = FIRST_YEAR_MBBS_SUBJECTS.map((s) => s.subject);

export function normalizeFirstYearSubject(subject?: string, specialty?: string): string {
  const candidates = [subject, specialty].filter(Boolean).map((s) => String(s).trim());
  for (const c of candidates) {
    const exact = FIRST_YEAR_MBBS_SUBJECTS.find((s) => s.subject.toLowerCase() === c.toLowerCase());
    if (exact) return exact.subject;
  }
  const combined = candidates.join(' ').toLowerCase();
  if (combined.includes('histolog')) return 'Histology';
  if (combined.includes('embryolog')) return 'Embryology';
  if (combined.includes('neuroanatom')) return 'Neuroanatomy';
  if (combined.includes('anat')) return 'Gross Anatomy';
  if (combined.includes('blood') || combined.includes('immun') || combined.includes('haem')) return 'Blood and Immunity';
  if (combined.includes('cardio')) return 'Cardiovascular Physiology';
  if (combined.includes('respir')) return 'Respiratory Physiology';
  if (combined.includes('renal') || combined.includes('kidney')) return 'Renal Physiology';
  if (combined.includes('gastro') || combined.includes('gi')) return 'Gastrointestinal Physiology';
  if (combined.includes('physio')) return 'General Physiology';
  if (combined.includes('cell') || combined.includes('genetic') || combined.includes('molecular')) {
    return 'Cell Biology and Genetics';
  }
  if (combined.includes('biochem')) return 'Biochemistry';
  return candidates[0] || 'Unclassified';
}

export function getFirstYearParentGroup(subject?: string, specialty?: string): 'Anatomy' | 'Physiology' | 'Biochemistry' | 'Integrated' {
  const norm = normalizeFirstYearSubject(subject, specialty);
  const spec = FIRST_YEAR_MBBS_SUBJECTS.find((s) => s.subject === norm);
  return spec?.parentGroup || 'Integrated';
}

export function matchesSubjectFilter(mcq: Pick<McqItem, 'academicLevel' | 'subject' | 'specialty'>, filterSubject: string): boolean {
  if (!filterSubject || filterSubject === 'All') return true;
  const fLower = filterSubject.trim().toLowerCase();
  const sLower = String(mcq.subject || '').trim().toLowerCase();
  if (sLower && sLower === fLower) return true;
  if (!sLower && String(mcq.specialty || '').trim().toLowerCase() === fLower) return true;
  if (mcq.academicLevel === '1st Year MBBS') {
    const norm = normalizeFirstYearSubject(mcq.subject, mcq.specialty);
    if (norm.toLowerCase() === fLower) return true;
    const parentGroup = getFirstYearParentGroup(mcq.subject, mcq.specialty);
    if (
      (filterSubject === 'Anatomy' || filterSubject === 'Physiology' || filterSubject === 'Biochemistry') &&
      parentGroup === filterSubject
    ) {
      return true;
    }
  }
  return false;
}

export const FIRST_YEAR_MBBS_SEED_MCQS: McqItem[] = [
  // 1. Gross Anatomy (3)
  {
    id: 'FY-MCQ-001',
    collection: 'MBBS_MCQs',
    academicLevel: '1st Year MBBS',
    specialty: 'Gross Anatomy',
    subject: 'Gross Anatomy',
    topic: 'Anatomical terminology and planes',
    subtopic: 'Anatomical Planes',
    questionType: 'Anatomy & Applied Anatomy',
    difficulty: 'Easy',
    difficultyLevel: 1,
    status: 'published',
    bankSource: 'curated',
    question:
      'Which anatomical plane divides the body into unequal left and right portions parallel to the median plane?',
    options: [
      'Coronal (frontal) plane',
      'Transverse (horizontal) plane',
      'Parasagittal plane',
      'Oblique plane',
    ],
    correctIndex: 2,
    explanation:
      'Any vertical plane parallel to the median (midsagittal) plane that divides the body into unequal right and left portions is termed a parasagittal (paramedian) plane.',
    incorrectExplanations: [
      'The coronal plane divides the body into anterior and posterior portions.',
      'The transverse plane divides the body into superior and inferior portions.',
      'Correct answer.',
      'Oblique planes pass at angles other than right angles to the orthogonal planes.',
    ],
    pearl: 'A midsagittal (median) plane passes through the midline dividing the body into equal right and left halves.',
    reference: "Gray's Anatomy for Students",
  },
  {
    id: 'FY-MCQ-002',
    collection: 'MBBS_MCQs',
    academicLevel: '1st Year MBBS',
    specialty: 'Gross Anatomy',
    subject: 'Gross Anatomy',
    topic: 'Upper limb',
    subtopic: 'Carpal Tunnel & Median Nerve',
    questionType: 'Clinical Scenario',
    difficulty: 'Difficult',
    difficultyLevel: 3,
    status: 'published',
    bankSource: 'curated',
    question:
      'A 45-year-old typist develops numbness over the palmar aspect of the lateral 3.5 digits and wasting of the thenar eminence, while cutaneous sensation over the central palm remains intact. Which branch preserves sensation over the central palm?',
    options: [
      'Recurrent motor branch of the median nerve',
      'Palmar cutaneous branch of the median nerve',
      'Superficial branch of the radial nerve',
      'Deep branch of the ulnar nerve',
    ],
    correctIndex: 1,
    explanation:
      'The palmar cutaneous branch of the median nerve arises proximal to the flexor retinaculum and passes superficial to the carpal tunnel, sparing central palmar sensation in carpal tunnel syndrome.',
    incorrectExplanations: [
      'The recurrent branch is purely motor to the thenar muscles (opponens, abductor pollicis brevis, flexor pollicis brevis).',
      'Correct answer.',
      'The superficial radial nerve supplies the dorsolateral hand, not the central palm.',
      'The deep ulnar branch is motor to intrinsic hand muscles.',
    ],
    pearl: 'In carpal tunnel syndrome, thenar eminence muscles atrophy while sensation over the thenar palm itself is preserved.',
    reference: "Snell's Clinical Anatomy",
  },
  {
    id: 'FY-MCQ-003',
    collection: 'MBBS_MCQs',
    academicLevel: '1st Year MBBS',
    specialty: 'Gross Anatomy',
    subject: 'Gross Anatomy',
    topic: 'Thorax',
    subtopic: 'Sternal Angle Landmarks',
    questionType: 'Anatomy & Applied Anatomy',
    difficulty: 'Moderate',
    difficultyLevel: 2,
    status: 'published',
    bankSource: 'curated',
    question:
      'Which anatomical event consistently occurs at the transverse thoracic plane passing through the sternal angle (angle of Louis) at the T4–T5 intervertebral disc?',
    options: [
      'Passage of the inferior vena cava through the diaphragm',
      'Bifurcation of the trachea into right and left main bronchi',
      'Crossing of the esophagus through the muscular diaphragm',
      'Origin of the celiac trunk from the abdominal aorta',
    ],
    correctIndex: 1,
    explanation:
      'At the T4–T5 level (sternal angle), the trachea bifurcates at the carina, the aortic arch begins and ends, the azygos vein arches into the SVC, and the thoracic duct crosses to the left.',
    incorrectExplanations: [
      'The IVC passes through the central tendon of the diaphragm at T8.',
      'Correct answer.',
      'The esophagus traverses the diaphragm at T10.',
      'The celiac trunk arises from the abdominal aorta at T12–L1.',
    ],
    pearl: 'The 2nd costal cartilage articulates directly with the sternal angle, making it the primary clinical landmark for counting ribs.',
    reference: "Gray's Anatomy for Students",
  },

  // 2. Histology (3)
  {
    id: 'FY-MCQ-004',
    collection: 'MBBS_MCQs',
    academicLevel: '1st Year MBBS',
    specialty: 'Histology',
    subject: 'Histology',
    topic: 'Epithelial tissue',
    subtopic: 'Urothelium',
    questionType: 'Single Best Answer',
    difficulty: 'Easy',
    difficultyLevel: 1,
    status: 'published',
    bankSource: 'curated',
    question:
      'Which type of epithelium lines the renal calyces, ureters, and urinary bladder, featuring large dome-shaped umbrella cells on its luminal surface?',
    options: [
      'Pseudostratified ciliated columnar epithelium',
      'Stratified squamous non-keratinized epithelium',
      'Transitional epithelium (urothelium)',
      'Simple cuboidal epithelium',
    ],
    correctIndex: 2,
    explanation:
      'Transitional epithelium (urothelium) has specialized superficial umbrella cells containing uroplakin plaques that stretch when the urinary bladder distends and protect underlying tissue from hypertonic urine.',
    incorrectExplanations: [
      'Pseudostratified ciliated columnar epithelium lines the conducting respiratory tract.',
      'Stratified squamous non-keratinized epithelium lines the esophagus and vagina.',
      'Correct answer.',
      'Simple cuboidal epithelium lines thyroid follicles and kidney tubules.',
    ],
    pearl: 'Umbrella cells in urothelium flatten during bladder filling and remain linked by tight junctions.',
    reference: "Junqueira's Basic Histology",
  },
  {
    id: 'FY-MCQ-005',
    collection: 'MBBS_MCQs',
    academicLevel: '1st Year MBBS',
    specialty: 'Histology',
    subject: 'Histology',
    topic: 'Cartilage and bone',
    subtopic: 'Haversian Systems',
    questionType: 'Single Best Answer',
    difficulty: 'Moderate',
    difficultyLevel: 2,
    status: 'published',
    bankSource: 'curated',
    question:
      'In compact lamellar bone, which microscopic channels run transversely or obliquely to connect adjacent Haversian (osteonic) canals with the periosteum and endosteum?',
    options: [
      'Canaliculi',
      'Perforating (Volkmann) canals',
      'Lacunae',
      'Sharpey fibers',
    ],
    correctIndex: 1,
    explanation:
      'Volkmann (perforating) canals lack concentric lamellae and run perpendicular to osteons, carrying blood vessels from the periosteum/endosteum into Haversian canals.',
    incorrectExplanations: [
      'Canaliculi radiate from lacunae to interconnect osteocyte processes via gap junctions.',
      'Correct answer.',
      'Lacunae are the matrix cavities housing individual osteocytes.',
      'Sharpey fibers are perforating collagen bundles anchoring the periosteum to bone.',
    ],
    pearl: 'Unlike Haversian canals, Volkmann canals are NOT surrounded by concentric bony lamellae.',
    reference: "Junqueira's Basic Histology",
  },
  {
    id: 'FY-MCQ-006',
    collection: 'MBBS_MCQs',
    academicLevel: '1st Year MBBS',
    specialty: 'Histology',
    subject: 'Histology',
    topic: 'Microscopic organ structure',
    subtopic: 'Liver Lobule & Space of Disse',
    questionType: 'Anatomy & Applied Anatomy',
    difficulty: 'Difficult',
    difficultyLevel: 3,
    status: 'published',
    bankSource: 'curated',
    question:
      'Which specialized perisinusoidal cells located in the space of Disse store Vitamin A in lipid droplets and transform into collagen-producing myofibroblasts during hepatic injury?',
    options: [
      'Kupffer cells',
      'Hepatic stellate (Ito) cells',
      'Oval progenitor cells',
      'Cholangiocytes',
    ],
    correctIndex: 1,
    explanation:
      'Hepatic stellate (Ito) cells reside in the perisinusoidal space of Disse, store retinoids (Vitamin A), and upon chronic liver injury secrete Type I and Type III collagen driving hepatic fibrosis.',
    incorrectExplanations: [
      'Kupffer cells are specialized intrasinusoidal macrophages derived from monocytes.',
      'Correct answer.',
      'Oval cells are facultative hepatic stem cells in the canals of Hering.',
      'Cholangiocytes are epithelial cells lining intrahepatic bile ducts.',
    ],
    pearl: 'Space of Disse lies between the fenestrated sinusoidal endothelium and the microvillous sinusoidal surface of hepatocytes.',
    reference: "Junqueira's Basic Histology",
  },

  // 3. Embryology (3)
  {
    id: 'FY-MCQ-007',
    collection: 'MBBS_MCQs',
    academicLevel: '1st Year MBBS',
    specialty: 'Embryology',
    subject: 'Embryology',
    topic: 'Germ layers',
    subtopic: 'Neural Crest Derivatives',
    questionType: 'Single Best Answer',
    difficulty: 'Moderate',
    difficultyLevel: 2,
    status: 'published',
    bankSource: 'curated',
    question:
      'Which of the following structures is derived from embryonic neural crest cells rather than the neural tube?',
    options: [
      'Anterior horn motor neurons of the spinal cord',
      'Oligodendrocytes of the central nervous system',
      'Adrenal medulla chromaffin cells and dorsal root ganglia',
      'Ependymal cells lining the central canal',
    ],
    correctIndex: 2,
    explanation:
      'Neural crest cells migrate extensively to form dorsal root ganglia, autonomic ganglia, adrenal medulla chromaffin cells, Schwann cells, melanocytes, and craniofacial cartilage/aorticopulmonary septum.',
    incorrectExplanations: [
      'Spinal motor neurons derive from the basal plate of the neural tube.',
      'Oligodendrocytes derive from neuroectoderm of the neural tube.',
      'Correct answer.',
      'Ependymal cells line the ventricular/central canal from neural tube neuroepithelium.',
    ],
    pearl: 'Schwann cells (PNS myelin) arise from neural crest, whereas oligodendrocytes (CNS myelin) arise from the neural tube.',
    reference: "Langman's Medical Embryology",
  },
  {
    id: 'FY-MCQ-008',
    collection: 'MBBS_MCQs',
    academicLevel: '1st Year MBBS',
    specialty: 'Embryology',
    subject: 'Embryology',
    topic: 'Congenital anomalies',
    subtopic: 'Pharyngeal Arches',
    questionType: 'Clinical Scenario',
    difficulty: 'Difficult',
    difficultyLevel: 3,
    status: 'published',
    bankSource: 'curated',
    question:
      'A newborn presents with hypocalcemic tetany, absent thymic shadow on chest radiograph, and truncus arteriosus. Failure of development of which embryonic structures accounts for this constellation?',
    options: [
      '1st and 2nd pharyngeal pouches',
      '3rd and 4th pharyngeal pouches',
      '3rd and 4th pharyngeal clefts',
      'Mesonephric and paramesonephric ducts',
    ],
    correctIndex: 1,
    explanation:
      'DiGeorge syndrome (22q11.2 deletion) impairs neural crest migration into the 3rd and 4th pharyngeal pouches, causing thymic aplasia (T-cell deficiency), parathyroid hypoplasia (hypocalcemia), and conotruncal cardiac defects.',
    incorrectExplanations: [
      '1st pouch forms the middle ear cavity; 2nd pouch forms the palatine tonsillar fossa.',
      'Correct answer.',
      '2nd–4th pharyngeal clefts normally obliterate via the cervical sinus.',
      'These ducts form the internal reproductive and renal collecting structures.',
    ],
    pearl: '3rd pharyngeal pouch gives inferior parathyroids and thymus; 4th pouch gives superior parathyroids and ultimobranchial body.',
    reference: "Langman's Medical Embryology",
  },
  {
    id: 'FY-MCQ-009',
    collection: 'MBBS_MCQs',
    academicLevel: '1st Year MBBS',
    specialty: 'Embryology',
    subject: 'Embryology',
    topic: 'Placenta and fetal development',
    subtopic: 'Fetal Shunts',
    questionType: 'Single Best Answer',
    difficulty: 'Easy',
    difficultyLevel: 1,
    status: 'published',
    bankSource: 'curated',
    question:
      'After birth, closure of the umbilical vein forms which permanent fibrous anatomical remnant in the adult liver?',
    options: [
      'Ligamentum venosum',
      'Ligamentum teres hepatis (round ligament)',
      'Medial umbilical ligament',
      'Median umbilical ligament',
    ],
    correctIndex: 1,
    explanation:
      'The left umbilical vein obliterates postpartum to become the ligamentum teres hepatis running in the free margin of the falciform ligament.',
    incorrectExplanations: [
      'Ligamentum venosum is the adult remnant of the ductus venosus.',
      'Correct answer.',
      'Medial umbilical ligaments derive from the obliterated umbilical arteries.',
      'The median umbilical ligament is the remnant of the urachus (allantois).',
    ],
    pearl: 'Ductus arteriosus -> ligamentum arteriosum; ductus venosus -> ligamentum venosum; umbilical vein -> ligamentum teres.',
    reference: "Langman's Medical Embryology",
  },

  // 4. Neuroanatomy (3)
  {
    id: 'FY-MCQ-010',
    collection: 'MBBS_MCQs',
    academicLevel: '1st Year MBBS',
    specialty: 'Neuroanatomy',
    subject: 'Neuroanatomy',
    topic: 'Spinal cord and ascending/descending tracts',
    subtopic: 'Brown-Sequard Hemisection',
    questionType: 'Clinical Scenario',
    difficulty: 'Very Difficult',
    difficultyLevel: 4,
    status: 'published',
    bankSource: 'curated',
    question:
      'A 28-year-old patient suffers a penetrating injury resulting in complete hemisection of the right half of the spinal cord at the T8 level. Below the level of the lesion, which combination of neurological deficits is expected?',
    options: [
      'Contralateral spastic paralysis and contralateral loss of vibration sense',
      'Ipsilateral spastic paralysis, ipsilateral loss of vibration/proprioception, and contralateral loss of pain/temperature',
      'Ipsilateral flaccid paralysis and bilateral loss of pain/temperature at all lower levels',
      'Contralateral loss of fine touch and ipsilateral loss of pain/temperature',
    ],
    correctIndex: 1,
    explanation:
      'In Brown-Sequard syndrome at T8: the corticospinal tract (decussates in medulla) and dorsal columns (decussate in medulla) produce ipsilateral UMN spastic weakness and ipsilateral vibration/proprioception loss; the spinothalamic tract (decussates 1–2 segments above entry in spinal cord) produces contralateral pain and temperature loss starting ~1–2 dermatomes below the lesion.',
    incorrectExplanations: [
      'Corticospinal and dorsal column fibers have already crossed in the medulla, so deficits are ipsilateral.',
      'Correct answer.',
      'LMN flaccid paralysis occurs only at the exact T8 segment of injury, not across all lower levels.',
      'Fine touch ascends via the dorsal column (ipsilateral deficit), not contralateral.',
    ],
    pearl: 'At the exact level of hemisection, expect an ipsilateral LMN deficit and ipsilateral loss of all sensation.',
    reference: "Snell's Clinical Anatomy",
  },
  {
    id: 'FY-MCQ-011',
    collection: 'MBBS_MCQs',
    academicLevel: '1st Year MBBS',
    specialty: 'Neuroanatomy',
    subject: 'Neuroanatomy',
    topic: 'Ventricular system, CSF, and meninges',
    subtopic: 'CSF Flow Pathway',
    questionType: 'Single Best Answer',
    difficulty: 'Easy',
    difficultyLevel: 1,
    status: 'published',
    bankSource: 'curated',
    question:
      'Cerebrospinal fluid flows directly from the third ventricle into the fourth ventricle via which anatomical conduit?',
    options: [
      'Interventricular foramen of Monro',
      'Cerebral aqueduct of Sylvius',
      'Median aperture of Magendie',
      'Lateral aperture of Luschka',
    ],
    correctIndex: 1,
    explanation:
      'The cerebral aqueduct (aqueduct of Sylvius) traverses the midbrain to connect the third ventricle to the fourth ventricle.',
    incorrectExplanations: [
      'The foramina of Monro connect the lateral ventricles to the third ventricle.',
      'Correct answer.',
      'The foramen of Magendie connects the fourth ventricle to the cisterna magna.',
      'The foramina of Luschka connect the fourth ventricle laterally to the cerebellopontine cistern.',
    ],
    pearl: 'Aqueductal stenosis causes non-communicating (obstructive) hydrocephalus sparing the fourth ventricle.',
    reference: "Gray's Anatomy for Students",
  },
  {
    id: 'FY-MCQ-012',
    collection: 'MBBS_MCQs',
    academicLevel: '1st Year MBBS',
    specialty: 'Neuroanatomy',
    subject: 'Neuroanatomy',
    topic: 'Brainstem and cranial nerve nuclei',
    subtopic: 'Lateral Medullary Syndrome',
    questionType: 'Anatomy & Applied Anatomy',
    difficulty: 'Difficult',
    difficultyLevel: 3,
    status: 'published',
    bankSource: 'curated',
    question:
      'Occlusion of the posterior inferior cerebellar artery (PICA) produces lateral medullary (Wallenberg) syndrome. Dysphagia, hoarseness, and an absent gag reflex in this syndrome result from infarction of which brainstem nucleus?',
    options: [
      'Hypoglossal nucleus',
      'Nucleus ambiguus',
      'Facial motor nucleus',
      'Abducens nucleus',
    ],
    correctIndex: 1,
    explanation:
      'Nucleus ambiguus resides in the lateral medulla (PICA territory) and provides branchial motor fibers via CN IX and CN X to pharyngeal and laryngeal muscles; its infarction causes dysphagia and hoarseness.',
    incorrectExplanations: [
      'The hypoglossal nucleus lies in the medial medulla (anterior spinal artery territory), causing ipsilateral tongue deviation.',
      'Correct answer.',
      'The facial motor nucleus lies in the pons.',
      'The abducens nucleus lies in the dorsal pons.',
    ],
    pearl: 'Wallenberg syndrome features crossed pain/temperature loss (ipsilateral face via spinal trigeminal nucleus, contralateral body via spinothalamic tract) plus Horner syndrome.',
    reference: "Snell's Clinical Anatomy",
  },

  // 5. General Physiology (3)
  {
    id: 'FY-MCQ-013',
    collection: 'MBBS_MCQs',
    academicLevel: '1st Year MBBS',
    specialty: 'General Physiology',
    subject: 'General Physiology',
    topic: 'Action potentials',
    subtopic: 'Ion Channels & Equilibrium Potential',
    questionType: 'Single Best Answer',
    difficulty: 'Moderate',
    difficultyLevel: 2,
    status: 'published',
    bankSource: 'curated',
    question:
      'During the rapid upstroke (depolarization phase) of a skeletal muscle or large nerve fiber action potential, the membrane potential approaches the Nernst equilibrium potential of which ion?',
    options: [
      'Potassium (approximately -90 mV)',
      'Chloride (approximately -70 mV)',
      'Sodium (approximately +61 mV)',
      'Magnesium (approximately 0 mV)',
    ],
    correctIndex: 2,
    explanation:
      'Voltage-gated Na+ channels open rapidly upon reaching threshold, dramatically increasing gNa so the membrane potential overshoots toward the Na+ Nernst equilibrium potential (~+61 mV).',
    incorrectExplanations: [
      'Potassium efflux drives repolarization and hyperpolarization toward -90 mV.',
      'Chloride stabilizes the resting potential near -70 mV.',
      'Correct answer.',
      'Magnesium does not drive action potential depolarization.',
    ],
    pearl: 'Hyperkalemia makes the resting membrane potential less negative; sustained depolarization inactivates voltage-gated Na+ channels, reducing excitability.',
    reference: 'Guyton and Hall',
  },
  {
    id: 'FY-MCQ-014',
    collection: 'MBBS_MCQs',
    academicLevel: '1st Year MBBS',
    specialty: 'General Physiology',
    subject: 'General Physiology',
    topic: 'Muscle physiology',
    subtopic: 'Excitation-Contraction Coupling',
    questionType: 'Single Best Answer',
    difficulty: 'Moderate',
    difficultyLevel: 2,
    status: 'published',
    bankSource: 'curated',
    question:
      'In skeletal muscle excitation-contraction coupling, calcium released from the sarcoplasmic reticulum binds directly to which regulatory protein to uncover myosin-binding sites on actin?',
    options: [
      'Tropomyosin',
      'Troponin C',
      'Calmodulin',
      'Dystrophin',
    ],
    correctIndex: 1,
    explanation:
      'Ca2+ binds to Troponin C, causing a conformational shift in the troponin-tropomyosin complex that moves tropomyosin away from active binding sites on filamentous actin.',
    incorrectExplanations: [
      'Tropomyosin physically blocks actin binding sites at rest but does not bind Ca2+ directly.',
      'Correct answer.',
      'Calmodulin mediates Ca2+-dependent activation of myosin light-chain kinase in smooth muscle, not skeletal muscle.',
      'Dystrophin anchors actin cytoskeleton to the sarcolemma extracellular matrix.',
    ],
    pearl: 'Smooth muscle lacks troponin and instead relies on Ca2+-calmodulin activation of myosin light-chain kinase (MLCK).',
    reference: 'Guyton and Hall',
  },
  {
    id: 'FY-MCQ-015',
    collection: 'MBBS_MCQs',
    academicLevel: '1st Year MBBS',
    specialty: 'General Physiology',
    subject: 'General Physiology',
    topic: 'Membrane transport',
    subtopic: 'Na+/K+-ATPase Stoichiometry',
    questionType: 'Easy' === 'Easy' ? 'Single Best Answer' : 'Single Best Answer',
    difficulty: 'Easy',
    difficultyLevel: 1,
    status: 'published',
    bankSource: 'curated',
    question:
      'For each molecule of ATP hydrolyzed, the electrogenic Na+/K+-ATPase pump transports which ratio of ions across the plasma membrane?',
    options: [
      '2 Na+ out and 3 K+ in',
      '3 Na+ out and 2 K+ in',
      '3 Na+ in and 2 K+ out',
      '1 Na+ out and 1 K+ in',
    ],
    correctIndex: 1,
    explanation:
      'The Na+/K+-ATPase pumps 3 Na+ ions out of the cell and 2 K+ ions into the cell per ATP hydrolyzed, creating a net outward positive charge (electrogenic) and maintaining cell volume.',
    incorrectExplanations: [
      'The stoichiometry is 3 Na+ out and 2 K+ in, not the reverse.',
      'Correct answer.',
      'Sodium is pumped out against its gradient while potassium is pumped in.',
      'A 1:1 exchange would be electroneutral; Na+/K+-ATPase is electrogenic.',
    ],
    pearl: 'Cardiac glycosides (digoxin) inhibit the extracellular K+-binding site of Na+/K+-ATPase, secondarily increasing intracellular Ca2+ via NCX.',
    reference: "Ganong's Review of Medical Physiology",
  },

  // 6. Blood and Immunity (3)
  {
    id: 'FY-MCQ-016',
    collection: 'MBBS_MCQs',
    academicLevel: '1st Year MBBS',
    specialty: 'Blood and Immunity',
    subject: 'Blood and Immunity',
    topic: 'Haemostasis and coagulation cascade',
    subtopic: 'Vitamin K-Dependent Factors',
    questionType: 'Single Best Answer',
    difficulty: 'Easy',
    difficultyLevel: 1,
    status: 'published',
    bankSource: 'curated',
    question:
      'Which group of coagulation factors and anticoagulant proteins requires Vitamin K-dependent gamma-carboxylation in the liver for biological activity?',
    options: [
      'Factors I, V, VIII, and XIII',
      'Factors II, VII, IX, X, Protein C, and Protein S',
      'Factors XI, XII, prekallikrein, and HMWK',
      'Von Willebrand factor and Fibrinogen only',
    ],
    correctIndex: 1,
    explanation:
      'Vitamin K serves as an essential cofactor for hepatic gamma-glutamyl carboxylase modifying Factors II, VII, IX, X, as well as anticoagulant Proteins C and S so they can bind Ca2+ and phospholipid surfaces.',
    incorrectExplanations: [
      'Factors I, V, VIII, and XIII are not Vitamin K-dependent.',
      'Correct answer.',
      'Contact pathway factors (XI, XII) are not Vitamin K-dependent.',
      'vWF is synthesized by endothelium and megakaryocytes independently of Vitamin K.',
    ],
    pearl: 'Factor VII has the shortest half-life (~4–6 hours), which is why PT/INR rises first after starting warfarin.',
    reference: 'Guyton and Hall',
  },
  {
    id: 'FY-MCQ-017',
    collection: 'MBBS_MCQs',
    academicLevel: '1st Year MBBS',
    specialty: 'Blood and Immunity',
    subject: 'Blood and Immunity',
    topic: 'Innate and adaptive immunity',
    subtopic: 'Immunoglobulin Isotypes',
    questionType: 'Single Best Answer',
    difficulty: 'Moderate',
    difficultyLevel: 2,
    status: 'published',
    bankSource: 'curated',
    question:
      'Which immunoglobulin isotype is the most efficient activator of the classical complement pathway due to its pentameric structure?',
    options: ['IgA', 'IgE', 'IgG4', 'IgM'],
    correctIndex: 3,
    explanation:
      'Pentameric IgM provides multiple closely spaced Fc regions upon antigen binding, allowing a single bound IgM molecule to engage C1q and potently activate the classical complement cascade.',
    incorrectExplanations: [
      'Secretory IgA provides mucosal immunity and does not efficiently fix classical complement.',
      'IgE mediates Type I hypersensitivity via mast cell/basophil FcεRI receptors.',
      'IgG4 does not fix complement; IgG1 and IgG3 fix complement less efficiently per molecule than IgM.',
      'Correct answer.',
    ],
    pearl: 'Only IgG crosses the placenta via FcRn receptors to confer passive immunity to the newborn.',
    reference: "Ganong's Review of Medical Physiology",
  },
  {
    id: 'FY-MCQ-018',
    collection: 'MBBS_MCQs',
    academicLevel: '1st Year MBBS',
    specialty: 'Blood and Immunity',
    subject: 'Blood and Immunity',
    topic: 'Blood groups and transfusion reactions',
    subtopic: 'Hemolytic Transfusion Reaction',
    questionType: 'Clinical Scenario',
    difficulty: 'Difficult',
    difficultyLevel: 3,
    status: 'published',
    bankSource: 'curated',
    question:
      'Ten minutes after starting a packed red blood cell transfusion, a patient develops fever, flank pain, hemoglobinuria, and hypotension. Preformed recipient IgM anti-A or anti-B antibodies activating complement indicate which reaction?',
    options: [
      'Febrile non-hemolytic transfusion reaction',
      'Acute hemolytic transfusion reaction (ABO incompatibility)',
      'Delayed hemolytic transfusion reaction',
      'Transfusion-related acute lung injury (TRALI)',
    ],
    correctIndex: 1,
    explanation:
      'ABO incompatibility involves preformed recipient IgM isohemagglutinins binding donor RBC antigens, triggering complement-mediated intravascular hemolysis, hemoglobinemia/hemoglobinuria, DIC, and shock.',
    incorrectExplanations: [
      'Febrile non-hemolytic reactions are mediated by donor leukocyte cytokines without intravascular hemolysis.',
      'Correct answer.',
      'Delayed hemolytic reactions occur days later via extravascular IgG-mediated destruction.',
      'TRALI presents with non-cardiogenic pulmonary edema within 6 hours without primary intravascular hemolysis.',
    ],
    pearl: 'Immediate step in suspected acute hemolytic reaction: stop the transfusion immediately, maintain IV normal saline, and send blood/urine for Coombs & crossmatch verification.',
    reference: 'Guyton and Hall',
  },

  // 7. Cardiovascular Physiology (3)
  {
    id: 'FY-MCQ-019',
    collection: 'MBBS_MCQs',
    academicLevel: '1st Year MBBS',
    specialty: 'Cardiovascular Physiology',
    subject: 'Cardiovascular Physiology',
    topic: 'Hemodynamics, Poiseuille law, and microcirculation',
    subtopic: 'Poiseuille Resistance Law',
    questionType: 'Single Best Answer',
    difficulty: 'Moderate',
    difficultyLevel: 2,
    status: 'published',
    bankSource: 'curated',
    question:
      'According to Poiseuille law, if the internal radius of a systemic arteriole decreases to one-half of its baseline diameter while blood viscosity and vessel length remain constant, vascular resistance increases by what factor?',
    options: ['2-fold', '4-fold', '8-fold', '16-fold'],
    correctIndex: 3,
    explanation:
      'Resistance R = (8 × η × L) / (π × r⁴). Because resistance is inversely proportional to the fourth power of the radius, halving the radius (1/2)⁴ increases resistance 16-fold.',
    incorrectExplanations: [
      'Resistance scales inversely with r⁴, not r¹.',
      '2² = 4 applies to cross-sectional area, not laminar resistance.',
      '8 appears in the numerator constant, not the radius exponent.',
      'Correct answer.',
    ],
    pearl: 'Arterioles are the primary resistance vessels in the systemic circulation because minor smooth muscle tone changes produce dramatic fourth-power resistance shifts.',
    reference: 'Guyton and Hall',
  },
  {
    id: 'FY-MCQ-020',
    collection: 'MBBS_MCQs',
    academicLevel: '1st Year MBBS',
    specialty: 'Cardiovascular Physiology',
    subject: 'Cardiovascular Physiology',
    topic: 'Baroreceptor reflex and arterial blood pressure regulation',
    subtopic: 'Carotid Sinus Baroreceptor',
    questionType: 'Clinical Scenario',
    difficulty: 'Difficult',
    difficultyLevel: 3,
    status: 'published',
    bankSource: 'curated',
    question:
      'In a hypotensive patient experiencing acute hemorrhage (BP 80/50 mmHg), how does the carotid sinus baroreceptor reflex alter afferent glossopharyngeal (CN IX) firing and efferent autonomic outflow?',
    options: [
      'Increased CN IX firing -> increased vagal tone and decreased sympathetic tone',
      'Decreased CN IX firing -> decreased vagal tone and increased sympathetic outflow',
      'Increased CN X firing -> decreased heart rate and peripheral vasodilation',
      'Unchanged CN IX firing -> increased renal sodium excretion',
    ],
    correctIndex: 1,
    explanation:
      'Hypotension reduces stretch on carotid sinus baroreceptors, decreasing CN IX afferent firing to the nucleus tractus solitarius (NTS). This reduces parasympathetic vagal output and disinhibits sympathetic outflow, raising heart rate, contractility, and SVR.',
    incorrectExplanations: [
      'Baroreceptor firing increases during hypertension, not hypotension.',
      'Correct answer.',
      'Aortic arch CN X firing also decreases during hypotension, causing tachycardia rather than bradycardia.',
      'Reduced blood pressure activates RAAS to retain sodium and water.',
    ],
    pearl: 'Carotid sinus baroreceptors respond to both hypotension and hypertension via CN IX; aortic arch baroreceptors signal via CN X.',
    reference: "Ganong's Review of Medical Physiology",
  },
  {
    id: 'FY-MCQ-021',
    collection: 'MBBS_MCQs',
    academicLevel: '1st Year MBBS',
    specialty: 'Cardiovascular Physiology',
    subject: 'Cardiovascular Physiology',
    topic: 'Cardiac muscle action potential and pacemaker',
    subtopic: 'SA Node Pacemaker Potential',
    questionType: 'Single Best Answer',
    difficulty: 'Very Difficult',
    difficultyLevel: 4,
    status: 'published',
    bankSource: 'curated',
    question:
      'Which ionic current is primarily responsible for the spontaneous Phase 4 pacemaker depolarization of sinoatrial (SA) nodal cells?',
    options: [
      'Fast voltage-gated Na+ influx (INa)',
      'Hyperpolarization-activated inward Na+ "funny" current (If) followed by T-type Ca2+ influx',
      'Rapid outward K+ efflux through IK1 inward rectifier channels',
      'Voltage-gated Cl- influx',
    ],
    correctIndex: 1,
    explanation:
      'Phase 4 diastolic depolarization in SA nodal cells begins with activation of HCN channels carrying the inward "funny" Na+ current (If) upon repolarization, joined by transient T-type Ca2+ channels until threshold triggers L-type Ca2+ upstroke (Phase 0).',
    incorrectExplanations: [
      'Fast Na+ channels (INa) mediate Phase 0 upstroke in ventricular myocytes and Purkinje fibers, not SA node.',
      'Correct answer.',
      'Outward K+ current repolarizes the cell (Phase 3); SA nodal cells lack significant IK1.',
      'Chloride flux does not generate the pacemaker slope.',
    ],
    pearl: 'Ivabradine selectively inhibits the funny current (If), slowing SA node heart rate without reducing myocardial contractility.',
    reference: "Ganong's Review of Medical Physiology",
  },

  // 8. Respiratory Physiology (3)
  {
    id: 'FY-MCQ-022',
    collection: 'MBBS_MCQs',
    academicLevel: '1st Year MBBS',
    specialty: 'Respiratory Physiology',
    subject: 'Respiratory Physiology',
    topic: 'Oxygen-hemoglobin dissociation curve and Bohr effect',
    subtopic: 'Right Shift Factors',
    questionType: 'Single Best Answer',
    difficulty: 'Moderate',
    difficultyLevel: 2,
    status: 'published',
    bankSource: 'curated',
    question:
      'Which physiological change shifts the oxygen-hemoglobin dissociation curve to the RIGHT (increasing P50 and facilitating O2 unloading to metabolically active tissues)?',
    options: [
      'Decreased arterial PCO2 (hypocapnia)',
      'Increased blood pH (alkalemia)',
      'Decreased red blood cell 2,3-bisphosphoglycerate (2,3-BPG)',
      'Increased temperature, increased PCO2, and decreased pH',
    ],
    correctIndex: 3,
    explanation:
      'Elevated temperature, elevated PCO2, increased H+ (acidosis — Bohr effect), and increased 2,3-BPG stabilize the taut (T) deoxyhemoglobin state, shifting the curve rightward and enhancing peripheral O2 delivery.',
    incorrectExplanations: [
      'Hypocapnia shifts the curve left, increasing Hb affinity for O2.',
      'Alkalemia increases O2 affinity (left shift).',
      'Decreased 2,3-BPG (e.g., stored blood) shifts the curve left.',
      'Correct answer.',
    ],
    pearl: 'Remember CADET faces Right: CO2, Acid, 2,3-BPG, Exercise, Temperature all shift the O2-Hb curve right.',
    reference: 'Guyton and Hall',
  },
  {
    id: 'FY-MCQ-023',
    collection: 'MBBS_MCQs',
    academicLevel: '1st Year MBBS',
    specialty: 'Respiratory Physiology',
    subject: 'Respiratory Physiology',
    topic: 'Lung volumes, capacities, and dead space',
    subtopic: 'Functional Residual Capacity',
    questionType: 'Single Best Answer',
    difficulty: 'Easy',
    difficultyLevel: 1,
    status: 'published',
    bankSource: 'curated',
    question:
      'Functional Residual Capacity (FRC), the volume of air remaining in the lungs at the end of a normal passive expiration, equals the sum of which two lung volumes?',
    options: [
      'Tidal Volume + Inspiratory Reserve Volume',
      'Expiratory Reserve Volume + Residual Volume',
      'Inspiratory Reserve Volume + Expiratory Reserve Volume',
      'Tidal Volume + Residual Volume',
    ],
    correctIndex: 1,
    explanation:
      'FRC = ERV + RV (~2,300 mL in a healthy adult male). At FRC, inward elastic recoil of the lungs exactly balances outward elastic recoil of the chest wall.',
    incorrectExplanations: [
      'TV + IRV equals Inspiratory Capacity (IC).',
      'Correct answer.',
      'IRV + ERV + TV equals Vital Capacity (VC).',
      'TV + RV does not correspond to a standard pulmonary capacity.',
    ],
    pearl: 'Residual Volume (RV), FRC, and Total Lung Capacity (TLC) cannot be measured by simple spirometry; they require helium dilution or body plethysmography.',
    reference: 'Guyton and Hall',
  },
  {
    id: 'FY-MCQ-024',
    collection: 'MBBS_MCQs',
    academicLevel: '1st Year MBBS',
    specialty: 'Respiratory Physiology',
    subject: 'Respiratory Physiology',
    topic: 'Ventilation-perfusion (V/Q) matching',
    subtopic: 'West Zones of the Lung',
    questionType: 'Very Difficult' === 'Very Difficult' ? 'Integrated Clinical' : 'Single Best Answer',
    difficulty: 'Very Difficult',
    difficultyLevel: 4,
    status: 'published',
    bankSource: 'curated',
    question:
      'In an upright healthy adult, how do alveolar ventilation (VA), pulmonary blood flow (Q), and the VA/Q ratio compare between the apex and the base of the lung?',
    options: [
      'Both VA and Q are highest at the apex, making VA/Q lowest at the apex',
      'Both VA and Q are higher at the base than the apex, but Q increases more steeply than VA, giving the apex a higher VA/Q ratio',
      'VA is highest at the apex while Q is equal throughout the lung',
      'VA/Q equals 1.0 uniformly across all West zones in the upright position',
    ],
    correctIndex: 1,
    explanation:
      'Gravity causes intrapleural pressure to be less negative at the base, making basal alveoli more compliant so ventilation (VA) is greater at the base. Hydrostatic pressure increases perfusion (Q) even more steeply toward the base, yielding a higher VA/Q ratio (~3.0) at the apex and lower VA/Q (~0.6) at the base.',
    incorrectExplanations: [
      'Both VA and Q are lower at the apex than the base.',
      'Correct answer.',
      'Perfusion is markedly gravity-dependent and lowest at the apex.',
      'Normal upright lungs exhibit regional V/Q heterogeneity (~0.6 at base to ~3.0 at apex; average ~0.8).',
    ],
    pearl: 'Higher apical PO2 (due to high VA/Q) favors survival of obligate aerobic Mycobacterium tuberculosis in lung apices.',
    reference: "Ganong's Review of Medical Physiology",
  },

  // 9. Renal Physiology (3)
  {
    id: 'FY-MCQ-025',
    collection: 'MBBS_MCQs',
    academicLevel: '1st Year MBBS',
    specialty: 'Renal Physiology',
    subject: 'Renal Physiology',
    topic: 'Glomerular filtration rate and Starling forces',
    subtopic: 'Filtration Fraction & Angiotensin II',
    questionType: 'Pharmacology & Mechanism',
    difficulty: 'Difficult',
    difficultyLevel: 3,
    status: 'published',
    bankSource: 'curated',
    question:
      'Low-to-moderate physiological levels of Angiotensin II preferentially constrict the efferent glomerular arteriole. What is the direct effect on Renal Plasma Flow (RPF), Glomerular Filtration Rate (GFR), and Filtration Fraction (FF)?',
    options: [
      'RPF increases, GFR decreases, FF decreases',
      'RPF decreases, GFR increases or is preserved, FF increases',
      'Both RPF and GFR increase proportionally, keeping FF constant',
      'RPF decreases and GFR decreases proportionally, keeping FF constant',
    ],
    correctIndex: 1,
    explanation:
      'Efferent arteriolar constriction increases total renal vascular resistance (lowering RPF) while raising glomerular capillary hydrostatic pressure (PGC), preserving or increasing GFR and markedly elevating Filtration Fraction (FF = GFR / RPF).',
    incorrectExplanations: [
      'Afferent dilation increases RPF; efferent constriction lowers RPF.',
      'Correct answer.',
      'FF increases because GFR rises relative to reduced RPF.',
      'Equal falls in GFR and RPF occur with afferent arteriolar constriction.',
    ],
    pearl: 'ACE inhibitors dilate the efferent arteriole, lowering intraglomerular pressure and reducing GFR/proteinuria—use cautiously in bilateral renal artery stenosis.',
    reference: 'Guyton and Hall',
  },
  {
    id: 'FY-MCQ-026',
    collection: 'MBBS_MCQs',
    academicLevel: '1st Year MBBS',
    specialty: 'Renal Physiology',
    subject: 'Renal Physiology',
    topic: 'Renal clearance and autoregulation',
    subtopic: 'PAH Clearance & RPF',
    questionType: 'Single Best Answer',
    difficulty: 'Moderate',
    difficultyLevel: 2,
    status: 'published',
    bankSource: 'curated',
    question:
      'Para-aminohippuric acid (PAH) clearance at low plasma concentrations provides an estimate of Effective Renal Plasma Flow (ERPF) because PAH undergoes which renal handling?',
    options: [
      'Freely filtered and 100% reabsorbed in the proximal tubule',
      'Freely filtered and neither reabsorbed nor secreted',
      'Freely filtered and almost completely secreted into the proximal tubule on a single pass',
      'Bound completely to albumin so it cannot be filtered',
    ],
    correctIndex: 2,
    explanation:
      'PAH is freely filtered at the glomerulus and the remaining ~80% in peritubular capillaries is actively secreted by organic anion transporters in the proximal tubule, clearing ~90% in one pass.',
    incorrectExplanations: [
      'Glucose is freely filtered and 100% reabsorbed at normal plasma levels.',
      'Inulin is freely filtered and neither reabsorbed nor secreted, measuring GFR.',
      'Correct answer.',
      'Albumin-bound drugs cannot be freely filtered.',
    ],
    pearl: 'Normal ERPF ≈ 625 mL/min; Renal Blood Flow (RBF) = RPF / (1 − Hematocrit).',
    reference: "Ganong's Review of Medical Physiology",
  },
  {
    id: 'FY-MCQ-027',
    collection: 'MBBS_MCQs',
    academicLevel: '1st Year MBBS',
    specialty: 'Renal Physiology',
    subject: 'Renal Physiology',
    topic: 'Acid-base balance and renal compensation',
    subtopic: 'Winters Formula & Compensation',
    questionType: 'Clinical Scenario',
    difficulty: 'Very Difficult',
    difficultyLevel: 4,
    status: 'published',
    bankSource: 'curated',
    question:
      'A patient presents with metabolic acidosis (arterial pH 7.24, serum HCO3- 12 mEq/L). According to Winters formula, what expected PaCO2 range indicates appropriate respiratory compensation?',
    options: [
      '14–18 mmHg',
      '24–28 mmHg',
      '38–42 mmHg',
      '48–52 mmHg',
    ],
    correctIndex: 1,
    explanation:
      'Winters formula for metabolic acidosis: Expected PaCO2 = (1.5 × HCO3-) + 8 ± 2 = (1.5 × 12) + 8 ± 2 = 26 ± 2 = 24–28 mmHg.',
    incorrectExplanations: [
      'A PaCO2 of 14–18 mmHg indicates superimposed primary respiratory alkalosis.',
      'Correct answer.',
      '38–42 mmHg represents failure of respiratory compensation (concurrent respiratory acidosis).',
      '48–52 mmHg represents severe hypercapnic respiratory acidosis.',
    ],
    pearl: 'If measured PaCO2 exceeds Winters expected range, diagnose a mixed metabolic acidosis plus respiratory acidosis.',
    reference: "Ganong's Review of Medical Physiology",
  },

  // 10. Gastrointestinal Physiology (3)
  {
    id: 'FY-MCQ-028',
    collection: 'MBBS_MCQs',
    academicLevel: '1st Year MBBS',
    specialty: 'Gastrointestinal Physiology',
    subject: 'Gastrointestinal Physiology',
    topic: 'Salivary and gastric acid secretion',
    subtopic: 'Parietal Cell Receptors',
    questionType: 'Single Best Answer',
    difficulty: 'Easy',
    difficultyLevel: 1,
    status: 'published',
    bankSource: 'curated',
    question:
      'Which gastric mucosal cells secrete both hydrochloric acid (HCl) via H+/K+-ATPase and intrinsic factor required for Vitamin B12 absorption?',
    options: [
      'Chief (zymogenic) cells',
      'Parietal (oxyntic) cells',
      'G cells of the pyloric antrum',
      'Enterochromaffin-like (ECL) cells',
    ],
    correctIndex: 1,
    explanation:
      'Parietal cells in the gastric body and fundus actively pump H+ into the gastric lumen via apical H+/K+-ATPase and secrete intrinsic factor, which binds cobalamin for ileal absorption.',
    incorrectExplanations: [
      'Chief cells secrete pepsinogen and gastric lipase.',
      'Correct answer.',
      'G cells secrete the hormone gastrin into the bloodstream.',
      'ECL cells release histamine to stimulate parietal cell H2 receptors.',
    ],
    pearl: 'Autoimmune destruction of parietal cells leads to pernicious anemia (loss of intrinsic factor -> Vitamin B12 deficiency) and achlorhydria.',
    reference: 'Guyton and Hall',
  },
  {
    id: 'FY-MCQ-029',
    collection: 'MBBS_MCQs',
    academicLevel: '1st Year MBBS',
    specialty: 'Gastrointestinal Physiology',
    subject: 'Gastrointestinal Physiology',
    topic: 'GI hormones (gastrin, CCK, secretin, GIP, motilin)',
    subtopic: 'Secretin vs CCK',
    questionType: 'Single Best Answer',
    difficulty: 'Moderate',
    difficultyLevel: 2,
    status: 'published',
    bankSource: 'curated',
    question:
      'Arrival of acidic chyme (pH <4.5) in the duodenum stimulates S cells to release which hormone that triggers bicarbonate-rich pancreatic ductal secretion?',
    options: ['Cholecystokinin (CCK)', 'Secretin', 'Motilin', 'Somatostatin'],
    correctIndex: 1,
    explanation:
      'Duodenal S cells secrete secretin in response to luminal H+, stimulating pancreatic and biliary ductal epithelial cells to secrete watery HCO3--rich fluid to neutralize gastric acid.',
    incorrectExplanations: [
      'CCK is released by I cells in response to fatty acids and amino acids, causing gallbladder contraction and pancreatic enzyme secretion.',
      'Correct answer.',
      'Motilin initiates migrating motor complexes (MMCs) during fasting.',
      'Somatostatin inhibits GI hormone release and acid secretion.',
    ],
    pearl: 'Secretin increases pancreatic HCO3- secretion (pH neutralization); CCK increases enzyme-rich acinar secretion and relaxes the sphincter of Oddi.',
    reference: "Ganong's Review of Medical Physiology",
  },
  {
    id: 'FY-MCQ-030',
    collection: 'MBBS_MCQs',
    academicLevel: '1st Year MBBS',
    specialty: 'Gastrointestinal Physiology',
    subject: 'Gastrointestinal Physiology',
    topic: 'Digestion and absorption of carbohydrates, proteins, and lipids',
    subtopic: 'SGLT1 & GLUT5 Transport',
    questionType: 'Pharmacology & Mechanism',
    difficulty: 'Difficult',
    difficultyLevel: 3,
    status: 'published',
    bankSource: 'curated',
    question:
      'In intestinal enterocytes, how are dietary D-glucose and D-fructose absorbed across the apical brush-border membrane?',
    options: [
      'Both enter via passive paracellular diffusion',
      'Glucose enters via Na+-dependent SGLT1 (secondary active transport); fructose enters via GLUT5 facilitated diffusion',
      'Glucose enters via GLUT5; fructose enters via SGLT1',
      'Both require ATP hydrolysis directly at the apical transporter',
    ],
    correctIndex: 1,
    explanation:
      'SGLT1 uses the inward Na+ gradient maintained by basolateral Na+/K+-ATPase to cotransport glucose and galactose against their concentration gradients; fructose enters via Na+-independent GLUT5 facilitated diffusion. All three exit basolaterally via GLUT2.',
    incorrectExplanations: [
      'Monosaccharides require specific carrier proteins.',
      'Correct answer.',
      'GLUT5 is specific for fructose, whereas SGLT1 transports glucose and galactose.',
      'SGLT1 is secondary active transport, not primary ATPase.',
    ],
    pearl: 'Oral Rehydration Solution (ORS) exploits intact Na+-glucose cotransport (SGLT1) in secretory diarrhea to drive water absorption.',
    reference: 'Guyton and Hall',
  },

  // 11. Biochemistry (3)
  {
    id: 'FY-MCQ-031',
    collection: 'MBBS_MCQs',
    academicLevel: '1st Year MBBS',
    specialty: 'Biochemistry',
    subject: 'Biochemistry',
    topic: 'Electron transport chain',
    subtopic: 'Complex Inhibitors & Uncouplers',
    questionType: 'Single Best Answer',
    difficulty: 'Moderate',
    difficultyLevel: 2,
    status: 'published',
    bankSource: 'curated',
    question:
      'Cyanide and carbon monoxide halt mitochondrial oxidative phosphorylation by directly inhibiting which component of the electron transport chain?',
    options: [
      'Complex I (NADH dehydrogenase)',
      'Complex II (Succinate dehydrogenase)',
      'Complex IV (Cytochrome c oxidase)',
      'Complex V (ATP synthase)',
    ],
    correctIndex: 2,
    explanation:
      'Cyanide and carbon monoxide bind tightly to the heme iron-copper center of Complex IV (cytochrome c oxidase), preventing electron transfer to O2 and halting both oxygen consumption and ATP synthesis.',
    incorrectExplanations: [
      'Complex I is inhibited by rotenone and barbiturates (amobarbital).',
      'Complex II is inhibited by malonate.',
      'Correct answer.',
      'Complex V is inhibited by oligomycin.',
    ],
    pearl: 'Uncouplers (2,4-DNP, thermogenin/UCP-1) collapse the proton gradient, decreasing ATP synthesis while INCREASING oxygen consumption and heat production.',
    reference: "Harper's Illustrated Biochemistry",
  },
  {
    id: 'FY-MCQ-032',
    collection: 'MBBS_MCQs',
    academicLevel: '1st Year MBBS',
    specialty: 'Biochemistry',
    subject: 'Biochemistry',
    topic: 'Vitamins',
    subtopic: 'Thiamine Pyrophosphate Cofactor',
    questionType: 'Clinical Scenario',
    difficulty: 'Difficult',
    difficultyLevel: 3,
    status: 'published',
    bankSource: 'curated',
    question:
      'A chronic alcoholic presents with confusion, ophthalmoplegia, and ataxia (Wernicke encephalopathy). Activity of which erythrocyte enzyme assay best confirms deficiency of the required cofactor?',
    options: [
      'Erythrocyte glutathione reductase',
      'Erythrocyte transketolase',
      'Serum alkaline phosphatase',
      'Erythrocyte pyruvate kinase',
    ],
    correctIndex: 1,
    explanation:
      'Thiamine (Vitamin B1) as thiamine pyrophosphate (TPP) is required for transketolase (HMP shunt), pyruvate dehydrogenase, alpha-ketoglutarate dehydrogenase, and branched-chain ketoacid dehydrogenase. Reduced RBC transketolase activity that increases upon adding TPP confirms B1 deficiency.',
    incorrectExplanations: [
      'Erythrocyte glutathione reductase assesses riboflavin (Vitamin B2 / FAD) status.',
      'Correct answer.',
      'Alkaline phosphatase reflects bone/hepatobiliary activity.',
      'Pyruvate kinase does not require TPP.',
    ],
    pearl: 'Always administer IV Thiamine BEFORE IV glucose in malnourished/alcoholic patients to prevent precipitating acute Wernicke encephalopathy.',
    reference: 'Lippincott Illustrated Reviews: Biochemistry',
  },
  {
    id: 'FY-MCQ-033',
    collection: 'MBBS_MCQs',
    academicLevel: '1st Year MBBS',
    specialty: 'Biochemistry',
    subject: 'Biochemistry',
    topic: 'Metabolic disorders',
    subtopic: 'Glycogen Storage Diseases',
    questionType: 'Clinical Scenario',
    difficulty: 'Very Difficult',
    difficultyLevel: 4,
    status: 'published',
    bankSource: 'curated',
    question:
      'A 4-month-old infant presents with severe fasting hypoglycemia, lactic acidosis, hyperuricemia, hyperlipidemia, and massive hepatomegaly. Administration of glucagon fails to raise blood glucose. Which enzyme is deficient?',
    options: [
      'Muscle glycogen phosphorylase (McArdle disease)',
      'Glucose-6-phosphatase (Von Gierke disease)',
      'Lysosomal alpha-1,4-glucosidase (Pompe disease)',
      'Debranching enzyme alpha-1,6-glucosidase (Cori disease)',
    ],
    correctIndex: 1,
    explanation:
      'Von Gierke disease (Type I GSD) is caused by glucose-6-phosphatase deficiency, trapping glucose-6-phosphate inside liver and kidney cells. Neither glycogenolysis nor gluconeogenesis can release free glucose into blood, shunting G6P into lactate, triglycerides, and uric acid.',
    incorrectExplanations: [
      'McArdle disease (Type V) affects skeletal muscle only, causing exercise cramps and myoglobinuria without hypoglycemia.',
      'Correct answer.',
      'Pompe disease (Type II) causes fatal cardiomegaly and hypotonia.',
      'Cori disease (Type III) features milder hypoglycemia with intact gluconeogenesis and normal blood lactate.',
    ],
    pearl: 'Von Gierke spares skeletal muscle (muscle lacks glucose-6-phosphatase physiologically); Cori accumulates limit dextrins.',
    reference: 'Satyanarayana Biochemistry',
  },

  // 12. Cell Biology and Genetics (3)
  {
    id: 'FY-MCQ-034',
    collection: 'MBBS_MCQs',
    academicLevel: '1st Year MBBS',
    specialty: 'Cell Biology and Genetics',
    subject: 'Cell Biology and Genetics',
    topic: 'DNA replication and repair mechanisms',
    subtopic: 'Mismatch Repair & Lynch Syndrome',
    questionType: 'Single Best Answer',
    difficulty: 'Moderate',
    difficultyLevel: 2,
    status: 'published',
    bankSource: 'curated',
    question:
      'Which DNA repair mechanism corrects single-base mismatches and small insertion-deletion loops introduced by DNA polymerase slippage during S phase?',
    options: [
      'Nucleotide excision repair (NER)',
      'Base excision repair (BER)',
      'DNA mismatch repair (MMR)',
      'Non-homologous end joining (NHEJ)',
    ],
    correctIndex: 2,
    explanation:
      'DNA mismatch repair (MSH2, MLH1, MSH6, PMS2) scans newly synthesized DNA in G2/S phase to excise mispaired bases and replication slippage loops; defects cause microsatellite instability (Lynch syndrome).',
    incorrectExplanations: [
      'NER repairs bulky UV-induced pyrimidine dimers (defective in xeroderma pigmentosum).',
      'BER removes spontaneous deaminated/oxidized single bases via glycosylases.',
      'Correct answer.',
      'NHEJ repairs double-strand DNA breaks.',
    ],
    pearl: 'Defective NER -> Xeroderma pigmentosum; defective MMR -> HNPCC (Lynch syndrome); defective NHEJ -> Ataxia-telangiectasia / SCID.',
    reference: "Harper's Illustrated Biochemistry",
  },
  {
    id: 'FY-MCQ-035',
    collection: 'MBBS_MCQs',
    academicLevel: '1st Year MBBS',
    specialty: 'Cell Biology and Genetics',
    subject: 'Cell Biology and Genetics',
    topic: 'Transcription and RNA processing',
    subtopic: 'Eukaryotic RNA Polymerases',
    questionType: 'Single Best Answer',
    difficulty: 'Easy',
    difficultyLevel: 1,
    status: 'published',
    bankSource: 'curated',
    question:
      'In eukaryotic cells, which enzyme synthesizes precursor messenger RNA (pre-mRNA) and is potently inhibited by alpha-amanitin from Amanita phalloides mushrooms?',
    options: [
      'RNA Polymerase I',
      'RNA Polymerase II',
      'RNA Polymerase III',
      'Mitochondrial RNA polymerase',
    ],
    correctIndex: 1,
    explanation:
      'RNA Polymerase II transcribes all protein-coding pre-mRNAs as well as snRNAs and miRNAs, and is exquisitely sensitive to inhibition by alpha-amanitin.',
    incorrectExplanations: [
      'RNA Polymerase I synthesizes 28S, 18S, and 5.8S rRNA in the nucleolus.',
      'Correct answer.',
      'RNA Polymerase III synthesizes tRNA and 5S rRNA.',
      'Mitochondrial RNA polymerase transcribes circular mtDNA.',
    ],
    pearl: '1-2-3 -> R-M-T: Pol I = rRNA, Pol II = mRNA, Pol III = tRNA.',
    reference: 'Lippincott Illustrated Reviews: Biochemistry',
  },
  {
    id: 'FY-MCQ-036',
    collection: 'MBBS_MCQs',
    academicLevel: '1st Year MBBS',
    specialty: 'Cell Biology and Genetics',
    subject: 'Cell Biology and Genetics',
    topic: 'Chromosomal disorders and Mendelian genetics',
    subtopic: 'Mitochondrial Inheritance',
    questionType: 'Integrated Clinical',
    difficulty: 'Difficult',
    difficultyLevel: 3,
    status: 'published',
    bankSource: 'curated',
    question:
      'A mother affected with Leber hereditary optic neuropathy (a mitochondrial DNA point mutation) has three daughters and two sons. What proportion of her children can inherit the mutant mitochondrial genome?',
    options: [
      'Only her sons (50%)',
      'Only her daughters (50%)',
      'All of her children (100%), with variable clinical expression depending on heteroplasmy',
      'None if the father is unaffected',
    ],
    correctIndex: 2,
    explanation:
      'Mitochondrial DNA is inherited exclusively maternally (from the oocyte cytoplasm). Both sons and daughters of an affected mother inherit the mutant mtDNA, though severity varies due to heteroplasmy, whereas affected fathers never transmit it.',
    incorrectExplanations: [
      'That describes X-linked inheritance from a carrier mother.',
      'Both sons and daughters inherit maternal cytoplasm.',
      'Correct answer.',
      'Paternal mtDNA does not contribute to the zygote.',
    ],
    pearl: 'Heteroplasmy (ratio of mutant to normal mitochondria per tissue) explains why high-energy organs (brain, retina, skeletal/cardiac muscle) show variable severity.',
    reference: "Harper's Illustrated Biochemistry",
  },
  ...FIRST_YEAR_MBBS_BATCH_100,
];
