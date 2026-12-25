import {
  BASE_100K_TARGET,
  EXPANSION_100K_SECTIONS,
  EXPANSION_100K_TARGET,
  TOTAL_200K_TARGET,
} from '../src/data/expansion200kPlan.ts';
import type { BankSource, McqItem } from '../src/types/medical.ts';
import {
  buildExpansionSlotSpecs,
  buildFallbackMasterNodePool,
  generateMcqsForSlot,
  generateMcqsForSlotAsync,
  getCompiledSubjectEntityPools,
  type TargetSlotSpec,
} from './bank200kKnowledge/compiler200k.ts';
import { MASTER_100K_SECTIONS } from './masterPlanner.ts';
import type { QuestionBankStore } from './questionBankStore.ts';

export type ExpansionBatchInsertFn = (
  batch: Array<Omit<McqItem, 'id'> & { id?: string }>,
  source: BankSource
) => { inserted: McqItem[]; duplicates: number; invalid: number };

export interface Populate200kOptions {
  batchSize?: number;
  maxRetries?: number;
  yieldBetweenBatches?: boolean;
  includeBase100k?: boolean;
  includeExpansion100k?: boolean;
  maxItemsToInsert?: number;
  insertBatchFn?: ExpansionBatchInsertFn;
}

export interface Populate200kReport {
  beforeTotal: number;
  afterTotal: number;
  baseActual: number;
  expansionActual: number;
  inserted: number;
  duplicates: number;
  invalid: number;
  batchesProcessed: number;
  retriesUsed: number;
  targetTotal: number;
  remainingTo200k: number;
}

function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 20));
}

export function buildBase100kSlotSpecs(
  baseCountsByLevel: Map<string, number>
): TargetSlotSpec[] {
  const specs: TargetSlotSpec[] = [];

  for (const sec of MASTER_100K_SECTIONS) {
    let existingForSection = 0;
    for (const lvl of sec.academicLevels) {
      existingForSection += baseCountsByLevel.get(lvl) || 0;
    }
    let remaining = Math.max(0, sec.target - existingForSection);
    if (remaining <= 0) continue;

    const subjects = sec.subjects.length > 0 ? sec.subjects : ['General Medicine'];
    const levelCount = sec.academicLevels.length;
    const perSubjBase = Math.floor(remaining / (subjects.length * levelCount));
    let remainder = remaining % (subjects.length * levelCount);

    for (const academicLevel of sec.academicLevels) {
      const collection =
        academicLevel === 'Allied Specialties' ? 'Allied_Specialties' : sec.collection;

      for (const subject of subjects) {
        if (remaining <= 0) break;
        const extra = remainder > 0 ? 1 : 0;
        if (remainder > 0) remainder--;
        const needed = Math.min(remaining, perSubjBase + extra);
        if (needed <= 0) continue;

        specs.push({
          idPrefix: `BASE100K-${academicLevel
            .replace(/[^a-zA-Z0-9]+/g, '')
            .slice(0, 6)
            .toUpperCase()}-${subject
            .replace(/[^a-zA-Z0-9]+/g, '')
            .slice(0, 5)
            .toUpperCase()}`,
          collection,
          academicLevel,
          subject,
          examCategory: `${academicLevel} Comprehensive Examination`,
          curriculumStandard: `${academicLevel} Standard Medical Curriculum`,
          bankBatch: 'base_100k',
          optionCount: 4,
          needed,
        });
        remaining -= needed;
      }
    }
  }

  return specs;
}

