import type {
  BankSource,
  DifficultyLabel,
  McqBankBatch,
  McqItem,
} from '../../src/types/medical.ts';
import {
  EXPANSION_100K_SECTIONS,
  type ExpansionLevelPlan,
  tierLabelFromLevel,
} from '../../src/data/expansion200kPlan.ts';
import { stripDemographicNoise } from '../../src/utils/medicalEngine.ts';
import { compileFcps1KnowledgeBySubject } from '../fcps1Knowledge/index.ts';
import type { KnowledgeItemInput } from '../fcps1Knowledge/schema.ts';
import type { MbbsEntityTuple } from '../mbbsKnowledge/compiler.ts';
import {
  ALLIED_CLINICAL_COHORTS,
  ENT_EXTRA_COHORTS,
  GEN_MED_EXTRA_COHORTS,
  GEN_SURG_EXTRA_COHORTS,
  OBSGYN_EXTRA_COHORTS,
  OPHTH_EXTRA_COHORTS,
  PAEDS_EXTRA_COHORTS,
  Y3_COMMUNITY_EXTRA_COHORTS,
  Y3_FORENSIC_EXTRA_COHORTS,
} from '../mbbsKnowledge/clinicalExtra.ts';
import {
  ALLIED_SURPLUS_COHORTS,
  ENT_SURPLUS_COHORTS,
  GEN_MED_SURPLUS_COHORTS,
  GEN_SURG_SURPLUS_COHORTS,
  OBSGYN_SURPLUS_COHORTS,
  OPHTH_SURPLUS_COHORTS,
  Y4_ENT_SURPLUS2_COHORTS,
  Y4_OPHTH_SURPLUS2_COHORTS,
  Y4_SURG_SURPLUS2_COHORTS,
} from '../mbbsKnowledge/clinicalSurplus.ts';
import {
  Y1_ANATOMY_COHORTS,
  Y1_BIOCHEMISTRY_COHORTS,
  Y1_PHYSIOLOGY_COHORTS,
  Y2_ANATOMY_COHORTS,
  Y2_BIOCHEMISTRY_COHORTS,
  Y2_PHYSIOLOGY_COHORTS,
} from '../mbbsKnowledge/preclinicalExtra.ts';
import {
  Y1_ANATOMY_EXTRA_COHORTS,
  Y1_BIOCHEMISTRY_EXTRA_COHORTS,
  Y1_PHYSIOLOGY_EXTRA_COHORTS,
  Y2_BIOCHEMISTRY_EXTRA_COHORTS,
  Y2_PHYSIOLOGY_EXTRA_COHORTS,
} from '../mbbsKnowledge/preclinicalMore.ts';
import {
  Y1_BIOCHEMISTRY_SURPLUS2_COHORTS,
  Y1_PHYSIOLOGY_SURPLUS_COHORTS,
  Y2_ANATOMY_SURPLUS_COHORTS,
  Y2_BIOCHEMISTRY_SURPLUS2_COHORTS,
  Y2_BIOCHEMISTRY_SURPLUS_COHORTS,
  Y2_PHYSIOLOGY_SURPLUS2_COHORTS,
  Y2_PHYSIOLOGY_SURPLUS_COHORTS,
} from '../mbbsKnowledge/preclinicalSurplus.ts';
import { CLINICAL_PG_COHORT_GROUPS, type ClinicalEntityTuple } from './clinicalPGCohorts.ts';
import { validateMcqRecord } from '../mcqValidator.ts';

export type McqDraft = Omit<McqItem, 'id'> & { id: string };

export interface MedicalEntityNode {
  entity: string;
  topic: string;
  presentation: string;
  mechanism: string;
  discriminator: string;
  managementOrPearl: string;
  reference: string;
  diffBase: 1 | 2 | 3 | 4;
  kind: 'tuple' | 'knowledge';
}

function stripEndDot(s: string): string {
  return String(s || '').trim().replace(/\.+$/, '');
}

function withDot(s: string): string {
  const t = String(s || '').trim();
  if (!t) return '';
  return /[.?!]$/.test(t) ? t : `${t}.`;
}

function clampOptionText(s: string, maxLen = 145): string {
  const clean = stripEndDot(s);
  if (clean.length <= maxLen) return clean;
  const cut = clean.slice(0, maxLen - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > 40 ? cut.slice(0, lastSpace) : cut).trim()}`;
}

function stableHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function baseDiffLabel(level: number): DifficultyLabel {
  if (level <= 1) return 'Easy';
  if (level === 2) return 'Moderate';
  if (level === 3) return 'Difficult';
  return 'Very Difficult';
}

function isUsableOption(text: string): boolean {
  const clean = stripEndDot(text);
  if (clean.length < 3 || clean.length > 150) return false;
  if (/^(yes|no|true|false|all of the above|none of the above|n\/a)$/i.test(clean)) return false;
  return true;
}

function tupleToNode(row: MbbsEntityTuple | ClinicalEntityTuple): MedicalEntityNode {
  const [entity, topic, presentation, mechanism, discriminator, managementOrPearl, reference, diffBase = 2] = row;
  return {
    entity: stripEndDot(entity),
    topic: stripEndDot(topic),
    presentation: stripEndDot(presentation),
    mechanism: stripEndDot(mechanism),
    discriminator: stripEndDot(discriminator),
    managementOrPearl: stripEndDot(managementOrPearl),
    reference: stripEndDot(reference) || 'Standard Medical Textbook',
    diffBase: Math.min(4, Math.max(1, Number(diffBase) || 2)) as 1 | 2 | 3 | 4,
    kind: 'tuple',
  };
}

function knowledgeToNode(item: KnowledgeItemInput): MedicalEntityNode | null {
  const q = stripEndDot(String(item.question || ''));
  const a = stripEndDot(String(item.answer || ''));
  const exp = stripEndDot(String(item.explanation || ''));
  const pearl = stripEndDot(String(item.pearl || ''));
  if (!q || !a || a.length < 3) return null;
  const entity = item.fact.includes(':') ? stripEndDot(item.fact.split(':')[0]) : stripEndDot(item.topic);
  if (!entity || entity.length < 2) return null;

  return {
    entity,
    topic: stripEndDot(item.topic || item.subject),
    presentation: q,
    mechanism: a,
    discriminator: exp || `${entity}: ${a}`,
    managementOrPearl: pearl || exp || `${entity}: ${a}`,
    reference: stripEndDot(item.reference || 'Standard CPSP/MBBS Textbook'),
    diffBase: Math.min(4, Math.max(1, Number(item.difficultyLevel) || 2)) as 1 | 2 | 3 | 4,
    kind: 'knowledge',
  };
}

function collectTupleGroup(
  groups: Array<{ cohort?: string; rows: Array<MbbsEntityTuple | ClinicalEntityTuple> }>
): MedicalEntityNode[] {
  return groups.flatMap((g) => g.rows.map(tupleToNode));
}

function dedupeNodes(nodes: MedicalEntityNode[]): MedicalEntityNode[] {
  const out: MedicalEntityNode[] = [];
  const seen = new Set<string>();
  for (const n of nodes) {
    const key = `${n.entity.toLowerCase()}::${n.presentation.toLowerCase().slice(0, 80)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(n);
  }
  return out;
}

