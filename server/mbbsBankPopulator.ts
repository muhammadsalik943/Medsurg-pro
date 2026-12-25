import {
  MBBS_10K_TARGET_TOTAL,
  MBBS_10K_YEAR_SPECS,
  type MbbsYearKey,
  isMbbsYearKey,
  normalizeMbbsSubjectForYear,
} from '../src/data/mbbs10kPlan.ts';
import type { BankSource, McqItem } from '../src/types/medical.ts';
import { isNearDuplicate, stripDemographicNoise } from '../src/utils/medicalEngine.ts';
import { compileMbbs10kMcqsByYear, compileMbbs10kMcqsByYearAsync } from './mbbsKnowledge/index.ts';
import { validateMcqRecord } from './mcqValidator.ts';
import type { QuestionBankStore } from './questionBankStore.ts';

export type McqBatchInsertResult = {
  inserted: McqItem[];
  duplicates: number;
  invalid: number;
};

export type McqBatchInsertFn = (
  batch: Array<Omit<McqItem, 'id'> & { id?: string }>,
  source: BankSource
) => McqBatchInsertResult;

export interface PopulateMbbsOptions {
  batchSize?: number;
  maxRetries?: number;
  insertBatchFn?: McqBatchInsertFn;
}

export interface PopulateMbbsReport {
  legacyPublished: number;
  beforePublished: number;
  afterPublished: number;
  inserted: number;
  duplicates: number;
  invalid: number;
  batchesProcessed: number;
  retriesUsed: number;
  targetTotal: number;
  remaining: number;
  verifiedByYear: Array<{
    year: MbbsYearKey;
    target: number;
    published: number;
    bySubject: Array<{ subject: string; target: number; published: number }>;
  }>;
}

function clampBatchSize(size?: number): number {
  const numeric = Number(size) || 400;
  return Math.min(500, Math.max(250, Math.floor(numeric)));
}

export function selectCuratedMbbsItemsForDeficits(
  store: QuestionBankStore
): Array<Omit<McqItem, 'id'> & { id?: string }> {
  const stats = store.getMbbs10kStats();
  if (stats.remaining === 0) return [];

  const existingIds = new Set<string>();
  const existingExactFp = new Set<string>();
  const existingYearSubjRecent = new Map<string, string[]>();

  for (const m of store.getMbbsDedupeSnapshot()) {
    existingIds.add(m.id);
    const fp = m.fingerprint || stripDemographicNoise(m.question || '');
    if (fp) existingExactFp.add(fp);
    if (isMbbsYearKey(m.academicLevel) && m.question) {
      const normSubj = normalizeMbbsSubjectForYear(m.academicLevel, m.subject, m.specialty);
      const key = `${m.academicLevel}::${normSubj}`;
      let bucket = existingYearSubjRecent.get(key);
      if (!bucket) {
        bucket = [];
        existingYearSubjRecent.set(key, bucket);
      }
      if (bucket.length < 100) {
        bucket.push(m.question);
      }
    }
  }

  const compiledPools = compileMbbs10kMcqsByYear();
  const selected: Array<Omit<McqItem, 'id'> & { id?: string }> = [];

  for (const yearStat of stats.byYear) {
    if (yearStat.remaining <= 0 || !isMbbsYearKey(yearStat.year)) continue;
    let yearRemainingBudget = yearStat.remaining;

    for (const subjStat of yearStat.bySubject) {
      if (subjStat.remaining <= 0 || yearRemainingBudget <= 0) continue;
      const needed = Math.min(subjStat.remaining, yearRemainingBudget);
      const pool = compiledPools[yearStat.year]?.[subjStat.subject] || [];
      const key = `${yearStat.year}::${subjStat.subject}`;

      let bucket = existingYearSubjRecent.get(key);
      if (!bucket) {
        bucket = [];
        existingYearSubjRecent.set(key, bucket);
      }

      let addedForSubj = 0;
      for (const candidate of pool) {
        if (addedForSubj >= needed) break;
        if (existingIds.has(candidate.id)) continue;

        const validation = validateMcqRecord(candidate, { requireLearningObjective: true });
        if (!validation.valid) continue;

        const fp = stripDemographicNoise(candidate.question);
        if (!fp || existingExactFp.has(fp)) continue;
        if (bucket.length > 0 && isNearDuplicate(candidate.question, bucket, 0.8)) continue;

        existingIds.add(candidate.id);
        existingExactFp.add(fp);
        if (bucket.length < 100) bucket.push(candidate.question);

        selected.push(candidate);
        addedForSubj++;
        yearRemainingBudget--;
      }
    }
  }

  return selected;
}

