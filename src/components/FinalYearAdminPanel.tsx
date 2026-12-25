import React, { useCallback, useEffect, useState } from 'react';
import { FINAL_YEAR_100K_SUBJECTS, FINAL_YEAR_100K_TARGET } from '../data/finalYear100kPlan';
import type { FinalYear100kStats } from '../types/medical';

interface FinalYearAdminPanelProps {
  adminToken: string | null;
  onRefreshBank: () => Promise<void>;
  onNotify: (msg: string, type?: 'info' | 'success' | 'warn' | 'error') => void;
}

export const FinalYearAdminPanel: React.FC<FinalYearAdminPanelProps> = ({
  adminToken,
  onRefreshBank,
  onNotify,
}) => {
  const [stats, setStats] = useState<FinalYear100kStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [defaultSubject, setDefaultSubject] = useState<string>('General Surgery');
  const [batchSize, setBatchSize] = useState<number>(1000);
  const [resumeOffset, setResumeOffset] = useState<number>(0);
  const [sourceName, setSourceName] = useState<string>('final_year_batch.json');
  const [rawBatchText, setRawBatchText] = useState<string>('');
  const [importing, setImporting] = useState(false);
  const [lastReport, setLastReport] = useState<{
    inserted: number;
    duplicates: number;
    invalid: number;
    batchId: string;
    errors: Array<{ index: number; id?: string; errors: string[] }>;
  } | null>(null);

  const authHeaders = useCallback((): Record<string, string> => {
    const h: Record<string, string> = {
      'Content-Type': 'application/json',
      'x-requested-with': 'XMLHttpRequest',
    };
    if (adminToken) h.Authorization = `Bearer ${adminToken}`;
    return h;
  }, [adminToken]);

  const loadStats = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/final-year/stats', {
        credentials: 'same-origin',
        headers: adminToken ? { Authorization: `Bearer ${adminToken}` } : undefined,
      });
      if (res.ok) {
        const data = (await res.json()) as FinalYear100kStats;
        setStats(data);
      }
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  }, [adminToken]);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSourceName(file.name);
    const text = await file.text();
    setRawBatchText(text);
    onNotify(`Loaded ${file.name} (${text.length.toLocaleString()} bytes) ready for validation.`, 'info');
  };

  const handleImportBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rawBatchText.trim()) {
      onNotify('Upload or paste a JSON, JSONL, or CSV batch first.', 'warn');
      return;
    }
    setImporting(true);
    try {
      const res = await fetch('/api/final-year/import-batch', {
        method: 'POST',
        credentials: 'same-origin',
        headers: authHeaders(),
        body: JSON.stringify({
          sourceName,
          defaultSubject,
          batchSize,
          resumeFromIndex: resumeOffset,
          rawText: rawBatchText,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Batch import failed (${res.status})`);
      }
      setLastReport({
        inserted: data.inserted,
        duplicates: data.duplicates,
        invalid: data.invalid,
        batchId: data.checkpoint?.batchId || '',
        errors: Array.isArray(data.validationErrors) ? data.validationErrors : [],
      });
      setStats(data.stats);
      await onRefreshBank();
      onNotify(
        `Batch ${data.checkpoint?.batchId}: ${data.inserted} published, ${data.duplicates} duplicates blocked, ${data.invalid} invalid.`,
        data.inserted > 0 ? 'success' : 'warn'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Batch import failed.', 'error');
    } finally {
      setImporting(false);
    }
  };

  return (
    <section
      aria-label="Final Year MBBS 100,000 Question Bank Admin"
      className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Final Year MBBS — 100,000 MCQ Bank (Manual Batch Pipeline)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Exact verified SQLite counts across all 12 subjects. Validated MCQs publish automatically on import. Owner/Admin has unrestricted free access.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadStats()}
          className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
        >
          Refresh Counts
        </button>
      </div>

      {/* Top KPI Row */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
        <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
          <div className="text-slate-500">Verified Published</div>
          <div className="text-lg font-bold font-mono tabular-nums text-teal-700 dark:text-teal-400 mt-0.5">
            {loading ? '...' : (stats?.totalPublished ?? 0).toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-400">/ {FINAL_YEAR_100K_TARGET.toLocaleString()}</div>
        </div>
        <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
          <div className="text-slate-500">Draft / Pending</div>
          <div className="text-lg font-bold font-mono tabular-nums mt-0.5">
            {(stats?.totalDraft ?? 0).toLocaleString()}
          </div>
        </div>
        <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
          <div className="text-slate-500">Needs Correction</div>
          <div className="text-lg font-bold font-mono tabular-nums text-rose-600 mt-0.5">
            {(stats?.totalNeedsCorrection ?? 0).toLocaleString()}
          </div>
        </div>
        <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
          <div className="text-slate-500">Unassigned Allied</div>
          <div className="text-lg font-bold font-mono tabular-nums text-amber-600 mt-0.5">
            {(stats?.unassignedAlliedClinical ?? 0).toLocaleString()}
          </div>
        </div>
        <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
          <div className="text-slate-500">Duplicates Blocked</div>
          <div className="text-lg font-bold font-mono tabular-nums mt-0.5">
            {(stats?.duplicatesBlocked ?? 0).toLocaleString()}
          </div>
        </div>
        <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
          <div className="text-slate-500">Student Attempts</div>
          <div className="text-lg font-bold font-mono tabular-nums mt-0.5">
            {(stats?.studentAttempts ?? 0).toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-400">{stats?.studentAccuracyPct ?? 0}% accuracy</div>
        </div>
      </div>

      {/* 12-Subject Verified Table */}
      <div className="overflow-x-auto border border-slate-200 dark:border-slate-700 rounded-lg">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
            <tr>
              <th className="py-2 px-3">Subject</th>
              <th className="py-2 px-2 text-right">Target</th>
              <th className="py-2 px-2 text-right">Published</th>
              <th className="py-2 px-2 text-right">Draft</th>
              <th className="py-2 px-2 text-right">Remaining</th>
              <th className="py-2 px-3 w-40">Progress</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {(stats?.bySubject || FINAL_YEAR_100K_SUBJECTS.map((s) => ({ ...s, total: 0, published: 0, draft: 0, needsCorrection: 0, unclassified: 0, remaining: s.target, pct: 0 }))).map((row) => (
              <tr key={row.subject}>
                <td className="py-2 px-3 font-semibold text-slate-900 dark:text-white">{row.subject}</td>
                <td className="py-2 px-2 text-right font-mono tabular-nums">{row.target.toLocaleString()}</td>
                <td className="py-2 px-2 text-right font-mono tabular-nums font-bold text-teal-700 dark:text-teal-400">
                  {row.published.toLocaleString()}
                </td>
                <td className="py-2 px-2 text-right font-mono tabular-nums">{row.draft.toLocaleString()}</td>
                <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-500">
                  {row.remaining.toLocaleString()}
                </td>
                <td className="py-2 px-3">
                  <div className="flex items-center gap-2">
                    <div className="flex-1 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-teal-600"
                        style={{ width: `${Math.max(row.published > 0 ? 2 : 0, row.pct)}%` }}
                      />
                    </div>
                    <span className="font-mono tabular-nums text-[11px] w-11 text-right">{row.pct}%</span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Resumable Manual Batch Import Form (NO Auto-Generation) */}
      <form
        onSubmit={handleImportBatch}
        className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 space-y-3 text-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-slate-900 dark:text-white">
              Resumable Batch Import (500–1,000 MCQs per batch)
            </h3>
            <p className="text-slate-500 dark:text-slate-400">
              Upload JSON, JSONL, or CSV with 4 options (A–D), verified answer, explanations, pearl, learning objective, and textbook reference (no fabricated page numbers).
            </p>
          </div>
          <label className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-teal-600 text-white font-semibold cursor-pointer">
            Choose File
            <input type="file" accept=".json,.jsonl,.csv,.txt" onChange={handleFileChange} className="hidden" />
          </label>
        </div>

        <div className="grid sm:grid-cols-3 gap-2.5">
          <div>
            <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Default Subject</label>
            <select
              value={defaultSubject}
              onChange={(e) => setDefaultSubject(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            >
              {FINAL_YEAR_100K_SUBJECTS.map((s) => (
                <option key={s.subject} value={s.subject}>
                  {s.subject}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Batch Size</label>
            <input
              type="number"
              min={1}
              max={2500}
              value={batchSize}
              onChange={(e) => setBatchSize(Number(e.target.value) || 1000)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Resume Offset Index</label>
            <input
              type="number"
              min={0}
              value={resumeOffset}
              onChange={(e) => setResumeOffset(Math.max(0, Number(e.target.value) || 0))}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
            />
          </div>
        </div>

        <textarea
          value={rawBatchText}
          onChange={(e) => setRawBatchText(e.target.value)}
          rows={5}
          placeholder='Paste JSON array of validated Final Year MBBS MCQs (or choose a file above)...'
          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-[11px]"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-slate-500">Source: <strong>{sourceName}</strong></span>
          <button
            type="submit"
            disabled={importing || !rawBatchText.trim()}
            className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-40 text-white font-semibold"
          >
            {importing ? 'Validating & Publishing...' : 'Validate & Import Batch'}
          </button>
        </div>

        {lastReport && (
          <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-1.5">
            <div className="font-semibold">
              Checkpoint {lastReport.batchId}:{' '}
              <span className="text-teal-700 dark:text-teal-400">{lastReport.inserted} inserted &amp; published</span> ·{' '}
              {lastReport.duplicates} duplicates blocked · {lastReport.invalid} invalid
            </div>
            {lastReport.errors.length > 0 && (
              <ul className="list-disc pl-5 text-[11px] text-rose-700 dark:text-rose-400 max-h-28 overflow-y-auto">
                {lastReport.errors.slice(0, 10).map((err, i) => (
                  <li key={i}>
                    Row {err.index} {err.id ? `(${err.id})` : ''}: {err.errors.join(' ')}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </form>

      {/* Most Difficult & Most Attempted Questions */}
      <div className="grid md:grid-cols-2 gap-4 text-xs">
        <div className="border border-slate-200 dark:border-slate-700 rounded-lg p-3 space-y-2">
          <h3 className="font-bold text-slate-900 dark:text-white">Most Difficult Questions</h3>
          {!stats || stats.mostDifficultQuestions.length === 0 ? (
            <div className="text-slate-500">No student attempt data yet.</div>
          ) : (
            <ul className="space-y-1">
              {stats.mostDifficultQuestions.slice(0, 5).map((q) => (
                <li key={q.mcqId} className="flex items-center justify-between gap-2">
                  <span className="font-mono truncate">{q.mcqId} · {q.subject}</span>
                  <span className="font-mono font-bold text-rose-600 shrink-0">{q.accuracyPct}% ({q.attempts})</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="border border-slate-200 dark:border-slate-700 rounded-lg p-3 space-y-2">
          <h3 className="font-bold text-slate-900 dark:text-white">Most Attempted Questions</h3>
          {!stats || stats.mostAttemptedQuestions.length === 0 ? (
            <div className="text-slate-500">No student attempt data yet.</div>
          ) : (
            <ul className="space-y-1">
              {stats.mostAttemptedQuestions.slice(0, 5).map((q) => (
                <li key={q.mcqId} className="flex items-center justify-between gap-2">
                  <span className="font-mono truncate">{q.mcqId} · {q.subject}</span>
                  <span className="font-mono font-bold text-teal-700 dark:text-teal-400 shrink-0">{q.attempts} attempts</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Resumable Checkpoints History */}
      {stats && stats.checkpoints.length > 0 && (
        <div className="border border-slate-200 dark:border-slate-700 rounded-lg p-3 space-y-2 text-xs">
          <h3 className="font-bold text-slate-900 dark:text-white">Import Batch Checkpoints</h3>
          <div className="max-h-40 overflow-y-auto space-y-1">
            {stats.checkpoints.slice(0, 15).map((cp) => (
              <div key={cp.batchId} className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] border-b border-slate-100 dark:border-slate-800 pb-1">
                <span>{cp.batchId} · {cp.sourceName}</span>
                <span>+{cp.inserted} published · {cp.duplicates} dup · {cp.invalid} inv · {cp.status}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