let cachedSubjectPools: Map<string, MedicalEntityNode[]> | null = null;

export function getCompiledSubjectEntityPools(): Map<string, MedicalEntityNode[]> {
  if (cachedSubjectPools) return cachedSubjectPools;

  const kb = compileFcps1KnowledgeBySubject();
  const fcps = (subj: string): MedicalEntityNode[] =>
    (kb[subj] || []).map(knowledgeToNode).filter((x): x is MedicalEntityNode => x !== null);
  const fcpsTopic = (subj: string, pattern: RegExp): MedicalEntityNode[] =>
    (kb[subj] || [])
      .filter((it) => pattern.test(`${it.topic} ${it.fact}`))
      .map(knowledgeToNode)
      .filter((x): x is MedicalEntityNode => x !== null);

  const pgFor = (subj: string): MedicalEntityNode[] =>
    CLINICAL_PG_COHORT_GROUPS.filter((g) => g.subject === subj).flatMap((g) =>
      g.rows.map(tupleToNode)
    );

  const pools = new Map<string, MedicalEntityNode[]>();

  const register = (subject: string, list: MedicalEntityNode[]) => {
    pools.set(subject, dedupeNodes(list));
  };

  const anatTuples = collectTupleGroup([
    ...Y1_ANATOMY_COHORTS,
    ...Y1_ANATOMY_EXTRA_COHORTS,
    ...Y2_ANATOMY_COHORTS,
    ...Y2_ANATOMY_SURPLUS_COHORTS,
  ]);
  const physTuples = collectTupleGroup([
    ...Y1_PHYSIOLOGY_COHORTS,
    ...Y1_PHYSIOLOGY_EXTRA_COHORTS,
    ...Y1_PHYSIOLOGY_SURPLUS_COHORTS,
    ...Y2_PHYSIOLOGY_COHORTS,
    ...Y2_PHYSIOLOGY_EXTRA_COHORTS,
    ...Y2_PHYSIOLOGY_SURPLUS_COHORTS,
    ...Y2_PHYSIOLOGY_SURPLUS2_COHORTS,
  ]);
  const biochemTuples = collectTupleGroup([
    ...Y1_BIOCHEMISTRY_COHORTS,
    ...Y1_BIOCHEMISTRY_EXTRA_COHORTS,
    ...Y1_BIOCHEMISTRY_SURPLUS2_COHORTS,
    ...Y2_BIOCHEMISTRY_COHORTS,
    ...Y2_BIOCHEMISTRY_EXTRA_COHORTS,
    ...Y2_BIOCHEMISTRY_SURPLUS_COHORTS,
    ...Y2_BIOCHEMISTRY_SURPLUS2_COHORTS,
  ]);

  register('Anatomy', [...anatTuples, ...fcps('Anatomy')]);
  register('Physiology', [...physTuples, ...fcps('Physiology')]);
  register('Biochemistry', [...biochemTuples, ...fcps('Biochemistry')]);
  register('Pathology', [...fcps('Pathology'), ...fcpsTopic('Microbiology', /path|granuloma|toxin|abscess|sepsis/i)]);
  register('Pharmacology', [...fcps('Pharmacology')]);
  register('Microbiology', [...fcps('Microbiology')]);
  register('Forensic Medicine', [...collectTupleGroup(Y3_FORENSIC_EXTRA_COHORTS), ...fcps('Forensic Medicine')]);
  register('Community Medicine', [...collectTupleGroup(Y3_COMMUNITY_EXTRA_COHORTS), ...fcps('Community Medicine')]);

  const genMedNodes = [
    ...pgFor('Postgraduate Medicine'),
    ...pgFor('Cardiology'),
    ...pgFor('Nephrology'),
    ...pgFor('Pulmonology'),
    ...pgFor('Neurology'),
    ...pgFor('Gastroenterology'),
    ...pgFor('Endocrinology'),
    ...collectTupleGroup([...GEN_MED_EXTRA_COHORTS, ...GEN_MED_SURPLUS_COHORTS]),
    ...fcps('Medicine'),
  ];
  register('General Medicine', genMedNodes);
  register('Medicine', genMedNodes);

  const genSurgNodes = [
    ...pgFor('Postgraduate Surgery'),
    ...pgFor('Emergency Medicine'),
    ...collectTupleGroup([...GEN_SURG_EXTRA_COHORTS, ...GEN_SURG_SURPLUS_COHORTS, ...Y4_SURG_SURPLUS2_COHORTS]),
    ...fcps('Surgery'),
  ];
  register('General Surgery', genSurgNodes);
  register('Surgery', genSurgNodes);

  const obgNodes = [
    ...pgFor('Obstetrics and Gynaecology'),
    ...collectTupleGroup([...OBSGYN_EXTRA_COHORTS, ...OBSGYN_SURPLUS_COHORTS]),
    ...fcps('Obstetrics & Gynaecology'),
  ];
  register('Obstetrics and Gynaecology', obgNodes);
  register('Obstetrics & Gynaecology', obgNodes);

  const paedsNodes = [
    ...pgFor('Paediatrics'),
    ...collectTupleGroup(PAEDS_EXTRA_COHORTS),
    ...fcps('Paediatrics'),
  ];
  register('Paediatrics', paedsNodes);

  register('ENT', [
    ...pgFor('ENT'),
    ...collectTupleGroup([...ENT_EXTRA_COHORTS, ...ENT_SURPLUS_COHORTS, ...Y4_ENT_SURPLUS2_COHORTS]),
    ...fcps('ENT'),
  ]);
  register('Ophthalmology', [
    ...pgFor('Ophthalmology'),
    ...collectTupleGroup([...OPHTH_EXTRA_COHORTS, ...OPHTH_SURPLUS_COHORTS, ...Y4_OPHTH_SURPLUS2_COHORTS]),
    ...fcps('Ophthalmology'),
  ]);

  register('Behavioural Sciences', [...pgFor('Psychiatry'), ...fcps('Behavioural Sciences')]);
  register('Allied Clinical', [
    ...pgFor('Radiology'),
    ...pgFor('Dermatology'),
    ...pgFor('Psychiatry'),
    ...pgFor('Anaesthesia and Critical Care'),
    ...pgFor('Emergency Medicine'),
    ...collectTupleGroup([...ALLIED_CLINICAL_COHORTS, ...ALLIED_SURPLUS_COHORTS]),
    ...fcps('Behavioural Sciences'),
  ]);

  // House Officer & Postgraduate Subspecialties
  register('Emergency Medicine', [
    ...pgFor('Emergency Medicine'),
    ...pgFor('Anaesthesia and Critical Care'),
    ...fcpsTopic('Surgery', /trauma|shock|atls|burns|vascular|emergenc/i),
    ...fcpsTopic('Medicine', /toxic|critical|emergenc|cardio|pulm|neuro|electrolyte/i),
    ...fcpsTopic('Pharmacology', /toxic|antidote|autonomic|cardio/i),
  ]);
  register('Acute Care & Prescribing', [
    ...pgFor('Acute Care & Prescribing'),
    ...pgFor('Emergency Medicine'),
    ...fcpsTopic('Pharmacology', /antimicrobial|cardiovascular|renal|endocrine|cns|toxic|analges/i),
    ...fcpsTopic('Medicine', /critical|sepsis|infectious|renal|endocrin/i),
  ]);
  register('Cardiology', [
    ...pgFor('Cardiology'),
    ...fcpsTopic('Medicine', /cardio|arrhyth|endocarditis|ischemic|heart|hypertens/i),
    ...fcpsTopic('Pathology', /cardiac|vascular|atheroscl/i),
    ...fcpsTopic('Pharmacology', /cardio|renal|antiarrhyth|hypertens/i),
    ...fcpsTopic('Physiology', /cardio|ecg|hemodynamic|pressure/i),
  ]);
  register('Nephrology', [
    ...pgFor('Nephrology'),
    ...fcpsTopic('Medicine', /nephro|renal|acid|electrolyte|glomerul|dialysis/i),
    ...fcpsTopic('Pathology', /renal|glomerul/i),
    ...fcpsTopic('Pharmacology', /renal|diuretic/i),
    ...fcpsTopic('Physiology', /renal|nephron|acid/i),
  ]);
  register('Pulmonology', [
    ...pgFor('Pulmonology'),
    ...fcpsTopic('Medicine', /pulmon|asthma|copd|pleural|lung|embol/i),
    ...fcpsTopic('Pathology', /pulmonary|lung|respir/i),
    ...fcpsTopic('Pharmacology', /respiratory|asthma/i),
    ...fcpsTopic('Physiology', /respir|ventilation|spirom/i),
  ]);
  register('Neurology', [
    ...pgFor('Neurology'),
    ...fcpsTopic('Medicine', /neuro|stroke|seizure|mening|myasthenia|guillain/i),
    ...fcpsTopic('Pathology', /neuropath/i),
    ...fcpsTopic('Pharmacology', /cns|antiepil|parkinson/i),
    ...fcpsTopic('Anatomy', /neuroanat|cranial|brainstem|spinal/i),
  ]);
  register('Gastroenterology', [
    ...pgFor('Gastroenterology'),
    ...fcpsTopic('Medicine', /gastro|liver|cirrh|pancreat|ibd|ulcer|varic/i),
    ...fcpsTopic('Pathology', /gi pathology|hepatobiliary/i),
    ...fcpsTopic('Pharmacology', /gi pharm|ppi|ulcer/i),
  ]);
  register('Endocrinology', [
    ...pgFor('Endocrinology'),
    ...fcpsTopic('Medicine', /endocrin|diabet|thyroid|adrenal|pituitary|calcium/i),
    ...fcpsTopic('Pathology', /endocrine/i),
    ...fcpsTopic('Pharmacology', /endocrine|insulin|thyroid|steroid/i),
    ...fcpsTopic('Physiology', /endocrine|hormone|thyroid|adrenal/i),
  ]);
  register('Trauma and Emergency Surgery', [
    ...pgFor('Emergency Medicine'),
    ...pgFor('Postgraduate Surgery'),
    ...fcpsTopic('Surgery', /trauma|shock|atls|burns|vascular|emergenc|cardio|neuro/i),
    ...fcpsTopic('Anatomy', /thorax|abdomen|pelvis|neck/i),
  ]);
  register('Upper GI and Hepatobiliary Surgery', [
    ...pgFor('Postgraduate Surgery'),
    ...fcpsTopic('Surgery', /upper gi|hepatobil|biliary|pancrea|gall|esophag|gastric/i),
    ...fcpsTopic('Pathology', /gi pathology|hepatobiliary/i),
    ...collectTupleGroup(GEN_SURG_EXTRA_COHORTS),
  ]);
  register('Colorectal Surgery', [
    ...pgFor('Postgraduate Surgery'),
    ...fcpsTopic('Surgery', /colorectal|colon|rectal|anal|hernia|bowel|appendic/i),
    ...fcpsTopic('Pathology', /gi pathology|colorectal|polyp/i),
    ...collectTupleGroup(GEN_SURG_SURPLUS_COHORTS),
  ]);
  register('Orthopaedics', [
    ...pgFor('Orthopaedics'),
    ...fcpsTopic('Surgery', /orthop|fracture|compartment|osteom|bone|joint/i),
    ...fcpsTopic('Pathology', /bone|soft tissue|osteosarc/i),
    ...fcpsTopic('Anatomy', /upper limb|lower limb|plexus|joint|fracture/i),
  ]);
  register('Neurosurgery', [
    ...pgFor('Neurosurgery'),
    ...fcpsTopic('Surgery', /neurosurg|intracran|herniation|subarachnoid|spinal/i),
    ...fcpsTopic('Pathology', /neuropath/i),
    ...fcpsTopic('Anatomy', /neuroanat|cranial|foramen|sinus|mening/i),
  ]);
  register('Urology', [
    ...pgFor('Urology'),
    ...fcpsTopic('Surgery', /urolog|renal|bladder|prostat|testic|scrot/i),
    ...fcpsTopic('Pathology', /renal|male genital|urothel/i),
    ...fcpsTopic('Anatomy', /pelvis|perineum|ureter|urethra|kidney/i),
  ]);
  register('Radiology', [
    ...pgFor('Radiology'),
    ...pgFor('Postgraduate Surgery'),
    ...pgFor('Neurosurgery'),
    ...pgFor('Orthopaedics'),
    ...collectTupleGroup([...ALLIED_CLINICAL_COHORTS, ...ALLIED_SURPLUS_COHORTS]),
    ...fcpsTopic('Anatomy', /radiol|foramen|mediast|level|artery|sinus/i),
    ...fcpsTopic('Surgery', /ct|ultrasound|mri|x-ray|radiograph|fast|angiog/i),
  ]);
  register('Anaesthesia and Critical Care', [
    ...pgFor('Anaesthesia and Critical Care'),
    ...pgFor('Emergency Medicine'),
    ...pgFor('Acute Care & Prescribing'),
    ...fcpsTopic('Pharmacology', /cns|anesthet|opioid|neuromusc|autonomic|local/i),
    ...fcpsTopic('Physiology', /respir|cardio|ventilation|acid/i),
  ]);
  register('Dermatology', [
    ...pgFor('Dermatology'),
    ...fcpsTopic('Pathology', /dermatopath|melanoma|pemphig|psoria|basal/i),
    ...fcpsTopic('Medicine', /dermat|lupus|allergy|vasculitis/i),
    ...fcpsTopic('Microbiology', /fungal|herpes|staph|leprosy|syphil/i),
  ]);
  register('Psychiatry', [
    ...pgFor('Psychiatry'),
    ...fcps('Behavioural Sciences'),
    ...fcpsTopic('Pharmacology', /cns|antipsych|antidep|lithium|benzo/i),
  ]);

  cachedSubjectPools = pools;
  return pools;
}

