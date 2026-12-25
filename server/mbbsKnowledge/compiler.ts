import type { MbbsYearKey } from '../../src/data/mbbs10kPlan.ts';
import type { McqItem } from '../../src/types/medical.ts';
import { isNearDuplicate, stripDemographicNoise } from '../../src/utils/medicalEngine.ts';
import type { KnowledgeItemInput } from '../fcps1Knowledge/schema.ts';
import { validateMcqRecord } from '../mcqValidator.ts';

export type MbbsMcqDraft = Omit<McqItem, 'id'> & { id: string };

/**
 * Compact 4-angle medical fact row for KMU MBBS MCQ compilation:
 * [entity, topic, vignetteOrPresentation, mechanismOrCause, investigationOrKeyFeature, managementOrRelation, reference, diffBase]
 */
export type MbbsEntityTuple = [
  entity: string,
  topic: string,
  presentation: string,
  mechanism: string,
  discriminator: string,
  managementOrPearl: string,
  reference: string,
  diffBase?: 1 | 2 | 3,
];

function stripEndDot(s: string): string {
  return s.trim().replace(/\.+$/, '');
}

function withDot(s: string): string {
  const t = s.trim();
  if (!t) return '';
  return /[.?!]$/.test(t) ? t : `${t}.`;
}

function stableHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function jaccardSimilarity(a: string, b: string): number {
  const tok = (s: string) =>
    new Set(
      s
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 2)
    );
  const sa = tok(a);
  const sb = tok(b);
  if (sa.size === 0 || sb.size === 0) return 0;
  let inter = 0;
  for (const w of sa) {
    if (sb.has(w)) inter++;
  }
  return inter / (sa.size + sb.size - inter);
}

function difficultyLabel(level: 1 | 2 | 3): 'Easy' | 'Moderate' | 'Difficult' {
  if (level === 1) return 'Easy';
  if (level === 2) return 'Moderate';
  return 'Difficult';
}

const YEAR_CODE: Record<MbbsYearKey, string> = {
  '1st Year MBBS': 'Y1',
  '2nd Year MBBS': 'Y2',
  '3rd Year MBBS': 'Y3',
  '4th Year MBBS': 'Y4',
  'Final Year MBBS': 'Y5',
};

const SUBJ_CODE: Record<string, string> = {
  Anatomy: 'ANAT',
  Physiology: 'PHYS',
  Biochemistry: 'BIOC',
  Pathology: 'PATH',
  Pharmacology: 'PHAR',
  'Forensic Medicine': 'FORN',
  'Community Medicine': 'COMM',
  'General Medicine': 'GMED',
  'General Surgery': 'GSUR',
  'Obstetrics and Gynaecology': 'OBGY',
  Paediatrics: 'PAED',
  ENT: 'ENTO',
  Ophthalmology: 'OPHT',
  'Allied Clinical': 'ALLD',
};

export class MbbsMcqSeq {
  private counters = new Map<string, number>();

  nextId(year: MbbsYearKey, subject: string): string {
    const yc = YEAR_CODE[year];
    const sc = SUBJ_CODE[subject] || subject.slice(0, 4).toUpperCase();
    const key = `${yc}-${sc}`;
    const n = (this.counters.get(key) || 0) + 1;
    this.counters.set(key, n);
    return `KMU-${key}-${String(n).padStart(4, '0')}`;
  }
}

function pickCohortDistractors<T>(
  cohort: T[],
  selfIndex: number,
  seedKey: string,
  extractLabel: (row: T) => string,
  extractNote: (row: T) => string,
  correctLabel: string
): Array<{ label: string; note: string }> {
  const cleanCorrect = stripEndDot(correctLabel);
  if (cleanCorrect.length < 3 || cleanCorrect.length > 145) return [];

  const picked: Array<{ label: string; note: string }> = [];
  const seenLabels = new Set<string>([cleanCorrect.toLowerCase()]);
  const offset = stableHash(seedKey) % Math.max(1, cohort.length);

  for (let step = 0; step < cohort.length && picked.length < 3; step++) {
    const idx = (selfIndex + 1 + offset + step) % cohort.length;
    if (idx === selfIndex) continue;
    const candidate = cohort[idx];
    const label = stripEndDot(extractLabel(candidate));
    if (!label || label.length < 3 || label.length > 145) continue;
    const lower = label.toLowerCase();
    if (seenLabels.has(lower)) continue;
    if (/^(yes|no|true|false|all of the above|none of the above)$/i.test(label)) continue;
    if (jaccardSimilarity(label, cleanCorrect) > 0.65) continue;
    if (picked.some((p) => jaccardSimilarity(p.label, label) > 0.68)) continue;

    seenLabels.add(lower);
    picked.push({ label, note: stripEndDot(extractNote(candidate)) });
  }

  return picked;
}

