import {
  FINAL_YEAR_100K_TARGET,
  validateFinalYearMcq,
} from '../src/data/finalYear100kPlan.ts';
import type {
  FinalYear100kStats,
  FinalYearImportCheckpoint,
  McqItem,
} from '../src/types/medical.ts';
import type { QuestionBankStore } from './questionBankStore.ts';

export interface FinalYearBatchInput {
  batchId?: string;
  sourceName?: string;
  defaultSubject?: string;
  batchSize?: number;
  resumeFromIndex?: number;
  items: Array<Partial<McqItem>>;
}

export interface FinalYearBatchImportReport {
  checkpoint: FinalYearImportCheckpoint;
  requested: number;
  inserted: number;
  duplicates: number;
  invalid: number;
  validationErrors: Array<{ index: number; id?: string; errors: string[] }>;
  stats: FinalYear100kStats;
  targetTotal: number;
}

/**
 * Manual, resumable batch validation & import pipeline for Final Year MBBS 100,000 MCQs.
 * Does NOT auto-generate questions or run on startup. Validated records are automatically
 * published immediately after database insertion with zero manual approval per batch.
 */
export function importFinalYearMcqBatch(
  store: QuestionBankStore,
  input: FinalYearBatchInput
): FinalYearBatchImportReport {
  const rawItems = Array.isArray(input.items) ? input.items : [];
  if (rawItems.length === 0) {
    throw new Error('Batch must contain at least 1 MCQ item.');
  }
  const chunkLimit = Math.min(2500, Math.max(1, Math.floor(Number(input.batchSize) || 1000)));
  const startIndex = Math.max(0, Math.floor(Number(input.resumeFromIndex) || 0));
  const slice = rawItems.slice(startIndex, startIndex + chunkLimit);
  if (slice.length === 0) {
    throw new Error(`No items available at resumeFromIndex=${startIndex}.`);
  }

  const existingCheckpoints = store.getFinalYearImportCheckpoints(500);
  const nextBatchNumber =
    existingCheckpoints.length > 0
      ? Math.max(...existingCheckpoints.map((c) => c.batchNumber)) + 1
      : 1;
  const nowIso = new Date().toISOString();
  const batchId =
    input.batchId?.trim() || `FY100K-B${String(nextBatchNumber).padStart(4, '0')}-${Date.now().toString(36).toUpperCase()}`;
  const sourceName = String(input.sourceName || 'manual_batch_import').slice(0, 120);

  const validRecords: Array<Omit<McqItem, 'id'> & { id?: string }> = [];
  const validationErrors: Array<{ index: number; id?: string; errors: string[] }> = [];
  let primarySubject = input.defaultSubject || 'Mixed';

  for (let i = 0; i < slice.length; i++) {
    const raw = slice[i];
    const candidate: Partial<McqItem> = {
      ...raw,
      subject: raw.subject || input.defaultSubject,
      specialty: raw.specialty || raw.subject || input.defaultSubject,
    };
    const res = validateFinalYearMcq(candidate);
    if (!res.valid || !res.canonicalSubject) {
      if (validationErrors.length < 50) {
        validationErrors.push({
          index: startIndex + i,
          id: raw.id,
          errors: res.errors,
        });
      }
      continue;
    }

    if (primarySubject === 'Mixed' && i === 0) {
      primarySubject = res.canonicalSubject;
    }

    const tags = Array.isArray(raw.tags)
      ? raw.tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 12)
      : [
          'Final Year MBBS',
          res.canonicalSubject,
          String(raw.topic || '').trim(),
          raw.category ? String(raw.category).trim() : '',
          res.difficulty,
        ].filter(Boolean);

    const opts = (raw.options || []).map((o) => String(o).trim());
    const incExp = (raw.incorrectExplanations || []).map((x) => String(x).trim());

    validRecords.push({
      id: raw.id?.trim() || undefined,
      collection: 'MBBS_MCQs',
      course: 'MBBS',
      academicLevel: 'Final Year MBBS',
      specialty: res.canonicalSubject,
      subject: res.canonicalSubject,
      chapter: raw.chapter?.trim() || String(raw.topic || '').trim(),
      topic: String(raw.topic || '').trim(),
      subtopic: raw.subtopic?.trim() || undefined,
      questionType: raw.questionType || 'Clinical Scenario',
      category: raw.category?.trim() || 'Clinical vignette-based',
      difficulty: res.difficulty,
      difficultyLevel: res.difficultyLevel,
      status: 'published', // Automatically publish every validated MCQ on import
      bankSource: 'imported',
      bankBatch: 'base_100k',
      accessTier: raw.accessTier === 'premium' ? 'premium' : 'free',
      classificationStatus: 'valid',
      question: String(raw.question || '').trim(),
      options: opts,
      correctIndex: Number(raw.correctIndex),
      explanation: String(raw.explanation || '').trim(),
      incorrectExplanations: incExp,
      learningObjective: String(raw.learningObjective || '').trim(),
      pearl: String(raw.pearl || '').trim(),
      reference: String(raw.reference || '').trim(),
      tags,
      createdAt: raw.createdAt || nowIso,
    });
  }

  let insertedCount = 0;
  let duplicateCount = 0;
  let invalidCount = slice.length - validRecords.length;

  if (validRecords.length > 0) {
    const dbRes = store.addMcqBatch(validRecords, 'imported', {
      requireLearningObjective: true,
    });
    insertedCount = dbRes.inserted.length;
    duplicateCount = dbRes.duplicates;
    invalidCount += dbRes.invalid;
    store.checkpoint('TRUNCATE');
  }

  const lastProcessedIndex = startIndex + slice.length - 1;
  const status: FinalYearImportCheckpoint['status'] =
    insertedCount === 0 && validRecords.length === 0
      ? 'failed'
      : invalidCount > 0 || duplicateCount > 0
        ? 'partial'
        : 'completed';

  const checkpoint: FinalYearImportCheckpoint = {
    batchId,
    batchNumber: nextBatchNumber,
    sourceName,
    subject: primarySubject,
    requested: slice.length,
    inserted: insertedCount,
    duplicates: duplicateCount,
    invalid: invalidCount,
    lastProcessedIndex,
    status,
    error:
      status === 'failed'
        ? validationErrors[0]?.errors[0] || 'No valid MCQs found in batch.'
        : undefined,
    createdAt: nowIso,
    updatedAt: new Date().toISOString(),
  };

  store.recordFinalYearImportCheckpoint(checkpoint);
  store.recordImportBatch({
    source: `final_year_100k:${sourceName}`,
    requested: slice.length,
    inserted: insertedCount,
    duplicates: duplicateCount,
    invalid: invalidCount,
    retries: 0,
    status,
    error: checkpoint.error,
  });

  return {
    checkpoint,
    requested: slice.length,
    inserted: insertedCount,
    duplicates: duplicateCount,
    invalid: invalidCount,
    validationErrors,
    stats: store.getFinalYear100kStats(),
    targetTotal: FINAL_YEAR_100K_TARGET,
  };
}