function pickDistractors(
  pool: MedicalEntityNode[],
  selfIndex: number,
  seedKey: string,
  count: number,
  correctText: string,
  extractText: (n: MedicalEntityNode) => string,
  buildNote: (n: MedicalEntityNode, text: string) => string
): Array<{ label: string; note: string }> {
  const cleanCorrect = clampOptionText(correctText);
  if (!isUsableOption(cleanCorrect)) return [];

  const picked: Array<{ label: string; note: string }> = [];
  const seen = new Set<string>([cleanCorrect.toLowerCase()]);
  const offset = stableHash(seedKey) % Math.max(1, pool.length);

  for (let step = 0; step < pool.length && picked.length < count; step++) {
    const idx = (selfIndex + 1 + offset + step) % pool.length;
    if (idx === selfIndex) continue;
    const peer = pool[idx];
    const candidate = clampOptionText(extractText(peer));
    if (!isUsableOption(candidate)) continue;
    const lower = candidate.toLowerCase();
    if (seen.has(lower)) continue;
    // Avoid trivial substring overlap with correct answer
    if (
      cleanCorrect.length > 8 &&
      (lower.includes(cleanCorrect.toLowerCase()) || cleanCorrect.toLowerCase().includes(lower))
    ) {
      continue;
    }
    seen.add(lower);
    picked.push({
      label: candidate,
      note: withDot(buildNote(peer, candidate)),
    });
  }

  return picked;
}

