import fs from 'fs';
import path from 'path';
import type {
  SubscriptionPaymentRequest,
  SubscriptionPlanConfig,
  SubscriptionRecord,
} from '../src/types/medical.ts';
import {
  DEFAULT_SUBSCRIPTION_PLANS,
  isSubscriptionActive,
  normalizeSubscriberKey,
  validateEasypaisaPaymentPayload,
} from '../src/utils/subscriptionAccess.ts';

export interface SubscriptionDatabase {
  plans: SubscriptionPlanConfig[];
  paymentRequests: SubscriptionPaymentRequest[];
  subscriptions: SubscriptionRecord[];
}

export class SubscriptionStore {
  private filePath: string | null;
  private db: SubscriptionDatabase;

  constructor(filePath: string | null = path.resolve(process.cwd(), 'data', 'medsurge_subscriptions.json')) {
    this.filePath = filePath;
    this.db = this.load();
  }

  private load(): SubscriptionDatabase {
    const empty: SubscriptionDatabase = {
      plans: DEFAULT_SUBSCRIPTION_PLANS.map((p) => ({ ...p })),
      paymentRequests: [],
      subscriptions: [],
    };

    if (!this.filePath || !fs.existsSync(this.filePath)) {
      this.db = empty;
      if (this.filePath) this.save();
      return empty;
    }

    try {
      const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as Partial<SubscriptionDatabase>;
      const loadedPlans = Array.isArray(parsed.plans) && parsed.plans.length > 0
        ? parsed.plans
        : empty.plans;

      // Ensure all default plan IDs exist
      const existingPlanIds = new Set(loadedPlans.map((p) => p.id));
      for (const def of DEFAULT_SUBSCRIPTION_PLANS) {
        if (!existingPlanIds.has(def.id)) {
          loadedPlans.push({ ...def });
        }
      }

      const loaded: SubscriptionDatabase = {
        plans: loadedPlans,
        paymentRequests: Array.isArray(parsed.paymentRequests) ? parsed.paymentRequests : [],
        subscriptions: Array.isArray(parsed.subscriptions) ? parsed.subscriptions : [],
      };
      this.db = loaded;
      this.expireElapsedSubscriptions();
      return this.db;
    } catch {
      this.db = empty;
      if (this.filePath) this.save();
      return empty;
    }
  }

  public save(): void {
    if (!this.filePath) return;
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmp = `${this.filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.db, null, 2), 'utf8');
    fs.renameSync(tmp, this.filePath);
  }

  public expireElapsedSubscriptions(nowMs: number = Date.now()): number {
    let changed = 0;
    this.db.subscriptions = this.db.subscriptions.map((sub) => {
      if (sub.status === 'active' && new Date(sub.expiresAt).getTime() <= nowMs) {
        changed++;
        return { ...sub, status: 'expired', updatedAt: new Date(nowMs).toISOString() };
      }
      return sub;
    });
    if (changed > 0) this.save();
    return changed;
  }

  public getPlans(): SubscriptionPlanConfig[] {
    return this.db.plans.map((p) => ({ ...p }));
  }

  public updatePlan(
    planId: string,
    patch: Partial<Pick<SubscriptionPlanConfig, 'name' | 'pricePkr' | 'durationDays' | 'description' | 'active'>>
  ): SubscriptionPlanConfig | null {
    const idx = this.db.plans.findIndex((p) => p.id === planId);
    if (idx === -1) return null;
    const current = this.db.plans[idx];
    const nextPrice = patch.pricePkr !== undefined ? Math.max(0, Math.round(Number(patch.pricePkr))) : current.pricePkr;
    const nextDuration =
      patch.durationDays !== undefined ? Math.max(1, Math.round(Number(patch.durationDays))) : current.durationDays;

    const updated: SubscriptionPlanConfig = {
      ...current,
      name: patch.name !== undefined ? String(patch.name).trim() || current.name : current.name,
      pricePkr: Number.isFinite(nextPrice) ? nextPrice : current.pricePkr,
      durationDays: Number.isFinite(nextDuration) ? nextDuration : current.durationDays,
      description:
        patch.description !== undefined ? String(patch.description).trim() || current.description : current.description,
      active: patch.active !== undefined ? Boolean(patch.active) : current.active,
    };
    this.db.plans[idx] = updated;
    this.save();
    return { ...updated };
  }

  public submitPaymentRequest(input: {
    customerName: string;
    customerEmail: string;
    planId: string;
    transactionId: string;
    screenshotDataUrl: string;
  }): { request?: SubscriptionPaymentRequest; error?: string; status?: number } {
    const validation = validateEasypaisaPaymentPayload(input);
    if (!validation.valid) {
      return { error: validation.errors.join(' '), status: 400 };
    }

    const plan = this.db.plans.find((p) => p.id === input.planId);
    if (!plan) {
      return { error: 'Selected subscription plan not found.', status: 404 };
    }

    const tidClean = input.transactionId.trim();
    const duplicateTid = this.db.paymentRequests.some(
      (r) => r.transactionId.toLowerCase() === tidClean.toLowerCase() && r.status !== 'rejected'
    );
    if (duplicateTid) {
      return {
        error: 'This Easypaisa Transaction ID has already been submitted.',
        status: 409,
      };
    }

    const emailClean = input.customerEmail.trim().toLowerCase();
    const subscriberKey = normalizeSubscriberKey(emailClean, input.customerName);
    const nowIso = new Date().toISOString();

    const req: SubscriptionPaymentRequest = {
      id: `PAY-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
      subscriberKey,
      customerName: input.customerName.trim(),
      customerEmail: emailClean,
      planId: plan.id,
      planName: plan.name,
      amountPkr: plan.pricePkr,
      durationDays: plan.durationDays,
      paymentMethod: 'Easypaisa',
      transactionId: tidClean,
      screenshotDataUrl: input.screenshotDataUrl,
      status: 'pending',
      submittedAt: nowIso,
    };

