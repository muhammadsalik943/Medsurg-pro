import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  InstituteDuplicateIssue,
  InstituteQueryResponse,
  InstituteRecord,
  InstituteRowIssue,
  InstituteStatsResponse,
  InstituteUploadBatchResult,
} from '../types/medical';
import {
  chunkInstitutes,
  INSTITUTE_SECTORS,
  INSTITUTE_TYPES,
  parseInstitutePayload,
} from '../utils/instituteParser';

interface InstitutesViewProps {
  adminToken?: string | null;
  isOwner?: boolean;
  onOpenAdminLogin?: () => void;
  onNotify: (msg: string, type?: 'info' | 'success' | 'warn' | 'error') => void;
}

interface UploadVerificationSummary {
  mode: 'single' | 'bulk' | 'retry';
  requested: number;
  valid: number;
  insertedCount: number;
  failedCount: number;
  duplicateCount: number;
  totalInDb: number;
  failedRows: InstituteRowIssue[];
  duplicateRows: InstituteDuplicateIssue[];
  completedAt: string;
}

interface EditableFailedRow {
  rowIndex: number;
  errors: string[];
  name: string;
  shortCode: string;
  type: string;
  sector: string;
  city: string;
  provinceOrState: string;
  country: string;
  affiliation: string;
  recognizedBy: string;
  establishedYear: string;
  annualIntake: string;
  website: string;
  email: string;
  phone: string;
  notes: string;
}

const EMPTY_SINGLE_FORM = {
  name: '',
  shortCode: '',
  type: 'Medical College',
  sector: 'Public',
  city: '',
  provinceOrState: '',
  country: 'Pakistan',
  affiliation: '',
  recognizedBy: 'PMDC',
  establishedYear: '',
  annualIntake: '',
  website: '',
  email: '',
  phone: '',
  notes: '',
};

const CSV_TEMPLATE = [
  'Institute Name,Short Code,Type,Sector,City,Province/State,Country,Affiliation,Recognized By,Established Year,Annual Intake,Website',
  'Example Medical College,EMC,Medical College,Public,Lahore,Punjab,Pakistan,University of Health Sciences,PMDC,1975,150,https://example-med.edu.pk',
].join('\n');

