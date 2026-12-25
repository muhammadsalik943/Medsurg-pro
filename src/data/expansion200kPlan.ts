import type { DifficultyTier } from '../types/medical.ts';

export type ExpansionLevelKey =
  | '1st Year MBBS'
  | '2nd Year MBBS'
  | '3rd Year MBBS'
  | '4th Year MBBS'
  | 'Final Year MBBS'
  | 'House Officer / Internship'
  | 'FCPS Part 1'
  | 'FCPS Part 2'
  | 'Postgraduate Surgery'
  | 'Postgraduate Medicine'
  | 'Allied Specialties';

export interface ExpansionLevelPlan {
  id: string;
  academicLevel: ExpansionLevelKey;
  collection: string;
  examCategory: string;
  curriculumStandard: string;
  target: number;
  subjects: Array<{ subject: string; target: number }>;
}

export const BASE_100K_TARGET = 100000;
export const EXPANSION_100K_TARGET = 100000;
export const TOTAL_200K_TARGET = BASE_100K_TARGET + EXPANSION_100K_TARGET;

export const EXPANSION_DIFFICULTY_TIERS: Array<{ level: 1 | 2 | 3 | 4; label: DifficultyTier }> = [
  { level: 1, label: 'Basic' },
  { level: 2, label: 'Intermediate' },
  { level: 3, label: 'Advanced' },
  { level: 4, label: 'Expert' },
];

export function tierLabelFromLevel(level: number): DifficultyTier {
  if (level <= 1) return 'Basic';
  if (level === 2) return 'Intermediate';
  if (level === 3) return 'Advanced';
  return 'Expert';
}