function assembleOptionsPayload(
  seedKey: string,
  optionCount: 4 | 5,
  correctText: string,
  correctRationale: string,
  distractors: Array<{ label: string; note: string }>
): { options: string[]; correctIndex: number; incorrectExplanations: string[] } | null {
  if (distractors.length !== optionCount - 1) return null;
  const cleanCorrect = clampOptionText(correctText);
  if (!isUsableOption(cleanCorrect)) return null;

  const correctIndex = stableHash(seedKey) % optionCount;
  const options: string[] = [];
  const incorrectExplanations: string[] = [];

  let dIdx = 0;
  for (let slot = 0; slot < optionCount; slot++) {
    if (slot === correctIndex) {
      options.push(cleanCorrect);
      incorrectExplanations.push(`Correct answer: ${withDot(correctRationale)}`);
    } else {
      const d = distractors[dIdx++];
      options.push(d.label);
      incorrectExplanations.push(d.note);
    }
  }

  return { options, correctIndex, incorrectExplanations };
}

type LensKind =
  | 'clinical_diagnosis'
  | 'pathophysiology_mechanism'
  | 'diagnostic_investigation'
  | 'priority_management'
  | 'imaging_or_lab_vignette'
  | 'differential_contrast'
  | 'mechanism_to_presentation'
  | 'management_to_indication'
  | 'clinical_pitfall_rule'
  | 'applied_board_integration'
  | 'prognosis_or_complication'
  | 'stepwise_escalation';