    // IMPORTANT: Never activate Premium on submission — always remains pending until admin verifies.
    this.db.paymentRequests.unshift(req);
    this.save();
    return { request: { ...req } };
  }

  public getUserSubscriptionStatus(email: string, name?: string, nowMs: number = Date.now()) {
    this.expireElapsedSubscriptions(nowMs);
    const key = normalizeSubscriberKey(email, name);
    const cleanEmail = String(email || '').trim().toLowerCase();

    const userSubs = this.db.subscriptions
      .filter((s) => s.subscriberKey === key || (cleanEmail && s.customerEmail === cleanEmail))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    const activeSubscription = userSubs.find((s) => isSubscriptionActive(s, nowMs)) || null;

    const requests = this.db.paymentRequests
      .filter((r) => r.subscriberKey === key || (cleanEmail && r.customerEmail === cleanEmail))
      .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));

    return {
      isPremium: Boolean(activeSubscription),
      activeSubscription,
      subscriptions: userSubs,
      paymentRequests: requests,
      plans: this.getPlans(),
    };
  }

  public getAdminOverview(nowMs: number = Date.now()) {
    this.expireElapsedSubscriptions(nowMs);
    return {
      plans: this.getPlans(),
      paymentRequests: [...this.db.paymentRequests].sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)),
      subscriptions: [...this.db.subscriptions].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    };
  }

  public approvePaymentRequest(
    requestId: string,
    opts?: { expiresAt?: string; adminNote?: string; nowMs?: number }
  ): { request?: SubscriptionPaymentRequest; subscription?: SubscriptionRecord; error?: string } {
    const idx = this.db.paymentRequests.findIndex((r) => r.id === requestId);
    if (idx === -1) return { error: 'Payment request not found.' };

    const req = this.db.paymentRequests[idx];
    const nowMs = opts?.nowMs ?? Date.now();
    const nowIso = new Date(nowMs).toISOString();

    let expiresAtIso: string;
    if (opts?.expiresAt) {
      const parsed = new Date(opts.expiresAt);
      if (Number.isNaN(parsed.getTime())) {
        return { error: 'Invalid expiry date.' };
      }
      // If a date-only string YYYY-MM-DD is provided, set end of that day UTC
      if (/^\d{4}-\d{2}-\d{2}$/.test(opts.expiresAt.trim())) {
        parsed.setUTCHours(23, 59, 59, 999);
      }
      expiresAtIso = parsed.toISOString();
    } else {
      expiresAtIso = new Date(nowMs + req.durationDays * 24 * 60 * 60 * 1000).toISOString();
    }

    const updatedReq: SubscriptionPaymentRequest = {
      ...req,
      status: 'verified',
      reviewedAt: nowIso,
      adminNote: opts?.adminNote?.trim() || 'Verified via Easypaisa statement.',
    };
    this.db.paymentRequests[idx] = updatedReq;

    // Deactivate any previous active subscription for this subscriber so history remains clean
    this.db.subscriptions = this.db.subscriptions.map((s) =>
      s.subscriberKey === req.subscriberKey && s.status === 'active'
        ? { ...s, status: 'expired', updatedAt: nowIso }
        : s
    );

    const newSub: SubscriptionRecord = {
      id: `SUB-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
      subscriberKey: req.subscriberKey,
      customerName: req.customerName,
      customerEmail: req.customerEmail,
      planId: req.planId,
      planName: req.planName,
      amountPkr: req.amountPkr,
      status: new Date(expiresAtIso).getTime() > nowMs ? 'active' : 'expired',
      startDate: nowIso,
      expiresAt: expiresAtIso,
      paymentRequestId: req.id,
      transactionId: req.transactionId,
      updatedAt: nowIso,
    };
    this.db.subscriptions.unshift(newSub);
    this.save();

    return { request: { ...updatedReq }, subscription: { ...newSub } };
  }

  public rejectPaymentRequest(
    requestId: string,
    adminNote?: string
  ): { request?: SubscriptionPaymentRequest; error?: string } {
    const idx = this.db.paymentRequests.findIndex((r) => r.id === requestId);
    if (idx === -1) return { error: 'Payment request not found.' };

    const updated: SubscriptionPaymentRequest = {
      ...this.db.paymentRequests[idx],
      status: 'rejected',
      reviewedAt: new Date().toISOString(),
      adminNote: adminNote?.trim() || 'Transaction ID or screenshot could not be verified.',
    };
    this.db.paymentRequests[idx] = updated;
    this.save();
    return { request: { ...updated } };
  }

  public grantOrUpdateSubscription(input: {
    customerName: string;
    customerEmail: string;
    planId: string;
    expiresAt?: string;
    status?: 'active' | 'expired' | 'revoked';
    nowMs?: number;
  }): { subscription?: SubscriptionRecord; error?: string } {
    const plan = this.db.plans.find((p) => p.id === input.planId) || this.db.plans[0];
    const cleanEmail = input.customerEmail.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      return { error: 'Valid subscriber email is required.' };
    }
    const nowMs = input.nowMs ?? Date.now();
    const nowIso = new Date(nowMs).toISOString();

    let expiresAtIso: string;
    if (input.expiresAt) {
      const parsed = new Date(input.expiresAt);
      if (Number.isNaN(parsed.getTime())) return { error: 'Invalid expiry date.' };
      if (/^\d{4}-\d{2}-\d{2}$/.test(input.expiresAt.trim())) {
        parsed.setUTCHours(23, 59, 59, 999);
      }
      expiresAtIso = parsed.toISOString();
    } else {
      expiresAtIso = new Date(nowMs + plan.durationDays * 24 * 60 * 60 * 1000).toISOString();
    }

    const key = normalizeSubscriberKey(cleanEmail, input.customerName);
    const sub: SubscriptionRecord = {
      id: `SUB-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
      subscriberKey: key,
      customerName: input.customerName.trim() || cleanEmail,
      customerEmail: cleanEmail,
      planId: plan.id,
      planName: plan.name,
      amountPkr: plan.pricePkr,
      status: input.status || 'active',
      startDate: nowIso,
      expiresAt: expiresAtIso,
      updatedAt: nowIso,
    };

    if (sub.status === 'active') {
      this.db.subscriptions = this.db.subscriptions.map((s) =>
        s.subscriberKey === key && s.status === 'active' ? { ...s, status: 'expired', updatedAt: nowIso } : s
      );
    }

    this.db.subscriptions.unshift(sub);
    this.save();
    return { subscription: { ...sub } };
  }

  public updateSubscription(
    subscriptionId: string,
    patch: { status?: 'active' | 'expired' | 'revoked'; expiresAt?: string; planId?: string }
  ): { subscription?: SubscriptionRecord; error?: string } {
    const idx = this.db.subscriptions.findIndex((s) => s.id === subscriptionId);
    if (idx === -1) return { error: 'Subscription record not found.' };

    const current = this.db.subscriptions[idx];
    let expiresAt = current.expiresAt;
    if (patch.expiresAt) {
      const parsed = new Date(patch.expiresAt);
      if (Number.isNaN(parsed.getTime())) return { error: 'Invalid expiry date.' };
      if (/^\d{4}-\d{2}-\d{2}$/.test(patch.expiresAt.trim())) {
        parsed.setUTCHours(23, 59, 59, 999);
      }
      expiresAt = parsed.toISOString();
    }

    let planName = current.planName;
    let planId = current.planId;
    if (patch.planId) {
      const found = this.db.plans.find((p) => p.id === patch.planId);
      if (found) {
        planId = found.id;
        planName = found.name;
      }
    }

    const updated: SubscriptionRecord = {
      ...current,
      planId,
      planName,
      expiresAt,
      status: patch.status ?? current.status,
      updatedAt: new Date().toISOString(),
    };
    this.db.subscriptions[idx] = updated;
    this.save();
    return { subscription: { ...updated } };
  }
}
