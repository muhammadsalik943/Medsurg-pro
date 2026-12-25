import type {
  ExamReport,
  McqItem,
  UserAnswerRecord,
} from '../types/medical.ts';

export interface ComputedStats {
  totalAttempted: number;
  correctCount: number;
  incorrectCount: number;
  accuracy: number;
  bySubject: Record<string, { total: number; correct: number }>;
  weakSubjects: Array<{ subject: string; acc: number; total: number }>;
  streakDays: number;
  todayAnswers: number;
}

const TEXT_FEATURE_CACHE_MAX = 20000;
const textFeatureCache = new Map<string, { clean: string; tokens: Set<string> }>();

function getTextFeatures(text: string): { clean: string; tokens: Set<string> } {
  const key = String(text || '');
  const cached = textFeatureCache.get(key);
  if (cached) return cached;

  const clean = key
    .toLowerCase()
    .replace(/\b\d{1,3}[\s-]*(year|yr|month|mo|week|wk|day)s?[\s-]*old\b/g, ' ')
    .replace(/\b(man|woman|male|female|boy|girl|patient|gentleman|lady|mr|mrs|ms)\b/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const tokens = clean
    ? new Set(clean.split(/\s+/).filter((w) => w.length > 2))
    : new Set<string>();
  const entry = { clean, tokens };

  if (textFeatureCache.size >= TEXT_FEATURE_CACHE_MAX) {
    // Evict oldest quarter to preserve hot bucket entries without growing unbounded
    const toDelete = Math.floor(TEXT_FEATURE_CACHE_MAX / 4);
    let i = 0;
    for (const k of textFeatureCache.keys()) {
      textFeatureCache.delete(k);
      if (++i >= toDelete) break;
    }
  }
  textFeatureCache.set(key, entry);
  return entry;
}

/**
 * Strips superficial demographic variations (age, gender, common patient labels)
 * so changing only names or ages cannot bypass near-duplicate detection.
 */
export function stripDemographicNoise(text: string): string {
  return getTextFeatures(text).clean;
}

export function normalizeTextTokens(text: string): Set<string> {
  return new Set(getTextFeatures(text).tokens);
}

export function isNearDuplicate(
  candidateText: string,
  existingTexts: string[],
  threshold = 0.72
): boolean {
  const cand = getTextFeatures(candidateText);
  if (!cand.clean) return false;

  const a = cand.tokens;
  if (a.size === 0) return false;

  for (let i = 0; i < existingTexts.length; i++) {
    const ex = getTextFeatures(existingTexts[i]);
    if (!ex.clean) continue;
    if (ex.clean === cand.clean) {
      return true;
    }
    const b = ex.tokens;
    if (b.size === 0) continue;

    // Lossless Jaccard upper bound: inter / union >= t <=> inter*(1+t) >= t*(|a|+|b|)
    const minSize = a.size < b.size ? a.size : b.size;
    const neededInter = (threshold * (a.size + b.size)) / (1 + threshold);
    if (minSize + 1e-9 < neededInter) continue;

    const small = a.size <= b.size ? a : b;
    const large = a.size <= b.size ? b : a;
    let inter = 0;
    for (const tok of small) {
      if (large.has(tok)) inter++;
    }
    const union = a.size + b.size - inter;
    if (union > 0 && inter / union >= threshold) {
      return true;
    }
  }
  return false;
}

export function computeStats(
  userAnswers: UserAnswerRecord[],
  examTimestamps: string[] = [],
  studyTimestamps: string[] = [],
  todayIso = new Date().toISOString().slice(0, 10)
): ComputedStats {
  const totalAttempted = userAnswers.length;
  const correctCount = userAnswers.filter((a) => a.correct).length;
  const accuracy = totalAttempted > 0 ? Math.round((correctCount / totalAttempted) * 100) : 0;

  const bySubject: Record<string, { total: number; correct: number }> = {};
  for (const a of userAnswers) {
    if (!bySubject[a.subject]) {
      bySubject[a.subject] = { total: 0, correct: 0 };
    }
    bySubject[a.subject].total += 1;
    if (a.correct) bySubject[a.subject].correct += 1;
  }

  const weakSubjects = Object.entries(bySubject)
    .map(([subject, d]) => ({
      subject,
      acc: Math.round((d.correct / d.total) * 100),
      total: d.total,
    }))
    .filter((x) => x.acc < 70)
    .sort((a, b) => a.acc - b.acc);

  const daySet = new Set([
    ...userAnswers.map((a) => a.timestamp.slice(0, 10)),
    ...examTimestamps.map((t) => t.slice(0, 10)),
    ...studyTimestamps.map((t) => t.slice(0, 10)),
  ]);

  const todayAnswers = userAnswers.filter((a) => a.timestamp.slice(0, 10) === todayIso).length;

  return {
    totalAttempted,
    correctCount,
    incorrectCount: totalAttempted - correctCount,
    accuracy,
    bySubject,
    weakSubjects,
    streakDays: daySet.size,
    todayAnswers,
  };
}

export function gradeExamAttempt(
  questions: McqItem[],
  answers: Record<string, number>,
  negativeMarking: boolean,
  durationSec: number
): ExamReport {
  let correct = 0;
  let wrong = 0;
  let unanswered = 0;

  const subjectMap = new Map<string, { total: number; attempted: number; correct: number; incorrect: number; unanswered: number }>();
  const topicMap = new Map<string, { total: number; attempted: number; correct: number; incorrect: number; unanswered: number }>();

  const bump = (
    map: Map<string, { total: number; attempted: number; correct: number; incorrect: number; unanswered: number }>,
    key: string,
    hasAns: boolean,
    isOk: boolean
  ) => {
    const cleanKey = key || 'General';
    const cur = map.get(cleanKey) || { total: 0, attempted: 0, correct: 0, incorrect: 0, unanswered: 0 };
    cur.total += 1;
    if (hasAns) {
      cur.attempted += 1;
      if (isOk) cur.correct += 1;
      else cur.incorrect += 1;
    } else {
      cur.unanswered += 1;
    }
    map.set(cleanKey, cur);
  };

  const items = questions.map((q) => {
    const sel = answers[q.id];
    const hasAns = sel !== undefined;
    const isOk = hasAns && sel === q.correctIndex;
    if (hasAns) {
      if (isOk) correct++;
      else wrong++;
    } else {
      unanswered++;
    }
    bump(subjectMap, q.subject || 'General Medicine', hasAns, isOk);
    bump(topicMap, q.topic || 'General Topic', hasAns, isOk);
    return { q, sel, isOk };
  });

  const toBuckets = (
    map: Map<string, { total: number; attempted: number; correct: number; incorrect: number; unanswered: number }>
  ) =>
    Array.from(map.entries())
      .map(([key, v]) => ({
        key,
        ...v,
        accuracyPct: v.attempted > 0 ? Math.round((v.correct / v.attempted) * 100) : 0,
      }))
      .sort((a, b) => a.accuracyPct - b.accuracyPct || b.total - a.total);

  const bySubject = toBuckets(subjectMap);
  const byTopic = toBuckets(topicMap);
  const weakAreas = bySubject.filter((s) => s.accuracyPct < 70).map((s) => s.key);
  const recommendedTopics = byTopic.filter((t) => t.accuracyPct < 75).map((t) => t.key).slice(0, 8);

  const rawScore = negativeMarking ? Math.max(0, Number((correct - wrong * 0.25).toFixed(2))) : correct;
  const pct = questions.length > 0 ? Math.round((rawScore / questions.length) * 100) : 0;

  return {
    total: questions.length,
    correct,
    attempted: correct + wrong,
    incorrect: wrong,
    unanswered,
    rawScore,
    pct,
    durationSec,
    negativeMarking,
    items,
    bySubject,
    byTopic,
    weakAreas,
    recommendedTopics,
  };
}

export function calculateBMI(weightKg: number, heightCm: number): { bmi: number; category: string } | null {
  if (!(weightKg > 0) || !(heightCm > 0)) return null;
  const heightM = heightCm / 100;
  const bmi = Number((weightKg / (heightM * heightM)).toFixed(1));
  let category = 'Normal weight';
  if (bmi < 18.5) category = 'Underweight';
  else if (bmi >= 25 && bmi < 30) category = 'Overweight';
  else if (bmi >= 30) category = 'Obesity';
  return { bmi, category };
}

export function calculateMAP(sbp: number, dbp: number): { map: number; status: string } | null {
  if (!(sbp > 0) || !(dbp > 0) || sbp <= dbp) return null;
  const map = Math.round(dbp + (sbp - dbp) / 3);
  let status = 'Normal perfusion (70–100 mmHg)';
  if (map < 65) status = 'Hypotensive — risk of organ hypoperfusion (<65 mmHg)';
  else if (map > 100) status = 'Elevated MAP (>100 mmHg)';
  return { map, status };
}