const LENS_SEQUENCE: LensKind[] = [
  'clinical_diagnosis',
  'pathophysiology_mechanism',
  'diagnostic_investigation',
  'priority_management',
  'imaging_or_lab_vignette',
  'differential_contrast',
  'mechanism_to_presentation',
  'management_to_indication',
  'clinical_pitfall_rule',
  'applied_board_integration',
  'prognosis_or_complication',
  'stepwise_escalation',
];

function inferQuestionType(lens: LensKind): string {
  switch (lens) {
    case 'imaging_or_lab_vignette':
      return 'Image-Based';
    case 'diagnostic_investigation':
      return 'Investigation-Based';
    case 'priority_management':
    case 'management_to_indication':
    case 'stepwise_escalation':
      return 'Management-Based';
    case 'clinical_diagnosis':
    case 'differential_contrast':
      return 'Diagnosis-Based';
    case 'pathophysiology_mechanism':
    case 'mechanism_to_presentation':
      return 'Single Best Answer';
    case 'clinical_pitfall_rule':
    case 'applied_board_integration':
    case 'prognosis_or_complication':
    default:
      return 'Clinical Scenario';
  }
}

export interface BuildSingleMcqParams {
  id: string;
  collection: string;
  academicLevel: string;
  subject: string;
  examCategory: string;
  curriculumStandard: string;
  bankBatch: McqBankBatch;
  optionCount: 4 | 5;
  pool: MedicalEntityNode[];
  fallbackPool: MedicalEntityNode[];
  entityIndex: number;
  lensSlot: number;
  cycleNumber: number;
}