export const InstitutesView: React.FC<InstitutesViewProps> = ({
  adminToken = null,
  isOwner = false,
  onOpenAdminLogin,
  onNotify,
}) => {
  const isAdminAuthed = Boolean(adminToken || isOwner);
  const [stats, setStats] = useState<InstituteStatsResponse | null>(null);
  const [directory, setDirectory] = useState<InstituteQueryResponse | null>(null);
  const [loadingDirectory, setLoadingDirectory] = useState(true);
  const [directoryError, setDirectoryError] = useState<string | null>(null);
  const adminHeaders = useMemo<Record<string, string>>(() => {
    const h: Record<string, string> = { 'x-requested-with': 'XMLHttpRequest' };
    if (adminToken) {
      h.Authorization = `Bearer ${adminToken}`;
    }
    return h;
  }, [adminToken]);

  // Filters & Pagination
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('All');
  const [sectorFilter, setSectorFilter] = useState('All');
  const [countryFilter, setCountryFilter] = useState('All');
  const [sortBy, setSortBy] = useState<'createdAt' | 'name' | 'city' | 'country' | 'establishedYear'>('createdAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  // Active workspace panel: directory-only, single add, or bulk upload
  const [activePanel, setActivePanel] = useState<'none' | 'single' | 'bulk'>('none');

  // Single Institute Form
  const [singleForm, setSingleForm] = useState(EMPTY_SINGLE_FORM);
  const [singleSubmitting, setSingleSubmitting] = useState(false);
  const [singleError, setSingleError] = useState<string | null>(null);

  // Bulk Upload Console
  const [bulkText, setBulkText] = useState('');
  const [useDefaultsForMissing, setUseDefaultsForMissing] = useState(false);
  const [defaultCity, setDefaultCity] = useState('');
  const [defaultCountry, setDefaultCountry] = useState('Pakistan');
  const [defaultType, setDefaultType] = useState('Medical College');
  const [defaultSector, setDefaultSector] = useState('Public');
  const [bulkUploading, setBulkUploading] = useState(false);
  const [bulkProgress, setBulkProgress] = useState<{
    processed: number;
    total: number;
    batchIndex: number;
    totalBatches: number;
  } | null>(null);
  const [bulkTransportError, setBulkTransportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Verification Report + Failed Retry State
  const [verification, setVerification] = useState<UploadVerificationSummary | null>(null);
  const [editableFailedRows, setEditableFailedRows] = useState<EditableFailedRow[]>([]);
  const [showDuplicatesList, setShowDuplicatesList] = useState(false);

  // Detail / Edit / Delete Modal
  const [selectedInstitute, setSelectedInstitute] = useState<InstituteRecord | null>(null);
  const [editingModal, setEditingModal] = useState(false);
  const [editDraft, setEditDraft] = useState<Record<string, string>>({});
  const [savingEdit, setSavingEdit] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedQuery(searchQuery);
      setPage(1);
    }, 200);
    return () => window.clearTimeout(t);
  }, [searchQuery]);

  const fetchInstitutesData = useCallback(async () => {
    setLoadingDirectory(true);
    setDirectoryError(null);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
        sortBy,
        sortDir,
      });
      if (debouncedQuery.trim()) qs.set('q', debouncedQuery.trim());
      if (typeFilter !== 'All') qs.set('type', typeFilter);
      if (sectorFilter !== 'All') qs.set('sector', sectorFilter);
      if (countryFilter !== 'All') qs.set('country', countryFilter);

      const [dirRes, statsRes] = await Promise.all([
        fetch(`/api/institutes?${qs.toString()}`),
        fetch('/api/institutes/stats'),
      ]);

      if (!dirRes.ok) {
        const body = await dirRes.json().catch(() => ({}));
        throw new Error(body.error || `Failed to load institutes (${dirRes.status})`);
      }
      if (!statsRes.ok) {
        const body = await statsRes.json().catch(() => ({}));
        throw new Error(body.error || `Failed to load institute stats (${statsRes.status})`);
      }

      const [dirJson, statsJson] = (await Promise.all([
        dirRes.json(),
        statsRes.json(),
      ])) as [InstituteQueryResponse, InstituteStatsResponse];

      setDirectory(dirJson);
      setStats(statsJson);
      return { dirJson, statsJson };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach institutes database.';
      setDirectoryError(msg);
      return null;
    } finally {
      setLoadingDirectory(false);
    }
  }, [page, pageSize, sortBy, sortDir, debouncedQuery, typeFilter, sectorFilter, countryFilter]);

  useEffect(() => {
    void fetchInstitutesData();
  }, [fetchInstitutesData]);

  const parsedBulk = useMemo(() => {
    return parseInstitutePayload(
      bulkText,
      useDefaultsForMissing
        ? {
            defaultCity,
            defaultCountry,
            defaultType,
            defaultSector,
          }
        : undefined
    );
  }, [bulkText, useDefaultsForMissing, defaultCity, defaultCountry, defaultType, defaultSector]);

  const syncFailedRowsState = (failedRows: InstituteRowIssue[]) => {
    setEditableFailedRows(
      failedRows.map((fr) => ({
        rowIndex: fr.rowIndex,
        errors: fr.errors,
        name: String(fr.raw.name ?? ''),
        shortCode: String(fr.raw.shortCode ?? ''),
        type: String(fr.raw.type ?? 'Medical College'),
        sector: String(fr.raw.sector ?? 'Public'),
        city: String(fr.raw.city ?? ''),
        provinceOrState: String(fr.raw.provinceOrState ?? ''),
        country: String(fr.raw.country ?? ''),
        affiliation: String(fr.raw.affiliation ?? ''),
        recognizedBy: String(fr.raw.recognizedBy ?? ''),
        establishedYear: String(fr.raw.establishedYear ?? ''),
        annualIntake: String(fr.raw.annualIntake ?? ''),
        website: String(fr.raw.website ?? ''),
        email: String(fr.raw.email ?? ''),
        phone: String(fr.raw.phone ?? ''),
        notes: String(fr.raw.notes ?? ''),
      }))
    );
  };

  const handleSingleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSingleSubmitting(true);
    setSingleError(null);
    try {
      const res = await fetch('/api/institutes', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', ...adminHeaders },
        body: JSON.stringify(singleForm),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg =
          res.status === 401
            ? 'Administrator sign-in required to add institutes.'
            : body.error || 'Failed to save institute.';
        setSingleError(msg);
        onNotify(msg, 'error');
        return;
      }

      const refreshed = await fetchInstitutesData();
      const liveTotal = refreshed?.statsJson.total ?? body.totalInDb ?? 0;

      setVerification({
        mode: 'single',
        requested: 1,
        valid: 1,
        insertedCount: 1,
        failedCount: 0,
        duplicateCount: 0,
        totalInDb: liveTotal,
        failedRows: [],
        duplicateRows: [],
        completedAt: new Date().toISOString(),
      });
      setEditableFailedRows([]);
      setSingleForm(EMPTY_SINGLE_FORM);
      onNotify(`Saved "${body.institute?.name}" to database (${liveTotal} total).`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Network error while saving institute.';
      setSingleError(msg);
      onNotify(msg, 'error');
    } finally {
      setSingleSubmitting(false);
    }
  };

  const runChunkedUpload = async (
    items: Array<Record<string, unknown>>,
    mode: 'bulk' | 'retry'
  ) => {
    if (items.length === 0) return;

    setBulkUploading(true);
    setBulkTransportError(null);

    const chunks = chunkInstitutes(items, 100);
    setBulkProgress({
      processed: 0,
      total: items.length,
      batchIndex: 0,
      totalBatches: chunks.length,
    });

    let requested = 0;
    let valid = 0;
    let insertedCount = 0;
    let failedCount = 0;
    let duplicateCount = 0;
    let totalInDb = stats?.total ?? 0;
    const allFailedRows: InstituteRowIssue[] = [];
    const allDuplicateRows: InstituteDuplicateIssue[] = [];

    try {
      for (let i = 0; i < chunks.length; i++) {
        const chunk = chunks[i];
        setBulkProgress({
          processed: i * 100,
          total: items.length,
          batchIndex: i + 1,
          totalBatches: chunks.length,
        });

        const res = await fetch('/api/institutes/upload', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', ...adminHeaders },
          body: JSON.stringify({
            items: chunk.items,
            rowOffset: chunk.offset,
          }),
        });

        const batchResult = (await res.json().catch(() => ({}))) as Partial<InstituteUploadBatchResult> & {
          error?: string;
        };

        if (!res.ok) {
          throw new Error(
            res.status === 401
              ? 'Administrator sign-in required to upload institutes.'
              : batchResult.error || `Batch ${i + 1} of ${chunks.length} failed with status ${res.status}.`
          );
        }

        requested += batchResult.requested ?? chunk.items.length;
        valid += batchResult.valid ?? 0;
        insertedCount += batchResult.insertedCount ?? 0;
        failedCount += batchResult.failedCount ?? 0;
        duplicateCount += batchResult.duplicateCount ?? 0;
        if (typeof batchResult.totalInDb === 'number') {
          totalInDb = batchResult.totalInDb;
        }
        if (Array.isArray(batchResult.failedRows)) {
          allFailedRows.push(...batchResult.failedRows);
        }
        if (Array.isArray(batchResult.duplicateRows)) {
          allDuplicateRows.push(...batchResult.duplicateRows);
        }

        setBulkProgress({
          processed: Math.min(items.length, chunk.offset + chunk.items.length),
          total: items.length,
          batchIndex: i + 1,
          totalBatches: chunks.length,
        });
      }

      const refreshed = await fetchInstitutesData();
      const confirmedTotal = refreshed?.statsJson.total ?? totalInDb;

      setVerification({
        mode,
        requested,
        valid,
        insertedCount,
        failedCount,
        duplicateCount,
        totalInDb: confirmedTotal,
        failedRows: allFailedRows,
        duplicateRows: allDuplicateRows,
        completedAt: new Date().toISOString(),
      });
      syncFailedRowsState(allFailedRows);
      setShowDuplicatesList(allDuplicateRows.length > 0 && insertedCount === 0);

      if (insertedCount > 0 && failedCount === 0 && duplicateCount === 0) {
        onNotify(`Successfully saved all ${insertedCount} institutes to database.`, 'success');
      } else if (insertedCount > 0) {
        onNotify(
          `Saved ${insertedCount} of ${requested} institutes (${duplicateCount} duplicates, ${failedCount} failed).`,
          'warn'
        );
      } else {
        onNotify(
          `0 new institutes saved (${duplicateCount} duplicates, ${failedCount} validation errors).`,
          'warn'
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Batch upload failed.';
      setBulkTransportError(msg);
      onNotify(msg, 'error');
      await fetchInstitutesData();
    } finally {
      setBulkUploading(false);
    }
  };

  const handleBulkSubmit = async () => {
    if (parsedBulk.parseError) {
      setBulkTransportError(parsedBulk.parseError);
      return;
    }
    if (parsedBulk.items.length === 0) {
      setBulkTransportError('Paste CSV, JSON, or structured lines, or select a file first.');
      return;
    }
    await runChunkedUpload(parsedBulk.items, 'bulk');
  };

  const handleRetryFailedRows = async () => {
    if (editableFailedRows.length === 0) return;
    const payload = editableFailedRows.map((row) => ({
      name: row.name,
      shortCode: row.shortCode,
      type: row.type,
      sector: row.sector,
      city: row.city,
      provinceOrState: row.provinceOrState,
      country: row.country,
      affiliation: row.affiliation,
      recognizedBy: row.recognizedBy,
      establishedYear: row.establishedYear,
      annualIntake: row.annualIntake,
      website: row.website,
      email: row.email,
      phone: row.phone,
      notes: row.notes,
    }));
    await runChunkedUpload(payload, 'retry');
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setBulkText(text);
      setBulkTransportError(null);
      onNotify(`Loaded "${file.name}" (${text.length.toLocaleString()} chars).`, 'info');
    } catch {
      onNotify('Could not read the selected file.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const openInstituteModal = (inst: InstituteRecord, editMode = false) => {
    setSelectedInstitute(inst);
    setEditingModal(editMode);
    setConfirmDeleteId(null);
    setEditDraft({
      name: inst.name,
      shortCode: inst.shortCode || '',
      type: inst.type,
      sector: inst.sector,
      city: inst.city,
      provinceOrState: inst.provinceOrState || '',
      country: inst.country,
      affiliation: inst.affiliation || '',
      recognizedBy: inst.recognizedBy || '',
      establishedYear: inst.establishedYear ? String(inst.establishedYear) : '',
      annualIntake: inst.annualIntake ? String(inst.annualIntake) : '',
      website: inst.website || '',
      email: inst.email || '',
      phone: inst.phone || '',
      notes: inst.notes || '',
    });
  };

  const handleSaveEditModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInstitute) return;
    setSavingEdit(true);
    try {
      const res = await fetch(`/api/institutes/${encodeURIComponent(selectedInstitute.id)}`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', ...adminHeaders },
        body: JSON.stringify(editDraft),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        onNotify(
          res.status === 401
            ? 'Administrator sign-in required to update institutes.'
            : body.error || 'Failed to update institute.',
          'error'
        );
        return;
      }
      setSelectedInstitute(body.institute);
      setEditingModal(false);
      await fetchInstitutesData();
      onNotify('Institute record updated.', 'success');
    } catch {
      onNotify('Network error updating institute.', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteInstitute = async (id: string) => {
    try {
      const res = await fetch(`/api/institutes/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: adminHeaders,
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        onNotify(
          res.status === 401
            ? 'Administrator sign-in required to delete institutes.'
            : body.error || 'Failed to delete institute.',
          'error'
        );
        return;
      }
      setSelectedInstitute(null);
      setConfirmDeleteId(null);
      await fetchInstitutesData();
      onNotify('Institute deleted from database.', 'info');
    } catch {
      onNotify('Network error deleting institute.', 'error');
    }
  };

  const totalSaved = stats?.total ?? 0;
  const distinctCountries = Object.keys(stats?.byCountry ?? {}).length;
  const publicCount = stats?.bySector?.['Public'] ?? 0;
  const privateCount = stats?.bySector?.['Private'] ?? 0;

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            MedSurg Pro / Institutes Database
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white mt-0.5">
            Medical Institutes Directory
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Persistent institution registry supporting verified single entry and chunked bulk uploads (100–500+ records).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setSingleError(null);
              setActivePanel((p) => (p === 'single' ? 'none' : 'single'));
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
              activePanel === 'single'
                ? 'bg-slate-900 text-white border-slate-900 dark:bg-teal-600 dark:border-teal-600'
                : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Plus className="w-4 h-4" />
            <span>Add Single Institute</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setBulkTransportError(null);
              setActivePanel((p) => (p === 'bulk' ? 'none' : 'bulk'));
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activePanel === 'bulk'
                ? 'bg-teal-700 text-white'
                : 'bg-teal-600 hover:bg-teal-700 text-white'
            }`}
          >
            <Upload className="w-4 h-4" />
            <span>Bulk Upload</span>
          </button>

          <a
            href="/api/institutes/export?format=csv"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            <span>Export CSV</span>
          </a>
        </div>
      </div>

      {/* KPI Strip — Single-elevation bordered grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Saved &amp; Displayed in DB
          </div>
          <div
            data-testid="institutes-db-total"
            className="text-2xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums"
          >
            {totalSaved.toLocaleString()}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            Showing {directory?.items.length ?? 0} on page {directory?.page ?? 1} of{' '}
            {directory?.totalPages ?? 1}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Countries</div>
          <div className="text-2xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
            {distinctCountries}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {Object.keys(stats?.byType ?? {}).length} institute categories
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Public / Private Split
          </div>
          <div className="text-2xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
            {publicCount.toLocaleString()} / {privateCount.toLocaleString()}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            Other sectors: {(totalSaved - publicCount - privateCount).toLocaleString()}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Last Persisted Sync
          </div>
          <div className="text-sm font-semibold text-slate-900 dark:text-white mt-2 tabular-nums">
            {stats?.lastUpdatedAt
              ? new Date(stats.lastUpdatedAt).toLocaleString()
              : 'No records saved yet'}
          </div>
          <button
            type="button"
            onClick={() => void fetchInstitutesData()}
            className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Refresh from DB</span>
          </button>
        </div>
      </div>

      {/* Single Institute Entry Form */}
      {activePanel === 'single' && (
        <section className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Add Single Medical Institute
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Validates required fields, blocks duplicate entries, and saves directly to disk storage.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActivePanel('none')}
              aria-label="Close single institute form"
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {!isAdminAuthed && (
            <div className="mb-4 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300 flex flex-wrap items-center justify-between gap-2">
              <span>Administrator authentication is required to add or modify institutes.</span>
              {onOpenAdminLogin && (
                <button
                  type="button"
                  onClick={onOpenAdminLogin}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-teal-600 text-white font-semibold whitespace-nowrap shrink-0"
                >
                  Sign In as Admin
                </button>
              )}
            </div>
          )}

          {singleError && (
            <div className="mb-4 p-3 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{singleError}</span>
            </div>
          )}

          <form onSubmit={handleSingleSubmit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            <div className="sm:col-span-2">
              <label htmlFor="single-inst-name" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Institute Name *
              </label>
              <input
                id="single-inst-name"
                type="text"
                required
                value={singleForm.name}
                onChange={(e) => setSingleForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="e.g., King Edward Medical University"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label htmlFor="single-inst-code" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Short Code
              </label>
              <input
                id="single-inst-code"
                type="text"
                value={singleForm.shortCode}
                onChange={(e) => setSingleForm((p) => ({ ...p, shortCode: e.target.value }))}
                placeholder="e.g., KEMU"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono"
              />
            </div>

            <div>
              <label htmlFor="single-inst-type" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Institute Type *
              </label>
              <select
                id="single-inst-type"
                value={singleForm.type}
                onChange={(e) => setSingleForm((p) => ({ ...p, type: e.target.value }))}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                {INSTITUTE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="single-inst-sector" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Sector *
              </label>
              <select
                id="single-inst-sector"
                value={singleForm.sector}
                onChange={(e) => setSingleForm((p) => ({ ...p, sector: e.target.value }))}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                {INSTITUTE_SECTORS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="single-inst-city" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                City *
              </label>
              <input
                id="single-inst-city"
                type="text"
                required
                value={singleForm.city}
                onChange={(e) => setSingleForm((p) => ({ ...p, city: e.target.value }))}
                placeholder="e.g., Lahore"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label htmlFor="single-inst-province" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Province / State
              </label>
              <input
                id="single-inst-province"
                type="text"
                value={singleForm.provinceOrState}
                onChange={(e) => setSingleForm((p) => ({ ...p, provinceOrState: e.target.value }))}
                placeholder="e.g., Punjab"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label htmlFor="single-inst-country" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Country *
              </label>
              <input
                id="single-inst-country"
                type="text"
                required
                value={singleForm.country}
                onChange={(e) => setSingleForm((p) => ({ ...p, country: e.target.value }))}
                placeholder="e.g., Pakistan"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label htmlFor="single-inst-affiliation" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Affiliated University
              </label>
              <input
                id="single-inst-affiliation"
                type="text"
                value={singleForm.affiliation}
                onChange={(e) => setSingleForm((p) => ({ ...p, affiliation: e.target.value }))}
                placeholder="e.g., University of Health Sciences"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label htmlFor="single-inst-recognized" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Recognized By
              </label>
              <input
                id="single-inst-recognized"
                type="text"
                value={singleForm.recognizedBy}
                onChange={(e) => setSingleForm((p) => ({ ...p, recognizedBy: e.target.value }))}
                placeholder="e.g., PMDC, CPSP, WHO"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label htmlFor="single-inst-year" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Established Year
              </label>
              <input
                id="single-inst-year"
                type="number"
                min={1700}
                max={2030}
                value={singleForm.establishedYear}
                onChange={(e) => setSingleForm((p) => ({ ...p, establishedYear: e.target.value }))}
                placeholder="e.g., 1860"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="single-inst-intake" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Annual Intake (Seats)
              </label>
              <input
                id="single-inst-intake"
                type="number"
                min={1}
                max={10000}
                value={singleForm.annualIntake}
                onChange={(e) => setSingleForm((p) => ({ ...p, annualIntake: e.target.value }))}
                placeholder="e.g., 325"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="single-inst-website" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Website
              </label>
              <input
                id="single-inst-website"
                type="text"
                value={singleForm.website}
                onChange={(e) => setSingleForm((p) => ({ ...p, website: e.target.value }))}
                placeholder="https://kemu.edu.pk"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label htmlFor="single-inst-email" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Email
              </label>
              <input
                id="single-inst-email"
                type="email"
                value={singleForm.email}
                onChange={(e) => setSingleForm((p) => ({ ...p, email: e.target.value }))}
                placeholder="registrar@kemu.edu.pk"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3 flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSingleForm(EMPTY_SINGLE_FORM)}
                className="px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Clear Fields
              </button>
              <button
                type="submit"
                disabled={singleSubmitting}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-teal-600 hover:bg-teal-700 text-white disabled:opacity-60 whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>{singleSubmitting ? 'Saving to Database...' : 'Save Institute'}</span>
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Bulk Upload Console */}
      {activePanel === 'bulk' && (
        <section className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Bulk Upload Institutes (CSV, TSV, JSON, or Structured Text)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Uploads are validated row-by-row and committed in reliable 100-record batches with zero silent truncation.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.tsv,.json,.txt"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Choose File (.csv / .json)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setBulkText(CSV_TEMPLATE);
                  setBulkTransportError(null);
                }}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                Load CSV Template
              </button>
              <button
                type="button"
                onClick={() => setActivePanel('none')}
                aria-label="Close bulk upload panel"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {!isAdminAuthed && (
            <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300 flex flex-wrap items-center justify-between gap-2">
              <span>Administrator authentication is required to commit bulk institute uploads.</span>
              {onOpenAdminLogin && (
                <button
                  type="button"
                  onClick={onOpenAdminLogin}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-teal-600 text-white font-semibold whitespace-nowrap shrink-0"
                >
                  Sign In as Admin
                </button>
              )}
            </div>
          )}

          <div>
            <label htmlFor="bulk-institutes-input" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Paste CSV, JSON Array, or Delimited Lines (supports 100, 500, or 1,000+ rows)
            </label>
            <textarea
              id="bulk-institutes-input"
              rows={8}
              value={bulkText}
              onChange={(e) => {
                setBulkText(e.target.value);
                setBulkTransportError(null);
              }}
              placeholder={`Paste CSV with headers (Name, Short Code, Type, Sector, City, Country, Affiliation, Established Year)\nor JSON array: [{"name": "...", "city": "...", "country": "..."}]`}
              className="w-full px-3 py-2.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-500"
            />
          </div>

          {/* Optional Defaults for Missing Location/Category Fields */}
          <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3 bg-slate-50 dark:bg-slate-950/60 space-y-2.5">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={useDefaultsForMissing}
                onChange={(e) => setUseDefaultsForMissing(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-700 text-teal-600 focus:ring-teal-500"
              />
              <span>Fill blank City, Country, Type, or Sector cells with defaults below</span>
            </label>

            {useDefaultsForMissing && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-1">
                <div>
                  <label htmlFor="bulk-default-city" className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Fallback City
                  </label>
                  <input
                    id="bulk-default-city"
                    type="text"
                    value={defaultCity}
                    onChange={(e) => setDefaultCity(e.target.value)}
                    placeholder="Optional default city"
                    className="w-full px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label htmlFor="bulk-default-country" className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Fallback Country
                  </label>
                  <input
                    id="bulk-default-country"
                    type="text"
                    value={defaultCountry}
                    onChange={(e) => setDefaultCountry(e.target.value)}
                    placeholder="Pakistan"
                    className="w-full px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label htmlFor="bulk-default-type" className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Fallback Type
                  </label>
                  <select
                    id="bulk-default-type"
                    value={defaultType}
                    onChange={(e) => setDefaultType(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    {INSTITUTE_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="bulk-default-sector" className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Fallback Sector
                  </label>
                  <select
                    id="bulk-default-sector"
                    value={defaultSector}
                    onChange={(e) => setDefaultSector(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    {INSTITUTE_SECTORS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </div>

          {parsedBulk.parseError && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
              {parsedBulk.parseError}
            </div>
          )}

          {bulkTransportError && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
              {bulkTransportError}
            </div>
          )}

          {/* Live Parsed Preview & Batch Plan */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <div className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
              {parsedBulk.items.length > 0 ? (
                <span>
                  Detected <strong className="text-slate-900 dark:text-white">{parsedBulk.items.length.toLocaleString()}</strong>{' '}
                  rows ({parsedBulk.detectedFormat.toUpperCase()}) · Will commit in{' '}
                  <strong className="text-slate-900 dark:text-white">
                    {Math.ceil(parsedBulk.items.length / 100)}
                  </strong>{' '}
                  reliable {Math.ceil(parsedBulk.items.length / 100) === 1 ? 'batch' : 'batches'}
                </span>
              ) : (
                <span>No rows detected yet. Paste CSV/JSON or upload a file.</span>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setBulkText('');
                  setBulkTransportError(null);
                }}
                disabled={bulkUploading || !bulkText}
                className="px-3 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                Clear
              </button>
              <button
                type="button"
                data-testid="submit-bulk-institutes"
                onClick={() => void handleBulkSubmit()}
                disabled={bulkUploading || parsedBulk.items.length === 0 || Boolean(parsedBulk.parseError)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-teal-600 hover:bg-teal-700 text-white disabled:opacity-50 whitespace-nowrap"
              >
                <Upload className="w-4 h-4" />
                <span>
                  {bulkUploading
                    ? 'Uploading Batches...'
                    : `Upload & Save ${parsedBulk.items.length.toLocaleString()} Institutes`}
                </span>
              </button>
            </div>
          </div>

          {bulkProgress && bulkUploading && (
            <div className="space-y-1.5 pt-1">
              <div className="flex justify-between text-xs font-medium text-slate-600 dark:text-slate-400 tabular-nums">
                <span>
                  Processing batch {bulkProgress.batchIndex} of {bulkProgress.totalBatches}
                </span>
                <span>
                  {bulkProgress.processed.toLocaleString()} / {bulkProgress.total.toLocaleString()} records
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-teal-600 transition-all duration-150"
                  style={{
                    width: `${Math.round((bulkProgress.processed / Math.max(1, bulkProgress.total)) * 100)}%`,
                  }}
                />
              </div>
            </div>
          )}
        </section>
      )}

      {/* Exact Server-Verified Upload Report & Failed-Row Retry Console */}
      {verification && (
        <section
          data-testid="upload-verification-report"
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {verification.failedCount === 0 && verification.insertedCount > 0 ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="w-5 h-5 text-amber-600 shrink-0" />
              )}
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Upload Verification Report
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  Completed at {new Date(verification.completedAt).toLocaleTimeString()} · Mode:{' '}
                  {verification.mode.toUpperCase()}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setVerification(null)}
              aria-label="Dismiss verification report"
              className="self-start sm:self-auto text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
            >
              Dismiss
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Requested</div>
              <div data-testid="verify-requested" className="text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                {verification.requested.toLocaleString()}
              </div>
            </div>
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Valid</div>
              <div data-testid="verify-valid" className="text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                {verification.valid.toLocaleString()}
              </div>
            </div>
            <div className="border border-emerald-200 dark:border-emerald-900 bg-emerald-50/50 dark:bg-emerald-950/20 rounded-lg p-3">
              <div className="text-[11px] text-emerald-700 dark:text-emerald-400">Successfully Added</div>
              <div data-testid="verify-inserted" className="text-lg font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                {verification.insertedCount.toLocaleString()}
              </div>
            </div>
            <div className="border border-amber-200 dark:border-amber-900 bg-amber-50/50 dark:bg-amber-950/20 rounded-lg p-3">
              <div className="text-[11px] text-amber-700 dark:text-amber-400">Duplicate Skipped</div>
              <div data-testid="verify-duplicate" className="text-lg font-bold text-amber-700 dark:text-amber-400 tabular-nums">
                {verification.duplicateCount.toLocaleString()}
              </div>
            </div>
            <div className="border border-rose-200 dark:border-rose-900 bg-rose-50/50 dark:bg-rose-950/20 rounded-lg p-3">
              <div className="text-[11px] text-rose-700 dark:text-rose-400">Failed</div>
              <div data-testid="verify-failed" className="text-lg font-bold text-rose-700 dark:text-rose-400 tabular-nums">
                {verification.failedCount.toLocaleString()}
              </div>
            </div>
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Displayed in DB</div>
              <div data-testid="verify-displayed" className="text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                {verification.totalInDb.toLocaleString()}
              </div>
            </div>
          </div>

          {/* Failed Rows Recovery Editor */}
          {editableFailedRows.length > 0 && (
            <div className="border border-rose-200 dark:border-rose-900 rounded-lg p-4 space-y-3 bg-rose-50/30 dark:bg-rose-950/10">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold text-rose-800 dark:text-rose-300">
                    Failed Rows ({editableFailedRows.length}) — Edit &amp; Retry Without Duplicating Saved Records
                  </h3>
                  <p className="text-[11px] text-rose-700 dark:text-rose-400 mt-0.5">
                    Fix the validation errors below and click Retry Failed Rows to insert only these corrected entries.
                  </p>
                </div>
                <button
                  type="button"
                  data-testid="retry-failed-institutes"
                  disabled={bulkUploading}
                  onClick={() => void handleRetryFailedRows()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Retry {editableFailedRows.length} Failed Rows</span>
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-rose-200 dark:border-rose-900 text-slate-600 dark:text-slate-400">
                      <th className="py-2 pr-3 font-semibold">Row #</th>
                      <th className="py-2 pr-3 font-semibold">Institute Name *</th>
                      <th className="py-2 pr-3 font-semibold">City *</th>
                      <th className="py-2 pr-3 font-semibold">Country *</th>
                      <th className="py-2 pr-3 font-semibold">Type</th>
                      <th className="py-2 font-semibold">Validation Error</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-rose-100 dark:divide-rose-950">
                    {editableFailedRows.map((row, idx) => (
                      <tr key={`${row.rowIndex}-${idx}`}>
                        <td className="py-2 pr-3 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          #{row.rowIndex}
                        </td>
                        <td className="py-2 pr-3">
                          <input
                            type="text"
                            aria-label={`Row ${row.rowIndex} name`}
                            value={row.name}
                            onChange={(e) =>
                              setEditableFailedRows((prev) =>
                                prev.map((r, i) => (i === idx ? { ...r, name: e.target.value } : r))
                              )
                            }
                            className="w-48 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                          />
                        </td>
                        <td className="py-2 pr-3">
                          <input
                            type="text"
                            aria-label={`Row ${row.rowIndex} city`}
                            value={row.city}
                            onChange={(e) =>
                              setEditableFailedRows((prev) =>
                                prev.map((r, i) => (i === idx ? { ...r, city: e.target.value } : r))
                              )
                            }
                            className="w-32 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                          />
                        </td>
                        <td className="py-2 pr-3">
                          <input
                            type="text"
                            aria-label={`Row ${row.rowIndex} country`}
                            value={row.country}
                            onChange={(e) =>
                              setEditableFailedRows((prev) =>
                                prev.map((r, i) => (i === idx ? { ...r, country: e.target.value } : r))
                              )
                            }
                            className="w-32 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                          />
                        </td>
                        <td className="py-2 pr-3">
                          <select
                            aria-label={`Row ${row.rowIndex} type`}
                            value={
                              INSTITUTE_TYPES.includes(row.type as (typeof INSTITUTE_TYPES)[number])
                                ? row.type
                                : 'Medical College'
                            }
                            onChange={(e) =>
                              setEditableFailedRows((prev) =>
                                prev.map((r, i) => (i === idx ? { ...r, type: e.target.value } : r))
                              )
                            }
                            className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                          >
                            {INSTITUTE_TYPES.map((t) => (
                              <option key={t} value={t}>
                                {t}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 text-rose-700 dark:text-rose-300">
                          {row.errors.join(' ')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Duplicate List */}
          {verification.duplicateRows.length > 0 && (
            <div className="border border-amber-200 dark:border-amber-900 rounded-lg p-3 bg-amber-50/30 dark:bg-amber-950/10">
              <button
                type="button"
                onClick={() => setShowDuplicatesList((s) => !s)}
                className="text-xs font-semibold text-amber-800 dark:text-amber-300 hover:underline"
              >
                {showDuplicatesList ? 'Hide' : 'Show'} {verification.duplicateRows.length} Duplicate Skipped Rows
              </button>
              {showDuplicatesList && (
                <div className="mt-2 max-h-48 overflow-y-auto space-y-1 text-xs text-slate-700 dark:text-slate-300">
                  {verification.duplicateRows.slice(0, 100).map((d, idx) => (
                    <div key={`${d.rowIndex}-${idx}`} className="tabular-nums">
                      Row #{d.rowIndex}: <strong>{d.name}</strong> ({d.city}, {d.country}) — {d.reason}
                    </div>
                  ))}
                  {verification.duplicateRows.length > 100 && (
                    <div className="text-slate-500">
                      Showing first 100 of {verification.duplicateRows.length} duplicates.
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Search, Filter & Directory Table */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {/* Filter Toolbar */}
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              aria-label="Search institutes by name, code, city, country, or affiliation"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search institute name, short code, city, country, affiliation..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by institute type"
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              <option value="All">All Types</option>
              {(directory?.facets.types || []).map((f) => (
                <option key={f.value} value={f.value}>
                  {f.value} ({f.count})
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by sector"
              value={sectorFilter}
              onChange={(e) => {
                setSectorFilter(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              <option value="All">All Sectors</option>
              {(directory?.facets.sectors || []).map((f) => (
                <option key={f.value} value={f.value}>
                  {f.value} ({f.count})
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by country"
              value={countryFilter}
              onChange={(e) => {
                setCountryFilter(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              <option value="All">All Countries</option>
              {(directory?.facets.countries || []).map((f) => (
                <option key={f.value} value={f.value}>
                  {f.value} ({f.count})
                </option>
              ))}
            </select>

            <select
              aria-label="Sort institutes"
              value={`${sortBy}:${sortDir}`}
              onChange={(e) => {
                const [sb, sd] = e.target.value.split(':') as [
                  'createdAt' | 'name' | 'city' | 'country' | 'establishedYear',
                  'asc' | 'desc',
                ];
                setSortBy(sb);
                setSortDir(sd);
                setPage(1);
              }}
              className="px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              <option value="createdAt:desc">Newest Added</option>
              <option value="name:asc">Name (A–Z)</option>
              <option value="name:desc">Name (Z–A)</option>
              <option value="city:asc">City (A–Z)</option>
              <option value="establishedYear:asc">Oldest Established</option>
              <option value="establishedYear:desc">Newest Established</option>
            </select>

            <select
              aria-label="Rows per page"
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 tabular-nums"
            >
              <option value={25}>25 / page</option>
              <option value={50}>50 / page</option>
              <option value={100}>100 / page</option>
            </select>
          </div>
        </div>

        {/* Table / Empty / Loading / Error States */}
        {directoryError ? (
          <div className="p-8 text-center space-y-3">
            <AlertCircle className="w-8 h-8 text-rose-600 mx-auto" />
            <div className="text-sm font-semibold text-slate-900 dark:text-white">
              Could not load institutes
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">{directoryError}</div>
            <button
              type="button"
              onClick={() => void fetchInstitutesData()}
              className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-slate-900 text-white dark:bg-teal-600"
            >
              Retry Connection
            </button>
          </div>
        ) : loadingDirectory && !directory ? (
          <div className="p-4 space-y-2.5">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="h-10 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse"
              />
            ))}
          </div>
        ) : !directory || directory.items.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <Building2 className="w-9 h-9 text-slate-400 mx-auto" />
            <div className="text-base font-bold text-slate-900 dark:text-white">
              {totalSaved === 0
                ? 'No institutes saved in the database yet'
                : 'No institutes match your current filters'}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {totalSaved === 0
                ? 'Add an individual medical college or hospital, or bulk upload 100–500+ records from CSV or JSON.'
                : 'Clear your search or filter selections to view all saved institutes.'}
            </p>
            <div className="flex flex-wrap justify-center gap-2 pt-1">
              {totalSaved === 0 ? (
                <>
                  <button
                    type="button"
                    onClick={() => setActivePanel('single')}
                    className="px-3.5 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Add Single Institute
                  </button>
                  <button
                    type="button"
                    onClick={() => setActivePanel('bulk')}
                    className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-teal-600 hover:bg-teal-700 text-white"
                  >
                    Bulk Upload Institutes
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setTypeFilter('All');
                    setSectorFilter('All');
                    setCountryFilter('All');
                    setPage(1);
                  }}
                  className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-slate-900 text-white dark:bg-teal-600"
                >
                  Reset Filters
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs font-semibold text-slate-600 dark:text-slate-400">
                    <th className="py-2.5 px-4">Institute</th>
                    <th className="py-2.5 px-3">Type · Sector</th>
                    <th className="py-2.5 px-3">Location</th>
                    <th className="py-2.5 px-3">Affiliation · Regulator</th>
                    <th className="py-2.5 px-3 text-right">Est. / Intake</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {directory.items.map((inst) => (
                    <tr
                      key={inst.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <td className="py-2.5 px-4 align-top">
                        <button
                          type="button"
                          onClick={() => openInstituteModal(inst, false)}
                          className="text-left font-semibold text-slate-900 dark:text-white hover:text-teal-700 dark:hover:text-teal-400"
                        >
                          {inst.name}
                        </button>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                          {inst.shortCode ? `${inst.shortCode} · ` : ''}
                          {inst.id}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 align-top text-xs text-slate-700 dark:text-slate-300">
                        <div>{inst.type}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {inst.sector}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 align-top text-xs text-slate-700 dark:text-slate-300">
                        <div>
                          {inst.city}
                          {inst.provinceOrState ? `, ${inst.provinceOrState}` : ''}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {inst.country}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 align-top text-xs text-slate-700 dark:text-slate-300">
                        <div>{inst.affiliation || 'Independent'}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {inst.recognizedBy || 'Not specified'}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 align-top text-right text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                        <div>{inst.establishedYear ?? '—'}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {inst.annualIntake ? `${inst.annualIntake} seats` : '—'}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openInstituteModal(inst, false)}
                            aria-label={`View ${inst.name}`}
                            className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openInstituteModal(inst, true)}
                            aria-label={`Edit ${inst.name}`}
                            className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
              <div className="tabular-nums">
                Showing{' '}
                <strong className="text-slate-900 dark:text-white">
                  {((directory.page - 1) * directory.pageSize + 1).toLocaleString()}
                </strong>
                –
                <strong className="text-slate-900 dark:text-white">
                  {Math.min(directory.page * directory.pageSize, directory.total).toLocaleString()}
                </strong>{' '}
                of{' '}
                <strong className="text-slate-900 dark:text-white">
                  {directory.total.toLocaleString()}
                </strong>{' '}
                matching institutes
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={directory.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Previous</span>
                </button>
                <span className="px-2 tabular-nums font-medium text-slate-800 dark:text-slate-200">
                  Page {directory.page} of {directory.totalPages}
                </span>
                <button
                  type="button"
                  disabled={directory.page >= directory.totalPages}
                  onClick={() => setPage((p) => Math.min(directory.totalPages, p + 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </>
        )}
      </section>

      {/* Institute Detail / Edit Modal */}
      {selectedInstitute && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={selectedInstitute.name}
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-5 space-y-4">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  {selectedInstitute.id}
                </div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">
                  {selectedInstitute.name}
                </h2>
                <div className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  {selectedInstitute.type} · {selectedInstitute.sector} · {selectedInstitute.city},{' '}
                  {selectedInstitute.country}
                </div>
              </div>
              <button
                type="button"
                aria-label="Close institute details"
                onClick={() => {
                  setSelectedInstitute(null);
                  setConfirmDeleteId(null);
                }}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!editingModal ? (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3">
                    <div className="text-slate-500 dark:text-slate-400">Short Code</div>
                    <div className="font-semibold text-slate-900 dark:text-white mt-0.5 font-mono">
                      {selectedInstitute.shortCode || '—'}
                    </div>
                  </div>
                  <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3">
                    <div className="text-slate-500 dark:text-slate-400">Province / State</div>
                    <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
                      {selectedInstitute.provinceOrState || '—'}
                    </div>
                  </div>
                  <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3">
                    <div className="text-slate-500 dark:text-slate-400">Affiliated University</div>
                    <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
                      {selectedInstitute.affiliation || '—'}
                    </div>
                  </div>
                  <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3">
                    <div className="text-slate-500 dark:text-slate-400">Recognized By</div>
                    <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
                      {selectedInstitute.recognizedBy || '—'}
                    </div>
                  </div>
                  <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3 tabular-nums">
                    <div className="text-slate-500 dark:text-slate-400">Established / Intake</div>
                    <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
                      {selectedInstitute.establishedYear ?? '—'} ·{' '}
                      {selectedInstitute.annualIntake
                        ? `${selectedInstitute.annualIntake} annual seats`
                        : 'Intake not listed'}
                    </div>
                  </div>
                  <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3">
                    <div className="text-slate-500 dark:text-slate-400">Contact &amp; Website</div>
                    <div className="font-semibold text-slate-900 dark:text-white mt-0.5 break-all">
                      {selectedInstitute.website || selectedInstitute.email || selectedInstitute.phone || '—'}
                    </div>
                  </div>
                </div>

                {selectedInstitute.notes && (
                  <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3 text-xs">
                    <div className="text-slate-500 dark:text-slate-400 mb-1">Notes</div>
                    <div className="text-slate-800 dark:text-slate-200">{selectedInstitute.notes}</div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                  {!isAdminAuthed ? (
                    <div className="w-full flex flex-wrap items-center justify-between gap-2 text-xs text-amber-800 dark:text-amber-300">
                      <span>Sign in as Administrator to edit or delete institute records.</span>
                      {onOpenAdminLogin && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedInstitute(null);
                            onOpenAdminLogin();
                          }}
                          className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-teal-600 text-white font-semibold whitespace-nowrap"
                        >
                          Sign In as Admin
                        </button>
                      )}
                    </div>
                  ) : (
                    <>
                      {confirmDeleteId === selectedInstitute.id ? (
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-rose-700 dark:text-rose-400">
                            Delete permanently?
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleDeleteInstitute(selectedInstitute.id)}
                            className="px-3 py-1.5 rounded text-xs font-semibold bg-rose-600 text-white hover:bg-rose-700"
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2.5 py-1.5 rounded text-xs font-semibold border border-slate-300 dark:border-slate-700"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(selectedInstitute.id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-900 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete</span>
                        </button>
                      )}

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingModal(true)}
                          className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 text-white dark:bg-teal-600"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Edit Record</span>
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </>
            ) : (
              <form onSubmit={handleSaveEditModal} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Institute Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={editDraft.name || ''}
                    onChange={(e) => setEditDraft((p) => ({ ...p, name: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    City *
                  </label>
                  <input
                    type="text"
                    required
                    value={editDraft.city || ''}
                    onChange={(e) => setEditDraft((p) => ({ ...p, city: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Country *
                  </label>
                  <input
                    type="text"
                    required
                    value={editDraft.country || ''}
                    onChange={(e) => setEditDraft((p) => ({ ...p, country: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Type
                  </label>
                  <select
                    value={editDraft.type || 'Medical College'}
                    onChange={(e) => setEditDraft((p) => ({ ...p, type: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    {INSTITUTE_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Sector
                  </label>
                  <select
                    value={editDraft.sector || 'Public'}
                    onChange={(e) => setEditDraft((p) => ({ ...p, sector: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    {INSTITUTE_SECTORS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Affiliation
                  </label>
                  <input
                    type="text"
                    value={editDraft.affiliation || ''}
                    onChange={(e) => setEditDraft((p) => ({ ...p, affiliation: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Established Year
                  </label>
                  <input
                    type="number"
                    value={editDraft.establishedYear || ''}
                    onChange={(e) => setEditDraft((p) => ({ ...p, establishedYear: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>
                <div className="sm:col-span-2 flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setEditingModal(false)}
                    className="px-3.5 py-2 rounded-lg font-semibold border border-slate-300 dark:border-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingEdit}
                    className="px-4 py-2 rounded-lg font-semibold bg-teal-600 hover:bg-teal-700 text-white disabled:opacity-50"
                  >
                    {savingEdit ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