function buildFourOptionPayload(
  seedKey: string,
  correctLabel: string,
  correctRationale: string,
  distractors: Array<{ label: string; note: string }>
): { options: string[]; correctIndex: number; incorrectExplanations: string[] } | null {
  if (distractors.length !== 3) return null;
  const cleanCorrect = stripEndDot(correctLabel);
  const correctSlot = stableHash(seedKey) % 4;
  const options: string[] = [];
  const incorrectExplanations: string[] = [];

  let dIdx = 0;
  for (let slot = 0; slot < 4; slot++) {
    if (slot === correctSlot) {
      options.push(cleanCorrect);
      incorrectExplanations.push(`Correct answer: ${withDot(correctRationale)}`);
    } else {
      const d = distractors[dIdx++];
      options.push(d.label);
      incorrectExplanations.push(withDot(d.note));
    }
  }

  return { options, correctIndex: correctSlot, incorrectExplanations };
}

/**
 * Compiles a cohort of related MBBS entities into up to 4 genuinely distinct,
 * KMU-curriculum-aligned 4-option MCQs per entity (Clinical Presentation,
 * Mechanism, Discriminator/Investigation, and Management/Anatomical Relation).
 */
export function compileMbbsCohortTuples(
  seq: MbbsMcqSeq,
  year: MbbsYearKey,
  subject: string,
  cohortName: string,
  rows: MbbsEntityTuple[]
): MbbsMcqDraft[] {
  if (rows.length < 4) return [];
  const out: MbbsMcqDraft[] = [];

  rows.forEach((row, i) => {
    const [entity, topic, pres, mech, disc, mgmt, reference, diffBase = 2] = row;

    // Angle 1: Clinical / Diagnostic Vignette -> Identify entity
    const d1 = pickCohortDistractors(
      rows,
      i,
      `${year}:${subject}:${cohortName}:${entity}:a1`,
      (r) => r[0],
      (r) => `${r[0]} typically presents with ${stripEndDot(r[2]).toLowerCase()} (${stripEndDot(r[3])})`,
      entity
    );
    const p1 = buildFourOptionPayload(
      `${entity}:a1:${i}`,
      entity,
      `${entity} explains this presentation: ${pres}`,
      d1
    );
    if (p1) {
      const lvl = ((diffBase % 3) + 1) as 1 | 2 | 3;
      const stem = [
        `In ${cohortName} (${topic}), a medical scenario highlights: ${withDot(pres)} Which diagnosis or structure is most consistent with these findings?`,
        `A patient evaluation in ${topic} reveals ${stripEndDot(pres)}. Which of the following is most directly responsible?`,
        `During a ${year} clinical review of ${topic}, the defining feature is ${stripEndDot(pres)}. Which entity matches this profile?`,
      ][i % 3];
      out.push({
        id: seq.nextId(year, subject),
        collection: 'MBBS_MCQs',
        academicLevel: year,
        specialty: subject,
        subject,
        topic,
        subtopic: entity,
        questionType: 'Clinical Scenario',
        category: year,
        difficulty: difficultyLabel(lvl),
        difficultyLevel: lvl,
        status: 'published',
        bankSource: 'curated',
        question: stem,
        ...p1,
        explanation: `${withDot(pres)} Underlying basis: ${withDot(mech)} Key discriminator: ${withDot(disc)}`,
        learningObjective: `Recognize the hallmark clinical or anatomical presentation of ${entity} within ${topic} (${year} KMU curriculum).`,
        pearl: withDot(mgmt),
        reference,
      });
    }

    // Angle 2: Mechanism / Pathophysiology / Innervation -> Pick mechanism
    const d2 = pickCohortDistractors(
      rows,
      i,
      `${year}:${subject}:${cohortName}:${entity}:a2`,
      (r) => r[3],
      (r) => `This characterizes ${r[0]}, rather than ${entity}`,
      mech
    );
    const p2 = buildFourOptionPayload(
      `${entity}:a2:${i}`,
      mech,
      `${entity} operates via ${stripEndDot(mech)}`,
      d2
    );
    if (p2) {
      const lvl = (((diffBase + 1) % 3) + 1) as 1 | 2 | 3;
      const stem = [
        `Regarding ${entity} in ${topic}, which physiological mechanism, innervation, or pathophysiological process is directly involved?`,
        `Which statement best explains the primary mechanism or functional basis of ${entity}?`,
        `For ${year} conceptual mastery of ${topic}, what is the core mechanism underlying ${entity}?`,
      ][i % 3];
      out.push({
        id: seq.nextId(year, subject),
        collection: 'MBBS_MCQs',
        academicLevel: year,
        specialty: subject,
        subject,
        topic,
        subtopic: `${entity} — Mechanism`,
        questionType: 'Single Best Answer',
        category: year,
        difficulty: difficultyLabel(lvl),
        difficultyLevel: lvl,
        status: 'published',
        bankSource: 'curated',
        question: stem,
        ...p2,
        explanation: `${entity}: ${withDot(mech)} Clinical manifestation: ${withDot(pres)}`,
        learningObjective: `Explain the core physiological, anatomical, or pharmacological mechanism of ${entity}.`,
        pearl: withDot(disc),
        reference,
      });
    }

    // Angle 3: Key Discriminator / Investigation / Landmark -> Pick discriminator
    const d3 = pickCohortDistractors(
      rows,
      i,
      `${year}:${subject}:${cohortName}:${entity}:a3`,
      (r) => r[4],
      (r) => `"${stripEndDot(r[4])}" is the classic finding for ${r[0]}, not ${entity}`,
      disc
    );
    const p3 = buildFourOptionPayload(
      `${entity}:a3:${i}`,
      disc,
      `${entity} is distinguished by ${stripEndDot(disc)}`,
      d3
    );
    if (p3) {
      const lvl = (((diffBase + 2) % 3) + 1) as 1 | 2 | 3;
      const stem = [
        `When differentiating ${entity} from related conditions in ${cohortName}, which finding, diagnostic marker, or anatomical relation is most characteristic?`,
        `Which key diagnostic discriminator or landmark confirms ${entity} in ${topic}?`,
        `In evaluating ${entity}, which investigation result or distinguishing feature is most expected?`,
      ][i % 3];
      out.push({
        id: seq.nextId(year, subject),
        collection: 'MBBS_MCQs',
        academicLevel: year,
        specialty: subject,
        subject,
        topic,
        subtopic: `${entity} — Discriminator`,
        questionType: 'Investigation-Based',
        category: year,
        difficulty: difficultyLabel(lvl),
        difficultyLevel: lvl,
        status: 'published',
        bankSource: 'curated',
        question: stem,
        ...p3,
        explanation: `${entity}: ${withDot(disc)} Context: ${withDot(pres)}`,
        learningObjective: `Differentiate ${entity} using key diagnostic markers, investigations, or anatomical relations.`,
        pearl: withDot(mgmt),
        reference,
      });
    }

    // Angle 4: Management / Contraindication / Applied Correlation -> Pick managementOrPearl
    const d4 = pickCohortDistractors(
      rows,
      i,
      `${year}:${subject}:${cohortName}:${entity}:a4`,
      (r) => r[5],
      (r) => `"${stripEndDot(r[5])}" applies to ${r[0]}, whereas ${entity} requires ${stripEndDot(mgmt)}`,
      mgmt
    );
    const p4 = buildFourOptionPayload(
      `${entity}:a4:${i}`,
      mgmt,
      `${entity}: ${stripEndDot(mgmt)}`,
      d4
    );
    if (p4) {
      const lvl = (((diffBase) % 3) + 1) as 1 | 2 | 3;
      const stem = [
        `What is the priority management, antidote, or surgical correlation specifically emphasized for ${entity} in ${topic}?`,
        `In a ${year} assessment on ${cohortName}, which management step or high-yield rule applies directly to ${entity}?`,
        `A learner is reviewing ${entity} under ${topic}. Which clinical action or applied rule is most accurate?`,
      ][i % 3];
      out.push({
        id: seq.nextId(year, subject),
        collection: 'MBBS_MCQs',
        academicLevel: year,
        specialty: subject,
        subject,
        topic,
        subtopic: `${entity} — Applied`,
        questionType: 'Management-Based',
        category: year,
        difficulty: difficultyLabel(lvl),
        difficultyLevel: lvl,
        status: 'published',
        bankSource: 'curated',
        question: stem,
        ...p4,
        explanation: `${entity}: ${withDot(mgmt)} Basis: ${withDot(mech)}`,
        learningObjective: `Apply appropriate clinical management, anatomical safeguards, or exam correlations for ${entity}.`,
        pearl: withDot(disc),
        reference,
      });
    }
  });

  return out;
}

