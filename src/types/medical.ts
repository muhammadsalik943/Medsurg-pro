export type NavTab =
  | 'home'
  | 'mbbs'
  | 'firstYearBank'
  | 'fcps1'
  | 'fcps1OneLiners'
  | 'postgrad'
  | 'ai'
  | 'mcqs'
  | 'oneliners'
  | 'library'
  | 'institutes'
  | 'focus'
  | 'progress'
  | 'profile'
  | 'admin'
  | 'subscriptions';

export type UserRole = 'student' | 'teacher' | 'premium' | 'admin';

export type QuestionWorkflowStatus = 'generated' | 'reviewed' | 'approved' | 'published' | 'rejected';

export type BankSource = 'curated' | 'ai_generated' | 'imported' | 'sample';

export type DifficultyTier = 'Basic' | 'Intermediate' | 'Advanced' | 'Expert';
export type DifficultyLabel =
  | 'Easy'
  | 'Moderate'
  | 'Difficult'
  | 'Very Difficult'
  | DifficultyTier;
export type McqBankBatch = 'base_100k' | 'expansion_100k';
export type McqCourse =
  | 'MBBS'
  | 'House Officer'
  | 'FCPS Part 1'
  | 'FCPS Part 2'
  | 'Postgraduate'
  | 'Allied';
export type McqAccessTier = 'free' | 'premium';
export type McqClassificationStatus = 'valid' | 'unclassified';

export interface UserProfile {
  loggedIn: boolean;
  name: string;
  email: string;
  role: UserRole;
  level: string;
  dailyTarget: number;
  plan: string;
}

export interface TopicItem {
  id: string;
  title: string;
  highYield: string[];
  notes: string;
  clinicalScenario: string;
  diagramType?: 'brachial' | 'cardiac' | 'atls';
  source: string;
}

export interface McqItem {
  id: string;
  collection: string;
  course?: McqCourse;
  academicLevel: string;
  specialty: string;
  subject: string;
  chapter?: string;
  topic: string;
  subtopic?: string;
  questionType?: string;
  category?: string;
  difficulty: string;
  difficultyLevel: number;
  status: QuestionWorkflowStatus;
  bankSource?: BankSource;
  bankBatch?: McqBankBatch;
  accessTier?: McqAccessTier;
  classificationStatus?: McqClassificationStatus;
  accessLocked?: boolean;
  lockReason?: string;
  imageFindings?: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  incorrectExplanations: string[];
  learningObjective?: string;
  pearl?: string;
  reference: string;
  tags?: string[];
  createdAt?: string;
}

export interface OneLinerItem {
  id: string;
  collection: string;
  academicLevel: string;
  specialty?: string;
  subject: string;
  topic: string;
  question?: string;
  answer?: string;
  explanation?: string;
  fact: string;
  numericalValue?: string;
  pearl?: string;
  reference: string;
  difficulty?: string;
  difficultyLevel: number;
  status: QuestionWorkflowStatus;
  bankSource?: BankSource;
  createdAt?: string;
}

export interface LibraryBook {
  title: string;
  specialty: string;
  edition: string;
  summary: string;
}

export interface FlashcardItem {
  id: string;
  subject: string;
  front: string;
  back: string;
}

export interface PostgradCase {
  id: string;
  specialty: string;
  type: string;
  title: string;
  history: string;
  examination: string;
  investigations: string;
  management: string;
  vivaQuestions: string[];
}

export interface UserAnswerRecord {
  mcqId: string;
  subject: string;
  topic: string;
  selectedIndex: number;
  correct: boolean;
  timestamp: string;
}

export interface ExamAttemptRecord {
  id: string;
  title: string;
  total: number;
  correct: number;
  scorePct: number;
  durationSec: number;
  timestamp: string;
}

export interface ExamReviewItem {
  q: McqItem;
  sel: number | undefined;
  isOk: boolean;
}

export interface ExamBreakdownBucket {
  key: string;
  total: number;
  attempted: number;
  correct: number;
  incorrect: number;
  unanswered: number;
  accuracyPct: number;
}

