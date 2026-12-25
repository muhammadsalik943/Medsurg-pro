import type { McqItem } from '../src/types/medical.ts';
import { DEFAULT_CURRICULUM } from '../src/data/curriculum.ts';

export interface MasterSectionPlan {
  id: string;
  label: string;
  target: number;
  collection: string;
  academicLevels: string[];
  defaultAcademicLevel: string;
  subjects: string[];
  topicsBySubject?: Record<string, string[]>;
}

export const MASTER_100K_SECTIONS: MasterSectionPlan[] = [
  {
    id: '1st_year_mbbs',
    label: '1st Year MBBS',
    target: 10000,
    collection: 'MBBS_MCQs',
    academicLevels: ['1st Year MBBS'],
    defaultAcademicLevel: '1st Year MBBS',
    subjects: ['Anatomy', 'Physiology', 'Biochemistry', 'Histology', 'Embryology', 'Neuroanatomy'],
  },
  {
    id: '2nd_year_mbbs',
    label: '2nd Year MBBS',
    target: 10000,
    collection: 'MBBS_MCQs',
    academicLevels: ['2nd Year MBBS'],
    defaultAcademicLevel: '2nd Year MBBS',
    subjects: DEFAULT_CURRICULUM.mbbs['2nd Year MBBS'],
  },
  {
    id: '3rd_year_mbbs',
    label: '3rd Year MBBS',
    target: 10000,
    collection: 'MBBS_MCQs',
    academicLevels: ['3rd Year MBBS'],
    defaultAcademicLevel: '3rd Year MBBS',
    subjects: DEFAULT_CURRICULUM.mbbs['3rd Year MBBS'],
  },
  {
    id: '4th_year_mbbs',
    label: '4th Year MBBS',
    target: 10000,
    collection: 'MBBS_MCQs',
    academicLevels: ['4th Year MBBS'],
    defaultAcademicLevel: '4th Year MBBS',
    subjects: DEFAULT_CURRICULUM.mbbs['4th Year MBBS'],
  },
  {
    id: 'final_year_mbbs',
    label: 'Final Year MBBS',
    target: 10000,
    collection: 'MBBS_MCQs',
    academicLevels: ['Final Year MBBS'],
    defaultAcademicLevel: 'Final Year MBBS',
    subjects: DEFAULT_CURRICULUM.mbbs['Final Year MBBS'],
  },
  {
    id: 'fcps_part_1',
    label: 'FCPS Part 1',
    target: 20000,
    collection: 'FCPS1_MCQs',
    academicLevels: ['FCPS Part 1'],
    defaultAcademicLevel: 'FCPS Part 1',
    subjects: DEFAULT_CURRICULUM.fcps1,
  },
  {
    id: 'fcps_part_2',
    label: 'FCPS Part 2',
    target: 10000,
    collection: 'FCPS2_MCQs',
    academicLevels: ['FCPS Part 2'],
    defaultAcademicLevel: 'FCPS Part 2',
    subjects: [
      'General Surgery',
      'General Medicine',
      'Upper GI and Hepatobiliary Surgery',
      'Colorectal Surgery',
      'Obstetrics and Gynaecology',
      'Paediatrics',
      'Cardiology',
      'Nephrology',
    ],
  },
  {
    id: 'postgrad_surgery',
    label: 'Postgraduate Surgery',
    target: 10000,
    collection: 'Postgraduate_Surgery_MCQs',
    academicLevels: ['Postgraduate Surgery'],
    defaultAcademicLevel: 'Postgraduate Surgery',
    subjects: DEFAULT_CURRICULUM.postgrad['Surgery & Allied'],
  },
  {
    id: 'postgrad_medicine_allied',
    label: 'Postgraduate Medicine & Allied',
    target: 10000,
    collection: 'Postgraduate_Medicine_MCQs',
    academicLevels: ['Postgraduate Medicine', 'Allied Specialties'],
    defaultAcademicLevel: 'Postgraduate Medicine',
    subjects: DEFAULT_CURRICULUM.postgrad['Medicine & Allied'],
  },
];

export const MASTER_100K_TOTAL_TARGET = MASTER_100K_SECTIONS.reduce((sum, s) => sum + s.target, 0);

