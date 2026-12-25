import { difficultyLabelFromLevel } from '../../src/data/fcps1OneLinerPlan.ts';
import type { OneLinerItem } from '../../src/types/medical.ts';

export type KnowledgeItemInput = Omit<OneLinerItem, 'id'> & { id: string };

/**
 * Rich 4-dimension medical knowledge entity.
 * Each entity generates up to 4 genuinely distinct, non-overlapping exam questions:
 *   0: Core mechanism / innervation / morphology / primary definition
 *   1: Diagnostic marker / numerical cutoff / branches / biochemical cofactor
 *   2: Clinical presentation / deficiency / toxicity / lesion deficit
 *   3: High-yield exam pearl / antidote / treatment / differential distinction
 */
export interface MedicalFactQuad {
  subject: string;
  topic: string;
  entity: string;
  ref: string;
  diffBase: 1 | 2 | 3 | 4;
  q1: string;
  a1: string;
  e1: string;
  p1: string;
  q2: string;
  a2: string;
  e2: string;
  p2: string;
  q3: string;
  a3: string;
  e3: string;
  p3: string;
  q4: string;
  a4: string;
  e4: string;
  p4: string;
}

/**
 * Compact fact tuple for fast, verified curation:
 * [topic, entity, q1, a1, q2, a2, q3, a3, q4, a4, pearlShared, ref, diffBase]
 * Each pair (qN, aN) yields a distinct exam card with cross-linked clinical explanation.
 */
export type CompactQuadTuple = [
  topic: string,
  entity: string,
  q1: string,
  a1: string,
  q2: string,
  a2: string,
  q3: string,
  a3: string,
  q4: string,
  a4: string,
  pearl: string,
  ref: string,
  diffBase?: 1 | 2 | 3 | 4,
];

const SUBJECT_PREFIX: Record<string, string> = {
  Anatomy: 'ANAT',
  Physiology: 'PHYS',
  Biochemistry: 'BIOC',
  Pathology: 'PATH',
  Pharmacology: 'PHAR',
  Microbiology: 'MICR',
  'Forensic Medicine': 'FORN',
  'Community Medicine': 'COMM',
  Medicine: 'MEDI',
  Surgery: 'SURG',
  'Obstetrics & Gynaecology': 'OBGY',
  Paediatrics: 'PAED',
  Ophthalmology: 'OPHT',
  ENT: 'ENTO',
  'Behavioural Sciences': 'BEHV',
};

function cleanEnd(text: string): string {
  const t = text.trim();
  if (!t) return t;
  return /[.?!]$/.test(t) ? t : `${t}.`;
}

export function compileCompactTuples(
  subject: string,
  tuples: CompactQuadTuple[]
): KnowledgeItemInput[] {
  const code = SUBJECT_PREFIX[subject] || subject.slice(0, 4).toUpperCase();
  const out: KnowledgeItemInput[] = [];
  let seq = 1;

  for (const row of tuples) {
    const [topic, entity, q1, a1, q2, a2, q3, a3, q4, a4, pearl, ref, diffBase = 2] = row;
    const angles: Array<{ q: string; a: string; e: string; p: string; diffOffset: number }> = [
      {
        q: q1,
        a: cleanEnd(a1),
        e: `Pertains to ${entity} (${topic}): ${cleanEnd(a1)} Clinical corollary: ${cleanEnd(a3)}`,
        p: cleanEnd(pearl),
        diffOffset: 0,
      },
      {
        q: q2,
        a: cleanEnd(a2),
        e: `Key FCPS distinction for ${entity}: ${cleanEnd(a2)} Foundational link: ${cleanEnd(a1)}`,
        p: `${cleanEnd(pearl)} Also recall: ${cleanEnd(a4)}`,
        diffOffset: 1,
      },
      {
        q: q3,
        a: cleanEnd(a3),
        e: `Diagnostic/clinical correlation in ${entity}: ${cleanEnd(a3)} Underlying basis: ${cleanEnd(a2)}`,
        p: `${cleanEnd(pearl)} Core mechanism: ${cleanEnd(a1)}`,
        diffOffset: 0,
      },
      {
        q: q4,
        a: cleanEnd(a4),
        e: `High-yield management/exam rule for ${entity}: ${cleanEnd(a4)} Key discriminator: ${cleanEnd(a2)}`,
        p: cleanEnd(pearl),
        diffOffset: 2,
      },
    ];

    for (const ang of angles) {
      const lvl = Math.min(4, Math.max(1, ((diffBase - 1 + ang.diffOffset) % 4) + 1)) as 1 | 2 | 3 | 4;
      const id = `FCPS1-OL-${code}-${String(seq).padStart(4, '0')}`;
      seq++;
      out.push({
        id,
        collection: 'FCPS1_OneLiners',
        academicLevel: 'FCPS Part 1',
        specialty: subject,
        subject,
        topic,
        question: ang.q.trim(),
        answer: ang.a,
        explanation: ang.e,
        fact: `${entity}: ${ang.a}`,
        pearl: ang.p,
        reference: ref,
        difficultyLevel: lvl,
        difficulty: difficultyLabelFromLevel(lvl),
        status: 'published',
        bankSource: 'curated',
      });
    }
  }

  return out;
}
