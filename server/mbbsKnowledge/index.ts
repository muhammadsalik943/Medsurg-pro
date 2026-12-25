import type { MbbsYearKey } from '../../src/data/mbbs10kPlan.ts';
import type { KnowledgeItemInput } from '../fcps1Knowledge/schema.ts';
import { compileFcps1KnowledgeBySubject } from '../fcps1Knowledge/index.ts';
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
} from './clinicalExtra.ts';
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
} from './clinicalSurplus.ts';
import {
  type MbbsMcqDraft,
  MbbsMcqSeq,
  compileMbbsCohortTuples,
  convertKnowledgeCohortToEntityMcqs,
  convertKnowledgeCohortToMcqs,
  deduplicateMbbsMcqList,
  deduplicateMbbsMcqListAsync,
} from './compiler.ts';
import {
  Y1_ANATOMY_COHORTS,
  Y1_BIOCHEMISTRY_COHORTS,
  Y1_PHYSIOLOGY_COHORTS,
  Y2_ANATOMY_COHORTS,
  Y2_BIOCHEMISTRY_COHORTS,
  Y2_PHYSIOLOGY_COHORTS,
} from './preclinicalExtra.ts';
import {
  Y1_ANATOMY_EXTRA_COHORTS,
  Y1_BIOCHEMISTRY_EXTRA_COHORTS,
  Y1_PHYSIOLOGY_EXTRA_COHORTS,
  Y2_BIOCHEMISTRY_EXTRA_COHORTS,
  Y2_PHYSIOLOGY_EXTRA_COHORTS,
} from './preclinicalMore.ts';
import {
  Y1_BIOCHEMISTRY_SURPLUS2_COHORTS,
  Y1_PHYSIOLOGY_SURPLUS_COHORTS,
  Y2_ANATOMY_SURPLUS_COHORTS,
  Y2_BIOCHEMISTRY_SURPLUS2_COHORTS,
  Y2_BIOCHEMISTRY_SURPLUS_COHORTS,
  Y2_PHYSIOLOGY_SURPLUS2_COHORTS,
  Y2_PHYSIOLOGY_SURPLUS_COHORTS,
} from './preclinicalSurplus.ts';

function splitKnowledgeDisjoint(
  items: KnowledgeItemInput[],
  predicateFirst: (it: KnowledgeItemInput, idx: number) => boolean
): [KnowledgeItemInput[], KnowledgeItemInput[]] {
  const a: KnowledgeItemInput[] = [];
  const b: KnowledgeItemInput[] = [];
  items.forEach((it, idx) => {
    if (predicateFirst(it, idx)) a.push(it);
    else b.push(it);
  });
  return [a, b];
}

function splitAlternating<T>(arr: T[]): [T[], T[]] {
  const even: T[] = [];
  const odd: T[] = [];
  arr.forEach((item, idx) => {
    if (idx % 2 === 0) even.push(item);
    else odd.push(item);
  });
  return [even, odd];
}

function compileKnowledgeSlice(
  seq: MbbsMcqSeq,
  year: MbbsYearKey,
  subject: string,
  items: KnowledgeItemInput[]
): MbbsMcqDraft[] {
  const fwd = convertKnowledgeCohortToMcqs(seq, year, subject, items);
  const rev = convertKnowledgeCohortToEntityMcqs(seq, year, subject, items);
  return [...fwd, ...rev];
}

function compileTuplesList(
  seq: MbbsMcqSeq,
  year: MbbsYearKey,
  subject: string,
  cohorts: Array<{ cohort: string; rows: Parameters<typeof compileMbbsCohortTuples>[4] }>
): MbbsMcqDraft[] {
  return cohorts.flatMap((c) => compileMbbsCohortTuples(seq, year, subject, c.cohort, c.rows));
}

let cachedPool: Record<MbbsYearKey, Record<string, MbbsMcqDraft[]>> | null = null;

/**
 * Compiles all KMU-aligned 1st..Final Year MBBS MCQ pools disjointly per year & subject,
 * prioritizing rich 4-angle clinical entity cohorts + converted verified knowledge items,
 * and deduplicating within each year+subject pool.
 */