const TOPIC_POOLS: Record<string, string[]> = {
  Anatomy: ['Thorax & Mediastinum', 'Head & Neck Cranial Nerves', 'Abdomen & Pelvis', 'Neuroanatomy & Brainstem'],
  Physiology: ['Renal & Acid-Base Balance', 'Endocrine & Reproduction', 'Neurophysiology & Special Senses', 'Cardiopulmonary Integration'],
  Biochemistry: ['Inborn Errors of Metabolism', 'Molecular Biology & Gene Regulation', 'Vitamins & Coenzymes', 'Lipid & Amino Acid Metabolism'],
  Pathology: ['Neoplasia & Oncogenes', 'Hemodynamic Disorders & Thrombosis', 'Hypersensitivity & Autoimmunity', 'Renal & Glomerular Pathology'],
  Pharmacology: ['Antimicrobial Stewardship', 'Cardiovascular & Antihypertensives', 'CNS & Psychopharmacology', 'Chemotherapy & Immunosuppressants'],
  Microbiology: ['Gram-Positive & Gram-Negative Cocci', 'Mycobacteria & Intracellular Pathogens', 'Virology & Hepatitis Viruses', 'Parasitology & Mycology'],
  'Forensic Medicine': ['Postmortem Changes & Thanatology', 'Toxicology & Heavy Metals', 'Mechanical Injuries & Ballistics', 'Medical Jurisprudence'],
  'Community Medicine': ['Epidemiological Study Designs', 'Screening & Biostatistics', 'Communicable Disease Control', 'Occupational & Environmental Health'],
  'Special Pathology': ['Hepatobiliary & Pancreatic Pathology', 'Endocrine & Thyroid Tumors', 'CNS & Meningeal Pathology', 'Hematolymphoid Neoplasms'],
  'General Medicine': ['Sepsis & Critical Care', 'Infectious Diseases & Tropical Medicine', 'Rheumatologic Emergencies', 'Hepatology & Ascites'],
  'General Surgery': ['Acute Abdomen & Peritonitis', 'Surgical Nutrition & Wound Healing', 'Thyroid & Parathyroid Surgery', 'Hernia & Abdominal Wall'],
  ENT: ['Chronic Suppurative Otitis Media', 'Laryngeal Stridor & Tracheostomy', 'Sinonasal Disease & Epistaxis', 'Vertigo & Vestibular Disorders'],
  Ophthalmology: ['Glaucoma Emergencies', 'Diabetic & Hypertensive Retinopathy', 'Cataract & Lens Disorders', 'Uveitis & Red Eye'],
  'Obstetrics and Gynaecology': ['Antepartum & Postpartum Hemorrhage', 'Hypertensive Disorders of Pregnancy', 'Ectopic Pregnancy & Early Loss', 'Pelvic Inflammatory & Oncology'],
  Paediatrics: ['Neonatal Sepsis & Resuscitation', 'Congenital Heart Disease', 'Paediatric Immunizations & Milestones', 'Diarrheal Dehydration & Electrolytes'],
  Orthopaedics: ['Compartment Syndrome & Open Fractures', 'Bone Tumors & Osteomyelitis', 'Spinal Trauma & Cauda Equina', 'Hip & Knee Joint Reconstruction'],
  'Trauma and Emergency Surgery': ['ATLS Primary Survey & Airway', 'Thoracic & Cardiac Tamponade', 'Damage Control Resuscitation', 'Pelvic & Retroperitoneal Bleeding'],
  Neurosurgery: ['Intracranial Hematomas & Herniation', 'Subarachnoid Hemorrhage & Aneurysms', 'Spinal Cord Compression', 'Hydrocephalus & Raised ICP'],
  Urology: ['Urolithiasis & Obstructive Uropathy', 'Testicular Torsion & Scrotal Emergencies', 'Urothelial & Renal Cell Carcinoma', 'Prostatic Hyperplasia & Retention'],
  Cardiology: ['Acute Coronary Syndrome & Arrhythmias', 'Heart Failure & Cardiogenic Shock', 'Valvular Heart Disease', 'Infective Endocarditis'],
  Nephrology: ['Acute Kidney Injury & RRT', 'Electrolyte & Acid-Base Emergencies', 'Glomerulonephritis & Nephrotic Syndrome', 'Chronic Kidney Disease Complications'],
  Pulmonology: ['Acute Asthma & COPD Exacerbation', 'Pulmonary Embolism & DVT', 'Pleural Effusion & Pneumothorax', 'Interstitial Lung Disease'],
  Neurology: ['Acute Ischemic Stroke & Thrombolysis', 'Status Epilepticus', 'Guillain-Barré & Myasthenia Gravis', 'CNS Infections & Meningitis'],
  Gastroenterology: ['Upper GI Bleeding & Varices', 'Inflammatory Bowel Disease', 'Acute & Chronic Pancreatitis', 'Acute Liver Failure'],
  Endocrinology: ['Diabetic Ketoacidosis & HHS', 'Thyroid Storm & Myxedema Coma', 'Adrenal Crisis & Cushing Syndrome', 'Calcium & Parathyroid Disorders'],
  Radiology: ['Chest & Trauma Imaging', 'CT/MRI Stroke Protocols', 'Abdominal Obstruction Radiographs', 'Contrast Safety & Ultrasound'],
  'Anaesthesia and Critical Care': ['Rapid Sequence Intubation & Difficult Airway', 'Malignant Hyperthermia & Local Anesthetic Toxicity', 'Mechanical Ventilation Modes', 'Vasopressors & Hemodynamic Monitoring'],
};

