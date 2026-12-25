import type {
  McqAccessTier,
  McqCourse,
  McqItem,
  SubscriptionPaymentRequest,
  SubscriptionPlanConfig,
  SubscriptionRecord,
  UserProfile,
} from '../types/medical.ts';

export const EASYPAISA_PAYMENT_DETAILS = {
  method: 'Easypaisa',
  accountTitle: 'Shams Ul Arifeen',
  mobileNumber: '03478358247',
} as const;

export const FREE_DAILY_MCQ_LIMIT = 15;
export const FREE_DAILY_EXAM_LIMIT = 1;
export const FREE_MAX_EXAM_QUESTIONS = 15;

export const DEFAULT_SUBSCRIPTION_PLANS: SubscriptionPlanConfig[] = [
  {
    id: 'monthly',
    name: 'Monthly Premium',
    durationDays: 30,
    pricePkr: 1500,
    description: 'Full unlimited access for 30 days across all MBBS, FCPS & Postgraduate banks.',
    active: true,
  },
  {
    id: 'three_month',
    name: '3-Month Premium',
    durationDays: 90,
    pricePkr: 4000,
    description: 'Ideal for term profs and FCPS Part 1 intensive preparation (90 days).',
    active: true,
  },
  {
    id: 'six_month',
    name: '6-Month Premium',
    durationDays: 180,
    pricePkr: 7500,
    description: 'Complete semester & clinical rotation coverage with analytics & mocks (180 days).',
    active: true,
  },
  {
    id: 'annual',
    name: 'Annual Premium',
    durationDays: 365,
    pricePkr: 12000,
    description: 'Full-year access to MBBS, FCPS Part 1 & 2, PG Surgery & Medicine (365 days).',
    active: true,
  },
];

export const PREMIUM_FEATURES = [
  'Unlimited daily MCQ practice across all medical levels',
  'All 5 MBBS years + FCPS Part 1 + FCPS Part 2 + PG Surgery & Medicine',
  'Advanced L1–L4 clinical scenarios & full-length timed mock exams',
  'Complete High-Yield One-Liner Bank & Rapid Revision mode',
  'Detailed option-by-option explanations, analytics, bookmarks & wrong-question revision',
  'Ad-free uninterrupted study workspace',
] as const;

export const FREE_FEATURES = [
  `Up to ${FREE_DAILY_MCQ_LIMIT} MCQs per day`,
  'Core MBBS notes & interactive diagrams',
  `${FREE_DAILY_EXAM_LIMIT} short practice quiz per day (up to ${FREE_MAX_EXAM_QUESTIONS} Qs)`,
  'Basic daily accuracy & streak tracking',
] as const;

export function normalizeSubscriberKey(email?: string, fallbackName?: string): string {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (cleanEmail) return cleanEmail;
  const cleanName = String(fallbackName || 'guest').trim().toLowerCase().replace(/\s+/g, '_');
  return cleanName ? `local:${cleanName}` : 'local:guest';
}

export function isSubscriptionActive(
  sub: SubscriptionRecord | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!sub) return false;
  if (sub.status !== 'active') return false;
  const expiresMs = new Date(sub.expiresAt).getTime();
  if (Number.isNaN(expiresMs)) return false;
  return expiresMs > nowMs;
}

export function resolveEffectivePlan(
  user: Pick<UserProfile, 'role' | 'plan'>,
  activeSubscription: SubscriptionRecord | null | undefined,
  nowMs: number = Date.now(),
  isOwner = false
): { isPremium: boolean; planLabel: string; expiresAt: string | null } {
  if (isOwner || user.role === 'admin') {
    return {
      isPremium: true,
      planLabel: isOwner ? 'Owner Full Access' : 'Admin Full Access',
      expiresAt: null,
    };
  }
  if (isSubscriptionActive(activeSubscription, nowMs)) {
    return {
      isPremium: true,
      planLabel: activeSubscription!.planName,
      expiresAt: activeSubscription!.expiresAt,
    };
  }
  return {
    isPremium: false,
    planLabel: 'Free',
    expiresAt: null,
  };
}

export function isPremiumAcademicLevel(academicLevel?: string): boolean {
  if (!academicLevel || academicLevel === 'All') return false;
  return (
    academicLevel === 'FCPS Part 1' ||
    academicLevel === 'FCPS Part 2' ||
    academicLevel === 'Postgraduate Surgery' ||
    academicLevel === 'Postgraduate Medicine' ||
    academicLevel === 'Allied Specialties'
  );
}