/**
 * Converts a cohort of verified KnowledgeItemInput items (fact + question + answer + explanation + pearl)
 * into clean 4-option MCQs using real peer answers or peer entities from the same topic cohort.
 */
export function convertKnowledgeCohortToMcqs(
  seq: MbbsMcqSeq,
  year: MbbsYearKey,
  targetSubject: string,
  items: KnowledgeItemInput[],
  options?: { maxPerGroup?: number }
): MbbsMcqDraft[] {
  // Group items by topic so distractors stay medically coherent
  const byTopic = new Map<string, KnowledgeItemInput[]>();
  for (const it of items) {
    const t = it.topic || targetSubject;
    let list = byTopic.get(t);
    if (!list) {
      list = [];
      byTopic.set(t, list);
    }
    list.push(it);
  }

  // Merge tiny topic buckets (<5 items) into subject fallback cohort so distractors are always diverse
  const fallbackPool = items;
  const out: MbbsMcqDraft[] = [];
  const usedStems = new Set<string>();

  for (const [topic, group] of byTopic.entries()) {
    const cohort = group.length >= 6 ? group : fallbackPool;
    const cap = options?.maxPerGroup ?? group.length;

    for (let i = 0; i < Math.min(group.length, cap); i++) {
      const it = group[i];
      const qRaw = String(it.question || '').trim();
      const aRaw = stripEndDot(String(it.answer || ''));
      if (!qRaw || aRaw.length < 3 || aRaw.length > 140) continue;
      if (/^(yes|no|true|false)$/i.test(aRaw)) continue;

      const entity = it.fact.includes(':') ? it.fact.split(':')[0].trim() : topic;
      const selfIdx = cohort.findIndex((c) => c.id === it.id);

      const distractors = pickCohortDistractors(
        cohort,
        selfIdx >= 0 ? selfIdx : i,
        `${year}:${targetSubject}:${it.id}`,
        (r) => String(r.answer || ''),
        (r) => {
          const peerEntity = r.fact.includes(':') ? r.fact.split(':')[0].trim() : r.topic;
          return `${stripEndDot(String(r.answer || ''))} pertains to ${peerEntity}, not ${entity}`;
        },
        aRaw
      );

      const built = buildFourOptionPayload(
        `${it.id}:${year}`,
        aRaw,
        `${qRaw.replace(/\?$/, '')} — ${aRaw}`,
        distractors
      );
      if (!built) continue;

      // Formulate full clinical/conceptual MCQ stem if raw question is terse
      const fullStem =
        qRaw.length >= 42
          ? qRaw
          : `In ${year} ${targetSubject} (${topic}), ${qRaw.charAt(0).toLowerCase()}${qRaw.slice(1)}${qRaw.endsWith('?') ? '' : '?'}`;

      const stemFp = stripDemographicNoise(fullStem);
      if (!stemFp || usedStems.has(stemFp)) continue;
      usedStems.add(stemFp);

      const rawLvl = Number(it.difficultyLevel) || 2;
      const lvl = (rawLvl >= 4 ? 3 : Math.max(1, rawLvl)) as 1 | 2 | 3;

      const mcq: MbbsMcqDraft = {
        id: seq.nextId(year, targetSubject),
        collection: 'MBBS_MCQs',
        academicLevel: year,
        specialty: targetSubject,
        subject: targetSubject,
        topic,
        subtopic: entity,
        questionType: lvl === 3 ? 'Clinical Scenario' : lvl === 2 ? 'Single Best Answer' : 'Anatomy & Applied Anatomy',
        category: year,
        difficulty: difficultyLabel(lvl),
        difficultyLevel: lvl,
        status: 'published',
        bankSource: 'curated',
        question: fullStem,
        ...built,
        explanation: withDot(it.explanation || `${entity}: ${aRaw}`),
        learningObjective: `Master key ${targetSubject} concepts on ${entity} within ${topic} (${year} KMU curriculum).`,
        pearl: it.pearl ? withDot(it.pearl) : undefined,
        reference: it.reference || 'Standard KMU Medical Textbook',
      };

      const v = validateMcqRecord(mcq, { requireLearningObjective: true });
      if (v.valid) {
        out.push(mcq);
      }
    }
  }

  return out;
}