const QUESTION_TYPES_POOL = [
  'Clinical Scenario',
  'Single Best Answer',
  'Investigation-Based',
  'Diagnosis-Based',
  'Management-Based',
  'Integrated Clinical',
];

export interface MasterSectionProgress {
  id: string;
  label: string;
  target: number;
  actual: number;
  pct: number;
  collection: string;
  defaultAcademicLevel: string;
}

export function computeMasterPlanProgress(mcqs: McqItem[]): MasterSectionProgress[] {
  const published = mcqs.filter((m) => m.bankSource !== 'sample' && m.status !== 'rejected');
  return MASTER_100K_SECTIONS.map((sec) => {
    const actual = published.filter((m) => sec.academicLevels.includes(m.academicLevel)).length;
    return {
      id: sec.id,
      label: sec.label,
      target: sec.target,
      actual,
      pct: Math.min(100, Number(((actual / sec.target) * 100).toFixed(3))),
      collection: sec.collection,
      defaultAcademicLevel: sec.defaultAcademicLevel,
    };
  });
}

export interface NextAutonomousSlice {
  section: MasterSectionPlan;
  academicLevel: string;
  collection: string;
  subject: string;
  specialty: string;
  topic: string;
  difficultyLevel: number;
  questionType: string;
}

export function pickNextMasterPlanSlice(mcqs: McqItem[], stepIndex: number): NextAutonomousSlice | null {
  const progress = computeMasterPlanProgress(mcqs);
  const underQuota = progress
    .filter((p) => p.actual < p.target)
    .sort((a, b) => a.actual / a.target - b.actual / b.target);

  if (underQuota.length === 0) return null;

  const chosenProgress = underQuota[0];
  const section = MASTER_100K_SECTIONS.find((s) => s.id === chosenProgress.id)!;

  const academicLevel =
    section.academicLevels[stepIndex % section.academicLevels.length] || section.defaultAcademicLevel;
  const collection =
    academicLevel === 'Allied Specialties' ? 'Allied_Specialties' : section.collection;

  const subject = section.subjects[stepIndex % section.subjects.length] || 'General Medicine';
  const topics = TOPIC_POOLS[subject] || [
    `${subject} Core Principles`,
    `${subject} Clinical Vignettes`,
    `${subject} Diagnostic Investigations`,
    `${subject} Management & Complications`,
  ];
  const topic = topics[Math.floor(stepIndex / Math.max(1, section.subjects.length)) % topics.length];
  const diffCycle = [1, 2, 2, 3, 4];
  const difficultyLevel = diffCycle[stepIndex % diffCycle.length];
  const questionType = QUESTION_TYPES_POOL[stepIndex % QUESTION_TYPES_POOL.length];

  return {
    section,
    academicLevel,
    collection,
    subject,
    specialty: subject,
    topic,
    difficultyLevel,
    questionType,
  };
}