export async function selectCuratedMbbsItemsForDeficitsAsync(
  store: QuestionBankStore
): Promise<Array<Omit<McqItem, 'id'> & { id?: string }>> {
  const stats = store.getMbbs10kStats();
  if (stats.remaining === 0) return [];

  const yieldTick = () => new Promise<void>((resolve) => setTimeout(resolve, 4));
  const existingIds = new Set<string>();
  const existingExactFp = new Set<string>();
  const existingYearSubjRecent = new Map<string, string[]>();

  const snapshot = store.getMbbsDedupeSnapshot();
  for (let i = 0; i < snapshot.length; i++) {
    const m = snapshot[i];
    existingIds.add(m.id);
    const fp = m.fingerprint || stripDemographicNoise(m.question || '');
    if (fp) existingExactFp.add(fp);
    if (isMbbsYearKey(m.academicLevel) && m.question) {
      const normSubj = normalizeMbbsSubjectForYear(m.academicLevel, m.subject, m.specialty);
      const key = `${m.academicLevel}::${normSubj}`;
      let bucket = existingYearSubjRecent.get(key);
      if (!bucket) {
        bucket = [];
        existingYearSubjRecent.set(key, bucket);
      }
      if (bucket.length < 100) {
        bucket.push(m.question);
      }
    }
    if (i > 0 && i % 2000 === 0) {
      await yieldTick();
    }
  }

  await yieldTick();
  const compiledPools = await compileMbbs10kMcqsByYearAsync();
  await yieldTick();
  const selected: Array<Omit<McqItem, 'id'> & { id?: string }> = [];
  let checked = 0;

  for (const yearStat of stats.byYear) {
    if (yearStat.remaining <= 0 || !isMbbsYearKey(yearStat.year)) continue;
    let yearRemainingBudget = yearStat.remaining;

    for (const subjStat of yearStat.bySubject) {
      if (subjStat.remaining <= 0 || yearRemainingBudget <= 0) continue;
      const needed = Math.min(subjStat.remaining, yearRemainingBudget);
      const pool = compiledPools[yearStat.year]?.[subjStat.subject] || [];
      const key = `${yearStat.year}::${subjStat.subject}`;

      let bucket = existingYearSubjRecent.get(key);
      if (!bucket) {
        bucket = [];
        existingYearSubjRecent.set(key, bucket);
      }

      let addedForSubj = 0;
      for (const candidate of pool) {
        checked++;
        if (checked % 150 === 0) {
          await yieldTick();
        }
        if (addedForSubj >= needed) break;
        if (existingIds.has(candidate.id)) continue;

        const validation = validateMcqRecord(candidate, { requireLearningObjective: true });
        if (!validation.valid) continue;

        const fp = stripDemographicNoise(candidate.question);
        if (!fp || existingExactFp.has(fp)) continue;
        if (bucket.length > 0 && isNearDuplicate(candidate.question, bucket, 0.8)) continue;

        existingIds.add(candidate.id);
        existingExactFp.add(fp);
        if (bucket.length < 100) bucket.push(candidate.question);

        selected.push(candidate);
        addedForSubj++;
        yearRemainingBudget--;
      }
    }
  }

  return selected;
}

