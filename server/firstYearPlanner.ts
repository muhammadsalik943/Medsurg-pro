import {
  FIRST_YEAR_DIFFICULTY_PLAN,
  FIRST_YEAR_MBBS_SUBJECTS,
  FIRST_YEAR_REFERENCE_BOOKS,
} from '../src/data/firstYearMbbs.ts';
import type { FirstYearMbbsStats } from '../src/types/medical.ts';

export interface FirstYearPlanSlice {
  subject: string;
  topic: string;
  difficultyLevel: number;
  questionType: string;
  references: string[];
}

const FIRST_YEAR_Q_TYPES = [
  'Single Best Answer',
  'Anatomy & Applied Anatomy',
  'Clinical Scenario',
  'Pharmacology & Mechanism',
  'Investigation-Based',
  'Integrated Clinical',
];

/**
 * Picks the next (subject, topic, difficultyLevel) slice proportional to the
 * 10,000 First Year MBBS subject targets and 25% / 35% / 25% / 15% difficulty split.
 */
export function pickNextFirstYearPlanSlice(
  stats: FirstYearMbbsStats,
  stepIndex: number
): FirstYearPlanSlice {
  // Choose subject with lowest completion ratio (generated / target)
  let chosenSpec = FIRST_YEAR_MBBS_SUBJECTS[0];
  let lowestSubjRatio = Number.POSITIVE_INFINITY;

  for (const spec of FIRST_YEAR_MBBS_SUBJECTS) {
    if (spec.target <= 0) continue;
    const cur = stats.bySubject[spec.subject]?.generated ?? 0;
    const ratio = cur / spec.target;
    if (ratio < lowestSubjRatio) {
      lowestSubjRatio = ratio;
      chosenSpec = spec;
    }
  }

  // Choose difficulty level with lowest completion ratio against 25/35/25/15 targets
  let chosenDiff = 2;
  let lowestDiffRatio = Number.POSITIVE_INFINITY;
  for (const d of FIRST_YEAR_DIFFICULTY_PLAN) {
    const row = stats.byDifficulty.find((x) => x.level === d.level);
    const cur = row?.actual ?? 0;
    const ratio = cur / Math.max(1, d.targetCount);
    if (ratio < lowestDiffRatio) {
      lowestDiffRatio = ratio;
      chosenDiff = d.level;
    }
  }

  const topics = chosenSpec.topics;
  const topic = topics[stepIndex % topics.length] || chosenSpec.subject;
  const questionType = FIRST_YEAR_Q_TYPES[stepIndex % FIRST_YEAR_Q_TYPES.length];

  return {
    subject: chosenSpec.subject,
    topic,
    difficultyLevel: chosenDiff,
    questionType,
    references: [...chosenSpec.references],
  };
}

export function getFirstYearSubjectSpec(subject: string) {
  return FIRST_YEAR_MBBS_SUBJECTS.find(
    (s) => s.subject.toLowerCase() === subject.trim().toLowerCase()
  );
}

export function getFirstYearApprovedBookText(): string {
  return [
    `ANATOMY: ${FIRST_YEAR_REFERENCE_BOOKS.ANATOMY.join(', ')}`,
    `PHYSIOLOGY: ${FIRST_YEAR_REFERENCE_BOOKS.PHYSIOLOGY.join(', ')}`,
    `BIOCHEMISTRY: ${FIRST_YEAR_REFERENCE_BOOKS.BIOCHEMISTRY.join(', ')}`,
  ].join(' | ');
}