export function compileMbbs10kMcqsByYear(): Record<MbbsYearKey, Record<string, MbbsMcqDraft[]>> {
  if (cachedPool) return cachedPool;

  const kb = compileFcps1KnowledgeBySubject();
  const seq = new MbbsMcqSeq();

  // ---- Anatomy (Y1: MSK, Thorax, Embryology, Histology; Y2: Abdomen, Pelvis, Head&Neck, Neuroanatomy) ----
  const [anatY1Raw, anatY2Raw] = splitKnowledgeDisjoint(kb.Anatomy || [], (it) =>
    /(upper limb|lower limb|thorax|embryology|histology)/i.test(it.topic)
  );

  // ---- Physiology (Y1: Cell/Nerve-Muscle, Blood/Immunity, CVS, Resp, Autonomic; Y2: GI, Renal, Endocrine, Repro, Neuro) ----
  const [physY1Raw, physY2Raw] = splitKnowledgeDisjoint(kb.Physiology || [], (it) =>
    /(cell membrane|nerve|muscle|blood|hematology|immun|cardio|respir|autonomic)/i.test(it.topic)
  );

  // ---- Biochemistry (Y1: Enzymes, Carbs, Glycogen, Lipids, General Proteins/Vitamins; Y2: Molecular, Genetics, Porphyrins, Amino Acids/Urea, Nucleotide, Signaling, Detox) ----
  const [biochemY2Raw, biochemY1Raw] = splitKnowledgeDisjoint(kb.Biochemistry || [], (it) =>
    /(molecular|genetic|porphyrin|heme|amino acid|urea|nucleotide|signaling|signal|trafficking|xenobiotic|integration|neurotransmitter|immuno|membrane)/i.test(
      it.topic
    )
  );

  // ---- 3rd Year Clinical Paraclinical ----
  const pathRaw = [...(kb.Pathology || []), ...(kb.Microbiology || [])];
  const pharmRaw = kb.Pharmacology || [];
  const forensicRaw = kb['Forensic Medicine'] || [];
  const communityRaw = kb['Community Medicine'] || [];

  // ---- 4th Year vs Final Year Disjoint Clinical Splits ----
  const [medY4Raw, medY5Raw] = splitKnowledgeDisjoint(kb.Medicine || [], (it, idx) =>
    idx % 2 === 0
      ? !/(toxicology|critical care|emergency)/i.test(it.topic)
      : /(gastroenterology|nephrology|pulmonology)/i.test(it.topic) && idx % 3 === 0
  );
  const [surgY4Raw, surgY5Raw] = splitKnowledgeDisjoint(kb.Surgery || [], (it, idx) =>
    idx % 2 === 0
      ? !/(atls|trauma|neurosurgery|pediatric surgery)/i.test(it.topic)
      : /(hernia|breast|endocrine|perioperative)/i.test(it.topic) && idx % 3 === 0
  );
  const [obgY4Raw, obgY5Raw] = splitKnowledgeDisjoint(
    kb['Obstetrics & Gynaecology'] || [],
    (_it, idx) => idx % 2 === 0
  );

  // For ENT & Ophth: Y4 needs 350, Y5 needs 125
  const [entY5Raw, entY4Raw] = splitKnowledgeDisjoint(kb.ENT || [], (_it, idx) => idx % 6 === 0);
  const [ophthY5Raw, ophthY4Raw] = splitKnowledgeDisjoint(
    kb.Ophthalmology || [],
    (_it, idx) => idx % 5 === 0
  );

  // Extra cohort splits across Y4 & Y5 so every tuple belongs strictly to one year
  const [medCohY4, medCohY5] = splitAlternating([...GEN_MED_EXTRA_COHORTS, ...GEN_MED_SURPLUS_COHORTS]);
  const [surgCohY4, surgCohY5] = splitAlternating([...GEN_SURG_EXTRA_COHORTS, ...GEN_SURG_SURPLUS_COHORTS]);
  const [obgCohY4, obgCohY5] = splitAlternating([...OBSGYN_EXTRA_COHORTS, ...OBSGYN_SURPLUS_COHORTS]);
  const [entCohY4, entCohY5] = splitAlternating([...ENT_EXTRA_COHORTS, ...ENT_SURPLUS_COHORTS]);
  const [ophthCohY4, ophthCohY5] = splitAlternating([...OPHTH_EXTRA_COHORTS, ...OPHTH_SURPLUS_COHORTS]);

  const rawByYear: Record<MbbsYearKey, Record<string, MbbsMcqDraft[]>> = {
    '1st Year MBBS': {
      Anatomy: [
        ...compileTuplesList(seq, '1st Year MBBS', 'Anatomy', [...Y1_ANATOMY_COHORTS, ...Y1_ANATOMY_EXTRA_COHORTS]),
        ...compileKnowledgeSlice(seq, '1st Year MBBS', 'Anatomy', anatY1Raw),
      ],
      Physiology: [
        ...compileTuplesList(seq, '1st Year MBBS', 'Physiology', [
          ...Y1_PHYSIOLOGY_COHORTS,
          ...Y1_PHYSIOLOGY_EXTRA_COHORTS,
          ...Y1_PHYSIOLOGY_SURPLUS_COHORTS,
        ]),
        ...compileKnowledgeSlice(seq, '1st Year MBBS', 'Physiology', physY1Raw),
      ],
      Biochemistry: [
        ...compileTuplesList(seq, '1st Year MBBS', 'Biochemistry', [
          ...Y1_BIOCHEMISTRY_COHORTS,
          ...Y1_BIOCHEMISTRY_EXTRA_COHORTS,
          ...Y1_BIOCHEMISTRY_SURPLUS2_COHORTS,
        ]),
        ...compileKnowledgeSlice(seq, '1st Year MBBS', 'Biochemistry', biochemY1Raw),
      ],
    },
    '2nd Year MBBS': {
      Anatomy: [
        ...compileTuplesList(seq, '2nd Year MBBS', 'Anatomy', [...Y2_ANATOMY_COHORTS, ...Y2_ANATOMY_SURPLUS_COHORTS]),
        ...compileKnowledgeSlice(seq, '2nd Year MBBS', 'Anatomy', anatY2Raw),
      ],
      Physiology: [
        ...compileTuplesList(seq, '2nd Year MBBS', 'Physiology', [
          ...Y2_PHYSIOLOGY_COHORTS,
          ...Y2_PHYSIOLOGY_EXTRA_COHORTS,
          ...Y2_PHYSIOLOGY_SURPLUS_COHORTS,
          ...Y2_PHYSIOLOGY_SURPLUS2_COHORTS,
        ]),
        ...compileKnowledgeSlice(seq, '2nd Year MBBS', 'Physiology', physY2Raw),
      ],
      Biochemistry: [
        ...compileTuplesList(seq, '2nd Year MBBS', 'Biochemistry', [
          ...Y2_BIOCHEMISTRY_COHORTS,
          ...Y2_BIOCHEMISTRY_EXTRA_COHORTS,
          ...Y2_BIOCHEMISTRY_SURPLUS_COHORTS,
          ...Y2_BIOCHEMISTRY_SURPLUS2_COHORTS,
        ]),
        ...compileKnowledgeSlice(seq, '2nd Year MBBS', 'Biochemistry', biochemY2Raw),
      ],
    },
    '3rd Year MBBS': {
      Pathology: compileKnowledgeSlice(seq, '3rd Year MBBS', 'Pathology', pathRaw),
      Pharmacology: compileKnowledgeSlice(seq, '3rd Year MBBS', 'Pharmacology', pharmRaw),
      'Forensic Medicine': [
        ...compileTuplesList(seq, '3rd Year MBBS', 'Forensic Medicine', Y3_FORENSIC_EXTRA_COHORTS),
        ...compileKnowledgeSlice(seq, '3rd Year MBBS', 'Forensic Medicine', forensicRaw),
      ],
      'Community Medicine': [
        ...compileTuplesList(seq, '3rd Year MBBS', 'Community Medicine', Y3_COMMUNITY_EXTRA_COHORTS),
        ...compileKnowledgeSlice(seq, '3rd Year MBBS', 'Community Medicine', communityRaw),
      ],
    },
    '4th Year MBBS': {
      'General Medicine': [
        ...compileTuplesList(seq, '4th Year MBBS', 'General Medicine', medCohY4),
        ...compileKnowledgeSlice(seq, '4th Year MBBS', 'General Medicine', medY4Raw),
      ],
      'General Surgery': [
        ...compileTuplesList(seq, '4th Year MBBS', 'General Surgery', [
          ...surgCohY4,
          ...Y4_SURG_SURPLUS2_COHORTS,
        ]),
        ...compileKnowledgeSlice(seq, '4th Year MBBS', 'General Surgery', surgY4Raw),
      ],
      'Obstetrics and Gynaecology': [
        ...compileTuplesList(seq, '4th Year MBBS', 'Obstetrics and Gynaecology', obgCohY4),
        ...compileKnowledgeSlice(seq, '4th Year MBBS', 'Obstetrics and Gynaecology', obgY4Raw),
      ],
      ENT: [
        ...compileTuplesList(seq, '4th Year MBBS', 'ENT', [...entCohY4, ...Y4_ENT_SURPLUS2_COHORTS]),
        ...compileKnowledgeSlice(seq, '4th Year MBBS', 'ENT', entY4Raw),
      ],
      Ophthalmology: [
        ...compileTuplesList(seq, '4th Year MBBS', 'Ophthalmology', [
          ...ophthCohY4,
          ...Y4_OPHTH_SURPLUS2_COHORTS,
        ]),
        ...compileKnowledgeSlice(seq, '4th Year MBBS', 'Ophthalmology', ophthY4Raw),
      ],
    },
    'Final Year MBBS': {
      'General Medicine': [
        ...compileTuplesList(seq, 'Final Year MBBS', 'General Medicine', medCohY5),
        ...compileKnowledgeSlice(seq, 'Final Year MBBS', 'General Medicine', medY5Raw),
      ],
      'General Surgery': [
        ...compileTuplesList(seq, 'Final Year MBBS', 'General Surgery', surgCohY5),
        ...compileKnowledgeSlice(seq, 'Final Year MBBS', 'General Surgery', surgY5Raw),
      ],
      'Obstetrics and Gynaecology': [
        ...compileTuplesList(seq, 'Final Year MBBS', 'Obstetrics and Gynaecology', obgCohY5),
        ...compileKnowledgeSlice(seq, 'Final Year MBBS', 'Obstetrics and Gynaecology', obgY5Raw),
      ],
      Paediatrics: [
        ...compileTuplesList(seq, 'Final Year MBBS', 'Paediatrics', PAEDS_EXTRA_COHORTS),
        ...compileKnowledgeSlice(seq, 'Final Year MBBS', 'Paediatrics', kb.Paediatrics || []),
      ],
      ENT: [
        ...compileTuplesList(seq, 'Final Year MBBS', 'ENT', entCohY5),
        ...compileKnowledgeSlice(seq, 'Final Year MBBS', 'ENT', entY5Raw),
      ],
      Ophthalmology: [
        ...compileTuplesList(seq, 'Final Year MBBS', 'Ophthalmology', ophthCohY5),
        ...compileKnowledgeSlice(seq, 'Final Year MBBS', 'Ophthalmology', ophthY5Raw),
      ],
      'Allied Clinical': [
        ...compileTuplesList(seq, 'Final Year MBBS', 'Allied Clinical', [
          ...ALLIED_CLINICAL_COHORTS,
          ...ALLIED_SURPLUS_COHORTS,
        ]),
        ...compileKnowledgeSlice(seq, 'Final Year MBBS', 'Allied Clinical', kb['Behavioural Sciences'] || []),
      ],
    },
  };

  // Deduplicate each subject bucket and stamp global uniqueness across all pools
  const globalExact = new Set<string>();
  const dedupedByYear = {} as Record<MbbsYearKey, Record<string, MbbsMcqDraft[]>>;

  for (const [yr, subjMap] of Object.entries(rawByYear) as Array<[MbbsYearKey, Record<string, MbbsMcqDraft[]>]>) {
    dedupedByYear[yr] = {};
    for (const [subj, list] of Object.entries(subjMap)) {
      const clean = deduplicateMbbsMcqList(list).filter((m) => {
        const key = m.question.trim().toLowerCase();
        if (globalExact.has(key)) return false;
        globalExact.add(key);
        return true;
      });
      dedupedByYear[yr][subj] = clean;
    }
  }

  cachedPool = dedupedByYear;
  return cachedPool;
}