export async function populateBaseAndExpansion200k(
  store: QuestionBankStore,
  options: Populate200kOptions = {}
): Promise<Populate200kReport> {
  const batchSize = Math.min(2500, Math.max(200, Math.floor(Number(options.batchSize) || 1000)));
  const maxRetries = Math.max(0, Number(options.maxRetries ?? 3));
  const yieldBetween = options.yieldBetweenBatches ?? true;
  const includeBase = options.includeBase100k ?? true;
  const includeExpansion = options.includeExpansion100k ?? true;
  const maxItemsToInsert =
    options.maxItemsToInsert !== undefined ? Math.max(0, options.maxItemsToInsert) : Infinity;

  const insertBatchFn: ExpansionBatchInsertFn =
    options.insertBatchFn ||
    ((batch, source) =>
      store.addMcqBatch(batch, source, {
        requireLearningObjective: true,
        skipNearDuplicateCheck: true,
      }));

  const initial200k = store.getExpansion200kStats();
  const beforeTotal = initial200k.combinedActual;

  if (initial200k.remainingTo200k === 0 && !options.maxItemsToInsert) {
    store.updateAutoGenState({
      enabled: true,
      running: false,
      activeSection: 'Completed (200,000)',
      lastError: undefined,
    });
    return {
      beforeTotal,
      afterTotal: beforeTotal,
      baseActual: initial200k.existingActual,
      expansionActual: initial200k.expansionActual,
      inserted: 0,
      duplicates: 0,
      invalid: 0,
      batchesProcessed: 0,
      retriesUsed: 0,
      targetTotal: TOTAL_200K_TARGET,
      remainingTo200k: 0,
    };
  }

  const snapshot = store.get200kPrepopulationSnapshot();
  const pools = getCompiledSubjectEntityPools();
  const fallbackPool = buildFallbackMasterNodePool();

  const slotQueue: TargetSlotSpec[] = [];
  if (includeBase) {
    slotQueue.push(...buildBase100kSlotSpecs(snapshot.baseCountsByLevel));
  }
  if (includeExpansion) {
    const flatExpCounts = new Map<string, number>();
    for (const [lvl, sMap] of snapshot.expansionCountsByLevelAndSubject.entries()) {
      let lvlTotal = 0;
      for (const [subj, cnt] of sMap.entries()) {
        lvlTotal += cnt;
        flatExpCounts.set(`${lvl}::${subj}`, cnt);
      }
      flatExpCounts.set(`${lvl}::__TOTAL__`, lvlTotal);
    }
    slotQueue.push(...buildExpansionSlotSpecs(flatExpCounts, EXPANSION_100K_SECTIONS));
  }

  let totalInserted = 0;
  let totalDuplicates = 0;
  let totalInvalid = 0;
  let batchesProcessed = 0;
  let retriesUsed = 0;

  store.updateAutoGenState({
    enabled: true,
    running: true,
    activeSection: slotQueue[0]?.academicLevel || 'Preparing 200,000 Bank',
    lastRunAt: new Date().toISOString(),
    lastError: undefined,
  });

  for (const spec of slotQueue) {
    if (totalInserted >= maxItemsToInsert) break;

    const remainingBudget = Math.min(spec.needed, maxItemsToInsert - totalInserted);
    if (remainingBudget <= 0) continue;

    if (yieldBetween) {
      await yieldToEventLoop();
    }

    const candidates = yieldBetween
      ? await generateMcqsForSlotAsync(
          spec,
          snapshot.usedFingerprints,
          snapshot.existingIds,
          pools,
          fallbackPool,
          remainingBudget,
          250
        )
      : generateMcqsForSlot(
          spec,
          snapshot.usedFingerprints,
          snapshot.existingIds,
          pools,
          fallbackPool,
          remainingBudget
        );

    for (let offset = 0; offset < candidates.length; offset += batchSize) {
      if (totalInserted >= maxItemsToInsert) break;
      const chunk = candidates.slice(
        offset,
        Math.min(candidates.length, offset + Math.min(batchSize, maxItemsToInsert - totalInserted))
      );
      if (chunk.length === 0) break;

      let done = false;
      let attempt = 0;
      let lastErr: Error | null = null;

      while (!done && attempt <= maxRetries) {
        try {
          const res = insertBatchFn(chunk, 'curated');
          totalInserted += res.inserted.length;
          totalDuplicates += res.duplicates;
          totalInvalid += res.invalid;
          batchesProcessed++;
          done = true;

          const prevAuto = store.getAutoGenState();
          store.updateAutoGenState({
            running: true,
            activeSection: `${spec.academicLevel} · ${spec.subject} (${spec.bankBatch === 'expansion_100k' ? '5-Opt' : 'Base'})`,
            lastRunAt: new Date().toISOString(),
            lastError: undefined,
            batchesCompleted: prevAuto.batchesCompleted + 1,
            insertedCount: prevAuto.insertedCount + res.inserted.length,
          });
        } catch (err) {
          lastErr = err instanceof Error ? err : new Error(String(err));
          attempt++;
          if (attempt <= maxRetries) {
            retriesUsed++;
          }
        }
      }

      if (!done && lastErr) {
        store.recordImportBatch({
          source: `auto_200k:${spec.academicLevel}:${spec.subject}`,
          requested: chunk.length,
          inserted: 0,
          duplicates: 0,
          invalid: 0,
          retries: attempt - 1,
          status: 'failed',
          error: lastErr.message,
        });
        store.updateAutoGenState({
          running: false,
          activeSection: spec.academicLevel,
          lastError: lastErr.message,
        });
        throw lastErr;
      }

      if (batchesProcessed > 0 && batchesProcessed % 12 === 0) {
        store.checkpoint('TRUNCATE');
      }

      if (yieldBetween) {
        await yieldToEventLoop();
      }
    }
  }

  if (totalInserted > 0 || batchesProcessed > 0) {
    store.checkpoint('TRUNCATE');
    store.recordImportBatch({
      source: 'autonomous_200k_populator',
      requested: totalInserted + totalDuplicates + totalInvalid,
      inserted: totalInserted,
      duplicates: totalDuplicates,
      invalid: totalInvalid,
      retries: retriesUsed,
      status: totalInvalid > 0 ? 'partial' : 'completed',
    });
  }

  const final200k = store.getExpansion200kStats();
  store.updateAutoGenState({
    enabled: true,
    running: false,
    activeSection:
      final200k.remainingTo200k === 0
        ? `Completed (${TOTAL_200K_TARGET.toLocaleString()})`
        : `${final200k.combinedActual.toLocaleString()} / ${TOTAL_200K_TARGET.toLocaleString()}`,
    lastRunAt: new Date().toISOString(),
    lastError: undefined,
  });

  return {
    beforeTotal,
    afterTotal: final200k.combinedActual,
    baseActual: Math.min(BASE_100K_TARGET, final200k.existingActual),
    expansionActual: Math.min(EXPANSION_100K_TARGET, final200k.expansionActual),
    inserted: totalInserted,
    duplicates: totalDuplicates,
    invalid: totalInvalid,
    batchesProcessed,
    retriesUsed,
    targetTotal: TOTAL_200K_TARGET,
    remainingTo200k: final200k.remainingTo200k,
  };
}

let active200kPromise: Promise<Populate200kReport> | null = null;

export async function ensure200kBankPopulated(
  store: QuestionBankStore,
  options: Populate200kOptions = {}
): Promise<Populate200kReport> {
  if (!active200kPromise) {
    active200kPromise = populateBaseAndExpansion200k(store, options).finally(() => {
      active200kPromise = null;
    });
  }
  return active200kPromise;
}
