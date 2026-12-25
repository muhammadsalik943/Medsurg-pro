import {
  FCPS1_ONELINER_SUBJECTS,
  FCPS1_ONELINER_TARGET_TOTAL,
  normalizeFcps1OneLinerSubject,
} from '../src/data/fcps1OneLinerPlan.ts';
import type { BankSource, OneLinerItem } from '../src/types/medical.ts';
import { isNearDuplicate, stripDemographicNoise } from '../src/utils/medicalEngine.ts';
import { compileFcps1KnowledgeBySubject } from './fcps1Knowledge/index.ts';
import { validateFcps1OneLinerRecord } from './fcps1OneLinerValidator.ts';
import type { QuestionBankStore } from './questionBankStore.ts';

export type BatchInsertResult = {
  inserted: OneLinerItem[];
  duplicates: number;
  invalid: number;
};

export type BatchInsertFn = (
  batch: Array<Omit<OneLinerItem, 'id'> & { id?: string }>,
  source: BankSource
) => BatchInsertResult;

export interface PopulateFcps1Options {
  batchSize?: number;
  maxRetries?: number;
  insertBatchFn?: BatchInsertFn;
}

export interface PopulateFcps1Report {
  beforePublished: number;
  afterPublished: number;
  inserted: number;
  duplicates: number;
  invalid: number;
  batchesProcessed: number;
  retriesUsed: number;
  targetTotal: number;
  remaining: number;
  verifiedBySubject: Array<{ subject: string; target: number; published: number }>;
}

function clampBatchSize(size?: number): number {
  const numeric = Number(size) || 400;
  return Math.min(500, Math.max(250, Math.floor(numeric)));
}

export function selectCuratedFcps1ItemsForDeficits(
  store: QuestionBankStore
): Array<Omit<OneLinerItem, 'id'> & { id?: string }> {
  const stats = store.getFcps1OneLinerStats();
  const deficitBySubject = new Map<string, number>();
  for (const row of stats.bySubject) {
    if (row.remaining > 0) {
      deficitBySubject.set(row.subject, row.remaining);
    }
  }

  if (deficitBySubject.size === 0) return [];

  const existingIds = new Set<string>();
  const existingExactFp = new Set<string>();
  const existingSubjectRecent = new Map<string, string[]>();

  for (const item of store.getOneLiners(false)) {
    if (item.collection !== 'FCPS1_OneLiners' && item.academicLevel !== 'FCPS Part 1') continue;
    existingIds.add(item.id);
    const core = item.question ? `${item.question} ${item.answer || ''}` : item.fact || '';
    const fp = stripDemographicNoise(core);
    const qFp = item.question ? stripDemographicNoise(item.question) : '';
    if (fp) existingExactFp.add(fp);
    if (qFp) existingExactFp.add(qFp);
    const subj = normalizeFcps1OneLinerSubject(item.subject, item.specialty, item.topic);
    let bucket = existingSubjectRecent.get(subj);
    if (!bucket) {
      bucket = [];
      existingSubjectRecent.set(subj, bucket);
    }
    if (bucket.length < 350 && core.trim()) {
      bucket.push(core);
    }
  }

  const compiledBySubject = compileFcps1KnowledgeBySubject();
  const selected: Array<Omit<OneLinerItem, 'id'> & { id?: string }> = [];

  for (const spec of FCPS1_ONELINER_SUBJECTS) {
    const needed = deficitBySubject.get(spec.subject) || 0;
    if (needed <= 0) continue;

    const pool = compiledBySubject[spec.subject] || [];
    let addedForSubj = 0;

    let bucket = existingSubjectRecent.get(spec.subject);
    if (!bucket) {
      bucket = [];
      existingSubjectRecent.set(spec.subject, bucket);
    }

    for (const candidate of pool) {
      if (addedForSubj >= needed) break;
      if (existingIds.has(candidate.id)) continue;

      const validation = validateFcps1OneLinerRecord(candidate);
      if (!validation.valid) continue;

      const core = candidate.question
        ? `${candidate.question} ${candidate.answer || ''}`
        : candidate.fact || '';
      const fp = stripDemographicNoise(core);
      const qFp = candidate.question ? stripDemographicNoise(candidate.question) : '';
      if (!fp || existingExactFp.has(fp) || (qFp && existingExactFp.has(qFp))) continue;
      if (bucket.length > 0 && isNearDuplicate(core, bucket, 0.78)) continue;

      existingIds.add(candidate.id);
      existingExactFp.add(fp);
      if (qFp) existingExactFp.add(qFp);
      if (bucket.length < 350) bucket.push(core);

      selected.push(candidate);
      addedForSubj++;
    }
  }

  return selected;
}