export function isPremiumCollection(collection?: string): boolean {
  if (!collection || collection === 'All') return false;
  return collection !== 'MBBS_MCQs' && collection !== 'House_Officer_MCQs';
}

export function resolveMcqCourse(academicLevel?: string, collection?: string): McqCourse {
  const lvl = String(academicLevel || '').trim();
  const col = String(collection || '').trim();
  if (lvl.includes('MBBS') || col === 'MBBS_MCQs') return 'MBBS';
  if (lvl === 'House Officer / Internship' || col === 'House_Officer_MCQs') return 'House Officer';
  if (lvl === 'FCPS Part 1' || col === 'FCPS1_MCQs' || col === 'FCPS1_OneLiners') return 'FCPS Part 1';
  if (lvl === 'FCPS Part 2' || col === 'FCPS2_MCQs') return 'FCPS Part 2';
  if (
    lvl === 'Postgraduate Surgery' ||
    lvl === 'Postgraduate Medicine' ||
    col === 'Postgraduate_Surgery_MCQs' ||
    col === 'Postgraduate_Medicine_MCQs'
  ) {
    return 'Postgraduate';
  }
  return 'Allied';
}

export function resolveMcqAccessTier(
  item: Pick<McqItem, 'accessTier' | 'academicLevel' | 'collection'>
): McqAccessTier {
  if (item.accessTier === 'premium') return 'premium';
  if (item.accessTier === 'free') return 'free';
  if (isPremiumAcademicLevel(item.academicLevel) || isPremiumCollection(item.collection)) {
    return 'premium';
  }
  return 'free';
}

export function isPremiumMcq(
  item: Pick<McqItem, 'accessTier' | 'academicLevel' | 'collection'>
): boolean {
  return resolveMcqAccessTier(item) === 'premium';
}

export function redactLockedMcq(item: McqItem, lockReason?: string): McqItem {
  const accessTier = resolveMcqAccessTier(item);
  return {
    ...item,
    accessTier,
    accessLocked: true,
    lockReason:
      lockReason ||
      'This MCQ belongs to the Premium bank (FCPS Part 1 / FCPS Part 2 / Postgraduate). Upgrade to unlock the answer, clinical explanation, and high-yield pearl.',
    correctIndex: -1,
    explanation: '',
    incorrectExplanations: [],
    learningObjective: undefined,
    pearl: undefined,
  };
}

export function validateEasypaisaPaymentPayload(input: {
  customerName?: string;
  customerEmail?: string;
  planId?: string;
  transactionId?: string;
  screenshotDataUrl?: string;
}): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  if (!String(input.customerName || '').trim() || String(input.customerName).trim().length < 2) {
    errors.push('Customer name is required.');
  }
  const email = String(input.customerEmail || '').trim();
  if (!email || !email.includes('@') || email.length < 5) {
    errors.push('A valid account email address is required.');
  }
  if (!String(input.planId || '').trim()) {
    errors.push('Please select a Premium subscription plan.');
  }
  const tid = String(input.transactionId || '').trim();
  if (!/^[a-zA-Z0-9-]{6,40}$/.test(tid)) {
    errors.push('Enter a valid Easypaisa Transaction ID (6–40 letters/digits).');
  }
  const shot = String(input.screenshotDataUrl || '').trim();
  if (!shot.startsWith('data:image/') || !shot.includes(';base64,')) {
    errors.push('Please upload a payment screenshot image (PNG, JPG, or WebP).');
  } else if (shot.length > 3_200_000) {
    errors.push('Payment screenshot must be under 2 MB.');
  }

  return { valid: errors.length === 0, errors };
}

export function getFreeQuotaRemaining(
  todayAnswersCount: number,
  isPremium: boolean
): { limit: number; used: number; remaining: number; exhausted: boolean } {
  if (isPremium) {
    return { limit: Infinity, used: todayAnswersCount, remaining: Infinity, exhausted: false };
  }
  const used = Math.max(0, todayAnswersCount);
  const remaining = Math.max(0, FREE_DAILY_MCQ_LIMIT - used);
  return {
    limit: FREE_DAILY_MCQ_LIMIT,
    used,
    remaining,
    exhausted: remaining === 0,
  };
}

export function getLatestPaymentStatusLabel(req?: SubscriptionPaymentRequest): string {
  if (!req) return 'No payment request submitted';
  if (req.status === 'pending') return 'Pending Admin Verification';
  if (req.status === 'verified') return 'Verified & Activated';
  return 'Rejected';
}