export interface ExamReport {
  total: number;
  correct: number;
  attempted?: number;
  incorrect?: number;
  unanswered?: number;
  rawScore?: number;
  pct: number;
  durationSec: number;
  negativeMarking: boolean;
  items: ExamReviewItem[];
  bySubject?: ExamBreakdownBucket[];
  byTopic?: ExamBreakdownBucket[];
  weakAreas?: string[];
  recommendedTopics?: string[];
}

export interface FinalYearSubjectStats {
  subject: string;
  target: number;
  total: number;
  published: number;
  draft: number;
  needsCorrection: number;
  unclassified: number;
  remaining: number;
  pct: number;
  references: string[];
  topics: string[];
}

export interface FinalYearImportCheckpoint {
  batchId: string;
  batchNumber: number;
  sourceName: string;
  subject: string;
  requested: number;
  inserted: number;
  duplicates: number;
  invalid: number;
  lastProcessedIndex: number;
  status: 'completed' | 'partial' | 'failed';
  error?: string;
  createdAt: string;
  updatedAt: string;
}

export interface FinalYearExamResultRecord {
  id: string;
  title: string;
  mode: string;
  subject?: string;
  topic?: string;
  userId: string;
  userName: string;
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
  createdAt: string;
}

export interface FinalYearQuestionStatItem {
  mcqId: string;
  subject: string;
  topic: string;
  difficulty: string;
  attempts: number;
  correct: number;
  incorrect: number;
  accuracyPct: number;
}

export interface FinalYear100kStats {
  targetTotal: number;
  totalSaved: number;
  totalPublished: number;
  totalDraft: number;
  totalNeedsCorrection: number;
  totalUnclassified: number;
  unassignedAlliedClinical: number;
  remaining: number;
  pct: number;
  duplicatesBlocked: number;
  bySubject: FinalYearSubjectStats[];
  byDifficulty: Array<{ level: number; label: 'Easy' | 'Moderate' | 'Difficult'; count: number }>;
  checkpoints: FinalYearImportCheckpoint[];
  mostDifficultQuestions: FinalYearQuestionStatItem[];
  mostAttemptedQuestions: FinalYearQuestionStatItem[];
  studentAttempts: number;
  studentAccuracyPct: number;
}

export interface NoteRecord {
  id: string;
  content: string;
  updatedAt: string;
}

export interface LogbookEntry {
  id: string;
  date: string;
  procedure: string;
  role: string;
  specialty: string;
  outcome: string;
}

export interface AiChatMessage {
  role: 'user' | 'assistant';
  mode?: string;
  text: string;
  error?: boolean;
}

export interface UploadedDoc {
  name: string;
  content: string;
}

export interface PendingQuestionItem {
  id: string;
  type: 'mcq' | 'oneliner';
  collection: string;
  academicLevel: string;
  specialty?: string;
  subject: string;
  topic: string;
  subtopic?: string;
  questionType?: string;
  difficultyLevel: number;
  difficulty?: string;
  status: QuestionWorkflowStatus;
  question?: string;
  options?: string[];
  correctIndex?: number;
  explanation?: string;
  incorrectExplanations?: string[];
  answer?: string;
  fact?: string;
  numericalValue?: string;
  pearl?: string;
  reference: string;
}

export interface GenerationJob {
  id: string;
  collection: string;
  academicLevel: string;
  specialty: string;
  subject: string;
  topic: string;
  type: 'mcq' | 'oneliner';
  difficultyLevel: number;
  questionType: string;
  requestedCount: number;
  generatedCount: number;
  duplicatesBlocked: number;
  status: 'running' | 'paused' | 'completed' | 'failed' | 'interrupted';
  error?: string;
  createdAt: string;
  updatedAt: string;
}

export interface GenerationHistoryRecord {
  timestamp: string;
  jobId?: string;
  collection: string;
  type: 'mcq' | 'oneliner';
  requested: number;
  generated: number;
  duplicatesBlocked: number;
  status?: string;
}

export interface FirstYearSubjectProgress {
  subject: string;
  parentGroup: 'Anatomy' | 'Physiology' | 'Biochemistry' | 'Integrated';
  target: number;
  generated: number;
  pendingReview: number;
  approved: number;
  published: number;
  rejected: number;
}

export interface FirstYearDifficultyProgress {
  level: number;
  label: string;
  description: string;
  targetPct: number;
  targetCount: number;
  actual: number;
  published: number;
}