export async function populateMbbsMcqBank(
  store: QuestionBankStore,
  options: PopulateMbbsOptions = {}
): Promise<PopulateMbbsReport> {
  const batchSize = clampBatchSize(options.batchSize);
  const maxRetries = Math.max(0, Number(options.maxRetries ?? 3));
  const insertBatchFn: McqBatchInsertFn =
    options.insertBatchFn ||
    ((batch, source) => store.addMcqBatch(batch, source, { requireLearningObjective: true }));

  const legacyPublished = store.publishLegacyMbbsMcqs();
  const initialStats = store.getMbbs10kStats();
  const beforePublished = initialStats.publishedTotal;

  if (initialStats.remaining === 0) {
    store.updateMbbsAutoGenState({
      enabled: true,
      running: false,
      activeSection: 'Completed (10,000)',
      lastError: undefined,
      targetTotal: MBBS_10K_TARGET_TOTAL,
    });
    return {
      legacyPublished,
      beforePublished,
      afterPublished: initialStats.publishedTotal,
      inserted: 0,
      duplicates: 0,
      invalid: 0,
      batchesProcessed: 0,
      retriesUsed: 0,
      targetTotal: MBBS_10K_TARGET_TOTAL,
      remaining: 0,
      verifiedByYear: initialStats.byYear.map((y) => ({
        year: y.year as MbbsYearKey,
        target: y.target,
        published: y.published,
        bySubject: y.bySubject.map((s) => ({
          subject: s.subject,
          target: s.target,
          published: s.published,
        })),
      })),
    };
  }

  const queue = await selectCuratedMbbsItemsForDeficitsAsync(store);
  let totalInserted = 0;
  let totalDuplicates = 0;
  let totalInvalid = 0;
  let batchesProcessed = 0;
  let retriesUsed = 0;

  store.updateMbbsAutoGenState({
    enabled: true,
    running: true,
    activeSection: queue[0]?.academicLevel || '1st Year MBBS',
    lastRunAt: new Date().toISOString(),
    lastError: undefined,
    targetTotal: MBBS_10K_TARGET_TOTAL,
  });

  for (let offset = 0; offset < queue.length; offset += batchSize) {
    const batch = queue.slice(offset, offset + batchSize);
    const activeYear = batch[0]?.academicLevel || MBBS_10K_YEAR_SPECS[0].year;

    let batchDone = false;
    let attempt = 0;
    let lastBatchErr: Error | null = null;

    while (!batchDone && attempt <= maxRetries) {
      try {
        const preCount = store.getMbbs10kStats().publishedTotal;
        const res = insertBatchFn(batch, 'curated');
        const postCount = store.getMbbs10kStats().publishedTotal;
        const delta = postCount - preCount;

        if (delta !== res.inserted.length) {
          throw new Error(
            `MBBS batch persistence mismatch for ${activeYear}: expected +${res.inserted.length}, observed +${delta}`
          );
        }

        totalInserted += res.inserted.length;
        totalDuplicates += res.duplicates;
        totalInvalid += res.invalid;
        batchesProcessed++;
        batchDone = true;

        const prevState = store.getMbbsAutoGenState();
        store.updateMbbsAutoGenState({
          running: true,
          activeSection: activeYear,
          lastRunAt: new Date().toISOString(),
          lastError: undefined,
          batchesCompleted: prevState.batchesCompleted + 1,
          insertedCount: prevState.insertedCount + res.inserted.length,
          targetTotal: MBBS_10K_TARGET_TOTAL,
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
      store.updateMbbsAutoGenState({
        running: false,
        activeSection: activeYear,
        lastError: lastBatchErr.message,
      });
      throw lastBatchErr;
    }

    if (batchesProcessed > 0 && batchesProcessed % 10 === 0) {
      store.checkpoint('TRUNCATE');
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 16));
  }

  store.checkpoint('TRUNCATE');
  const finalStats = store.getMbbs10kStats();
  store.updateMbbsAutoGenState({
    enabled: true,
    running: false,
    activeSection:
      finalStats.remaining === 0 ? 'Completed (10,000)' : finalStats.autoGenState.activeSection,
    lastRunAt: new Date().toISOString(),
    lastError: undefined,
    targetTotal: MBBS_10K_TARGET_TOTAL,
  });

  return {
    legacyPublished,
    beforePublished,
    afterPublished: finalStats.publishedTotal,
    inserted: totalInserted,
    duplicates: totalDuplicates,
    invalid: totalInvalid,
    batchesProcessed,
    retriesUsed,
    targetTotal: MBBS_10K_TARGET_TOTAL,
    remaining: finalStats.remaining,
    verifiedByYear: finalStats.byYear.map((y) => ({
      year: y.year as MbbsYearKey,
      target: y.target,
      published: y.published,
      bySubject: y.bySubject.map((s) => ({
        subject: s.subject,
        target: s.target,
        published: s.published,
      })),
    })),
  };
}

let activeMbbsPopulatePromise: Promise<PopulateMbbsReport> | null = null;

export async function ensureMbbsMcqBankPopulated(
  store: QuestionBankStore,
  options: PopulateMbbsOptions = {}
): Promise<PopulateMbbsReport> {
  if (!activeMbbsPopulatePromise) {
    activeMbbsPopulatePromise = populateMbbsMcqBank(store, options).finally(() => {
      activeMbbsPopulatePromise = null;
    });
  }
  return activeMbbsPopulatePromise;
}
