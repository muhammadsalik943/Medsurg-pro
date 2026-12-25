import type { OneLinerItem } from '../src/types/medical.ts';

export interface OneLinerValidationResult {
  valid: boolean;
  errors: string[];
}

const PLACEHOLDER_PATTERNS = [
  /\bplaceholder\b/i,
  /\blorem ipsum\b/i,
  /\bsample one[- ]?liner\b/i,
  /\bsample question\b/i,
  /\bdemo question\b/i,
  /^tbd$/i,
];

export function validateFcps1OneLinerRecord(
  raw: Partial<OneLinerItem>
): OneLinerValidationResult {
  const errors: string[] = [];

  const question = String(raw.question || '').trim();
  const answer = String(raw.answer || '').trim();
  const fact = String(raw.fact || '').trim();

  if (question.length < 10 && fact.length < 12) {
    errors.push('One-liner question or fact must be at least 10 characters.');
  }
  if (question && answer.length < 2) {
    errors.push('One-liner answer is required when question is provided.');
  }
  if (!question && !fact) {
    errors.push('Question/answer or clinical fact is required.');
  }

  const combined = `${question} ${answer} ${fact}`;
  if (PLACEHOLDER_PATTERNS.some((re) => re.test(combined))) {
    errors.push('One-liner contains placeholder or demo text.');
  }

  const subject = String(raw.subject || '').trim();
  if (!subject) {
    errors.push('Subject classification is required.');
  }

  const topic = String(raw.topic || '').trim();
  if (!topic) {
    errors.push('Topic classification is required.');
  }

  const level = Number(raw.difficultyLevel);
  if (!Number.isInteger(level) || level < 1 || level > 4) {
    errors.push('difficultyLevel must be an integer between 1 and 4.');
  }

  const reference = String(raw.reference || '').trim();
  if (!reference) {
    errors.push('Textbook reference is required.');
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