export interface FirstYearMbbsStats {
  targetTotal: number;
  generatedTotal: number;
  pendingReview: number;
  approved: number;
  published: number;
  rejected: number;
  duplicatesBlocked: number;
  bySubject: Record<string, FirstYearSubjectProgress>;
  byDifficulty: FirstYearDifficultyProgress[];
}

export interface MasterSectionStats {
  id: string;
  label: string;
  target: number;
  actual: number;
  pct: number;
  collection: string;
  defaultAcademicLevel: string;
}

export interface AutoGenState {
  enabled: boolean;
  running: boolean;
  activeSection: string;
  lastRunAt?: string;
  lastError?: string;
  batchesCompleted: number;
  insertedCount: number;
  targetTotal: number;
}

export interface Fcps1OneLinerSubjectStats {
  subject: string;
  target: number;
  generated: number;
  published: number;
  remaining: number;
  pct: number;
}

export interface Fcps1OneLinerBankStats {
  target: number;
  actuallyGenerated: number;
  published: number;
  remaining: number;
  duplicatesBlocked: number;
  bySubject: Fcps1OneLinerSubjectStats[];
  byDifficulty: Array<{
    level: number;
    label: DifficultyLabel;
    count: number;
  }>;
  autoGenState: AutoGenState;
}

export interface Fcps1OneLinerChallengeAttempt {
  id: string;
  mode: 'challenge_50' | 'challenge_100' | 'challenge_200' | 'timed_exam' | 'random';
  subject: string;
  total: number;
  correct: number;
  wrong: number;
  accuracyPct: number;
  durationSec: number;
  timestamp: string;
}

export interface Fcps1OneLinerProgressState {
  learnedIds: string[];
  wrongIds: string[];
  subjectAttempts: Record<string, { correct: number; wrong: number }>;
  challengeHistory: Fcps1OneLinerChallengeAttempt[];
  lastOfflineSyncAt?: string;
  offlineCachedCount: number;
}

export interface MbbsYearSubjectStats {
  subject: string;
  target: number;
  saved: number;
  published: number;
  remaining: number;
  pct: number;
}

export interface MbbsYearDifficultyStats {
  level: 1 | 2 | 3 | 4;
  label: DifficultyLabel;
  count: number;
}

export interface MbbsYearStats {
  year: string;
  target: number;
  saved: number;
  published: number;
  remaining: number;
  pct: number;
  bySubject: MbbsYearSubjectStats[];
  byDifficulty: MbbsYearDifficultyStats[];
}

export interface Mbbs10kBankStats {
  targetTotal: number;
  savedTotal: number;
  publishedTotal: number;
  remaining: number;
  duplicatesBlocked: number;
  byYear: MbbsYearStats[];
  byDifficulty: MbbsYearDifficultyStats[];
  autoGenState: AutoGenState;
}

export interface McqResponseRecord {
  id: string;
  mcqId: string;
  academicLevel: string;
  subject: string;
  topic: string;
  difficulty: string;
  selectedIndex?: number;
  correct: boolean;
  userId?: string;
  userEmail?: string;
  userName?: string;
  mode?: 'practice' | 'exam';
  timestamp: string;
}

export interface ResponseAnalyticsBucket {
  key: string;
  attempts: number;
  correct: number;
  incorrect: number;
  accuracyPct: number;
}

export interface DailyActivityBucket {
  date: string;
  attempts: number;
  correct: number;
  incorrect: number;
  accuracyPct: number;
}

export interface MonthlyActivityBucket {
  month: string;
  attempts: number;
  correct: number;
  incorrect: number;
  accuracyPct: number;
}

export interface ResponseAnalyticsSummary {
  totalAttempts: number;
  correctAttempts: number;
  incorrectAttempts: number;
  overallAccuracyPct: number;
  byYear: ResponseAnalyticsBucket[];
  bySubject: ResponseAnalyticsBucket[];
  byTopic: ResponseAnalyticsBucket[];
  byDifficulty: ResponseAnalyticsBucket[];
  dailyActivity: DailyActivityBucket[];
  monthlyActivity: MonthlyActivityBucket[];
  recentUsers: Array<{
    userId: string;
    userName: string;
    userEmail?: string;
    attempts: number;
    correct: number;
    incorrect: number;
    accuracyPct: number;
    lastAttemptAt: string;
  }>;
}

