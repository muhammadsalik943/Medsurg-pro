import type { McqItem } from '../src/types/medical.ts';

export interface McqValidationResult {
  valid: boolean;
  errors: string[];
}

const PLACEHOLDER_PATTERNS = [
  /\bplaceholder\b/i,
  /\blorem ipsum\b/i,
  /\bsample question\b/i,
  /\bdemo stem\b/i,
  /^option [a-e]$/i,
  /^tbd$/i,
];

const MBBS_YEARS = new Set([
  '1st Year MBBS',
  '2nd Year MBBS',
  '3rd Year MBBS',
  '4th Year MBBS',
  'Final Year MBBS',
]);

/**
 * Validates that an MCQ record is a complete, real, non-placeholder question.
 * Preserves compatibility with existing 4-option (A-D) MCQs while enforcing strict
 * 5-option (A-E) validation when requireFiveOptions is enabled or 5 options are supplied.
 */
export function validateMcqRecord(
  raw: Partial<McqItem>,
  options?: { requireLearningObjective?: boolean; requireFiveOptions?: boolean }
): McqValidationResult {
  const errors: string[] = [];

  const question = String(raw.question || '').trim();
  if (question.length < 15) {
    errors.push('Question stem must be at least 15 characters.');
  }
  if (PLACEHOLDER_PATTERNS.some((re) => re.test(question))) {
    errors.push('Question stem appears to contain placeholder text.');
  }

  const subject = String(raw.subject || '').trim();
  if (!subject) {
    errors.push('Subject is required.');
  }

  const topic = String(raw.topic || '').trim();
  if (!topic) {
    errors.push('Topic is required.');
  }

  const opts = Array.isArray(raw.options)
    ? raw.options.map((o) => String(o).trim()).filter(Boolean)
    : [];

  if (options?.requireFiveOptions || raw.bankBatch === 'expansion_100k') {
    if (opts.length !== 5) {
      errors.push(`5-option MCQs must have exactly 5 options A-E (received ${opts.length}).`);
    }
  } else {
    const isStrict =
      MBBS_YEARS.has(String(raw.academicLevel || '')) ||
      raw.bankSource === 'ai_generated' ||
      raw.bankSource === 'imported';
    if (opts.length < 4 || opts.length > 5) {
      errors.push(`MCQs must have 4 or 5 options (received ${opts.length}).`);
    } else if (isStrict && opts.length !== 4 && opts.length !== 5) {
      errors.push(`MCQs must have 4 options A-D or 5 options A-E (received ${opts.length}).`);
    }
  }

  const uniqueOptions = new Set(opts.map((o) => o.toLowerCase()));
  if (uniqueOptions.size !== opts.length) {
    errors.push('Answer options must be distinct.');
  }

  const correctIndex = Number(raw.correctIndex);
  if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex >= opts.length) {
    errors.push('correctIndex must point to a valid option.');
  }

  const explanation = String(raw.explanation || '').trim();
  if (explanation.length < 10) {
    errors.push('Detailed explanation is required.');
  }

  const incExp = Array.isArray(raw.incorrectExplanations)
    ? raw.incorrectExplanations.map((x) => String(x).trim())
    : [];
  const expectedOptionCount =
    options?.requireFiveOptions || raw.bankBatch === 'expansion_100k' ? 5 : opts.length;
  const requireAllOptionRationales =
    expectedOptionCount === 5 ||
    MBBS_YEARS.has(String(raw.academicLevel || '')) ||
    raw.bankSource === 'ai_generated' ||
    raw.bankSource === 'imported';

  if (requireAllOptionRationales) {
    if (incExp.length !== expectedOptionCount || incExp.some((x) => x.length < 3)) {
      errors.push(
        `MCQs must include explanations for all ${expectedOptionCount} options (${expectedOptionCount === 5 ? 'A-E' : 'A-D'}).`
      );
    }
  }

  const difficultyLevel = Number(raw.difficultyLevel);
  if (!Number.isInteger(difficultyLevel) || difficultyLevel < 1 || difficultyLevel > 4) {
    errors.push('difficultyLevel must be an integer from 1 to 4.');
  }

  const reference = String(raw.reference || '').trim();
  if (!reference) {
    errors.push('Textbook reference is required.');
  } else if (/\bp\.\s*\d+|\bpage\s*\d+/i.test(reference)) {
    errors.push('Textbook reference must not contain fabricated page numbers.');
  }

  if (options?.requireLearningObjective || raw.bankBatch === 'expansion_100k') {
    const obj = String(raw.learningObjective || '').trim();
    if (obj.length < 10) {
      errors.push('Learning objective is required (min 10 characters).');
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