export async function selectCuratedFcps1ItemsForDeficitsAsync(
  store: QuestionBankStore
): Promise<Array<Omit<OneLinerItem, 'id'> & { id?: string }>> {
  const stats = store.getFcps1OneLinerStats();
  const deficitBySubject = new Map<string, number>();
  for (const row of stats.bySubject) {
    if (row.remaining > 0) {
      deficitBySubject.set(row.subject, row.remaining);
    }
  }

  if (deficitBySubject.size === 0) return [];

  const yieldTick = () => new Promise<void>((resolve) => setTimeout(resolve, 4));
  const existingIds = new Set<string>();
  const existingExactFp = new Set<string>();
  const existingSubjectRecent = new Map<string, string[]>();

  const existing = store.getOneLiners(false);
  for (let i = 0; i < existing.length; i++) {
    const item = existing[i];
    if (item.collection !== 'FCPS1_OneLiners' && item.academicLevel !== 'FCPS Part 1') continue;
    existingIds.add(item.id);
    const core = item.question ? `${item.question} ${item.answer || ''}` : item.fact || '';
    const fp = stripDemographicNoise(core);
    const qFp = item.question ? stripDemographicNoise(item.question) : '';
    if (fp) existingExactFp.add(fp);
    if (qFp) existingExactFp.add(qFp);
    const subj = normalizeFcps1OneLinerSubject(item.subject, item.specialty, item.topic);
    let bucket = existingSubjectRecent.get(subj);
    if (!bucket) {
      bucket = [];
      existingSubjectRecent.set(subj, bucket);
    }
    if (bucket.length < 350 && core.trim()) {
      bucket.push(core);
    }
    if (i > 0 && i % 2000 === 0) {
      await yieldTick();
    }
  }

  await yieldTick();
  const compiledBySubject = compileFcps1KnowledgeBySubject();
  await yieldTick();
  const selected: Array<Omit<OneLinerItem, 'id'> & { id?: string }> = [];
  let checked = 0;

  for (const spec of FCPS1_ONELINER_SUBJECTS) {
    const needed = deficitBySubject.get(spec.subject) || 0;
    if (needed <= 0) continue;

    const pool = compiledBySubject[spec.subject] || [];
    let addedForSubj = 0;

    let bucket = existingSubjectRecent.get(spec.subject);
    if (!bucket) {
      bucket = [];
      existingSubjectRecent.set(spec.subject, bucket);
    }

    for (const candidate of pool) {
      checked++;
      if (checked % 150 === 0) {
        await yieldTick();
      }
      if (addedForSubj >= needed) break;
      if (existingIds.has(candidate.id)) continue;

      const validation = validateFcps1OneLinerRecord(candidate);
      if (!validation.valid) continue;

      const core = candidate.question
        ? `${candidate.question} ${candidate.answer || ''}`
        : candidate.fact || '';
      const fp = stripDemographicNoise(core);
      const qFp = candidate.question ? stripDemographicNoise(candidate.question) : '';
      if (!fp || existingExactFp.has(fp) || (qFp && existingExactFp.has(qFp))) continue;
      if (bucket.length > 0 && isNearDuplicate(core, bucket, 0.78)) continue;

      existingIds.add(candidate.id);
      existingExactFp.add(fp);
      if (qFp) existingExactFp.add(qFp);
      if (bucket.length < 350) bucket.push(core);

      selected.push(candidate);
      addedForSubj++;
    }
  }

  return selected;
}