export interface AdminAuthStatus {
  configured: boolean;
  claimed: boolean;
  envOverride: boolean;
  authenticated?: boolean;
  ownerAuthenticated?: boolean;
  checked?: boolean;
}

export interface DbBackupInfo {
  filename: string;
  sizeBytes: number;
  createdAt: string;
  integrityOk?: boolean;
}

export interface DbIntegrityReport {
  ok: boolean;
  integrityCheck: string;
  journalMode: string;
  dbBytes: number;
  walBytes: number;
  totalMcqs: number;
  totalOneLiners: number;
  totalResponses: number;
  backups: DbBackupInfo[];
}

export interface ImportBatchRecord {
  id: string;
  timestamp: string;
  source: string;
  requested: number;
  inserted: number;
  duplicates: number;
  invalid: number;
  retries: number;
  status: 'completed' | 'partial' | 'failed';
  error?: string;
}

export interface BankStorageStats {
  engine: 'sqlite';
  dbPath: string;
  dbBytes: number;
  walBytes: number;
  totalMcqs: number;
  totalOneLiners: number;
  totalResponses: number;
  indexCount: number;
}

export interface Expansion200kLevelStats {
  id: string;
  academicLevel: string;
  collection: string;
  target: number;
  actual: number;
  fiveOptionCount: number;
  remaining: number;
  pct: number;
}

export interface Expansion200kBankStats {
  existingTarget: number;
  existingActual: number;
  expansionTarget: number;
  expansionActual: number;
  combinedTarget: number;
  combinedActual: number;
  combinedPublished: number;
  remainingTo200k: number;
  pct: number;
  fourOptionCount: number;
  fiveOptionCount: number;
  byLevel: Expansion200kLevelStats[];
  autoGenState: AutoGenState;
}

export interface BankStatsResponse {
  totalTargetMcqs: number;
  totalTargetOneLiners: number;
  mcqs: {
    total: number;
    generated: number;
    reviewed: number;
    approved: number;
    published: number;
    rejected: number;
    pendingReview: number;
    sampleExcluded: number;
  };
  oneLiners: {
    total: number;
    generated: number;
    reviewed: number;
    approved: number;
    published: number;
    rejected: number;
    pendingReview: number;
    sampleExcluded: number;
  };
  firstYearMbbs: FirstYearMbbsStats;
  mbbs10k?: Mbbs10kBankStats;
  responseAnalytics?: ResponseAnalyticsSummary;
  fcps1OneLiners?: Fcps1OneLinerBankStats;
  masterPlan?: {
    targetTotal: number;
    actualTotal: number;
    sections: MasterSectionStats[];
  };
  expansion200k?: Expansion200kBankStats;
  storageStats?: BankStorageStats;
  importBatches?: ImportBatchRecord[];
  autoGenState?: AutoGenState;
  duplicatesBlocked: number;
  byCollection: Record<string, { actual: number; target: number; type: 'mcq' | 'oneliner' }>;
  byAcademicLevel: Record<string, { mcqs: number; oneLiners: number }>;
  bySpecialty: Record<string, { mcqs: number; oneLiners: number }>;
  bySubject?: Record<string, { mcqs: number; oneLiners: number }>;
  byDifficulty?: Record<string, number>;
  byTopic: Record<string, { mcqs: number; oneLiners: number }>;
  jobs: GenerationJob[];
  generationHistory: GenerationHistoryRecord[];
}

export interface SubscriptionPlanConfig {
  id: string;
  name: string;
  durationDays: number;
  pricePkr: number;
  description: string;
  active: boolean;
}

export interface SubscriptionPaymentRequest {
  id: string;
  subscriberKey: string;
  customerName: string;
  customerEmail: string;
  planId: string;
  planName: string;
  amountPkr: number;
  durationDays: number;
  paymentMethod: 'Easypaisa';
  transactionId: string;
  screenshotDataUrl: string;
  status: 'pending' | 'verified' | 'rejected';
  submittedAt: string;
  reviewedAt?: string;
  adminNote?: string;
}

export interface SubscriptionRecord {
  id: string;
  subscriberKey: string;
  customerName: string;
  customerEmail: string;
  planId: string;
  planName: string;
  amountPkr: number;
  status: 'active' | 'expired' | 'revoked';
  startDate: string;
  expiresAt: string;
  paymentRequestId?: string;
  transactionId?: string;
  updatedAt: string;
}

