import type { McqItem } from '../src/types/medical.ts';

function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field.trim());
      field = '';
      if (row.some((c) => c.length > 0)) {
        rows.push(row);
      }
      row = [];
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((c) => c.length > 0)) {
      rows.push(row);
    }
  }
  return rows;
}

function parseCorrectIndex(raw: unknown, optsLen: number): number {
  const s = String(raw ?? '').trim().toUpperCase();
  if (s === 'A') return 0;
  if (s === 'B') return 1;
  if (s === 'C') return 2;
  if (s === 'D') return 3;
  if (s === 'E') return 4;
  const n = Number(s);
  if (Number.isInteger(n) && n >= 0 && n < optsLen) return n;
  return 0;
}

export function parseBulkMcqText(
  rawText: string,
  format: 'auto' | 'json' | 'csv' = 'auto'
): { items: Array<Partial<McqItem>>; error?: string } {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) {
    return { items: [], error: 'Import payload is empty.' };
  }

  const useJson =
    format === 'json' || (format === 'auto' && (trimmed.startsWith('[') || trimmed.startsWith('{')));

  if (useJson) {
    try {
      const parsed = JSON.parse(trimmed);
      const arr = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.items)
          ? parsed.items
          : [parsed];
      const normalized = arr
        .filter((x: unknown): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
        .map((obj: Record<string, unknown>) => {
          const item: Partial<McqItem> & Record<string, unknown> = { ...obj };
          if (!Array.isArray(item.options) || item.options.length === 0) {
            const optKeys = ['optionA', 'optionB', 'optionC', 'optionD', 'optionE'];
            const extracted = optKeys
              .map((k) => (typeof obj[k] === 'string' ? String(obj[k]).trim() : ''))
              .filter(Boolean);
            if (extracted.length > 0) {
              item.options = extracted;
            }
          }
          const optsLen = Array.isArray(item.options) ? item.options.length : 5;
          if (item.correctIndex === undefined && obj.correctAnswer !== undefined) {
            item.correctIndex = parseCorrectIndex(obj.correctAnswer, optsLen);
          } else if (typeof item.correctIndex === 'string') {
            item.correctIndex = parseCorrectIndex(item.correctIndex, optsLen);
          }
          if (!Array.isArray(item.incorrectExplanations)) {
            const incKeys = ['incorrectA', 'incorrectB', 'incorrectC', 'incorrectD', 'incorrectE'];
            const incExtracted = incKeys
              .slice(0, optsLen)
              .map((k) => (typeof obj[k] === 'string' ? String(obj[k]).trim() : ''));
            if (incExtracted.some(Boolean)) {
              item.incorrectExplanations = incExtracted;
            }
          }
          return item as Partial<McqItem>;
        });
      return {
        items: normalized,
      };
    } catch (err) {
      return {
        items: [],
        error: `Invalid JSON format: ${err instanceof Error ? err.message : 'Parse failed'}`,
      };
    }
  }

  const rows = parseCsvRows(trimmed);
  if (rows.length < 2) {
    return { items: [], error: 'CSV must include a header row and at least one MCQ row.' };
  }

  const headers = rows[0].map((h) => h.trim().toLowerCase().replace(/[^a-z0-9]/g, ''));
  const idxOf = (...names: string[]) => headers.findIndex((h) => names.includes(h));

  const qIdx = idxOf('question', 'stem', 'mcq');
  if (qIdx === -1) {
    return { items: [], error: 'CSV header must include a "question" column.' };
  }

  const optCols = [
    idxOf('optiona', 'a'),
    idxOf('optionb', 'b'),
    idxOf('optionc', 'c'),
    idxOf('optiond', 'd'),
    idxOf('optione', 'e'),
  ];
  const optionsCol = idxOf('options');
  const ansIdx = idxOf('correctindex', 'correct', 'correctanswer', 'answer');
  const expIdx = idxOf('explanation', 'rationale');
  const incCols = [
    idxOf('incorrecta', 'rationalea'),
    idxOf('incorrectb', 'rationaleb'),
    idxOf('incorrectc', 'rationalec'),
    idxOf('incorrectd', 'rationaled'),
    idxOf('incorrecte', 'rationalee'),
  ];
  const incAllCol = idxOf('incorrectexplanations');
  const subjIdx = idxOf('subject', 'specialty');
  const topicIdx = idxOf('topic');
  const lvlIdx = idxOf('academiclevel', 'level');
  const catIdx = idxOf('category', 'examcategory');
  const diffIdx = idxOf('difficulty', 'tier');
  const diffLvlIdx = idxOf('difficultylevel');
  const objIdx = idxOf('learningobjective', 'objective');
  const pearlIdx = idxOf('pearl', 'clinicalpearl');
  const refIdx = idxOf('reference', 'source');
  const imgIdx = idxOf('imagefindings', 'imaging');

  const items: Array<Partial<McqItem>> = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    let opts: string[] = [];
    if (optionsCol !== -1 && row[optionsCol]) {
      const rawOpts = row[optionsCol];
      if (rawOpts.startsWith('[')) {
        try {
          opts = JSON.parse(rawOpts).map(String);
        } catch {
          opts = rawOpts.split('|').map((s) => s.trim()).filter(Boolean);
        }
      } else {
        opts = rawOpts.split('|').map((s) => s.trim()).filter(Boolean);
      }
    } else {
      opts = optCols
        .filter((ci) => ci !== -1)
        .map((ci) => String(row[ci] || '').trim())
        .filter(Boolean);
    }

    let incExp: string[] = [];
    if (incAllCol !== -1 && row[incAllCol]) {
      const rawInc = row[incAllCol];
      incExp = rawInc.startsWith('[')
        ? JSON.parse(rawInc).map(String)
        : rawInc.split('|').map((s) => s.trim());
    } else if (incCols.some((ci) => ci !== -1)) {
      incExp = incCols
        .slice(0, opts.length)
        .map((ci) => (ci !== -1 ? String(row[ci] || '').trim() : ''));
    }

    const correctIndex = ansIdx !== -1 ? parseCorrectIndex(row[ansIdx], opts.length) : 0;
    const rawDiffLvl = diffLvlIdx !== -1 ? Number(row[diffLvlIdx]) : undefined;

    items.push({
      question: row[qIdx] || '',
      options: opts,
      correctIndex,
      explanation: expIdx !== -1 ? row[expIdx] : '',
      incorrectExplanations: incExp,
      subject: subjIdx !== -1 ? (row[subjIdx] || 'Unclassified') : 'Unclassified',
      specialty: subjIdx !== -1 ? (row[subjIdx] || 'Unclassified') : 'Unclassified',
      topic: topicIdx !== -1 ? (row[topicIdx] || 'Clinical Reasoning') : 'Clinical Reasoning',
      academicLevel: lvlIdx !== -1 ? (row[lvlIdx] || '4th Year MBBS') : '4th Year MBBS',
      category: catIdx !== -1 ? row[catIdx] : undefined,
      difficulty: diffIdx !== -1 ? row[diffIdx] : undefined,
      difficultyLevel: rawDiffLvl && !Number.isNaN(rawDiffLvl) ? rawDiffLvl : undefined,
      learningObjective: objIdx !== -1 ? row[objIdx] : undefined,
      pearl: pearlIdx !== -1 ? row[pearlIdx] : undefined,
      reference: refIdx !== -1 ? row[refIdx] : 'Standard Medical Reference',
      imageFindings: imgIdx !== -1 ? row[imgIdx] : undefined,
    });
  }

  return { items };
}