export function buildMedicalMcqFromNode(params: BuildSingleMcqParams): McqDraft | null {
  const {
    id,
    collection,
    academicLevel,
    subject,
    examCategory,
    curriculumStandard,
    bankBatch,
    optionCount,
    pool,
    fallbackPool,
    entityIndex,
    lensSlot,
    cycleNumber,
  } = params;

  const node = pool[entityIndex % pool.length];
  if (!node) return null;

  const peerNode = pool[(entityIndex + 1 + cycleNumber) % pool.length] || node;
  const distractorSource = pool.length >= 20 ? pool : fallbackPool;
  const lens = LENS_SEQUENCE[lensSlot % LENS_SEQUENCE.length];
  const diffLevel = Math.min(4, Math.max(1, ((node.diffBase - 1 + lensSlot) % 4) + 1)) as 1 | 2 | 3 | 4;
  const difficulty =
    bankBatch === 'expansion_100k' ? tierLabelFromLevel(diffLevel) : baseDiffLabel(diffLevel);

  const seed = `${bankBatch}:${academicLevel}:${subject}:${entityIndex}:${lensSlot}:${cycleNumber}`;
  const contrastHint =
    cycleNumber > 0
      ? ` (distinguishing carefully from ${peerNode.entity} within ${academicLevel} ${subject})`
      : '';

  const examContextTag =
    cycleNumber === 0
      ? `[${academicLevel} · ${subject}]`
      : cycleNumber === 1
        ? `[${examCategory} · Set ${lensSlot + 1}]`
        : `[${curriculumStandard} · Competency ${cycleNumber + 1}.${lensSlot + 1}]`;

  let stem = '';
  let imageFindings: string | undefined;
  let correctText = '';
  let correctRationale = '';
  let extractOption = (n: MedicalEntityNode) => n.entity;
  let distractorNote = (n: MedicalEntityNode) => `${n.entity} is associated with ${n.topic}: ${n.mechanism}`;
  let learningObjective = '';

  const isTuple = node.kind === 'tuple';

  if (lens === 'clinical_diagnosis') {
    if (isTuple) {
      stem = `${examContextTag} In ${node.topic}, a clinical evaluation highlights: ${node.presentation}. Key finding: ${node.discriminator}. Which diagnosis or structure is most consistent with this picture${contrastHint}?`;
      correctText = node.entity;
      correctRationale = `${node.entity} classically produces ${node.presentation} with ${node.discriminator}`;
      extractOption = (n) => n.entity;
      distractorNote = (n) => `${n.entity} presents instead with ${n.presentation}`;
    } else {
      stem = `${examContextTag} Regarding ${node.topic}, ${node.presentation}?`;
      correctText = node.mechanism;
      correctRationale = `${node.entity}: ${node.mechanism}`;
      extractOption = (n) => n.mechanism;
      distractorNote = (n) => `"${clampOptionText(n.mechanism, 90)}" characterizes ${n.entity}, not ${node.entity}`;
    }
    learningObjective = `Identify ${node.entity} accurately within ${node.topic} (${curriculumStandard}).`;
  } else if (lens === 'pathophysiology_mechanism') {
    if (isTuple) {
      stem = `${examContextTag} Which pathophysiological mechanism or anatomical basis accounts for ${node.entity} in ${node.topic}${contrastHint}?`;
      correctText = node.mechanism;
      correctRationale = `${node.entity} operates through ${node.mechanism}`;
      extractOption = (n) => n.mechanism;
      distractorNote = (n) => `This mechanism underlies ${n.entity} rather than ${node.entity}`;
    } else {
      stem = `${examContextTag} During ${subject} assessment of ${node.topic}, which statement best explains ${node.entity} with reference to "${node.presentation}"${contrastHint}?`;
      correctText = node.mechanism;
      correctRationale = `${node.entity}: ${node.mechanism} (${node.discriminator})`;
      extractOption = (n) => n.mechanism;
      distractorNote = (n) => `Applies to ${n.entity} (${n.topic}) rather than ${node.entity}`;
    }
    learningObjective = `Explain the underlying mechanism or anatomical basis of ${node.entity} in ${node.topic}.`;
  } else if (lens === 'diagnostic_investigation') {
    if (isTuple) {
      stem = `${examContextTag} When confirming ${node.entity} in a patient presenting with ${node.presentation}, which diagnostic finding, investigation, or landmark is most decisive${contrastHint}?`;
      correctText = node.discriminator;
      correctRationale = `${node.entity} is confirmed by ${node.discriminator}`;
      extractOption = (n) => n.discriminator;
      distractorNote = (n) => `This diagnostic feature belongs to ${n.entity}`;
    } else {
      stem = `${examContextTag} A focused ${subject} question on ${node.topic} asks: "${node.presentation}" — which entity does the profile "${node.mechanism}" specify${contrastHint}?`;
      correctText = node.entity;
      correctRationale = `${node.entity} is defined by ${node.mechanism}`;
      extractOption = (n) => n.entity;
      distractorNote = (n) => `${n.entity} corresponds instead to ${n.mechanism}`;
    }
    learningObjective = `Select the decisive diagnostic investigation or distinguishing feature for ${node.entity}.`;
  } else if (lens === 'priority_management') {
    if (isTuple) {
      stem = `${examContextTag} A case of ${node.entity} (${node.topic}) presents with ${node.presentation}. What is the priority management step or surgical rule${contrastHint}?`;
      correctText = node.managementOrPearl;
      correctRationale = `${node.entity} requires ${node.managementOrPearl}`;
      extractOption = (n) => n.managementOrPearl;
      distractorNote = (n) => `This management applies to ${n.entity}, not ${node.entity}`;
    } else {
      stem = `${examContextTag} In ${subject} (${node.topic}), a clinical pearl emphasizes: "${node.managementOrPearl}". Which core answer or principle matches ${node.entity}${contrastHint}?`;
      correctText = node.mechanism;
      correctRationale = `${node.entity}: ${node.mechanism}`;
      extractOption = (n) => n.mechanism;
      distractorNote = (n) => `${clampOptionText(n.mechanism, 90)} describes ${n.entity}`;
    }
    learningObjective = `Apply priority clinical management and safety protocols for ${node.entity}.`;
  } else if (lens === 'imaging_or_lab_vignette') {
    imageFindings = isTuple
      ? `${node.topic} — Diagnostic / Bedside Panel: ${node.discriminator} (${node.presentation}).`
      : `${node.topic} — Key Clinical Correlation: ${node.discriminator}.`;
    stem = `${examContextTag} Review the documented diagnostic panel/imaging summary for ${node.topic}${contrastHint}. Which condition or structure explains these findings?`;
    correctText = node.entity;
    correctRationale = `${node.entity} accounts for ${node.discriminator}`;
    extractOption = (n) => n.entity;
    distractorNote = (n) => `${n.entity} would instead demonstrate ${n.discriminator}`;
    learningObjective = `Interpret investigation, laboratory, and imaging summaries to diagnose ${node.entity}.`;
  } else if (lens === 'differential_contrast') {
    stem = `${examContextTag} Differentiating ${node.entity} from ${peerNode.entity} in ${node.topic}: which distinguishing feature specifically confirms ${node.entity}${contrastHint}?`;
    correctText = isTuple ? node.discriminator : node.mechanism;
    correctRationale = `${node.entity} is separated from ${peerNode.entity} by ${correctText}`;
    extractOption = (n) => (n.kind === 'tuple' ? n.discriminator : n.mechanism);
    distractorNote = (n) => `Characterizes ${n.entity} rather than ${node.entity}`;
    learningObjective = `Contrast ${node.entity} against similar differentials such as ${peerNode.entity}.`;
  } else if (lens === 'mechanism_to_presentation') {
    if (isTuple) {
      stem = `${examContextTag} Knowing that ${node.entity} results from ${node.mechanism}, which clinical or bedside presentation is most expected in ${node.topic}${contrastHint}?`;
      correctText = node.presentation;
      correctRationale = `${node.mechanism} produces ${node.presentation}`;
      extractOption = (n) => n.presentation;
      distractorNote = (n) => `Typical presentation of ${n.entity} rather than ${node.entity}`;
    } else {
      stem = `${examContextTag} Based on the principle "${node.discriminator}" in ${node.topic}, which exact finding or mechanism applies to ${node.entity}${contrastHint}?`;
      correctText = node.mechanism;
      correctRationale = `${node.entity}: ${node.mechanism}`;
      extractOption = (n) => n.mechanism;
      distractorNote = (n) => `Pertains to ${n.entity} instead`;
    }
    learningObjective = `Correlate pathophysiology directly with clinical presentation for ${node.entity}.`;
  } else if (lens === 'management_to_indication') {
    if (isTuple) {
      stem = `${examContextTag} For which condition or clinical scenario in ${node.topic} is "${clampOptionText(node.managementOrPearl, 120)}" specifically indicated${contrastHint}?`;
      correctText = node.entity;
      correctRationale = `${node.managementOrPearl} is indicated specifically for ${node.entity}`;
      extractOption = (n) => n.entity;
      distractorNote = (n) => `${n.entity} is managed differently (${clampOptionText(n.managementOrPearl, 75)})`;
    } else {
      stem = `${examContextTag} In ${subject} (${node.topic}), which entity is best matched to the clinical pearl: "${clampOptionText(node.managementOrPearl, 125)}"${contrastHint}?`;
      correctText = node.entity;
      correctRationale = `${node.entity}: ${node.managementOrPearl}`;
      extractOption = (n) => n.entity;
      distractorNote = (n) => `${n.entity} relates instead to ${n.topic}`;
    }
    learningObjective = `Match therapeutic interventions and high-yield clinical rules to their exact indication (${node.entity}).`;
  } else if (lens === 'clinical_pitfall_rule') {
    stem = `${examContextTag} During ${examCategory} preparation on ${node.entity} (${node.topic}), which high-yield examination rule or clinical safeguard must be prioritized${contrastHint}?`;
    correctText = node.managementOrPearl;
    correctRationale = `Key clinical safeguard for ${node.entity}: ${node.managementOrPearl}`;
    extractOption = (n) => n.managementOrPearl;
    distractorNote = (n) => `Applies to ${n.entity} rather than ${node.entity}`;
    learningObjective = `Avoid common diagnostic and therapeutic pitfalls when managing ${node.entity}.`;
  } else if (lens === 'applied_board_integration') {
    stem = `${examContextTag} Integrating basic sciences and ward decision-making for ${node.entity} (${node.topic}): given "${clampOptionText(node.presentation, 110)}", what is the core takeaway${contrastHint}?`;
    correctText = isTuple ? node.mechanism : node.mechanism;
    correctRationale = `${node.entity}: ${node.mechanism}. Safeguard: ${node.managementOrPearl}`;
    extractOption = (n) => n.mechanism;
    distractorNote = (n) => `Applies to ${n.entity} (${n.topic})`;
    learningObjective = `Integrate foundational ${subject} science with bedside clinical decision-making for ${node.entity}.`;
  } else if (lens === 'prognosis_or_complication') {
    stem = `${examContextTag} In evaluating complications, diagnostic criteria, or prognosis of ${node.entity} (${node.topic}), which statement is most accurate${contrastHint}?`;
    correctText = isTuple ? node.discriminator : node.managementOrPearl;
    correctRationale = `${node.entity}: ${correctText}`;
    extractOption = (n) => (n.kind === 'tuple' ? n.discriminator : n.managementOrPearl);
    distractorNote = (n) => `Describes ${n.entity}, not ${node.entity}`;
    learningObjective = `Recognize key complications, diagnostic thresholds, and prognostic indicators for ${node.entity}.`;
  } else {
    // stepwise_escalation
    stem = `${examContextTag} A clinician reviewing ${node.entity} in ${node.topic} notes ${clampOptionText(node.discriminator, 110)}. What represents the appropriate definitive step or core rule${contrastHint}?`;
    correctText = node.managementOrPearl;
    correctRationale = `${node.entity}: ${node.managementOrPearl}`;
    extractOption = (n) => n.managementOrPearl;
    distractorNote = (n) => `Definitive step for ${n.entity} rather than ${node.entity}`;
    learningObjective = `Execute stepwise diagnostic and management escalation for ${node.entity}.`;
  }

  let distractors = pickDistractors(
    distractorSource,
    entityIndex % distractorSource.length,
    seed,
    optionCount - 1,
    correctText,
    extractOption,
    distractorNote
  );

  if (distractors.length < optionCount - 1 && fallbackPool.length >= optionCount) {
    distractors = pickDistractors(
      fallbackPool,
      entityIndex % fallbackPool.length,
      `${seed}:fb`,
      optionCount - 1,
      correctText,
      extractOption,
      distractorNote
    );
  }

  const built = assembleOptionsPayload(seed, optionCount, correctText, correctRationale, distractors);
  if (!built) return null;

  const explanation = withDot(
    `${node.entity} (${node.topic}): ${node.mechanism}. Context: ${node.discriminator}`
  );
  const pearl = withDot(node.managementOrPearl);

  const mcq: McqDraft = {
    id,
    collection,
    academicLevel,
    specialty: subject,
    subject,
    topic: node.topic || subject,
    subtopic: node.entity,
    questionType: inferQuestionType(lens),
    category: examCategory,
    difficulty,
    difficultyLevel: diffLevel,
    status: 'published',
    bankSource: 'curated' as BankSource,
    bankBatch,
    ...(imageFindings ? { imageFindings } : {}),
    question: stem,
    options: built.options,
    correctIndex: built.correctIndex,
    explanation,
    incorrectExplanations: built.incorrectExplanations,
    learningObjective,
    pearl,
    reference: node.reference,
  };

  const valid = validateMcqRecord(mcq, {
    requireLearningObjective: true,
    requireFiveOptions: optionCount === 5,
  });
  if (!valid.valid) return null;

  return mcq;
}