export async function compileMbbs10kMcqsByYearAsync(): Promise<
  Record<MbbsYearKey, Record<string, MbbsMcqDraft[]>>
> {
  if (cachedPool) return cachedPool;

  const yieldTick = () => new Promise<void>((resolve) => setTimeout(resolve, 4));
  const kb = compileFcps1KnowledgeBySubject();
  await yieldTick();
  const seq = new MbbsMcqSeq();

  const [anatY1Raw, anatY2Raw] = splitKnowledgeDisjoint(kb.Anatomy || [], (it) =>
    /(upper limb|lower limb|thorax|embryology|histology)/i.test(it.topic)
  );
  const [physY1Raw, physY2Raw] = splitKnowledgeDisjoint(kb.Physiology || [], (it) =>
    /(cell membrane|nerve|muscle|blood|hematology|immun|cardio|respir|autonomic)/i.test(it.topic)
  );
  const [biochemY2Raw, biochemY1Raw] = splitKnowledgeDisjoint(kb.Biochemistry || [], (it) =>
    /(molecular|genetic|porphyrin|heme|amino acid|urea|nucleotide|signaling|signal|trafficking|xenobiotic|integration|neurotransmitter|immuno|membrane)/i.test(
      it.topic
    )
  );

  const pathRaw = [...(kb.Pathology || []), ...(kb.Microbiology || [])];
  const pharmRaw = kb.Pharmacology || [];
  const forensicRaw = kb['Forensic Medicine'] || [];
  const communityRaw = kb['Community Medicine'] || [];

  const [medY4Raw, medY5Raw] = splitKnowledgeDisjoint(kb.Medicine || [], (it, idx) =>
    idx % 2 === 0
      ? !/(toxicology|critical care|emergency)/i.test(it.topic)
      : /(gastroenterology|nephrology|pulmonology)/i.test(it.topic) && idx % 3 === 0
  );
  const [surgY4Raw, surgY5Raw] = splitKnowledgeDisjoint(kb.Surgery || [], (it, idx) =>
    idx % 2 === 0
      ? !/(atls|trauma|neurosurgery|pediatric surgery)/i.test(it.topic)
      : /(hernia|breast|endocrine|perioperative)/i.test(it.topic) && idx % 3 === 0
  );
  const [obgY4Raw, obgY5Raw] = splitKnowledgeDisjoint(
    kb['Obstetrics & Gynaecology'] || [],
    (_it, idx) => idx % 2 === 0
  );

  const [entY5Raw, entY4Raw] = splitKnowledgeDisjoint(kb.ENT || [], (_it, idx) => idx % 6 === 0);
  const [ophthY5Raw, ophthY4Raw] = splitKnowledgeDisjoint(
    kb.Ophthalmology || [],
    (_it, idx) => idx % 5 === 0
  );

  const [medCohY4, medCohY5] = splitAlternating([...GEN_MED_EXTRA_COHORTS, ...GEN_MED_SURPLUS_COHORTS]);
  const [surgCohY4, surgCohY5] = splitAlternating([...GEN_SURG_EXTRA_COHORTS, ...GEN_SURG_SURPLUS_COHORTS]);
  const [obgCohY4, obgCohY5] = splitAlternating([...OBSGYN_EXTRA_COHORTS, ...OBSGYN_SURPLUS_COHORTS]);
  const [entCohY4, entCohY5] = splitAlternating([...ENT_EXTRA_COHORTS, ...ENT_SURPLUS_COHORTS]);
  const [ophthCohY4, ophthCohY5] = splitAlternating([...OPHTH_EXTRA_COHORTS, ...OPHTH_SURPLUS_COHORTS]);

  const rawByYear: Record<MbbsYearKey, Record<string, MbbsMcqDraft[]>> = {
    '1st Year MBBS': { Anatomy: [], Physiology: [], Biochemistry: [] },
    '2nd Year MBBS': { Anatomy: [], Physiology: [], Biochemistry: [] },
    '3rd Year MBBS': { Pathology: [], Pharmacology: [], 'Forensic Medicine': [], 'Community Medicine': [] },
    '4th Year MBBS': { 'General Medicine': [], 'General Surgery': [], 'Obstetrics and Gynaecology': [], ENT: [], Ophthalmology: [] },
    'Final Year MBBS': { 'General Medicine': [], 'General Surgery': [], 'Obstetrics and Gynaecology': [], Paediatrics: [], ENT: [], Ophthalmology: [], 'Allied Clinical': [] },
  };

  const builders: Array<() => void> = [
    () => {
      rawByYear['1st Year MBBS'].Anatomy = [
        ...compileTuplesList(seq, '1st Year MBBS', 'Anatomy', [...Y1_ANATOMY_COHORTS, ...Y1_ANATOMY_EXTRA_COHORTS]),
        ...compileKnowledgeSlice(seq, '1st Year MBBS', 'Anatomy', anatY1Raw),
      ];
    },
    () => {
      rawByYear['1st Year MBBS'].Physiology = [
        ...compileTuplesList(seq, '1st Year MBBS', 'Physiology', [...Y1_PHYSIOLOGY_COHORTS, ...Y1_PHYSIOLOGY_EXTRA_COHORTS, ...Y1_PHYSIOLOGY_SURPLUS_COHORTS]),
        ...compileKnowledgeSlice(seq, '1st Year MBBS', 'Physiology', physY1Raw),
      ];
    },
    () => {
      rawByYear['1st Year MBBS'].Biochemistry = [
        ...compileTuplesList(seq, '1st Year MBBS', 'Biochemistry', [...Y1_BIOCHEMISTRY_COHORTS, ...Y1_BIOCHEMISTRY_EXTRA_COHORTS, ...Y1_BIOCHEMISTRY_SURPLUS2_COHORTS]),
        ...compileKnowledgeSlice(seq, '1st Year MBBS', 'Biochemistry', biochemY1Raw),
      ];
    },
    () => {
      rawByYear['2nd Year MBBS'].Anatomy = [
        ...compileTuplesList(seq, '2nd Year MBBS', 'Anatomy', [...Y2_ANATOMY_COHORTS, ...Y2_ANATOMY_SURPLUS_COHORTS]),
        ...compileKnowledgeSlice(seq, '2nd Year MBBS', 'Anatomy', anatY2Raw),
      ];
    },
    () => {
      rawByYear['2nd Year MBBS'].Physiology = [
        ...compileTuplesList(seq, '2nd Year MBBS', 'Physiology', [...Y2_PHYSIOLOGY_COHORTS, ...Y2_PHYSIOLOGY_EXTRA_COHORTS, ...Y2_PHYSIOLOGY_SURPLUS_COHORTS, ...Y2_PHYSIOLOGY_SURPLUS2_COHORTS]),
        ...compileKnowledgeSlice(seq, '2nd Year MBBS', 'Physiology', physY2Raw),
      ];
    },
    () => {
      rawByYear['2nd Year MBBS'].Biochemistry = [
        ...compileTuplesList(seq, '2nd Year MBBS', 'Biochemistry', [...Y2_BIOCHEMISTRY_COHORTS, ...Y2_BIOCHEMISTRY_EXTRA_COHORTS, ...Y2_BIOCHEMISTRY_SURPLUS_COHORTS, ...Y2_BIOCHEMISTRY_SURPLUS2_COHORTS]),
        ...compileKnowledgeSlice(seq, '2nd Year MBBS', 'Biochemistry', biochemY2Raw),
      ];
    },
    () => {
      rawByYear['3rd Year MBBS'].Pathology = compileKnowledgeSlice(seq, '3rd Year MBBS', 'Pathology', pathRaw);
      rawByYear['3rd Year MBBS'].Pharmacology = compileKnowledgeSlice(seq, '3rd Year MBBS', 'Pharmacology', pharmRaw);
    },
    () => {
      rawByYear['3rd Year MBBS']['Forensic Medicine'] = [
        ...compileTuplesList(seq, '3rd Year MBBS', 'Forensic Medicine', Y3_FORENSIC_EXTRA_COHORTS),
        ...compileKnowledgeSlice(seq, '3rd Year MBBS', 'Forensic Medicine', forensicRaw),
      ];
      rawByYear['3rd Year MBBS']['Community Medicine'] = [
        ...compileTuplesList(seq, '3rd Year MBBS', 'Community Medicine', Y3_COMMUNITY_EXTRA_COHORTS),
        ...compileKnowledgeSlice(seq, '3rd Year MBBS', 'Community Medicine', communityRaw),
      ];
    },
    () => {
      rawByYear['4th Year MBBS']['General Medicine'] = [
        ...compileTuplesList(seq, '4th Year MBBS', 'General Medicine', medCohY4),
        ...compileKnowledgeSlice(seq, '4th Year MBBS', 'General Medicine', medY4Raw),
      ];
      rawByYear['4th Year MBBS']['General Surgery'] = [
        ...compileTuplesList(seq, '4th Year MBBS', 'General Surgery', [...surgCohY4, ...Y4_SURG_SURPLUS2_COHORTS]),
        ...compileKnowledgeSlice(seq, '4th Year MBBS', 'General Surgery', surgY4Raw),
      ];
    },
    () => {
      rawByYear['4th Year MBBS']['Obstetrics and Gynaecology'] = [
        ...compileTuplesList(seq, '4th Year MBBS', 'Obstetrics and Gynaecology', obgCohY4),
        ...compileKnowledgeSlice(seq, '4th Year MBBS', 'Obstetrics and Gynaecology', obgY4Raw),
      ];
      rawByYear['4th Year MBBS'].ENT = [
        ...compileTuplesList(seq, '4th Year MBBS', 'ENT', [...entCohY4, ...Y4_ENT_SURPLUS2_COHORTS]),
        ...compileKnowledgeSlice(seq, '4th Year MBBS', 'ENT', entY4Raw),
      ];
      rawByYear['4th Year MBBS'].Ophthalmology = [
        ...compileTuplesList(seq, '4th Year MBBS', 'Ophthalmology', [...ophthCohY4, ...Y4_OPHTH_SURPLUS2_COHORTS]),
        ...compileKnowledgeSlice(seq, '4th Year MBBS', 'Ophthalmology', ophthY4Raw),
      ];
    },
    () => {
      rawByYear['Final Year MBBS']['General Medicine'] = [
        ...compileTuplesList(seq, 'Final Year MBBS', 'General Medicine', medCohY5),
        ...compileKnowledgeSlice(seq, 'Final Year MBBS', 'General Medicine', medY5Raw),
      ];
      rawByYear['Final Year MBBS']['General Surgery'] = [
        ...compileTuplesList(seq, 'Final Year MBBS', 'General Surgery', surgCohY5),
        ...compileKnowledgeSlice(seq, 'Final Year MBBS', 'General Surgery', surgY5Raw),
      ];
    },
    () => {
      rawByYear['Final Year MBBS']['Obstetrics and Gynaecology'] = [
        ...compileTuplesList(seq, 'Final Year MBBS', 'Obstetrics and Gynaecology', obgCohY5),
        ...compileKnowledgeSlice(seq, 'Final Year MBBS', 'Obstetrics and Gynaecology', obgY5Raw),
      ];
      rawByYear['Final Year MBBS'].Paediatrics = [
        ...compileTuplesList(seq, 'Final Year MBBS', 'Paediatrics', PAEDS_EXTRA_COHORTS),
        ...compileKnowledgeSlice(seq, 'Final Year MBBS', 'Paediatrics', kb.Paediatrics || []),
      ];
      rawByYear['Final Year MBBS'].ENT = [
        ...compileTuplesList(seq, 'Final Year MBBS', 'ENT', entCohY5),
        ...compileKnowledgeSlice(seq, 'Final Year MBBS', 'ENT', entY5Raw),
      ];
      rawByYear['Final Year MBBS'].Ophthalmology = [
        ...compileTuplesList(seq, 'Final Year MBBS', 'Ophthalmology', ophthCohY5),
        ...compileKnowledgeSlice(seq, 'Final Year MBBS', 'Ophthalmology', ophthY5Raw),
      ];
      rawByYear['Final Year MBBS']['Allied Clinical'] = [
        ...compileTuplesList(seq, 'Final Year MBBS', 'Allied Clinical', [...ALLIED_CLINICAL_COHORTS, ...ALLIED_SURPLUS_COHORTS]),
        ...compileKnowledgeSlice(seq, 'Final Year MBBS', 'Allied Clinical', kb['Behavioural Sciences'] || []),
      ];
    },
  ];

  for (const build of builders) {
    build();
    await yieldTick();
  }

  const globalExact = new Set<string>();
  const dedupedByYear = {} as Record<MbbsYearKey, Record<string, MbbsMcqDraft[]>>;

  for (const [yr, subjMap] of Object.entries(rawByYear) as Array<[MbbsYearKey, Record<string, MbbsMcqDraft[]>]>) {
    dedupedByYear[yr] = {};
    for (const [subj, list] of Object.entries(subjMap)) {
      const deduped = await deduplicateMbbsMcqListAsync(list, 120);
      const clean = deduped.filter((m) => {
        const key = m.question.trim().toLowerCase();
        if (globalExact.has(key)) return false;
        globalExact.add(key);
        return true;
      });
      dedupedByYear[yr][subj] = clean;
      await yieldTick();
    }
  }

  cachedPool = dedupedByYear;
  return cachedPool;
}
