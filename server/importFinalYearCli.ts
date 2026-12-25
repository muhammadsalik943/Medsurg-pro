import fs from 'node:fs';
import path from 'node:path';
import { importFinalYearMcqBatch } from './finalYearBatchImporter.ts';
import { QuestionBankStore } from './questionBankStore.ts';

/**
 * Manual, resumable CLI importer for Final Year MBBS 100,000 MCQ JSON/JSONL batches.
 * Usage:
 *   npx tsx server/importFinalYearCli.ts <path-to-json-or-jsonl> [batchSize=1000] [defaultSubject] [resumeFromIndex=0]
 */
function main() {
  const fileArg = process.argv[2];
  if (!fileArg) {
    console.error(
      'Usage: npx tsx server/importFinalYearCli.ts <batch-file.json|jsonl> [batchSize=1000] [defaultSubject] [resumeFromIndex=0]'
    );
    process.exit(1);
  }

  const batchSize = Math.min(2500, Math.max(100, Number(process.argv[3]) || 1000));
  const defaultSubject = process.argv[4] || undefined;
  const resumeFromIndex = Math.max(0, Number(process.argv[5]) || 0);

  const absPath = path.resolve(process.cwd(), fileArg);
  const raw = fs.readFileSync(absPath, 'utf8').trim();
  const items = raw.startsWith('[')
    ? JSON.parse(raw)
    : raw
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
        .map((l) => JSON.parse(l));

  const store = new QuestionBankStore(path.join(process.cwd(), 'data', 'medsurge_bank.json'));
  try {
    let cursor = resumeFromIndex;
    let totalInserted = 0;
    let totalDuplicates = 0;
    let totalInvalid = 0;

    while (cursor < items.length) {
      const report = importFinalYearMcqBatch(store, {
        sourceName: path.basename(absPath),
        defaultSubject,
        batchSize,
        resumeFromIndex: cursor,
        items,
      });
      totalInserted += report.inserted;
      totalDuplicates += report.duplicates;
      totalInvalid += report.invalid;
      console.log(
        `[${report.checkpoint.batchId}] offset=${cursor}..${report.checkpoint.lastProcessedIndex} inserted=${report.inserted} duplicates=${report.duplicates} invalid=${report.invalid} dbPublished=${report.stats.totalPublished}/${report.targetTotal}`
      );
      cursor += batchSize;
    }

    console.log(
      `Done: inserted=${totalInserted}, duplicates=${totalDuplicates}, invalid=${totalInvalid}`
    );
  } finally {
    store.close();
  }
}

main();