export interface UserSubscriptionStatusResponse {
  isPremium: boolean;
  isOwner?: boolean;
  planLabel?: string;
  activeSubscription: SubscriptionRecord | null;
  subscriptions: SubscriptionRecord[];
  paymentRequests: SubscriptionPaymentRequest[];
  plans: SubscriptionPlanConfig[];
}

export interface SubjectAnalyticsRow {
  course: string;
  academicLevel: string;
  subject: string;
  totalMcqs: number;
  publishedMcqs: number;
  freeMcqs: number;
  premiumMcqs: number;
  unclassifiedMcqs: number;
  attemptedCount: number;
  correctCount: number;
  incorrectCount: number;
  accuracyPct: number;
}

export interface SubjectAnalyticsResponse {
  rows: SubjectAnalyticsRow[];
  totals: {
    totalMcqs: number;
    publishedMcqs: number;
    unclassifiedMcqs: number;
    attemptedCount: number;
    correctCount: number;
    accuracyPct: number;
  };
}

export interface UnfinishedExamState {
  questions: McqItem[];
  answers: Record<string, number>;
  negativeMarking: boolean;
  startTime: number;
  remainingSec: number;
}

export interface AppState {
  activeTab: NavTab;
  darkMode: boolean;
  user: UserProfile;
  topics: Record<string, TopicItem[]>;
  mcqs: McqItem[];
  oneLiners: OneLinerItem[];
  library: LibraryBook[];
  flashcards: FlashcardItem[];
  postgradCases: PostgradCase[];
  userAnswers: UserAnswerRecord[];
  examAttempts: ExamAttemptRecord[];
  bookmarks: {
    mcqs: string[];
    oneLiners: string[];
    topics: string[];
  };
  reportedMcqs: Array<{ mcqId: string; reason: string; timestamp: string }>;
  notes: NoteRecord[];
  logbook: LogbookEntry[];
  studySessions: Array<{ minutes: number; timestamp: string }>;
  searchHistory: string[];
  aiMessages: AiChatMessage[];
  uploadedDocs: UploadedDoc[];
  pendingQuestions: PendingQuestionItem[];
  generationHistory: GenerationHistoryRecord[];
  duplicatesBlocked: number;
  unfinishedExam: UnfinishedExamState | null;
}

export type StudyRoomKind = 'duo' | 'group';

export type StudyRoomCategory =
  | '1st Year MBBS'
  | '2nd Year MBBS'
  | '3rd Year MBBS'
  | '4th Year MBBS'
  | 'Final Year MBBS'
  | 'FCPS Part 1'
  | 'FCPS Part 2'
  | 'Postgraduate Surgery'
  | 'Postgraduate Medicine'
  | 'General Medical';

export type SoundCategory = 'Nature Sounds' | 'Study Ambience' | 'Relaxation';

export interface StudyAccountPublic {
  id: string;
  name: string;
  email: string;
  academicLevel: string;
  createdAt: string;
  lastSeenAt: string;
}

export interface StudyAuthResponse {
  token: string;
  account: StudyAccountPublic;
}

export interface FocusSessionRecord {
  id: string;
  userId: string;
  userName: string;
  roomId?: string;
  roomName?: string;
  mode: 'solo' | 'duo' | 'group';
  phase: 'focus' | 'break';
  plannedMinutes: number;
  focusedSeconds: number;
  completedPomodoros: number;
  subjectTag: string;
  goalText?: string;
  startedAt: string;
  endedAt: string;
}

export interface StudyGoalItem {
  id: string;
  text: string;
  completed: boolean;
  createdBy: string;
  createdAt: string;
}

export interface SoundTrackSetting {
  soundId: string;
  volume: number;
  loop: boolean;
}

export interface FavoriteSoundMix {
  id: string;
  name: string;
  tracks: SoundTrackSetting[];
  createdAt: string;
}

export interface UserSoundPreferences {
  masterVolume: number;
  activeTracks: SoundTrackSetting[];
  favorites: FavoriteSoundMix[];
  updatedAt: string;
}

export type RoomMemberRole = 'owner' | 'moderator' | 'member';
export type RoomStudyStatus = 'studying' | 'on_break' | 'idle';

