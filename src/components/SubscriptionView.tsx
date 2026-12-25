import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  ShieldCheck,
  Upload,
  XCircle,
} from 'lucide-react';
import type {
  SubscriptionPlanConfig,
  UserProfile,
  UserSubscriptionStatusResponse,
} from '../types/medical';
import {
  EASYPAISA_PAYMENT_DETAILS,
  FREE_DAILY_MCQ_LIMIT,
  FREE_FEATURES,
  getLatestPaymentStatusLabel,
  PREMIUM_FEATURES,
} from '../utils/subscriptionAccess';

interface SubscriptionViewProps {
  user: UserProfile;
  todayAnswers: number;
  subscriptionStatus: UserSubscriptionStatusResponse | null;
  isPremium: boolean;
  isOwner?: boolean;
  onRefreshSubscription: () => Promise<void>;
  onUpdateUserProfile: (patch: Partial<UserProfile>) => void;
  onNotify: (msg: string, type?: 'info' | 'success' | 'warn' | 'error') => void;
}

export const SubscriptionView: React.FC<SubscriptionViewProps> = ({
  user,
  todayAnswers,
  subscriptionStatus,
  isPremium,
  isOwner = false,
  onRefreshSubscription,
  onUpdateUserProfile,
  onNotify,
}) => {
  const ownerBypass = Boolean(
    isOwner || subscriptionStatus?.isOwner || user.role === 'admin' || user.plan === 'Owner Full Access'
  );
  const plans: SubscriptionPlanConfig[] = subscriptionStatus?.plans || [];
  const [selectedPlanId, setSelectedPlanId] = useState<string>('monthly');
  const [customerName, setCustomerName] = useState(user.name === 'Guest Learner' ? '' : user.name);
  const [customerEmail, setCustomerEmail] = useState(user.email || '');
  const [transactionId, setTransactionId] = useState('');
  const [screenshotDataUrl, setScreenshotDataUrl] = useState('');
  const [screenshotName, setScreenshotName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [copiedNumber, setCopiedNumber] = useState(false);

  useEffect(() => {
    if (plans.length > 0 && !plans.some((p) => p.id === selectedPlanId)) {
      setSelectedPlanId(plans[0].id);
    }
  }, [plans, selectedPlanId]);

  useEffect(() => {
    if (user.email && !customerEmail) setCustomerEmail(user.email);
    if (user.name && user.name !== 'Guest Learner' && !customerName) setCustomerName(user.name);
  }, [user.email, user.name]);

  const activePlan = plans.find((p) => p.id === selectedPlanId) || plans[0];
  const requests = subscriptionStatus?.paymentRequests || [];
  const activeSub = subscriptionStatus?.activeSubscription || null;
  const subHistory = subscriptionStatus?.subscriptions || [];

  const handleCopyNumber = async () => {
    try {
      await navigator.clipboard.writeText(EASYPAISA_PAYMENT_DETAILS.mobileNumber);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = EASYPAISA_PAYMENT_DETAILS.mobileNumber;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopiedNumber(true);
    onNotify(`Copied Easypaisa number ${EASYPAISA_PAYMENT_DETAILS.mobileNumber}`, 'info');
    window.setTimeout(() => setCopiedNumber(false), 2500);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify('Please upload an image file (PNG, JPG, WebP) of your payment receipt.', 'error');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      onNotify('Receipt screenshot must be smaller than 2 MB.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setScreenshotDataUrl(String(reader.result || ''));
      setScreenshotName(file.name);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePlan) return;
    if (!screenshotDataUrl) {
      onNotify('Please upload your Easypaisa payment confirmation screenshot.', 'warn');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/subscriptions/payment-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: customerName.trim(),
          customerEmail: customerEmail.trim(),
          planId: activePlan.id,
          transactionId: transactionId.trim(),
          screenshotDataUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not submit payment request.');
      }
      onUpdateUserProfile({
        name: customerName.trim() || user.name,
        email: customerEmail.trim().toLowerCase(),
        loggedIn: true,
      });
      setTransactionId('');
      setScreenshotDataUrl('');
      setScreenshotName('');
      await onRefreshSubscription();
      onNotify(
        'Payment request submitted. Your Premium access will activate after admin verifies your Easypaisa receipt.',
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Payment submission failed.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const jumpToCheckout = (planId?: string) => {
    if (planId) setSelectedPlanId(planId);
    const el = document.getElementById('easypaisa-checkout');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Status Banner */}
      <section className="rounded-xl bg-slate-900 text-white p-6 border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="text-xs font-semibold uppercase tracking-wide text-teal-300">
            MedSurg Pro Membership
          </div>
          <h1 className="text-2xl font-bold">
            {ownerBypass
              ? 'Owner / Administrator Full Access Verified'
              : isPremium
                ? `Premium Active — ${activeSub?.planName || 'Full Access'}`
                : 'Free Plan — Upgrade to MedSurg Pro Premium'}
          </h1>
          <p className="text-sm text-slate-300">
            {ownerBypass
              ? 'Permanent owner privileges active. All MBBS years, FCPS Part 1 & 2, Postgraduate specialty banks, One-Liners, and Admin tools are unlocked without any subscription.'
              : isPremium && activeSub
                ? `Active until ${new Date(activeSub.expiresAt).toLocaleDateString()} · Unlimited MCQs, FCPS Part 1 & 2, Postgraduate banks, and One-Liners unlocked.`
                : `Free daily usage today: ${Math.min(todayAnswers, FREE_DAILY_MCQ_LIMIT)} / ${FREE_DAILY_MCQ_LIMIT} MCQs used. Subscribe via Easypaisa to unlock unlimited banks and full mock exams.`}
          </p>
        </div>
        {!isPremium && !ownerBypass && (
          <button
            type="button"
            onClick={() => jumpToCheckout()}
            className="px-5 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-sm font-semibold whitespace-nowrap shrink-0"
          >
            Subscribe to Premium
          </button>
        )}
      </section>

      {ownerBypass ? (
        <section className="bg-white dark:bg-slate-900 rounded-xl border border-teal-500/60 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-bold text-teal-700 dark:text-teal-300">
              <ShieldCheck className="w-4 h-4" />
              <span>Owner Full Access Active</span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              You are signed in as the verified application owner. Subscription checkout and Easypaisa payment requests are disabled for owner accounts.
            </p>
          </div>
        </section>
      ) : (
        <>
          {/* Free vs Premium Tier Comparison */}
          <section className="grid md:grid-cols-2 gap-4">
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-base text-slate-900 dark:text-white">Free Access</h2>
                <span className="text-xs font-mono font-bold text-slate-500">PKR 0</span>
              </div>
              <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
                {FREE_FEATURES.map((f) => (
                  <li key={f} className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-xl border border-teal-600/60 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-teal-600" />
                  <span>Premium Full Access</span>
                </h2>
                <span className="text-xs font-semibold text-teal-700 dark:text-teal-400">
                  All MBBS + FCPS + PG
                </span>
              </div>
              <ul className="space-y-2 text-xs text-slate-700 dark:text-slate-200">
                {PREMIUM_FEATURES.map((f) => (
                  <li key={f} className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          {/* Admin-Configurable Subscription Plans */}
          <section className="space-y-3">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Select a Premium Plan
            </h2>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {plans.map((plan) => {
                const isSelected = activePlan?.id === plan.id;
                return (
                  <div
                    key={plan.id}
                    className={`bg-white dark:bg-slate-900 rounded-xl border p-5 flex flex-col justify-between gap-4 transition-colors ${
                      isSelected
                        ? 'border-teal-600 ring-2 ring-teal-500/25'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="text-xs font-semibold text-teal-700 dark:text-teal-400 tabular-nums">
                        {plan.durationDays} Days Access
                      </div>
                      <h3 className="font-bold text-base text-slate-900 dark:text-white">{plan.name}</h3>
                      <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                        PKR {plan.pricePkr.toLocaleString()}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        {plan.description}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => jumpToCheckout(plan.id)}
                      className={`w-full py-2 rounded-lg text-xs font-semibold transition-colors ${
                        isSelected
                          ? 'bg-teal-600 hover:bg-teal-700 text-white'
                          : 'bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white'
                      }`}
                    >
                      {isSelected ? 'Selected for Checkout' : 'Choose Plan'}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Manual Easypaisa Payment Instructions & Verification Form */}
          <section
            id="easypaisa-checkout"
            className="grid lg:grid-cols-12 gap-5 items-start scroll-mt-20"
          >
            {/* Payment Details Box */}
            <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <CreditCard className="w-4 h-4 text-teal-600" />
                <span>Easypaisa Manual Payment Details</span>
              </div>

              <div className="p-4 rounded-xl bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800 space-y-3 text-sm">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Payment Method</div>
                  <div className="font-bold text-slate-900 dark:text-white">
                    {EASYPAISA_PAYMENT_DETAILS.method}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Account Holder Name</div>
                  <div className="font-bold text-slate-900 dark:text-white">
                    {EASYPAISA_PAYMENT_DETAILS.accountTitle}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Account / Mobile Number</div>
                  <div className="flex items-center justify-between gap-2 mt-0.5">
                    <span className="text-lg font-bold font-mono tabular-nums text-teal-800 dark:text-teal-300">
                      {EASYPAISA_PAYMENT_DETAILS.mobileNumber}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyNumber}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-teal-600 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                    >
                      {copiedNumber ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedNumber ? 'Copied' : 'Copy Number'}</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="space-y-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                <div className="font-semibold text-slate-900 dark:text-white">How to Pay &amp; Activate:</div>
                <ol className="list-decimal pl-4 space-y-1">
                  <li>
                    Send the exact plan amount (
                    <strong className="font-mono">
                      PKR {activePlan?.pricePkr.toLocaleString() || '—'}
                    </strong>
                    ) via your Easypaisa app to <strong>{EASYPAISA_PAYMENT_DETAILS.mobileNumber}</strong> (
                    {EASYPAISA_PAYMENT_DETAILS.accountTitle}).
                  </li>
                  <li>Save the Easypaisa confirmation receipt screenshot and Transaction ID (TID).</li>
                  <li>
                    Submit the Transaction ID and receipt screenshot on the right. Never enter any Easypaisa PIN,
                    OTP, or password.
                  </li>
                  <li>
                    Admin verifies your receipt and activates your Premium access for the full plan duration.
                  </li>
                </ol>
              </div>
            </div>

            {/* Submission Form */}
            <form
              onSubmit={handleSubmitPayment}
              className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 text-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-bold text-base text-slate-900 dark:text-white">
                  Submit Easypaisa Payment Proof
                </h2>
                {activePlan && (
                  <span className="text-xs font-mono tabular-nums font-bold text-teal-700 dark:text-teal-400">
                    {activePlan.name} · PKR {activePlan.pricePkr.toLocaleString()} ({activePlan.durationDays} days)
                  </span>
                )}
              </div>

              <div className="grid sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-semibold mb-1" htmlFor="pay-name">
                    Full Name
                  </label>
                  <input
                    id="pay-name"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Dr. Ayesha Khan"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-sm"
                  />
                </div>

                <div>
                  <label className="block font-semibold mb-1" htmlFor="pay-email">
                    Account Email
                  </label>
                  <input
                    id="pay-email"
                    type="email"
                    required
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    placeholder="doctor@example.com"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-sm"
                  />
                </div>

                <div>
                  <label className="block font-semibold mb-1" htmlFor="pay-plan">
                    Selected Plan &amp; Amount
                  </label>
                  <select
                    id="pay-plan"
                    value={selectedPlanId}
                    onChange={(e) => setSelectedPlanId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  >
                    {plans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} — PKR {p.pricePkr.toLocaleString()} ({p.durationDays} days)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold mb-1" htmlFor="pay-tid">
                    Easypaisa Transaction ID (TID)
                  </label>
                  <input
                    id="pay-tid"
                    required
                    value={transactionId}
                    onChange={(e) => setTransactionId(e.target.value)}
                    placeholder="e.g., EP2612089941"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent font-mono text-sm"
                  />
                </div>
              </div>

              <div className="space-y-2 text-xs">
                <label className="block font-semibold" htmlFor="pay-screenshot">
                  Payment Screenshot Upload (PNG / JPG)
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <label
                    htmlFor="pay-screenshot"
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 hover:border-teal-500 cursor-pointer font-semibold"
                  >
                    <Upload className="w-4 h-4 text-teal-600" />
                    <span>{screenshotName ? 'Replace Screenshot' : 'Choose Receipt Image'}</span>
                  </label>
                  <input
                    id="pay-screenshot"
                    type="file"
                    accept="image/*"
                    onChange={handleFileChange}
                    className="sr-only"
                  />
                  {screenshotName && (
                    <span className="text-slate-600 dark:text-slate-300 font-mono">{screenshotName}</span>
                  )}
                </div>
                {screenshotDataUrl && (
                  <div className="mt-2 p-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 inline-block">
                    <img
                      src={screenshotDataUrl}
                      alt="Uploaded Easypaisa receipt preview"
                      className="max-h-40 rounded object-contain"
                    />
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Submitting creates a verification request; Premium stays locked until admin confirms payment.
                </span>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0"
                >
                  {submitting ? 'Submitting Request...' : 'Submit Payment Request'}
                </button>
              </div>
            </form>
          </section>
        </>
      )}

      {/* Verification Status & History */}
      <section className="grid lg:grid-cols-2 gap-5">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
          <h2 className="font-bold text-base text-slate-900 dark:text-white">
            Payment Verification Status ({requests.length})
          </h2>
          {requests.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No Easypaisa payment requests submitted for{' '}
              <strong>{user.email || customerEmail || 'this account'}</strong> yet.
            </p>
          ) : (
            <div className="space-y-2.5">
              {requests.map((r) => (
                <div
                  key={r.id}
                  className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900 dark:text-white">
                      {r.planName} · PKR {r.amountPkr.toLocaleString()}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 font-semibold ${
                        r.status === 'verified'
                          ? 'text-teal-700 dark:text-teal-400'
                          : r.status === 'rejected'
                            ? 'text-rose-700 dark:text-rose-400'
                            : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {r.status === 'verified' ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : r.status === 'rejected' ? (
                        <XCircle className="w-3.5 h-3.5" />
                      ) : (
                        <Clock className="w-3.5 h-3.5" />
                      )}
                      <span>{getLatestPaymentStatusLabel(r)}</span>
                    </span>
                  </div>
                  <div className="text-slate-500 dark:text-slate-400 font-mono">
                    TID: {r.transactionId} · Submitted {new Date(r.submittedAt).toLocaleString()}
                  </div>
                  {r.adminNote && (
                    <div className="text-slate-600 dark:text-slate-300">Note: {r.adminNote}</div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
          <h2 className="font-bold text-base text-slate-900 dark:text-white">
            Subscription History ({subHistory.length})
          </h2>
          {subHistory.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No active or past Premium subscriptions recorded for this account.
            </p>
          ) : (
            <div className="space-y-2.5">
              {subHistory.map((sub) => (
                <div
                  key={sub.id}
                  className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs flex items-center justify-between gap-2"
                >
                  <div>
                    <div className="font-bold text-slate-900 dark:text-white">{sub.planName}</div>
                    <div className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      {new Date(sub.startDate).toLocaleDateString()} →{' '}
                      {new Date(sub.expiresAt).toLocaleDateString()}
                    </div>
                  </div>
                  <span
                    className={`font-semibold uppercase ${
                      sub.status === 'active'
                        ? 'text-teal-700 dark:text-teal-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {sub.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