/**
 * Generates reverse entity-identification MCQs from KnowledgeItemInput pairs
 * ("Which of the following causes/exhibits <answer>?") when additional distinct MCQs
 * are needed without repeating the forward stem.
 */
export function convertKnowledgeCohortToEntityMcqs(
  seq: MbbsMcqSeq,
  year: MbbsYearKey,
  targetSubject: string,
  items: KnowledgeItemInput[]
): MbbsMcqDraft[] {
  const seenEntities = new Set<string>();
  const uniqueEntityItems: Array<{ item: KnowledgeItemInput; entity: string }> = [];

  for (const it of items) {
    const entity = it.fact.includes(':') ? stripEndDot(it.fact.split(':')[0]) : '';
    if (!entity || entity.length < 3 || entity.length > 75) continue;
    const key = `${entity.toLowerCase()}::${it.topic.toLowerCase()}`;
    if (seenEntities.has(key)) continue;
    seenEntities.add(key);
    uniqueEntityItems.push({ item: it, entity });
  }

  if (uniqueEntityItems.length < 4) return [];
  const out: MbbsMcqDraft[] = [];
  const usedStems = new Set<string>();

  uniqueEntityItems.forEach(({ item, entity }, idx) => {
    const clue = stripEndDot(String(item.answer || ''));
    if (clue.length < 8) return;
    // Avoid trivial clue containing the answer entity directly
    if (clue.toLowerCase().includes(entity.toLowerCase())) return;

    const distractors = pickCohortDistractors(
      uniqueEntityItems,
      idx,
      `${year}:rev:${targetSubject}:${item.id}`,
      (r) => r.entity,
      (r) => `${r.entity} is instead associated with ${stripEndDot(String(r.item.answer || ''))}`,
      entity
    );

    const built = buildFourOptionPayload(
      `rev:${item.id}:${year}`,
      entity,
      `${entity} accounts for: ${clue}`,
      distractors
    );
    if (!built) return;

    const stem = [
      `During a ${year} ${targetSubject} module on ${item.topic}, a finding or mechanism is described as: "${clue}." Which entity does this describe?`,
      `Which ${targetSubject} entity under ${item.topic} is classically characterized by: ${clue.charAt(0).toLowerCase()}${clue.slice(1)}?`,
      `In ${item.topic} (${year}), which of the following best matches the profile "${clue}"?`,
    ][idx % 3];

    const fp = stripDemographicNoise(stem);
    if (!fp || usedStems.has(fp)) return;
    usedStems.add(fp);

    const rawLvl = ((Number(item.difficultyLevel) || 2) % 3) + 1;
    const lvl = rawLvl as 1 | 2 | 3;

    const mcq: MbbsMcqDraft = {
      id: seq.nextId(year, targetSubject),
      collection: 'MBBS_MCQs',
      academicLevel: year,
      specialty: targetSubject,
      subject: targetSubject,
      topic: item.topic,
      subtopic: entity,
      questionType: 'Diagnosis-Based',
      category: year,
      difficulty: difficultyLabel(lvl),
      difficultyLevel: lvl,
      status: 'published',
      bankSource: 'curated',
      question: stem,
      ...built,
      explanation: withDot(item.explanation || `${entity}: ${clue}`),
      learningObjective: `Identify ${entity} from its hallmark mechanism, clinical presentation, or diagnostic clue in ${item.topic}.`,
      pearl: item.pearl ? withDot(item.pearl) : undefined,
      reference: item.reference || 'Standard KMU Medical Textbook',
    };

    if (validateMcqRecord(mcq, { requireLearningObjective: true }).valid) {
      out.push(mcq);
    }
  });

  return out;
}