export async function populateFcps1OneLinerBank(
  store: QuestionBankStore,
  options: PopulateFcps1Options = {}
): Promise<PopulateFcps1Report> {
  const batchSize = clampBatchSize(options.batchSize);
  const maxRetries = Math.max(0, Number(options.maxRetries ?? 3));
  const insertBatchFn: BatchInsertFn =
    options.insertBatchFn ||
    ((batch, source) => store.addOneLinerBatch(batch, source));

  const initialStats = store.getFcps1OneLinerStats();
  const beforePublished = initialStats.published;

  if (initialStats.remaining === 0) {
    store.updateFcps1OneLinerAutoGenState({
      enabled: true,
      running: false,
      activeSection: 'Completed (10,000)',
      lastError: undefined,
      targetTotal: FCPS1_ONELINER_TARGET_TOTAL,
    });
    return {
      beforePublished,
      afterPublished: initialStats.published,
      inserted: 0,
      duplicates: 0,
      invalid: 0,
      batchesProcessed: 0,
      retriesUsed: 0,
      targetTotal: FCPS1_ONELINER_TARGET_TOTAL,
      remaining: 0,
      verifiedBySubject: initialStats.bySubject.map((s) => ({
        subject: s.subject,
        target: s.target,
        published: s.published,
      })),
    };
  }

  const queue = await selectCuratedFcps1ItemsForDeficitsAsync(store);
  let totalInserted = 0;
  let totalDuplicates = 0;
  let totalInvalid = 0;
  let batchesProcessed = 0;
  let retriesUsed = 0;

  store.updateFcps1OneLinerAutoGenState({
    enabled: true,
    running: true,
    activeSection: queue[0]?.subject || 'Anatomy',
    lastRunAt: new Date().toISOString(),
    lastError: undefined,
    targetTotal: FCPS1_ONELINER_TARGET_TOTAL,
  });

  for (let offset = 0; offset < queue.length; offset += batchSize) {
    const batch = queue.slice(offset, offset + batchSize);
    const activeSubject = batch[0]?.subject || 'Anatomy';

    let batchDone = false;
    let attempt = 0;
    let lastBatchErr: Error | null = null;

    while (!batchDone && attempt <= maxRetries) {
      try {
        const preCount = store.getFcps1OneLinerStats().published;
        const res = insertBatchFn(batch, 'curated');
        const postCount = store.getFcps1OneLinerStats().published;
        const delta = postCount - preCount;

        if (delta !== res.inserted.length) {
          throw new Error(
            `Batch persistence mismatch for ${activeSubject}: expected +${res.inserted.length}, observed +${delta}`
          );
        }

        totalInserted += res.inserted.length;
        totalDuplicates += res.duplicates;
        totalInvalid += res.invalid;
        batchesProcessed++;
        batchDone = true;

        const prevState = store.getFcps1OneLinerAutoGenState();
        store.updateFcps1OneLinerAutoGenState({
          running: true,
          activeSection: activeSubject,
          lastRunAt: new Date().toISOString(),
          lastError: undefined,
          batchesCompleted: prevState.batchesCompleted + 1,
          insertedCount: prevState.insertedCount + res.inserted.length,
          targetTotal: FCPS1_ONELINER_TARGET_TOTAL,
        });
      } catch (err) {
        lastBatchErr = err instanceof Error ? err : new Error(String(err));
        attempt++;
        if (attempt <= maxRetries) {
          retriesUsed++;
        }
      }
    }

    if (!batchDone && lastBatchErr) {
      store.updateFcps1OneLinerAutoGenState({
        running: false,
        activeSection: activeSubject,
        lastError: lastBatchErr.message,
      });
      throw lastBatchErr;
    }

    if (batchesProcessed > 0 && batchesProcessed % 10 === 0) {
      store.checkpoint('TRUNCATE');
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 12));
  }

  store.checkpoint('TRUNCATE');
  const finalStats = store.getFcps1OneLinerStats();
  store.updateFcps1OneLinerAutoGenState({
    enabled: true,
    running: false,
    activeSection: finalStats.remaining === 0 ? 'Completed (10,000)' : finalStats.autoGenState.activeSection,
    lastRunAt: new Date().toISOString(),
    lastError: undefined,
    targetTotal: FCPS1_ONELINER_TARGET_TOTAL,
  });

  return {
    beforePublished,
    afterPublished: finalStats.published,
    inserted: totalInserted,
    duplicates: totalDuplicates,
    invalid: totalInvalid,
    batchesProcessed,
    retriesUsed,
    targetTotal: FCPS1_ONELINER_TARGET_TOTAL,
    remaining: finalStats.remaining,
    verifiedBySubject: finalStats.bySubject.map((s) => ({
      subject: s.subject,
      target: s.target,
      published: s.published,
    })),
  };
}

let activePopulatePromise: Promise<PopulateFcps1Report> | null = null;

export async function ensureFcps1OneLinerBankPopulated(
  store: QuestionBankStore,
  options: PopulateFcps1Options = {}
): Promise<PopulateFcps1Report> {
  if (!activePopulatePromise) {
    activePopulatePromise = populateFcps1OneLinerBank(store, options).finally(() => {
      activePopulatePromise = null;
    });
  }
  return activePopulatePromise;
}