export interface RoomMember {
  userId: string;
  name: string;
  email: string;
  academicLevel: string;
  role: RoomMemberRole;
  online: boolean;
  status: RoomStudyStatus;
  focusedSecondsToday: number;
  joinedAt: string;
  lastActiveAt: string;
  active: boolean;
}

export interface SynchronizedTimerState {
  phase: 'focus' | 'break';
  status: 'idle' | 'running' | 'paused';
  focusMinutes: number;
  breakMinutes: number;
  remainingSecAtAnchor: number;
  anchorTimestampMs: number | null;
  completedCycles: number;
  cycleVersion: number;
  updatedBy: string;
}

export interface RoomChatMessage {
  id: string;
  userId: string;
  userName: string;
  text: string;
  kind: 'chat' | 'system';
  timestamp: string;
}

export interface StudyRoomRecord {
  id: string;
  code: string;
  kind: StudyRoomKind;
  name: string;
  category: StudyRoomCategory;
  visibility: 'public' | 'private';
  hasPasscode: boolean;
  maxParticipants: number;
  ownerId: string;
  members: RoomMember[];
  timer: SynchronizedTimerState;
  goals: StudyGoalItem[];
  messages: RoomChatMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface FocusDashboardSummary {
  todaySeconds: number;
  todayMinutes: number;
  weeklyMinutes: number;
  totalMinutes: number;
  completedPomodoros: number;
  streakDays: number;
  weeklyBreakdown: Array<{ date: string; label: string; minutes: number; pomodoros: number }>;
  recentSessions: FocusSessionRecord[];
  personalGoals: StudyGoalItem[];
  groupActivity: Array<{
    roomId: string;
    roomName: string;
    roomCode: string;
    kind: StudyRoomKind;
    category: StudyRoomCategory;
    onlineCount: number;
    memberCount: number;
    completedCycles: number;
  }>;
  soundPreferences: UserSoundPreferences;
}

export type InstituteType =
  | 'Medical College'
  | 'Teaching Hospital'
  | 'Postgraduate Institute'
  | 'Medical University'
  | 'Research Center'
  | 'Dental & Allied Institute';

export type InstituteSector =
  | 'Public'
  | 'Private'
  | 'Military / Federal'
  | 'Trust / Semi-Government';

export interface InstituteInput {
  name: string;
  shortCode?: string;
  type?: string;
  sector?: string;
  city?: string;
  provinceOrState?: string;
  country?: string;
  affiliation?: string;
  recognizedBy?: string;
  establishedYear?: number | string;
  annualIntake?: number | string;
  website?: string;
  email?: string;
  phone?: string;
  notes?: string;
}

export interface InstituteRecord {
  id: string;
  name: string;
  shortCode: string;
  type: InstituteType;
  sector: InstituteSector;
  city: string;
  provinceOrState: string;
  country: string;
  affiliation: string;
  recognizedBy: string;
  establishedYear?: number;
  annualIntake?: number;
  website?: string;
  email?: string;
  phone?: string;
  notes?: string;
  fingerprint: string;
  createdAt: string;
  updatedAt: string;
}

export interface InstituteRowIssue {
  rowIndex: number;
  name: string;
  errors: string[];
  raw: Record<string, unknown>;
}

export interface InstituteDuplicateIssue {
  rowIndex: number;
  name: string;
  city: string;
  country: string;
  existingId: string;
  reason: string;
}

export interface InstituteUploadBatchResult {
  requested: number;
  valid: number;
  insertedCount: number;
  failedCount: number;
  duplicateCount: number;
  totalInDb: number;
  insertedItems: InstituteRecord[];
  failedRows: InstituteRowIssue[];
  duplicateRows: InstituteDuplicateIssue[];
}

export interface InstituteQueryResponse {
  items: InstituteRecord[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  facets: {
    types: Array<{ value: string; count: number }>;
    sectors: Array<{ value: string; count: number }>;
    countries: Array<{ value: string; count: number }>;
    cities: Array<{ value: string; count: number }>;
  };
}

export interface InstituteStatsResponse {
  total: number;
  byType: Record<string, number>;
  bySector: Record<string, number>;
  byCountry: Record<string, number>;
  lastUpdatedAt: string | null;
}

