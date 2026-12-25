import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  DEFAULT_MCQS,
  DEFAULT_ONELINERS,
  Q_COLLECTIONS,
} from '../src/data/curriculum.ts';
import {
  BASE_100K_TARGET,
  EXPANSION_100K_SECTIONS,
  EXPANSION_100K_TARGET,
  tierLabelFromLevel,
} from '../src/data/expansion200kPlan.ts';
import {
  FIRST_YEAR_DIFFICULTY_PLAN,
  FIRST_YEAR_MBBS_SUBJECTS,
  FIRST_YEAR_MBBS_TARGET_TOTAL,
  normalizeFirstYearSubject,
} from '../src/data/firstYearMbbs.ts';
import {
  difficultyLabelFromLevel,
  FCPS1_ONELINER_SUBJECTS,
  FCPS1_ONELINER_TARGET_TOTAL,
  normalizeFcps1OneLinerSubject,
} from '../src/data/fcps1OneLinerPlan.ts';
import {
  classifyMbbsSubjectForYear,
  isMbbsYearKey,
  MBBS_10K_TARGET_TOTAL,
  MBBS_10K_YEAR_KEYS,
  MBBS_10K_YEAR_SPECS,
  normalizeMbbsSubjectForYear,
} from '../src/data/mbbs10kPlan.ts';
import {
  FINAL_YEAR_100K_SUBJECTS,
  FINAL_YEAR_100K_TARGET,
  getFinalYearSubjectDbAliases,
  normalizeFinalYearSubject,
} from '../src/data/finalYear100kPlan.ts';
import { MASTER_100K_SECTIONS, MASTER_100K_TOTAL_TARGET } from './masterPlanner.ts';
import { validateMcqRecord } from './mcqValidator.ts';
import { validateFcps1OneLinerRecord } from './fcps1OneLinerValidator.ts';
import type {
  AutoGenState,
  BankSource,
  BankStatsResponse,
  BankStorageStats,
  DailyActivityBucket,
  DbBackupInfo,
  DbIntegrityReport,
  DifficultyLabel,
  Expansion200kBankStats,
  Expansion200kLevelStats,
  ExamBreakdownBucket,
  Fcps1OneLinerBankStats,
  FinalYear100kStats,
  FinalYearExamResultRecord,
  FinalYearImportCheckpoint,
  FinalYearQuestionStatItem,
  FinalYearSubjectStats,
  FirstYearDifficultyProgress,
  FirstYearMbbsStats,
  FirstYearSubjectProgress,
  GenerationHistoryRecord,
  GenerationJob,
  ImportBatchRecord,
  Mbbs10kBankStats,
  MbbsYearDifficultyStats,
  MbbsYearStats,
  McqAccessTier,
  McqBankBatch,
  McqClassificationStatus,
  McqCourse,
  McqItem,
  McqResponseRecord,
  MonthlyActivityBucket,
  OneLinerItem,
  QuestionWorkflowStatus,
  ResponseAnalyticsBucket,
  ResponseAnalyticsSummary,
  SubjectAnalyticsResponse,
  SubjectAnalyticsRow,
} from '../src/types/medical.ts';
import { isNearDuplicate, stripDemographicNoise } from '../src/utils/medicalEngine.ts';
import { resolveMcqAccessTier, resolveMcqCourse } from '../src/utils/subscriptionAccess.ts';

export interface BankDatabase {
  mcqs: McqItem[];
  oneLiners: OneLinerItem[];
  duplicatesBlocked: number;
  firstYearDuplicatesBlocked: number;
  mbbsDuplicatesBlocked: number;
  fcps1OneLinerDuplicatesBlocked: number;
  jobs: GenerationJob[];
  generationHistory: GenerationHistoryRecord[];
  reportedMcqs: Array<{ mcqId: string; reason: string; timestamp: string }>;
  responses: McqResponseRecord[];
  importBatches?: ImportBatchRecord[];
  autoGenState?: AutoGenState;
  mbbsAutoGenState?: AutoGenState;
  fcps1OneLinerAutoGenState?: AutoGenState;
}

export interface QueryBankParams {
  type?: 'mcq' | 'oneliner' | 'all';
  course?: string;
  collection?: string;
  academicLevel?: string;
  specialty?: string;
  subject?: string;
  chapter?: string;
  topic?: string;
  difficulty?: string;
  difficultyLevel?: number;
  status?: string;
  accessTier?: McqAccessTier | 'All';
  classificationStatus?: McqClassificationStatus | 'All';
  bankBatch?: McqBankBatch | 'All';
  optionsCount?: number;
  ids?: string[];
  excludeIds?: string[];
  random?: boolean;
  q?: string;
  page?: number;
  pageSize?: number;
  includeSample?: boolean;
}

export interface QueryFcps1OneLinersParams {
  subject?: string;
  topic?: string;
  difficulty?: string;
  difficultyLevel?: number;
  q?: string;
  ids?: string[];
  excludeIds?: string[];
  random?: boolean;
  page?: number;
  pageSize?: number;
}

export interface BankQuestionRow {
  itemType: 'mcq' | 'oneliner';
  item: McqItem | OneLinerItem;
}

