import React, { useCallback, useEffect, useState } from 'react';
import {
  ACADEMIC_LEVELS,
  ALL_SPECIALTIES,
  DIFFICULTY_LEVELS,
  MBBS_YEAR_TARGETS,
  Q_COLLECTIONS,
  QUESTION_TYPES,
} from '../data/curriculum';
import {
  FIRST_YEAR_DIFFICULTY_PLAN,
  FIRST_YEAR_MBBS_SUBJECTS,
  FIRST_YEAR_MBBS_TARGET_TOTAL,
} from '../data/firstYearMbbs';
import {
  FCPS1_ONELINER_SUBJECTS,
  FCPS1_ONELINER_TARGET_TOTAL,
} from '../data/fcps1OneLinerPlan';
import type {
  AdminAuthStatus,
  AppState,
  BankStatsResponse,
  DbIntegrityReport,
  DifficultyLabel,
  McqAccessTier,
  McqClassificationStatus,
  McqCourse,
  McqItem,
  NavTab,
  OneLinerItem,
  QuestionWorkflowStatus,
  ResponseAnalyticsSummary,
  SubjectAnalyticsResponse,
  SubscriptionPaymentRequest,
  SubscriptionPlanConfig,
  SubscriptionRecord,
} from '../types/medical';
import { FinalYearAdminPanel } from './FinalYearAdminPanel';

interface QuestionRow {
  itemType: 'mcq' | 'oneliner';
  item: McqItem | OneLinerItem;
}

interface AdminSubscriptionOverview {
  plans: SubscriptionPlanConfig[];
  paymentRequests: SubscriptionPaymentRequest[];
  subscriptions: SubscriptionRecord[];
}

interface AdminPanelViewProps {
  state: AppState;
  bankStats: BankStatsResponse | null;
  adminToken: string | null;
  adminAuthStatus: AdminAuthStatus;
  onAdminAuthSuccess: (token: string, status: AdminAuthStatus) => void;
  onAdminLogout: () => Promise<void>;
  onNavigate?: (tab: NavTab) => void;
  onOpenMcq?: (mcqId: string, ctx?: { collection?: string; academicLevel?: string; subject?: string }) => void;
  onRefreshBank: () => Promise<void>;
  onRefreshSubscription?: () => Promise<void>;
  onNotify: (msg: string, type?: 'info' | 'success' | 'warn' | 'error') => void;
}