export const EXPANSION_100K_SECTIONS: ExpansionLevelPlan[] = [
  {
    id: 'exp_y1_mbbs',
    academicLevel: '1st Year MBBS',
    collection: 'MBBS_MCQs',
    examCategory: 'KMU & UHS 1st Professional MBBS Examination',
    curriculumStandard: 'KMU & UHS Modular Preclinical Curriculum',
    target: 9000,
    subjects: [
      { subject: 'Anatomy', target: 3200 },
      { subject: 'Physiology', target: 3200 },
      { subject: 'Biochemistry', target: 2600 },
    ],
  },
  {
    id: 'exp_y2_mbbs',
    academicLevel: '2nd Year MBBS',
    collection: 'MBBS_MCQs',
    examCategory: 'KMU & UHS 2nd Professional MBBS Examination',
    curriculumStandard: 'KMU & UHS Modular Integrated Curriculum',
    target: 9000,
    subjects: [
      { subject: 'Anatomy', target: 3300 },
      { subject: 'Physiology', target: 3300 },
      { subject: 'Biochemistry', target: 2400 },
    ],
  },
  {
    id: 'exp_y3_mbbs',
    academicLevel: '3rd Year MBBS',
    collection: 'MBBS_MCQs',
    examCategory: 'KMU & UHS 3rd Professional MBBS Examination',
    curriculumStandard: 'KMU & UHS Paraclinical Curriculum',
    target: 9000,
    subjects: [
      { subject: 'Pathology', target: 2800 },
      { subject: 'Pharmacology', target: 2600 },
      { subject: 'Microbiology', target: 1400 },
      { subject: 'Forensic Medicine', target: 1100 },
      { subject: 'Community Medicine', target: 1100 },
    ],
  },
  {
    id: 'exp_y4_mbbs',
    academicLevel: '4th Year MBBS',
    collection: 'MBBS_MCQs',
    examCategory: 'KMU & UHS 4th Professional MBBS Examination',
    curriculumStandard: 'KMU & UHS Clinical Rotation Curriculum',
    target: 9000,
    subjects: [
      { subject: 'General Medicine', target: 2100 },
      { subject: 'General Surgery', target: 2100 },
      { subject: 'Obstetrics and Gynaecology', target: 1800 },
      { subject: 'ENT', target: 1500 },
      { subject: 'Ophthalmology', target: 1500 },
    ],
  },
  {
    id: 'exp_y5_mbbs',
    academicLevel: 'Final Year MBBS',
    collection: 'MBBS_MCQs',
    examCategory: 'KMU & UHS Final Professional MBBS Examination',
    curriculumStandard: 'KMU & UHS Exit Clinical Curriculum',
    target: 9000,
    subjects: [
      { subject: 'General Medicine', target: 2200 },
      { subject: 'General Surgery', target: 2200 },
      { subject: 'Obstetrics and Gynaecology', target: 1500 },
      { subject: 'Paediatrics', target: 1500 },
      { subject: 'ENT', target: 500 },
      { subject: 'Ophthalmology', target: 500 },
      { subject: 'Allied Clinical', target: 600 },
    ],
  },
  {
    id: 'exp_house_officer',
    academicLevel: 'House Officer / Internship',
    collection: 'House_Officer_MCQs',
    examCategory: 'House Job Clinical Competency & Ward Triage Assessment',
    curriculumStandard: 'PMDC House Job & Emergency Ward Protocols',
    target: 9000,
    subjects: [
      { subject: 'Emergency Medicine', target: 1800 },
      { subject: 'General Medicine', target: 1800 },
      { subject: 'General Surgery', target: 1800 },
      { subject: 'Obstetrics and Gynaecology', target: 1200 },
      { subject: 'Paediatrics', target: 1200 },
      { subject: 'Acute Care & Prescribing', target: 1200 },
    ],
  },
  {
    id: 'exp_fcps1',
    academicLevel: 'FCPS Part 1',
    collection: 'FCPS1_MCQs',
    examCategory: 'CPSP FCPS Part 1 Fellowship Examination',
    curriculumStandard: 'CPSP Applied Basic & Clinical Sciences',
    target: 12000,
    subjects: [
      { subject: 'Anatomy', target: 1800 },
      { subject: 'Physiology', target: 1600 },
      { subject: 'Biochemistry', target: 1100 },
      { subject: 'Pathology', target: 1800 },
      { subject: 'Pharmacology', target: 1500 },
      { subject: 'Microbiology', target: 1100 },
      { subject: 'General Medicine', target: 1200 },
      { subject: 'General Surgery', target: 1000 },
      { subject: 'Obstetrics and Gynaecology', target: 450 },
      { subject: 'Paediatrics', target: 450 },
    ],
  },
  {
    id: 'exp_fcps2',
    academicLevel: 'FCPS Part 2',
    collection: 'FCPS2_MCQs',
    examCategory: 'CPSP FCPS Part 2 Clinical Specialty Examination',
    curriculumStandard: 'CPSP IMM & Part 2 Written Clinical Simulation',
    target: 9000,
    subjects: [
      { subject: 'General Surgery', target: 2000 },
      { subject: 'General Medicine', target: 2000 },
      { subject: 'Obstetrics and Gynaecology', target: 1200 },
      { subject: 'Paediatrics', target: 1000 },
      { subject: 'Cardiology', target: 700 },
      { subject: 'Nephrology', target: 700 },
      { subject: 'Orthopaedics', target: 700 },
      { subject: 'Neurosurgery', target: 700 },
    ],
  },
  {
    id: 'exp_pg_surgery',
    academicLevel: 'Postgraduate Surgery',
    collection: 'Postgraduate_Surgery_MCQs',
    examCategory: 'CPSP MS / FCPS Postgraduate Surgery Board',
    curriculumStandard: 'CPSP Operative & Subspecialty Surgery Curriculum',
    target: 9000,
    subjects: [
      { subject: 'General Surgery', target: 1800 },
      { subject: 'Trauma and Emergency Surgery', target: 1300 },
      { subject: 'Upper GI and Hepatobiliary Surgery', target: 1200 },
      { subject: 'Colorectal Surgery', target: 1100 },
      { subject: 'Orthopaedics', target: 1200 },
      { subject: 'Neurosurgery', target: 1200 },
      { subject: 'Urology', target: 1200 },
    ],
  },
  {
    id: 'exp_pg_medicine',
    academicLevel: 'Postgraduate Medicine',
    collection: 'Postgraduate_Medicine_MCQs',
    examCategory: 'CPSP MD / FCPS Postgraduate Medicine Board',
    curriculumStandard: 'CPSP Internal Medicine & Subspecialty Curriculum',
    target: 8000,
    subjects: [
      { subject: 'General Medicine', target: 1600 },
      { subject: 'Cardiology', target: 1300 },
      { subject: 'Nephrology', target: 1100 },
      { subject: 'Pulmonology', target: 1000 },
      { subject: 'Neurology', target: 1000 },
      { subject: 'Gastroenterology', target: 1000 },
      { subject: 'Endocrinology', target: 1000 },
    ],
  },
  {
    id: 'exp_allied',
    academicLevel: 'Allied Specialties',
    collection: 'Allied_Specialties',
    examCategory: 'CPSP & Postgraduate Allied Specialties Examination',
    curriculumStandard: 'CPSP Allied Clinical Specialties Curriculum',
    target: 8000,
    subjects: [
      { subject: 'Radiology', target: 1400 },
      { subject: 'Anaesthesia and Critical Care', target: 1400 },
      { subject: 'Dermatology', target: 1100 },
      { subject: 'Psychiatry', target: 1100 },
      { subject: 'Emergency Medicine', target: 1100 },
      { subject: 'Ophthalmology', target: 950 },
      { subject: 'ENT', target: 950 },
    ],
  },
];

export const EXPANSION_LEVEL_KEYS: ExpansionLevelKey[] = EXPANSION_100K_SECTIONS.map(
  (s) => s.academicLevel
);

export function isExpansionLevelKey(val: string): val is ExpansionLevelKey {
  return EXPANSION_100K_SECTIONS.some((s) => s.academicLevel === val);
}
