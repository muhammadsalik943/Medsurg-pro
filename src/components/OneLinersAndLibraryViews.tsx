import React, { useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import type {
  AppState,
  NavTab,
  ResponseAnalyticsSummary,
  StudyAccountPublic,
  UserProfile,
  UserSubscriptionStatusResponse,
} from '../types/medical';
import type { ComputedStats } from '../utils/medicalEngine';
import { FREE_DAILY_MCQ_LIMIT, getLatestPaymentStatusLabel } from '../utils/subscriptionAccess';

interface OneLinersViewProps {
  state: AppState;
  isPremium?: boolean;
  selectedSubject: string;
  onSelectSubject: (s: string) => void;
  onToggleBookmarkOneLiner: (id: string) => void;
  onAddOneLiner?: () => void;
  onNavigate?: (tab: NavTab) => void;
}

export const OneLinersView: React.FC<OneLinersViewProps> = ({
  state,
  isPremium = true,
  selectedSubject,
  onSelectSubject,
  onToggleBookmarkOneLiner,
  onAddOneLiner,
  onNavigate,
}) => {
  const [rapidMode, setRapidMode] = useState(false);
  const [rapidIndex, setRapidIndex] = useState(0);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedDifficulty, setSelectedDifficulty] = useState('All');

  const published = state.oneLiners.filter(
    (o) => (!o.status || o.status === 'published') && o.bankSource !== 'sample'
  );
  const subjects = ['All', ...Array.from(new Set(published.map((o) => o.subject))).sort()];
  const filtered = published.filter((o) => {
    if (selectedSubject !== 'All' && o.subject !== selectedSubject) return false;
    if (selectedDifficulty !== 'All' && (o.difficulty || 'Moderate') !== selectedDifficulty) {
      return false;
    }
    const q = searchTerm.trim().toLowerCase();
    if (q) {
      const hay = `${o.id} ${o.question || ''} ${o.answer || ''} ${o.explanation || ''} ${o.fact} ${o.numericalValue || ''} ${o.pearl || ''} ${o.subject} ${o.topic} ${o.reference}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  const daily = published[new Date().getDate() % Math.max(1, published.length)];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">High-Yield One-Liner Bank</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 tabular-nums">
            Total One-Liners:{' '}
            <strong className="font-mono text-slate-900 dark:text-white">
              {published.length.toLocaleString()}
            </strong>{' '}
            published · Direct exam questions, numerical cutoffs, pearls, and textbook references.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('fcps1OneLiners')}
              className="px-4 py-2 rounded-lg border border-teal-600 text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/40 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              Open FCPS Part 1 10k Bank
            </button>
          )}
          {onAddOneLiner && (
            <button
              type="button"
              onClick={onAddOneLiner}
              className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
            >
              + Add One-Liner
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setRapidMode((r) => !r);
              setRapidIndex(0);
            }}
            className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
          >
            {rapidMode ? 'Exit Rapid Revision' : 'Rapid Revision Mode'}
          </button>
        </div>
      </div>

      {daily && (
        <div className="p-5 rounded-xl bg-slate-900 text-white border border-slate-800">
          <div className="text-xs font-semibold text-teal-300">Daily One-Liner Challenge</div>
          <p className="mt-1.5 text-sm sm:text-base font-medium leading-relaxed">
            {daily.question ? `${daily.question} — ${daily.answer}` : daily.fact}
          </p>
          <div className="text-xs text-slate-400 mt-2">
            <span>{daily.subject}</span>
            <span className="mx-2" aria-hidden="true">·</span>
            <span>{daily.topic}</span>
            {daily.numericalValue && (
              <>
                <span className="mx-2" aria-hidden="true">·</span>
                <span className="font-mono text-teal-300">{daily.numericalValue}</span>
              </>
            )}
          </div>
        </div>
      )}

      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <input
            aria-label="Search one-liners"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setRapidIndex(0);
            }}
            placeholder="Search one-liners, numerical values, pearls..."
            className="flex-1 min-w-[220px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-xs sm:text-sm"
          />
          <select
            aria-label="Filter one-liners by difficulty"
            value={selectedDifficulty}
            onChange={(e) => {
              setSelectedDifficulty(e.target.value);
              setRapidIndex(0);
            }}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
          >
            {['All', 'Easy', 'Moderate', 'Difficult', 'Very Difficult'].map((d) => (
              <option key={d} value={d}>
                {d === 'All' ? 'All Difficulties' : d}
              </option>
            ))}
          </select>
          <span className="text-slate-500 dark:text-slate-400 tabular-nums">
            Showing <strong>{filtered.length}</strong> items
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          {subjects.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => {
                onSelectSubject(s);
                setRapidIndex(0);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 ${
                selectedSubject === s
                  ? 'bg-slate-900 text-white dark:bg-teal-600'
                  : 'bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {!isPremium && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-amber-400/70 dark:border-amber-700 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400 uppercase">
              <Lock className="w-3.5 h-3.5" />
              <span>Premium Bank Preview</span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Free accounts preview the first 5 One-Liners. Upgrade to Premium via Easypaisa to unlock all{' '}
              <strong>{published.length}</strong> high-yield One-Liners and Rapid Revision mode.
            </p>
          </div>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('subscriptions')}
              className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
            >
              Upgrade to Premium
            </button>
          )}
        </div>
      )}

      {rapidMode && isPremium && filtered.length > 0 ? (
        (() => {
          const cur = filtered[rapidIndex % filtered.length];
          return (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-4">
              <div className="text-xs font-semibold text-teal-700 dark:text-teal-400">
                <span>{cur.subject}</span>
                <span className="mx-2" aria-hidden="true">·</span>
                <span>{cur.topic}</span>
                <span className="mx-2" aria-hidden="true">·</span>
                <span>{cur.difficulty || `Level ${cur.difficultyLevel}`}</span>
              </div>
              <p className="text-lg font-semibold text-slate-900 dark:text-white max-w-2xl mx-auto">
                {cur.question ? `Q: ${cur.question}` : cur.fact}
              </p>
              {cur.answer && (
                <p className="text-base font-medium text-teal-700 dark:text-teal-300 max-w-2xl mx-auto">
                  A: {cur.answer}
                </p>
              )}
              {cur.explanation && (
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 max-w-2xl mx-auto">
                  Explanation: {cur.explanation}
                </p>
              )}
              {cur.numericalValue && (
                <p className="text-xs font-mono text-slate-600 dark:text-slate-300">
                  Key Value: {cur.numericalValue}
                </p>
              )}
              {cur.pearl && (
                <p className="text-xs text-slate-500 dark:text-slate-400">Pearl: {cur.pearl}</p>
              )}
              <p className="text-xs text-slate-400">
                Reference: <em>{cur.reference}</em>
              </p>
              <div className="flex items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setRapidIndex((i) => (i - 1 + filtered.length) % filtered.length)}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                >
                  Previous
                </button>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {(rapidIndex % filtered.length) + 1} / {filtered.length}
                </span>
                <button
                  type="button"
                  onClick={() => setRapidIndex((i) => (i + 1) % filtered.length)}
                  className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold"
                >
                  Next Pearl
                </button>
              </div>
            </div>
          );
        })()
      ) : (
        <div className="grid md:grid-cols-2 gap-3">
          {(isPremium ? filtered : filtered.slice(0, 5)).map((o) => {
            const bookmarked = state.bookmarks.oneLiners.includes(o.id);
            return (
              <div
                key={o.id}
                className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex items-start justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-teal-700 dark:text-teal-400">
                    <span>{o.subject}</span>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span>{o.topic}</span>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span className="text-slate-500 dark:text-slate-400 font-normal">
                      {o.difficulty || `Level ${o.difficultyLevel}`}
                    </span>
                  </div>
                  {o.question && o.answer ? (
                    <div className="space-y-1 text-sm">
                      <p className="font-semibold text-slate-900 dark:text-white">Q: {o.question}</p>
                      <p className="text-slate-700 dark:text-slate-200">A: {o.answer}</p>
                      {o.explanation && (
                        <p className="text-xs text-slate-600 dark:text-slate-300">{o.explanation}</p>
                      )}
                    </div>
                  ) : (
                    <p className="text-sm text-slate-800 dark:text-slate-200">{o.fact}</p>
                  )}
                  {o.numericalValue && (
                    <div className="text-xs font-mono text-teal-700 dark:text-teal-400">
                      Value: {o.numericalValue}
                    </div>
                  )}
                  {o.pearl && (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      <strong>Pearl:</strong> {o.pearl}
                    </p>
                  )}
                  <div className="text-xs text-slate-400">
                    Ref: <em>{o.reference}</em>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label={bookmarked ? `Remove bookmark for ${o.id}` : `Bookmark ${o.id}`}
                  onClick={() => onToggleBookmarkOneLiner(o.id)}
                  className="text-base shrink-0 px-1.5 py-0.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {bookmarked ? '★' : '☆'}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const LibraryView: React.FC<{ state: AppState }> = ({ state }) => (
  <div className="space-y-5">
    <div>
      <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Structured Medical Library</h1>
      <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
        Recognized standard textbook &amp; curriculum references — original summaries and attributed references only.
      </p>
    </div>
    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {state.library.map((b) => (
        <div
          key={b.title}
          className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-2"
        >
          <div className="text-xs font-semibold text-teal-700 dark:text-teal-400">
            <span>{b.specialty}</span>
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span>{b.edition}</span>
          </div>
          <h3 className="font-bold text-base text-slate-900 dark:text-white">{b.title}</h3>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{b.summary}</p>
        </div>
      ))}
    </div>
  </div>
);

export const ProgressView: React.FC<{
  state: AppState;
  stats: ComputedStats;
  adminToken?: string | null;
}> = ({ state, stats, adminToken }) => {
  const [dbAnalytics, setDbAnalytics] = useState<ResponseAnalyticsSummary | null>(null);
  const [loadingDb, setLoadingDb] = useState(false);

  const userEmail = (state.user.email || '').trim().toLowerCase();
  const effectiveUserId = userEmail || (state.user.name || 'student-guest').trim();

  useEffect(() => {
    let active = true;
    const qs = new URLSearchParams();
    if (userEmail) {
      qs.set('email', userEmail);
    } else if (effectiveUserId) {
      qs.set('userId', effectiveUserId);
    }
    setLoadingDb(true);
    void fetch(`/api/analytics/responses?${qs.toString()}`, {
      credentials: 'same-origin',
      headers: adminToken ? { Authorization: `Bearer ${adminToken}` } : undefined,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: ResponseAnalyticsSummary | null) => {
        if (active && data) setDbAnalytics(data);
      })
      .catch(() => {
        /* ignore transient analytics error */
      })
      .finally(() => {
        if (active) setLoadingDb(false);
      });
    return () => {
      active = false;
    };
  }, [userEmail, effectiveUserId, adminToken, state.userAnswers.length]);

  const subjectRows =
    dbAnalytics && dbAnalytics.bySubject.length > 0
      ? dbAnalytics.bySubject.map((s) => ({
          subject: s.key,
          acc: s.accuracyPct,
          total: s.attempts,
          correct: s.correct,
        }))
      : Object.entries(stats.bySubject).map(([subject, d]) => ({
          subject,
          acc: Math.round((d.correct / d.total) * 100),
          total: d.total,
          correct: d.correct,
        }));

  const topicRows = dbAnalytics?.byTopic || [];
  const yearRows = dbAnalytics?.byYear || [];
  const dailyRows = dbAnalytics?.dailyActivity || [];
  const monthlyRows = dbAnalytics?.monthlyActivity || [];
  const totalAttempts = dbAnalytics?.totalAttempts ?? stats.totalAttempted;
  const correctAttempts = dbAnalytics?.correctAttempts ?? stats.correctCount;
  const incorrectAttempts = dbAnalytics?.incorrectAttempts ?? stats.incorrectCount;
  const accuracyPct = dbAnalytics?.overallAccuracyPct ?? stats.accuracy;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            My Learning Progress &amp; Analytics
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Scoped strictly to account{' '}
            <strong className="text-slate-800 dark:text-slate-200">
              {userEmail || state.user.name || 'Guest Learner'}
            </strong>{' '}
            using live database &amp; session attempt records.
          </p>
        </div>
        {loadingDb && (
          <span className="text-xs font-mono text-slate-500 dark:text-slate-400">Syncing DB analytics...</span>
        )}
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-slate-500 dark:text-slate-400">Total Questions Attempted</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
            {totalAttempts.toLocaleString()}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-slate-500 dark:text-slate-400">Correct Answers</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-teal-700 dark:text-teal-400 mt-1">
            {correctAttempts.toLocaleString()}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-slate-500 dark:text-slate-400">Incorrect Answers</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400 mt-1">
            {incorrectAttempts.toLocaleString()}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-slate-500 dark:text-slate-400">Overall Accuracy</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
            {accuracyPct}%
          </div>
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-5">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <h3 className="font-bold text-base text-slate-900 dark:text-white">Subject-Wise Accuracy (%)</h3>
          {subjectRows.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
              No subject attempts recorded yet. Complete MCQs in Practice or Exam mode to view subject accuracy bars.
            </div>
          ) : (
            <div className="space-y-3" data-testid="subject-accuracy-chart">
              {subjectRows.map((item) => (
                <div key={item.subject} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">{item.subject}</span>
                    <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {item.acc}% ({item.correct}/{item.total})
                    </span>
                  </div>
                  <div className="w-full h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${item.acc >= 70 ? 'bg-teal-600' : 'bg-amber-600'}`}
                      style={{ width: `${Math.max(4, item.acc)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <h3 className="font-bold text-base text-slate-900 dark:text-white">Topic-Wise Performance</h3>
          {topicRows.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
              No topic-level history recorded yet for this account.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1" data-testid="topic-accuracy-chart">
              {topicRows.slice(0, 15).map((t) => (
                <div key={t.key} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">{t.key}</span>
                    <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400 shrink-0">
                      {t.accuracyPct}% ({t.correct}/{t.attempts})
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${t.accuracyPct >= 70 ? 'bg-teal-600' : 'bg-amber-600'}`}
                      style={{ width: `${Math.max(4, t.accuracyPct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Daily (14d) & Monthly (12m) Activity + Academic Level Breakdown */}
      <div className="grid lg:grid-cols-3 gap-5">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
          <h3 className="font-bold text-base text-slate-900 dark:text-white">Daily Activity (14 Days)</h3>
          {dailyRows.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">No daily practice attempts recorded yet.</p>
          ) : (
            <div className="space-y-2 text-xs max-h-60 overflow-y-auto pr-1">
              {dailyRows.map((d) => (
                <div
                  key={d.date}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 tabular-nums"
                >
                  <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">{d.date}</span>
                  <span className="font-mono text-slate-600 dark:text-slate-300">
                    {d.attempts} Qs · {d.accuracyPct}% acc
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
          <h3 className="font-bold text-base text-slate-900 dark:text-white">Monthly Activity (12 Months)</h3>
          {monthlyRows.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">No monthly activity recorded yet.</p>
          ) : (
            <div className="space-y-2 text-xs max-h-60 overflow-y-auto pr-1">
              {monthlyRows.map((m) => (
                <div
                  key={m.month}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 tabular-nums"
                >
                  <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">{m.month}</span>
                  <span className="font-mono text-slate-600 dark:text-slate-300">
                    {m.attempts} Qs · {m.accuracyPct}% acc
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
          <h3 className="font-bold text-base text-slate-900 dark:text-white">Recent Exam Attempts</h3>
          {state.examAttempts.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">No timed exams completed yet.</p>
          ) : (
            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {state.examAttempts.slice(0, 8).map((e) => (
                <div
                  key={e.id}
                  className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-center justify-between text-xs gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-white truncate">{e.title}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {new Date(e.timestamp).toLocaleString()}
                    </div>
                  </div>
                  <span className="font-bold font-mono tabular-nums text-teal-700 dark:text-teal-400 shrink-0">
                    {e.scorePct}%
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {yearRows.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
          <h3 className="font-bold text-base text-slate-900 dark:text-white">Academic Level Performance</h3>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
            {yearRows.map((y) => (
              <div
                key={y.key}
                className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 tabular-nums"
              >
                <span className="font-semibold text-slate-900 dark:text-white truncate">{y.key}</span>
                <span className="font-mono text-slate-600 dark:text-slate-300 shrink-0">
                  {y.correct}/{y.attempts} ({y.accuracyPct}%)
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

interface ProfileViewProps {
  user: UserProfile;
  isPremium: boolean;
  isOwner?: boolean;
  todayAnswers: number;
  subscriptionStatus: UserSubscriptionStatusResponse | null;
  studentSignedIn: boolean;
  onSaveProfile: (updated: UserProfile) => void;
  onStudentAuthenticate: (payload: {
    name: string;
    email: string;
    academicLevel: string;
    passcode: string;
  }) => Promise<{ ok: boolean; error?: string; account?: StudyAccountPublic }>;
  onStudentSignOut: () => void;
  onNavigate: (tab: NavTab) => void;
  onResetAll: () => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  user,
  isPremium,
  isOwner = false,
  todayAnswers,
  subscriptionStatus,
  studentSignedIn,
  onSaveProfile,
  onStudentAuthenticate,
  onStudentSignOut,
  onNavigate,
  onResetAll,
}) => {
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [level, setLevel] = useState(user.level);
  const [role, setRole] = useState<'student' | 'teacher'>(
    user.role === 'teacher' ? 'teacher' : 'student'
  );
  const [dailyTarget, setDailyTarget] = useState(user.dailyTarget);

  // Student Account Sign-In / Registration state
  const [authName, setAuthName] = useState(user.name === 'Guest Learner' ? '' : user.name);
  const [authEmail, setAuthEmail] = useState(user.email || '');
  const [authLevel, setAuthLevel] = useState(user.level || '4th Year MBBS');
  const [authPasscode, setAuthPasscode] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    setName(user.name);
    setEmail(user.email);
    setLevel(user.level);
    setRole(user.role === 'teacher' ? 'teacher' : 'student');
    setDailyTarget(user.dailyTarget);
    setAuthName(user.name === 'Guest Learner' ? '' : user.name);
    setAuthEmail(user.email || '');
    setAuthLevel(user.level || '4th Year MBBS');
  }, [user.name, user.email, user.level, user.role, user.dailyTarget]);

  const activeSub = subscriptionStatus?.activeSubscription || null;
  const subHistory = subscriptionStatus?.subscriptions || [];
  const paymentRequests = subscriptionStatus?.paymentRequests || [];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveProfile({
      ...user,
      name: name.trim() || 'Learner',
      email: email.trim().toLowerCase(),
      level,
      role,
      dailyTarget: Math.max(5, Number(dailyTarget) || 20),
      loggedIn: true,
    });
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!authEmail.trim() || !authEmail.includes('@')) {
      setAuthError('Enter a valid email address.');
      return;
    }
    if (authPasscode.trim().length < 6) {
      setAuthError('Passcode must be at least 6 characters.');
      return;
    }
    setAuthBusy(true);
    try {
      const res = await onStudentAuthenticate({
        name: authName.trim() || user.name || 'Student Learner',
        email: authEmail.trim().toLowerCase(),
        academicLevel: authLevel,
        passcode: authPasscode.trim(),
      });
      if (!res.ok) {
        setAuthError(res.error || 'Authentication failed.');
        return;
      }
      setAuthPasscode('');
    } finally {
      setAuthBusy(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      {/* Secure Student Account Sign-In / Registration */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Learner Account Sign-In &amp; Registration
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Each learner account keeps its own isolated progress, bookmarks, and Easypaisa membership records.
            </p>
          </div>
          {studentSignedIn && (
            <button
              type="button"
              onClick={onStudentSignOut}
              className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Sign Out Account
            </button>
          )}
        </div>

        {studentSignedIn ? (
          <div className="p-3.5 rounded-lg bg-teal-50 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800 text-xs text-teal-900 dark:text-teal-200 flex flex-wrap items-center justify-between gap-2">
            <span>
              Signed in as <strong>{user.name}</strong> ({user.email}) · Progress isolated per account.
            </span>
            <span className="font-mono font-semibold uppercase">Session Active</span>
          </div>
        ) : (
          <form onSubmit={handleAuthSubmit} className="grid sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-semibold mb-1" htmlFor="auth-name">
                Full Name
              </label>
              <input
                id="auth-name"
                required
                value={authName}
                onChange={(e) => setAuthName(e.target.value)}
                placeholder="Dr. Ayesha Khan"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-sm"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1" htmlFor="auth-email">
                Account Email
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                placeholder="ayesha@example.com"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-sm"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1" htmlFor="auth-level">
                Academic Level
              </label>
              <select
                id="auth-level"
                value={authLevel}
                onChange={(e) => setAuthLevel(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                {[
                  '1st Year MBBS',
                  '2nd Year MBBS',
                  '3rd Year MBBS',
                  '4th Year MBBS',
                  'Final Year MBBS',
                  'House Officer',
                  'FCPS Part 1 Candidate',
                  'PG Resident',
                  'Specialist',
                ].map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1" htmlFor="auth-passcode">
                Passcode (min 6 characters)
              </label>
              <input
                id="auth-passcode"
                type="password"
                required
                minLength={6}
                value={authPasscode}
                onChange={(e) => setAuthPasscode(e.target.value)}
                placeholder="Enter or create passcode"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-sm"
              />
            </div>
            {authError && (
              <div className="sm:col-span-2 p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300">
                {authError}
              </div>
            )}
            <div className="sm:col-span-2 flex justify-end">
              <button
                type="submit"
                disabled={authBusy}
                className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white font-semibold text-xs sm:text-sm"
              >
                {authBusy ? 'Authenticating...' : 'Sign In / Create Learner Account'}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Live Account & Membership Card */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">User Profile &amp; Account</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Membership Status:{' '}
              <strong className={isPremium || isOwner ? 'text-teal-700 dark:text-teal-400' : 'text-slate-800 dark:text-slate-200'}>
                {isOwner
                  ? 'Owner / Administrator Full Access (Unrestricted)'
                  : isPremium
                    ? `Premium (${activeSub?.planName || user.plan})`
                    : 'Free'}
              </strong>
              {!isOwner && activeSub && (
                <span> · Expires {new Date(activeSub.expiresAt).toLocaleDateString()}</span>
              )}
              {!isPremium && !isOwner && (
                <span> · Daily quota: {Math.min(todayAnswers, FREE_DAILY_MCQ_LIMIT)}/{FREE_DAILY_MCQ_LIMIT} MCQs today</span>
              )}
            </p>
          </div>
          {!isOwner && (
            <button
              type="button"
              onClick={() => onNavigate('subscriptions')}
              className="px-3.5 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
            >
              {isPremium ? 'Manage Subscription' : 'Upgrade to Premium'}
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-sm">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold mb-1" htmlFor="prof-name">
                Full Name
              </label>
              <input
                id="prof-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1" htmlFor="prof-email">
                Email Address (Used for Subscription Verification)
              </label>
              <input
                id="prof-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="doctor@example.com"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1" htmlFor="prof-level">
                Educational Level / Specialty
              </label>
              <select
                id="prof-level"
                value={level}
                onChange={(e) => setLevel(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                {[
                  '1st Year MBBS',
                  '2nd Year MBBS',
                  '3rd Year MBBS',
                  '4th Year MBBS',
                  'Final Year MBBS',
                  'House Officer',
                  'FCPS Part 1 Candidate',
                  'PG Resident',
                  'Specialist',
                ].map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1" htmlFor="prof-role">
                Learning Track Role
              </label>
              <select
                id="prof-role"
                value={role}
                onChange={(e) => setRole(e.target.value as 'student' | 'teacher')}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                {(['student', 'teacher'] as const).map((r) => (
                  <option key={r} value={r}>
                    {r.toUpperCase()}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1" htmlFor="prof-target">
                Daily MCQ Target
              </label>
              <input
                id="prof-target"
                type="number"
                min={5}
                max={200}
                value={dailyTarget}
                onChange={(e) => setDailyTarget(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent tabular-nums"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="submit"
              className="px-5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-teal-600 text-white font-semibold"
            >
              Save Profile
            </button>
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold"
            >
              Administrator Console
            </button>
            <button
              type="button"
              onClick={onResetAll}
              className="px-4 py-2 rounded-lg text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800 font-semibold ml-auto"
            >
              Reset Account Progress
            </button>
          </div>
        </form>
      </div>

      {/* Subscription & Payment History in Profile */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-3">
        <h2 className="font-bold text-base text-slate-900 dark:text-white">
          Subscription &amp; Easypaisa Payment History
        </h2>
        {subHistory.length === 0 && paymentRequests.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            No subscription records or payment requests linked to {user.email || 'this profile'} yet.
          </p>
        ) : (
          <div className="space-y-2 text-xs">
            {subHistory.map((s) => (
              <div
                key={s.id}
                className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2"
              >
                <div>
                  <span className="font-bold text-slate-900 dark:text-white">{s.planName}</span>{' '}
                  <span className="text-slate-500 dark:text-slate-400">
                    ({new Date(s.startDate).toLocaleDateString()} →{' '}
                    {new Date(s.expiresAt).toLocaleDateString()})
                  </span>
                </div>
                <span className="font-semibold uppercase text-teal-700 dark:text-teal-400">{s.status}</span>
              </div>
            ))}
            {paymentRequests.map((r) => (
              <div
                key={r.id}
                className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2"
              >
                <div>
                  <span className="font-semibold">Easypaisa TID {r.transactionId}</span> · {r.planName} (PKR{' '}
                  {r.amountPkr.toLocaleString()})
                </div>
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  {getLatestPaymentStatusLabel(r)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