function addDaysDateInput(days: number): string {
  const d = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

export const AdminPanelView: React.FC<AdminPanelViewProps> = ({
  state,
  bankStats,
  adminToken,
  adminAuthStatus,
  onAdminAuthSuccess,
  onAdminLogout,
  onNavigate,
  onOpenMcq,
  onRefreshBank,
  onRefreshSubscription,
  onNotify,
}) => {
  const isAdminAuthed = Boolean(adminToken || adminAuthStatus.ownerAuthenticated);
  const [adminTab, setAdminTab] = useState<'bank' | 'subscriptions' | 'analytics'>('bank');
  const [passcodeInput, setPasscodeInput] = useState('');
  const [confirmPasscodeInput, setConfirmPasscodeInput] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [liveAnalytics, setLiveAnalytics] = useState<ResponseAnalyticsSummary | null>(null);
  const [subjectAnalytics, setSubjectAnalytics] = useState<SubjectAnalyticsResponse | null>(null);
  const [analyticsCourseFilter, setAnalyticsCourseFilter] = useState<string>('All');
  const [dbHealth, setDbHealth] = useState<DbIntegrityReport | null>(null);
  const [loadingHealth, setLoadingHealth] = useState(false);
  const [creatingBackup, setCreatingBackup] = useState(false);

  const adminHeaders = useCallback((): Record<string, string> => {
    const h: Record<string, string> = { 'x-requested-with': 'XMLHttpRequest' };
    if (adminToken) h.Authorization = `Bearer ${adminToken}`;
    return h;
  }, [adminToken]);

  const downloadWithAdminAuth = useCallback(
    async (url: string, filename: string) => {
      if (!isAdminAuthed) {
        onNotify('Sign in as Administrator to export or download backups.', 'error');
        return;
      }
      try {
        const res = await fetch(url, {
          credentials: 'same-origin',
          headers: adminHeaders(),
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || `Download failed (${res.status})`);
        }
        const blob = await res.blob();
        const objectUrl = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = objectUrl;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(objectUrl);
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Download failed.', 'error');
      }
    },
    [isAdminAuthed, adminHeaders, onNotify]
  );

  // Batch generator state
  const [batchCollection, setBatchCollection] = useState('Master_100K_Plan');
  const [batchLevel, setBatchLevel] = useState<string>('1st Year MBBS');
  const [batchSpecialty, setBatchSpecialty] = useState<string>('All (100,000 Plan)');
  const [batchTopic, setBatchTopic] = useState('');
  const [batchType, setBatchType] = useState<'mcq' | 'oneliner'>('mcq');
  const [batchQuestionType, setBatchQuestionType] = useState<string>('Mixed Auto');
  const [batchDiff, setBatchDiff] = useState(0);
  const [batchCount, setBatchCount] = useState(100);
  const [startingJob, setStartingJob] = useState(false);
  const [togglingAutoGen, setTogglingAutoGen] = useState(false);
  const [runningAutoStep, setRunningAutoStep] = useState(false);
  const [togglingFcps1AutoGen, setTogglingFcps1AutoGen] = useState(false);
  const [runningFcps1Step, setRunningFcps1Step] = useState(false);

  // Paginated database explorer state
  const [queueType, setQueueType] = useState<'all' | 'mcq' | 'oneliner'>('all');
  const [queueCourse, setQueueCourse] = useState<'All' | McqCourse>('All');
  const [queueLevel, setQueueLevel] = useState('All');
  const [queueSpecialty, setQueueSpecialty] = useState('All');
  const [queueAccessTier, setQueueAccessTier] = useState<'All' | McqAccessTier>('All');
  const [queueClassification, setQueueClassification] = useState<'All' | McqClassificationStatus>('All');
  const [queueFormat, setQueueFormat] = useState<'All' | '4' | '5'>('All');
  const [queueSearch, setQueueSearch] = useState('');
  const [queuePage, setQueuePage] = useState(1);
  const [queueRows, setQueueRows] = useState<QuestionRow[]>([]);
  const [queueTotal, setQueueTotal] = useState(0);
  const [queueTotalPages, setQueueTotalPages] = useState(1);
  const [loadingQueue, setLoadingQueue] = useState(false);
  const [inspectingMcq, setInspectingMcq] = useState<McqItem | null>(null);
  const [reclassifyingMcq, setReclassifyingMcq] = useState<McqItem | null>(null);
  const [reclassDraft, setReclassDraft] = useState<{
    course: McqCourse;
    collection: string;
    academicLevel: string;
    subject: string;
    specialty: string;
    chapter: string;
    topic: string;
    accessTier: McqAccessTier;
    classificationStatus: McqClassificationStatus;
  }>({
    course: 'MBBS',
    collection: 'MBBS_MCQs',
    academicLevel: '1st Year MBBS',
    subject: 'Anatomy',
    specialty: 'Anatomy',
    chapter: '',
    topic: '',
    accessTier: 'free',
    classificationStatus: 'valid',
  });
  const [savingReclass, setSavingReclass] = useState(false);

  // 200k Expansion, SQLite Storage, Duplicate Scan & Bulk Import state
  const [running200kPopulate, setRunning200kPopulate] = useState(false);
  const [scanningDuplicates, setScanningDuplicates] = useState(false);
  const [duplicateReport, setDuplicateReport] = useState<{
    duplicateGroups: number;
    excessRows: number;
    samples: string[];
  } | null>(null);
  const [bulkFormat, setBulkFormat] = useState<'auto' | 'json' | 'csv'>('auto');
  const [bulkText, setBulkText] = useState('');
  const [importingBulk, setImportingBulk] = useState(false);
  const [bulkResult, setBulkResult] = useState<{
    inserted: number;
    duplicates: number;
    invalid: number;
    batchesCompleted?: number;
    retriesUsed?: number;
    errorSamples?: string[];
  } | null>(null);

  // MBBS 10k KMU Year/Subject/Topic drill-down & populate state
  const [mbbsAdminYear, setMbbsAdminYear] = useState<string>('1st Year MBBS');
  const [mbbsAdminSubject, setMbbsAdminSubject] = useState<string>('All');
  const [mbbsTopicCounts, setMbbsTopicCounts] = useState<Array<{ topic: string; count: number }>>([]);
  const [loadingMbbsTopics, setLoadingMbbsTopics] = useState(false);
  const [runningMbbsPopulate, setRunningMbbsPopulate] = useState(false);

  // Edit modal state (supports both 4-option and 5-option MCQs + One-Liners)
  const [editingRow, setEditingRow] = useState<QuestionRow | null>(null);
  const [editSubject, setEditSubject] = useState('');
  const [editSpecialty, setEditSpecialty] = useState('');
  const [editTopic, setEditTopic] = useState('');
  const [editText, setEditText] = useState('');
  const [editOptions, setEditOptions] = useState<string[]>(['', '', '', '', '']);
  const [editIncorrectExplanations, setEditIncorrectExplanations] = useState<string[]>(['', '', '', '', '']);
  const [editCorrectIndex, setEditCorrectIndex] = useState(0);
  const [editCategory, setEditCategory] = useState('');
  const [editDifficulty, setEditDifficulty] = useState<DifficultyLabel>('Intermediate');
  const [editDifficultyLevel, setEditDifficultyLevel] = useState(2);
  const [editImageFindings, setEditImageFindings] = useState('');
  const [editAnswer, setEditAnswer] = useState('');
  const [editLearningObjective, setEditLearningObjective] = useState('');
  const [editPearl, setEditPearl] = useState('');
  const [editRef, setEditRef] = useState('');
  const [editStatus, setEditStatus] = useState<QuestionWorkflowStatus>('published');

  // Subscriptions & Easypaisa verification console state
  const [subOverview, setSubOverview] = useState<AdminSubscriptionOverview>({
    plans: [],
    paymentRequests: [],
    subscriptions: [],
  });
  const [reqFilter, setReqFilter] = useState<'all' | 'pending' | 'verified' | 'rejected'>('all');
  const [subFilter, setSubFilter] = useState<'all' | 'active' | 'expired' | 'revoked'>('all');
  const [approvalDates, setApprovalDates] = useState<Record<string, string>>({});
  const [subExpiryEdits, setSubExpiryEdits] = useState<Record<string, string>>({});
  const [planDrafts, setPlanDrafts] = useState<Record<string, { pricePkr: number; durationDays: number }>>({});
  const [previewReceipt, setPreviewReceipt] = useState<SubscriptionPaymentRequest | null>(null);
  const [manualName, setManualName] = useState('');
  const [manualEmail, setManualEmail] = useState('');
  const [manualPlanId, setManualPlanId] = useState('monthly');
  const [manualExpiry, setManualExpiry] = useState(addDaysDateInput(30));

  const fetchSubscriptionsOverview = useCallback(async () => {
    if (!isAdminAuthed) return;
    try {
      const res = await fetch('/api/admin/subscriptions', {
        credentials: 'same-origin',
        headers: adminHeaders(),
      });
      if (res.ok) {
        const data = (await res.json()) as AdminSubscriptionOverview;
        setSubOverview(data);
        setPlanDrafts((prev) => {
          const next = { ...prev };
          for (const p of data.plans) {
            if (!next[p.id]) {
              next[p.id] = { pricePkr: p.pricePkr, durationDays: p.durationDays };
            }
          }
          return next;
        });
      }
    } catch {
      /* ignore transient fetch failure */
    }
  }, [isAdminAuthed, adminHeaders]);

  const fetchAnalyticsAndHealth = useCallback(async () => {
    if (!isAdminAuthed) return;
    setLoadingHealth(true);
    try {
      const subQs =
        analyticsCourseFilter !== 'All'
          ? `?course=${encodeURIComponent(analyticsCourseFilter)}`
          : '';
      const [anRes, dbRes, subAnRes] = await Promise.all([
        fetch('/api/analytics/responses', { credentials: 'same-origin', headers: adminHeaders() }),
        fetch('/api/admin/db/health', { credentials: 'same-origin', headers: adminHeaders() }),
        fetch(`/api/analytics/subjects${subQs}`, {
          credentials: 'same-origin',
          headers: adminHeaders(),
        }),
      ]);
      if (anRes.ok) {
        setLiveAnalytics((await anRes.json()) as ResponseAnalyticsSummary);
      }
      if (dbRes.ok) {
        setDbHealth((await dbRes.json()) as DbIntegrityReport);
      }
      if (subAnRes.ok) {
        setSubjectAnalytics((await subAnRes.json()) as SubjectAnalyticsResponse);
      }
    } catch {
      /* ignore transient fetch failure */
    } finally {
      setLoadingHealth(false);
    }
  }, [isAdminAuthed, adminHeaders, analyticsCourseFilter]);

  useEffect(() => {
    void fetchSubscriptionsOverview();
    void fetchAnalyticsAndHealth();
  }, [fetchSubscriptionsOverview, fetchAnalyticsAndHealth]);

  const fetchQueue = useCallback(async () => {
    setLoadingQueue(true);
    try {
      const qs = new URLSearchParams({
        type: queueType,
        status: 'All',
        academicLevel: queueLevel,
        specialty: queueSpecialty,
        classificationStatus: queueClassification,
        q: queueSearch.trim(),
        page: String(queuePage),
        pageSize: '15',
      });
      if (queueCourse !== 'All') {
        qs.set('course', queueCourse);
      }
      if (queueAccessTier !== 'All') {
        qs.set('accessTier', queueAccessTier);
      }
      if (queueFormat !== 'All') {
        qs.set('optionsCount', queueFormat);
      }
      const res = await fetch(`/api/bank/questions?${qs.toString()}`, {
        credentials: 'same-origin',
        headers: adminHeaders(),
      });
      if (res.ok) {
        const data = await res.json();
        setQueueRows(Array.isArray(data.items) ? data.items : []);
        setQueueTotal(Number(data.total) || 0);
        setQueueTotalPages(Number(data.totalPages) || 1);
      }
    } catch {
      /* ignore transient fetch failure */
    } finally {
      setLoadingQueue(false);
    }
  }, [
    queueType,
    queueCourse,
    queueLevel,
    queueSpecialty,
    queueAccessTier,
    queueClassification,
    queueFormat,
    queueSearch,
    queuePage,
    adminHeaders,
  ]);

  useEffect(() => {
    void fetchQueue();
  }, [fetchQueue]);

  const fetchMbbsTopics = useCallback(async () => {
    setLoadingMbbsTopics(true);
    try {
      const qs = new URLSearchParams({
        year: mbbsAdminYear,
        subject: mbbsAdminSubject,
        page: '1',
        pageSize: '1',
      });
      const res = await fetch(`/api/mbbs-mcqs/questions?${qs.toString()}`, {
        credentials: 'same-origin',
      });
      if (res.ok) {
        const data = await res.json();
        setMbbsTopicCounts(Array.isArray(data.topicCounts) ? data.topicCounts : []);
      }
    } catch {
      /* ignore transient fetch failure */
    } finally {
      setLoadingMbbsTopics(false);
    }
  }, [mbbsAdminYear, mbbsAdminSubject]);

  useEffect(() => {
    void fetchMbbsTopics();
  }, [fetchMbbsTopics, bankStats?.mbbs10k?.publishedTotal]);

  // Poll stats and queue while autonomous loop or any background job is actively running
  const hasRunningJob = Boolean(
    bankStats?.autoGenState?.running ||
      bankStats?.fcps1OneLiners?.autoGenState?.running ||
      bankStats?.jobs?.some((j) => j.status === 'running')
  );
  useEffect(() => {
    if (!hasRunningJob) return;
    const id = window.setInterval(() => {
      void onRefreshBank();
      void fetchQueue();
    }, 3000);
    return () => window.clearInterval(id);
  }, [hasRunningJob, onRefreshBank, fetchQueue]);

  const totalTargetMcqs =
    bankStats?.expansion200k?.combinedTarget ??
    bankStats?.masterPlan?.targetTotal ??
    bankStats?.totalTargetMcqs ??
    Q_COLLECTIONS.filter((c) => c.type === 'mcq').reduce((s, c) => s + c.target, 0);
  const totalTargetOls =
    bankStats?.totalTargetOneLiners ??
    Q_COLLECTIONS.filter((c) => c.type === 'oneliner').reduce((s, c) => s + c.target, 0);

  const mcqTotal = bankStats?.mcqs.total ?? state.mcqs.length;
  const olTotal = bankStats?.oneLiners.total ?? state.oneLiners.length;
  const duplicatesBlocked = bankStats?.duplicatesBlocked ?? state.duplicatesBlocked;
  const pendingSubCount = subOverview.paymentRequests.filter((r) => r.status === 'pending').length;
  const activeSubCount = subOverview.subscriptions.filter((s) => s.status === 'active').length;

  const startJobRequest = async (payload: {
    collection: string;
    academicLevel: string;
    specialty: string;
    subject: string;
    topic: string;
    type: 'mcq' | 'oneliner';
    difficultyLevel: number;
    questionType: string;
    requestedCount: number;
  }) => {
    if (startingJob) return;
    setStartingJob(true);
    try {
      const res = await fetch('/api/bank/jobs', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', ...adminHeaders() },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Failed to start job (${res.status})`);
      }
      await onRefreshBank();
      onNotify(
        `Auto-publishing batch ${data.job?.id} started for ${payload.requestedCount.toLocaleString()} ${payload.type === 'mcq' ? 'MCQs' : 'One-Liners'}.`,
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to start batch job.', 'error');
    } finally {
      setStartingJob(false);
    }
  };

  const handleStartJob = async (e: React.FormEvent) => {
    e.preventDefault();
    await startJobRequest({
      collection: batchCollection,
      academicLevel: batchLevel,
      specialty: batchSpecialty,
      subject: batchSpecialty,
      topic: batchTopic.trim(),
      type: batchType,
      difficultyLevel: batchDiff,
      questionType: batchQuestionType,
      requestedCount: Math.max(1, Number(batchCount) || 10),
    });
  };

  const handleToggleAutoGen = async (nextEnabled: boolean) => {
    if (togglingAutoGen) return;
    setTogglingAutoGen(true);
    try {
      const res = await fetch('/api/bank/autogen/toggle', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', ...adminHeaders() },
        body: JSON.stringify({ enabled: nextEnabled }),
      });
      if (!res.ok) throw new Error('Failed to toggle autonomous engine.');
      await onRefreshBank();
      onNotify(
        nextEnabled ? 'Autonomous 100k MCQ Engine resumed.' : 'Autonomous 100k MCQ Engine paused.',
        'info'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to toggle engine.', 'error');
    } finally {
      setTogglingAutoGen(false);
    }
  };

  const handleRunAutoStep = async () => {
    if (runningAutoStep) return;
    setRunningAutoStep(true);
    try {
      const res = await fetch('/api/bank/autogen/step', {
        method: 'POST',
        credentials: 'same-origin',
        headers: adminHeaders(),
      });
      const data = await res.json();
      await Promise.all([onRefreshBank(), fetchQueue()]);
      if (data.error) {
        onNotify(data.error, 'error');
      } else {
        onNotify(
          `Autonomous batch complete: +${data.inserted || 0} validated 4-option MCQs published directly.`,
          'success'
        );
      }
    } catch {
      onNotify('Failed to run autonomous batch step.', 'error');
    } finally {
      setRunningAutoStep(false);
    }
  };

  const handleToggleFcps1AutoGen = async (nextEnabled: boolean) => {
    if (togglingFcps1AutoGen) return;
    setTogglingFcps1AutoGen(true);
    try {
      const res = await fetch('/api/fcps1-oneliners/autogen/toggle', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', ...adminHeaders() },
        body: JSON.stringify({ enabled: nextEnabled }),
      });
      if (!res.ok) throw new Error('Failed to toggle FCPS-1 One-Liner engine.');
      await onRefreshBank();
      onNotify(
        nextEnabled ? 'FCPS Part 1 One-Liner Engine resumed.' : 'FCPS Part 1 One-Liner Engine paused.',
        'info'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to toggle FCPS-1 One-Liner engine.', 'error');
    } finally {
      setTogglingFcps1AutoGen(false);
    }
  };

  const handleRunFcps1Step = async () => {
    if (runningFcps1Step) return;
    setRunningFcps1Step(true);
    try {
      const res = await fetch('/api/fcps1-oneliners/autogen/step', {
        method: 'POST',
        credentials: 'same-origin',
        headers: adminHeaders(),
      });
      const data = await res.json();
      await Promise.all([onRefreshBank(), fetchQueue()]);
      if (data.error) {
        onNotify(data.error, 'error');
      } else {
        onNotify(
          `FCPS Part 1 One-Liner batch complete: +${data.inserted || 0} published directly.`,
          'success'
        );
      }
    } catch {
      onNotify('Failed to run FCPS Part 1 One-Liner batch step.', 'error');
    } finally {
      setRunningFcps1Step(false);
    }
  };

  const handleJobAction = async (jobId: string, action: 'pause' | 'resume') => {
    try {
      const res = await fetch(`/api/bank/jobs/${jobId}/${action}`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: adminHeaders(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Job action failed');
      await onRefreshBank();
      onNotify(action === 'pause' ? `Job ${jobId} paused.` : `Job ${jobId} resumed.`, 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Job action failed.', 'error');
    }
  };

  const handleDeleteItem = async (id: string) => {
    try {
      const res = await fetch(`/api/bank/questions/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: adminHeaders(),
      });
      if (!res.ok) throw new Error('Delete failed');
      await Promise.all([onRefreshBank(), fetchQueue()]);
      onNotify(`Deleted ${id} from database.`, 'warn');
    } catch {
      onNotify('Failed to delete item.', 'error');
    }
  };

  const handleSavePlan = async (planId: string) => {
    const draft = planDrafts[planId];
    if (!draft) return;
    try {
      const res = await fetch(`/api/subscriptions/plans/${encodeURIComponent(planId)}`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', ...adminHeaders() },
        body: JSON.stringify({
          pricePkr: Number(draft.pricePkr),
          durationDays: Number(draft.durationDays),
        }),
      });
      if (!res.ok) throw new Error('Failed to update plan pricing.');
      await fetchSubscriptionsOverview();
      if (onRefreshSubscription) await onRefreshSubscription();
      onNotify('Subscription plan pricing updated.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Plan update failed.', 'error');
    }
  };

  const handleApproveRequest = async (req: SubscriptionPaymentRequest) => {
    const customExpiry = approvalDates[req.id] || addDaysDateInput(req.durationDays);
    try {
      const res = await fetch(
        `/api/admin/subscriptions/requests/${encodeURIComponent(req.id)}/approve`,
        {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', ...adminHeaders() },
          body: JSON.stringify({ expiresAt: customExpiry }),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to approve payment request.');
      await fetchSubscriptionsOverview();
      if (onRefreshSubscription) await onRefreshSubscription();
      onNotify(`Verified TID ${req.transactionId} & activated Premium for ${req.customerEmail}.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Approval failed.', 'error');
    }
  };

  const handleRejectRequest = async (req: SubscriptionPaymentRequest) => {
    try {
      const res = await fetch(
        `/api/admin/subscriptions/requests/${encodeURIComponent(req.id)}/reject`,
        {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', ...adminHeaders() },
          body: JSON.stringify({
            adminNote: 'Transaction could not be verified on Easypaisa statement.',
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to reject request.');
      await fetchSubscriptionsOverview();
      if (onRefreshSubscription) await onRefreshSubscription();
      onNotify(`Rejected payment request ${req.id}.`, 'warn');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Rejection failed.', 'error');
    }
  };

  const handleUpdateSubscription = async (
    subId: string,
    patch: { status?: 'active' | 'expired' | 'revoked'; expiresAt?: string }
  ) => {
    try {
      const res = await fetch(`/api/admin/subscriptions/${encodeURIComponent(subId)}`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', ...adminHeaders() },
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update subscription.');
      await fetchSubscriptionsOverview();
      if (onRefreshSubscription) await onRefreshSubscription();
      onNotify('Subscription updated.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Subscription update failed.', 'error');
    }
  };

  const handleGrantManualSub = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/admin/subscriptions/manual', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', ...adminHeaders() },
        body: JSON.stringify({
          customerName: manualName.trim(),
          customerEmail: manualEmail.trim(),
          planId: manualPlanId,
          expiresAt: manualExpiry,
          status: 'active',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to grant subscription.');
      setManualName('');
      setManualEmail('');
      await fetchSubscriptionsOverview();
      if (onRefreshSubscription) await onRefreshSubscription();
      onNotify(`Activated Premium subscription for ${manualEmail.trim()}.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Manual grant failed.', 'error');
    }
  };

  const specialtyEntries = Object.entries(bankStats?.bySpecialty || {}).sort(
    (a, b) => b[1].mcqs + b[1].oneLiners - (a[1].mcqs + a[1].oneLiners)
  );

  const filteredRequests = subOverview.paymentRequests.filter(
    (r) => reqFilter === 'all' || r.status === reqFilter
  );
  const filteredSubs = subOverview.subscriptions.filter(
    (s) => subFilter === 'all' || s.status === subFilter
  );

  const autoGen = bankStats?.autoGenState;
  const masterPlan = bankStats?.masterPlan;
  const fcps1Ol = bankStats?.fcps1OneLiners;
  const mbbs10k = bankStats?.mbbs10k;
  const responseAnalytics = bankStats?.responseAnalytics;
  const selectedMbbsYearStats = mbbs10k?.byYear.find((y) => y.year === mbbsAdminYear) || mbbs10k?.byYear[0];

  const handleSyncMbbs10k = async () => {
    if (runningMbbsPopulate) return;
    setRunningMbbsPopulate(true);
    try {
      const res = await fetch('/api/mbbs-mcqs/populate', {
        method: 'POST',
        credentials: 'same-origin',
        headers: adminHeaders(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Sync failed');
      await Promise.all([onRefreshBank(), fetchQueue(), fetchMbbsTopics()]);
      onNotify(
        `MBBS 10k KMU Bank verified: ${(data.mbbs10k?.publishedTotal ?? 0).toLocaleString()} MCQs live.`,
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to verify MBBS 10k bank.', 'error');
    } finally {
      setRunningMbbsPopulate(false);
    }
  };

  const handleAdminAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const isClaimMode = !adminAuthStatus.configured && !adminAuthStatus.envOverride;
    if (passcodeInput.length < 8) {
      setAuthError('Administrator passcode must be at least 8 characters.');
      return;
    }
    if (isClaimMode && passcodeInput !== confirmPasscodeInput) {
      setAuthError('Passcodes do not match.');
      return;
    }
    setAuthSubmitting(true);
    try {
      const endpoint = isClaimMode ? '/api/admin/auth/claim' : '/api/admin/auth/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'x-requested-with': 'XMLHttpRequest',
        },
        body: JSON.stringify({ passcode: passcodeInput }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || (!data.token && !data.ok)) {
        setAuthError(data.error || 'Administrator authentication failed.');
        return;
      }
      setPasscodeInput('');
      setConfirmPasscodeInput('');
      onAdminAuthSuccess(
        data.token || '',
        data.statusInfo || {
          configured: true,
          claimed: true,
          envOverride: adminAuthStatus.envOverride,
          authenticated: true,
          ownerAuthenticated: true,
        }
      );
      onNotify(
        isClaimMode
          ? 'Administrator passcode configured and session unlocked.'
          : 'Administrator session unlocked.',
        'success'
      );
    } catch {
      setAuthError('Network error communicating with authentication server.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  if (!isAdminAuthed) {
    if (adminAuthStatus.checked === false) {
      return (
        <div className="max-w-md mx-auto py-8">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
            Checking administrator session...
          </div>
        </div>
      );
    }
    const isClaimMode = !adminAuthStatus.configured && !adminAuthStatus.envOverride;
    return (
      <div className="max-w-md mx-auto py-8">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-teal-700 dark:text-teal-400">
              Restricted Access
            </div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white mt-1">
              {isClaimMode ? 'First-Run Administrator Setup' : 'Administrator Console Sign-In'}
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
              {isClaimMode
                ? 'No administrator passcode is configured yet. Create an 8+ character passcode to unlock the Question Bank, Subscriptions, Institutes, and SQLite Backup controls.'
                : 'Enter your administrator passcode to unlock unrestricted Question Bank, Easypaisa Subscription, Analytics, Institutes, and SQLite Backup management.'}
            </p>
          </div>

          {authError && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
              {authError}
            </div>
          )}

          <form onSubmit={handleAdminAuthSubmit} className="space-y-3 text-xs">
            <div>
              <label htmlFor="admin-passcode" className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {isClaimMode ? 'New Administrator Passcode (min 8 chars)' : 'Administrator Passcode'}
              </label>
              <input
                id="admin-passcode"
                type="password"
                required
                minLength={8}
                autoComplete={isClaimMode ? 'new-password' : 'current-password'}
                value={passcodeInput}
                onChange={(e) => setPasscodeInput(e.target.value)}
                placeholder="Enter administrator passcode"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>

            {isClaimMode && (
              <div>
                <label
                  htmlFor="admin-passcode-confirm"
                  className="block font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Confirm Administrator Passcode
                </label>
                <input
                  id="admin-passcode-confirm"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={confirmPasscodeInput}
                  onChange={(e) => setConfirmPasscodeInput(e.target.value)}
                  placeholder="Re-enter administrator passcode"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={authSubmitting}
              className="w-full px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-teal-600 dark:hover:bg-teal-700 text-white font-semibold disabled:opacity-50"
            >
              {authSubmitting
                ? 'Verifying...'
                : isClaimMode
                  ? 'Configure Admin Passcode & Unlock'
                  : 'Sign In to Admin Console'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const effectiveAnalytics = liveAnalytics || responseAnalytics;

  return (
    <div className="space-y-6 min-w-0 max-w-full overflow-x-hidden">
      {/* Header & Admin Section Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Admin Console · Bank, Subscriptions &amp; Analytics
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Role: <strong>ADMIN (UNRESTRICTED ACCESS)</strong> · Live SQLite Counts, Easypaisa Verification &amp; Backups
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setAdminTab('bank')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 ${
              adminTab === 'bank'
                ? 'bg-slate-900 text-white dark:bg-teal-600'
                : 'bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
            }`}
          >
            Question Bank &amp; 200k Engine
          </button>
          <button
            type="button"
            onClick={() => {
              setAdminTab('subscriptions');
              void fetchSubscriptionsOverview();
            }}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 tabular-nums ${
              adminTab === 'subscriptions'
                ? 'bg-teal-600 text-white'
                : 'bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
            }`}
          >
            Subscriptions &amp; Easypaisa ({pendingSubCount} Pending)
          </button>
          <button
            type="button"
            onClick={() => {
              setAdminTab('analytics');
              void fetchAnalyticsAndHealth();
            }}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 ${
              adminTab === 'analytics'
                ? 'bg-slate-900 text-white dark:bg-teal-600'
                : 'bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
            }`}
          >
            Analytics &amp; DB Health
          </button>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('institutes')}
              className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              Institutes Directory
            </button>
          )}
          <button
            type="button"
            onClick={() => void downloadWithAdminAuth('/api/bank/export?type=mcq', 'medsurge_mcqs.json')}
            className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold whitespace-nowrap shrink-0"
          >
            Export MCQs
          </button>
          <button
            type="button"
            onClick={() => void onAdminLogout()}
            className="px-3.5 py-2 rounded-lg border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold whitespace-nowrap shrink-0"
          >
            Sign Out Admin
          </button>
        </div>
      </div>

      {adminTab === 'analytics' ? (
        <div className="space-y-6">
          {/* DB Integrity & Hot Backup Controls */}
          <section className="bg-white dark:bg-slate-900 rounded-xl border border-teal-500/40 dark:border-teal-700/60 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-base text-slate-900 dark:text-white">
                  SQLite WAL Health &amp; Hot Backups
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Live PRAGMA integrity verification and atomic VACUUM INTO snapshots stored safely on disk.
                </p>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                <button
                  type="button"
                  disabled={loadingHealth}
                  onClick={() => void fetchAnalyticsAndHealth()}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold whitespace-nowrap"
                >
                  {loadingHealth ? 'Checking...' : 'Refresh Health'}
                </button>
                <button
                  type="button"
                  disabled={creatingBackup}
                  onClick={async () => {
                    setCreatingBackup(true);
                    try {
                      const res = await fetch('/api/admin/db/backup', {
                        method: 'POST',
                        credentials: 'same-origin',
                        headers: adminHeaders(),
                      });
                      const data = await res.json();
                      if (!res.ok) throw new Error(data.error || 'Backup failed');
                      if (data.integrity) setDbHealth(data.integrity as DbIntegrityReport);
                      onNotify(`Hot backup created: ${data.backup?.filename}`, 'success');
                    } catch (err) {
                      onNotify(err instanceof Error ? err.message : 'Backup failed.', 'error');
                    } finally {
                      setCreatingBackup(false);
                    }
                  }}
                  className="px-3.5 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold whitespace-nowrap disabled:opacity-50"
                >
                  {creatingBackup ? 'Creating Snapshot...' : 'Create Hot Backup'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <div className="text-slate-500 dark:text-slate-400">Integrity Check</div>
                <div className="text-base font-bold font-mono text-teal-700 dark:text-teal-400 mt-1 uppercase">
                  {dbHealth?.integrityCheck || '—'}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <div className="text-slate-500 dark:text-slate-400">Journal Mode</div>
                <div className="text-base font-bold font-mono text-slate-900 dark:text-white mt-1 uppercase">
                  {dbHealth?.journalMode || '—'}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <div className="text-slate-500 dark:text-slate-400">DB + WAL Size</div>
                <div className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                  {dbHealth
                    ? `${(((dbHealth.dbBytes || 0) + (dbHealth.walBytes || 0)) / 1048576).toFixed(1)} MB`
                    : '—'}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <div className="text-slate-500 dark:text-slate-400">Saved MCQs</div>
                <div className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                  {(dbHealth?.totalMcqs ?? mcqTotal).toLocaleString()}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <div className="text-slate-500 dark:text-slate-400">Saved One-Liners</div>
                <div className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                  {(dbHealth?.totalOneLiners ?? olTotal).toLocaleString()}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <div className="text-slate-500 dark:text-slate-400">Tracked Responses</div>
                <div className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                  {(dbHealth?.totalResponses ?? 0).toLocaleString()}
                </div>
              </div>
            </div>

            {(dbHealth?.backups?.length ?? 0) > 0 && (
              <div className="space-y-2 text-xs">
                <div className="font-bold text-slate-800 dark:text-slate-200">
                  Available SQLite Snapshots ({dbHealth!.backups.length})
                </div>
                <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                  {dbHealth!.backups.map((b) => (
                    <div
                      key={b.filename}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 tabular-nums"
                    >
                      <div className="min-w-0">
                        <span className="font-mono font-semibold text-slate-900 dark:text-white">
                          {b.filename}
                        </span>
                        <span className="ml-2 text-slate-500 dark:text-slate-400">
                          {(b.sizeBytes / 1048576).toFixed(1)} MB · {new Date(b.createdAt).toLocaleString()}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void downloadWithAdminAuth(
                            `/api/admin/db/backup/download?file=${encodeURIComponent(b.filename)}`,
                            b.filename
                          )
                        }
                        className="px-3 py-1 rounded bg-slate-900 dark:bg-teal-600 text-white font-semibold shrink-0"
                      >
                        Download .db
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Live Aggregated DB Analytics */}
          <section className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-5">
            <div>
              <h2 className="font-bold text-base text-slate-900 dark:text-white">
                Platform-Wide MCQ Response Analytics (SQLite Aggregated)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Real-time student response metrics grouped by Subject, Topic, Academic Level, Difficulty, Day, and Month.
              </p>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <div className="text-slate-500 dark:text-slate-400">Total Persisted Attempts</div>
                <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                  {(effectiveAnalytics?.totalAttempts ?? 0).toLocaleString()}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <div className="text-slate-500 dark:text-slate-400">Correct Answers</div>
                <div className="text-xl font-bold font-mono tabular-nums text-teal-700 dark:text-teal-400 mt-1">
                  {(effectiveAnalytics?.correctAttempts ?? 0).toLocaleString()}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <div className="text-slate-500 dark:text-slate-400">Incorrect Answers</div>
                <div className="text-xl font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400 mt-1">
                  {(effectiveAnalytics?.incorrectAttempts ?? 0).toLocaleString()}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <div className="text-slate-500 dark:text-slate-400">Overall Accuracy</div>
                <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                  {effectiveAnalytics?.overallAccuracyPct ?? 0}%
                </div>
              </div>
            </div>

            <div className="grid lg:grid-cols-2 gap-4 text-xs">
              <div className="space-y-2">
                <h3 className="font-bold text-slate-800 dark:text-slate-200">Subject-Wise Accuracy</h3>
                <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                  {(effectiveAnalytics?.bySubject || []).length === 0 ? (
                    <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/40 text-slate-500">
                      No subject responses recorded yet.
                    </div>
                  ) : (
                    (effectiveAnalytics?.bySubject || []).map((s) => (
                      <div
                        key={s.key}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 tabular-nums"
                      >
                        <span className="font-semibold truncate">{s.key}</span>
                        <span className="font-mono shrink-0">
                          {s.correct}/{s.attempts} ({s.accuracyPct}%)
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="font-bold text-slate-800 dark:text-slate-200">Topic-Wise Performance</h3>
                <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                  {(effectiveAnalytics?.byTopic || []).length === 0 ? (
                    <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/40 text-slate-500">
                      No topic responses recorded yet.
                    </div>
                  ) : (
                    (effectiveAnalytics?.byTopic || []).map((t) => (
                      <div
                        key={t.key}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 tabular-nums"
                      >
                        <span className="font-semibold truncate">{t.key}</span>
                        <span className="font-mono shrink-0">
                          {t.correct}/{t.attempts} ({t.accuracyPct}%)
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="font-bold text-slate-800 dark:text-slate-200">Daily Activity (14 Days)</h3>
                <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                  {(effectiveAnalytics?.dailyActivity || []).length === 0 ? (
                    <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/40 text-slate-500">
                      No daily activity recorded yet.
                    </div>
                  ) : (
                    (effectiveAnalytics?.dailyActivity || []).map((d) => (
                      <div
                        key={d.date}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 tabular-nums"
                      >
                        <span className="font-mono font-semibold">{d.date}</span>
                        <span className="font-mono">
                          {d.attempts} attempts · {d.accuracyPct}% acc
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="font-bold text-slate-800 dark:text-slate-200">Monthly Activity (12 Months)</h3>
                <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                  {(effectiveAnalytics?.monthlyActivity || []).length === 0 ? (
                    <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/40 text-slate-500">
                      No monthly activity recorded yet.
                    </div>
                  ) : (
                    (effectiveAnalytics?.monthlyActivity || []).map((m) => (
                      <div
                        key={m.month}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 tabular-nums"
                      >
                        <span className="font-mono font-semibold">{m.month}</span>
                        <span className="font-mono">
                          {m.attempts} attempts · {m.accuracyPct}% acc
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            {(effectiveAnalytics?.recentUsers?.length ?? 0) > 0 && (
              <div className="space-y-2 text-xs">
                <h3 className="font-bold text-slate-800 dark:text-slate-200">
                  Learner Progress Overview
                </h3>
                <div className="overflow-x-auto border border-slate-200 dark:border-slate-700 rounded-lg">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                      <tr>
                        <th className="py-2 px-3 font-semibold">Learner</th>
                        <th className="py-2 px-3 font-semibold">Email</th>
                        <th className="py-2 px-3 font-semibold">Attempts</th>
                        <th className="py-2 px-3 font-semibold">Correct</th>
                        <th className="py-2 px-3 font-semibold">Wrong</th>
                        <th className="py-2 px-3 font-semibold">Accuracy</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800 tabular-nums">
                      {effectiveAnalytics!.recentUsers.map((u) => (
                        <tr key={u.userId}>
                          <td className="py-2 px-3 font-medium text-slate-900 dark:text-white">{u.userName}</td>
                          <td className="py-2 px-3 font-mono text-slate-600 dark:text-slate-300">
                            {u.userEmail || '—'}
                          </td>
                          <td className="py-2 px-3 font-mono">{u.attempts}</td>
                          <td className="py-2 px-3 font-mono text-teal-700 dark:text-teal-400">{u.correct}</td>
                          <td className="py-2 px-3 font-mono text-rose-600 dark:text-rose-400">{u.incorrect}</td>
                          <td className="py-2 px-3 font-mono font-bold">{u.accuracyPct}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>

          {/* Subject-Wise MCQ & Accuracy Breakdown (SQLite Live) */}
          <section className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-base text-slate-900 dark:text-white">
                  Subject-Wise MCQ &amp; Accuracy Breakdown (SQLite Live)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Real SQLite totals per Course, Academic Level, and Subject including Free/Premium split, unclassified queue, and student attempts.
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <label htmlFor="analytics-course-filter" className="font-semibold text-slate-600 dark:text-slate-300">
                  Course:
                </label>
                <select
                  id="analytics-course-filter"
                  value={analyticsCourseFilter}
                  onChange={(e) => setAnalyticsCourseFilter(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="All">All Courses</option>
                  <option value="MBBS">MBBS</option>
                  <option value="House Officer">House Officer</option>
                  <option value="FCPS Part 1">FCPS Part 1</option>
                  <option value="FCPS Part 2">FCPS Part 2</option>
                  <option value="Postgraduate">Postgraduate</option>
                  <option value="Allied">Allied</option>
                </select>
              </div>
            </div>

            {subjectAnalytics ? (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                    <div className="text-slate-500 dark:text-slate-400">Total MCQs</div>
                    <div className="text-lg font-bold font-mono tabular-nums mt-0.5">
                      {subjectAnalytics.totals.totalMcqs.toLocaleString()}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                    <div className="text-slate-500 dark:text-slate-400">Published MCQs</div>
                    <div className="text-lg font-bold font-mono tabular-nums text-teal-700 dark:text-teal-400 mt-0.5">
                      {subjectAnalytics.totals.publishedMcqs.toLocaleString()}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                    <div className="text-slate-500 dark:text-slate-400">Unclassified</div>
                    <div className="text-lg font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-0.5">
                      {subjectAnalytics.totals.unclassifiedMcqs.toLocaleString()}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                    <div className="text-slate-500 dark:text-slate-400">Total Attempts</div>
                    <div className="text-lg font-bold font-mono tabular-nums mt-0.5">
                      {subjectAnalytics.totals.attemptedCount.toLocaleString()}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                    <div className="text-slate-500 dark:text-slate-400">Subject Accuracy</div>
                    <div className="text-lg font-bold font-mono tabular-nums text-teal-700 dark:text-teal-400 mt-0.5">
                      {subjectAnalytics.totals.accuracyPct}%
                    </div>
                  </div>
                </div>

                <div className="overflow-x-auto max-h-96 overflow-y-auto border border-slate-200 dark:border-slate-700 rounded-lg text-xs">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 sticky top-0">
                      <tr>
                        <th className="py-2 px-3 font-semibold">Course</th>
                        <th className="py-2 px-3 font-semibold">Academic Level</th>
                        <th className="py-2 px-3 font-semibold">Subject</th>
                        <th className="py-2 px-3 font-semibold">Total MCQs</th>
                        <th className="py-2 px-3 font-semibold">Free / Premium</th>
                        <th className="py-2 px-3 font-semibold">Unclassified</th>
                        <th className="py-2 px-3 font-semibold">Attempts</th>
                        <th className="py-2 px-3 font-semibold">Correct / Wrong</th>
                        <th className="py-2 px-3 font-semibold">Accuracy %</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800 tabular-nums">
                      {subjectAnalytics.rows.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="py-4 px-3 text-center text-slate-500">
                            No subject rows found for the selected course filter.
                          </td>
                        </tr>
                      ) : (
                        subjectAnalytics.rows.map((r) => (
                          <tr key={`${r.course}-${r.academicLevel}-${r.subject}`}>
                            <td className="py-2 px-3 font-semibold">{r.course}</td>
                            <td className="py-2 px-3">{r.academicLevel}</td>
                            <td className="py-2 px-3 font-medium text-slate-900 dark:text-white">{r.subject}</td>
                            <td className="py-2 px-3 font-mono">{r.totalMcqs.toLocaleString()}</td>
                            <td className="py-2 px-3 font-mono">
                              {r.freeMcqs.toLocaleString()} / {r.premiumMcqs.toLocaleString()}
                            </td>
                            <td className="py-2 px-3 font-mono text-amber-600 dark:text-amber-400">
                              {r.unclassifiedMcqs.toLocaleString()}
                            </td>
                            <td className="py-2 px-3 font-mono">{r.attemptedCount.toLocaleString()}</td>
                            <td className="py-2 px-3 font-mono">
                              <span className="text-teal-700 dark:text-teal-400">{r.correctCount}</span> /{' '}
                              <span className="text-rose-600 dark:text-rose-400">{r.incorrectCount}</span>
                            </td>
                            <td className="py-2 px-3 font-mono font-bold">{r.accuracyPct}%</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <div className="p-4 text-xs text-slate-500 dark:text-slate-400">
                Loading subject breakdown from SQLite...
              </div>
            )}
          </section>

          <FinalYearAdminPanel
            adminToken={adminToken}
            onRefreshBank={onRefreshBank}
            onNotify={onNotify}
          />
        </div>
      ) : adminTab === 'subscriptions' ? (
        <div className="space-y-6">
          {/* Subscription KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">Pending Easypaisa Requests</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-1">
                {pendingSubCount}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">Active Premium Subscribers</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-teal-700 dark:text-teal-400 mt-1">
                {activeSubCount}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">Verified Requests</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                {subOverview.paymentRequests.filter((r) => r.status === 'verified').length}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">Expired / Revoked</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-600 dark:text-slate-300 mt-1">
                {subOverview.subscriptions.filter((s) => s.status !== 'active').length}
              </div>
            </div>
          </div>

          {/* Plan Pricing Configuration */}
          <section className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div>
              <h2 className="font-bold text-base text-slate-900 dark:text-white">
                Editable Subscription Plan Pricing (PKR)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Updates apply immediately to the student Premium checkout page.
              </p>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              {subOverview.plans.map((p) => {
                const draft = planDrafts[p.id] || { pricePkr: p.pricePkr, durationDays: p.durationDays };
                return (
                  <div
                    key={p.id}
                    className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5"
                  >
                    <div className="font-bold text-sm text-slate-900 dark:text-white">{p.name}</div>
                    <div>
                      <label className="block text-slate-500 dark:text-slate-400 mb-1" htmlFor={`price-${p.id}`}>
                        Price (PKR)
                      </label>
                      <input
                        id={`price-${p.id}`}
                        type="number"
                        min={0}
                        value={draft.pricePkr}
                        onChange={(e) =>
                          setPlanDrafts((prev) => ({
                            ...prev,
                            [p.id]: { ...draft, pricePkr: Number(e.target.value) },
                          }))
                        }
                        className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-500 dark:text-slate-400 mb-1" htmlFor={`days-${p.id}`}>
                        Duration (Days)
                      </label>
                      <input
                        id={`days-${p.id}`}
                        type="number"
                        min={1}
                        value={draft.durationDays}
                        onChange={(e) =>
                          setPlanDrafts((prev) => ({
                            ...prev,
                            [p.id]: { ...draft, durationDays: Number(e.target.value) },
                          }))
                        }
                        className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 font-mono tabular-nums"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleSavePlan(p.id)}
                      className="w-full px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-teal-600 text-white font-semibold"
                    >
                      Save Plan
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Easypaisa Payment Verification Queue */}
          <section className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-bold text-base text-slate-900 dark:text-white">
                  Easypaisa Payment Verification Queue
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Inspect customer Transaction ID &amp; payment screenshot before activating Premium.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5 text-xs">
                {(['all', 'pending', 'verified', 'rejected'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setReqFilter(f)}
                    className={`px-3 py-1.5 rounded-lg font-semibold capitalize ${
                      reqFilter === f
                        ? 'bg-slate-900 text-white dark:bg-teal-600'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            {filteredRequests.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No payment requests match this filter.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredRequests.map((req) => {
                  const defaultExp = approvalDates[req.id] || addDaysDateInput(req.durationDays);
                  return (
                    <div
                      key={req.id}
                      className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-slate-900 dark:text-white">{req.id}</span>
                          <span className="px-2 py-0.5 rounded font-semibold uppercase bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-100">
                            {req.status}
                          </span>
                          <span className="font-semibold text-teal-700 dark:text-teal-400">
                            {req.planName} · PKR {req.amountPkr.toLocaleString()}
                          </span>
                        </div>
                        <div className="text-slate-700 dark:text-slate-200">
                          <strong>{req.customerName}</strong> ({req.customerEmail})
                        </div>
                        <div className="font-mono text-slate-600 dark:text-slate-300">
                          Easypaisa TID: <strong>{req.transactionId}</strong> · Submitted{' '}
                          {new Date(req.submittedAt).toLocaleString()}
                        </div>
                        {req.adminNote && (
                          <div className="text-slate-500 dark:text-slate-400">Note: {req.adminNote}</div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setPreviewReceipt(req)}
                          className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 font-semibold hover:bg-white dark:hover:bg-slate-800"
                        >
                          View Screenshot
                        </button>
                        {req.status === 'pending' && (
                          <>
                            <input
                              type="date"
                              aria-label={`Expiry date for ${req.id}`}
                              value={defaultExp}
                              onChange={(e) =>
                                setApprovalDates((prev) => ({ ...prev, [req.id]: e.target.value }))
                              }
                              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 font-mono"
                            />
                            <button
                              type="button"
                              onClick={() => void handleApproveRequest(req)}
                              className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold"
                            >
                              Approve &amp; Activate
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleRejectRequest(req)}
                              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold"
                            >
                              Reject
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Active, Expired & Revoked Subscribers Management + Manual Grant */}
          <section className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-bold text-base text-slate-900 dark:text-white">
                  Subscribers Directory (Active / Expired / Revoked)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Manage active subscriptions, adjust expiry dates, activate or revoke Premium access.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5 text-xs">
                {(['all', 'active', 'expired', 'revoked'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setSubFilter(f)}
                    className={`px-3 py-1.5 rounded-lg font-semibold capitalize ${
                      subFilter === f
                        ? 'bg-slate-900 text-white dark:bg-teal-600'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            <form
              onSubmit={handleGrantManualSub}
              className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 grid sm:grid-cols-5 gap-2 text-xs items-end"
            >
              <div>
                <label className="block font-semibold mb-1" htmlFor="man-sub-name">
                  Subscriber Name
                </label>
                <input
                  id="man-sub-name"
                  required
                  value={manualName}
                  onChange={(e) => setManualName(e.target.value)}
                  placeholder="Dr. Ayesha"
                  className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1" htmlFor="man-sub-email">
                  Subscriber Email
                </label>
                <input
                  id="man-sub-email"
                  type="email"
                  required
                  value={manualEmail}
                  onChange={(e) => setManualEmail(e.target.value)}
                  placeholder="ayesha@example.com"
                  className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1" htmlFor="man-sub-plan">
                  Plan
                </label>
                <select
                  id="man-sub-plan"
                  value={manualPlanId}
                  onChange={(e) => setManualPlanId(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900"
                >
                  {subOverview.plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1" htmlFor="man-sub-exp">
                  Expiry Date
                </label>
                <input
                  id="man-sub-exp"
                  type="date"
                  required
                  value={manualExpiry}
                  onChange={(e) => setManualExpiry(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 font-mono"
                />
              </div>
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold h-[34px]"
              >
                Grant Premium
              </button>
            </form>

            {filteredSubs.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No subscriptions match this filter.
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredSubs.map((s) => {
                  const editedExpiry = subExpiryEdits[s.id] ?? s.expiresAt.slice(0, 10);
                  return (
                    <div
                      key={s.id}
                      className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-slate-900 dark:text-white">{s.customerName}</span>
                          <span className="text-slate-500 dark:text-slate-400">({s.customerEmail})</span>
                          <span className="px-2 py-0.5 rounded font-semibold uppercase bg-slate-200 dark:bg-slate-700">
                            {s.status}
                          </span>
                        </div>
                        <div className="text-slate-600 dark:text-slate-300">
                          {s.planName} · Start: {new Date(s.startDate).toLocaleDateString()} · Expiry:{' '}
                          <strong className="font-mono">{new Date(s.expiresAt).toLocaleDateString()}</strong>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <input
                          type="date"
                          aria-label={`Subscription expiry for ${s.id}`}
                          value={editedExpiry}
                          onChange={(e) =>
                            setSubExpiryEdits((prev) => ({ ...prev, [s.id]: e.target.value }))
                          }
                          className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 font-mono"
                        />
                        <button
                          type="button"
                          onClick={() => void handleUpdateSubscription(s.id, { expiresAt: editedExpiry })}
                          className="px-2.5 py-1.5 rounded bg-slate-900 text-white font-semibold"
                        >
                          Save Date
                        </button>
                        {s.status !== 'active' ? (
                          <button
                            type="button"
                            onClick={() => void handleUpdateSubscription(s.id, { status: 'active' })}
                            className="px-2.5 py-1.5 rounded bg-teal-600 text-white font-semibold"
                          >
                            Activate
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleUpdateSubscription(s.id, { status: 'revoked' })}
                            className="px-2.5 py-1.5 rounded bg-rose-600 text-white font-semibold"
                          >
                            Revoke
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      ) : (
        <>
          {/* Real Database KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">Saved MCQs (Auto-Published)</div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                {mcqTotal.toLocaleString()}{' '}
                <span className="text-xs font-normal text-slate-400">/ {totalTargetMcqs.toLocaleString()}</span>
              </div>
              <div className="text-xs text-teal-700 dark:text-teal-400 mt-1 tabular-nums">
                Immediately live for learners
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">Saved One-Liners</div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                {olTotal.toLocaleString()}{' '}
                <span className="text-xs font-normal text-slate-400">/ {totalTargetOls.toLocaleString()}</span>
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                Published: <strong>{bankStats?.oneLiners.published ?? olTotal}</strong>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">Autonomous 100k Engine</div>
              <div className="text-xl font-bold font-mono tabular-nums text-teal-700 dark:text-teal-400 mt-1">
                {autoGen?.running ? 'RUNNING' : autoGen?.enabled ? 'ACTIVE' : 'PAUSED'}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                {autoGen?.batchesCompleted ?? 0} batches · +{autoGen?.insertedCount ?? 0} added
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">Duplicates Blocked</div>
              <div className="text-xl font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400 mt-1">
                {duplicatesBlocked}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                Strict stem &amp; 4/5-option validation
              </div>
            </div>
          </div>

          {/* 200,000-MCQ Expansion, 11-Level Breakdown, SQLite Storage & Bulk Importer */}
          <section
            className="bg-white dark:bg-slate-900 rounded-xl border border-teal-500/50 dark:border-teal-700/70 p-5 space-y-5"
            aria-label="200000 MCQ Bank Expansion and SQLite Controls"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-lg text-slate-900 dark:text-white">
                  200,000-MCQ Combined Bank · Base 100k + 5-Option Expansion 100k (11 Levels)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  SQLite WAL database storage, 11 academic levels (MBBS, House Officer, FCPS 1 &amp; 2, PG Surgery &amp; Medicine, Allied), duplicate guard &amp; bulk JSON/CSV auto-publisher.
                </p>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                <button
                  type="button"
                  disabled={running200kPopulate}
                  onClick={async () => {
                    if (running200kPopulate) return;
                    setRunning200kPopulate(true);
                    try {
                      const res = await fetch('/api/bank/populate-200k', {
                        method: 'POST',
                        credentials: 'same-origin',
                        headers: { 'Content-Type': 'application/json', ...adminHeaders() },
                        body: JSON.stringify({ batchSize: 1500 }),
                      });
                      const data = await res.json();
                      if (!res.ok) throw new Error(data.error || '200k population failed');
                      await Promise.all([onRefreshBank(), fetchQueue(), fetchMbbsTopics()]);
                      onNotify(
                        `200k Bank Verified: ${(data.expansion200k?.combinedActual ?? 0).toLocaleString()} / 200,000 MCQs live in SQLite.`,
                        'success'
                      );
                    } catch (err) {
                      onNotify(err instanceof Error ? err.message : '200k population failed.', 'error');
                    } finally {
                      setRunning200kPopulate(false);
                    }
                  }}
                  className="px-3.5 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white font-semibold whitespace-nowrap shrink-0"
                >
                  {running200kPopulate ? 'Populating 200k Bank...' : 'Populate / Verify All 200,000 MCQs'}
                </button>
                <button
                  type="button"
                  disabled={scanningDuplicates}
                  onClick={async () => {
                    setScanningDuplicates(true);
                    try {
                      const res = await fetch('/api/bank/duplicates/scan', {
                        method: 'POST',
                        credentials: 'same-origin',
                        headers: adminHeaders(),
                      });
                      const data = await res.json();
                      const duplicateGroups = Number(data?.duplicateGroups ?? 0);
                      const excessRows = Number(data?.extraDuplicateRows ?? data?.excessRows ?? 0);
                      const rawSamples = Array.isArray(data?.sampleFingerprints)
                        ? data.sampleFingerprints.map((item: { sampleQuestion?: string; fingerprint?: string; count?: number }) =>
                            item.sampleQuestion
                              ? `${item.sampleQuestion.slice(0, 48)} (${item.count ?? 2}x)`
                              : String(item.fingerprint ?? '')
                          )
                        : Array.isArray(data?.sampleIds)
                        ? data.sampleIds.map(String)
                        : [];
                      setDuplicateReport({ duplicateGroups, excessRows, samples: rawSamples });
                      onNotify(
                        `Duplicate scan: ${duplicateGroups} duplicate group(s), ${excessRows} excess row(s).`,
                        excessRows > 0 ? 'warn' : 'success'
                      );
                    } catch {
                      onNotify('Failed to scan duplicates.', 'error');
                    } finally {
                      setScanningDuplicates(false);
                    }
                  }}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold whitespace-nowrap shrink-0"
                >
                  {scanningDuplicates ? 'Scanning...' : 'Scan Duplicates'}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const res = await fetch('/api/bank/duplicates/clean', {
                        method: 'POST',
                        credentials: 'same-origin',
                        headers: adminHeaders(),
                      });
                      const data = await res.json();
                      setDuplicateReport({ duplicateGroups: 0, excessRows: 0, samples: [] });
                      await Promise.all([onRefreshBank(), fetchQueue()]);
                      onNotify(`Cleaned ${data.removed || 0} duplicate MCQ row(s) from SQLite.`, 'success');
                    } catch {
                      onNotify('Failed to clean duplicates.', 'error');
                    }
                  }}
                  className="px-3.5 py-2 rounded-lg border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-semibold whitespace-nowrap shrink-0"
                >
                  Clean Duplicates
                </button>
              </div>
            </div>

            {/* 200k & SQLite Storage KPIs */}
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <div className="text-slate-500 dark:text-slate-400">Combined 200k MCQs</div>
                <div className="text-lg font-bold font-mono tabular-nums text-teal-700 dark:text-teal-400 mt-1">
                  {(bankStats?.expansion200k?.combinedActual ?? mcqTotal).toLocaleString()}
                  <span className="text-xs font-normal text-slate-400"> / 200,000</span>
                </div>
                <div className="text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  {bankStats?.expansion200k?.pct ?? 0}% complete
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <div className="text-slate-500 dark:text-slate-400">Base Bank (4-Opt A–D)</div>
                <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                  {(bankStats?.expansion200k?.existingActual ?? 0).toLocaleString()}
                  <span className="text-xs font-normal text-slate-400"> / 100,000</span>
                </div>
                <div className="text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  {(bankStats?.expansion200k?.fourOptionCount ?? 0).toLocaleString()} 4-opt rows
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <div className="text-slate-500 dark:text-slate-400">Expansion (5-Opt A–E)</div>
                <div className="text-lg font-bold font-mono tabular-nums text-teal-700 dark:text-teal-400 mt-1">
                  {(bankStats?.expansion200k?.expansionActual ?? 0).toLocaleString()}
                  <span className="text-xs font-normal text-slate-400"> / 100,000</span>
                </div>
                <div className="text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  {(bankStats?.expansion200k?.fiveOptionCount ?? 0).toLocaleString()} A–E rows
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <div className="text-slate-500 dark:text-slate-400">SQLite WAL Storage</div>
                <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                  {bankStats?.storageStats
                    ? `${(((bankStats.storageStats.dbBytes || 0) + (bankStats.storageStats.walBytes || 0)) / 1048576).toFixed(1)} MB`
                    : '—'}
                </div>
                <div className="text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  {bankStats?.storageStats?.indexCount ?? 0} indexes · SQLite WAL
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <div className="text-slate-500 dark:text-slate-400">Import Batches</div>
                <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                  {(bankStats?.importBatches?.length ?? 0).toLocaleString()}
                </div>
                <div className="text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  {duplicateReport
                    ? `${duplicateReport.excessRows} dup rows`
                    : 'Zero-duplication guard'}
                </div>
              </div>
            </div>

            {duplicateReport && (
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs flex flex-wrap items-center justify-between gap-2">
                <span>
                  Duplicate Check: <strong>{duplicateReport.duplicateGroups}</strong> group(s),{' '}
                  <strong>{duplicateReport.excessRows}</strong> excess duplicate row(s).
                </span>
                {duplicateReport.samples && duplicateReport.samples.length > 0 && (
                  <span className="font-mono text-slate-500">
                    Samples: {duplicateReport.samples.slice(0, 3).join(' · ')}
                  </span>
                )}
              </div>
            )}

            {/* All 11 Academic Levels Progress Grid */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <h3 className="font-bold text-slate-800 dark:text-slate-200">
                  11 Academic Levels · Expansion Targets &amp; 5-Option (A–E) Coverage
                </h3>
                <span className="text-slate-500 dark:text-slate-400">
                  Click any level to inspect in Explorer
                </span>
              </div>
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                {(bankStats?.expansion200k?.byLevel || []).map((lvl) => {
                  const totalSavedForLevel = bankStats?.byAcademicLevel?.[lvl.academicLevel]?.mcqs ?? lvl.actual;
                  return (
                    <button
                      key={lvl.id}
                      type="button"
                      onClick={() => {
                        setQueueType('mcq');
                        setQueueLevel(lvl.academicLevel);
                        setQueuePage(1);
                      }}
                      className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 hover:border-teal-500 text-left space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-900 dark:text-white truncate">
                          {lvl.academicLevel}
                        </span>
                        <span className="font-mono tabular-nums text-teal-700 dark:text-teal-400 font-semibold shrink-0">
                          {totalSavedForLevel.toLocaleString()}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 tabular-nums">
                        <span>5-Opt A–E: {lvl.fiveOptionCount.toLocaleString()}</span>
                        <span>
                          {lvl.actual.toLocaleString()} / {lvl.target.toLocaleString()}
                        </span>
                      </div>
                      <div className="h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-teal-600"
                          style={{ width: `${Math.max(lvl.actual > 0 ? 2 : 0, lvl.pct)}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Difficulty Tiers + Bulk JSON/CSV Auto-Publish Importer */}
            <div className="grid lg:grid-cols-12 gap-4 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs">
              <div className="lg:col-span-5 space-y-2.5 min-w-0">
                <h3 className="font-bold text-slate-800 dark:text-slate-200">
                  Difficulty Tier Distribution &amp; Recent Import Batches
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  {['Basic', 'Intermediate', 'Advanced', 'Expert', 'Easy', 'Moderate', 'Difficult', 'Very Difficult'].map(
                    (tier) => {
                      const count = bankStats?.byDifficulty?.[tier] ?? 0;
                      if (count === 0 && ['Easy', 'Moderate', 'Difficult', 'Very Difficult'].includes(tier)) {
                        return null;
                      }
                      return (
                        <div
                          key={tier}
                          className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-1 min-w-0 tabular-nums"
                        >
                          <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">{tier}</span>
                          <span className="font-mono text-teal-700 dark:text-teal-400 font-bold shrink-0">
                            {count.toLocaleString()}
                          </span>
                        </div>
                      );
                    }
                  )}
                </div>
                {(bankStats?.importBatches?.length ?? 0) > 0 && (
                  <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                    {bankStats!.importBatches!.slice(0, 6).map((b) => (
                      <div
                        key={b.id}
                        className="px-2.5 py-1.5 rounded bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2 tabular-nums"
                      >
                        <span className="truncate font-mono">{b.source}</span>
                        <span className="shrink-0 font-mono text-slate-600 dark:text-slate-300">
                          +{b.inserted.toLocaleString()} · {b.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="lg:col-span-7 space-y-2.5 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-bold text-slate-800 dark:text-slate-200">
                    Bulk MCQ Importer (JSON / CSV · Auto-Batching, Retry &amp; Auto-Publish)
                  </h3>
                  <div className="flex items-center gap-2">
                    <select
                      aria-label="Bulk import format"
                      value={bulkFormat}
                      onChange={(e) => setBulkFormat(e.target.value as 'auto' | 'json' | 'csv')}
                      className="max-w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    >
                      <option value="auto">Auto Detect (JSON / CSV)</option>
                      <option value="json">JSON Array</option>
                      <option value="csv">CSV</option>
                    </select>
                    <label className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold">
                      Upload File
                      <input
                        type="file"
                        accept=".json,.csv,.txt"
                        className="hidden"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          const txt = await f.text();
                          setBulkText(txt);
                          onNotify(`Loaded ${f.name} (${txt.length.toLocaleString()} chars). Click Import to publish.`, 'info');
                        }}
                      />
                    </label>
                  </div>
                </div>
                <textarea
                  aria-label="Bulk MCQ JSON or CSV payload"
                  rows={4}
                  value={bulkText}
                  onChange={(e) => setBulkText(e.target.value)}
                  placeholder='Paste JSON array or CSV rows (headers: question,optionA,optionB,optionC,optionD,optionE,correctAnswer,explanation,subject,topic,academicLevel,difficulty,learningObjective)'
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent font-mono"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-slate-500 dark:text-slate-400">
                    {bulkResult && (
                      <span className="font-mono text-teal-700 dark:text-teal-300">
                        Inserted: +{bulkResult.inserted} · Duplicates: {bulkResult.duplicates} · Invalid:{' '}
                        {bulkResult.invalid} · Retries: {bulkResult.retriesUsed ?? 0}
                        {bulkResult.errorSamples && bulkResult.errorSamples.length > 0
                          ? ` (${bulkResult.errorSamples[0]})`
                          : ''}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={importingBulk || !bulkText.trim()}
                    onClick={async () => {
                      if (!bulkText.trim() || importingBulk) return;
                      setImportingBulk(true);
                      try {
                        const res = await fetch('/api/bank/import-bulk', {
                          method: 'POST',
                          credentials: 'same-origin',
                          headers: { 'Content-Type': 'application/json', ...adminHeaders() },
                          body: JSON.stringify({ rawText: bulkText, format: bulkFormat }),
                        });
                        const data = await res.json();
                        if (!res.ok) throw new Error(data.error || 'Bulk import failed');
                        const inserted = Number(data.imported ?? data.inserted ?? 0);
                        const duplicates = Number(data.blocked ?? data.duplicates ?? 0);
                        const invalid = Number(data.invalid ?? 0);
                        const batchesCompleted = Number(data.batchesProcessed ?? data.batchesCompleted ?? 0);
                        const retriesUsed = Number(data.retriesUsed ?? 0);
                        const errorSamples = Array.isArray(data.errors)
                          ? data.errors.map(String)
                          : Array.isArray(data.errorSamples)
                          ? data.errorSamples.map(String)
                          : [];
                        setBulkResult({
                          inserted,
                          duplicates,
                          invalid,
                          batchesCompleted,
                          retriesUsed,
                          errorSamples,
                        });
                        await Promise.all([onRefreshBank(), fetchQueue()]);
                        onNotify(
                          `Bulk Import published +${inserted} MCQ(s) (${duplicates} duplicates, ${invalid} invalid).`,
                          inserted > 0 ? 'success' : 'warn'
                        );
                      } catch (err) {
                        onNotify(err instanceof Error ? err.message : 'Bulk import failed.', 'error');
                      } finally {
                        setImportingBulk(false);
                      }
                    }}
                    className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-teal-600 dark:hover:bg-teal-700 disabled:opacity-40 text-white font-semibold"
                  >
                    {importingBulk ? 'Importing Batch...' : 'Import & Auto-Publish'}
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* Autonomous 100,000 MCQ Master Engine (9-Section Breakdown, Zero Approval Barrier) */}
          <section className="bg-white dark:bg-slate-900 rounded-xl border border-teal-500/40 dark:border-teal-700/60 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-lg text-slate-900 dark:text-white">
                  Autonomous 100,000 MCQ Auto-Publishing Engine (9 Sections)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Continuously generates unique 4-option (A–D) MCQs with explanations and saves directly as{' '}
                  <strong>published</strong> with zero manual approval required. Active Section:{' '}
                  <strong className="text-slate-800 dark:text-slate-200">
                    {autoGen?.activeSection || 'Auto-Balanced'}
                  </strong>
                </p>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                <button
                  type="button"
                  disabled={togglingAutoGen}
                  onClick={() => void handleToggleAutoGen(!(autoGen?.enabled ?? true))}
                  className={`px-3.5 py-2 rounded-lg font-semibold whitespace-nowrap shrink-0 ${
                    autoGen?.enabled
                      ? 'bg-amber-600 hover:bg-amber-700 text-white'
                      : 'bg-teal-600 hover:bg-teal-700 text-white'
                  }`}
                >
                  {autoGen?.enabled ? 'Pause Autonomous Engine' : 'Resume Autonomous Engine'}
                </button>
                <button
                  type="button"
                  disabled={runningAutoStep}
                  onClick={() => void handleRunAutoStep()}
                  className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-50 text-white font-semibold whitespace-nowrap shrink-0"
                >
                  {runningAutoStep ? 'Generating Batch...' : 'Run Immediate 10-MCQ Batch'}
                </button>
              </div>
            </div>

            {autoGen?.lastError && (
              <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
                <strong>Scheduler Notice:</strong> {autoGen.lastError}
              </div>
            )}

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              {(masterPlan?.sections || []).map((sec) => (
                <div
                  key={sec.id}
                  className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900 dark:text-white truncate">{sec.label}</span>
                    <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
                      {sec.actual.toLocaleString()} / {sec.target.toLocaleString()}
                    </span>
                  </div>
                  <div className="h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-teal-600"
                      style={{ width: `${Math.max(sec.actual > 0 ? 2 : 0, sec.pct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* MBBS 10,000 KMU Question Bank & Response Analytics */}
          <section
            className="bg-white dark:bg-slate-900 rounded-xl border border-teal-500/50 dark:border-teal-700/70 p-5 space-y-5"
            aria-label="MBBS 10000 KMU Question Bank Analytics"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-lg text-slate-900 dark:text-white">
                  MBBS 1st–Final Year Question Bank (10,000 KMU Curriculum MCQs) &amp; Analytics
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Unrestricted Admin access across all 5 MBBS years · Instant DB publishing, topic counts &amp; response analytics.
                </p>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                <button
                  type="button"
                  disabled={runningMbbsPopulate}
                  onClick={() => void handleSyncMbbs10k()}
                  className="px-3.5 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white font-semibold whitespace-nowrap shrink-0"
                >
                  {runningMbbsPopulate ? 'Verifying 10k Bank...' : 'Verify & Sync 10k MBBS Bank'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void downloadWithAdminAuth(
                      `/api/bank/export?type=mcq&academicLevel=${encodeURIComponent(mbbsAdminYear)}`,
                      `medsurge_${mbbsAdminYear.toLowerCase().replace(/\s+/g, '_')}.json`
                    )
                  }
                  className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold whitespace-nowrap shrink-0"
                >
                  Export {mbbsAdminYear} JSON
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <div className="text-slate-500 dark:text-slate-400">Published MBBS MCQs</div>
                <div className="text-xl font-bold font-mono tabular-nums text-teal-700 dark:text-teal-400 mt-1">
                  {(mbbs10k?.publishedTotal ?? 0).toLocaleString()}{' '}
                  <span className="text-xs font-normal text-slate-400">
                    / {(mbbs10k?.targetTotal ?? 10000).toLocaleString()}
                  </span>
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <div className="text-slate-500 dark:text-slate-400">MBBS Duplicates Blocked</div>
                <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                  {(mbbs10k?.duplicatesBlocked ?? 0).toLocaleString()}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <div className="text-slate-500 dark:text-slate-400">Tracked MCQ Attempts</div>
                <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                  {(responseAnalytics?.totalAttempts ?? 0).toLocaleString()}
                </div>
                <div className="text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  {responseAnalytics?.correctAttempts ?? 0} correct · {responseAnalytics?.incorrectAttempts ?? 0} wrong
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <div className="text-slate-500 dark:text-slate-400">Student Overall Accuracy</div>
                <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                  {responseAnalytics?.overallAccuracyPct ?? 0}%
                </div>
                <div className="text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  {responseAnalytics?.recentUsers.length ?? 0} active learner(s)
                </div>
              </div>
            </div>

            {/* 5 MBBS Year Tabs / Cards */}
            <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
              {(mbbs10k?.byYear || []).map((yr) => {
                const isActive = yr.year === mbbsAdminYear;
                return (
                  <button
                    key={yr.year}
                    type="button"
                    onClick={() => {
                      setMbbsAdminYear(yr.year);
                      setMbbsAdminSubject('All');
                    }}
                    className={`p-3 rounded-lg border text-left transition-colors space-y-1.5 ${
                      isActive
                        ? 'bg-slate-900 text-white border-slate-900 dark:bg-teal-600 dark:border-teal-600'
                        : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 hover:border-teal-500'
                    }`}
                  >
                    <div className="font-bold">{yr.year}</div>
                    <div className="font-mono tabular-nums text-sm font-bold">
                      {yr.published.toLocaleString()} / {yr.target.toLocaleString()}
                    </div>
                    <div
                      className={`h-1.5 rounded-full overflow-hidden ${
                        isActive ? 'bg-white/25' : 'bg-slate-200 dark:bg-slate-700'
                      }`}
                    >
                      <div
                        className={`h-full ${isActive ? 'bg-teal-300 dark:bg-white' : 'bg-teal-600'}`}
                        style={{ width: `${Math.max(yr.published > 0 ? 2 : 0, yr.pct)}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Selected Year Subject, Topic & Difficulty Breakdown */}
            {selectedMbbsYearStats && (
              <div className="grid lg:grid-cols-12 gap-4 text-xs">
                <div className="lg:col-span-5 space-y-2 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-bold text-slate-800 dark:text-slate-200">
                      {selectedMbbsYearStats.year} · Subject Breakdown
                    </h3>
                    <button
                      type="button"
                      onClick={() => {
                        setMbbsAdminSubject('All');
                        setQueueType('mcq');
                        setQueueLevel(selectedMbbsYearStats.year);
                        setQueueSpecialty('All');
                        setQueuePage(1);
                      }}
                      className="text-teal-700 dark:text-teal-400 hover:underline font-semibold"
                    >
                      View All in Explorer
                    </button>
                  </div>
                  <div className="space-y-2">
                    {selectedMbbsYearStats.bySubject.map((sub) => {
                      const activeSub = mbbsAdminSubject === sub.subject;
                      return (
                        <button
                          key={sub.subject}
                          type="button"
                          onClick={() => {
                            setMbbsAdminSubject(sub.subject);
                            setQueueType('mcq');
                            setQueueLevel(selectedMbbsYearStats.year);
                            setQueueSpecialty(sub.subject);
                            setQueuePage(1);
                          }}
                          className={`w-full p-2.5 rounded-lg border text-left space-y-1 transition-colors ${
                            activeSub
                              ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/40'
                              : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 hover:border-teal-500'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 min-w-0">
                            <span className="font-semibold text-slate-900 dark:text-white truncate">
                              {sub.subject}
                            </span>
                            <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
                              {sub.published.toLocaleString()} / {sub.target.toLocaleString()}
                            </span>
                          </div>
                          <div className="h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-teal-600"
                              style={{ width: `${Math.max(sub.published > 0 ? 2 : 0, sub.pct)}%` }}
                            />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="lg:col-span-4 space-y-2 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-bold text-slate-800 dark:text-slate-200 truncate">
                      Topic-Wise Counts ({mbbsAdminSubject === 'All' ? selectedMbbsYearStats.year : mbbsAdminSubject})
                    </h3>
                    <span className="font-mono tabular-nums text-slate-500 shrink-0">
                      {mbbsTopicCounts.length} topics
                    </span>
                  </div>
                  <div className="max-h-60 overflow-y-auto pr-1 space-y-1.5 border border-slate-200 dark:border-slate-700 rounded-lg p-2.5 bg-slate-50 dark:bg-slate-800/40">
                    {loadingMbbsTopics && mbbsTopicCounts.length === 0 ? (
                      <div className="text-slate-500 py-4 text-center">Loading topics...</div>
                    ) : mbbsTopicCounts.length === 0 ? (
                      <div className="text-slate-500 py-4 text-center">No topics indexed yet.</div>
                    ) : (
                      mbbsTopicCounts.map((tc) => (
                        <button
                          key={tc.topic}
                          type="button"
                          onClick={() => {
                            setQueueType('mcq');
                            setQueueLevel(selectedMbbsYearStats.year);
                            if (mbbsAdminSubject !== 'All') setQueueSpecialty(mbbsAdminSubject);
                            setQueueSearch(tc.topic);
                            setQueuePage(1);
                          }}
                          className="w-full flex items-center justify-between gap-2 px-2 py-1 rounded hover:bg-white dark:hover:bg-slate-800 text-left min-w-0"
                        >
                          <span className="truncate text-slate-700 dark:text-slate-200 min-w-0">{tc.topic}</span>
                          <span className="font-mono tabular-nums font-semibold text-teal-700 dark:text-teal-400 shrink-0">
                            {tc.count.toLocaleString()}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </div>

                <div className="lg:col-span-3 space-y-2 min-w-0">
                  <h3 className="font-bold text-slate-800 dark:text-slate-200">
                    Difficulty Distribution ({selectedMbbsYearStats.year})
                  </h3>
                  <div className="space-y-2">
                    {selectedMbbsYearStats.byDifficulty
                      .filter((d) => d.level <= 3 || d.count > 0)
                      .map((d) => {
                        const totalY = Math.max(1, selectedMbbsYearStats.published);
                        const pct = Math.round((d.count / totalY) * 100);
                        return (
                          <div
                            key={d.level}
                            className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2 min-w-0">
                              <span className="font-semibold text-slate-900 dark:text-white truncate">{d.label}</span>
                              <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
                                {d.count.toLocaleString()} ({pct}%)
                              </span>
                            </div>
                            <div className="h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                              <div className="h-full bg-teal-600" style={{ width: `${Math.max(d.count > 0 ? 2 : 0, pct)}%` }} />
                            </div>
                          </div>
                        );
                      })}
                  </div>
                </div>
              </div>
            )}

            {/* Response Analytics & User Performance */}
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 grid lg:grid-cols-12 gap-4 text-xs">
              <div className="lg:col-span-5 space-y-2 min-w-0">
                <h3 className="font-bold text-slate-800 dark:text-slate-200">
                  Response Analytics by Year &amp; Difficulty
                </h3>
                <div className="space-y-1.5">
                  {(responseAnalytics?.byYear || []).map((b) => (
                    <div
                      key={b.key}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 tabular-nums min-w-0"
                    >
                      <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">{b.key}</span>
                      <span className="font-mono text-slate-600 dark:text-slate-300 shrink-0">
                        {b.correct}/{b.attempts} correct ({b.accuracyPct}%)
                      </span>
                    </div>
                  ))}
                  {(responseAnalytics?.byDifficulty || []).map((d) => (
                    <div
                      key={d.key}
                      className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-slate-50/70 dark:bg-slate-800/30 border border-slate-200 dark:border-slate-700 tabular-nums min-w-0"
                    >
                      <span className="text-slate-700 dark:text-slate-300 truncate">Difficulty: {d.key}</span>
                      <span className="font-mono text-slate-600 dark:text-slate-300 shrink-0">
                        {d.correct}/{d.attempts} ({d.accuracyPct}%)
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-7 space-y-2 min-w-0">
                <h3 className="font-bold text-slate-800 dark:text-slate-200">
                  Recent User Performance Tracking
                </h3>
                {!responseAnalytics || responseAnalytics.recentUsers.length === 0 ? (
                  <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-slate-500">
                    No persisted MCQ attempts recorded yet. Student practice &amp; exam responses appear here automatically.
                  </div>
                ) : (
                  <div className="overflow-x-auto border border-slate-200 dark:border-slate-700 rounded-lg">
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                        <tr>
                          <th className="py-2 px-3 font-semibold">Learner</th>
                          <th className="py-2 px-3 font-semibold">Attempts</th>
                          <th className="py-2 px-3 font-semibold">Correct</th>
                          <th className="py-2 px-3 font-semibold">Wrong</th>
                          <th className="py-2 px-3 font-semibold">Accuracy</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800 tabular-nums">
                        {responseAnalytics.recentUsers.slice(0, 8).map((u) => (
                          <tr key={u.userId}>
                            <td className="py-2 px-3 font-medium text-slate-900 dark:text-white">
                              {u.userName}
                              {u.userEmail ? ` (${u.userEmail})` : ''}
                            </td>
                            <td className="py-2 px-3 font-mono">{u.attempts}</td>
                            <td className="py-2 px-3 font-mono text-teal-700 dark:text-teal-400">{u.correct}</td>
                            <td className="py-2 px-3 font-mono text-rose-600 dark:text-rose-400">{u.incorrect}</td>
                            <td className="py-2 px-3 font-mono font-bold">{u.accuracyPct}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Dedicated First Year MBBS (10,000 MCQ Bank) Tracker */}
          <section className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-lg text-slate-900 dark:text-white">
                  First Year MBBS (10,000 MCQ Bank) · Subject &amp; Difficulty Breakdown
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Verified 4-option (A–D) 1st Year MCQs saved and immediately active in the student interface.
                </p>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                <button
                  type="button"
                  disabled={startingJob}
                  onClick={() =>
                    void startJobRequest({
                      collection: 'MBBS_MCQs',
                      academicLevel: '1st Year MBBS',
                      specialty: 'All (10,000 Plan)',
                      subject: 'All (10,000 Plan)',
                      topic: '',
                      type: 'mcq',
                      difficultyLevel: 0,
                      questionType: 'Mixed Auto',
                      requestedCount: 100,
                    })
                  }
                  className="px-3.5 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white font-semibold whitespace-nowrap shrink-0"
                >
                  Auto-Generate 100 (1st Year)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void downloadWithAdminAuth(
                      '/api/bank/export?type=mcq&academicLevel=1st%20Year%20MBBS',
                      'medsurge_mcqs_1st_year_mbbs.json'
                    )
                  }
                  className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold whitespace-nowrap shrink-0"
                >
                  Export 1st Year JSON
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              {[
                { label: 'Target Total', value: bankStats?.firstYearMbbs.targetTotal ?? FIRST_YEAR_MBBS_TARGET_TOTAL },
                { label: 'Saved & Active', value: bankStats?.firstYearMbbs.published ?? 0 },
                { label: 'Total Validated', value: bankStats?.firstYearMbbs.generatedTotal ?? 0 },
                { label: 'Duplicates Blocked', value: bankStats?.firstYearMbbs.duplicatesBlocked ?? 0 },
              ].map((m) => (
                <div
                  key={m.label}
                  className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700"
                >
                  <div className="text-slate-500 dark:text-slate-400">{m.label}</div>
                  <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                    {m.value.toLocaleString()}
                  </div>
                </div>
              ))}
            </div>

            <div className="grid lg:grid-cols-12 gap-5">
              <div className="lg:col-span-8 space-y-2.5 min-w-0">
                <h3 className="font-bold text-xs text-slate-800 dark:text-slate-200">
                  1st Year Subject-Wise Progress (Sum = 10,000)
                </h3>
                <div className="grid sm:grid-cols-2 gap-2.5 text-xs">
                  {FIRST_YEAR_MBBS_SUBJECTS.map((spec) => {
                    const row = bankStats?.firstYearMbbs.bySubject[spec.subject];
                    const pub = row?.published ?? 0;
                    const pct = Math.min(100, (pub / spec.target) * 100);
                    return (
                      <div
                        key={spec.subject}
                        className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setQueueLevel('1st Year MBBS');
                              setQueueSpecialty(spec.subject);
                              setQueuePage(1);
                            }}
                            className="font-semibold text-left text-slate-900 dark:text-white hover:text-teal-600 truncate"
                          >
                            {spec.subject}
                          </button>
                          <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
                            {pub.toLocaleString()} / {spec.target.toLocaleString()}
                          </span>
                        </div>
                        <div className="h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-teal-600"
                            style={{ width: `${Math.max(pub > 0 ? 2 : 0, pct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="lg:col-span-4 space-y-2.5 min-w-0">
                <h3 className="font-bold text-xs text-slate-800 dark:text-slate-200">
                  Difficulty-Wise Progress (25% / 35% / 25% / 15%)
                </h3>
                <div className="space-y-2 text-xs">
                  {FIRST_YEAR_DIFFICULTY_PLAN.map((d) => {
                    const live = bankStats?.firstYearMbbs.byDifficulty.find((x) => x.level === d.level);
                    const pub = live?.published ?? 0;
                    const pct = Math.min(100, (pub / d.targetCount) * 100);
                    return (
                      <div
                        key={d.level}
                        className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-1.5"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-900 dark:text-white">
                            Level {d.level}: {d.label} ({d.targetPct}%)
                          </span>
                          <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                            {pub.toLocaleString()} / {d.targetCount.toLocaleString()}
                          </span>
                        </div>
                        <div className="h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-teal-600"
                            style={{ width: `${Math.max(pub > 0 ? 2 : 0, pct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          {/* FCPS PART 1 ONE-LINER BANK (10,000 Auto-Publishing Engine) */}
          <section className="bg-white dark:bg-slate-900 rounded-xl border border-teal-500/40 dark:border-teal-700/60 p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-lg text-slate-900 dark:text-white">
                  FCPS PART 1 ONE-LINER BANK · 10,000 Auto-Publishing Engine
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Direct zero-approval publishing across 15 FCPS Part 1 subjects. Active Subject:{' '}
                  <strong className="text-slate-800 dark:text-slate-200">
                    {fcps1Ol?.autoGenState?.activeSection || 'Auto-Balanced'}
                  </strong>
                </p>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                <button
                  type="button"
                  disabled={togglingFcps1AutoGen}
                  onClick={() => void handleToggleFcps1AutoGen(!(fcps1Ol?.autoGenState?.enabled ?? true))}
                  className={`px-3.5 py-2 rounded-lg font-semibold whitespace-nowrap shrink-0 ${
                    fcps1Ol?.autoGenState?.enabled
                      ? 'bg-amber-600 hover:bg-amber-700 text-white'
                      : 'bg-teal-600 hover:bg-teal-700 text-white'
                  }`}
                >
                  {fcps1Ol?.autoGenState?.enabled ? 'Pause FCPS-1 OL Engine' : 'Resume FCPS-1 OL Engine'}
                </button>
                <button
                  type="button"
                  disabled={runningFcps1Step}
                  onClick={() => void handleRunFcps1Step()}
                  className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-50 text-white font-semibold whitespace-nowrap shrink-0"
                >
                  {runningFcps1Step ? 'Generating Batch...' : 'Run Immediate 15-Item Batch'}
                </button>
                <button
                  type="button"
                  disabled={startingJob}
                  onClick={() =>
                    void startJobRequest({
                      collection: 'FCPS1_OneLiners',
                      academicLevel: 'FCPS Part 1',
                      specialty: 'All (10,000 Plan)',
                      subject: 'All (10,000 Plan)',
                      topic: '',
                      type: 'oneliner',
                      difficultyLevel: 0,
                      questionType: 'Direct Recall',
                      requestedCount: 100,
                    })
                  }
                  className="px-3.5 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white font-semibold whitespace-nowrap shrink-0"
                >
                  Auto-Generate 100 (FCPS-1 OL)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void downloadWithAdminAuth(
                      '/api/bank/export?type=oneliner&academicLevel=FCPS%20Part%201',
                      'medsurge_fcps1_oneliners.json'
                    )
                  }
                  className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold whitespace-nowrap shrink-0"
                >
                  Export FCPS-1 OL JSON
                </button>
              </div>
            </div>

            {fcps1Ol?.autoGenState?.lastError && (
              <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
                <strong>Scheduler Notice:</strong> {fcps1Ol.autoGenState.lastError}
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
              {[
                { label: 'Target', value: fcps1Ol?.target ?? FCPS1_ONELINER_TARGET_TOTAL },
                { label: 'Actually generated', value: fcps1Ol?.actuallyGenerated ?? 0 },
                { label: 'Published', value: fcps1Ol?.published ?? 0 },
                {
                  label: 'Remaining',
                  value: fcps1Ol?.remaining ?? FCPS1_ONELINER_TARGET_TOTAL,
                },
                { label: 'Duplicates Blocked', value: fcps1Ol?.duplicatesBlocked ?? 0 },
              ].map((m) => (
                <div
                  key={m.label}
                  className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700"
                >
                  <div className="text-slate-500 dark:text-slate-400">{m.label}</div>
                  <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                    {m.value.toLocaleString()}
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-2.5">
              <h3 className="font-bold text-xs text-slate-800 dark:text-slate-200">
                15-Subject Live Quota Breakdown (Sum = 10,000)
              </h3>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                {FCPS1_ONELINER_SUBJECTS.map((spec) => {
                  const row = fcps1Ol?.bySubject.find((s) => s.subject === spec.subject);
                  const pub = row?.published ?? 0;
                  const pct = Math.min(100, (pub / spec.target) * 100);
                  return (
                    <div
                      key={spec.subject}
                      className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setQueueType('oneliner');
                            setQueueLevel('FCPS Part 1');
                            setQueueSpecialty(spec.subject);
                            setQueuePage(1);
                          }}
                          className="font-semibold text-left text-slate-900 dark:text-white hover:text-teal-600 truncate"
                        >
                          {spec.subject}
                        </button>
                        <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
                          {pub.toLocaleString()} / {spec.target.toLocaleString()}
                        </span>
                      </div>
                      <div className="h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-teal-600"
                          style={{ width: `${Math.max(pub > 0 ? 2 : 0, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Background Auto-Publishing Batch Runner */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div>
              <h3 className="font-bold text-base text-slate-900 dark:text-white">
                Targeted Background Auto-Publishing Job
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Launch resumable micro-batches for any MBBS, FCPS Part 1, FCPS Part 2, or Postgraduate specialty. Every
                validated 4-option MCQ publishes directly to the live student bank.
              </p>
            </div>

            <form onSubmit={handleStartJob} className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <select
                aria-label="Target collection"
                value={batchCollection}
                onChange={(e) => {
                  const id = e.target.value;
                  setBatchCollection(id);
                  const meta = Q_COLLECTIONS.find((c) => c.id === id);
                  if (meta) setBatchType(meta.type);
                }}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="Master_100K_Plan">Master_100K_Plan (All 9 Sections)</option>
                {Q_COLLECTIONS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.id}
                  </option>
                ))}
              </select>

              <select
                aria-label="Academic level"
                value={batchLevel}
                onChange={(e) => setBatchLevel(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                {ACADEMIC_LEVELS.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>

              <select
                aria-label="Specialty"
                value={batchSpecialty}
                onChange={(e) => setBatchSpecialty(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="All (100,000 Plan)">All (100,000 Auto-Balanced Plan)</option>
                <option value="All (10,000 Plan)">All (1st Year 10,000 Plan)</option>
                {ALL_SPECIALTIES.map((sp) => (
                  <option key={sp} value={sp}>
                    {sp}
                  </option>
                ))}
              </select>

              <select
                aria-label="Question format"
                value={batchType}
                onChange={(e) => setBatchType(e.target.value as 'mcq' | 'oneliner')}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="mcq">4-Option MCQs (A–D)</option>
                <option value="oneliner">One-Liners (Q/A + Numerical + Pearl)</option>
              </select>

              <select
                aria-label="Question type mix"
                value={batchQuestionType}
                onChange={(e) => setBatchQuestionType(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="Mixed Auto">Mixed Auto (All Styles)</option>
                {QUESTION_TYPES.map((qt) => (
                  <option key={qt} value={qt}>
                    {qt}
                  </option>
                ))}
              </select>

              <select
                aria-label="Difficulty level"
                value={batchDiff}
                onChange={(e) => setBatchDiff(Number(e.target.value))}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value={0}>Auto Mix (L1–L4)</option>
                {DIFFICULTY_LEVELS.map((d) => (
                  <option key={d.level} value={d.level}>
                    Level {d.level}: {d.label}
                  </option>
                ))}
              </select>

              <input
                aria-label="Topic focus"
                value={batchTopic}
                onChange={(e) => setBatchTopic(e.target.value)}
                placeholder="Optional topic (e.g., Portal Hypertension)"
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent"
              />

              <div className="flex gap-2">
                <select
                  aria-label="Batch preset count"
                  value={[10, 50, 100, 500, 1000].includes(batchCount) ? batchCount : 'custom'}
                  onChange={(e) => {
                    if (e.target.value !== 'custom') setBatchCount(Number(e.target.value));
                  }}
                  className="flex-1 px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 tabular-nums"
                >
                  <option value={10}>10 items</option>
                  <option value={50}>50 items</option>
                  <option value={100}>100 items</option>
                  <option value={500}>500 items</option>
                  <option value={1000}>1,000 items</option>
                  <option value="custom">Custom</option>
                </select>
                <input
                  aria-label="Custom batch target count"
                  type="number"
                  min={1}
                  max={10000}
                  value={batchCount}
                  onChange={(e) => setBatchCount(Math.max(1, Number(e.target.value) || 1))}
                  className="w-20 px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent font-mono tabular-nums"
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-4 flex items-center justify-end">
                <button
                  type="submit"
                  disabled={startingJob}
                  className="px-5 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white font-semibold"
                >
                  {startingJob
                    ? 'Starting Batch Job...'
                    : `Auto-Generate & Publish (${batchCount.toLocaleString()} items)`}
                </button>
              </div>
            </form>

            {(bankStats?.jobs?.length ?? 0) > 0 && (
              <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Background Generation Jobs ({bankStats!.jobs.length})
                </div>
                <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                  {bankStats!.jobs.slice(0, 6).map((job) => {
                    const pct = Math.min(
                      100,
                      Math.round((job.generatedCount / Math.max(1, job.requestedCount)) * 100)
                    );
                    return (
                      <div
                        key={job.id}
                        className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs space-y-1.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="font-mono font-bold text-slate-900 dark:text-white">{job.id}</span>
                            <span className="mx-2 text-slate-400">·</span>
                            <span className="font-semibold">{job.collection}</span>
                            <span className="mx-2 text-slate-400">·</span>
                            <span className="uppercase font-bold text-teal-700 dark:text-teal-400">
                              {job.status}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 font-mono tabular-nums">
                            <span>
                              {job.generatedCount}/{job.requestedCount} ({pct}%)
                            </span>
                            {job.status === 'running' && (
                              <button
                                type="button"
                                onClick={() => void handleJobAction(job.id, 'pause')}
                                className="px-2.5 py-1 rounded bg-amber-600 text-white font-sans font-semibold"
                              >
                                Pause
                              </button>
                            )}
                            {(job.status === 'paused' || job.status === 'interrupted' || job.status === 'failed') &&
                              job.generatedCount < job.requestedCount && (
                                <button
                                  type="button"
                                  onClick={() => void handleJobAction(job.id, 'resume')}
                                  className="px-2.5 py-1 rounded bg-teal-600 text-white font-sans font-semibold"
                                >
                                  Resume
                                </button>
                              )}
                          </div>
                        </div>
                        <div className="h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                          <div className="h-full bg-teal-600" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Live Saved Question Bank Explorer */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-base text-slate-900 dark:text-white">
                  Live Saved Question Bank Explorer
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Search, inspect, edit, or delete saved MCQs and One-Liners directly in the server database.
                </p>
              </div>
              <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {specialtyEntries.length} active specialties
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <select
                aria-label="Queue item type"
                value={queueType}
                onChange={(e) => {
                  setQueueType(e.target.value as 'all' | 'mcq' | 'oneliner');
                  setQueuePage(1);
                }}
                className="max-w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="all">MCQs + One-Liners</option>
                <option value="mcq">MCQs Only</option>
                <option value="oneliner">One-Liners Only</option>
              </select>

              <select
                aria-label="Queue course filter"
                value={queueCourse}
                onChange={(e) => {
                  setQueueCourse(e.target.value as 'All' | McqCourse);
                  setQueuePage(1);
                }}
                className="max-w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="All">All Courses</option>
                <option value="MBBS">MBBS</option>
                <option value="House Officer">House Officer</option>
                <option value="FCPS Part 1">FCPS Part 1</option>
                <option value="FCPS Part 2">FCPS Part 2</option>
                <option value="Postgraduate">Postgraduate</option>
                <option value="Allied">Allied</option>
              </select>

              <select
                aria-label="Queue academic level filter"
                value={queueLevel}
                onChange={(e) => {
                  setQueueLevel(e.target.value);
                  setQueuePage(1);
                }}
                className="max-w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="All">All Levels</option>
                {ACADEMIC_LEVELS.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>

              <select
                aria-label="Queue specialty filter"
                value={queueSpecialty}
                onChange={(e) => {
                  setQueueSpecialty(e.target.value);
                  setQueuePage(1);
                }}
                className="max-w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="All">All Specialties</option>
                {ALL_SPECIALTIES.map((sp) => (
                  <option key={sp} value={sp}>
                    {sp}
                  </option>
                ))}
              </select>

              <select
                aria-label="Queue access tier filter"
                value={queueAccessTier}
                onChange={(e) => {
                  setQueueAccessTier(e.target.value as 'All' | McqAccessTier);
                  setQueuePage(1);
                }}
                className="max-w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="All">All Access Tiers</option>
                <option value="free">Free MCQs</option>
                <option value="premium">Premium MCQs</option>
              </select>

              <select
                aria-label="Queue classification filter"
                value={queueClassification}
                onChange={(e) => {
                  setQueueClassification(e.target.value as 'All' | McqClassificationStatus);
                  setQueuePage(1);
                }}
                className="max-w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="All">All Classification</option>
                <option value="valid">Classified (valid)</option>
                <option value="unclassified">Unclassified Only</option>
              </select>

              <button
                type="button"
                onClick={() => {
                  if (queueClassification === 'unclassified') {
                    setQueueClassification('All');
                  } else {
                    setQueueType('mcq');
                    setQueueClassification('unclassified');
                  }
                  setQueuePage(1);
                }}
                className={`px-3 py-1.5 rounded-lg border font-semibold whitespace-nowrap shrink-0 ${
                  queueClassification === 'unclassified'
                    ? 'bg-amber-600 text-white border-amber-600'
                    : 'border-amber-500 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30'
                }`}
              >
                Unclassified Queue
              </button>

              <select
                aria-label="Queue option format filter"
                value={queueFormat}
                onChange={(e) => {
                  setQueueFormat(e.target.value as 'All' | '4' | '5');
                  setQueuePage(1);
                }}
                className="max-w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="All">All Formats (4 &amp; 5 Opt)</option>
                <option value="5">5-Option (A–E)</option>
                <option value="4">4-Option (A–D)</option>
              </select>

              <input
                aria-label="Search saved question bank"
                value={queueSearch}
                onChange={(e) => {
                  setQueueSearch(e.target.value);
                  setQueuePage(1);
                }}
                placeholder="Search ID, stem, topic, reference..."
                className="flex-1 min-w-0 sm:min-w-[200px] w-full sm:w-auto px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent"
              />
            </div>

            <div className="space-y-2.5">
              {loadingQueue && queueRows.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">Loading database items...</div>
              ) : queueRows.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  No items match the current filters.
                </div>
              ) : (
                queueRows.map(({ itemType, item }) => {
                  const isMcq = itemType === 'mcq';
                  const mcq = item as McqItem;
                  const ol = item as OneLinerItem;
                  return (
                    <div
                      key={item.id}
                      className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-start justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 text-slate-500 dark:text-slate-400">
                          <span className="font-mono font-bold text-slate-900 dark:text-white">{item.id}</span>
                          <span>·</span>
                          <span className="uppercase font-semibold">
                            {isMcq ? `MCQ (${mcq.options?.length || 4}-Opt)` : 'One-Liner'}
                          </span>
                          {isMcq && mcq.course && (
                            <>
                              <span>·</span>
                              <span className="font-semibold text-slate-700 dark:text-slate-200">{mcq.course}</span>
                            </>
                          )}
                          <span>·</span>
                          <span>{item.academicLevel}</span>
                          <span>·</span>
                          <span className="text-teal-700 dark:text-teal-400 font-semibold">
                            {item.specialty || item.subject}
                          </span>
                          <span>·</span>
                          <span>{item.topic}</span>
                          {isMcq && mcq.accessTier && (
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                                mcq.accessTier === 'premium'
                                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                  : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                              }`}
                            >
                              {mcq.accessTier}
                            </span>
                          )}
                          {isMcq && mcq.classificationStatus === 'unclassified' && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
                              unclassified
                            </span>
                          )}
                          {isMcq && mcq.category && (
                            <>
                              <span>·</span>
                              <span>{mcq.category}</span>
                            </>
                          )}
                        </div>
                        <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                          {isMcq ? mcq.question : ol.question || ol.fact}
                        </div>
                        <div className="text-slate-500 dark:text-slate-400">
                          Ref: <em>{item.reference}</em>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5 shrink-0">
                        {isMcq && (
                          <>
                            <button
                              type="button"
                              onClick={() => setInspectingMcq(mcq)}
                              className="px-2.5 py-1 rounded border border-teal-600 text-teal-700 dark:text-teal-300 font-semibold hover:bg-teal-50 dark:hover:bg-teal-950/40"
                            >
                              Open
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setReclassifyingMcq(mcq);
                                setReclassDraft({
                                  course: mcq.course || 'MBBS',
                                  collection: mcq.collection || 'MBBS_MCQs',
                                  academicLevel: mcq.academicLevel || '1st Year MBBS',
                                  subject: mcq.subject || 'Anatomy',
                                  specialty: mcq.specialty || mcq.subject || 'Anatomy',
                                  chapter: mcq.chapter || '',
                                  topic: mcq.topic || '',
                                  accessTier: mcq.accessTier || 'free',
                                  classificationStatus: mcq.classificationStatus || 'valid',
                                });
                              }}
                              className="px-2.5 py-1 rounded border border-amber-500 text-amber-700 dark:text-amber-300 font-semibold hover:bg-amber-50 dark:hover:bg-amber-950/40"
                            >
                              Reclassify
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setEditingRow({ itemType, item });
                            setEditSubject(item.subject);
                            setEditSpecialty(item.specialty || item.subject);
                            setEditTopic(item.topic);
                            setEditText(isMcq ? mcq.question : ol.question || ol.fact);
                            if (isMcq) {
                              setEditOptions([...(mcq.options || ['', '', '', ''])]);
                              setEditIncorrectExplanations([
                                ...(mcq.incorrectExplanations || (mcq.options || []).map(() => '')),
                              ]);
                              setEditCorrectIndex(mcq.correctIndex ?? 0);
                              setEditCategory(mcq.category || '');
                              setEditDifficulty((mcq.difficulty as DifficultyLabel) || 'Intermediate');
                              setEditDifficultyLevel(mcq.difficultyLevel || 2);
                              setEditImageFindings(mcq.imageFindings || '');
                            }
                            setEditAnswer(isMcq ? mcq.explanation : ol.answer || '');
                            setEditLearningObjective(isMcq ? mcq.learningObjective || '' : '');
                            setEditPearl(item.pearl || '');
                            setEditRef(item.reference);
                            setEditStatus(item.status);
                          }}
                          className="px-2.5 py-1 rounded bg-slate-900 text-white font-semibold"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteItem(item.id)}
                          className="px-2.5 py-1 rounded bg-rose-600 text-white font-semibold"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
              <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                Total matching: <strong>{queueTotal.toLocaleString()}</strong> · Page{' '}
                <strong className="font-mono">{queuePage}</strong> /{' '}
                <strong className="font-mono">{queueTotalPages}</strong>
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={queuePage <= 1}
                  onClick={() => setQueuePage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={queuePage >= queueTotalPages}
                  onClick={() => setQueuePage((p) => Math.min(queueTotalPages, p + 1))}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          </div>

          {/* MBBS Year Breakdown Summary */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <h3 className="font-bold text-base text-slate-900 dark:text-white">MBBS Year-Wise Saved Counts</h3>
            <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
              {MBBS_YEAR_TARGETS.map((y) => {
                const counts = bankStats?.byAcademicLevel[y.year] ?? { mcqs: 0, oneLiners: 0 };
                return (
                  <div
                    key={y.year}
                    className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700"
                  >
                    <div className="font-semibold text-slate-800 dark:text-slate-200">{y.year}</div>
                    <div className="font-mono tabular-nums text-slate-600 dark:text-slate-300 mt-1">
                      <strong>{counts.mcqs}</strong> MCQs · <strong>{counts.oneLiners}</strong> OL
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}

      {/* Receipt Screenshot Preview Modal */}
      {previewReceipt && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Easypaisa Receipt Screenshot"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl w-full max-w-lg p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Easypaisa Receipt · TID {previewReceipt.transactionId}
              </h3>
              <button
                type="button"
                onClick={() => setPreviewReceipt(null)}
                className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-xs font-semibold"
              >
                Close
              </button>
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-300">
              {previewReceipt.customerName} ({previewReceipt.customerEmail}) · {previewReceipt.planName} (PKR{' '}
              {previewReceipt.amountPkr.toLocaleString()})
            </div>
            <div className="max-h-[65vh] overflow-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-950 p-2 flex justify-center">
              <img
                src={previewReceipt.screenshotDataUrl}
                alt={`Payment screenshot for ${previewReceipt.transactionId}`}
                className="max-w-full h-auto rounded"
              />
            </div>
          </div>
        </div>
      )}

      {/* Edit Question Modal (Supports 4 & 5 Options A-E + One-Liners) */}
      {editingRow && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Edit Question Bank Item"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl w-full max-w-2xl p-6 max-h-[90vh] overflow-y-auto">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-3">
              Edit {editingRow.item.id} ({editingRow.itemType.toUpperCase()})
            </h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  const cleanOptions = editOptions.map((o) => o.trim()).filter(Boolean);
                  const patch =
                    editingRow.itemType === 'mcq'
                      ? {
                          specialty: editSpecialty,
                          subject: editSubject,
                          topic: editTopic,
                          category: editCategory.trim() || undefined,
                          difficulty: editDifficulty,
                          difficultyLevel: editDifficultyLevel,
                          imageFindings: editImageFindings.trim() || undefined,
                          question: editText,
                          options: cleanOptions,
                          correctIndex: Math.min(cleanOptions.length - 1, Math.max(0, editCorrectIndex)),
                          incorrectExplanations: cleanOptions.map(
                            (_, idx) => editIncorrectExplanations[idx]?.trim() || 'Incorrect option.'
                          ),
                          explanation: editAnswer,
                          learningObjective: editLearningObjective,
                          pearl: editPearl,
                          reference: editRef,
                          status: editStatus,
                        }
                      : {
                          specialty: editSpecialty,
                          subject: editSubject,
                          topic: editTopic,
                          question: editText,
                          answer: editAnswer,
                          fact: `${editText} ${editAnswer}`.trim(),
                          pearl: editPearl,
                          reference: editRef,
                          status: editStatus,
                        };
                  const res = await fetch(`/api/bank/questions/${encodeURIComponent(editingRow.item.id)}`, {
                    method: 'PATCH',
                    credentials: 'same-origin',
                    headers: { 'Content-Type': 'application/json', ...adminHeaders() },
                    body: JSON.stringify(patch),
                  });
                  if (!res.ok) throw new Error('Update failed');
                  setEditingRow(null);
                  await Promise.all([onRefreshBank(), fetchQueue(), fetchMbbsTopics()]);
                  onNotify(`Saved changes to ${editingRow.item.id}.`, 'success');
                } catch {
                  onNotify('Failed to save item changes.', 'error');
                }
              }}
              className="space-y-3 text-xs"
            >
              <div className="grid grid-cols-2 gap-2">
                <input
                  required
                  aria-label="Edit Specialty or Subject"
                  value={editSpecialty}
                  onChange={(e) => {
                    setEditSpecialty(e.target.value);
                    setEditSubject(e.target.value);
                  }}
                  placeholder="Specialty / Subject"
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent"
                />
                <input
                  required
                  aria-label="Edit Topic"
                  value={editTopic}
                  onChange={(e) => setEditTopic(e.target.value)}
                  placeholder="Topic"
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent"
                />
              </div>

              {editingRow.itemType === 'mcq' && (
                <div className="grid grid-cols-3 gap-2">
                  <input
                    aria-label="Edit Category"
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value)}
                    placeholder="Category (e.g., Clinical Vignette)"
                    className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent"
                  />
                  <select
                    aria-label="Edit Difficulty"
                    value={editDifficulty}
                    onChange={(e) => {
                      const val = e.target.value as DifficultyLabel;
                      setEditDifficulty(val);
                      const map: Record<string, number> = {
                        Basic: 1,
                        Easy: 1,
                        Intermediate: 2,
                        Moderate: 2,
                        Advanced: 3,
                        Difficult: 3,
                        Expert: 4,
                        'Very Difficult': 4,
                      };
                      setEditDifficultyLevel(map[val] || 2);
                    }}
                    className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    {['Basic', 'Intermediate', 'Advanced', 'Expert', 'Easy', 'Moderate', 'Difficult', 'Very Difficult'].map(
                      (d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      )
                    )}
                  </select>
                  <select
                    aria-label="Edit Correct Answer"
                    value={editCorrectIndex}
                    onChange={(e) => setEditCorrectIndex(Number(e.target.value))}
                    className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    {editOptions.map((_, idx) => (
                      <option key={idx} value={idx}>
                        Correct: {String.fromCharCode(65 + idx)}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <textarea
                required
                rows={3}
                aria-label="Edit Question Stem"
                value={editText}
                onChange={(e) => setEditText(e.target.value)}
                placeholder="Question stem"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent"
              />

              {editingRow.itemType === 'mcq' && (
                <>
                  <input
                    aria-label="Edit Diagnostic or Imaging Findings"
                    value={editImageFindings}
                    onChange={(e) => setEditImageFindings(e.target.value)}
                    placeholder="Optional Diagnostic / Imaging Findings"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent"
                  />
                  <div className="space-y-1.5">
                    <div className="font-semibold text-slate-700 dark:text-slate-300">
                      Options (A–{String.fromCharCode(64 + editOptions.length)})
                    </div>
                    {editOptions.map((opt, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <span className="font-mono font-bold w-5 shrink-0">
                          {String.fromCharCode(65 + idx)}.
                        </span>
                        <input
                          required={idx < 4}
                          aria-label={`Option ${String.fromCharCode(65 + idx)}`}
                          value={opt}
                          onChange={(e) =>
                            setEditOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                          }
                          className="flex-1 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-transparent"
                        />
                      </div>
                    ))}
                  </div>
                </>
              )}

              <textarea
                rows={2}
                aria-label="Edit Explanation or Answer"
                value={editAnswer}
                onChange={(e) => setEditAnswer(e.target.value)}
                placeholder={editingRow.itemType === 'mcq' ? 'Detailed explanation' : 'Short accurate answer'}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent"
              />
              {editingRow.itemType === 'mcq' && (
                <input
                  aria-label="Learning Objective"
                  value={editLearningObjective}
                  onChange={(e) => setEditLearningObjective(e.target.value)}
                  placeholder="Learning Objective"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent"
                />
              )}
              <div className="grid grid-cols-2 gap-2">
                <input
                  aria-label="Exam Pearl"
                  value={editPearl}
                  onChange={(e) => setEditPearl(e.target.value)}
                  placeholder="Exam Pearl"
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent"
                />
                <select
                  aria-label="Workflow status"
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as QuestionWorkflowStatus)}
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="published">published</option>
                  <option value="reviewed">reviewed</option>
                  <option value="approved">approved</option>
                  <option value="generated">generated</option>
                  <option value="rejected">rejected</option>
                </select>
              </div>
              <input
                required
                aria-label="Textbook Reference"
                value={editRef}
                onChange={(e) => setEditRef(e.target.value)}
                placeholder="Textbook Reference"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingRow(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700"
                >
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 rounded-lg bg-teal-600 text-white font-semibold">
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Inspect MCQ Modal */}
      {inspectingMcq && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Inspect MCQ Details"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl w-full max-w-2xl p-6 max-h-[90vh] overflow-y-auto space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="font-mono text-xs font-bold text-teal-700 dark:text-teal-400">
                  {inspectingMcq.id}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {inspectingMcq.course || '—'} · {inspectingMcq.academicLevel} · {inspectingMcq.subject}
                  {inspectingMcq.chapter ? ` · ${inspectingMcq.chapter}` : ''} · {inspectingMcq.topic} ·{' '}
                  <strong className="uppercase">{inspectingMcq.accessTier || 'free'}</strong> ·{' '}
                  <strong className="uppercase">{inspectingMcq.classificationStatus || 'valid'}</strong>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectingMcq(null)}
                className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-xs font-semibold"
              >
                Close
              </button>
            </div>

            <h3 className="text-base font-semibold text-slate-900 dark:text-white leading-snug">
              {inspectingMcq.question}
            </h3>

            <div className="space-y-2 text-xs">
              {inspectingMcq.options.map((opt, idx) => {
                const isCorrect = idx === inspectingMcq.correctIndex;
                return (
                  <div
                    key={idx}
                    className={`p-3 rounded-lg border ${
                      isCorrect
                        ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/60 text-teal-950 dark:text-teal-100 font-semibold'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <span className="font-mono font-bold mr-2">{String.fromCharCode(65 + idx)}.</span>
                    {opt}
                    {isCorrect && <span className="ml-2 text-teal-700 dark:text-teal-300">(Correct)</span>}
                  </div>
                );
              })}
            </div>

            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2 text-xs">
              <div className="font-bold text-slate-800 dark:text-slate-200">Explanation</div>
              <p className="text-slate-700 dark:text-slate-300">{inspectingMcq.explanation}</p>
              {inspectingMcq.incorrectExplanations?.length > 0 && (
                <ul className="list-disc pl-5 space-y-1 text-slate-600 dark:text-slate-300">
                  {inspectingMcq.incorrectExplanations.map((ex, i) =>
                    i !== inspectingMcq.correctIndex ? (
                      <li key={i}>
                        <strong>{String.fromCharCode(65 + i)}:</strong> {ex}
                      </li>
                    ) : null
                  )}
                </ul>
              )}
              {inspectingMcq.pearl && (
                <div className="text-amber-800 dark:text-amber-300">
                  <strong>Exam Pearl:</strong> {inspectingMcq.pearl}
                </div>
              )}
              <div className="text-slate-500 dark:text-slate-400">
                Reference: <em>{inspectingMcq.reference}</em>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
              {onOpenMcq && (
                <button
                  type="button"
                  onClick={() => {
                    const m = inspectingMcq;
                    setInspectingMcq(null);
                    onOpenMcq(m.id, {
                      collection: m.collection,
                      academicLevel: m.academicLevel,
                      subject: m.subject,
                    });
                  }}
                  className="px-3.5 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold"
                >
                  Open in Practice Engine
                </button>
              )}
              <button
                type="button"
                onClick={() => setInspectingMcq(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reclassify MCQ Modal */}
      {reclassifyingMcq && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Reclassify MCQ"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl w-full max-w-xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Reclassify {reclassifyingMcq.id}
              </h3>
              <button
                type="button"
                onClick={() => setReclassifyingMcq(null)}
                className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-xs font-semibold"
              >
                Close
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
              {reclassifyingMcq.question}
            </p>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (savingReclass) return;
                setSavingReclass(true);
                try {
                  const res = await fetch(
                    `/api/admin/mcqs/${encodeURIComponent(reclassifyingMcq.id)}/classify`,
                    {
                      method: 'PATCH',
                      credentials: 'same-origin',
                      headers: { 'Content-Type': 'application/json', ...adminHeaders() },
                      body: JSON.stringify(reclassDraft),
                    }
                  );
                  const data = await res.json().catch(() => ({}));
                  if (!res.ok) throw new Error(data.error || 'Reclassification failed');
                  setReclassifyingMcq(null);
                  await Promise.all([onRefreshBank(), fetchQueue(), fetchAnalyticsAndHealth()]);
                  onNotify(`Reclassified ${reclassifyingMcq.id} as ${reclassDraft.subject} (${reclassDraft.academicLevel}).`, 'success');
                } catch (err) {
                  onNotify(err instanceof Error ? err.message : 'Failed to reclassify MCQ.', 'error');
                } finally {
                  setSavingReclass(false);
                }
              }}
              className="grid sm:grid-cols-2 gap-3 text-xs"
            >
              <div>
                <label className="block font-semibold mb-1">Course</label>
                <select
                  value={reclassDraft.course}
                  onChange={(e) => setReclassDraft((p) => ({ ...p, course: e.target.value as McqCourse }))}
                  className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="MBBS">MBBS</option>
                  <option value="House Officer">House Officer</option>
                  <option value="FCPS Part 1">FCPS Part 1</option>
                  <option value="FCPS Part 2">FCPS Part 2</option>
                  <option value="Postgraduate">Postgraduate</option>
                  <option value="Allied">Allied</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Academic Level</label>
                <select
                  value={reclassDraft.academicLevel}
                  onChange={(e) => setReclassDraft((p) => ({ ...p, academicLevel: e.target.value }))}
                  className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  {ACADEMIC_LEVELS.map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {lvl}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Subject</label>
                <input
                  required
                  value={reclassDraft.subject}
                  onChange={(e) =>
                    setReclassDraft((p) => ({ ...p, subject: e.target.value, specialty: e.target.value }))
                  }
                  className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-transparent"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Collection</label>
                <input
                  required
                  value={reclassDraft.collection}
                  onChange={(e) => setReclassDraft((p) => ({ ...p, collection: e.target.value }))}
                  className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-transparent"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Chapter</label>
                <input
                  value={reclassDraft.chapter}
                  onChange={(e) => setReclassDraft((p) => ({ ...p, chapter: e.target.value }))}
                  placeholder="Optional chapter"
                  className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-transparent"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Topic</label>
                <input
                  required
                  value={reclassDraft.topic}
                  onChange={(e) => setReclassDraft((p) => ({ ...p, topic: e.target.value }))}
                  className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-transparent"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Access Tier</label>
                <select
                  value={reclassDraft.accessTier}
                  onChange={(e) =>
                    setReclassDraft((p) => ({ ...p, accessTier: e.target.value as McqAccessTier }))
                  }
                  className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="free">free</option>
                  <option value="premium">premium</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Classification Status</label>
                <select
                  value={reclassDraft.classificationStatus}
                  onChange={(e) =>
                    setReclassDraft((p) => ({
                      ...p,
                      classificationStatus: e.target.value as McqClassificationStatus,
                    }))
                  }
                  className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="valid">valid</option>
                  <option value="unclassified">unclassified</option>
                </select>
              </div>
              <div className="sm:col-span-2 flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setReclassifyingMcq(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingReclass}
                  className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold disabled:opacity-50"
                >
                  {savingReclass ? 'Saving...' : 'Save Classification'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