export function deduplicateMbbsMcqList(candidates: MbbsMcqDraft[]): MbbsMcqDraft[] {
  const out: MbbsMcqDraft[] = [];
  const exactSet = new Set<string>();
  const recentBySubject = new Map<string, Array<Set<string>>>();

  const tokenize = (q: string): Set<string> =>
    new Set(
      stripDemographicNoise(q)
        .split(/\s+/)
        .filter((w) => w.length > 2)
    );

  const jaccardSets = (a: Set<string>, b: Set<string>): number => {
    if (a.size === 0 || b.size === 0) return 0;
    let inter = 0;
    for (const w of a) {
      if (b.has(w)) inter++;
    }
    return inter / (a.size + b.size - inter);
  };

  for (const mcq of candidates) {
    const fp = stripDemographicNoise(mcq.question);
    if (!fp || exactSet.has(fp)) continue;

    const key = `${mcq.academicLevel}::${mcq.subject}`;
    let bucket = recentBySubject.get(key);
    if (!bucket) {
      bucket = [];
      recentBySubject.set(key, bucket);
    }
    const tokens = tokenize(mcq.question);
    let nearDup = false;
    for (let i = 0; i < bucket.length; i++) {
      if (jaccardSets(tokens, bucket[i]) >= 0.82) {
        nearDup = true;
        break;
      }
    }
    if (nearDup) continue;

    exactSet.add(fp);
    if (bucket.length >= 80) {
      bucket.shift();
    }
    bucket.push(tokens);
    out.push(mcq);
  }
  return out;
}