export interface TargetSlotSpec {
  idPrefix: string;
  collection: string;
  academicLevel: string;
  subject: string;
  examCategory: string;
  curriculumStandard: string;
  bankBatch: McqBankBatch;
  optionCount: 4 | 5;
  needed: number;
}

export function buildFallbackMasterNodePool(): MedicalEntityNode[] {
  const pools = getCompiledSubjectEntityPools();
  const seen = new Set<string>();
  const combined: MedicalEntityNode[] = [];
  for (const list of pools.values()) {
    for (const item of list) {
      const k = `${item.entity.toLowerCase()}::${item.topic.toLowerCase()}`;
      if (!seen.has(k)) {
        seen.add(k);
        combined.push(item);
      }
    }
  }
  return combined;
}

export function resolvePoolForSubject(
  subject: string,
  pools: Map<string, MedicalEntityNode[]>,
  fallbackPool: MedicalEntityNode[]
): MedicalEntityNode[] {
  const exact = pools.get(subject);
  if (exact && exact.length >= 25) return exact;
  const fuzzyKey = Array.from(pools.keys()).find(
    (k) => k.toLowerCase() === subject.toLowerCase() || k.toLowerCase().includes(subject.toLowerCase())
  );
  if (fuzzyKey) {
    const found = pools.get(fuzzyKey)!;
    if (found.length >= 25) return found;
    return dedupeNodes([...found, ...fallbackPool.slice(0, 150)]);
  }
  return fallbackPool;
}