export interface QueryBankResult {
  items: BankQuestionRow[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface QueryFcps1OneLinersResult {
  items: OneLinerItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  availableTopics: string[];
}

export interface QueryMbbsMcqsParams {
  year?: string;
  subject?: string;
  chapter?: string;
  topic?: string;
  difficulty?: string;
  difficultyLevel?: number;
  classificationStatus?: McqClassificationStatus | 'All';
  q?: string;
  ids?: string[];
  excludeIds?: string[];
  random?: boolean;
  page?: number;
  pageSize?: number;
}

export interface QueryMbbsMcqsResult {
  items: McqItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  availableSubjects: string[];
  availableTopics: string[];
  topicCounts: Array<{ topic: string; count: number }>;
}

const VALID_STATUSES: QuestionWorkflowStatus[] = [
  'generated',
  'reviewed',
  'approved',
  'published',
  'rejected',
];

const SUBJECT_FILTER_GROUPS: Record<string, string[]> = {
  anatomy: ['Anatomy', 'Gross Anatomy', 'Histology', 'Embryology', 'Neuroanatomy'],
  physiology: [
    'Physiology',
    'General Physiology',
    'Blood and Immunity',
    'Cardiovascular Physiology',
    'Respiratory Physiology',
    'Renal Physiology',
    'Gastrointestinal Physiology',
    'Neurophysiology',
    'Endocrine and Reproduction',
  ],
  biochemistry: ['Biochemistry', 'Cell Biology and Genetics'],
  pathology: ['Pathology', 'Microbiology', 'Immunopathology', 'Histopathology'],
  medicine: ['Medicine', 'General Medicine', 'Internal Medicine'],
  'general medicine': ['General Medicine', 'Medicine', 'Internal Medicine'],
  surgery: ['Surgery', 'General Surgery'],
  'general surgery': ['General Surgery', 'Surgery'],
  'allied clinical': [
    'Allied Clinical',
    'Orthopaedics',
    'Orthopedics',
    'Dermatology',
    'Psychiatry',
    'Radiology',
    'Anaesthesia',
    'Emergency Medicine',
  ],
  'obstetrics and gynaecology': [
    'Obstetrics and Gynaecology',
    'Obstetrics & Gynaecology',
    'Gynaecology & Obstetrics',
    'Obstetrics & Gynecology',
    'OB/GYN',
  ],
  'obstetrics & gynaecology': [
    'Obstetrics and Gynaecology',
    'Obstetrics & Gynaecology',
    'Gynaecology & Obstetrics',
    'Obstetrics & Gynecology',
    'OB/GYN',
  ],
  paediatrics: ['Paediatrics', 'Pediatrics'],
  pediatrics: ['Paediatrics', 'Pediatrics'],
  'behavioural sciences': ['Behavioural Sciences', 'Behavioral Sciences'],
  'anaesthesia and critical care': [
    'Anaesthesia and Critical Care',
    'Anaesthesia',
    'Critical Care',
  ],
};

function expandSubjectAliases(subject: string): string[] {
  const clean = String(subject || '').trim();
  if (!clean || clean === 'All') return [];
  const lower = clean.toLowerCase();
  if (SUBJECT_FILTER_GROUPS[lower]) {
    return Array.from(new Set([clean, ...SUBJECT_FILTER_GROUPS[lower]]));
  }
  if (lower.includes('obs') || lower.includes('gyn')) {
    return SUBJECT_FILTER_GROUPS['obstetrics and gynaecology'];
  }
  if (lower === 'ent' || lower.includes('otolar')) {
    return ['ENT', 'Otorhinolaryngology'];
  }
  if (lower.includes('ophthalm')) {
    return ['Ophthalmology'];
  }
  return [clean];
}

export function difficultyFromLevel(level: number): string {
  if (level <= 1) return 'Easy';
  if (level === 2) return 'Moderate';
  if (level === 3) return 'Difficult';
  return 'Very Difficult';
}

export function levelFromDifficulty(diff?: string): number {
  const d = String(diff || '').toLowerCase();
  if (d.includes('very') || d.includes('expert')) return 4;
  if (d.includes('diff') || d.includes('fcps') || d.includes('adv')) return 3;
  if (d.includes('easy') || d.includes('basic')) return 1;
  return 2;
}

function oneLinerFingerprint(item: Pick<OneLinerItem, 'question' | 'answer' | 'fact'>): string {
  const core = item.question ? `${item.question} ${item.answer || ''}` : item.fact || '';
  return stripDemographicNoise(core);
}

function buildMcqSearchText(m: McqItem): string {
  return [
    m.id,
    m.question,
    m.course || '',
    m.subject,
    m.specialty,
    m.chapter || '',
    m.topic,
    m.subtopic || '',
    m.category || '',
    m.learningObjective || '',
    m.imageFindings || '',
    m.explanation,
    m.pearl || '',
    m.reference,
    ...(m.tags || []),
    ...(m.options || []),
  ]
    .join(' ')
    .toLowerCase();
}

function buildOneLinerSearchText(o: OneLinerItem): string {
  return [
    o.id,
    o.question || '',
    o.answer || '',
    o.explanation || '',
    o.fact,
    o.subject,
    o.specialty || '',
    o.topic,
    o.pearl || '',
    o.numericalValue || '',
    o.reference,
  ]
    .join(' ')
    .toLowerCase();
}

function resolveSqlitePath(filePath: string | null): string {
  if (!filePath) return ':memory:';
  if (filePath.endsWith('.db') || filePath.endsWith('.sqlite')) {
    return filePath;
  }
  if (filePath.endsWith('.json')) {
    return `${filePath.slice(0, -5)}.db`;
  }
  return `${filePath}.db`;
}

export class QuestionBankStore {
  private filePath: string | null;
  private sqlitePath: string;
  private conn!: DatabaseSync;
  private stmtCheckMcqFp!: ReturnType<DatabaseSync['prepare']>;
  private stmtCheckMcqId!: ReturnType<DatabaseSync['prepare']>;
  private stmtInsertMcq!: ReturnType<DatabaseSync['prepare']>;
  private stmtCheckOlFp!: ReturnType<DatabaseSync['prepare']>;
  private stmtCheckOlId!: ReturnType<DatabaseSync['prepare']>;
  private stmtInsertOl!: ReturnType<DatabaseSync['prepare']>;
  private recentMcqStemCache = new Map<string, string[]>();
  private recentOlStemCache = new Map<string, string[]>();
  private metaCounters: {
    duplicatesBlocked: number;
    firstYearDuplicatesBlocked: number;
    mbbsDuplicatesBlocked: number;
    fcps1OneLinerDuplicatesBlocked: number;
  };
  private autoGenState: AutoGenState;
  private mbbsAutoGenState: AutoGenState;
  private fcps1OneLinerAutoGenState: AutoGenState;
  private statsCache: { data: BankStatsResponse; ts: number } | null = null;
  private ready = false;
  private initPromise: Promise<void> | null = null;

  constructor(
    filePath: string | null = path.resolve(process.cwd(), 'data', 'medsurge_bank.json'),
    options?: { deferBootstrap?: boolean }
  ) {
    this.filePath = filePath;
    this.sqlitePath = resolveSqlitePath(filePath);

    if (this.sqlitePath !== ':memory:') {
      const dir = path.dirname(this.sqlitePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    }

    this.metaCounters = {
      duplicatesBlocked: 0,
      firstYearDuplicatesBlocked: 0,
      mbbsDuplicatesBlocked: 0,
      fcps1OneLinerDuplicatesBlocked: 0,
    };
    this.autoGenState = {
      enabled: true,
      running: false,
      activeSection: '1st Year MBBS',
      batchesCompleted: 0,
      insertedCount: 0,
      targetTotal: MASTER_100K_TOTAL_TARGET,
    };
    this.mbbsAutoGenState = {
      enabled: true,
      running: false,
      activeSection: '1st Year MBBS',
      batchesCompleted: 0,
      insertedCount: 0,
      targetTotal: MBBS_10K_TARGET_TOTAL,
    };
    this.fcps1OneLinerAutoGenState = {
      enabled: true,
      running: false,
      activeSection: 'Anatomy',
      batchesCompleted: 0,
      insertedCount: 0,
      targetTotal: FCPS1_ONELINER_TARGET_TOTAL,
    };

    if (!options?.deferBootstrap) {
      this.initializeSync();
    }
  }

  public isReady(): boolean {
    return this.ready;
  }

  private initConnectionAndStatements(): void {
    this.conn = this.openSqliteConnection();
    this.initSchema();
    this.stmtCheckMcqFp = this.conn.prepare('SELECT 1 FROM mcqs WHERE fingerprint = ? LIMIT 1');
    this.stmtCheckMcqId = this.conn.prepare('SELECT 1 FROM mcqs WHERE id = ? LIMIT 1');
    this.stmtInsertMcq = this.insertMcqRowStmt();
    this.stmtCheckOlFp = this.conn.prepare(
      'SELECT 1 FROM one_liners WHERE fingerprint = ? OR q_fingerprint = ? LIMIT 1'
    );
    this.stmtCheckOlId = this.conn.prepare('SELECT 1 FROM one_liners WHERE id = ? LIMIT 1');
    this.stmtInsertOl = this.insertOneLinerRowStmt();
  }

  private initializeSync(): void {
    if (this.ready) return;
    this.initConnectionAndStatements();
    this.bootstrapDatabase();
    this.ready = true;
  }

  public async ensureReady(): Promise<void> {
    if (this.ready) return;
    if (!this.initPromise) {
      this.initPromise = (async () => {
        await new Promise((resolve) => setImmediate(resolve));
        this.initConnectionAndStatements();
        await this.bootstrapDatabaseAsync();
        this.ready = true;
      })().catch((err) => {
        this.initPromise = null;
        throw err;
      });
    }
    await this.initPromise;
  }

  private openSqliteConnection(): DatabaseSync {
    const applyPragmas = (conn: DatabaseSync) => {
      conn.exec(`
        PRAGMA journal_mode = DELETE;
        PRAGMA synchronous = NORMAL;
        PRAGMA busy_timeout = 5000;
        PRAGMA cache_size = -16000;
        PRAGMA mmap_size = 0;
        PRAGMA temp_store = MEMORY;
      `);
    };

    const verifyReadable = (conn: DatabaseSync) => {
      conn.prepare('SELECT name FROM sqlite_master LIMIT 1').get();
      const mcqsTable = conn
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'mcqs' LIMIT 1")
        .get() as { name?: string } | undefined;
      if (mcqsTable?.name) {
        conn.prepare('SELECT id FROM mcqs ORDER BY rowid ASC LIMIT 1').get();
        conn.prepare('SELECT id FROM mcqs ORDER BY rowid DESC LIMIT 1').get();
      }
    };

    if (this.sqlitePath !== ':memory:') {
      const dbExists = fs.existsSync(this.sqlitePath);
      const dbSize = dbExists ? fs.statSync(this.sqlitePath).size : 0;
      if (!dbExists || dbSize === 0) {
        for (const sidecar of [`${this.sqlitePath}-wal`, `${this.sqlitePath}-shm`, `${this.sqlitePath}-journal`]) {
          if (fs.existsSync(sidecar)) {
            console.warn(
              `[QuestionBankStore] Removing orphaned SQLite sidecar ${sidecar} because base database file is missing or empty.`
            );
            fs.rmSync(sidecar, { force: true });
          }
        }
        if (dbExists && dbSize === 0) {
          fs.rmSync(this.sqlitePath, { force: true });
        }
      }
    }

    let conn = new DatabaseSync(this.sqlitePath);
    try {
      applyPragmas(conn);
      verifyReadable(conn);
      return conn;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const isMalformed =
        /malformed|corrupt|disk image/i.test(msg) ||
        (typeof (err as { errcode?: number })?.errcode === 'number' &&
          ((err as { errcode?: number }).errcode === 11 || (err as { errcode?: number }).errcode === 26));

      try {
        conn.close();
      } catch {
        // Ignore close error on broken handle
      }

      if (!isMalformed || this.sqlitePath === ':memory:') {
        throw err;
      }

      const walPath = `${this.sqlitePath}-wal`;
      const shmPath = `${this.sqlitePath}-shm`;
      const hasSidecars = fs.existsSync(walPath) || fs.existsSync(shmPath);
      if (!hasSidecars) {
        throw err;
      }

      // First try non-destructive VACUUM INTO recovery when WAL is readable
      // but wal_checkpoint/mode conversion fails (e.g. overlayfs errcode 11).
      const repairedPath = `${this.sqlitePath}.repaired.${Date.now()}`;
      try {
        const readConn = new DatabaseSync(this.sqlitePath, { readOnly: true });
        try {
          const escapedTarget = repairedPath.replace(/'/g, "''");
          readConn.exec(`VACUUM INTO '${escapedTarget}'`);
        } finally {
          readConn.close();
        }
        const verifyConn = new DatabaseSync(repairedPath);
        let ok = false;
        try {
          const ic = verifyConn.prepare('PRAGMA integrity_check;').get() as
            | { integrity_check?: string }
            | undefined;
          ok = String(ic?.integrity_check || '').toLowerCase() === 'ok';
          if (ok) {
            verifyConn.exec('PRAGMA journal_mode = DELETE;');
          }
        } finally {
          verifyConn.close();
        }
        if (ok) {
          for (const sidecar of [walPath, shmPath, `${this.sqlitePath}-journal`]) {
            if (fs.existsSync(sidecar)) {
              fs.rmSync(sidecar, { force: true });
            }
          }
          fs.renameSync(repairedPath, this.sqlitePath);
          conn = new DatabaseSync(this.sqlitePath);
          applyPragmas(conn);
          console.info(
            `[QuestionBankStore] Recovered readable WAL database via VACUUM INTO for ${this.sqlitePath}`
          );
          return conn;
        }
      } catch {
        // Fall back to quarantining unreadable/corrupt WAL sidecars below.
      } finally {
        for (const extra of [repairedPath, `${repairedPath}-wal`, `${repairedPath}-shm`]) {
          if (fs.existsSync(extra)) {
            try {
              fs.rmSync(extra, { force: true });
            } catch {
              // Ignore cleanup error
            }
          }
        }
      }

      console.warn(
        `[QuestionBankStore] Detected stale/corrupt WAL sidecar for ${this.sqlitePath} (${msg}). Quarantining sidecars and verifying base SQLite file...`
      );
      const stamp = Date.now();
      for (const sidecar of [walPath, shmPath]) {
        if (fs.existsSync(sidecar)) {
          try {
            fs.renameSync(sidecar, `${sidecar}.corrupt.${stamp}`);
          } catch {
            fs.rmSync(sidecar, { force: true });
          }
        }
      }

      conn = new DatabaseSync(this.sqlitePath);
      const integrityRow = conn.prepare('PRAGMA integrity_check;').get() as
        | { integrity_check?: string }
        | undefined;
      if (String(integrityRow?.integrity_check || '').toLowerCase() !== 'ok') {
        try {
          conn.close();
        } catch {
          // Ignore close error
        }
        throw new Error(
          `Base SQLite file integrity_check failed after WAL sidecar cleanup: ${String(integrityRow?.integrity_check || 'unknown')}`
        );
      }

      applyPragmas(conn);
      conn.exec('REINDEX;');
      console.info(`[QuestionBankStore] SQLite recovery succeeded for ${this.sqlitePath}`);
      return conn;
    }
  }

  private initSchema(): void {
    this.conn.exec(`
      CREATE TABLE IF NOT EXISTS mcqs (
        id TEXT PRIMARY KEY,
        course TEXT NOT NULL DEFAULT '',
        collection TEXT NOT NULL,
        academic_level TEXT NOT NULL,
        specialty TEXT NOT NULL,
        subject TEXT NOT NULL,
        norm_mbbs_subject TEXT NOT NULL,
        chapter TEXT NOT NULL DEFAULT '',
        topic TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT '',
        difficulty TEXT NOT NULL,
        difficulty_level INTEGER NOT NULL,
        status TEXT NOT NULL,
        access_tier TEXT NOT NULL DEFAULT '',
        classification_status TEXT NOT NULL DEFAULT 'valid',
        bank_source TEXT NOT NULL,
        bank_batch TEXT NOT NULL DEFAULT 'base_100k',
        options_count INTEGER NOT NULL DEFAULT 4,
        question TEXT NOT NULL,
        fingerprint TEXT NOT NULL,
        search_text TEXT NOT NULL,
        created_at TEXT NOT NULL,
        payload TEXT NOT NULL
      );
    `);

    // Migrate existing mcqs table in-place without touching stored rows
    const cols = this.conn.prepare('PRAGMA table_info(mcqs)').all() as Array<{ name: string }>;
    const existingColSet = new Set(cols.map((c) => c.name));
    const missingColumns: Array<[string, string]> = [
      ['course', "TEXT NOT NULL DEFAULT ''"],
      ['chapter', "TEXT NOT NULL DEFAULT ''"],
      ['access_tier', "TEXT NOT NULL DEFAULT ''"],
      ['classification_status', "TEXT NOT NULL DEFAULT 'valid'"],
    ];
    for (const [colName, colDef] of missingColumns) {
      if (!existingColSet.has(colName)) {
        this.conn.exec(`ALTER TABLE mcqs ADD COLUMN ${colName} ${colDef};`);
      }
    }

    this.conn.exec(`
      CREATE INDEX IF NOT EXISTS idx_mcqs_fp ON mcqs(fingerprint);
      CREATE INDEX IF NOT EXISTS idx_mcqs_level_status ON mcqs(academic_level, status, bank_source);
      CREATE INDEX IF NOT EXISTS idx_mcqs_collection ON mcqs(collection, status, bank_source);
      CREATE INDEX IF NOT EXISTS idx_mcqs_batch ON mcqs(bank_batch, options_count, bank_source, status);
      CREATE INDEX IF NOT EXISTS idx_mcqs_subject ON mcqs(subject, academic_level, status);
      CREATE INDEX IF NOT EXISTS idx_mcqs_norm_subj ON mcqs(norm_mbbs_subject, academic_level, status);
      CREATE INDEX IF NOT EXISTS idx_mcqs_diff ON mcqs(difficulty_level, bank_source, status);
      CREATE INDEX IF NOT EXISTS idx_mcqs_course ON mcqs(course, academic_level, status);
      CREATE INDEX IF NOT EXISTS idx_mcqs_tier_class ON mcqs(access_tier, classification_status, status);
      CREATE INDEX IF NOT EXISTS idx_mcqs_chapter ON mcqs(chapter, subject, academic_level);

      CREATE TABLE IF NOT EXISTS one_liners (
        id TEXT PRIMARY KEY,
        collection TEXT NOT NULL,
        academic_level TEXT NOT NULL,
        specialty TEXT NOT NULL,
        subject TEXT NOT NULL,
        norm_fcps_subject TEXT NOT NULL,
        topic TEXT NOT NULL,
        difficulty TEXT NOT NULL,
        difficulty_level INTEGER NOT NULL,
        status TEXT NOT NULL,
        bank_source TEXT NOT NULL,
        fingerprint TEXT NOT NULL,
        q_fingerprint TEXT NOT NULL,
        search_text TEXT NOT NULL,
        created_at TEXT NOT NULL,
        payload TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_ol_fp ON one_liners(fingerprint);
      CREATE INDEX IF NOT EXISTS idx_ol_qfp ON one_liners(q_fingerprint);
      CREATE INDEX IF NOT EXISTS idx_ol_col ON one_liners(collection, academic_level, status, bank_source);
      CREATE INDEX IF NOT EXISTS idx_ol_subj ON one_liners(norm_fcps_subject, status, bank_source);

      CREATE TABLE IF NOT EXISTS responses (
        id TEXT PRIMARY KEY,
        mcq_id TEXT NOT NULL,
        academic_level TEXT NOT NULL,
        subject TEXT NOT NULL,
        topic TEXT NOT NULL,
        difficulty TEXT NOT NULL,
        selected_index INTEGER NOT NULL,
        correct INTEGER NOT NULL,
        mode TEXT NOT NULL,
        user_id TEXT NOT NULL,
        user_name TEXT NOT NULL,
        user_email TEXT,
        timestamp TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_resp_ts ON responses(timestamp DESC);

      CREATE TABLE IF NOT EXISTS jobs (
        id TEXT PRIMARY KEY,
        status TEXT NOT NULL,
        created_at TEXT NOT NULL,
        payload TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS generation_history (
        seq INTEGER PRIMARY KEY AUTOINCREMENT,
        payload TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS import_batches (
        id TEXT PRIMARY KEY,
        timestamp TEXT NOT NULL,
        status TEXT NOT NULL,
        payload TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS reported_mcqs (
        seq INTEGER PRIMARY KEY AUTOINCREMENT,
        mcq_id TEXT NOT NULL,
        reason TEXT NOT NULL,
        timestamp TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS meta_kv (
        k TEXT PRIMARY KEY,
        v TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS final_year_import_checkpoints (
        batch_id TEXT PRIMARY KEY,
        batch_number INTEGER NOT NULL,
        source_name TEXT NOT NULL,
        subject TEXT NOT NULL,
        status TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        payload TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS exam_history (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        user_email TEXT,
        mode TEXT NOT NULL,
        subject TEXT,
        created_at TEXT NOT NULL,
        payload TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_exam_history_user ON exam_history(user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_exam_history_ts ON exam_history(created_at DESC);
    `);
  }

  private getMetaJson<T>(key: string): T | null {
    const row = this.conn.prepare('SELECT v FROM meta_kv WHERE k = ?').get(key) as
      | { v: string }
      | undefined;
    if (!row) return null;
    try {
      return JSON.parse(row.v) as T;
    } catch {
      return null;
    }
  }

  private setMetaJson(key: string, value: unknown): void {
    this.conn
      .prepare(
        'INSERT INTO meta_kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v'
      )
      .run(key, JSON.stringify(value));
  }

  private persistMetaState(): void {
    this.setMetaJson('counters', this.metaCounters);
    this.setMetaJson('autoGenState', this.autoGenState);
    this.setMetaJson('mbbsAutoGenState', this.mbbsAutoGenState);
    this.setMetaJson('fcps1OneLinerAutoGenState', this.fcps1OneLinerAutoGenState);
  }

  private loadMetaStateFromSqlite(): void {
    const savedCounters = this.getMetaJson<typeof this.metaCounters>('counters');
    if (savedCounters) {
      this.metaCounters = {
        duplicatesBlocked: Number(savedCounters.duplicatesBlocked) || 0,
        firstYearDuplicatesBlocked: Number(savedCounters.firstYearDuplicatesBlocked) || 0,
        mbbsDuplicatesBlocked: Number(savedCounters.mbbsDuplicatesBlocked) || 0,
        fcps1OneLinerDuplicatesBlocked: Number(savedCounters.fcps1OneLinerDuplicatesBlocked) || 0,
      };
    }

    const ag = this.getMetaJson<AutoGenState>('autoGenState');
    if (ag) {
      this.autoGenState = {
        enabled: ag.enabled ?? true,
        running: false,
        activeSection: ag.activeSection || '1st Year MBBS',
        lastRunAt: ag.lastRunAt,
        lastError: ag.lastError,
        batchesCompleted: Number(ag.batchesCompleted) || 0,
        insertedCount: Number(ag.insertedCount) || 0,
        targetTotal: MASTER_100K_TOTAL_TARGET,
      };
    }

    const mag = this.getMetaJson<AutoGenState>('mbbsAutoGenState');
    if (mag) {
      this.mbbsAutoGenState = {
        enabled: mag.enabled ?? true,
        running: false,
        activeSection: mag.activeSection || '1st Year MBBS',
        lastRunAt: mag.lastRunAt,
        lastError: mag.lastError,
        batchesCompleted: Number(mag.batchesCompleted) || 0,
        insertedCount: Number(mag.insertedCount) || 0,
        targetTotal: MBBS_10K_TARGET_TOTAL,
      };
    }

    const fag = this.getMetaJson<AutoGenState>('fcps1OneLinerAutoGenState');
    if (fag) {
      this.fcps1OneLinerAutoGenState = {
        enabled: fag.enabled ?? true,
        running: false,
        activeSection: fag.activeSection || 'Anatomy',
        lastRunAt: fag.lastRunAt,
        lastError: fag.lastError,
        batchesCompleted: Number(fag.batchesCompleted) || 0,
        insertedCount: Number(fag.insertedCount) || 0,
        targetTotal: FCPS1_ONELINER_TARGET_TOTAL,
      };
    }
  }

  private classifyMcq(item: McqItem): {
    course: McqCourse;
    chapter: string;
    accessTier: McqAccessTier;
    classificationStatus: McqClassificationStatus;
    normMbbsSubj: string;
    finalItem: McqItem;
  } {
    const course = item.course || resolveMcqCourse(item.academicLevel, item.collection);
    const accessTier = resolveMcqAccessTier(item);
    const chapter = String(item.chapter || item.subtopic || '').trim();
    const optCount = Array.isArray(item.options) ? item.options.length : 4;
    const bankBatch: McqBankBatch =
      item.bankBatch === 'expansion_100k' || optCount === 5 ? 'expansion_100k' : 'base_100k';

    let normMbbsSubj = item.subject || item.specialty || 'General Medicine';
    let classificationStatus: McqClassificationStatus =
      item.classificationStatus === 'unclassified' ? 'unclassified' : 'valid';

    if (isMbbsYearKey(item.academicLevel)) {
      const cls = classifyMbbsSubjectForYear(item.academicLevel, item.subject, item.specialty);
      normMbbsSubj = cls.canonicalSubject;
      if (!cls.valid) {
        classificationStatus = 'unclassified';
      }
    } else if (!String(normMbbsSubj || '').trim()) {
      classificationStatus = 'unclassified';
    }

    const finalItem: McqItem = {
      ...item,
      course,
      chapter: chapter || undefined,
      accessTier,
      classificationStatus,
      bankBatch,
    };
    return {
      course,
      chapter,
      accessTier,
      classificationStatus,
      normMbbsSubj,
      finalItem,
    };
  }

  private insertMcqRowStmt() {
    return this.conn.prepare(`
      INSERT INTO mcqs (
        id, course, collection, academic_level, specialty, subject, norm_mbbs_subject,
        chapter, topic, category, difficulty, difficulty_level, status,
        access_tier, classification_status, bank_source,
        bank_batch, options_count, question, fingerprint, search_text,
        created_at, payload
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
  }

  private upsertMcqRow(
    stmt: ReturnType<DatabaseSync['prepare']>,
    item: McqItem
  ): void {
    const fp = stripDemographicNoise(item.question || '') || item.id;
    const optCount = Array.isArray(item.options) ? item.options.length : 4;
    const {
      course,
      chapter,
      accessTier,
      classificationStatus,
      normMbbsSubj,
      finalItem,
    } = this.classifyMcq(item);

    stmt.run(
      finalItem.id,
      course,
      finalItem.collection,
      finalItem.academicLevel,
      finalItem.specialty,
      finalItem.subject,
      normMbbsSubj,
      chapter,
      finalItem.topic,
      finalItem.category || '',
      finalItem.difficulty,
      finalItem.difficultyLevel,
      finalItem.status,
      accessTier,
      classificationStatus,
      finalItem.bankSource || 'curated',
      finalItem.bankBatch || 'base_100k',
      optCount,
      finalItem.question,
      fp,
      buildMcqSearchText(finalItem),
      finalItem.createdAt || new Date().toISOString(),
      JSON.stringify(finalItem)
    );
  }

  private insertOneLinerRowStmt() {
    return this.conn.prepare(`
      INSERT INTO one_liners (
        id, collection, academic_level, specialty, subject, norm_fcps_subject,
        topic, difficulty, difficulty_level, status, bank_source,
        fingerprint, q_fingerprint, search_text, created_at, payload
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
  }

  private upsertOneLinerRow(
    stmt: ReturnType<DatabaseSync['prepare']>,
    item: OneLinerItem
  ): void {
    const fp = oneLinerFingerprint(item) || item.id;
    const qFp = item.question ? stripDemographicNoise(item.question) : '';
    const isFcps1 = item.collection === 'FCPS1_OneLiners' || item.academicLevel === 'FCPS Part 1';
    const normSubj = isFcps1
      ? normalizeFcps1OneLinerSubject(item.subject, item.specialty, item.topic)
      : item.subject || item.specialty || 'General Medicine';

    stmt.run(
      item.id,
      item.collection,
      item.academicLevel,
      item.specialty || item.subject || 'General Medicine',
      item.subject,
      normSubj,
      item.topic,
      item.difficulty || difficultyLabelFromLevel(item.difficultyLevel),
      item.difficultyLevel,
      item.status,
      item.bankSource || 'curated',
      fp,
      qFp,
      buildOneLinerSearchText(item),
      item.createdAt || new Date().toISOString(),
      JSON.stringify(item)
    );
  }

  private bootstrapDatabase(): void {
    const countRow = this.conn
      .prepare('SELECT (SELECT COUNT(*) FROM mcqs) AS m, (SELECT COUNT(*) FROM one_liners) AS o')
      .get() as { m: number; o: number };

    const sqliteIsEmpty = countRow.m === 0 && countRow.o === 0;
    let migratedOrMutated = false;

    if (!sqliteIsEmpty) {
      this.loadMetaStateFromSqlite();
    } else if (this.filePath && fs.existsSync(this.filePath)) {
      try {
        const raw = fs.readFileSync(this.filePath, 'utf8');
        const parsed = JSON.parse(raw) as Partial<BankDatabase>;

        this.metaCounters = {
          duplicatesBlocked: Number(parsed.duplicatesBlocked) || 0,
          firstYearDuplicatesBlocked: Number(parsed.firstYearDuplicatesBlocked) || 0,
          mbbsDuplicatesBlocked: Number(parsed.mbbsDuplicatesBlocked) || 0,
          fcps1OneLinerDuplicatesBlocked: Number(parsed.fcps1OneLinerDuplicatesBlocked) || 0,
        };
        if (parsed.autoGenState) {
          this.autoGenState = {
            ...this.autoGenState,
            ...parsed.autoGenState,
            running: false,
            targetTotal: MASTER_100K_TOTAL_TARGET,
          };
        }
        if (parsed.mbbsAutoGenState) {
          this.mbbsAutoGenState = {
            ...this.mbbsAutoGenState,
            ...parsed.mbbsAutoGenState,
            running: false,
            targetTotal: MBBS_10K_TARGET_TOTAL,
          };
        }
        if (parsed.fcps1OneLinerAutoGenState) {
          this.fcps1OneLinerAutoGenState = {
            ...this.fcps1OneLinerAutoGenState,
            ...parsed.fcps1OneLinerAutoGenState,
            running: false,
            targetTotal: FCPS1_ONELINER_TARGET_TOTAL,
          };
        }

        this.conn.exec('BEGIN IMMEDIATE');
        try {
          if (Array.isArray(parsed.mcqs)) {
            const stmt = this.conn.prepare(`
              INSERT OR IGNORE INTO mcqs (
                id, course, collection, academic_level, specialty, subject, norm_mbbs_subject,
                chapter, topic, category, difficulty, difficulty_level, status,
                access_tier, classification_status, bank_source,
                bank_batch, options_count, question, fingerprint, search_text,
                created_at, payload
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `);
            for (const m of parsed.mcqs) {
              this.upsertMcqRow(stmt, this.normalizeMcq(m));
            }
          }

          if (Array.isArray(parsed.oneLiners)) {
            const stmt = this.conn.prepare(`
              INSERT OR IGNORE INTO one_liners (
                id, collection, academic_level, specialty, subject, norm_fcps_subject,
                topic, difficulty, difficulty_level, status, bank_source,
                fingerprint, q_fingerprint, search_text, created_at, payload
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `);
            for (const o of parsed.oneLiners) {
              this.upsertOneLinerRow(stmt, this.normalizeOneLiner(o));
            }
          }

          if (Array.isArray(parsed.jobs)) {
            const jStmt = this.conn.prepare(
              'INSERT OR IGNORE INTO jobs (id, status, created_at, payload) VALUES (?, ?, ?, ?)'
            );
            for (const j of parsed.jobs) {
              jStmt.run(j.id, j.status, j.createdAt || new Date().toISOString(), JSON.stringify(j));
            }
          }

          if (Array.isArray(parsed.generationHistory)) {
            const hStmt = this.conn.prepare('INSERT INTO generation_history (payload) VALUES (?)');
            for (const h of parsed.generationHistory) {
              hStmt.run(JSON.stringify(h));
            }
          }

          if (Array.isArray(parsed.reportedMcqs)) {
            const rStmt = this.conn.prepare(
              'INSERT INTO reported_mcqs (mcq_id, reason, timestamp) VALUES (?, ?, ?)'
            );
            for (const r of parsed.reportedMcqs) {
              rStmt.run(r.mcqId, r.reason, r.timestamp || new Date().toISOString());
            }
          }

          if (Array.isArray(parsed.responses)) {
            const respStmt = this.conn.prepare(`
              INSERT OR IGNORE INTO responses (
                id, mcq_id, academic_level, subject, topic, difficulty,
                selected_index, correct, mode, user_id, user_name, user_email, timestamp
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `);
            for (const r of parsed.responses) {
              respStmt.run(
                r.id,
                r.mcqId,
                r.academicLevel,
                r.subject,
                r.topic,
                r.difficulty,
                Number(r.selectedIndex) || 0,
                r.correct ? 1 : 0,
                r.mode || 'practice',
                r.userId || 'student-guest',
                r.userName || 'Student Learner',
                r.userEmail ?? null,
                r.timestamp
              );
            }
          }

          this.persistMetaState();
          this.conn.exec('COMMIT');
          migratedOrMutated = true;
        } catch (err) {
          this.conn.exec('ROLLBACK');
          throw err;
        }
      } catch {
        // If legacy JSON was unreadable, start clean SQLite and seed curated defaults
      }
    }

    // Ensure curated defaults exist without overwriting edited records
    this.conn.exec('BEGIN IMMEDIATE');
    try {
      const checkMcq = this.conn.prepare('SELECT 1 FROM mcqs WHERE id = ? LIMIT 1');
      const insertMcq = this.insertMcqRowStmt();
      for (const m of DEFAULT_MCQS) {
        if (!checkMcq.get(m.id)) {
          this.upsertMcqRow(insertMcq, this.normalizeMcq({ ...m, bankSource: 'curated' }));
          migratedOrMutated = true;
        }
      }

      const checkOl = this.conn.prepare('SELECT payload FROM one_liners WHERE id = ? LIMIT 1');
      const insertOl = this.insertOneLinerRowStmt();
      const updateOl = this.conn.prepare(
        'UPDATE one_liners SET search_text = ?, payload = ? WHERE id = ?'
      );
      for (const o of DEFAULT_ONELINERS) {
        const existing = checkOl.get(o.id) as { payload: string } | undefined;
        if (!existing) {
          this.upsertOneLinerRow(insertOl, this.normalizeOneLiner({ ...o, bankSource: 'curated' }));
          migratedOrMutated = true;
        } else if (o.explanation) {
          const parsedExisting = JSON.parse(existing.payload) as OneLinerItem;
          if (!parsedExisting.explanation) {
            const normalized = this.normalizeOneLiner({
              ...parsedExisting,
              explanation: o.explanation,
            });
            updateOl.run(buildOneLinerSearchText(normalized), JSON.stringify(normalized), o.id);
            migratedOrMutated = true;
          }
        }
      }

      // Mark previously running jobs interrupted on startup
      const runningJobs = this.conn
        .prepare("SELECT id, payload FROM jobs WHERE status = 'running'")
        .all() as Array<{ id: string; payload: string }>;
      if (runningJobs.length > 0) {
        const updJob = this.conn.prepare(
          'UPDATE jobs SET status = ?, payload = ? WHERE id = ?'
        );
        for (const row of runningJobs) {
          const job = JSON.parse(row.payload) as GenerationJob;
          const next: GenerationJob = {
            ...job,
            status: 'interrupted',
            error: 'Generation was interrupted by a server restart. Click Resume to continue.',
            updatedAt: new Date().toISOString(),
          };
          updJob.run('interrupted', JSON.stringify(next), row.id);
        }
        migratedOrMutated = true;
      }

      if (!this.getMetaJson('counters')) {
        this.persistMetaState();
      }
      this.conn.exec('COMMIT');
    } catch (err) {
      this.conn.exec('ROLLBACK');
      throw err;
    }

    if (this.backfillHierarchyAndClassification()) {
      migratedOrMutated = true;
    }

    if (this.filePath && (!fs.existsSync(this.filePath) || migratedOrMutated)) {
      this.save();
    }
    if (migratedOrMutated) {
      this.checkpoint();
    }
  }

  private async bootstrapDatabaseAsync(): Promise<void> {
    const countRow = this.conn
      .prepare('SELECT (SELECT COUNT(*) FROM mcqs) AS m, (SELECT COUNT(*) FROM one_liners) AS o')
      .get() as { m: number; o: number };

    const sqliteIsEmpty = countRow.m === 0 && countRow.o === 0;
    let migratedOrMutated = false;
    const yieldStep = () => new Promise<void>((resolve) => setTimeout(resolve, 4));

    if (!sqliteIsEmpty) {
      this.loadMetaStateFromSqlite();
    } else if (this.filePath && fs.existsSync(this.filePath)) {
      try {
        const raw = await fs.promises.readFile(this.filePath, 'utf8');
        await yieldStep();
        const parsed = JSON.parse(raw) as Partial<BankDatabase>;
        await yieldStep();

        this.metaCounters = {
          duplicatesBlocked: Number(parsed.duplicatesBlocked) || 0,
          firstYearDuplicatesBlocked: Number(parsed.firstYearDuplicatesBlocked) || 0,
          mbbsDuplicatesBlocked: Number(parsed.mbbsDuplicatesBlocked) || 0,
          fcps1OneLinerDuplicatesBlocked: Number(parsed.fcps1OneLinerDuplicatesBlocked) || 0,
        };
        if (parsed.autoGenState) {
          this.autoGenState = {
            ...this.autoGenState,
            ...parsed.autoGenState,
            running: false,
            targetTotal: MASTER_100K_TOTAL_TARGET,
          };
        }
        if (parsed.mbbsAutoGenState) {
          this.mbbsAutoGenState = {
            ...this.mbbsAutoGenState,
            ...parsed.mbbsAutoGenState,
            running: false,
            targetTotal: MBBS_10K_TARGET_TOTAL,
          };
        }
        if (parsed.fcps1OneLinerAutoGenState) {
          this.fcps1OneLinerAutoGenState = {
            ...this.fcps1OneLinerAutoGenState,
            ...parsed.fcps1OneLinerAutoGenState,
            running: false,
            targetTotal: FCPS1_ONELINER_TARGET_TOTAL,
          };
        }

        const CHUNK_SIZE = 500;
        if (Array.isArray(parsed.mcqs) && parsed.mcqs.length > 0) {
          const stmt = this.conn.prepare(`
            INSERT OR IGNORE INTO mcqs (
              id, course, collection, academic_level, specialty, subject, norm_mbbs_subject,
              chapter, topic, category, difficulty, difficulty_level, status,
              access_tier, classification_status, bank_source,
              bank_batch, options_count, question, fingerprint, search_text,
              created_at, payload
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `);
          for (let i = 0; i < parsed.mcqs.length; i += CHUNK_SIZE) {
            const slice = parsed.mcqs.slice(i, i + CHUNK_SIZE);
            this.conn.exec('BEGIN IMMEDIATE');
            try {
              for (const m of slice) {
                this.upsertMcqRow(stmt, this.normalizeMcq(m));
              }
              this.conn.exec('COMMIT');
            } catch (err) {
              this.conn.exec('ROLLBACK');
              throw err;
            }
            await yieldStep();
          }
        }

        if (Array.isArray(parsed.oneLiners) && parsed.oneLiners.length > 0) {
          const stmt = this.conn.prepare(`
            INSERT OR IGNORE INTO one_liners (
              id, collection, academic_level, specialty, subject, norm_fcps_subject,
              topic, difficulty, difficulty_level, status, bank_source,
              fingerprint, q_fingerprint, search_text, created_at, payload
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `);
          for (let i = 0; i < parsed.oneLiners.length; i += CHUNK_SIZE) {
            const slice = parsed.oneLiners.slice(i, i + CHUNK_SIZE);
            this.conn.exec('BEGIN IMMEDIATE');
            try {
              for (const o of slice) {
                this.upsertOneLinerRow(stmt, this.normalizeOneLiner(o));
              }
              this.conn.exec('COMMIT');
            } catch (err) {
              this.conn.exec('ROLLBACK');
              throw err;
            }
            await yieldStep();
          }
        }

        this.conn.exec('BEGIN IMMEDIATE');
        try {
          if (Array.isArray(parsed.jobs)) {
            const jStmt = this.conn.prepare(
              'INSERT OR IGNORE INTO jobs (id, status, created_at, payload) VALUES (?, ?, ?, ?)'
            );
            for (const j of parsed.jobs) {
              jStmt.run(j.id, j.status, j.createdAt || new Date().toISOString(), JSON.stringify(j));
            }
          }

          if (Array.isArray(parsed.generationHistory)) {
            const hStmt = this.conn.prepare('INSERT INTO generation_history (payload) VALUES (?)');
            for (const h of parsed.generationHistory) {
              hStmt.run(JSON.stringify(h));
            }
          }

          if (Array.isArray(parsed.reportedMcqs)) {
            const rStmt = this.conn.prepare(
              'INSERT INTO reported_mcqs (mcq_id, reason, timestamp) VALUES (?, ?, ?)'
            );
            for (const r of parsed.reportedMcqs) {
              rStmt.run(r.mcqId, r.reason, r.timestamp || new Date().toISOString());
            }
          }

          if (Array.isArray(parsed.responses)) {
            const respStmt = this.conn.prepare(`
              INSERT OR IGNORE INTO responses (
                id, mcq_id, academic_level, subject, topic, difficulty,
                selected_index, correct, mode, user_id, user_name, user_email, timestamp
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `);
            for (const r of parsed.responses) {
              respStmt.run(
                r.id,
                r.mcqId,
                r.academicLevel,
                r.subject,
                r.topic,
                r.difficulty,
                Number(r.selectedIndex) || 0,
                r.correct ? 1 : 0,
                r.mode || 'practice',
                r.userId || 'student-guest',
                r.userName || 'Student Learner',
                r.userEmail ?? null,
                r.timestamp
              );
            }
          }

          this.persistMetaState();
          this.conn.exec('COMMIT');
          migratedOrMutated = true;
        } catch (err) {
          this.conn.exec('ROLLBACK');
          throw err;
        }
      } catch {
        // If legacy JSON was unreadable, start clean SQLite and seed curated defaults
      }
    }

    await yieldStep();

    // Ensure curated defaults exist without overwriting edited records
    this.conn.exec('BEGIN IMMEDIATE');
    try {
      const checkMcq = this.conn.prepare('SELECT 1 FROM mcqs WHERE id = ? LIMIT 1');
      const insertMcq = this.insertMcqRowStmt();
      for (const m of DEFAULT_MCQS) {
        if (!checkMcq.get(m.id)) {
          this.upsertMcqRow(insertMcq, this.normalizeMcq({ ...m, bankSource: 'curated' }));
          migratedOrMutated = true;
        }
      }

      const checkOl = this.conn.prepare('SELECT payload FROM one_liners WHERE id = ? LIMIT 1');
      const insertOl = this.insertOneLinerRowStmt();
      const updateOl = this.conn.prepare(
        'UPDATE one_liners SET search_text = ?, payload = ? WHERE id = ?'
      );
      for (const o of DEFAULT_ONELINERS) {
        const existing = checkOl.get(o.id) as { payload: string } | undefined;
        if (!existing) {
          this.upsertOneLinerRow(insertOl, this.normalizeOneLiner({ ...o, bankSource: 'curated' }));
          migratedOrMutated = true;
        } else if (o.explanation) {
          const parsedExisting = JSON.parse(existing.payload) as OneLinerItem;
          if (!parsedExisting.explanation) {
            const normalized = this.normalizeOneLiner({
              ...parsedExisting,
              explanation: o.explanation,
            });
            updateOl.run(buildOneLinerSearchText(normalized), JSON.stringify(normalized), o.id);
            migratedOrMutated = true;
          }
        }
      }

      const runningJobs = this.conn
        .prepare("SELECT id, payload FROM jobs WHERE status = 'running'")
        .all() as Array<{ id: string; payload: string }>;
      if (runningJobs.length > 0) {
        const updJob = this.conn.prepare(
          'UPDATE jobs SET status = ?, payload = ? WHERE id = ?'
        );
        for (const row of runningJobs) {
          const job = JSON.parse(row.payload) as GenerationJob;
          const next: GenerationJob = {
            ...job,
            status: 'interrupted',
            error: 'Generation was interrupted by a server restart. Click Resume to continue.',
            updatedAt: new Date().toISOString(),
          };
          updJob.run('interrupted', JSON.stringify(next), row.id);
        }
        migratedOrMutated = true;
      }

      if (!this.getMetaJson('counters')) {
        this.persistMetaState();
      }
      this.conn.exec('COMMIT');
    } catch (err) {
      this.conn.exec('ROLLBACK');
      throw err;
    }

    await yieldStep();
    if (this.backfillHierarchyAndClassification()) {
      migratedOrMutated = true;
    }

    if (this.filePath && (!fs.existsSync(this.filePath) || migratedOrMutated)) {
      this.save();
    }
    if (migratedOrMutated) {
      this.checkpoint();
    }
  }

  private backfillHierarchyAndClassification(): boolean {
    const alreadyBackfilled = this.getMetaJson<boolean>('schema_v2_backfilled');
    const needsRowMeta = Boolean(
      this.conn
        .prepare("SELECT 1 FROM mcqs WHERE course = '' OR access_tier = '' LIMIT 1")
        .get()
    );
    if (alreadyBackfilled && !needsRowMeta) {
      return false;
    }

    let mutated = false;
    this.conn.exec('BEGIN IMMEDIATE');
    try {
      const rCourse = this.conn.exec(`
        UPDATE mcqs
        SET course = CASE
          WHEN academic_level LIKE '%MBBS%' OR collection = 'MBBS_MCQs' THEN 'MBBS'
          WHEN academic_level = 'House Officer / Internship' OR collection = 'House_Officer_MCQs' THEN 'House Officer'
          WHEN academic_level = 'FCPS Part 1' OR collection IN ('FCPS1_MCQs', 'FCPS1_OneLiners') THEN 'FCPS Part 1'
          WHEN academic_level = 'FCPS Part 2' OR collection = 'FCPS2_MCQs' THEN 'FCPS Part 2'
          WHEN academic_level IN ('Postgraduate Surgery', 'Postgraduate Medicine')
            OR collection IN ('Postgraduate_Surgery_MCQs', 'Postgraduate_Medicine_MCQs') THEN 'Postgraduate'
          ELSE 'Allied'
        END
        WHERE course = '';

        UPDATE mcqs
        SET access_tier = CASE
          WHEN academic_level IN ('FCPS Part 1', 'FCPS Part 2', 'Postgraduate Surgery', 'Postgraduate Medicine', 'Allied Specialties')
            OR collection NOT IN ('MBBS_MCQs', 'House_Officer_MCQs') THEN 'premium'
          ELSE 'free'
        END
        WHERE access_tier = '';

        UPDATE mcqs
        SET chapter = COALESCE(NULLIF(json_extract(payload, '$.chapter'), ''), NULLIF(json_extract(payload, '$.subtopic'), ''), '')
        WHERE chapter = '';
      `);
      void rCourse;

      const mbbsDistinct = this.conn
        .prepare(`
          SELECT DISTINCT academic_level, subject, specialty, norm_mbbs_subject, classification_status
          FROM mcqs
          WHERE academic_level IN ('1st Year MBBS', '2nd Year MBBS', '3rd Year MBBS', '4th Year MBBS', 'Final Year MBBS')
        `)
        .all() as Array<{
        academic_level: string;
        subject: string;
        specialty: string;
        norm_mbbs_subject: string;
        classification_status: string;
      }>;

      const fetchByTuple = this.conn.prepare(`
        SELECT id, payload FROM mcqs
        WHERE academic_level = ? AND subject = ? AND specialty = ?
      `);
      const updMismatch = this.conn.prepare(`
        UPDATE mcqs
        SET norm_mbbs_subject = ?, classification_status = ?, course = ?, access_tier = ?, payload = ?
        WHERE id = ?
      `);

      for (const tuple of mbbsDistinct) {
        const cls = classifyMbbsSubjectForYear(tuple.academic_level, tuple.subject, tuple.specialty);
        const expectedStatus: McqClassificationStatus = cls.valid ? 'valid' : 'unclassified';
        if (
          tuple.norm_mbbs_subject !== cls.canonicalSubject ||
          tuple.classification_status !== expectedStatus
        ) {
          const rows = fetchByTuple.all(
            tuple.academic_level,
            tuple.subject,
            tuple.specialty
          ) as Array<{ id: string; payload: string }>;
          for (const row of rows) {
            const parsed = JSON.parse(row.payload) as McqItem;
            const course = parsed.course || resolveMcqCourse(parsed.academicLevel, parsed.collection);
            const accessTier = resolveMcqAccessTier(parsed);
            const nextPayload: McqItem = {
              ...parsed,
              course,
              accessTier,
              classificationStatus: expectedStatus,
            };
            updMismatch.run(
              cls.canonicalSubject,
              expectedStatus,
              course,
              accessTier,
              JSON.stringify(nextPayload),
              row.id
            );
            mutated = true;
          }
        }
      }

      if (needsRowMeta) mutated = true;
      this.setMetaJson('schema_v2_backfilled', true);
      this.conn.exec('COMMIT');
    } catch (err) {
      this.conn.exec('ROLLBACK');
      throw err;
    }

    return mutated;
  }

  private normalizeMcq(raw: McqItem): McqItem {
    const level = Math.min(4, Math.max(1, Number(raw.difficultyLevel) || levelFromDifficulty(raw.difficulty)));
    const options = Array.isArray(raw.options) ? raw.options.map(String) : [];
    const inferredBatch: McqBankBatch =
      raw.bankBatch === 'expansion_100k' ||
      String(raw.id || '').startsWith('EXP100K-') ||
      options.length === 5
        ? 'expansion_100k'
        : 'base_100k';
    return {
      ...raw,
      specialty: raw.specialty || raw.subject || 'General Medicine',
      subject: raw.subject || raw.specialty || 'General Medicine',
      topic: raw.topic || 'Core Concept',
      difficultyLevel: level,
      difficulty: raw.difficulty || (inferredBatch === 'expansion_100k' ? tierLabelFromLevel(level) : difficultyFromLevel(level)),
      status: VALID_STATUSES.includes(raw.status) ? raw.status : 'published',
      bankSource: raw.bankSource || 'curated',
      bankBatch: inferredBatch,
      options,
      correctIndex: Math.min(Math.max(0, Number(raw.correctIndex) || 0), Math.max(0, options.length - 1)),
    };
  }

  private normalizeOneLiner(raw: OneLinerItem): OneLinerItem {
    const level = Math.min(4, Math.max(1, Number(raw.difficultyLevel) || levelFromDifficulty(raw.difficulty)));
    const isFcps1 = raw.collection === 'FCPS1_OneLiners' || raw.academicLevel === 'FCPS Part 1';
    const canonicalSubject = isFcps1
      ? normalizeFcps1OneLinerSubject(raw.subject, raw.specialty, raw.topic)
      : raw.subject || raw.specialty || 'General Medicine';

    return {
      ...raw,
      collection: isFcps1 ? 'FCPS1_OneLiners' : raw.collection || 'MBBS_OneLiners',
      academicLevel: isFcps1 ? 'FCPS Part 1' : raw.academicLevel || '1st Year MBBS',
      specialty: isFcps1 ? canonicalSubject : raw.specialty || canonicalSubject,
      subject: canonicalSubject,
      topic: raw.topic || 'High-Yield Pearl',
      explanation: raw.explanation ? String(raw.explanation) : undefined,
      difficultyLevel: level,
      difficulty: difficultyLabelFromLevel(level),
      status: isFcps1
        ? raw.status === 'rejected'
          ? 'rejected'
          : 'published'
        : VALID_STATUSES.includes(raw.status)
          ? raw.status
          : 'published',
      bankSource: raw.bankSource || 'curated',
    };
  }

  private getRecentMcqStems(level: string, subj: string): string[] {
    const key = `${level}::${subj}`.toLowerCase();
    let cached = this.recentMcqStemCache.get(key);
    if (!cached) {
      const rows = this.conn
        .prepare(
          'SELECT question FROM mcqs WHERE academic_level = ? AND norm_mbbs_subject = ? ORDER BY rowid ASC LIMIT 100'
        )
        .all(level, subj) as Array<{ question: string }>;
      cached = rows.map((r) => r.question);
      this.recentMcqStemCache.set(key, cached);
    }
    return cached;
  }

  private pushRecentMcqStem(m: McqItem): void {
    const subj = isMbbsYearKey(m.academicLevel)
      ? normalizeMbbsSubjectForYear(m.academicLevel, m.subject, m.specialty)
      : m.subject || m.specialty || 'General';
    const key = `${m.academicLevel}::${subj}`.toLowerCase();
    const bucket = this.recentMcqStemCache.get(key);
    if (bucket && bucket.length < 100 && m.question) {
      bucket.push(m.question);
    }
  }

  private isDuplicateMcq(
    raw: Partial<McqItem>,
    options?: { skipNearDuplicateCheck?: boolean; batchFpSet?: Set<string> }
  ): boolean {
    const q = String(raw.question || '');
    const fp = stripDemographicNoise(q);
    if (!fp) return true;
    if (options?.batchFpSet?.has(fp)) return true;

    const exact = this.stmtCheckMcqFp.get(fp);
    if (exact) return true;

    if (options?.skipNearDuplicateCheck) return false;

    const level = raw.academicLevel || '1st Year MBBS';
    const subj = isMbbsYearKey(level)
      ? normalizeMbbsSubjectForYear(level, raw.subject, raw.specialty)
      : raw.subject || raw.specialty || 'General';
    const bucket = this.getRecentMcqStems(level, subj);
    if (bucket.length > 0) {
      return isNearDuplicate(q, bucket, 0.8);
    }
    return false;
  }

  private getRecentOneLinerStems(level: string, subj: string): string[] {
    const key = `${level}::${subj}`.toLowerCase();
    let cached = this.recentOlStemCache.get(key);
    if (!cached) {
      const rows = this.conn
        .prepare(
          'SELECT payload FROM one_liners WHERE academic_level = ? AND norm_fcps_subject = ? ORDER BY rowid ASC LIMIT 350'
        )
        .all(level, subj) as Array<{ payload: string }>;
      cached = rows.map((r) => {
        const o = JSON.parse(r.payload) as OneLinerItem;
        return o.question ? `${o.question} ${o.answer || ''}` : o.fact;
      });
      this.recentOlStemCache.set(key, cached);
    }
    return cached;
  }

  private isDuplicateOneLiner(raw: Partial<OneLinerItem>, batchFpSet?: Set<string>): boolean {
    const candidateText = raw.question ? `${raw.question} ${raw.answer || ''}` : raw.fact || '';
    const fp = stripDemographicNoise(candidateText);
    if (!fp) return true;
    if (batchFpSet?.has(fp)) return true;

    const exact = this.stmtCheckOlFp.get(fp, fp);
    if (exact) return true;

    const qFp = raw.question ? stripDemographicNoise(raw.question) : '';
    if (qFp) {
      if (batchFpSet?.has(qFp)) return true;
      const qExact = this.stmtCheckOlFp.get(qFp, qFp);
      if (qExact) return true;
    }

    const subj =
      raw.collection === 'FCPS1_OneLiners' || raw.academicLevel === 'FCPS Part 1'
        ? normalizeFcps1OneLinerSubject(raw.subject, raw.specialty, raw.topic)
        : raw.subject || raw.specialty || 'General Medicine';
    const level =
      raw.collection === 'FCPS1_OneLiners' || raw.academicLevel === 'FCPS Part 1'
        ? 'FCPS Part 1'
        : raw.academicLevel || '1st Year MBBS';

    const bucket = this.getRecentOneLinerStems(level, subj);
    if (bucket.length > 0) {
      return isNearDuplicate(candidateText, bucket, 0.78);
    }
    return false;
  }

  public save(): void {
    this.statsCache = null;
    this.persistMetaState();
    if (!this.filePath || !this.filePath.endsWith('.json')) return;

    const countRow = this.conn
      .prepare('SELECT (SELECT COUNT(*) FROM mcqs) AS m, (SELECT COUNT(*) FROM one_liners) AS o')
      .get() as { m: number; o: number };
    const totalCount = countRow.m + countRow.o;

    // Keep legacy JSON mirror synced for small test/dev DBs; skip once DB exceeds 5,000 items (SQLite is authoritative)
    if (totalCount > 5000) return;

    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const snapshot: BankDatabase = {
      mcqs: this.getMcqs(true),
      oneLiners: this.getOneLiners(true),
      ...this.metaCounters,
      jobs: this.getAllJobs(),
      generationHistory: this.getGenerationHistory(200),
      reportedMcqs: this.getReportedMcqs(),
      responses: this.getAllResponses(1000),
      importBatches: this.getImportBatches(50),
      autoGenState: this.autoGenState,
      mbbsAutoGenState: this.mbbsAutoGenState,
      fcps1OneLinerAutoGenState: this.fcps1OneLinerAutoGenState,
    };
    const tmp = `${this.filePath}.tmp`;
    const payload = totalCount > 1000 ? JSON.stringify(snapshot) : JSON.stringify(snapshot, null, 2);
    fs.writeFileSync(tmp, payload, 'utf8');
    fs.renameSync(tmp, this.filePath);
  }

  private getAllJobs(): GenerationJob[] {
    const rows = this.conn
      .prepare('SELECT payload FROM jobs ORDER BY created_at DESC')
      .all() as Array<{ payload: string }>;
    return rows.map((r) => JSON.parse(r.payload) as GenerationJob);
  }

  private getGenerationHistory(limit = 40): GenerationHistoryRecord[] {
    const rows = this.conn
      .prepare('SELECT payload FROM generation_history ORDER BY seq DESC LIMIT ?')
      .all(limit) as Array<{ payload: string }>;
    return rows.map((r) => JSON.parse(r.payload) as GenerationHistoryRecord);
  }

  private getReportedMcqs(): Array<{ mcqId: string; reason: string; timestamp: string }> {
    const rows = this.conn
      .prepare('SELECT mcq_id, reason, timestamp FROM reported_mcqs ORDER BY seq DESC LIMIT 500')
      .all() as Array<{ mcq_id: string; reason: string; timestamp: string }>;
    return rows.map((r) => ({ mcqId: r.mcq_id, reason: r.reason, timestamp: r.timestamp }));
  }

  private getAllResponses(limit = 10000): McqResponseRecord[] {
    const rows = this.conn
      .prepare('SELECT * FROM responses ORDER BY timestamp DESC LIMIT ?')
      .all(limit) as Array<{
      id: string;
      mcq_id: string;
      academic_level: string;
      subject: string;
      topic: string;
      difficulty: string;
      selected_index: number;
      correct: number;
      mode: 'practice' | 'exam';
      user_id: string;
      user_name: string;
      user_email: string | null;
      timestamp: string;
    }>;
    return rows.map((r) => ({
      id: r.id,
      mcqId: r.mcq_id,
      academicLevel: r.academic_level,
      subject: r.subject,
      topic: r.topic,
      difficulty: r.difficulty,
      selectedIndex: r.selected_index,
      correct: r.correct === 1,
      mode: r.mode,
      userId: r.user_id,
      userName: r.user_name,
      userEmail: r.user_email || undefined,
      timestamp: r.timestamp,
    }));
  }

  public getMcqs(includeSample = false): McqItem[] {
    const sql = includeSample
      ? 'SELECT payload FROM mcqs ORDER BY rowid ASC'
      : "SELECT payload FROM mcqs WHERE bank_source != 'sample' ORDER BY rowid ASC";
    const rows = this.conn.prepare(sql).all() as Array<{ payload: string }>;
    return rows.map((r) => JSON.parse(r.payload) as McqItem);
  }

  public getOneLiners(includeSample = false): OneLinerItem[] {
    const sql = includeSample
      ? 'SELECT payload FROM one_liners ORDER BY rowid ASC'
      : "SELECT payload FROM one_liners WHERE bank_source != 'sample' ORDER BY rowid ASC";
    const rows = this.conn.prepare(sql).all() as Array<{ payload: string }>;
    return rows.map((r) => JSON.parse(r.payload) as OneLinerItem);
  }

  public getMcqById(id: string, options?: { includeUnpublished?: boolean }): McqItem | null {
    const row = this.conn
      .prepare('SELECT course, chapter, access_tier, classification_status, status, payload FROM mcqs WHERE id = ? LIMIT 1')
      .get(id) as
      | {
          course: string;
          chapter: string;
          access_tier: string;
          classification_status: string;
          status: string;
          payload: string;
        }
      | undefined;
    if (!row) return null;
    if (options?.includeUnpublished === false && row.status !== 'published') {
      return null;
    }
    const parsed = JSON.parse(row.payload) as McqItem;
    return {
      ...parsed,
      course: parsed.course || ((row.course || resolveMcqCourse(parsed.academicLevel, parsed.collection)) as McqCourse),
      chapter: parsed.chapter || row.chapter || parsed.subtopic || undefined,
      accessTier:
        parsed.accessTier ||
        ((row.access_tier === 'free' || row.access_tier === 'premium'
          ? row.access_tier
          : resolveMcqAccessTier(parsed)) as McqAccessTier),
      classificationStatus:
        parsed.classificationStatus ||
        ((row.classification_status === 'unclassified' ? 'unclassified' : 'valid') as McqClassificationStatus),
    };
  }

  public getFcps1OneLinerStats(): Fcps1OneLinerBankStats {
    const rows = this.conn
      .prepare(`
        SELECT norm_fcps_subject, status, difficulty_level, COUNT(*) AS cnt
        FROM one_liners
        WHERE bank_source != 'sample'
          AND status != 'rejected'
          AND (collection = 'FCPS1_OneLiners' OR academic_level = 'FCPS Part 1')
        GROUP BY norm_fcps_subject, status, difficulty_level
      `)
      .all() as Array<{
      norm_fcps_subject: string;
      status: QuestionWorkflowStatus;
      difficulty_level: number;
      cnt: number;
    }>;

    const subjectBuckets = new Map<string, { generated: number; published: number }>();
    for (const spec of FCPS1_ONELINER_SUBJECTS) {
      subjectBuckets.set(spec.subject, { generated: 0, published: 0 });
    }
    const diffBuckets: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
    let actuallyGenerated = 0;
    let published = 0;

    for (const r of rows) {
      actuallyGenerated += r.cnt;
      if (r.status === 'published') published += r.cnt;

      const bucket = subjectBuckets.get(r.norm_fcps_subject);
      if (bucket) {
        bucket.generated += r.cnt;
        if (r.status === 'published') bucket.published += r.cnt;
      }

      const lvl = Math.min(4, Math.max(1, Number(r.difficulty_level) || 2));
      diffBuckets[lvl] = (diffBuckets[lvl] || 0) + r.cnt;
    }

    const bySubject = FCPS1_ONELINER_SUBJECTS.map((spec) => {
      const counts = subjectBuckets.get(spec.subject) || { generated: 0, published: 0 };
      const remaining = Math.max(0, spec.target - counts.published);
      return {
        subject: spec.subject,
        target: spec.target,
        generated: counts.generated,
        published: counts.published,
        remaining,
        pct: Math.min(100, Number(((counts.published / spec.target) * 100).toFixed(3))),
      };
    });

    return {
      target: FCPS1_ONELINER_TARGET_TOTAL,
      actuallyGenerated,
      published,
      remaining: Math.max(0, FCPS1_ONELINER_TARGET_TOTAL - published),
      duplicatesBlocked: this.metaCounters.fcps1OneLinerDuplicatesBlocked,
      bySubject,
      byDifficulty: [
        { level: 1, label: 'Easy', count: diffBuckets[1] || 0 },
        { level: 2, label: 'Moderate', count: diffBuckets[2] || 0 },
        { level: 3, label: 'Difficult', count: diffBuckets[3] || 0 },
        { level: 4, label: 'Very Difficult', count: diffBuckets[4] || 0 },
      ],
      autoGenState: this.getFcps1OneLinerAutoGenState(),
    };
  }

  public getMbbs10kStats(): Mbbs10kBankStats {
    const rows = this.conn
      .prepare(`
        SELECT academic_level, norm_mbbs_subject, status, difficulty_level, COUNT(*) AS cnt
        FROM mcqs
        WHERE bank_source != 'sample'
          AND status != 'rejected'
          AND classification_status != 'unclassified'
          AND academic_level IN ('1st Year MBBS', '2nd Year MBBS', '3rd Year MBBS', '4th Year MBBS', 'Final Year MBBS')
        GROUP BY academic_level, norm_mbbs_subject, status, difficulty_level
      `)
      .all() as Array<{
      academic_level: string;
      norm_mbbs_subject: string;
      status: QuestionWorkflowStatus;
      difficulty_level: number;
      cnt: number;
    }>;

    const byYear: MbbsYearStats[] = MBBS_10K_YEAR_SPECS.map((yearSpec) => {
      const yearRows = rows.filter((r) => r.academic_level === yearSpec.year);
      const subjMap = new Map<string, { saved: number; published: number }>();
      for (const s of yearSpec.subjects) {
        subjMap.set(s.subject, { saved: 0, published: 0 });
      }
      const diffCounts: Record<1 | 2 | 3 | 4, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
      let yearSaved = 0;
      let yearPublished = 0;

      for (const r of yearRows) {
        yearSaved += r.cnt;
        if (r.status === 'published') yearPublished += r.cnt;

        const bucket = subjMap.get(r.norm_mbbs_subject) || { saved: 0, published: 0 };
        bucket.saved += r.cnt;
        if (r.status === 'published') bucket.published += r.cnt;
        subjMap.set(r.norm_mbbs_subject, bucket);

        const lvl = Math.min(4, Math.max(1, Number(r.difficulty_level) || 2)) as 1 | 2 | 3 | 4;
        diffCounts[lvl] += r.cnt;
      }

      const bySubject = yearSpec.subjects.map((s) => {
        const counts = subjMap.get(s.subject) || { saved: 0, published: 0 };
        const remaining = Math.max(0, s.target - counts.published);
        return {
          subject: s.subject,
          target: s.target,
          saved: counts.saved,
          published: counts.published,
          remaining,
          pct: Math.min(100, Math.round((counts.published / s.target) * 100)),
        };
      });

      const byDifficulty: MbbsYearDifficultyStats[] = [
        { level: 1, label: 'Easy', count: diffCounts[1] },
        { level: 2, label: 'Moderate', count: diffCounts[2] },
        { level: 3, label: 'Difficult', count: diffCounts[3] },
        { level: 4, label: 'Very Difficult', count: diffCounts[4] },
      ];

      return {
        year: yearSpec.year,
        target: yearSpec.target,
        saved: yearSaved,
        published: yearPublished,
        remaining: Math.max(0, yearSpec.target - yearPublished),
        pct: Math.min(100, Math.round((yearPublished / yearSpec.target) * 100)),
        bySubject,
        byDifficulty,
      };
    });

    const savedTotal = byYear.reduce((s, y) => s + y.saved, 0);
    const publishedTotal = byYear.reduce((s, y) => s + y.published, 0);
    const remaining = Math.max(0, MBBS_10K_TARGET_TOTAL - publishedTotal);
    const totalDiff: Record<1 | 2 | 3 | 4, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
    for (const y of byYear) {
      for (const d of y.byDifficulty) {
        totalDiff[d.level] += d.count;
      }
    }
    const labels: Record<1 | 2 | 3 | 4, DifficultyLabel> = {
      1: 'Easy',
      2: 'Moderate',
      3: 'Difficult',
      4: 'Very Difficult',
    };

    return {
      targetTotal: MBBS_10K_TARGET_TOTAL,
      savedTotal,
      publishedTotal,
      remaining,
      duplicatesBlocked: this.metaCounters.mbbsDuplicatesBlocked,
      byYear,
      byDifficulty: ([1, 2, 3, 4] as const).map((lvl) => ({
        level: lvl,
        label: labels[lvl],
        count: totalDiff[lvl],
      })),
      autoGenState: this.getMbbsAutoGenState(),
    };
  }

  public getExpansion200kStats(): Expansion200kBankStats {
    const batchRow = this.conn
      .prepare(`
        SELECT
          SUM(CASE WHEN bank_batch = 'base_100k' THEN 1 ELSE 0 END) AS base_cnt,
          SUM(CASE WHEN bank_batch = 'expansion_100k' THEN 1 ELSE 0 END) AS exp_cnt,
          SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END) AS pub_cnt,
          SUM(CASE WHEN options_count = 4 THEN 1 ELSE 0 END) AS four_cnt,
          SUM(CASE WHEN options_count = 5 THEN 1 ELSE 0 END) AS five_cnt
        FROM mcqs
        WHERE bank_source != 'sample' AND status != 'rejected'
      `)
      .get() as {
      base_cnt: number | null;
      exp_cnt: number | null;
      pub_cnt: number | null;
      four_cnt: number | null;
      five_cnt: number | null;
    };

    const levelRows = this.conn
      .prepare(`
        SELECT
          academic_level,
          COUNT(*) AS total_cnt,
          SUM(CASE WHEN bank_batch = 'expansion_100k' THEN 1 ELSE 0 END) AS exp_cnt,
          SUM(CASE WHEN options_count = 5 THEN 1 ELSE 0 END) AS five_cnt
        FROM mcqs
        WHERE bank_source != 'sample' AND status != 'rejected'
        GROUP BY academic_level
      `)
      .all() as Array<{
      academic_level: string;
      total_cnt: number;
      exp_cnt: number;
      five_cnt: number;
    }>;

    const lvlMap = new Map(levelRows.map((r) => [r.academic_level, r]));

    const byLevel: Expansion200kLevelStats[] = EXPANSION_100K_SECTIONS.map((sec) => {
      const row = lvlMap.get(sec.academicLevel);
      const actual = row?.total_cnt || 0;
      const expCount = row?.exp_cnt || 0;
      const fiveCount = row?.five_cnt || 0;
      const remaining = Math.max(0, sec.target - expCount);
      return {
        id: sec.id,
        academicLevel: sec.academicLevel,
        collection: sec.collection,
        target: sec.target,
        actual,
        fiveOptionCount: fiveCount,
        remaining,
        pct: Math.min(100, Math.round((expCount / sec.target) * 100)),
      };
    });

    const existingActual = Number(batchRow.base_cnt || 0);
    const expansionActual = Number(batchRow.exp_cnt || 0);
    const combinedActual = existingActual + expansionActual;
    const combinedPublished = Number(batchRow.pub_cnt || 0);
    const fourOptionCount = Number(batchRow.four_cnt || 0);
    const fiveOptionCount = Number(batchRow.five_cnt || 0);
    const remainingTo200k =
      Math.max(0, BASE_100K_TARGET - existingActual) +
      Math.max(0, EXPANSION_100K_TARGET - expansionActual);
    const combinedTarget = BASE_100K_TARGET + EXPANSION_100K_TARGET;

    return {
      existingTarget: BASE_100K_TARGET,
      existingActual,
      expansionTarget: EXPANSION_100K_TARGET,
      expansionActual,
      combinedTarget,
      combinedActual,
      combinedPublished,
      remainingTo200k,
      pct: Math.min(100, Number(((combinedActual / combinedTarget) * 100).toFixed(2))),
      fourOptionCount,
      fiveOptionCount,
      byLevel,
      autoGenState: this.getAutoGenState(),
    };
  }

  public getStorageStats(): BankStorageStats {
    const counts = this.conn
      .prepare(`
        SELECT
          (SELECT COUNT(*) FROM mcqs) AS m,
          (SELECT COUNT(*) FROM one_liners) AS o,
          (SELECT COUNT(*) FROM responses) AS r,
          (SELECT COUNT(*) FROM sqlite_master WHERE type = 'index') AS idx
      `)
      .get() as { m: number; o: number; r: number; idx: number };

    let dbBytes = 0;
    let walBytes = 0;
    if (this.sqlitePath !== ':memory:') {
      try {
        if (fs.existsSync(this.sqlitePath)) {
          dbBytes = fs.statSync(this.sqlitePath).size;
        }
        const walPath = `${this.sqlitePath}-wal`;
        if (fs.existsSync(walPath)) {
          walBytes = fs.statSync(walPath).size;
        }
      } catch {
        // Ignore stat read errors
      }
    }

    return {
      engine: 'sqlite',
      dbPath: this.sqlitePath,
      dbBytes,
      walBytes,
      totalMcqs: counts.m,
      totalOneLiners: counts.o,
      totalResponses: counts.r,
      indexCount: counts.idx,
    };
  }

  public get200kPrepopulationSnapshot(): {
    usedFingerprints: Set<string>;
    existingIds: Set<string>;
    baseCountsByLevel: Map<string, number>;
    expansionCountsByLevelAndSubject: Map<string, Map<string, number>>;
  } {
    const usedFingerprints = new Set<string>();
    const existingIds = new Set<string>();
    const baseCountsByLevel = new Map<string, number>();
    const expansionCountsByLevelAndSubject = new Map<string, Map<string, number>>();

    const rows = this.conn
      .prepare('SELECT id, fingerprint, academic_level, subject, bank_batch, bank_source, status FROM mcqs')
      .all() as Array<{
      id: string;
      fingerprint: string;
      academic_level: string;
      subject: string;
      bank_batch: string;
      bank_source: string;
      status: string;
    }>;

    for (const r of rows) {
      existingIds.add(r.id);
      if (r.fingerprint) usedFingerprints.add(r.fingerprint);
      if (r.bank_source === 'sample' || r.status === 'rejected') continue;
      if (r.bank_batch === 'expansion_100k') {
        let sMap = expansionCountsByLevelAndSubject.get(r.academic_level);
        if (!sMap) {
          sMap = new Map<string, number>();
          expansionCountsByLevelAndSubject.set(r.academic_level, sMap);
        }
        sMap.set(r.subject, (sMap.get(r.subject) || 0) + 1);
      } else {
        baseCountsByLevel.set(r.academic_level, (baseCountsByLevel.get(r.academic_level) || 0) + 1);
      }
    }

    return {
      usedFingerprints,
      existingIds,
      baseCountsByLevel,
      expansionCountsByLevelAndSubject,
    };
  }

  public getMbbsDedupeSnapshot(): Array<{
    id: string;
    academicLevel: string;
    subject: string;
    specialty: string;
    question: string;
    fingerprint: string;
  }> {
    const rows = this.conn
      .prepare(
        "SELECT id, academic_level, subject, specialty, question, fingerprint FROM mcqs WHERE bank_source != 'sample'"
      )
      .all() as Array<{
      id: string;
      academic_level: string;
      subject: string;
      specialty: string;
      question: string;
      fingerprint: string;
    }>;
    return rows.map((r) => ({
      id: r.id,
      academicLevel: r.academic_level,
      subject: r.subject,
      specialty: r.specialty,
      question: r.question,
      fingerprint: r.fingerprint,
    }));
  }

  public recordImportBatch(
    input: Omit<ImportBatchRecord, 'id' | 'timestamp'> & { id?: string; timestamp?: string }
  ): ImportBatchRecord {
    const rec: ImportBatchRecord = {
      id:
        input.id ||
        `IMP-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
      timestamp: input.timestamp || new Date().toISOString(),
      source: input.source,
      requested: Number(input.requested) || 0,
      inserted: Number(input.inserted) || 0,
      duplicates: Number(input.duplicates) || 0,
      invalid: Number(input.invalid) || 0,
      retries: Number(input.retries) || 0,
      status: input.status,
      error: input.error,
    };
    this.conn
      .prepare('INSERT INTO import_batches (id, timestamp, status, payload) VALUES (?, ?, ?, ?)')
      .run(rec.id, rec.timestamp, rec.status, JSON.stringify(rec));
    return rec;
  }

  public getImportBatches(limit = 30): ImportBatchRecord[] {
    const rows = this.conn
      .prepare('SELECT payload FROM import_batches ORDER BY timestamp DESC, rowid DESC LIMIT ?')
      .all(limit) as Array<{ payload: string }>;
    return rows.map((r) => JSON.parse(r.payload) as ImportBatchRecord);
  }

  public detectDuplicates(): {
    duplicateGroups: number;
    extraDuplicateRows: number;
    sampleFingerprints: Array<{ fingerprint: string; count: number; sampleQuestion: string }>;
  } {
    const rows = this.conn
      .prepare(`
        SELECT fingerprint, COUNT(*) AS cnt, MIN(question) AS sample_q
        FROM mcqs
        WHERE fingerprint != ''
        GROUP BY fingerprint
        HAVING COUNT(*) > 1
        ORDER BY cnt DESC
        LIMIT 25
      `)
      .all() as Array<{ fingerprint: string; cnt: number; sample_q: string }>;

    const agg = this.conn
      .prepare(`
        SELECT COUNT(*) AS grp_cnt, COALESCE(SUM(cnt - 1), 0) AS extra_cnt
        FROM (
          SELECT fingerprint, COUNT(*) AS cnt
          FROM mcqs
          WHERE fingerprint != ''
          GROUP BY fingerprint
          HAVING COUNT(*) > 1
        )
      `)
      .get() as { grp_cnt: number; extra_cnt: number };

    return {
      duplicateGroups: Number(agg.grp_cnt || 0),
      extraDuplicateRows: Number(agg.extra_cnt || 0),
      sampleFingerprints: rows.map((r) => ({
        fingerprint: r.fingerprint,
        count: r.cnt,
        sampleQuestion: r.sample_q,
      })),
    };
  }

  public removeDuplicates(): { removed: number; remainingMcqs: number } {
    this.conn.exec('BEGIN IMMEDIATE');
    try {
      const res = this.conn
        .prepare(`
          DELETE FROM mcqs
          WHERE rowid NOT IN (
            SELECT MIN(rowid) FROM mcqs GROUP BY fingerprint
          ) AND fingerprint != ''
        `)
        .run();
      this.conn.exec('COMMIT');
      const countRow = this.conn
        .prepare("SELECT COUNT(*) AS c FROM mcqs WHERE bank_source != 'sample'")
        .get() as { c: number };
      this.recentMcqStemCache.clear();
      this.save();
      return {
        removed: Number(res.changes || 0),
        remainingMcqs: Number(countRow.c || 0),
      };
    } catch (err) {
      this.conn.exec('ROLLBACK');
      throw err;
    }
  }

  public getResponseAnalytics(filter?: {
    userId?: string;
    userEmail?: string;
  }): ResponseAnalyticsSummary {
    const cleanEmail = filter?.userEmail ? String(filter.userEmail).trim().toLowerCase() : '';
    const cleanUserId = filter?.userId ? String(filter.userId).trim() : '';

    let whereSql = '';
    const params: string[] = [];
    if (cleanEmail) {
      whereSql = "WHERE LOWER(COALESCE(user_email, '')) = ?";
      params.push(cleanEmail);
    } else if (cleanUserId) {
      whereSql = 'WHERE user_id = ?';
      params.push(cleanUserId);
    }

    const totalsRow = this.conn
      .prepare(
        `SELECT COUNT(*) AS attempts, COALESCE(SUM(correct), 0) AS correct FROM responses ${whereSql}`
      )
      .get(...params) as { attempts: number; correct: number } | undefined;

    const totalAttempts = Number(totalsRow?.attempts || 0);
    const correctAttempts = Number(totalsRow?.correct || 0);

    const yearMap = new Map<string, { attempts: number; correct: number }>();
    const subjMap = new Map<string, { attempts: number; correct: number }>();
    const diffMap = new Map<string, { attempts: number; correct: number }>();

    for (const yr of [
      ...MBBS_10K_YEAR_KEYS,
      'House Officer / Internship',
      'FCPS Part 1',
      'FCPS Part 2',
      'Postgraduate Surgery',
      'Postgraduate Medicine',
      'Allied Specialties',
    ]) {
      yearMap.set(yr, { attempts: 0, correct: 0 });
    }
    for (const d of ['Easy', 'Moderate', 'Difficult', 'Basic', 'Intermediate', 'Advanced', 'Expert']) {
      diffMap.set(d, { attempts: 0, correct: 0 });
    }

    const yearRows = this.conn
      .prepare(
        `SELECT academic_level AS k, COUNT(*) AS attempts, COALESCE(SUM(correct), 0) AS correct
         FROM responses ${whereSql}
         GROUP BY academic_level`
      )
      .all(...params) as Array<{ k: string; attempts: number; correct: number }>;
    for (const r of yearRows) {
      if (!r.k) continue;
      yearMap.set(r.k, { attempts: Number(r.attempts || 0), correct: Number(r.correct || 0) });
    }

    const subjRows = this.conn
      .prepare(
        `SELECT academic_level, subject, COUNT(*) AS attempts, COALESCE(SUM(correct), 0) AS correct
         FROM responses ${whereSql}
         GROUP BY academic_level, subject`
      )
      .all(...params) as Array<{
      academic_level: string;
      subject: string;
      attempts: number;
      correct: number;
    }>;
    for (const r of subjRows) {
      const normSubj = isMbbsYearKey(r.academic_level)
        ? normalizeMbbsSubjectForYear(r.academic_level, r.subject)
        : r.subject || 'General Medicine';
      const bucket = subjMap.get(normSubj) || { attempts: 0, correct: 0 };
      bucket.attempts += Number(r.attempts || 0);
      bucket.correct += Number(r.correct || 0);
      subjMap.set(normSubj, bucket);
    }

    const topicRows = this.conn
      .prepare(
        `SELECT COALESCE(NULLIF(topic, ''), 'General Topic') AS k, COUNT(*) AS attempts, COALESCE(SUM(correct), 0) AS correct
         FROM responses ${whereSql}
         GROUP BY k
         ORDER BY attempts DESC, k ASC
         LIMIT 30`
      )
      .all(...params) as Array<{ k: string; attempts: number; correct: number }>;

    const diffRows = this.conn
      .prepare(
        `SELECT COALESCE(NULLIF(difficulty, ''), 'Moderate') AS k, COUNT(*) AS attempts, COALESCE(SUM(correct), 0) AS correct
         FROM responses ${whereSql}
         GROUP BY k`
      )
      .all(...params) as Array<{ k: string; attempts: number; correct: number }>;
    for (const r of diffRows) {
      diffMap.set(r.k, { attempts: Number(r.attempts || 0), correct: Number(r.correct || 0) });
    }

    // Trailing 14 days daily activity
    const now = new Date();
    const dailyLookup = new Map<string, { attempts: number; correct: number }>();
    const startDayDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 13));
    const startDayStr = startDayDate.toISOString().slice(0, 10);
    const dayWhere = whereSql
      ? `${whereSql} AND SUBSTR(timestamp, 1, 10) >= ?`
      : 'WHERE SUBSTR(timestamp, 1, 10) >= ?';
    const dayRows = this.conn
      .prepare(
        `SELECT SUBSTR(timestamp, 1, 10) AS d, COUNT(*) AS attempts, COALESCE(SUM(correct), 0) AS correct
         FROM responses ${dayWhere}
         GROUP BY d
         ORDER BY d ASC`
      )
      .all(...params, startDayStr) as Array<{ d: string; attempts: number; correct: number }>;
    for (const r of dayRows) {
      if (r.d) {
        dailyLookup.set(r.d, { attempts: Number(r.attempts || 0), correct: Number(r.correct || 0) });
      }
    }
    const dailyActivity: DailyActivityBucket[] = [];
    for (let i = 13; i >= 0; i--) {
      const dt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - i));
      const dateStr = dt.toISOString().slice(0, 10);
      const b = dailyLookup.get(dateStr) || { attempts: 0, correct: 0 };
      dailyActivity.push({
        date: dateStr,
        attempts: b.attempts,
        correct: b.correct,
        incorrect: b.attempts - b.correct,
        accuracyPct: b.attempts > 0 ? Math.round((b.correct / b.attempts) * 100) : 0,
      });
    }

    // Trailing 12 months monthly activity
    const monthlyLookup = new Map<string, { attempts: number; correct: number }>();
    const startMonthDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1));
    const startMonthStr = startMonthDate.toISOString().slice(0, 7);
    const monthWhere = whereSql
      ? `${whereSql} AND SUBSTR(timestamp, 1, 7) >= ?`
      : 'WHERE SUBSTR(timestamp, 1, 7) >= ?';
    const monthRows = this.conn
      .prepare(
        `SELECT SUBSTR(timestamp, 1, 7) AS m, COUNT(*) AS attempts, COALESCE(SUM(correct), 0) AS correct
         FROM responses ${monthWhere}
         GROUP BY m
         ORDER BY m ASC`
      )
      .all(...params, startMonthStr) as Array<{ m: string; attempts: number; correct: number }>;
    for (const r of monthRows) {
      if (r.m) {
        monthlyLookup.set(r.m, { attempts: Number(r.attempts || 0), correct: Number(r.correct || 0) });
      }
    }
    const monthlyActivity: MonthlyActivityBucket[] = [];
    for (let i = 11; i >= 0; i--) {
      const dt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
      const monthStr = dt.toISOString().slice(0, 7);
      const b = monthlyLookup.get(monthStr) || { attempts: 0, correct: 0 };
      monthlyActivity.push({
        month: monthStr,
        attempts: b.attempts,
        correct: b.correct,
        incorrect: b.attempts - b.correct,
        accuracyPct: b.attempts > 0 ? Math.round((b.correct / b.attempts) * 100) : 0,
      });
    }

    const userRows = this.conn
      .prepare(
        `SELECT
           COALESCE(NULLIF(user_id, ''), COALESCE(NULLIF(user_name, ''), 'student-guest')) AS user_id,
           MAX(COALESCE(NULLIF(user_name, ''), 'Student Learner')) AS user_name,
           MAX(user_email) AS user_email,
           COUNT(*) AS attempts,
           COALESCE(SUM(correct), 0) AS correct,
           MAX(timestamp) AS last_attempt_at
         FROM responses ${whereSql}
         GROUP BY COALESCE(NULLIF(user_id, ''), COALESCE(NULLIF(user_name, ''), 'student-guest'))
         ORDER BY last_attempt_at DESC
         LIMIT 25`
      )
      .all(...params) as Array<{
      user_id: string;
      user_name: string;
      user_email: string | null;
      attempts: number;
      correct: number;
      last_attempt_at: string;
    }>;

    const toBucket = (
      key: string,
      b: { attempts: number; correct: number }
    ): ResponseAnalyticsBucket => ({
      key,
      attempts: b.attempts,
      correct: b.correct,
      incorrect: b.attempts - b.correct,
      accuracyPct: b.attempts > 0 ? Math.round((b.correct / b.attempts) * 100) : 0,
    });

    const incorrectAttempts = totalAttempts - correctAttempts;
    return {
      totalAttempts,
      correctAttempts,
      incorrectAttempts,
      overallAccuracyPct:
        totalAttempts > 0 ? Math.round((correctAttempts / totalAttempts) * 100) : 0,
      byYear: Array.from(yearMap.entries())
        .filter(([, b], idx) => idx < 5 || b.attempts > 0)
        .map(([yr, b]) => toBucket(yr, b)),
      bySubject: Array.from(subjMap.entries())
        .map(([k, v]) => toBucket(k, v))
        .sort((a, b) => b.attempts - a.attempts),
      byTopic: topicRows.map((r) =>
        toBucket(r.k, { attempts: Number(r.attempts || 0), correct: Number(r.correct || 0) })
      ),
      byDifficulty: Array.from(diffMap.entries())
        .filter(([k, b]) => ['Easy', 'Moderate', 'Difficult'].includes(k) || b.attempts > 0)
        .map(([d, b]) => toBucket(d, b)),
      dailyActivity,
      monthlyActivity,
      recentUsers: userRows.map((u) => {
        const attempts = Number(u.attempts || 0);
        const correct = Number(u.correct || 0);
        return {
          userId: u.user_id,
          userName: u.user_name,
          userEmail: u.user_email ?? undefined,
          attempts,
          correct,
          incorrect: attempts - correct,
          accuracyPct: attempts > 0 ? Math.round((correct / attempts) * 100) : 0,
          lastAttemptAt: u.last_attempt_at,
        };
      }),
    };
  }

  public recordMcqResponse(input: {
    mcqId: string;
    selectedIndex: number;
    correct?: boolean;
    mode?: 'practice' | 'exam';
    userId?: string;
    userName?: string;
    userEmail?: string;
  }): { record: McqResponseRecord; analytics: ResponseAnalyticsSummary } | null {
    const mcq = this.getMcqById(input.mcqId);
    if (!mcq) return null;

    const maxIdx = Math.max(0, (mcq.options?.length || 4) - 1);
    const sel = Math.min(Math.max(0, Math.floor(Number(input.selectedIndex) || 0)), maxIdx);
    const correct = mcq.correctIndex === sel;
    const normSubj = isMbbsYearKey(mcq.academicLevel)
      ? normalizeMbbsSubjectForYear(mcq.academicLevel, mcq.subject, mcq.specialty)
      : mcq.subject || mcq.specialty || 'General Medicine';

    const record: McqResponseRecord = {
      id: `RSP-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
      mcqId: mcq.id,
      academicLevel: mcq.academicLevel,
      subject: normSubj,
      topic: mcq.topic,
      difficulty: mcq.difficulty || difficultyFromLevel(mcq.difficultyLevel),
      selectedIndex: sel,
      correct,
      mode: input.mode === 'exam' ? 'exam' : 'practice',
      userId: input.userId ? String(input.userId).slice(0, 80) : 'student-guest',
      userName: input.userName ? String(input.userName).slice(0, 80) : 'Student Learner',
      userEmail: input.userEmail ? String(input.userEmail).slice(0, 120) : undefined,
      timestamp: new Date().toISOString(),
    };

    this.conn
      .prepare(`
        INSERT INTO responses (
          id, mcq_id, academic_level, subject, topic, difficulty,
          selected_index, correct, mode, user_id, user_name, user_email, timestamp
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        record.id,
        record.mcqId,
        record.academicLevel,
        record.subject,
        record.topic,
        record.difficulty,
        sel,
        correct ? 1 : 0,
        record.mode || 'practice',
        record.userId || 'student-guest',
        record.userName || 'Student Learner',
        record.userEmail ?? null,
        record.timestamp
      );

    this.save();

    return {
      record,
      analytics: this.getResponseAnalytics(),
    };
  }

  public getStats(): BankStatsResponse {
    if (this.statsCache && Date.now() - this.statsCache.ts < 120_000) {
      return this.statsCache.data;
    }
    const aggRows = this.conn
      .prepare(`
        SELECT
          bank_source,
          status,
          collection,
          academic_level,
          specialty,
          subject,
          difficulty,
          COUNT(*) AS cnt
        FROM mcqs
        GROUP BY bank_source, status, collection, academic_level, specialty, subject, difficulty
      `)
      .all() as Array<{
      bank_source: string;
      status: QuestionWorkflowStatus;
      collection: string;
      academic_level: string;
      specialty: string;
      subject: string;
      difficulty: string;
      cnt: number;
    }>;

    const olStatusRows = this.conn
      .prepare(
        'SELECT bank_source, status, COUNT(*) AS cnt FROM one_liners GROUP BY bank_source, status'
      )
      .all() as Array<{ bank_source: string; status: QuestionWorkflowStatus; cnt: number }>;

    const summarizeStatus = (
      rows: Array<{ bank_source: string; status: QuestionWorkflowStatus; cnt: number }>
    ) => {
      let generated = 0;
      let reviewed = 0;
      let approved = 0;
      let published = 0;
      let rejected = 0;
      let sampleExcluded = 0;
      for (const r of rows) {
        if (r.bank_source === 'sample') {
          sampleExcluded += r.cnt;
          continue;
        }
        if (r.status === 'generated') generated += r.cnt;
        else if (r.status === 'reviewed') reviewed += r.cnt;
        else if (r.status === 'approved') approved += r.cnt;
        else if (r.status === 'published') published += r.cnt;
        else if (r.status === 'rejected') rejected += r.cnt;
      }
      return {
        total: generated + reviewed + approved + published,
        generated,
        reviewed,
        approved,
        published,
        rejected,
        pendingReview: generated + reviewed + approved,
        sampleExcluded,
      };
    };

    const mcqCounts = summarizeStatus(aggRows);
    const olCounts = summarizeStatus(olStatusRows);

    const mcqColMap = new Map<string, number>();
    const byAcademicLevel: Record<string, { mcqs: number; oneLiners: number }> = {};
    const bySpecialty: Record<string, { mcqs: number; oneLiners: number }> = {};
    const bySubject: Record<string, { mcqs: number; oneLiners: number }> = {};
    const byDifficulty: Record<string, number> = {};

    for (const r of aggRows) {
      if (r.bank_source === 'sample' || r.status === 'rejected') continue;
      mcqColMap.set(r.collection, (mcqColMap.get(r.collection) || 0) + r.cnt);
      if (!byAcademicLevel[r.academic_level]) {
        byAcademicLevel[r.academic_level] = { mcqs: 0, oneLiners: 0 };
      }
      byAcademicLevel[r.academic_level].mcqs += r.cnt;

      if (!bySpecialty[r.specialty]) {
        bySpecialty[r.specialty] = { mcqs: 0, oneLiners: 0 };
      }
      bySpecialty[r.specialty].mcqs += r.cnt;

      if (!bySubject[r.subject]) {
        bySubject[r.subject] = { mcqs: 0, oneLiners: 0 };
      }
      bySubject[r.subject].mcqs += r.cnt;

      byDifficulty[r.difficulty] = (byDifficulty[r.difficulty] || 0) + r.cnt;
    }

    const olColRows = this.conn
      .prepare(
        "SELECT collection, COUNT(*) AS cnt FROM one_liners WHERE bank_source != 'sample' AND status != 'rejected' GROUP BY collection"
      )
      .all() as Array<{ collection: string; cnt: number }>;

    const olColMap = new Map(olColRows.map((r) => [r.collection, r.cnt]));
    const byCollection: Record<string, { actual: number; target: number; type: 'mcq' | 'oneliner' }> =
      {};
    for (const c of Q_COLLECTIONS) {
      byCollection[c.id] = {
        actual: c.type === 'mcq' ? mcqColMap.get(c.id) || 0 : olColMap.get(c.id) || 0,
        target: c.target,
        type: c.type,
      };
    }

    const olLvlRows = this.conn
      .prepare(
        "SELECT academic_level, COUNT(*) AS cnt FROM one_liners WHERE bank_source != 'sample' AND status != 'rejected' GROUP BY academic_level"
      )
      .all() as Array<{ academic_level: string; cnt: number }>;
    for (const r of olLvlRows) {
      if (!byAcademicLevel[r.academic_level]) {
        byAcademicLevel[r.academic_level] = { mcqs: 0, oneLiners: 0 };
      }
      byAcademicLevel[r.academic_level].oneLiners = r.cnt;
    }

    const olSpRows = this.conn
      .prepare(
        "SELECT specialty, COUNT(*) AS cnt FROM one_liners WHERE bank_source != 'sample' AND status != 'rejected' GROUP BY specialty"
      )
      .all() as Array<{ specialty: string; cnt: number }>;
    for (const r of olSpRows) {
      if (!bySpecialty[r.specialty]) bySpecialty[r.specialty] = { mcqs: 0, oneLiners: 0 };
      bySpecialty[r.specialty].oneLiners = r.cnt;
    }

    const olSubjRows = this.conn
      .prepare(
        "SELECT subject, COUNT(*) AS cnt FROM one_liners WHERE bank_source != 'sample' AND status != 'rejected' GROUP BY subject"
      )
      .all() as Array<{ subject: string; cnt: number }>;
    for (const r of olSubjRows) {
      if (!bySubject[r.subject]) bySubject[r.subject] = { mcqs: 0, oneLiners: 0 };
      bySubject[r.subject].oneLiners = r.cnt;
    }

    const byTopic: Record<string, { mcqs: number; oneLiners: number }> = {};
    const topMcqTopics = this.conn
      .prepare(
        "SELECT topic, COUNT(*) AS cnt FROM mcqs WHERE bank_source != 'sample' AND status != 'rejected' GROUP BY topic ORDER BY cnt DESC LIMIT 150"
      )
      .all() as Array<{ topic: string; cnt: number }>;
    for (const r of topMcqTopics) {
      byTopic[r.topic] = { mcqs: r.cnt, oneLiners: 0 };
    }
    const topOlTopics = this.conn
      .prepare(
        "SELECT topic, COUNT(*) AS cnt FROM one_liners WHERE bank_source != 'sample' AND status != 'rejected' GROUP BY topic ORDER BY cnt DESC LIMIT 150"
      )
      .all() as Array<{ topic: string; cnt: number }>;
    for (const r of topOlTopics) {
      if (!byTopic[r.topic]) byTopic[r.topic] = { mcqs: 0, oneLiners: 0 };
      byTopic[r.topic].oneLiners = r.cnt;
    }

    // First Year MBBS Stats via SQL
    const fyBySubject: Record<string, FirstYearSubjectProgress> = {};
    for (const spec of FIRST_YEAR_MBBS_SUBJECTS) {
      fyBySubject[spec.subject] = {
        subject: spec.subject,
        parentGroup: spec.parentGroup,
        target: spec.target,
        generated: 0,
        pendingReview: 0,
        approved: 0,
        published: 0,
        rejected: 0,
      };
    }
    const fyDiffMap: Record<number, FirstYearDifficultyProgress> = {};
    for (const d of FIRST_YEAR_DIFFICULTY_PLAN) {
      fyDiffMap[d.level] = {
        level: d.level,
        label: d.label,
        description: d.description,
        targetPct: d.targetPct,
        targetCount: d.targetCount,
        actual: 0,
        published: 0,
      };
    }

    const fyRows = this.conn
      .prepare(`
        SELECT subject, specialty, status, difficulty_level, COUNT(*) AS cnt
        FROM mcqs
        WHERE bank_source != 'sample' AND academic_level = '1st Year MBBS'
        GROUP BY subject, specialty, status, difficulty_level
      `)
      .all() as Array<{
      subject: string;
      specialty: string;
      status: QuestionWorkflowStatus;
      difficulty_level: number;
      cnt: number;
    }>;

    let fyGeneratedTotal = 0;
    let fyPendingReview = 0;
    let fyApproved = 0;
    let fyPublished = 0;
    let fyRejected = 0;

    for (const r of fyRows) {
      const normSubj = normalizeFirstYearSubject(r.subject, r.specialty);
      if (!fyBySubject[normSubj]) {
        fyBySubject[normSubj] = {
          subject: normSubj,
          parentGroup: 'Integrated',
          target: 0,
          generated: 0,
          pendingReview: 0,
          approved: 0,
          published: 0,
          rejected: 0,
        };
      }
      const bucket = fyBySubject[normSubj];
      const dBucket = fyDiffMap[r.difficulty_level] || fyDiffMap[2];
      if (r.status === 'rejected') {
        fyRejected += r.cnt;
        bucket.rejected += r.cnt;
        continue;
      }
      fyGeneratedTotal += r.cnt;
      bucket.generated += r.cnt;
      dBucket.actual += r.cnt;

      if (r.status === 'generated' || r.status === 'reviewed') {
        fyPendingReview += r.cnt;
        bucket.pendingReview += r.cnt;
      } else if (r.status === 'approved') {
        fyApproved += r.cnt;
        bucket.approved += r.cnt;
      } else if (r.status === 'published') {
        fyPublished += r.cnt;
        bucket.published += r.cnt;
        dBucket.published += r.cnt;
      }
    }

    const firstYearMbbs: FirstYearMbbsStats = {
      targetTotal: FIRST_YEAR_MBBS_TARGET_TOTAL,
      generatedTotal: fyGeneratedTotal,
      pendingReview: fyPendingReview,
      approved: fyApproved,
      published: fyPublished,
      rejected: fyRejected,
      duplicatesBlocked: this.metaCounters.firstYearDuplicatesBlocked,
      bySubject: fyBySubject,
      byDifficulty: Object.values(fyDiffMap).sort((a, b) => a.level - b.level),
    };

    const masterSections = MASTER_100K_SECTIONS.map((sec) => {
      const actual = sec.academicLevels.reduce(
        (sum, lvl) => sum + (byAcademicLevel[lvl]?.mcqs || 0),
        0
      );
      return {
        id: sec.id,
        label: sec.label,
        target: sec.target,
        actual,
        pct: Math.min(100, Number(((actual / sec.target) * 100).toFixed(3))),
        collection: sec.collection,
        defaultAcademicLevel: sec.defaultAcademicLevel,
      };
    });
    const masterActualTotal = masterSections.reduce((sum, s) => sum + s.actual, 0);

    const result: BankStatsResponse = {
      totalTargetMcqs: Q_COLLECTIONS.filter((c) => c.type === 'mcq').reduce((s, c) => s + c.target, 0),
      totalTargetOneLiners: Q_COLLECTIONS.filter((c) => c.type === 'oneliner').reduce(
        (s, c) => s + c.target,
        0
      ),
      mcqs: mcqCounts,
      oneLiners: olCounts,
      firstYearMbbs,
      mbbs10k: this.getMbbs10kStats(),
      responseAnalytics: this.getResponseAnalytics(),
      fcps1OneLiners: this.getFcps1OneLinerStats(),
      masterPlan: {
        targetTotal: MASTER_100K_TOTAL_TARGET,
        actualTotal: masterActualTotal,
        sections: masterSections,
      },
      expansion200k: this.getExpansion200kStats(),
      storageStats: this.getStorageStats(),
      importBatches: this.getImportBatches(20),
      autoGenState: this.getAutoGenState(),
      duplicatesBlocked: this.metaCounters.duplicatesBlocked,
      byCollection,
      byAcademicLevel,
      bySpecialty,
      bySubject,
      byDifficulty,
      byTopic,
      jobs: this.getAllJobs(),
      generationHistory: this.getGenerationHistory(40),
    };
    this.statsCache = { data: result, ts: Date.now() };
    return result;
  }

  public queryMbbsMcqs(params: QueryMbbsMcqsParams = {}): QueryMbbsMcqsResult {
    const clauses: string[] = [
      "bank_source != 'sample'",
      "status = 'published'",
      "academic_level IN ('1st Year MBBS', '2nd Year MBBS', '3rd Year MBBS', '4th Year MBBS', 'Final Year MBBS')",
    ];
    if (params.classificationStatus === 'unclassified') {
      clauses.push("classification_status = 'unclassified'");
    } else if (params.classificationStatus !== 'All') {
      clauses.push("classification_status != 'unclassified'");
    }
    const bindArgs: Array<string | number> = [];

    if (params.year && params.year !== 'All') {
      clauses.push('academic_level = ?');
      bindArgs.push(params.year);
    }

    const subjSpec =
      params.year && params.year !== 'All'
        ? MBBS_10K_YEAR_SPECS.find((y) => y.year === params.year)?.subjects.map((s) => s.subject) ||
          []
        : Array.from(
            new Set(MBBS_10K_YEAR_SPECS.flatMap((y) => y.subjects.map((s) => s.subject)))
          );

    if (params.subject && params.subject !== 'All') {
      const aliases = expandSubjectAliases(params.subject);
      const placeholders = aliases.map(() => '?').join(', ');
      clauses.push(
        `(LOWER(subject) IN (${placeholders}) OR LOWER(norm_mbbs_subject) IN (${placeholders}))`
      );
      const lowerAliases = aliases.map((a) => a.toLowerCase());
      bindArgs.push(...lowerAliases, ...lowerAliases);
    }

    if (params.chapter && params.chapter !== 'All') {
      clauses.push('LOWER(chapter) = ?');
      bindArgs.push(String(params.chapter).trim().toLowerCase());
    }

    // Topic counts computed after year+subject scoping
    const subjectWhereSql = clauses.join(' AND ');
    const topicRows = this.conn
      .prepare(
        `SELECT topic, COUNT(*) AS cnt FROM mcqs WHERE ${subjectWhereSql} GROUP BY topic ORDER BY cnt DESC, topic ASC`
      )
      .all(...bindArgs) as Array<{ topic: string; cnt: number }>;

    if (Array.isArray(params.ids) && params.ids.length > 0) {
      clauses.push(`id IN (${params.ids.map(() => '?').join(', ')})`);
      bindArgs.push(...params.ids);
    }
    if (Array.isArray(params.excludeIds) && params.excludeIds.length > 0) {
      const capped = params.excludeIds.slice(0, 500);
      clauses.push(`id NOT IN (${capped.map(() => '?').join(', ')})`);
      bindArgs.push(...capped);
    }
    if (params.topic && params.topic !== 'All') {
      clauses.push('topic = ?');
      bindArgs.push(params.topic);
    }
    if (params.difficulty && params.difficulty !== 'All') {
      clauses.push('difficulty = ?');
      bindArgs.push(params.difficulty);
    }
    if (params.difficultyLevel && params.difficultyLevel > 0) {
      clauses.push('difficulty_level = ?');
      bindArgs.push(Number(params.difficultyLevel));
    }
    const search = String(params.q || '').trim().toLowerCase();
    if (search) {
      clauses.push('search_text LIKE ?');
      bindArgs.push(`%${search}%`);
    }

    const whereSql = clauses.join(' AND ');
    const totalRow = this.conn
      .prepare(`SELECT COUNT(*) AS cnt FROM mcqs WHERE ${whereSql}`)
      .get(...bindArgs) as { cnt: number };

    const pageSize = Math.min(2500, Math.max(1, Number(params.pageSize) || 25));
    const total = Number(totalRow.cnt || 0);
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(totalPages, Math.max(1, Number(params.page) || 1));
    const offset = (page - 1) * pageSize;

    const orderSql = params.random ? 'ORDER BY RANDOM()' : 'ORDER BY rowid DESC';
    const itemRows = this.conn
      .prepare(`SELECT payload FROM mcqs WHERE ${whereSql} ${orderSql} LIMIT ? OFFSET ?`)
      .all(...bindArgs, pageSize, offset) as Array<{ payload: string }>;

    return {
      items: itemRows.map((r) => JSON.parse(r.payload) as McqItem),
      total,
      page,
      pageSize,
      totalPages,
      availableSubjects: subjSpec,
      availableTopics: topicRows.map((t) => t.topic).sort(),
      topicCounts: topicRows.map((t) => ({ topic: t.topic, count: t.cnt })),
    };
  }

  public queryFcps1OneLiners(params: QueryFcps1OneLinersParams = {}): QueryFcps1OneLinersResult {
    const clauses: string[] = [
      "bank_source != 'sample'",
      "status = 'published'",
      "(collection = 'FCPS1_OneLiners' OR academic_level = 'FCPS Part 1')",
    ];
    const bindArgs: Array<string | number> = [];

    if (params.subject && params.subject !== 'All') {
      const canonical = normalizeFcps1OneLinerSubject(params.subject);
      clauses.push('(norm_fcps_subject = ? OR subject = ?)');
      bindArgs.push(canonical, params.subject);
    }

    const topicRows = this.conn
      .prepare(
        `SELECT DISTINCT topic FROM one_liners WHERE ${clauses.join(' AND ')} ORDER BY topic ASC`
      )
      .all(...bindArgs) as Array<{ topic: string }>;

    if (Array.isArray(params.ids) && params.ids.length > 0) {
      clauses.push(`id IN (${params.ids.map(() => '?').join(', ')})`);
      bindArgs.push(...params.ids);
    }
    if (Array.isArray(params.excludeIds) && params.excludeIds.length > 0) {
      const capped = params.excludeIds.slice(0, 500);
      clauses.push(`id NOT IN (${capped.map(() => '?').join(', ')})`);
      bindArgs.push(...capped);
    }
    if (params.topic && params.topic !== 'All') {
      clauses.push('topic = ?');
      bindArgs.push(params.topic);
    }
    if (params.difficulty && params.difficulty !== 'All') {
      clauses.push('difficulty = ?');
      bindArgs.push(params.difficulty);
    }
    if (params.difficultyLevel && params.difficultyLevel > 0) {
      clauses.push('difficulty_level = ?');
      bindArgs.push(Number(params.difficultyLevel));
    }
    const search = String(params.q || '').trim().toLowerCase();
    if (search) {
      clauses.push('search_text LIKE ?');
      bindArgs.push(`%${search}%`);
    }

    const whereSql = clauses.join(' AND ');
    const totalRow = this.conn
      .prepare(`SELECT COUNT(*) AS cnt FROM one_liners WHERE ${whereSql}`)
      .get(...bindArgs) as { cnt: number };

    const pageSize = Math.min(2500, Math.max(1, Number(params.pageSize) || 25));
    const total = Number(totalRow.cnt || 0);
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(totalPages, Math.max(1, Number(params.page) || 1));
    const offset = (page - 1) * pageSize;

    const orderSql = params.random ? 'ORDER BY RANDOM()' : 'ORDER BY rowid DESC';
    const itemRows = this.conn
      .prepare(`SELECT payload FROM one_liners WHERE ${whereSql} ${orderSql} LIMIT ? OFFSET ?`)
      .all(...bindArgs, pageSize, offset) as Array<{ payload: string }>;

    return {
      items: itemRows.map((r) => JSON.parse(r.payload) as OneLinerItem),
      total,
      page,
      pageSize,
      totalPages,
      availableTopics: topicRows.map((t) => t.topic),
    };
  }

  public sampleFcps1OneLinerChallenge(params: {
    count?: number;
    subject?: string;
    difficulty?: string;
    difficultyLevel?: number;
    wrongIds?: string[];
    excludeIds?: string[];
    idsOnly?: string[];
  }): { items: OneLinerItem[]; totalAvailable: number } {
    const requestedCount = Math.min(200, Math.max(1, Number(params.count) || 50));
    const clauses: string[] = [
      "bank_source != 'sample'",
      "status = 'published'",
      "(collection = 'FCPS1_OneLiners' OR academic_level = 'FCPS Part 1')",
    ];
    const bindArgs: Array<string | number> = [];

    if (Array.isArray(params.idsOnly) && params.idsOnly.length > 0) {
      clauses.push(`id IN (${params.idsOnly.map(() => '?').join(', ')})`);
      bindArgs.push(...params.idsOnly);
    }
    if (Array.isArray(params.excludeIds) && params.excludeIds.length > 0) {
      const capped = params.excludeIds.slice(0, 500);
      clauses.push(`id NOT IN (${capped.map(() => '?').join(', ')})`);
      bindArgs.push(...capped);
    }
    if (params.subject && params.subject !== 'All') {
      const canonical = normalizeFcps1OneLinerSubject(params.subject);
      clauses.push('(norm_fcps_subject = ? OR subject = ?)');
      bindArgs.push(canonical, params.subject);
    }
    if (params.difficulty && params.difficulty !== 'All') {
      clauses.push('difficulty = ?');
      bindArgs.push(params.difficulty);
    }
    if (params.difficultyLevel && params.difficultyLevel > 0) {
      clauses.push('difficulty_level = ?');
      bindArgs.push(Number(params.difficultyLevel));
    }

    const whereSql = clauses.join(' AND ');
    const totalRow = this.conn
      .prepare(`SELECT COUNT(*) AS cnt FROM one_liners WHERE ${whereSql}`)
      .get(...bindArgs) as { cnt: number };
    const totalAvailable = Number(totalRow.cnt || 0);

    let items: OneLinerItem[] = [];
    if (Array.isArray(params.wrongIds) && params.wrongIds.length > 0) {
      const wrongPlaceholders = params.wrongIds.slice(0, 300).map(() => '?').join(', ');
      const wrongRows = this.conn
        .prepare(
          `SELECT payload FROM one_liners WHERE ${whereSql} AND id IN (${wrongPlaceholders}) ORDER BY RANDOM() LIMIT ?`
        )
        .all(...bindArgs, ...params.wrongIds.slice(0, 300), requestedCount) as Array<{
        payload: string;
      }>;
      items = wrongRows.map((r) => JSON.parse(r.payload) as OneLinerItem);

      if (items.length < requestedCount) {
        const rem = requestedCount - items.length;
        const otherRows = this.conn
          .prepare(
            `SELECT payload FROM one_liners WHERE ${whereSql} AND id NOT IN (${wrongPlaceholders}) ORDER BY RANDOM() LIMIT ?`
          )
          .all(...bindArgs, ...params.wrongIds.slice(0, 300), rem) as Array<{
          payload: string;
        }>;
        items.push(...otherRows.map((r) => JSON.parse(r.payload) as OneLinerItem));
      }
    } else {
      const rows = this.conn
        .prepare(`SELECT payload FROM one_liners WHERE ${whereSql} ORDER BY RANDOM() LIMIT ?`)
        .all(...bindArgs, requestedCount) as Array<{ payload: string }>;
      items = rows.map((r) => JSON.parse(r.payload) as OneLinerItem);
    }

    return { items, totalAvailable };
  }

  private buildMcqWhereClause(params: QueryBankParams, includeSample: boolean): {
    whereSql: string;
    bindArgs: Array<string | number>;
  } {
    const clauses: string[] = [];
    const bindArgs: Array<string | number> = [];

    if (!includeSample) {
      clauses.push("bank_source != 'sample'");
    }
    if (params.classificationStatus === 'unclassified') {
      clauses.push("classification_status = 'unclassified'");
    } else if (params.classificationStatus !== 'All') {
      clauses.push("classification_status != 'unclassified'");
    }
    if (params.course && params.course !== 'All') {
      clauses.push('course = ?');
      bindArgs.push(params.course);
    }
    if (params.collection && params.collection !== 'All') {
      clauses.push('collection = ?');
      bindArgs.push(params.collection);
    }
    if (params.academicLevel && params.academicLevel !== 'All') {
      clauses.push('academic_level = ?');
      bindArgs.push(params.academicLevel);
    }
    if (params.specialty && params.specialty !== 'All') {
      const aliases = expandSubjectAliases(params.specialty);
      const placeholders = aliases.map(() => '?').join(', ');
      clauses.push(
        `(LOWER(specialty) IN (${placeholders}) OR LOWER(subject) IN (${placeholders}) OR LOWER(norm_mbbs_subject) IN (${placeholders}))`
      );
      const lowerAliases = aliases.map((a) => a.toLowerCase());
      bindArgs.push(...lowerAliases, ...lowerAliases, ...lowerAliases);
    }
    if (params.subject && params.subject !== 'All') {
      const aliases = expandSubjectAliases(params.subject);
      const placeholders = aliases.map(() => '?').join(', ');
      clauses.push(
        `(LOWER(subject) IN (${placeholders}) OR LOWER(norm_mbbs_subject) IN (${placeholders}))`
      );
      const lowerAliases = aliases.map((a) => a.toLowerCase());
      bindArgs.push(...lowerAliases, ...lowerAliases);
    }
    if (params.chapter && params.chapter !== 'All') {
      clauses.push('LOWER(chapter) = ?');
      bindArgs.push(String(params.chapter).trim().toLowerCase());
    }
    if (params.topic && params.topic !== 'All') {
      clauses.push('topic = ?');
      bindArgs.push(params.topic);
    }
    if (params.difficulty && params.difficulty !== 'All') {
      clauses.push('difficulty = ?');
      bindArgs.push(params.difficulty);
    }
    if (params.difficultyLevel && params.difficultyLevel > 0) {
      clauses.push('difficulty_level = ?');
      bindArgs.push(Number(params.difficultyLevel));
    }
    if (params.status && params.status !== 'All') {
      clauses.push('status = ?');
      bindArgs.push(params.status);
    }
    if (params.accessTier && params.accessTier !== 'All') {
      clauses.push('access_tier = ?');
      bindArgs.push(params.accessTier);
    }
    if (params.bankBatch && params.bankBatch !== 'All') {
      clauses.push('bank_batch = ?');
      bindArgs.push(params.bankBatch);
    }
    if (params.optionsCount && (params.optionsCount === 4 || params.optionsCount === 5)) {
      clauses.push('options_count = ?');
      bindArgs.push(Number(params.optionsCount));
    }
    if (Array.isArray(params.ids) && params.ids.length > 0) {
      const capped = params.ids.slice(0, 1000);
      clauses.push(`id IN (${capped.map(() => '?').join(', ')})`);
      bindArgs.push(...capped);
    }
    if (Array.isArray(params.excludeIds) && params.excludeIds.length > 0) {
      const capped = params.excludeIds.slice(0, 500);
      clauses.push(`id NOT IN (${capped.map(() => '?').join(', ')})`);
      bindArgs.push(...capped);
    }
    const search = String(params.q || '').trim().toLowerCase();
    if (search) {
      clauses.push('search_text LIKE ?');
      bindArgs.push(`%${search}%`);
    }

    return {
      whereSql: clauses.length > 0 ? clauses.join(' AND ') : '1=1',
      bindArgs,
    };
  }

  private buildOneLinerWhereClause(params: QueryBankParams, includeSample: boolean): {
    whereSql: string;
    bindArgs: Array<string | number>;
  } {
    const clauses: string[] = [];
    const bindArgs: Array<string | number> = [];

    if (!includeSample) {
      clauses.push("bank_source != 'sample'");
    }
    if (params.collection && params.collection !== 'All') {
      clauses.push('collection = ?');
      bindArgs.push(params.collection);
    }
    if (params.academicLevel && params.academicLevel !== 'All') {
      clauses.push('academic_level = ?');
      bindArgs.push(params.academicLevel);
    }
    if (params.specialty && params.specialty !== 'All') {
      const aliases = expandSubjectAliases(params.specialty);
      const placeholders = aliases.map(() => '?').join(', ');
      clauses.push(
        `(LOWER(specialty) IN (${placeholders}) OR LOWER(subject) IN (${placeholders}) OR LOWER(norm_fcps_subject) IN (${placeholders}))`
      );
      const lowerAliases = aliases.map((a) => a.toLowerCase());
      bindArgs.push(...lowerAliases, ...lowerAliases, ...lowerAliases);
    }
    if (params.subject && params.subject !== 'All') {
      const aliases = expandSubjectAliases(params.subject);
      const placeholders = aliases.map(() => '?').join(', ');
      clauses.push(
        `(LOWER(subject) IN (${placeholders}) OR LOWER(norm_fcps_subject) IN (${placeholders}) OR LOWER(specialty) IN (${placeholders}))`
      );
      const lowerAliases = aliases.map((a) => a.toLowerCase());
      bindArgs.push(...lowerAliases, ...lowerAliases, ...lowerAliases);
    }
    if (params.topic && params.topic !== 'All') {
      clauses.push('topic = ?');
      bindArgs.push(params.topic);
    }
    if (params.difficulty && params.difficulty !== 'All') {
      clauses.push('difficulty = ?');
      bindArgs.push(params.difficulty);
    }
    if (params.difficultyLevel && params.difficultyLevel > 0) {
      clauses.push('difficulty_level = ?');
      bindArgs.push(Number(params.difficultyLevel));
    }
    if (params.status && params.status !== 'All') {
      clauses.push('status = ?');
      bindArgs.push(params.status);
    }
    if (Array.isArray(params.ids) && params.ids.length > 0) {
      const capped = params.ids.slice(0, 1000);
      clauses.push(`id IN (${capped.map(() => '?').join(', ')})`);
      bindArgs.push(...capped);
    }
    const search = String(params.q || '').trim().toLowerCase();
    if (search) {
      clauses.push('search_text LIKE ?');
      bindArgs.push(`%${search}%`);
    }

    return {
      whereSql: clauses.length > 0 ? clauses.join(' AND ') : '1=1',
      bindArgs,
    };
  }

  public queryQuestions(params: QueryBankParams = {}): QueryBankResult {
    const type = params.type || 'all';
    const includeSample = Boolean(params.includeSample);
    const pageSize = Math.min(2500, Math.max(1, Number(params.pageSize) || 25));

    const mcqWhere =
      type === 'all' || type === 'mcq' ? this.buildMcqWhereClause(params, includeSample) : null;
    const olWhere =
      type === 'all' || type === 'oneliner'
        ? this.buildOneLinerWhereClause(params, includeSample)
        : null;

    const mcqTotal = mcqWhere
      ? Number(
          (
            this.conn
              .prepare(`SELECT COUNT(*) AS cnt FROM mcqs WHERE ${mcqWhere.whereSql}`)
              .get(...mcqWhere.bindArgs) as { cnt: number }
          ).cnt || 0
        )
      : 0;
    const olTotal = olWhere
      ? Number(
          (
            this.conn
              .prepare(`SELECT COUNT(*) AS cnt FROM one_liners WHERE ${olWhere.whereSql}`)
              .get(...olWhere.bindArgs) as { cnt: number }
          ).cnt || 0
        )
      : 0;

    const total = mcqTotal + olTotal;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(totalPages, Math.max(1, Number(params.page) || 1));
    const offset = (page - 1) * pageSize;

    const items: BankQuestionRow[] = [];
    const orderSql = params.random ? 'ORDER BY RANDOM()' : 'ORDER BY rowid DESC';

    if (mcqWhere && offset < mcqTotal) {
      const mcqLimit = Math.min(pageSize, mcqTotal - offset);
      const rows = this.conn
        .prepare(
          `SELECT payload FROM mcqs WHERE ${mcqWhere.whereSql} ${orderSql} LIMIT ? OFFSET ?`
        )
        .all(...mcqWhere.bindArgs, mcqLimit, offset) as Array<{ payload: string }>;
      for (const r of rows) {
        items.push({ itemType: 'mcq', item: JSON.parse(r.payload) as McqItem });
      }
    }

    if (olWhere && items.length < pageSize) {
      const olOffset = Math.max(0, offset - mcqTotal);
      const olLimit = pageSize - items.length;
      const rows = this.conn
        .prepare(
          `SELECT payload FROM one_liners WHERE ${olWhere.whereSql} ${orderSql} LIMIT ? OFFSET ?`
        )
        .all(...olWhere.bindArgs, olLimit, olOffset) as Array<{ payload: string }>;
      for (const r of rows) {
        items.push({ itemType: 'oneliner', item: JSON.parse(r.payload) as OneLinerItem });
      }
    }

    return {
      items,
      total,
      page,
      pageSize,
      totalPages,
    };
  }

  public sampleExamPaper(params: {
    academicLevel?: string;
    collection?: string;
    specialty?: string;
    subject?: string;
    topic?: string;
    difficulty?: string;
    difficultyLevel?: number;
    accessTier?: McqAccessTier | 'All';
    classificationStatus?: McqClassificationStatus | 'All';
    bankBatch?: McqBankBatch | 'All';
    optionsCount?: number;
    excludeIds?: string[];
    count?: number;
  }): McqItem[] {
    const { whereSql, bindArgs } = this.buildMcqWhereClause(
      {
        ...params,
        status: 'published',
        classificationStatus: params.classificationStatus || 'valid',
      },
      false
    );
    const limit = Math.min(500, Math.max(1, Number(params.count) || 10));
    const rows = this.conn
      .prepare(`SELECT payload FROM mcqs WHERE ${whereSql} ORDER BY RANDOM() LIMIT ?`)
      .all(...bindArgs, limit) as Array<{ payload: string }>;
    return rows.map((r) => JSON.parse(r.payload) as McqItem);
  }

  public addMcq(
    raw: Omit<McqItem, 'id'> & { id?: string },
    source: BankSource = raw.bankSource || 'curated'
  ): { added?: McqItem; duplicate: boolean; validationErrors?: string[] } {
    if (!raw.question || this.isDuplicateMcq(raw)) {
      this.metaCounters.duplicatesBlocked += 1;
      if (raw.academicLevel === '1st Year MBBS') {
        this.metaCounters.firstYearDuplicatesBlocked += 1;
      }
      if (isMbbsYearKey(raw.academicLevel)) {
        this.metaCounters.mbbsDuplicatesBlocked += 1;
      }
      this.save();
      return { duplicate: true };
    }

    const level = Math.min(
      4,
      Math.max(1, Number(raw.difficultyLevel) || levelFromDifficulty(raw.difficulty))
    );
    const candidateForValidation: Partial<McqItem> = {
      ...raw,
      specialty: raw.specialty || raw.subject || 'General Medicine',
      subject: raw.subject || raw.specialty || 'General Medicine',
      topic: raw.topic || 'Core Concept',
      difficultyLevel: level,
      difficulty:
        raw.difficulty ||
        (raw.bankBatch === 'expansion_100k' ? tierLabelFromLevel(level) : difficultyFromLevel(level)),
      reference: raw.reference || 'Standard Medical Reference',
    };

    if (source !== 'sample') {
      const validation = validateMcqRecord(candidateForValidation);
      if (!validation.valid) {
        return { duplicate: false, validationErrors: validation.errors };
      }
    }

    const idExists = raw.id ? Boolean(this.stmtCheckMcqId.get(raw.id)) : false;
    const id =
      raw.id && !idExists
        ? raw.id
        : `MCQ-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

    const item: McqItem = this.normalizeMcq({
      ...raw,
      id,
      difficultyLevel: level,
      difficulty: candidateForValidation.difficulty!,
      status: VALID_STATUSES.includes(raw.status) ? raw.status : 'published',
      bankSource: source,
      createdAt: raw.createdAt || new Date().toISOString(),
    });

    this.upsertMcqRow(this.stmtInsertMcq, item);
    this.pushRecentMcqStem(item);
    this.save();
    return { added: item, duplicate: false };
  }

  public addMcqBatch(
    items: Array<Omit<McqItem, 'id'> & { id?: string }>,
    source: BankSource = 'curated',
    options?: {
      requireLearningObjective?: boolean;
      skipNearDuplicateCheck?: boolean;
      requireFiveOptions?: boolean;
    }
  ): { inserted: McqItem[]; duplicates: number; invalid: number } {
    const inserted: McqItem[] = [];
    let duplicates = 0;
    let invalid = 0;

    const prevDup = this.metaCounters.duplicatesBlocked;
    const prevFyDup = this.metaCounters.firstYearDuplicatesBlocked;
    const prevMbbsDup = this.metaCounters.mbbsDuplicatesBlocked;
    const batchFpSet = new Set<string>();
    const batchIdSet = new Set<string>();

    this.conn.exec('BEGIN IMMEDIATE');
    try {
      for (let i = 0; i < items.length; i++) {
        const raw = items[i];
        if (
          !raw.question ||
          this.isDuplicateMcq(raw, {
            skipNearDuplicateCheck: options?.skipNearDuplicateCheck,
            batchFpSet,
          })
        ) {
          duplicates++;
          this.metaCounters.duplicatesBlocked += 1;
          if (raw.academicLevel === '1st Year MBBS') this.metaCounters.firstYearDuplicatesBlocked += 1;
          if (isMbbsYearKey(raw.academicLevel)) this.metaCounters.mbbsDuplicatesBlocked += 1;
          continue;
        }

        const level = Math.min(
          4,
          Math.max(1, Number(raw.difficultyLevel) || levelFromDifficulty(raw.difficulty))
        );
        const candidateForValidation: Partial<McqItem> = {
          ...raw,
          specialty: raw.specialty || raw.subject || 'General Medicine',
          subject: raw.subject || raw.specialty || 'General Medicine',
          topic: raw.topic || 'Core Concept',
          difficultyLevel: level,
          difficulty:
            raw.difficulty ||
            (raw.bankBatch === 'expansion_100k'
              ? tierLabelFromLevel(level)
              : difficultyFromLevel(level)),
          reference: raw.reference || 'Standard Medical Reference',
        };

        if (source !== 'sample') {
          const validation = validateMcqRecord(candidateForValidation, {
            requireLearningObjective:
              options?.requireLearningObjective ?? isMbbsYearKey(raw.academicLevel),
            requireFiveOptions: options?.requireFiveOptions,
          });
          if (!validation.valid) {
            invalid++;
            continue;
          }
        }

        const hasCustomId = Boolean(
          raw.id && !batchIdSet.has(raw.id) && !this.stmtCheckMcqId.get(raw.id)
        );
        const id = hasCustomId
          ? String(raw.id)
          : `MCQ-${Date.now().toString(36).toUpperCase()}-${i}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

        const item = this.normalizeMcq({
          ...raw,
          id,
          difficultyLevel: level,
          difficulty: candidateForValidation.difficulty!,
          status: VALID_STATUSES.includes(raw.status) ? raw.status : 'published',
          bankSource: source,
          createdAt: raw.createdAt || new Date().toISOString(),
        });

        const fp = stripDemographicNoise(item.question || '');
        if (fp) batchFpSet.add(fp);
        batchIdSet.add(item.id);
        this.upsertMcqRow(this.stmtInsertMcq, item);
        this.pushRecentMcqStem(item);
        inserted.push(item);
      }

      if (inserted.length > 0 || duplicates > 0) {
        this.save();
      }
      this.conn.exec('COMMIT');
    } catch (err) {
      try {
        this.conn.exec('ROLLBACK');
      } catch {
        // Ignore rollback if not in transaction
      }
      this.metaCounters.duplicatesBlocked = prevDup;
      this.metaCounters.firstYearDuplicatesBlocked = prevFyDup;
      this.metaCounters.mbbsDuplicatesBlocked = prevMbbsDup;
      this.recentMcqStemCache.clear();
      throw err;
    }

    return { inserted, duplicates, invalid };
  }

  public publishLegacyMbbsMcqs(): number {
    const rows = this.conn
      .prepare(`
        SELECT id, payload FROM mcqs
        WHERE bank_source != 'sample'
          AND status != 'rejected'
          AND academic_level IN ('1st Year MBBS', '2nd Year MBBS', '3rd Year MBBS', '4th Year MBBS', 'Final Year MBBS')
          AND (
            status != 'published'
            OR json_extract(payload, '$.learningObjective') IS NULL
            OR length(trim(json_extract(payload, '$.learningObjective'))) < 6
          )
      `)
      .all() as Array<{ id: string; payload: string }>;

    if (rows.length === 0) return 0;

    let changed = 0;
    this.conn.exec('BEGIN IMMEDIATE');
    try {
      const updStmt = this.conn.prepare(
        'UPDATE mcqs SET status = ?, search_text = ?, payload = ? WHERE id = ?'
      );
      for (const row of rows) {
        const m = JSON.parse(row.payload) as McqItem;
        const needsPublish = m.status !== 'published' && validateMcqRecord(m).valid;
        const needsObjective = !m.learningObjective || m.learningObjective.trim().length < 6;
        if (!needsPublish && !needsObjective) continue;

        changed++;
        const subj = normalizeMbbsSubjectForYear(m.academicLevel, m.subject, m.specialty);
        const next: McqItem = {
          ...m,
          status: needsPublish ? 'published' : m.status,
          learningObjective: needsObjective
            ? `Apply KMU ${m.academicLevel} ${subj} reasoning to evaluate and solve clinical problems on ${m.topic}.`
            : m.learningObjective,
        };
        updStmt.run(next.status, buildMcqSearchText(next), JSON.stringify(next), row.id);
      }
      if (changed > 0) {
        this.save();
      }
      this.conn.exec('COMMIT');
    } catch (err) {
      this.conn.exec('ROLLBACK');
      throw err;
    }
    return changed;
  }

  private insertOneLinerInTx(
    stmt: ReturnType<DatabaseSync['prepare']>,
    raw: Omit<OneLinerItem, 'id'> & { id?: string },
    source: BankSource,
    batchFpSet?: Set<string>,
    batchIdSet?: Set<string>
  ): { added?: OneLinerItem; duplicate: boolean; validationErrors?: string[] } {
    const isFcps1 = raw.collection === 'FCPS1_OneLiners' || raw.academicLevel === 'FCPS Part 1';
    const candidateText = raw.question ? `${raw.question} ${raw.answer || ''}` : raw.fact || '';

    if (!candidateText.trim() || this.isDuplicateOneLiner(raw, batchFpSet)) {
      this.metaCounters.duplicatesBlocked += 1;
      if (isFcps1) {
        this.metaCounters.fcps1OneLinerDuplicatesBlocked += 1;
      }
      return { duplicate: true };
    }

    const level = Math.min(
      4,
      Math.max(1, Number(raw.difficultyLevel) || levelFromDifficulty(raw.difficulty))
    );
    const canonicalSubject = isFcps1
      ? normalizeFcps1OneLinerSubject(raw.subject, raw.specialty, raw.topic)
      : raw.subject || raw.specialty || 'General Medicine';

    const fact =
      raw.fact && raw.fact.trim()
        ? raw.fact.trim()
        : raw.question && raw.answer
          ? `${raw.question.trim()} — ${raw.answer.trim()}`
          : candidateText.trim();

    if (isFcps1 && source !== 'sample') {
      const validation = validateFcps1OneLinerRecord({
        ...raw,
        subject: canonicalSubject,
        topic: raw.topic || 'High-Yield Pearl',
        fact,
        difficultyLevel: level,
        reference: raw.reference || 'Standard CPSP/MBBS Reference',
      });
      if (!validation.valid) {
        return { duplicate: false, validationErrors: validation.errors };
      }
    }

    const idExists = raw.id
      ? Boolean(batchIdSet?.has(raw.id) || this.stmtCheckOlId.get(raw.id))
      : false;
    let id = raw.id && !idExists ? raw.id : '';
    if (!id) {
      const prefix = isFcps1 ? 'FCPS1-OL' : 'OL';
      id = `${prefix}-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    }

    const item: OneLinerItem = this.normalizeOneLiner({
      ...raw,
      id,
      collection: isFcps1 ? 'FCPS1_OneLiners' : raw.collection || 'MBBS_OneLiners',
      academicLevel: isFcps1 ? 'FCPS Part 1' : raw.academicLevel || '1st Year MBBS',
      specialty: isFcps1 ? canonicalSubject : raw.specialty || canonicalSubject,
      subject: canonicalSubject,
      topic: raw.topic || 'High-Yield Pearl',
      fact,
      difficultyLevel: level,
      difficulty: difficultyLabelFromLevel(level),
      status: isFcps1 ? 'published' : VALID_STATUSES.includes(raw.status) ? raw.status : 'published',
      bankSource: source,
      createdAt: raw.createdAt || new Date().toISOString(),
    });

    const fp = oneLinerFingerprint(item);
    if (fp && batchFpSet) batchFpSet.add(fp);
    if (item.question && batchFpSet) {
      const qFp = stripDemographicNoise(item.question);
      if (qFp) batchFpSet.add(qFp);
    }
    if (batchIdSet) batchIdSet.add(item.id);

    this.upsertOneLinerRow(stmt, item);
    const cacheKey = `${item.academicLevel}::${isFcps1 ? canonicalSubject : item.subject}`.toLowerCase();
    const cached = this.recentOlStemCache.get(cacheKey);
    if (cached && cached.length < 350) {
      cached.push(item.question ? `${item.question} ${item.answer || ''}` : item.fact);
    }

    return { added: item, duplicate: false };
  }

  public addOneLiner(
    raw: Omit<OneLinerItem, 'id'> & { id?: string },
    source: BankSource = raw.bankSource || 'curated'
  ): { added?: OneLinerItem; duplicate: boolean; validationErrors?: string[] } {
    this.conn.exec('BEGIN IMMEDIATE');
    try {
      const res = this.insertOneLinerInTx(this.stmtInsertOl, raw, source);
      if (res.added || res.duplicate) {
        this.save();
      }
      this.conn.exec('COMMIT');
      return res;
    } catch (err) {
      this.conn.exec('ROLLBACK');
      throw err;
    }
  }

  public addOneLinerBatch(
    items: Array<Omit<OneLinerItem, 'id'> & { id?: string }>,
    source: BankSource = 'ai_generated'
  ): { inserted: OneLinerItem[]; duplicates: number; invalid: number } {
    const inserted: OneLinerItem[] = [];
    let duplicates = 0;
    let invalid = 0;
    const batchFpSet = new Set<string>();
    const batchIdSet = new Set<string>();

    this.conn.exec('BEGIN IMMEDIATE');
    try {
      for (const raw of items) {
        const res = this.insertOneLinerInTx(this.stmtInsertOl, raw, source, batchFpSet, batchIdSet);
        if (res.added) inserted.push(res.added);
        else if (res.duplicate) duplicates++;
        else invalid++;
      }
      if (inserted.length > 0 || duplicates > 0) {
        this.save();
      }
      this.conn.exec('COMMIT');
    } catch (err) {
      this.conn.exec('ROLLBACK');
      throw err;
    }
    return { inserted, duplicates, invalid };
  }

  public updateQuestion(
    id: string,
    patch: Partial<McqItem> & Partial<OneLinerItem>
  ): { updated: McqItem | OneLinerItem | null; itemType: 'mcq' | 'oneliner' | null } {
    const mcqRow = this.conn.prepare('SELECT payload FROM mcqs WHERE id = ? LIMIT 1').get(id) as
      | { payload: string }
      | undefined;
    if (mcqRow) {
      const existing = JSON.parse(mcqRow.payload) as McqItem;
      const merged = this.normalizeMcq({ ...existing, ...patch, id });
      const {
        course,
        chapter,
        accessTier,
        classificationStatus,
        normMbbsSubj,
        finalItem: next,
      } = this.classifyMcq(merged);
      const fp = stripDemographicNoise(next.question || '') || next.id;
      const optCount = Array.isArray(next.options) ? next.options.length : 4;

      this.conn
        .prepare(`
          UPDATE mcqs SET
            course = ?, collection = ?, academic_level = ?, specialty = ?, subject = ?,
            norm_mbbs_subject = ?, chapter = ?, topic = ?, category = ?, difficulty = ?,
            difficulty_level = ?, status = ?, access_tier = ?, classification_status = ?,
            bank_source = ?, bank_batch = ?,
            options_count = ?, question = ?, fingerprint = ?, search_text = ?, payload = ?
          WHERE id = ?
        `)
        .run(
          course,
          next.collection,
          next.academicLevel,
          next.specialty,
          next.subject,
          normMbbsSubj,
          chapter,
          next.topic,
          next.category || '',
          next.difficulty,
          next.difficultyLevel,
          next.status,
          accessTier,
          classificationStatus,
          next.bankSource || 'curated',
          next.bankBatch || (optCount === 5 ? 'expansion_100k' : 'base_100k'),
          optCount,
          next.question,
          fp,
          buildMcqSearchText(next),
          JSON.stringify(next),
          id
        );
      this.recentMcqStemCache.clear();
      this.save();
      return { updated: next, itemType: 'mcq' };
    }

    const olRow = this.conn
      .prepare('SELECT payload FROM one_liners WHERE id = ? LIMIT 1')
      .get(id) as { payload: string } | undefined;
    if (olRow) {
      const existing = JSON.parse(olRow.payload) as OneLinerItem;
      const next = this.normalizeOneLiner({ ...existing, ...patch, id });
      const fp = oneLinerFingerprint(next) || next.id;
      const qFp = next.question ? stripDemographicNoise(next.question) : '';
      const isFcps1 = next.collection === 'FCPS1_OneLiners' || next.academicLevel === 'FCPS Part 1';
      const normSubj = isFcps1
        ? normalizeFcps1OneLinerSubject(next.subject, next.specialty, next.topic)
        : next.subject || next.specialty || 'General Medicine';

      this.conn
        .prepare(`
          UPDATE one_liners SET
            collection = ?, academic_level = ?, specialty = ?, subject = ?,
            norm_fcps_subject = ?, topic = ?, difficulty = ?, difficulty_level = ?,
            status = ?, bank_source = ?, fingerprint = ?, q_fingerprint = ?,
            search_text = ?, payload = ?
          WHERE id = ?
        `)
        .run(
          next.collection,
          next.academicLevel,
          next.specialty || next.subject,
          next.subject,
          normSubj,
          next.topic,
          next.difficulty || difficultyLabelFromLevel(next.difficultyLevel),
          next.difficultyLevel,
          next.status,
          next.bankSource || 'curated',
          fp,
          qFp,
          buildOneLinerSearchText(next),
          JSON.stringify(next),
          id
        );
      this.recentOlStemCache.clear();
      this.save();
      return { updated: next, itemType: 'oneliner' };
    }

    return { updated: null, itemType: null };
  }

  public deleteQuestion(id: string): boolean {
    const r1 = this.conn.prepare('DELETE FROM mcqs WHERE id = ?').run(id);
    if (r1.changes > 0) {
      this.recentMcqStemCache.clear();
      this.save();
      return true;
    }
    const r2 = this.conn.prepare('DELETE FROM one_liners WHERE id = ?').run(id);
    if (r2.changes > 0) {
      this.recentOlStemCache.clear();
      this.save();
      return true;
    }
    return false;
  }

  public bulkUpdateStatus(
    status: QuestionWorkflowStatus,
    options: { ids?: string[]; fromStatus?: QuestionWorkflowStatus; type?: 'mcq' | 'oneliner' | 'all' }
  ): number {
    if (!VALID_STATUSES.includes(status)) return 0;
    let changed = 0;

    const updateTable = (table: 'mcqs' | 'one_liners') => {
      const clauses: string[] = ["bank_source != 'sample'", 'status != ?'];
      const args: Array<string> = [status];
      if (Array.isArray(options.ids) && options.ids.length > 0) {
        clauses.push(`id IN (${options.ids.map(() => '?').join(', ')})`);
        args.push(...options.ids);
      }
      if (options.fromStatus) {
        clauses.push('status = ?');
        args.push(options.fromStatus);
      }
      const rows = this.conn
        .prepare(`SELECT id, payload FROM ${table} WHERE ${clauses.join(' AND ')}`)
        .all(...args) as Array<{ id: string; payload: string }>;
      const upd = this.conn.prepare(`UPDATE ${table} SET status = ?, payload = ? WHERE id = ?`);
      for (const r of rows) {
        const parsed = JSON.parse(r.payload) as McqItem | OneLinerItem;
        parsed.status = status;
        upd.run(status, JSON.stringify(parsed), r.id);
        changed++;
      }
    };

    this.conn.exec('BEGIN IMMEDIATE');
    try {
      if (!options.type || options.type === 'all' || options.type === 'mcq') {
        updateTable('mcqs');
      }
      if (!options.type || options.type === 'all' || options.type === 'oneliner') {
        updateTable('one_liners');
      }
      if (changed > 0) this.save();
      this.conn.exec('COMMIT');
    } catch (err) {
      this.conn.exec('ROLLBACK');
      throw err;
    }

    return changed;
  }

  public bulkImportMcqs(
    items: Array<Partial<McqItem>>,
    options?: { source?: string; batchSize?: number; maxRetries?: number }
  ): {
    imported: number;
    blocked: number;
    invalid: number;
    batchesProcessed: number;
    retriesUsed: number;
    errors: string[];
  } {
    const batchSize = Math.min(1000, Math.max(50, Number(options?.batchSize) || 250));
    const maxRetries = Math.max(0, Number(options?.maxRetries ?? 2));
    const errors: string[] = [];
    let imported = 0;
    let blocked = 0;
    let invalid = 0;
    let batchesProcessed = 0;
    let retriesUsed = 0;

    const prepared: Array<Omit<McqItem, 'id'> & { id?: string }> = [];
    for (let idx = 0; idx < items.length; idx++) {
      const raw = items[idx];
      const opts = Array.isArray(raw.options) ? raw.options.map((x) => String(x).trim()).filter(Boolean) : [];
      if (!raw.question || opts.length < 4 || opts.length > 5) {
        invalid++;
        if (errors.length < 15) {
          errors.push(`Row ${idx + 1}: Question stem and 4 or 5 distinct options are required.`);
        }
        continue;
      }

      const level = Math.min(
        4,
        Math.max(1, Number(raw.difficultyLevel) || levelFromDifficulty(raw.difficulty))
      );
      const isFive = opts.length === 5 || raw.bankBatch === 'expansion_100k';
      const correctIdx = Math.min(Math.max(0, Number(raw.correctIndex) || 0), opts.length - 1);
      const incExp =
        Array.isArray(raw.incorrectExplanations) && raw.incorrectExplanations.length === opts.length
          ? raw.incorrectExplanations.map(String)
          : opts.map((_, oIdx) =>
              oIdx === correctIdx
                ? 'Correct answer matching clinical and diagnostic criteria.'
                : 'Incorrect distractor excluded by clinical findings in the stem.'
            );

      const lvlStr = String(raw.academicLevel || '4th Year MBBS');
      const inferredCollection: McqItem['collection'] =
        lvlStr === 'House Officer / Internship'
          ? 'House_Officer_MCQs'
          : lvlStr === 'FCPS Part 1'
          ? 'FCPS1_MCQs'
          : lvlStr === 'FCPS Part 2'
          ? 'FCPS2_MCQs'
          : lvlStr === 'Postgraduate Surgery'
          ? 'Postgraduate_Surgery_MCQs'
          : lvlStr === 'Postgraduate Medicine'
          ? 'Postgraduate_Medicine_MCQs'
          : lvlStr === 'Allied Specialties'
          ? 'Allied_Specialties'
          : 'MBBS_MCQs';

      const candidate: Omit<McqItem, 'id'> & { id?: string } = {
        id:
          raw.id ||
          `MCQ-IMP-${Date.now().toString(36).toUpperCase()}-${idx}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
        collection: raw.collection || inferredCollection,
        academicLevel: lvlStr,
        specialty: raw.specialty || raw.subject || 'General Medicine',
        subject: raw.subject || raw.specialty || 'General Medicine',
        topic: raw.topic || 'Imported Concept',
        subtopic: raw.subtopic,
        questionType: raw.questionType || 'Clinical Scenario',
        category: raw.category || `${raw.academicLevel || 'Medical'} Examination`,
        difficulty: raw.difficulty || (isFive ? tierLabelFromLevel(level) : difficultyFromLevel(level)),
        difficultyLevel: level,
        status: 'published',
        bankSource: 'imported',
        bankBatch: isFive ? 'expansion_100k' : 'base_100k',
        imageFindings: raw.imageFindings,
        question: String(raw.question).trim(),
        options: opts,
        correctIndex: correctIdx,
        explanation: String(raw.explanation || 'Verified clinical explanation matching standard guidelines.').trim(),
        incorrectExplanations: incExp,
        learningObjective:
          String(raw.learningObjective || '').trim() ||
          `Apply ${raw.subject || raw.specialty || 'medical'} diagnostic and management principles to ${raw.topic || 'clinical scenarios'}.`,
        pearl: raw.pearl || '',
        reference: String(raw.reference || 'Standard Medical Reference').replace(/\bp\.\s*\d+|\bpage\s*\d+/gi, ''),
        createdAt: new Date().toISOString(),
      };

      const v = validateMcqRecord(candidate, {
        requireLearningObjective: isFive || isMbbsYearKey(candidate.academicLevel),
        requireFiveOptions: isFive,
      });
      if (!v.valid) {
        invalid++;
        if (errors.length < 15) {
          errors.push(`Row ${idx + 1}: ${v.errors.join(' ')}`);
        }
        continue;
      }

      prepared.push(candidate);
    }

    for (let offset = 0; offset < prepared.length; offset += batchSize) {
      const slice = prepared.slice(offset, offset + batchSize);
      let attempt = 0;
      let done = false;
      let lastErr: Error | null = null;

      while (!done && attempt <= maxRetries) {
        try {
          const res = this.addMcqBatch(slice, 'imported', {
            requireLearningObjective: false,
            skipNearDuplicateCheck: false,
          });
          imported += res.inserted.length;
          blocked += res.duplicates;
          invalid += res.invalid;
          batchesProcessed++;
          done = true;
        } catch (err) {
          lastErr = err instanceof Error ? err : new Error(String(err));
          attempt++;
          if (attempt <= maxRetries) retriesUsed++;
        }
      }

      if (!done && lastErr) {
        this.recordImportBatch({
          source: options?.source || 'bulk_import',
          requested: items.length,
          inserted: imported,
          duplicates: blocked,
          invalid,
          retries: retriesUsed,
          status: 'failed',
          error: lastErr.message,
        });
        throw lastErr;
      }
    }

    this.recordImportBatch({
      source: options?.source || 'bulk_import',
      requested: items.length,
      inserted: imported,
      duplicates: blocked,
      invalid,
      retries: retriesUsed,
      status: invalid > 0 || errors.length > 0 ? 'partial' : 'completed',
    });

    if (imported > 0) {
      this.checkpoint();
    }

    return {
      imported,
      blocked,
      invalid,
      batchesProcessed,
      retriesUsed,
      errors,
    };
  }

  public reportMcq(mcqId: string, reason: string): void {
    this.conn
      .prepare('INSERT INTO reported_mcqs (mcq_id, reason, timestamp) VALUES (?, ?, ?)')
      .run(mcqId, reason || 'Flagged by learner for review', new Date().toISOString());
    this.save();
  }

  public getJob(jobId: string): GenerationJob | undefined {
    const row = this.conn.prepare('SELECT payload FROM jobs WHERE id = ? LIMIT 1').get(jobId) as
      | { payload: string }
      | undefined;
    return row ? (JSON.parse(row.payload) as GenerationJob) : undefined;
  }

  public createJob(
    input: Omit<
      GenerationJob,
      'id' | 'generatedCount' | 'duplicatesBlocked' | 'status' | 'createdAt' | 'updatedAt'
    >
  ): GenerationJob {
    const now = new Date().toISOString();
    const job: GenerationJob = {
      ...input,
      id: `JOB-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
      generatedCount: 0,
      duplicatesBlocked: 0,
      status: 'running',
      createdAt: now,
      updatedAt: now,
    };
    this.conn
      .prepare('INSERT INTO jobs (id, status, created_at, payload) VALUES (?, ?, ?, ?)')
      .run(job.id, job.status, job.createdAt, JSON.stringify(job));
    this.save();
    return job;
  }

  public updateJob(jobId: string, patch: Partial<GenerationJob>): GenerationJob | undefined {
    const existing = this.getJob(jobId);
    if (!existing) return undefined;
    const next: GenerationJob = {
      ...existing,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    this.conn
      .prepare('UPDATE jobs SET status = ?, payload = ? WHERE id = ?')
      .run(next.status, JSON.stringify(next), jobId);
    this.save();
    return next;
  }

  public recordJobHistory(job: GenerationJob): void {
    const rec: GenerationHistoryRecord = {
      timestamp: new Date().toISOString(),
      jobId: job.id,
      collection: job.collection,
      type: job.type,
      requested: job.requestedCount,
      generated: job.generatedCount,
      duplicatesBlocked: job.duplicatesBlocked,
      status: job.status,
    };
    this.conn
      .prepare('INSERT INTO generation_history (payload) VALUES (?)')
      .run(JSON.stringify(rec));
    this.save();
  }

  public getAutoGenState(): AutoGenState {
    return { ...this.autoGenState, targetTotal: MASTER_100K_TOTAL_TARGET };
  }

  public updateAutoGenState(patch: Partial<AutoGenState>): AutoGenState {
    this.autoGenState = {
      ...this.autoGenState,
      ...patch,
      targetTotal: MASTER_100K_TOTAL_TARGET,
    };
    this.save();
    return { ...this.autoGenState };
  }

  public getMbbsAutoGenState(): AutoGenState {
    return { ...this.mbbsAutoGenState, targetTotal: MBBS_10K_TARGET_TOTAL };
  }

  public updateMbbsAutoGenState(patch: Partial<AutoGenState>): AutoGenState {
    this.mbbsAutoGenState = {
      ...this.mbbsAutoGenState,
      ...patch,
      targetTotal: MBBS_10K_TARGET_TOTAL,
    };
    this.save();
    return { ...this.mbbsAutoGenState };
  }

  public getFcps1OneLinerAutoGenState(): AutoGenState {
    return { ...this.fcps1OneLinerAutoGenState, targetTotal: FCPS1_ONELINER_TARGET_TOTAL };
  }

  public updateFcps1OneLinerAutoGenState(patch: Partial<AutoGenState>): AutoGenState {
    this.fcps1OneLinerAutoGenState = {
      ...this.fcps1OneLinerAutoGenState,
      ...patch,
      targetTotal: FCPS1_ONELINER_TARGET_TOTAL,
    };
    this.save();
    return { ...this.fcps1OneLinerAutoGenState };
  }

  public getInterruptedJobs(): GenerationJob[] {
    const rows = this.conn
      .prepare("SELECT payload FROM jobs WHERE status = 'interrupted' ORDER BY created_at DESC")
      .all() as Array<{ payload: string }>;
    return rows
      .map((r) => JSON.parse(r.payload) as GenerationJob)
      .filter((j) => j.generatedCount < j.requestedCount);
  }

  public exportData(
    type: 'mcq' | 'oneliner',
    academicLevel?: string
  ): McqItem[] | OneLinerItem[] {
    if (type === 'oneliner') {
      if (academicLevel && academicLevel !== 'All') {
        const rows = this.conn
          .prepare(
            "SELECT payload FROM one_liners WHERE bank_source != 'sample' AND academic_level = ? ORDER BY rowid DESC"
          )
          .all(academicLevel) as Array<{ payload: string }>;
        return rows.map((r) => JSON.parse(r.payload) as OneLinerItem);
      }
      return this.getOneLiners(false);
    }

    if (academicLevel && academicLevel !== 'All') {
      const rows = this.conn
        .prepare(
          "SELECT payload FROM mcqs WHERE bank_source != 'sample' AND academic_level = ? ORDER BY rowid DESC"
        )
        .all(academicLevel) as Array<{ payload: string }>;
      return rows.map((r) => JSON.parse(r.payload) as McqItem);
    }
    return this.getMcqs(false);
  }

  private getBackupDir(): string | null {
    if (!this.sqlitePath || this.sqlitePath === ':memory:') return null;
    return path.resolve(path.dirname(this.sqlitePath), 'backups');
  }

  public listBackups(): DbBackupInfo[] {
    const dir = this.getBackupDir();
    if (!dir || !fs.existsSync(dir)) return [];
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    const list: DbBackupInfo[] = [];
    for (const ent of entries) {
      if (!ent.isFile() || !/^medsurge_backup_[A-Za-z0-9_.-]+\.db$/.test(ent.name)) continue;
      const fullPath = path.join(dir, ent.name);
      const stat = fs.statSync(fullPath);
      list.push({
        filename: ent.name,
        sizeBytes: stat.size,
        createdAt: stat.mtime.toISOString(),
      });
    }
    return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  public getBackupFilePath(filename: string): string | null {
    const clean = String(filename || '').trim();
    if (!/^medsurge_backup_[A-Za-z0-9_.-]+\.db$/.test(clean)) return null;
    const dir = this.getBackupDir();
    if (!dir) return null;
    const resolved = path.resolve(dir, clean);
    if (!resolved.startsWith(dir + path.sep)) return null;
    return fs.existsSync(resolved) ? resolved : null;
  }

  public checkIntegrity(): DbIntegrityReport {
    const storage = this.getStorageStats();
    const row = this.conn.prepare('PRAGMA integrity_check;').get() as
      | { integrity_check?: string }
      | undefined;
    const journalRow = this.conn.prepare('PRAGMA journal_mode;').get() as
      | { journal_mode?: string }
      | undefined;
    const checkVal = String(row?.integrity_check || 'unknown');
    return {
      ok: checkVal.toLowerCase() === 'ok',
      integrityCheck: checkVal,
      journalMode: String(journalRow?.journal_mode || 'memory'),
      dbBytes: storage.dbBytes,
      walBytes: storage.walBytes,
      totalMcqs: storage.totalMcqs,
      totalOneLiners: storage.totalOneLiners,
      totalResponses: storage.totalResponses,
      backups: this.listBackups(),
    };
  }

  public createBackup(): DbBackupInfo {
    const dir = this.getBackupDir();
    if (!dir) {
      throw new Error('Cannot create disk backup for an in-memory SQLite database.');
    }
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `medsurge_backup_${stamp}.db`;
    const targetPath = path.join(dir, filename);
    const escapedPath = targetPath.replace(/'/g, "''");
    this.conn.exec(`VACUUM INTO '${escapedPath}'`);

    let integrityOk = false;
    const verifyConn = new DatabaseSync(targetPath);
    try {
      const checkRow = verifyConn.prepare('PRAGMA integrity_check;').get() as
        | { integrity_check?: string }
        | undefined;
      integrityOk = String(checkRow?.integrity_check || '').toLowerCase() === 'ok';
    } finally {
      verifyConn.close();
    }

    if (!integrityOk) {
      fs.rmSync(targetPath, { force: true });
      throw new Error('Created backup failed SQLite integrity verification.');
    }

    const backups = this.listBackups();
    if (backups.length > 10) {
      for (const old of backups.slice(10)) {
        const oldPath = path.join(dir, old.filename);
        fs.rmSync(oldPath, { force: true });
      }
    }

    const stat = fs.statSync(targetPath);
    return {
      filename,
      sizeBytes: stat.size,
      createdAt: stat.mtime.toISOString(),
      integrityOk,
    };
  }

  public reclassifyMcq(
    id: string,
    patch: {
      course?: McqCourse;
      collection?: McqItem['collection'];
      academicLevel?: string;
      subject?: string;
      specialty?: string;
      chapter?: string;
      topic?: string;
      accessTier?: McqAccessTier;
      classificationStatus?: McqClassificationStatus;
    }
  ): McqItem | null {
    const existing = this.getMcqById(id, { includeUnpublished: true });
    if (!existing) return null;

    const nextLevel = patch.academicLevel || existing.academicLevel;
    const inferredCollection: McqItem['collection'] =
      patch.collection ||
      (nextLevel === 'House Officer / Internship'
        ? 'House_Officer_MCQs'
        : nextLevel === 'FCPS Part 1'
        ? 'FCPS1_MCQs'
        : nextLevel === 'FCPS Part 2'
        ? 'FCPS2_MCQs'
        : nextLevel === 'Postgraduate Surgery'
        ? 'Postgraduate_Surgery_MCQs'
        : nextLevel === 'Postgraduate Medicine'
        ? 'Postgraduate_Medicine_MCQs'
        : nextLevel === 'Allied Specialties'
        ? 'Allied_Specialties'
        : 'MBBS_MCQs');

    const { updated } = this.updateQuestion(id, {
      course: patch.course || resolveMcqCourse(nextLevel, inferredCollection),
      collection: inferredCollection,
      academicLevel: nextLevel,
      subject: patch.subject ?? existing.subject,
      specialty: patch.specialty ?? patch.subject ?? existing.specialty,
      chapter: patch.chapter ?? existing.chapter,
      topic: patch.topic ?? existing.topic,
      accessTier: patch.accessTier,
      classificationStatus: patch.classificationStatus || 'valid',
    });
    return (updated as McqItem | null) || null;
  }

  public getSubjectAnalytics(filter?: {
    course?: string;
    academicLevel?: string;
  }): SubjectAnalyticsResponse {
    const clauses: string[] = ["bank_source != 'sample'", "status != 'rejected'"];
    const bindArgs: string[] = [];
    if (filter?.course && filter.course !== 'All') {
      clauses.push('course = ?');
      bindArgs.push(filter.course);
    }
    if (filter?.academicLevel && filter.academicLevel !== 'All') {
      clauses.push('academic_level = ?');
      bindArgs.push(filter.academicLevel);
    }

    const mcqRows = this.conn
      .prepare(`
        SELECT
          course,
          academic_level,
          CASE WHEN academic_level LIKE '%MBBS%' THEN norm_mbbs_subject ELSE subject END AS canonical_subject,
          COUNT(*) AS total_mcqs,
          SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END) AS published_mcqs,
          SUM(CASE WHEN access_tier = 'free' THEN 1 ELSE 0 END) AS free_mcqs,
          SUM(CASE WHEN access_tier = 'premium' THEN 1 ELSE 0 END) AS premium_mcqs,
          SUM(CASE WHEN classification_status = 'unclassified' THEN 1 ELSE 0 END) AS unclassified_mcqs
        FROM mcqs
        WHERE ${clauses.join(' AND ')}
        GROUP BY course, academic_level, canonical_subject
      `)
      .all(...bindArgs) as Array<{
      course: string;
      academic_level: string;
      canonical_subject: string;
      total_mcqs: number;
      published_mcqs: number;
      free_mcqs: number;
      premium_mcqs: number;
      unclassified_mcqs: number;
    }>;

    const respClauses: string[] = [];
    const respArgs: string[] = [];
    if (filter?.academicLevel && filter.academicLevel !== 'All') {
      respClauses.push('academic_level = ?');
      respArgs.push(filter.academicLevel);
    }
    const respWhere = respClauses.length > 0 ? `WHERE ${respClauses.join(' AND ')}` : '';
    const respRows = this.conn
      .prepare(`
        SELECT academic_level, subject, COUNT(*) AS attempts, COALESCE(SUM(correct), 0) AS correct
        FROM responses
        ${respWhere}
        GROUP BY academic_level, subject
      `)
      .all(...respArgs) as Array<{
      academic_level: string;
      subject: string;
      attempts: number;
      correct: number;
    }>;

    const attemptMap = new Map<string, { attempts: number; correct: number }>();
    for (const r of respRows) {
      const subj = isMbbsYearKey(r.academic_level)
        ? classifyMbbsSubjectForYear(r.academic_level, r.subject).canonicalSubject
        : r.subject || 'General Medicine';
      const key = `${r.academic_level}::${subj}`;
      const existing = attemptMap.get(key) || { attempts: 0, correct: 0 };
      existing.attempts += Number(r.attempts || 0);
      existing.correct += Number(r.correct || 0);
      attemptMap.set(key, existing);
    }

    const levelOrder = [
      '1st Year MBBS',
      '2nd Year MBBS',
      '3rd Year MBBS',
      '4th Year MBBS',
      'Final Year MBBS',
      'House Officer / Internship',
      'FCPS Part 1',
      'FCPS Part 2',
      'Postgraduate Surgery',
      'Postgraduate Medicine',
      'Allied Specialties',
    ];

    const rows: SubjectAnalyticsRow[] = mcqRows.map((r) => {
      const key = `${r.academic_level}::${r.canonical_subject}`;
      const perf = attemptMap.get(key) || { attempts: 0, correct: 0 };
      const attemptedCount = perf.attempts;
      const correctCount = perf.correct;
      const incorrectCount = Math.max(0, attemptedCount - correctCount);
      return {
        course: (r.course || resolveMcqCourse(r.academic_level)) as McqCourse,
        academicLevel: r.academic_level,
        subject: r.canonical_subject,
        totalMcqs: Number(r.total_mcqs || 0),
        publishedMcqs: Number(r.published_mcqs || 0),
        freeMcqs: Number(r.free_mcqs || 0),
        premiumMcqs: Number(r.premium_mcqs || 0),
        unclassifiedMcqs: Number(r.unclassified_mcqs || 0),
        attemptedCount,
        correctCount,
        incorrectCount,
        accuracyPct: attemptedCount > 0 ? Math.round((correctCount / attemptedCount) * 100) : 0,
      };
    });

    rows.sort((a, b) => {
      const ia = levelOrder.indexOf(a.academicLevel);
      const ib = levelOrder.indexOf(b.academicLevel);
      if (ia !== ib) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
      return b.totalMcqs - a.totalMcqs;
    });

    const totals = rows.reduce(
      (acc, row) => {
        acc.totalMcqs += row.totalMcqs;
        acc.publishedMcqs += row.publishedMcqs;
        acc.unclassifiedMcqs += row.unclassifiedMcqs;
        acc.attemptedCount += row.attemptedCount;
        acc.correctCount += row.correctCount;
        return acc;
      },
      {
        totalMcqs: 0,
        publishedMcqs: 0,
        unclassifiedMcqs: 0,
        attemptedCount: 0,
        correctCount: 0,
      }
    );

      return {
      rows,
      totals: {
        ...totals,
        accuracyPct:
          totals.attemptedCount > 0
            ? Math.round((totals.correctCount / totals.attemptedCount) * 100)
            : 0,
      },
    };
  }

  public recordFinalYearImportCheckpoint(cp: FinalYearImportCheckpoint): void {
    this.conn
      .prepare(`
        INSERT INTO final_year_import_checkpoints (
          batch_id, batch_number, source_name, subject, status, updated_at, payload
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(batch_id) DO UPDATE SET
          batch_number = excluded.batch_number,
          source_name = excluded.source_name,
          subject = excluded.subject,
          status = excluded.status,
          updated_at = excluded.updated_at,
          payload = excluded.payload
      `)
      .run(
        cp.batchId,
        cp.batchNumber,
        cp.sourceName,
        cp.subject,
        cp.status,
        cp.updatedAt,
        JSON.stringify(cp)
      );
  }

  public getFinalYearImportCheckpoints(limit = 100): FinalYearImportCheckpoint[] {
    const rows = this.conn
      .prepare(
        'SELECT payload FROM final_year_import_checkpoints ORDER BY batch_number DESC, updated_at DESC LIMIT ?'
      )
      .all(limit) as Array<{ payload: string }>;
    return rows.map((r) => JSON.parse(r.payload) as FinalYearImportCheckpoint);
  }

  public saveExamResult(input: {
    id?: string;
    title: string;
    mode: string;
    subject?: string;
    topic?: string;
    userId?: string;
    userName?: string;
    userEmail?: string;
    total: number;
    attempted: number;
    correct: number;
    incorrect: number;
    unanswered: number;
    totalMarks: number;
    negativeMarking: boolean;
    percentage: number;
    durationSec: number;
    bySubject: ExamBreakdownBucket[];
    byTopic: ExamBreakdownBucket[];
    weakAreas: string[];
    recommendedTopics: string[];
  }): FinalYearExamResultRecord {
    const record: FinalYearExamResultRecord = {
      id:
        input.id?.trim() ||
        `EXR-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
      title: String(input.title || 'Final Year Examination').slice(0, 160),
      mode: String(input.mode || 'mock').slice(0, 40),
      subject: input.subject || undefined,
      topic: input.topic || undefined,
      userId: String(input.userId || 'student-guest').slice(0, 120),
      userName: String(input.userName || 'Student Learner').slice(0, 100),
      userEmail: input.userEmail ? String(input.userEmail).slice(0, 140) : undefined,
      total: Math.max(0, Number(input.total) || 0),
      attempted: Math.max(0, Number(input.attempted) || 0),
      correct: Math.max(0, Number(input.correct) || 0),
      incorrect: Math.max(0, Number(input.incorrect) || 0),
      unanswered: Math.max(0, Number(input.unanswered) || 0),
      totalMarks: Number(input.totalMarks) || 0,
      negativeMarking: Boolean(input.negativeMarking),
      percentage: Math.min(100, Math.max(0, Number(input.percentage) || 0)),
      durationSec: Math.max(0, Number(input.durationSec) || 0),
      bySubject: Array.isArray(input.bySubject) ? input.bySubject : [],
      byTopic: Array.isArray(input.byTopic) ? input.byTopic : [],
      weakAreas: Array.isArray(input.weakAreas) ? input.weakAreas : [],
      recommendedTopics: Array.isArray(input.recommendedTopics) ? input.recommendedTopics : [],
      createdAt: new Date().toISOString(),
    };

    this.conn
      .prepare(`
        INSERT INTO exam_history (id, user_id, user_email, mode, subject, created_at, payload)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET payload = excluded.payload
      `)
      .run(
        record.id,
        record.userId,
        record.userEmail ?? null,
        record.mode,
        record.subject ?? null,
        record.createdAt,
        JSON.stringify(record)
      );

    return record;
  }

  public getExamHistory(filter?: {
    userId?: string;
    userEmail?: string;
    limit?: number;
  }): FinalYearExamResultRecord[] {
    const clauses: string[] = [];
    const params: Array<string | number> = [];
    if (filter?.userEmail) {
      clauses.push('(LOWER(user_email) = LOWER(?) OR user_id = ?)');
      params.push(filter.userEmail, filter.userId || filter.userEmail);
    } else if (filter?.userId) {
      clauses.push('user_id = ?');
      params.push(filter.userId);
    }
    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const limit = Math.min(200, Math.max(1, Number(filter?.limit) || 50));
    const rows = this.conn
      .prepare(`SELECT payload FROM exam_history ${whereSql} ORDER BY created_at DESC LIMIT ?`)
      .all(...params, limit) as Array<{ payload: string }>;
    return rows.map((r) => JSON.parse(r.payload) as FinalYearExamResultRecord);
  }

  public getFinalYear100kStats(): FinalYear100kStats {
    const aggRows = this.conn
      .prepare(`
        SELECT subject, specialty, status, classification_status, difficulty_level, COUNT(*) AS cnt
        FROM mcqs
        WHERE academic_level = 'Final Year MBBS' AND bank_source != 'sample'
        GROUP BY subject, specialty, status, classification_status, difficulty_level
      `)
      .all() as Array<{
      subject: string;
      specialty: string;
      status: string;
      classification_status: string;
      difficulty_level: number;
      cnt: number;
    }>;

    const bucketMap = new Map<
      string,
      { total: number; published: number; draft: number; needsCorrection: number; unclassified: number }
    >();
    for (const spec of FINAL_YEAR_100K_SUBJECTS) {
      bucketMap.set(spec.subject, {
        total: 0,
        published: 0,
        draft: 0,
        needsCorrection: 0,
        unclassified: 0,
      });
    }

    const diffCounts: Record<1 | 2 | 3, number> = { 1: 0, 2: 0, 3: 0 };
    let totalSaved = 0;
    let totalPublished = 0;
    let totalDraft = 0;
    let totalNeedsCorrection = 0;
    let totalUnclassified = 0;
    let unassignedAlliedClinical = 0;

    for (const r of aggRows) {
      const cnt = Number(r.cnt || 0);
      totalSaved += cnt;

      const isPublished = r.status === 'published';
      const isRejected = r.status === 'rejected';
      const isDraft = !isPublished && !isRejected;
      const isUnclass = r.classification_status === 'unclassified';

      if (isPublished) totalPublished += cnt;
      if (isDraft) totalDraft += cnt;
      if (isRejected) totalNeedsCorrection += cnt;
      if (isUnclass) totalUnclassified += cnt;

      const dLvl = Number(r.difficulty_level) || 2;
      if (dLvl <= 1) diffCounts[1] += cnt;
      else if (dLvl === 2) diffCounts[2] += cnt;
      else diffCounts[3] += cnt;

      const canonical = normalizeFinalYearSubject(r.subject, r.specialty);
      if (!canonical) {
        if (String(r.subject || '').toLowerCase() === 'allied clinical') {
          unassignedAlliedClinical += cnt;
        }
        continue;
      }
      const b = bucketMap.get(canonical);
      if (!b) continue;
      b.total += cnt;
      if (isPublished) b.published += cnt;
      if (isDraft) b.draft += cnt;
      if (isRejected) b.needsCorrection += cnt;
      if (isUnclass) b.unclassified += cnt;
    }

    const bySubject: FinalYearSubjectStats[] = FINAL_YEAR_100K_SUBJECTS.map((spec) => {
      const b = bucketMap.get(spec.subject)!;
      return {
        subject: spec.subject,
        target: spec.target,
        total: b.total,
        published: b.published,
        draft: b.draft,
        needsCorrection: b.needsCorrection,
        unclassified: b.unclassified,
        remaining: Math.max(0, spec.target - b.published),
        pct: Math.min(100, Number(((b.published / spec.target) * 100).toFixed(2))),
        references: spec.references,
        topics: spec.topics,
      };
    });

    const respTotals = this.conn
      .prepare(`
        SELECT COUNT(*) AS attempts, COALESCE(SUM(correct), 0) AS correct
        FROM responses
        WHERE academic_level = 'Final Year MBBS'
      `)
      .get() as { attempts: number; correct: number };

    const qPerfRows = this.conn
      .prepare(`
        SELECT mcq_id, subject, topic, difficulty, COUNT(*) AS attempts, COALESCE(SUM(correct), 0) AS correct
        FROM responses
        WHERE academic_level = 'Final Year MBBS'
        GROUP BY mcq_id, subject, topic, difficulty
      `)
      .all() as Array<{
      mcq_id: string;
      subject: string;
      topic: string;
      difficulty: string;
      attempts: number;
      correct: number;
    }>;

    const toQStat = (r: (typeof qPerfRows)[number]): FinalYearQuestionStatItem => {
      const attempts = Number(r.attempts || 0);
      const correct = Number(r.correct || 0);
      return {
        mcqId: r.mcq_id,
        subject: r.subject,
        topic: r.topic,
        difficulty: r.difficulty,
        attempts,
        correct,
        incorrect: Math.max(0, attempts - correct),
        accuracyPct: attempts > 0 ? Math.round((correct / attempts) * 100) : 0,
      };
    };

    const qStats = qPerfRows.map(toQStat);
    const mostAttemptedQuestions = [...qStats]
      .sort((a, b) => b.attempts - a.attempts)
      .slice(0, 10);
    const mostDifficultQuestions = [...qStats]
      .sort((a, b) => a.accuracyPct - b.accuracyPct || b.attempts - a.attempts)
      .slice(0, 10);

    const reportedRows = this.conn
      .prepare(`
        SELECT COUNT(DISTINCT r.mcq_id) AS cnt
        FROM reported_mcqs r
        INNER JOIN mcqs m ON m.id = r.mcq_id
        WHERE m.academic_level = 'Final Year MBBS'
      `)
      .get() as { cnt: number };

    const studentAttempts = Number(respTotals?.attempts || 0);
    const studentCorrect = Number(respTotals?.correct || 0);

    return {
      targetTotal: FINAL_YEAR_100K_TARGET,
      totalSaved,
      totalPublished,
      totalDraft,
      totalNeedsCorrection: totalNeedsCorrection + Number(reportedRows?.cnt || 0),
      totalUnclassified,
      unassignedAlliedClinical,
      remaining: Math.max(0, FINAL_YEAR_100K_TARGET - totalPublished),
      pct: Math.min(100, Number(((totalPublished / FINAL_YEAR_100K_TARGET) * 100).toFixed(2))),
      duplicatesBlocked: this.metaCounters.duplicatesBlocked || 0,
      bySubject,
      byDifficulty: [
        { level: 1, label: 'Easy', count: diffCounts[1] },
        { level: 2, label: 'Moderate', count: diffCounts[2] },
        { level: 3, label: 'Difficult', count: diffCounts[3] },
      ],
      checkpoints: this.getFinalYearImportCheckpoints(50),
      mostDifficultQuestions,
      mostAttemptedQuestions,
      studentAttempts,
      studentAccuracyPct:
        studentAttempts > 0 ? Math.round((studentCorrect / studentAttempts) * 100) : 0,
    };
  }

  public queryFinalYearMcqs(params: {
    subject?: string;
    topic?: string;
    category?: string;
    difficulty?: string;
    difficultyLevel?: number;
    q?: string;
    ids?: string[];
    excludeIds?: string[];
    random?: boolean;
    page?: number;
    pageSize?: number;
    includeUnclassified?: boolean;
  }): {
    items: McqItem[];
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
    availableTopics: string[];
    topicCounts: Array<{ topic: string; count: number }>;
  } {
    const clauses: string[] = [
      "academic_level = 'Final Year MBBS'",
      "bank_source != 'sample'",
      "status = 'published'",
    ];
    const bindArgs: Array<string | number> = [];

    if (!params.includeUnclassified) {
      clauses.push("classification_status != 'unclassified'");
    }

    if (params.subject && params.subject !== 'All') {
      const aliases = getFinalYearSubjectDbAliases(params.subject);
      const ph = aliases.map(() => '?').join(', ');
      clauses.push(`(subject IN (${ph}) OR specialty IN (${ph}))`);
      bindArgs.push(...aliases, ...aliases);
    }

    const topicWhere = clauses.join(' AND ');
    const topicRows = this.conn
      .prepare(
        `SELECT topic, COUNT(*) AS cnt FROM mcqs WHERE ${topicWhere} GROUP BY topic ORDER BY cnt DESC, topic ASC LIMIT 120`
      )
      .all(...bindArgs) as Array<{ topic: string; cnt: number }>;

    if (params.topic && params.topic !== 'All') {
      clauses.push('topic = ?');
      bindArgs.push(params.topic);
    }
    if (params.category && params.category !== 'All') {
      clauses.push('(LOWER(category) LIKE ? OR LOWER(search_text) LIKE ?)');
      const pat = `%${params.category.toLowerCase()}%`;
      bindArgs.push(pat, pat);
    }
    if (params.difficulty && params.difficulty !== 'All') {
      const dLower = params.difficulty.toLowerCase();
      if (dLower === 'easy') {
        clauses.push('difficulty_level = 1');
      } else if (dLower === 'moderate') {
        clauses.push('difficulty_level = 2');
      } else if (dLower === 'difficult') {
        clauses.push('difficulty_level >= 3');
      } else {
        clauses.push('LOWER(difficulty) = ?');
        bindArgs.push(dLower);
      }
    }
    if (params.difficultyLevel && params.difficultyLevel > 0) {
      if (params.difficultyLevel >= 3) {
        clauses.push('difficulty_level >= 3');
      } else {
        clauses.push('difficulty_level = ?');
        bindArgs.push(Number(params.difficultyLevel));
      }
    }
    if (Array.isArray(params.ids) && params.ids.length > 0) {
      const capped = params.ids.slice(0, 500);
      clauses.push(`id IN (${capped.map(() => '?').join(', ')})`);
      bindArgs.push(...capped);
    }
    if (Array.isArray(params.excludeIds) && params.excludeIds.length > 0) {
      const capped = params.excludeIds.slice(0, 500);
      clauses.push(`id NOT IN (${capped.map(() => '?').join(', ')})`);
      bindArgs.push(...capped);
    }
    const search = String(params.q || '').trim().toLowerCase();
    if (search) {
      clauses.push('search_text LIKE ?');
      bindArgs.push(`%${search}%`);
    }

    const whereSql = clauses.join(' AND ');
    const totalRow = this.conn
      .prepare(`SELECT COUNT(*) AS cnt FROM mcqs WHERE ${whereSql}`)
      .get(...bindArgs) as { cnt: number };

    const total = Number(totalRow?.cnt || 0);
    const pageSize = Math.min(200, Math.max(1, Number(params.pageSize) || 25));
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(totalPages, Math.max(1, Number(params.page) || 1));
    const offset = (page - 1) * pageSize;

    const orderSql = params.random ? 'ORDER BY RANDOM()' : 'ORDER BY rowid DESC';
    const itemRows = this.conn
      .prepare(`SELECT payload FROM mcqs WHERE ${whereSql} ${orderSql} LIMIT ? OFFSET ?`)
      .all(...bindArgs, pageSize, offset) as Array<{ payload: string }>;

    return {
      items: itemRows.map((r) => JSON.parse(r.payload) as McqItem),
      total,
      page,
      pageSize,
      totalPages,
      availableTopics: topicRows.map((t) => t.topic),
      topicCounts: topicRows.map((t) => ({ topic: t.topic, count: Number(t.cnt || 0) })),
    };
  }

  public checkpoint(mode: 'PASSIVE' | 'TRUNCATE' = 'TRUNCATE'): void {
    if (!this.conn || !this.sqlitePath || this.sqlitePath === ':memory:') return;
    try {
      const jm = this.conn.prepare('PRAGMA journal_mode;').get() as
        | { journal_mode?: string }
        | undefined;
      if (String(jm?.journal_mode || '').toLowerCase() !== 'wal') return;
      this.conn.exec(`PRAGMA wal_checkpoint(${mode});`);
    } catch (err) {
      console.warn(
        '[QuestionBankStore] WAL checkpoint warning:',
        err instanceof Error ? err.message : String(err)
      );
    }
  }

  public close(): void {
    if (!this.conn) return;
    try {
      if (this.ready) {
        this.save();
      }
    } catch {
      // Ignore save error during shutdown
    }
    this.checkpoint();
    try {
      this.conn.close();
    } catch {
      // Ignore already closed
    }
  }
}