export async function deduplicateMbbsMcqListAsync(
  candidates: MbbsMcqDraft[],
  yieldEvery = 150
): Promise<MbbsMcqDraft[]> {
  const out: MbbsMcqDraft[] = [];
  const exactSet = new Set<string>();
  const recentBySubject = new Map<string, Array<Set<string>>>();

  const tokenize = (q: string): Set<string> =>
    new Set(
      stripDemographicNoise(q)
        .split(/\s+/)
        .filter((w) => w.length > 2)
    );

  const jaccardSets = (a: Set<string>, b: Set<string>): number => {
    if (a.size === 0 || b.size === 0) return 0;
    let inter = 0;
    for (const w of a) {
      if (b.has(w)) inter++;
    }
    return inter / (a.size + b.size - inter);
  };

  for (let idx = 0; idx < candidates.length; idx++) {
    if (idx > 0 && idx % yieldEvery === 0) {
      await new Promise<void>((resolve) => setTimeout(resolve, 4));
    }
    const mcq = candidates[idx];
    const fp = stripDemographicNoise(mcq.question);
    if (!fp || exactSet.has(fp)) continue;

    const key = `${mcq.academicLevel}::${mcq.subject}`;
    let bucket = recentBySubject.get(key);
    if (!bucket) {
      bucket = [];
      recentBySubject.set(key, bucket);
    }
    const tokens = tokenize(mcq.question);
    let nearDup = false;
    for (let i = 0; i < bucket.length; i++) {
      if (jaccardSets(tokens, bucket[i]) >= 0.82) {
        nearDup = true;
        break;
      }
    }
    if (nearDup) continue;

    exactSet.add(fp);
    if (bucket.length >= 80) {
      bucket.shift();
    }
    bucket.push(tokens);
    out.push(mcq);
  }
  return out;
}