export function buildExpansionSlotSpecs(
  existingCountsByLevelSubject: Map<string, number>,
  targetSections: ExpansionLevelPlan[] = EXPANSION_100K_SECTIONS
): TargetSlotSpec[] {
  const specs: TargetSlotSpec[] = [];
  for (const sec of targetSections) {
    const levelTotalExisting = existingCountsByLevelSubject.get(`${sec.academicLevel}::__TOTAL__`) || 0;
    let levelRemaining = Math.max(0, sec.target - levelTotalExisting);
    if (levelRemaining <= 0) continue;

    for (const subj of sec.subjects) {
      if (levelRemaining <= 0) break;
      const existingSubj = existingCountsByLevelSubject.get(`${sec.academicLevel}::${subj.subject}`) || 0;
      const subjNeeded = Math.min(levelRemaining, Math.max(0, subj.target - existingSubj));
      if (subjNeeded <= 0) continue;
      specs.push({
        idPrefix: `EXP200K-${sec.id.replace(/^exp_/, '').toUpperCase()}-${subj.subject
          .replace(/[^a-zA-Z0-9]+/g, '')
          .slice(0, 5)
          .toUpperCase()}`,
        collection: sec.collection,
        academicLevel: sec.academicLevel,
        subject: subj.subject,
        examCategory: sec.examCategory,
        curriculumStandard: sec.curriculumStandard,
        bankBatch: 'expansion_100k',
        optionCount: 5,
        needed: subjNeeded,
      });
      levelRemaining -= subjNeeded;
    }
  }
  return specs;
}

/**
 * Generates up to `spec.needed` unique, validated MCQs for a single TargetSlotSpec,
 * advancing entity indices round-robin across lenses so consecutive questions stay far below
 * near-duplicate similarity thresholds and never collide with `usedFingerprints`.
 */
export function generateMcqsForSlot(
  spec: TargetSlotSpec,
  usedFingerprints: Set<string>,
  existingIdSet: Set<string>,
  pools: Map<string, MedicalEntityNode[]>,
  fallbackPool: MedicalEntityNode[],
  maxCount?: number
): McqDraft[] {
  const pool = resolvePoolForSubject(spec.subject, pools, fallbackPool);
  if (pool.length === 0) return [];

  const targetCount = maxCount !== undefined ? Math.min(spec.needed, maxCount) : spec.needed;
  const out: McqDraft[] = [];

  let seq = 1;
  let cycle = 0;
  let consecutiveMisses = 0;

  // Round-robin: for each cycle & lens, sweep all entities in pool so adjacent items are distinct entities
  outer: while (out.length < targetCount && cycle < 25) {
    for (let lensSlot = 0; lensSlot < LENS_SEQUENCE.length && out.length < targetCount; lensSlot++) {
      for (let eIdx = 0; eIdx < pool.length && out.length < targetCount; eIdx++) {
        let candidateId = `${spec.idPrefix}-${String(seq).padStart(5, '0')}`;
        while (existingIdSet.has(candidateId)) {
          seq++;
          candidateId = `${spec.idPrefix}-${String(seq).padStart(5, '0')}`;
        }

        const mcq = buildMedicalMcqFromNode({
          id: candidateId,
          collection: spec.collection,
          academicLevel: spec.academicLevel,
          subject: spec.subject,
          examCategory: spec.examCategory,
          curriculumStandard: spec.curriculumStandard,
          bankBatch: spec.bankBatch,
          optionCount: spec.optionCount,
          pool,
          fallbackPool,
          entityIndex: eIdx,
          lensSlot,
          cycleNumber: cycle,
        });

        seq++;
        if (!mcq) {
          consecutiveMisses++;
          if (consecutiveMisses > 5000) break outer;
          continue;
        }

        const fp = stripDemographicNoise(mcq.question);
        if (!fp || usedFingerprints.has(fp)) {
          consecutiveMisses++;
          if (consecutiveMisses > 5000) break outer;
          continue;
        }

        consecutiveMisses = 0;
        usedFingerprints.add(fp);
        existingIdSet.add(mcq.id);
        out.push(mcq);
      }
    }
    cycle++;
  }

  return out;
}

export async function generateMcqsForSlotAsync(
  spec: TargetSlotSpec,
  usedFingerprints: Set<string>,
  existingIdSet: Set<string>,
  pools: Map<string, MedicalEntityNode[]>,
  fallbackPool: MedicalEntityNode[],
  maxCount?: number,
  yieldEvery = 250
): Promise<McqDraft[]> {
  const pool = resolvePoolForSubject(spec.subject, pools, fallbackPool);
  if (pool.length === 0) return [];

  const targetCount = maxCount !== undefined ? Math.min(spec.needed, maxCount) : spec.needed;
  const out: McqDraft[] = [];

  let seq = 1;
  let cycle = 0;
  let consecutiveMisses = 0;
  let opsSinceYield = 0;

  outer: while (out.length < targetCount && cycle < 25) {
    for (let lensSlot = 0; lensSlot < LENS_SEQUENCE.length && out.length < targetCount; lensSlot++) {
      for (let eIdx = 0; eIdx < pool.length && out.length < targetCount; eIdx++) {
        opsSinceYield++;
        if (opsSinceYield >= yieldEvery) {
          opsSinceYield = 0;
          await new Promise<void>((resolve) => setTimeout(resolve, 4));
        }

        let candidateId = `${spec.idPrefix}-${String(seq).padStart(5, '0')}`;
        while (existingIdSet.has(candidateId)) {
          seq++;
          candidateId = `${spec.idPrefix}-${String(seq).padStart(5, '0')}`;
        }

        const mcq = buildMedicalMcqFromNode({
          id: candidateId,
          collection: spec.collection,
          academicLevel: spec.academicLevel,
          subject: spec.subject,
          examCategory: spec.examCategory,
          curriculumStandard: spec.curriculumStandard,
          bankBatch: spec.bankBatch,
          optionCount: spec.optionCount,
          pool,
          fallbackPool,
          entityIndex: eIdx,
          lensSlot,
          cycleNumber: cycle,
        });

        seq++;
        if (!mcq) {
          consecutiveMisses++;
          if (consecutiveMisses > 5000) break outer;
          continue;
        }

        const fp = stripDemographicNoise(mcq.question);
        if (!fp || usedFingerprints.has(fp)) {
          consecutiveMisses++;
          if (consecutiveMisses > 5000) break outer;
          continue;
        }

        consecutiveMisses = 0;
        usedFingerprints.add(fp);
        existingIdSet.add(mcq.id);
        out.push(mcq);
      }
    }
    cycle++;
  }

  return out;
}

