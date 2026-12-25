import 'dotenv/config';
import express from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { GoogleGenAI as GoogleGenAIType } from '@google/genai';
import { WebSocket, WebSocketServer } from 'ws';
import {
  difficultyFromLevel,
  QuestionBankStore,
} from './server/questionBankStore.ts';
import {
  getFirstYearApprovedBookText,
  getFirstYearSubjectSpec,
  pickNextFirstYearPlanSlice,
} from './server/firstYearPlanner.ts';
import { MASTER_100K_SECTIONS, pickNextMasterPlanSlice } from './server/masterPlanner.ts';
import { SubscriptionStore } from './server/subscriptionStore.ts';
import { StudyRoomStore } from './server/studyRoomStore.ts';
import { InstituteStore } from './server/instituteStore.ts';
import {
  AdminAuthManager,
  clearAdminSessionCookie,
  clearStudySessionCookie,
  extractBearerToken,
  parseCookieHeader,
  setAdminSessionCookie,
  setStudySessionCookie,
  STUDY_SESSION_COOKIE,
} from './server/adminAuth.ts';
import { parseInstitutePayload } from './src/utils/instituteParser.ts';
import {
  isPremiumAcademicLevel,
  isPremiumCollection,
  isPremiumMcq,
  redactLockedMcq,
} from './src/utils/subscriptionAccess.ts';
import { normalizeFirstYearSubject } from './src/data/firstYearMbbs.ts';
import {
  getFcps1OneLinerSubjectSpec,
  normalizeFcps1OneLinerSubject,
  pickNextFcps1OneLinerSlice,
} from './src/data/fcps1OneLinerPlan.ts';
// bulkImportParser loaded dynamically inside /api/bank/import-bulk
import type {
  McqAccessTier,
  McqBankBatch,
  McqClassificationStatus,
  McqCourse,
  McqItem,
  OneLinerItem,
  QuestionWorkflowStatus,
  StudyAccountPublic,
  StudyRoomRecord,
} from './src/types/medical.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

const store = new QuestionBankStore(path.resolve(__dirname, 'data', 'medsurge_bank.json'), {
  deferBootstrap: true,
});
const subscriptionStore = new SubscriptionStore(
  path.resolve(__dirname, 'data', 'medsurge_subscriptions.json')
);
const studyRoomStore = new StudyRoomStore(
  path.resolve(__dirname, 'data', 'medsurg_study_rooms.json')
);
const instituteStore = new InstituteStore(
  path.resolve(__dirname, 'data', 'medsurge_institutes.json')
);
const adminAuth = new AdminAuthManager(
  path.resolve(__dirname, 'data', 'medsurge_admin.json'),
  process.env.ADMIN_PASSCODE
);
const activeJobRunners = new Set<string>();
let autonomousLoopRunning = false;
let fcps1OneLinerLoopRunning = false;

async function getAiClient(): Promise<GoogleGenAIType> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured in environment secrets.');
  }
  const { GoogleGenAI } = await import('@google/genai');
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractReadableError(error: unknown): { status: number; message: string } {
  const raw = error instanceof Error ? error.message : String(error || 'Unknown AI error.');
  if (raw.includes('GEMINI_API_KEY')) {
    return { status: 503, message: 'GEMINI_API_KEY is not configured in environment secrets.' };
  }
  try {
    const parsed = JSON.parse(raw);
    const code = Number(parsed?.error?.code) || 500;
    const msg = String(parsed?.error?.message || raw);
    if (code === 503 || msg.includes('UNAVAILABLE')) {
      return {
        status: 503,
        message: 'The AI model is temporarily experiencing high demand. Please try again in a moment.',
      };
    }
    if (code === 429 || msg.includes('RESOURCE_EXHAUSTED')) {
      return { status: 429, message: 'AI rate limit reached. Please wait a few seconds and retry.' };
    }
    return { status: code >= 400 && code < 600 ? code : 500, message: msg };
  } catch {
    return { status: 500, message: raw };
  }
}

async function withGeminiRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient = msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('429');
      if (!isTransient || attempt === maxRetries) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 700 * Math.pow(2, attempt)));
    }
  }
  throw lastError;
}

async function generateChunkWithGemini(params: {
  collection: string;
  academicLevel: string;
  specialty: string;
  subject: string;
  topic: string;
  type: 'mcq' | 'oneliner';
  difficultyLevel: number;
  questionType: string;
  chunkSize: number;
  avoidSamples: string[];
}): Promise<Array<Record<string, unknown>>> {
  const [{ Type }, ai] = await Promise.all([import('@google/genai'), getAiClient()]);
  const diffMap: Record<number, string> = {
    1: 'Easy (Basic recall and core definitions)',
    2: 'Moderate (Applied physiology/pathology and standard clinical vignettes)',
    3: 'Difficult (FCPS / Multi-step clinical reasoning and management priorities)',
    4: 'Very Difficult (Postgraduate / FCPS Part 2 operative & diagnostic decision-making)',
  };

  const avoidList = params.avoidSamples
    .slice(0, 35)
    .map((s) => `- ${String(s).slice(0, 140)}`)
    .join('\n');

  const focusContext = [
    params.specialty ? `Specialty: "${params.specialty}"` : '',
    params.subject ? `Subject: "${params.subject}"` : '',
    params.topic ? `Topic focus: "${params.topic}"` : '',
  ]
    .filter(Boolean)
    .join(', ');

  if (params.type === 'oneliner') {
    const isFcps1Ol =
      params.collection === 'FCPS1_OneLiners' || params.academicLevel === 'FCPS Part 1';
    const fcpsSpec = isFcps1Ol ? getFcps1OneLinerSubjectSpec(params.subject || params.specialty) : undefined;
    const refsList = fcpsSpec?.references.join(', ') ||
      "Gray's, Snell, Guyton, Robbins, Katzung, Harper, Bailey & Love, Sabiston, ATLS, Harrison, Davidson, Nelson, Ten Teachers, Kanski, Dhingra, Parikh, or Park";

    const response = await withGeminiRetry(() =>
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Generate ${params.chunkSize} unique, high-yield medical One-Liner examination pearls for collection "${params.collection}", academic level "${params.academicLevel}", difficulty "${diffMap[params.difficultyLevel] || diffMap[2]}"${focusContext ? ` (${focusContext})` : ''}.
Every item must contain:
1. A direct examination-oriented question ("question")
2. A precise, verified answer ("answer")
3. A short clinical/mechanistic explanation ("explanation")
4. Concise one-line high-yield exam fact ("fact")
5. High-yield clinical pearl ("pearl")
6. Relevant numerical value or cutoff if applicable, or "N/A" ("numericalValue")
7. Subject ("subject"), specialty ("specialty"), topic ("topic"), and standard verified textbook reference ("reference" from ${refsList}).
Do NOT duplicate or paraphrase any of these existing items (and do not merely swap ages/names/genders):\n${avoidList}`,
        config: {
          systemInstruction: isFcps1Ol
            ? 'You are a senior CPSP FCPS Part 1 examiner and medical professor. Generate accurate, exam-oriented one-liners across Easy, Moderate, Difficult, and Very Difficult tiers with concise explanations, high-yield examination pearls, and textbook references.'
            : 'You are a senior medical educator and FCPS/MBBS examiner creating verified, accurate high-yield one-liners citing standard medical textbooks.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                specialty: { type: Type.STRING },
                subject: { type: Type.STRING },
                topic: { type: Type.STRING },
                question: { type: Type.STRING },
                answer: { type: Type.STRING },
                explanation: { type: Type.STRING },
                numericalValue: { type: Type.STRING },
                fact: { type: Type.STRING },
                pearl: { type: Type.STRING },
                reference: { type: Type.STRING },
              },
              required: [
                'specialty',
                'subject',
                'topic',
                'question',
                'answer',
                'explanation',
                'fact',
                'pearl',
                'reference',
              ],
            },
          },
        },
      })
    );
    const parsed = JSON.parse((response.text ?? '[]').trim());
    return Array.isArray(parsed) ? parsed : [];
  }

  const isFirstYearMcq = params.academicLevel === '1st Year MBBS';
  const fySpec = isFirstYearMcq ? getFirstYearSubjectSpec(params.subject || params.specialty) : undefined;
  const preferFiveOptions = [
    'House Officer / Internship',
    'FCPS Part 2',
    'Postgraduate Surgery',
    'Postgraduate Medicine',
    'Allied Specialties',
  ].includes(params.academicLevel);
  const optCount = preferFiveOptions ? 5 : 4;
  const optLetters = optCount === 5 ? 'A–E (5 options, correctIndex 0-4)' : 'A–D (4 options, correctIndex 0-3)';
  const approvedRefsText = isFirstYearMcq
    ? fySpec?.references.join(', ') || getFirstYearApprovedBookText()
    : 'Gray, Snell, Guyton, Robbins, Katzung, Harper, Bailey & Love, Sabiston, Schwartz, ATLS, Harrison, Davidson, Nelson, Ten Teachers, Kanski, Dhingra, or Park';

  const strictRules = `
STRICT MCQ FORMAT RULES:
- Generate EXACTLY ${optCount} distinct options ${optLetters}, and incorrectExplanations array of ${optCount} strings (one explaining each option).
- Include a concise learningObjective (min 15 chars).
- Cite verified standard textbook/guideline references (${approvedRefsText}) by textbook/chapter/topic ONLY — NEVER invent page numbers.`;

  const response = await withGeminiRetry(() =>
    ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Generate ${params.chunkSize} unique, high-yield Single Best Answer medical MCQs (${optLetters}) for collection "${params.collection}", academic level "${params.academicLevel}", difficulty "${diffMap[params.difficultyLevel] || diffMap[2]}", question style "${params.questionType || 'Mixed clinical & applied'}"${focusContext ? ` (${focusContext})` : ''}.
Every MCQ must contain specialty, subject, topic, subtopic, questionType, clinical vignette/question, ${optCount} distinct answer options, correctIndex, detailed explanation of the correct answer, incorrectExplanations array (${optCount} strings explaining each option), learningObjective, an important examination pearl, and a verified standard textbook/chapter reference (${approvedRefsText}).${strictRules}
Do NOT duplicate or paraphrase any of these existing stems (and do not merely change patient age, name, or gender):\n${avoidList}`,
      config: {
        systemInstruction: isFirstYearMcq
          ? 'You are a senior First Year MBBS professor and university examiner in Anatomy, Histology, Embryology, Neuroanatomy, Physiology, and Biochemistry. Write unambiguous 4-option (A–D) Single Best Answer questions with thorough explanations of both the correct answer and every distractor, high-yield pearls, and verified textbook references without invented page numbers.'
          : 'You are a senior medical examination author and CPSP/university professor for MBBS, House Officer, FCPS Part 1, FCPS Part 2, and Postgraduate Surgery/Medicine. Write unambiguous Single Best Answer clinical/applied questions with thorough option-by-option explanations and verified textbook references.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              specialty: { type: Type.STRING },
              subject: { type: Type.STRING },
              topic: { type: Type.STRING },
              subtopic: { type: Type.STRING },
              questionType: { type: Type.STRING },
              question: { type: Type.STRING },
              options: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              correctIndex: { type: Type.INTEGER },
              explanation: { type: Type.STRING },
              incorrectExplanations: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              learningObjective: { type: Type.STRING },
              pearl: { type: Type.STRING },
              reference: { type: Type.STRING },
            },
            required: [
              'specialty',
              'subject',
              'topic',
              'question',
              'options',
              'correctIndex',
              'explanation',
              'incorrectExplanations',
              'pearl',
              'reference',
            ],
          },
        },
      },
    })
  );

  const parsed = JSON.parse((response.text ?? '[]').trim());
  return Array.isArray(parsed) ? parsed : [];
}

async function runJobInBackground(jobId: string): Promise<void> {
  if (activeJobRunners.has(jobId)) return;
  activeJobRunners.add(jobId);

  try {
    let consecutiveEmptyChunks = 0;
    let stepIndex = 0;

    while (true) {
      const job = store.getJob(jobId);
      if (!job || job.status !== 'running') break;
      if (job.generatedCount >= job.requestedCount) {
        const done = store.updateJob(jobId, { status: 'completed', error: undefined });
        if (done) store.recordJobHistory(done);
        break;
      }

      const isMasterPlanJob =
        job.collection === 'Master_100K_Plan' || job.academicLevel === 'All (100,000 Plan)';
      const isFcps1OneLinerJob =
        !isMasterPlanJob &&
        job.type === 'oneliner' &&
        (job.collection === 'FCPS1_OneLiners' || job.academicLevel === 'FCPS Part 1');
      const isFirstYearJob =
        !isMasterPlanJob && !isFcps1OneLinerJob && job.academicLevel === '1st Year MBBS' && job.type === 'mcq';
      const autoPlanSubject =
        isFirstYearJob &&
        (!job.specialty || job.specialty === 'All' || job.specialty === 'All (10,000 Plan)');
      const autoPlanDiff = isFirstYearJob && (!job.difficultyLevel || job.difficultyLevel === 0);

      const remaining = job.requestedCount - job.generatedCount;
      const chunkSize = isFcps1OneLinerJob ? Math.min(20, remaining) : Math.min(10, remaining);

      let sliceCollection = job.collection;
      let sliceAcademicLevel = job.academicLevel;
      let sliceSubject = job.subject || job.specialty;
      let sliceSpecialty = job.specialty || job.subject;
      let sliceTopic = job.topic;
      let sliceDiff = job.difficultyLevel || 2;
      let sliceQType = job.questionType;

      if (isMasterPlanJob) {
        const masterStats = store.getStats().masterPlan;
        const underQuota = (masterStats?.sections || [])
          .filter((p) => p.actual < p.target)
          .sort((a, b) => a.actual / a.target - b.actual / b.target);
        if (underQuota.length === 0) {
          const done = store.updateJob(jobId, { status: 'completed', error: undefined });
          if (done) store.recordJobHistory(done);
          break;
        }
        const chosenSec = MASTER_100K_SECTIONS.find((s) => s.id === underQuota[0].id)!;
        const masterSlice = pickNextMasterPlanSlice([], stepIndex);
        sliceAcademicLevel =
          chosenSec.academicLevels[stepIndex % chosenSec.academicLevels.length] ||
          chosenSec.defaultAcademicLevel;
        sliceCollection =
          sliceAcademicLevel === 'Allied Specialties' ? 'Allied_Specialties' : chosenSec.collection;
        sliceSubject = chosenSec.subjects[stepIndex % chosenSec.subjects.length] || 'General Medicine';
        sliceSpecialty = sliceSubject;
        sliceTopic = masterSlice?.topic || `${sliceSubject} Clinical Concepts`;
        sliceDiff = [1, 2, 2, 3, 4][stepIndex % 5];
        sliceQType = masterSlice?.questionType || 'Clinical Scenario';
      } else if (isFcps1OneLinerJob) {
        const preferred =
          job.specialty && !job.specialty.startsWith('All') ? job.specialty : undefined;
        const fcpsSlice = pickNextFcps1OneLinerSlice(
          store.getFcps1OneLinerStats(),
          stepIndex,
          preferred
        );
        if (!fcpsSlice) {
          const done = store.updateJob(jobId, { status: 'completed', error: undefined });
          if (done) store.recordJobHistory(done);
          break;
        }
        sliceCollection = 'FCPS1_OneLiners';
        sliceAcademicLevel = 'FCPS Part 1';
        sliceSubject = fcpsSlice.subject;
        sliceSpecialty = fcpsSlice.subject;
        if (!job.topic) sliceTopic = fcpsSlice.topic;
        if (!job.difficultyLevel || job.difficultyLevel === 0) {
          sliceDiff = fcpsSlice.difficultyLevel;
        }
      } else if (isFirstYearJob && (autoPlanSubject || autoPlanDiff)) {
        const plan = pickNextFirstYearPlanSlice(store.getStats().firstYearMbbs, stepIndex);
        if (autoPlanSubject) {
          sliceSubject = plan.subject;
          sliceSpecialty = plan.subject;
          if (!sliceTopic) sliceTopic = plan.topic;
        }
        if (autoPlanDiff) {
          sliceDiff = plan.difficultyLevel;
        }
        if (!sliceQType || sliceQType === 'Mixed Auto') {
          sliceQType = plan.questionType;
        }
      } else if (isFirstYearJob && !sliceTopic) {
        const spec = getFirstYearSubjectSpec(sliceSubject);
        if (spec && spec.topics.length > 0) {
          sliceTopic = spec.topics[stepIndex % spec.topics.length];
        }
      }
      stepIndex++;

      const avoidSamples = store
        .queryQuestions({
          type: job.type,
          specialty: sliceSpecialty && sliceSpecialty !== 'All' ? sliceSpecialty : undefined,
          page: 1,
          pageSize: 35,
        })
        .items.map((r) =>
          r.itemType === 'mcq'
            ? (r.item as McqItem).question
            : (r.item as OneLinerItem).question || (r.item as OneLinerItem).fact
        );

      try {
        const rawItems = await generateChunkWithGemini({
          collection: sliceCollection,
          academicLevel: sliceAcademicLevel,
          specialty: sliceSpecialty,
          subject: sliceSubject,
          topic: sliceTopic,
          type: job.type,
          difficultyLevel: sliceDiff,
          questionType: sliceQType,
          chunkSize,
          avoidSamples,
        });

        // Re-check if user paused while request was in flight
        const latest = store.getJob(jobId);
        if (!latest || latest.status !== 'running') break;

        let acceptedInChunk = 0;
        let blockedInChunk = 0;

        if (job.type === 'oneliner') {
          const cap = Math.max(0, latest.requestedCount - latest.generatedCount);
          const batchPayloads = rawItems.slice(0, cap).map((raw) => {
            const qText = String(raw.question || '').trim();
            const aText = String(raw.answer || '').trim();
            const expText = raw.explanation ? String(raw.explanation).trim() : undefined;
            const factText = String(
              raw.fact || (qText && aText ? `${qText} — ${aText}` : qText)
            ).trim();
            const subj = isFcps1OneLinerJob
              ? normalizeFcps1OneLinerSubject(
                  sliceSubject || String(raw.subject || ''),
                  sliceSpecialty || String(raw.specialty || '')
                )
              : String(raw.subject || sliceSubject || sliceSpecialty || 'General Medicine');
            return {
              collection: sliceCollection,
              academicLevel: sliceAcademicLevel,
              specialty: subj,
              subject: subj,
              topic: String(raw.topic || sliceTopic || 'High-Yield Pearl'),
              question: qText || undefined,
              answer: aText || undefined,
              explanation: expText,
              numericalValue:
                raw.numericalValue && String(raw.numericalValue) !== 'N/A'
                  ? String(raw.numericalValue)
                  : undefined,
              fact: factText,
              pearl: String(raw.pearl || ''),
              reference: String(raw.reference || 'Standard Medical Reference'),
              difficulty: difficultyFromLevel(sliceDiff),
              difficultyLevel: sliceDiff,
              status: 'published' as const,
              bankSource: 'ai_generated' as const,
            };
          });
          const batchRes = store.addOneLinerBatch(batchPayloads, 'ai_generated');
          acceptedInChunk = batchRes.inserted.length;
          blockedInChunk = batchRes.duplicates + batchRes.invalid;
        } else {
          for (const raw of rawItems) {
            if (latest.generatedCount + acceptedInChunk >= latest.requestedCount) break;

            const rawOpts = Array.isArray(raw.options) ? raw.options.map(String).filter(Boolean) : [];
            const opts = rawOpts.length >= 5 ? rawOpts.slice(0, 5) : rawOpts.slice(0, 4);
            if (!raw.question || (opts.length !== 4 && opts.length !== 5)) {
              blockedInChunk++;
              continue;
            }
            const correctIdx = Math.min(Math.max(0, Number(raw.correctIndex) || 0), opts.length - 1);
            const rawIncExp = Array.isArray(raw.incorrectExplanations)
              ? raw.incorrectExplanations.map(String)
              : [];
            const incExp = opts.map((_, i) =>
              rawIncExp[i] || (i === correctIdx ? 'Correct answer.' : 'Incorrect option.')
            );

            const isFirstSlice = sliceAcademicLevel === '1st Year MBBS';
            const targetSubj = isFirstSlice
              ? normalizeFirstYearSubject(
                  autoPlanSubject || isMasterPlanJob ? sliceSubject : String(raw.subject || sliceSubject),
                  autoPlanSubject || isMasterPlanJob ? sliceSpecialty : String(raw.specialty || sliceSpecialty)
                )
              : String(raw.subject || sliceSubject || sliceSpecialty || 'General Medicine');

            const res = store.addMcq(
              {
                collection: sliceCollection,
                academicLevel: sliceAcademicLevel,
                specialty: isFirstSlice
                  ? targetSubj
                  : String(raw.specialty || sliceSpecialty || raw.subject || 'General Medicine'),
                subject: targetSubj,
                topic: String(raw.topic || sliceTopic || 'Core Concept'),
                subtopic: raw.subtopic ? String(raw.subtopic) : undefined,
                questionType: String(raw.questionType || sliceQType || 'Single Best Answer'),
                difficulty: difficultyFromLevel(sliceDiff),
                difficultyLevel: sliceDiff,
                status: 'published',
                bankSource: 'ai_generated',
                bankBatch: opts.length === 5 ? 'expansion_100k' : 'base_100k',
                learningObjective: raw.learningObjective ? String(raw.learningObjective) : undefined,
                question: String(raw.question),
                options: opts,
                correctIndex: correctIdx,
                explanation: String(raw.explanation || ''),
                incorrectExplanations: incExp,
                pearl: String(raw.pearl || ''),
                reference: String(raw.reference || 'Standard Medical Reference'),
              },
              'ai_generated'
            );
            if (res.duplicate || res.validationErrors) blockedInChunk++;
            else acceptedInChunk++;
          }
        }

        const nextGenerated = latest.generatedCount + acceptedInChunk;
        const nextBlocked = latest.duplicatesBlocked + blockedInChunk;

        if (acceptedInChunk === 0) {
          consecutiveEmptyChunks++;
        } else {
          consecutiveEmptyChunks = 0;
        }

        if (nextGenerated >= latest.requestedCount) {
          const completed = store.updateJob(jobId, {
            generatedCount: nextGenerated,
            duplicatesBlocked: nextBlocked,
            status: 'completed',
            error: undefined,
          });
          if (completed) store.recordJobHistory(completed);
          break;
        }

        if (consecutiveEmptyChunks >= 3) {
          const interrupted = store.updateJob(jobId, {
            generatedCount: nextGenerated,
            duplicatesBlocked: nextBlocked,
            status: 'interrupted',
            error:
              'Paused automatically after consecutive duplicate batches. Adjust topic focus and click Resume to continue.',
          });
          if (interrupted) store.recordJobHistory(interrupted);
          break;
        }

        store.updateJob(jobId, {
          generatedCount: nextGenerated,
          duplicatesBlocked: nextBlocked,
          error: undefined,
        });

        // Brief yield between micro-batches to respect rate limits
        await new Promise((r) => setTimeout(r, 350));
      } catch (err) {
        const { message } = extractReadableError(err);
        const cur = store.getJob(jobId);
        if (cur) {
          const haltedStatus = cur.generatedCount > 0 ? 'interrupted' : 'failed';
          const updated = store.updateJob(jobId, {
            status: haltedStatus,
            error: message,
          });
          if (updated) store.recordJobHistory(updated);
        }
        break;
      }
    }
  } finally {
    activeJobRunners.delete(jobId);
  }
}

async function runSingleAutonomousBatch(stepIndex: number): Promise<{ inserted: number; error?: string }> {
  const expStats = store.getExpansion200kStats();
  if (expStats.remainingTo200k === 0) {
    store.updateAutoGenState({ running: false, activeSection: 'Completed (200,000)', lastError: undefined });
    return { inserted: 0 };
  }

  const { ensure200kBankPopulated } = await import('./server/expansion200kPopulator.ts');
  const report = await ensure200kBankPopulated(store, {
    batchSize: 500,
    maxRetries: 3,
    maxItemsToInsert: 500,
    yieldBetweenBatches: true,
  });
  return { inserted: report.inserted };
}

async function startAutonomousMasterLoop(): Promise<void> {
  if (autonomousLoopRunning) return;
  autonomousLoopRunning = true;

  try {
    for (const job of store.getInterruptedJobs()) {
      store.updateJob(job.id, { status: 'running', error: undefined });
      void runJobInBackground(job.id);
    }

    if (store.getExpansion200kStats().remainingTo200k > 0) {
      const { ensure200kBankPopulated } = await import('./server/expansion200kPopulator.ts');
      await ensure200kBankPopulated(store, {
        batchSize: 500,
        maxRetries: 3,
        yieldBetweenBatches: true,
      });
    }
  } finally {
    autonomousLoopRunning = false;
    store.updateAutoGenState({ running: false });
  }
}

async function runSingleFcps1OneLinerBatch(
  stepIndex: number,
  preferredSubject?: string
): Promise<{ inserted: number; duplicates: number; invalid: number; error?: string }> {
  const stats = store.getFcps1OneLinerStats();
  const slice = pickNextFcps1OneLinerSlice(stats, stepIndex, preferredSubject);
  if (!slice) {
    store.updateFcps1OneLinerAutoGenState({
      running: false,
      activeSection: 'Completed (10,000)',
      lastError: undefined,
    });
    return { inserted: 0, duplicates: 0, invalid: 0 };
  }

  store.updateFcps1OneLinerAutoGenState({
    running: true,
    activeSection: slice.subject,
    lastRunAt: new Date().toISOString(),
  });

  const avoidSamples = store
    .queryFcps1OneLiners({ subject: slice.subject, page: 1, pageSize: 35 })
    .items.map((o) => o.question || o.fact);

  try {
    const rawItems = await generateChunkWithGemini({
      collection: 'FCPS1_OneLiners',
      academicLevel: 'FCPS Part 1',
      specialty: slice.subject,
      subject: slice.subject,
      topic: slice.topic,
      type: 'oneliner',
      difficultyLevel: slice.difficultyLevel,
      questionType: 'One-Liner',
      chunkSize: 15,
      avoidSamples,
    });

    const payloads = rawItems.map((raw) => {
      const qText = String(raw.question || '').trim();
      const aText = String(raw.answer || '').trim();
      const expText = raw.explanation ? String(raw.explanation).trim() : undefined;
      const factText = String(raw.fact || (qText && aText ? `${qText} — ${aText}` : qText)).trim();
      return {
        collection: 'FCPS1_OneLiners',
        academicLevel: 'FCPS Part 1',
        specialty: slice.subject,
        subject: slice.subject,
        topic: String(raw.topic || slice.topic || 'High-Yield Pearl'),
        question: qText || undefined,
        answer: aText || undefined,
        explanation: expText,
        numericalValue:
          raw.numericalValue && String(raw.numericalValue) !== 'N/A'
            ? String(raw.numericalValue)
            : undefined,
        fact: factText,
        pearl: String(raw.pearl || ''),
        reference: String(raw.reference || slice.references[0] || 'Standard CPSP Reference'),
        difficulty: slice.difficulty,
        difficultyLevel: slice.difficultyLevel,
        status: 'published' as const,
        bankSource: 'ai_generated' as const,
      };
    });

    const batchRes = store.addOneLinerBatch(payloads, 'ai_generated');
    const prev = store.getFcps1OneLinerAutoGenState();
    store.updateFcps1OneLinerAutoGenState({
      running: true,
      activeSection: slice.subject,
      lastRunAt: new Date().toISOString(),
      lastError: undefined,
      batchesCompleted: prev.batchesCompleted + 1,
      insertedCount: prev.insertedCount + batchRes.inserted.length,
    });

    return {
      inserted: batchRes.inserted.length,
      duplicates: batchRes.duplicates,
      invalid: batchRes.invalid,
    };
  } catch (err) {
    const { message } = extractReadableError(err);
    store.updateFcps1OneLinerAutoGenState({
      running: false,
      activeSection: slice.subject,
      lastRunAt: new Date().toISOString(),
      lastError: message,
    });
    return { inserted: 0, duplicates: 0, invalid: 0, error: message };
  }
}

async function startAutonomousFcps1OneLinerLoop(): Promise<void> {
  if (fcps1OneLinerLoopRunning) return;

  try {
    const { ensureFcps1OneLinerBankPopulated } = await import('./server/fcps1BankPopulator.ts');
    await ensureFcps1OneLinerBankPopulated(store, { batchSize: 400, maxRetries: 3 });
  } catch (err) {
    console.error('FCPS Part 1 curated populator failed:', err);
  }

  const postStats = store.getFcps1OneLinerStats();
  if (postStats.remaining === 0) {
    store.updateFcps1OneLinerAutoGenState({
      enabled: true,
      running: false,
      activeSection: 'Completed (10,000)',
      lastError: undefined,
      targetTotal: postStats.target,
    });
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    store.updateFcps1OneLinerAutoGenState({
      running: false,
      lastError:
        'GEMINI_API_KEY not configured — configure secret to enable continuous FCPS Part 1 One-Liner generation.',
    });
    return;
  }

  fcps1OneLinerLoopRunning = true;
  let step = store.getFcps1OneLinerAutoGenState().batchesCompleted;

  try {
    while (store.getFcps1OneLinerAutoGenState().enabled) {
      const slice = pickNextFcps1OneLinerSlice(store.getFcps1OneLinerStats(), step);
      if (!slice) break;

      const result = await runSingleFcps1OneLinerBatch(step);
      step++;
      if (result.error) {
        const waitMs = result.error.includes('GEMINI_API_KEY') ? 60000 : 12000;
        await new Promise((r) => setTimeout(r, waitMs));
      } else {
        await new Promise((r) => setTimeout(r, 1500));
      }
    }
  } finally {
    fcps1OneLinerLoopRunning = false;
    store.updateFcps1OneLinerAutoGenState({ running: false });
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: '16mb' }));

  const redactPublicAnalytics = (
    analytics: ReturnType<typeof store.getResponseAnalytics> | undefined,
    isAdminReq: boolean
  ) => {
    if (!analytics || isAdminReq) return analytics;
    return {
      ...analytics,
      recentUsers: analytics.recentUsers.map((u) => ({
        ...u,
        userEmail: undefined,
      })),
    };
  };

  const extractStudyTokenEarly = (req: express.Request): string => {
    const auth = req.headers.authorization || '';
    if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
    const headerToken = req.headers['x-study-token'];
    if (typeof headerToken === 'string' && headerToken.trim()) {
      return headerToken.trim();
    }
    const cookies = parseCookieHeader(req.headers.cookie);
    return cookies[STUDY_SESSION_COOKIE] || '';
  };

  const resolveCallerEntitlement = (req: express.Request) => {
    const adminToken = extractBearerToken(req);
    const isOwner = adminAuth.verifyToken(adminToken);
    const studyToken = extractStudyTokenEarly(req);
    const studyAccount = studyToken ? studyRoomStore.getAccountByToken(studyToken) : null;
    const subStatus = studyAccount
      ? subscriptionStore.getUserSubscriptionStatus(studyAccount.email, studyAccount.name)
      : null;
    const hasActivePremium = isOwner || Boolean(subStatus?.isPremium);
    return { isOwner, hasActivePremium, studyAccount };
  };

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, bankReady: store.isReady() });
  });

  app.use('/api', async (req, _res, next) => {
    if (req.path === '/health') {
      next();
      return;
    }
    try {
      await store.ensureReady();
      next();
    } catch (err) {
      next(err);
    }
  });

  // Administrator Authentication Endpoints
  app.get('/api/admin/auth/status', (req, res) => {
    const token = extractBearerToken(req);
    const authenticated = adminAuth.verifyToken(token);
    res.json({
      ...adminAuth.getStatus(),
      authenticated,
      ownerAuthenticated: authenticated,
    });
  });

  app.post('/api/admin/auth/claim', (req, res) => {
    const passcode = String(req.body?.passcode || '');
    const result = adminAuth.claim(passcode);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error, statusInfo: adminAuth.getStatus() });
      return;
    }
    setAdminSessionCookie(req, res, result.token);
    res.status(201).json({
      token: result.token,
      expiresAt: result.expiresAt,
      statusInfo: { ...adminAuth.getStatus(), authenticated: true, ownerAuthenticated: true },
    });
  });

  app.post('/api/admin/auth/login', (req, res) => {
    const passcode = String(req.body?.passcode || '');
    const result = adminAuth.login(passcode);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error, statusInfo: adminAuth.getStatus() });
      return;
    }
    setAdminSessionCookie(req, res, result.token);
    res.json({
      token: result.token,
      expiresAt: result.expiresAt,
      statusInfo: { ...adminAuth.getStatus(), authenticated: true, ownerAuthenticated: true },
    });
  });

  app.post('/api/admin/auth/logout', (req, res) => {
    adminAuth.revokeToken(extractBearerToken(req));
    clearAdminSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.get('/api/admin/auth/me', adminAuth.requireAdminMiddleware, (_req, res) => {
    res.json({
      authenticated: true,
      ownerAuthenticated: true,
      statusInfo: { ...adminAuth.getStatus(), authenticated: true, ownerAuthenticated: true },
    });
  });

  // SQLite Database Health & Backup Endpoints (Admin Only)
  app.get('/api/admin/db/health', adminAuth.requireAdminMiddleware, (_req, res) => {
    res.json(store.checkIntegrity());
  });

  app.post('/api/admin/db/backup', adminAuth.requireAdminMiddleware, (_req, res) => {
    try {
      const backup = store.createBackup();
      res.status(201).json({ backup, integrity: store.checkIntegrity() });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to create SQLite backup.',
      });
    }
  });

  app.get('/api/admin/db/backup/download', adminAuth.requireAdminMiddleware, (req, res) => {
    try {
      const requested = req.query.file ? String(req.query.file) : '';
      let filePath = requested ? store.getBackupFilePath(requested) : null;
      let filename = requested;
      if (!filePath) {
        const existing = store.listBackups();
        if (existing.length > 0) {
          filename = existing[0].filename;
          filePath = store.getBackupFilePath(filename);
        } else {
          const created = store.createBackup();
          filename = created.filename;
          filePath = store.getBackupFilePath(filename);
        }
      }
      if (!filePath) {
        res.status(404).json({ error: 'Backup file not found.' });
        return;
      }
      res.download(filePath, filename);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to download backup.',
      });
    }
  });

  // Persistent Mega Question Bank APIs
  app.get('/api/bank/stats', (req, res) => {
    const isAdminReq = adminAuth.verifyToken(extractBearerToken(req));
    const stats = store.getStats();
    res.json({
      ...stats,
      responseAnalytics: redactPublicAnalytics(stats.responseAnalytics, isAdminReq),
    });
  });

  app.get('/api/bank/questions', (req, res) => {
    const { isOwner, hasActivePremium } = resolveCallerEntitlement(req);
    const q = req.query;
    const ids = q.ids
      ? String(q.ids)
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : undefined;
    const excludeIds = q.excludeIds
      ? String(q.excludeIds)
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : undefined;

    const requestedStatus = q.status ? String(q.status) : undefined;
    const effectiveStatus = isOwner ? requestedStatus : 'published';
    const requestedClassification = q.classificationStatus
      ? (String(q.classificationStatus) as McqClassificationStatus | 'All')
      : undefined;
    const effectiveClassification: McqClassificationStatus | 'All' = isOwner
      ? requestedClassification || 'valid'
      : 'valid';

    const result = store.queryQuestions({
      type: (q.type as 'mcq' | 'oneliner' | 'all') || 'all',
      course: q.course ? String(q.course) : undefined,
      collection: q.collection ? String(q.collection) : undefined,
      academicLevel: q.academicLevel ? String(q.academicLevel) : undefined,
      specialty: q.specialty ? String(q.specialty) : undefined,
      subject: q.subject ? String(q.subject) : undefined,
      chapter: q.chapter ? String(q.chapter) : undefined,
      topic: q.topic ? String(q.topic) : undefined,
      difficulty: q.difficulty ? String(q.difficulty) : undefined,
      difficultyLevel: q.difficultyLevel ? Number(q.difficultyLevel) : undefined,
      status: effectiveStatus,
      accessTier: q.accessTier ? (String(q.accessTier) as McqAccessTier | 'All') : undefined,
      classificationStatus: effectiveClassification,
      bankBatch: q.bankBatch ? (String(q.bankBatch) as McqBankBatch | 'All') : undefined,
      optionsCount: q.optionsCount ? Number(q.optionsCount) : undefined,
      ids,
      excludeIds,
      random: q.random === '1' || q.random === 'true',
      q: q.q ? String(q.q) : undefined,
      page: q.page ? Number(q.page) : 1,
      pageSize: q.pageSize ? Number(q.pageSize) : 25,
    });

    const items = result.items.map((row) => {
      if (row.itemType !== 'mcq') return row;
      const mcq = row.item as McqItem;
      if (!isOwner && !hasActivePremium && isPremiumMcq(mcq)) {
        return { ...row, item: redactLockedMcq(mcq) };
      }
      return { ...row, item: { ...mcq, accessLocked: false } };
    });

    res.json({ ...result, items });
  });

  app.get('/api/bank/questions/:id', (req, res) => {
    const { isOwner, hasActivePremium } = resolveCallerEntitlement(req);
    const mcq = store.getMcqById(req.params.id, { includeUnpublished: isOwner });
    if (!mcq) {
      res.status(404).json({ error: `MCQ ${req.params.id} not found.` });
      return;
    }
    if (!isOwner && mcq.classificationStatus === 'unclassified') {
      res.status(404).json({ error: `MCQ ${req.params.id} is not published in a valid subject collection.` });
      return;
    }
    if (!isOwner && !hasActivePremium && isPremiumMcq(mcq)) {
      const lockReason =
        'This MCQ is part of the MedSurge Pro Premium bank (FCPS / Postgraduate). Sign in with a Premium account or upgrade to unlock the full answer key, explanation, and clinical pearl.';
      res.status(403).json({
        error: lockReason,
        accessLocked: true,
        lockReason,
        item: redactLockedMcq(mcq, lockReason),
      });
      return;
    }
    res.json({ item: { ...mcq, accessLocked: false } });
  });

  app.post('/api/bank/exam-paper', (req, res) => {
    const { isOwner, hasActivePremium } = resolveCallerEntitlement(req);
    const body = req.body ?? {};
    const reqLevel = body.academicLevel ? String(body.academicLevel) : undefined;
    const reqCollection = body.collection ? String(body.collection) : undefined;
    const reqTier = body.accessTier ? (String(body.accessTier) as McqAccessTier | 'All') : undefined;

    if (
      !isOwner &&
      !hasActivePremium &&
      (isPremiumAcademicLevel(reqLevel) || isPremiumCollection(reqCollection) || reqTier === 'premium')
    ) {
      res.status(403).json({
        error: 'Premium subscription required to generate timed exams for this academic level or tier.',
        accessLocked: true,
      });
      return;
    }

    const questions = store.sampleExamPaper({
      academicLevel: reqLevel,
      collection: reqCollection,
      specialty: body.specialty ? String(body.specialty) : undefined,
      subject: body.subject ? String(body.subject) : undefined,
      topic: body.topic ? String(body.topic) : undefined,
      difficulty: body.difficulty ? String(body.difficulty) : undefined,
      difficultyLevel: body.difficultyLevel ? Number(body.difficultyLevel) : undefined,
      accessTier: !isOwner && !hasActivePremium ? 'free' : reqTier,
      bankBatch: body.bankBatch ? (String(body.bankBatch) as McqBankBatch | 'All') : undefined,
      optionsCount: body.optionsCount ? Number(body.optionsCount) : undefined,
      excludeIds: Array.isArray(body.excludeIds) ? body.excludeIds.map(String) : undefined,
      count: body.count ? Number(body.count) : 10,
    });
    res.json({ questions, totalMatched: questions.length });
  });

  app.get('/api/bank/storage', adminAuth.requireAdminMiddleware, (_req, res) => {
    res.json({
      storageStats: store.getStorageStats(),
      expansion200k: store.getExpansion200kStats(),
      importBatches: store.getImportBatches(30),
    });
  });

  app.post('/api/bank/populate-200k', adminAuth.requireAdminMiddleware, async (req, res) => {
    try {
      const batchSize = req.body?.batchSize ? Number(req.body.batchSize) : 500;
      const { ensure200kBankPopulated } = await import('./server/expansion200kPopulator.ts');
      const report = await ensure200kBankPopulated(store, {
        batchSize,
        maxRetries: 3,
        yieldBetweenBatches: true,
      });
      res.json({
        report,
        expansion200k: store.getExpansion200kStats(),
        storageStats: store.getStorageStats(),
        stats: store.getStats(),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to populate 200,000 MCQ bank.',
      });
    }
  });

  app.post('/api/bank/duplicates/scan', adminAuth.requireAdminMiddleware, (_req, res) => {
    res.json(store.detectDuplicates());
  });

  app.post('/api/bank/duplicates/clean', adminAuth.requireAdminMiddleware, (_req, res) => {
    const cleaned = store.removeDuplicates();
    res.json({ ...cleaned, stats: store.getStats() });
  });

  app.post('/api/bank/responses', (req, res) => {
    const body = req.body ?? {};
    const mcqId = typeof body.mcqId === 'string' ? body.mcqId.trim() : '';
    const selectedIndex = Number(body.selectedIndex);
    if (!mcqId || !Number.isInteger(selectedIndex) || selectedIndex < 0 || selectedIndex > 4) {
      res.status(400).json({ error: 'Valid mcqId and selectedIndex (0-4) are required.' });
      return;
    }
    const saved = store.recordMcqResponse({
      mcqId,
      selectedIndex,
      mode: body.mode === 'exam' ? 'exam' : 'practice',
      userId: typeof body.userId === 'string' ? body.userId : undefined,
      userName: typeof body.userName === 'string' ? body.userName : undefined,
      userEmail: typeof body.userEmail === 'string' ? body.userEmail : undefined,
    });
    if (!saved) {
      res.status(404).json({ error: `MCQ ${mcqId} not found.` });
      return;
    }
    res.status(201).json(saved);
  });

  app.post('/api/bank/questions', adminAuth.requireAdminMiddleware, (req, res) => {
    const { itemType = 'mcq', item } = req.body ?? {};
    if (!item || typeof item !== 'object') {
      res.status(400).json({ error: 'Question payload is required.' });
      return;
    }
    if (itemType === 'oneliner') {
      const result = store.addOneLiner(item as OneLinerItem, item.bankSource || 'curated');
      if (result.duplicate) {
        res.status(409).json({
          error: 'Duplicate or near-duplicate one-liner detected and blocked.',
          duplicatesBlocked: store.getStats().duplicatesBlocked,
        });
        return;
      }
      res.status(201).json({ item: result.added, itemType: 'oneliner' });
      return;
    }

    const result = store.addMcq(item as McqItem, item.bankSource || 'curated');
    if (result.duplicate) {
      res.status(409).json({
        error: 'Duplicate or near-duplicate MCQ detected and blocked.',
        duplicatesBlocked: store.getStats().duplicatesBlocked,
      });
      return;
    }
    if (result.validationErrors) {
      res.status(400).json({
        error: result.validationErrors.join(' '),
        validationErrors: result.validationErrors,
      });
      return;
    }
    res.status(201).json({ item: result.added, itemType: 'mcq' });
  });

  app.patch('/api/bank/questions/:id', adminAuth.requireAdminMiddleware, (req, res) => {
    const { id } = req.params;
    const patch = req.body ?? {};
    const result = store.updateQuestion(id, patch);
    if (!result.updated) {
      res.status(404).json({ error: `Question ${id} not found.` });
      return;
    }
    res.json(result);
  });

  app.patch('/api/admin/mcqs/:id/classify', adminAuth.requireAdminMiddleware, (req, res) => {
    const body = req.body ?? {};
    const updated = store.reclassifyMcq(req.params.id, {
      course: body.course ? (String(body.course) as McqCourse) : undefined,
      collection: body.collection ? (String(body.collection) as McqItem['collection']) : undefined,
      academicLevel: body.academicLevel ? String(body.academicLevel) : undefined,
      subject: body.subject ? String(body.subject) : undefined,
      specialty: body.specialty ? String(body.specialty) : undefined,
      chapter: typeof body.chapter === 'string' ? body.chapter : undefined,
      topic: body.topic ? String(body.topic) : undefined,
      accessTier:
        body.accessTier === 'free' || body.accessTier === 'premium'
          ? (body.accessTier as McqAccessTier)
          : undefined,
      classificationStatus:
        body.classificationStatus === 'valid' || body.classificationStatus === 'unclassified'
          ? (body.classificationStatus as McqClassificationStatus)
          : 'valid',
    });
    if (!updated) {
      res.status(404).json({ error: `MCQ ${req.params.id} not found.` });
      return;
    }
    res.json({ item: updated });
  });

  app.delete('/api/bank/questions/:id', adminAuth.requireAdminMiddleware, (req, res) => {
    const ok = store.deleteQuestion(req.params.id);
    if (!ok) {
      res.status(404).json({ error: `Question ${req.params.id} not found.` });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/bank/questions/bulk-status', adminAuth.requireAdminMiddleware, (req, res) => {
    const { status, ids, fromStatus, type } = req.body ?? {};
    if (!['generated', 'reviewed', 'approved', 'published', 'rejected'].includes(status)) {
      res.status(400).json({ error: 'Valid workflow status is required.' });
      return;
    }
    const updatedCount = store.bulkUpdateStatus(status as QuestionWorkflowStatus, {
      ids: Array.isArray(ids) ? ids.map(String) : undefined,
      fromStatus,
      type,
    });
    res.json({ updatedCount, stats: store.getStats() });
  });

  app.post('/api/bank/import', adminAuth.requireAdminMiddleware, (req, res) => {
    const { items } = req.body ?? {};
    if (!Array.isArray(items)) {
      res.status(400).json({ error: 'Expected JSON array in items.' });
      return;
    }
    const result = store.bulkImportMcqs(items, { source: 'admin_json_import' });
    res.json({ ...result, stats: store.getStats() });
  });

  app.post('/api/bank/import-bulk', adminAuth.requireAdminMiddleware, async (req, res) => {
    const body = req.body ?? {};
    let parsedItems: Array<Partial<McqItem>> = [];
    if (Array.isArray(body.items)) {
      parsedItems = body.items;
    } else if (typeof body.rawText === 'string') {
      const { parseBulkMcqText } = await import('./server/bulkImportParser.ts');
      const parsed = parseBulkMcqText(body.rawText, body.format || 'auto');
      if (parsed.error) {
        res.status(400).json({ error: parsed.error });
        return;
      }
      parsedItems = parsed.items;
    } else {
      res.status(400).json({ error: 'Provide either items array or rawText (JSON/CSV).' });
      return;
    }

    const result = store.bulkImportMcqs(parsedItems, {
      source: body.format === 'csv' ? 'admin_csv_bulk_import' : 'admin_bulk_import',
      batchSize: 250,
      maxRetries: 2,
    });
    res.json({
      ...result,
      expansion200k: store.getExpansion200kStats(),
      stats: store.getStats(),
    });
  });

  app.get('/api/bank/export', adminAuth.requireAdminMiddleware, (req, res) => {
    const type = req.query.type === 'oneliner' ? 'oneliner' : 'mcq';
    const academicLevel = req.query.academicLevel ? String(req.query.academicLevel) : undefined;
    const data = store.exportData(type, academicLevel);
    const levelSlug =
      academicLevel && academicLevel !== 'All'
        ? `_${academicLevel.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`
        : '';
    res.setHeader('Content-Type', 'application/json');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="medsurge_${type === 'oneliner' ? 'oneliners' : 'mcqs'}${levelSlug}.json"`
    );
    res.send(JSON.stringify(data, null, 2));
  });

  app.post('/api/bank/report', (req, res) => {
    const { mcqId, reason } = req.body ?? {};
    if (!mcqId) {
      res.status(400).json({ error: 'mcqId is required.' });
      return;
    }
    store.reportMcq(String(mcqId), String(reason || 'Flagged by learner for review'));
    res.json({ ok: true });
  });

  // Resumable Background Batch Generation Jobs (Admin Only)
  app.post('/api/bank/jobs', adminAuth.requireAdminMiddleware, (req, res) => {
    const {
      collection = 'MBBS_MCQs',
      academicLevel = '4th Year MBBS',
      specialty = 'General Surgery',
      subject = 'General Surgery',
      topic = '',
      type = 'mcq',
      difficultyLevel = 2,
      questionType = 'Clinical Scenario',
      requestedCount = 10,
    } = req.body ?? {};

    const count = Math.min(10000, Math.max(1, Number(requestedCount) || 10));
    const parsedDiff = Number(difficultyLevel);
    const normalizedDiff = parsedDiff === 0 ? 0 : Math.min(4, Math.max(1, parsedDiff || 2));

    const job = store.createJob({
      collection: String(collection),
      academicLevel: String(academicLevel),
      specialty: String(specialty || subject || 'General Medicine'),
      subject: String(subject || specialty || 'General Medicine'),
      topic: String(topic || ''),
      type: type === 'oneliner' ? 'oneliner' : 'mcq',
      difficultyLevel: normalizedDiff,
      questionType: String(questionType || 'Clinical Scenario'),
      requestedCount: count,
    });

    void runJobInBackground(job.id);
    res.status(202).json({ job });
  });

  app.post('/api/bank/jobs/:id/pause', adminAuth.requireAdminMiddleware, (req, res) => {
    const job = store.getJob(req.params.id);
    if (!job) {
      res.status(404).json({ error: 'Job not found.' });
      return;
    }
    const updated = store.updateJob(job.id, { status: 'paused' });
    res.json({ job: updated });
  });

  app.post('/api/bank/jobs/:id/resume', adminAuth.requireAdminMiddleware, (req, res) => {
    const job = store.getJob(req.params.id);
    if (!job) {
      res.status(404).json({ error: 'Job not found.' });
      return;
    }
    if (job.generatedCount >= job.requestedCount) {
      const completed = store.updateJob(job.id, { status: 'completed', error: undefined });
      res.json({ job: completed });
      return;
    }
    const updated = store.updateJob(job.id, { status: 'running', error: undefined });
    void runJobInBackground(job.id);
    res.json({ job: updated });
  });

  // Autonomous 100k Generation Control Endpoints (Admin Only)
  app.post('/api/bank/autogen/toggle', adminAuth.requireAdminMiddleware, (req, res) => {
    const enabled = Boolean(req.body?.enabled);
    const updated = store.updateAutoGenState({
      enabled,
      lastError: enabled ? undefined : store.getAutoGenState().lastError,
    });
    if (enabled) {
      void startAutonomousMasterLoop();
    }
    res.json({ autoGenState: updated });
  });

  app.post('/api/bank/autogen/step', adminAuth.requireAdminMiddleware, async (_req, res) => {
    const step = store.getAutoGenState().batchesCompleted;
    const result = await runSingleAutonomousBatch(step);
    res.json({ ...result, stats: store.getStats() });
  });

  // FCPS Part 1 10,000 One-Liner Question Bank APIs
  app.get('/api/fcps1-oneliners/stats', (_req, res) => {
    res.json(store.getFcps1OneLinerStats());
  });

  app.get('/api/fcps1-oneliners/questions', (req, res) => {
    const q = req.query;
    const ids = q.ids
      ? String(q.ids)
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : undefined;
    const excludeIds = q.excludeIds
      ? String(q.excludeIds)
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : undefined;
    const result = store.queryFcps1OneLiners({
      subject: q.subject ? String(q.subject) : undefined,
      topic: q.topic ? String(q.topic) : undefined,
      difficulty: q.difficulty ? String(q.difficulty) : undefined,
      difficultyLevel: q.difficultyLevel ? Number(q.difficultyLevel) : undefined,
      q: q.q ? String(q.q) : undefined,
      ids,
      excludeIds,
      random: q.random === '1' || q.random === 'true',
      page: q.page ? Number(q.page) : 1,
      pageSize: q.pageSize ? Number(q.pageSize) : 25,
    });
    res.json(result);
  });

  app.post('/api/fcps1-oneliners/challenge', (req, res) => {
    const body = req.body ?? {};
    const result = store.sampleFcps1OneLinerChallenge({
      count: body.count ? Number(body.count) : 50,
      subject: body.subject ? String(body.subject) : 'All',
      difficulty: body.difficulty ? String(body.difficulty) : 'All',
      difficultyLevel: body.difficultyLevel ? Number(body.difficultyLevel) : undefined,
      wrongIds: Array.isArray(body.wrongIds) ? body.wrongIds.map(String) : undefined,
      excludeIds: Array.isArray(body.excludeIds) ? body.excludeIds.map(String) : undefined,
      idsOnly: Array.isArray(body.idsOnly) ? body.idsOnly.map(String) : undefined,
    });
    res.json(result);
  });

  app.post('/api/fcps1-oneliners/autogen/toggle', adminAuth.requireAdminMiddleware, (req, res) => {
    const enabled = Boolean(req.body?.enabled);
    const updated = store.updateFcps1OneLinerAutoGenState({
      enabled,
      lastError: enabled ? undefined : store.getFcps1OneLinerAutoGenState().lastError,
    });
    if (enabled) {
      void startAutonomousFcps1OneLinerLoop();
    }
    res.json({ autoGenState: updated, fcps1OneLiners: store.getFcps1OneLinerStats() });
  });

  app.post('/api/fcps1-oneliners/autogen/step', adminAuth.requireAdminMiddleware, async (req, res) => {
    const step = store.getFcps1OneLinerAutoGenState().batchesCompleted;
    const subject = req.body?.subject ? String(req.body.subject) : undefined;
    const result = await runSingleFcps1OneLinerBatch(step, subject);
    res.json({
      ...result,
      fcps1OneLiners: store.getFcps1OneLinerStats(),
      stats: store.getStats(),
    });
  });

  // Dedicated Live DB Analytics Endpoint (supports per-student isolation & admin overview)
  app.get('/api/analytics/responses', (req, res) => {
    const isAdminReq = adminAuth.verifyToken(extractBearerToken(req));
    const userId = req.query.userId ? String(req.query.userId) : undefined;
    const userEmail = req.query.email ? String(req.query.email) : undefined;
    const analytics = store.getResponseAnalytics({ userId, userEmail });
    res.json(redactPublicAnalytics(analytics, isAdminReq));
  });

  app.get('/api/analytics/subjects', (req, res) => {
    const course = req.query.course ? String(req.query.course) : undefined;
    const academicLevel = req.query.academicLevel ? String(req.query.academicLevel) : undefined;
    res.json(store.getSubjectAnalytics({ course, academicLevel }));
  });

  // MBBS 10,000 KMU Question Bank & Response Analytics APIs
  app.get('/api/mbbs-mcqs/stats', (req, res) => {
    const isAdminReq = adminAuth.verifyToken(extractBearerToken(req));
    res.json({
      ...store.getMbbs10kStats(),
      responseAnalytics: redactPublicAnalytics(store.getResponseAnalytics(), isAdminReq),
    });
  });

  app.get('/api/mbbs-mcqs/questions', (req, res) => {
    const { isOwner } = resolveCallerEntitlement(req);
    const q = req.query;
    const ids = q.ids
      ? String(q.ids)
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : undefined;
    const excludeIds = q.excludeIds
      ? String(q.excludeIds)
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : undefined;
    const result = store.queryMbbsMcqs({
      year: q.year ? String(q.year) : undefined,
      subject: q.subject ? String(q.subject) : undefined,
      chapter: q.chapter ? String(q.chapter) : undefined,
      topic: q.topic ? String(q.topic) : undefined,
      difficulty: q.difficulty ? String(q.difficulty) : undefined,
      difficultyLevel: q.difficultyLevel ? Number(q.difficultyLevel) : undefined,
      classificationStatus:
        isOwner && q.classificationStatus
          ? (String(q.classificationStatus) as McqClassificationStatus | 'All')
          : 'valid',
      q: q.q ? String(q.q) : undefined,
      ids,
      excludeIds,
      random: q.random === '1' || q.random === 'true',
      page: q.page ? Number(q.page) : 1,
      pageSize: q.pageSize ? Number(q.pageSize) : 25,
    });
    res.json(result);
  });

  app.post('/api/mbbs-mcqs/exam-paper', (req, res) => {
    const body = req.body ?? {};
    const count = Math.min(200, Math.max(1, Number(body.count) || 25));
    const result = store.queryMbbsMcqs({
      year: body.year ? String(body.year) : undefined,
      subject: body.subject ? String(body.subject) : undefined,
      topic: body.topic ? String(body.topic) : undefined,
      difficulty: body.difficulty ? String(body.difficulty) : undefined,
      difficultyLevel: body.difficultyLevel ? Number(body.difficultyLevel) : undefined,
      excludeIds: Array.isArray(body.excludeIds) ? body.excludeIds.map(String) : undefined,
      random: true,
      page: 1,
      pageSize: count,
    });
    res.json({ questions: result.items, totalMatched: result.total });
  });

  app.get('/api/mbbs-mcqs/analytics', (req, res) => {
    const isAdminReq = adminAuth.verifyToken(extractBearerToken(req));
    res.json({
      mbbs10k: store.getMbbs10kStats(),
      responseAnalytics: redactPublicAnalytics(store.getResponseAnalytics(), isAdminReq),
    });
  });

  app.post('/api/mbbs-mcqs/responses', (req, res) => {
    const body = req.body ?? {};
    const mcqId = typeof body.mcqId === 'string' ? body.mcqId.trim() : '';
    const selectedIndex = Number(body.selectedIndex);
    if (!mcqId || !Number.isInteger(selectedIndex) || selectedIndex < 0 || selectedIndex > 4) {
      res.status(400).json({ error: 'Valid mcqId and selectedIndex (0-4) are required.' });
      return;
    }
    const saved = store.recordMcqResponse({
      mcqId,
      selectedIndex,
      mode: body.mode === 'exam' ? 'exam' : 'practice',
      userId: typeof body.userId === 'string' ? body.userId : undefined,
      userName: typeof body.userName === 'string' ? body.userName : undefined,
      userEmail: typeof body.userEmail === 'string' ? body.userEmail : undefined,
    });
    if (!saved) {
      res.status(404).json({ error: `MCQ ${mcqId} not found.` });
      return;
    }
    res.status(201).json(saved);
  });

  app.post('/api/mbbs-mcqs/populate', adminAuth.requireAdminMiddleware, async (_req, res) => {
    try {
      const { ensureMbbsMcqBankPopulated } = await import('./server/mbbsBankPopulator.ts');
      const report = await ensureMbbsMcqBankPopulated(store, { batchSize: 400, maxRetries: 3 });
      res.json({
        report,
        mbbs10k: store.getMbbs10kStats(),
        stats: store.getStats(),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to populate MBBS 10k MCQ bank.',
      });
    }
  });

  // Final Year MBBS 100,000 MCQ Bank APIs (NO auto-generation option — manual resumable batch import only)
  app.get('/api/final-year/plan', async (_req, res) => {
    const {
      FINAL_YEAR_100K_SUBJECTS,
      FINAL_YEAR_100K_TARGET,
      FINAL_YEAR_QUESTION_CATEGORIES,
    } = await import('./src/data/finalYear100kPlan.ts');
    res.json({
      targetTotal: FINAL_YEAR_100K_TARGET,
      subjects: FINAL_YEAR_100K_SUBJECTS,
      categories: FINAL_YEAR_QUESTION_CATEGORIES,
    });
  });

  app.get('/api/final-year/stats', (req, res) => {
    const { isOwner } = resolveCallerEntitlement(req);
    const stats = store.getFinalYear100kStats();
    res.json({
      ...stats,
      isOwner,
      checkpoints: isOwner ? stats.checkpoints : [],
    });
  });

  app.get('/api/final-year/questions', (req, res) => {
    const { isOwner, hasActivePremium } = resolveCallerEntitlement(req);
    const q = req.query;
    const ids = q.ids
      ? String(q.ids)
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : undefined;
    const excludeIds = q.excludeIds
      ? String(q.excludeIds)
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : undefined;
    const result = store.queryFinalYearMcqs({
      subject: q.subject ? String(q.subject) : undefined,
      topic: q.topic ? String(q.topic) : undefined,
      category: q.category ? String(q.category) : undefined,
      difficulty: q.difficulty ? String(q.difficulty) : undefined,
      difficultyLevel: q.difficultyLevel ? Number(q.difficultyLevel) : undefined,
      q: q.q ? String(q.q) : undefined,
      ids,
      excludeIds,
      random: q.random === '1' || q.random === 'true',
      page: q.page ? Number(q.page) : 1,
      pageSize: q.pageSize ? Number(q.pageSize) : 25,
      includeUnclassified: isOwner && q.includeUnclassified === '1',
    });

    const items = result.items.map((mcq) => {
      if (isOwner || hasActivePremium || mcq.accessTier !== 'premium') return mcq;
      return redactLockedMcq(mcq, 'Premium subscription required for this Final Year MCQ.');
    });

    res.json({ ...result, items, isOwner });
  });

  app.post('/api/final-year/exam-paper', (req, res) => {
    const { isOwner, hasActivePremium } = resolveCallerEntitlement(req);
    const body = req.body ?? {};
    const mode = String(body.mode || 'mock');
    const requestedCount = Number(body.count) || (mode === 'full_length' ? 100 : mode === 'mock' ? 50 : 25);
    const count = Math.min(200, Math.max(1, requestedCount));
    const difficulty =
      mode === 'difficult' ? 'Difficult' : body.difficulty ? String(body.difficulty) : undefined;
    const category =
      mode === 'vignette'
        ? 'Clinical vignette'
        : mode === 'previous_style'
          ? 'Examination'
          : body.category
            ? String(body.category)
            : undefined;
    const ids =
      (mode === 'incorrect' || mode === 'bookmarked' || mode === 'revision') && Array.isArray(body.ids)
        ? body.ids.map(String).filter(Boolean)
        : undefined;

    if ((mode === 'incorrect' || mode === 'bookmarked') && (!ids || ids.length === 0)) {
      res.json({ questions: [], totalMatched: 0, mode });
      return;
    }

    const result = store.queryFinalYearMcqs({
      subject: body.subject && body.subject !== 'All' ? String(body.subject) : undefined,
      topic: body.topic && body.topic !== 'All' ? String(body.topic) : undefined,
      category,
      difficulty,
      difficultyLevel: body.difficultyLevel ? Number(body.difficultyLevel) : undefined,
      ids,
      excludeIds: Array.isArray(body.excludeIds) ? body.excludeIds.map(String) : undefined,
      random: true,
      page: 1,
      pageSize: count,
    });

    const questions = result.items.map((mcq) => {
      if (isOwner || hasActivePremium || mcq.accessTier !== 'premium') return mcq;
      return redactLockedMcq(mcq, 'Premium subscription required for this Final Year MCQ.');
    });

    res.json({ questions, totalMatched: result.total, mode });
  });

  app.get('/api/final-year/import-checkpoints', adminAuth.requireAdminMiddleware, (_req, res) => {
    res.json({ checkpoints: store.getFinalYearImportCheckpoints(100) });
  });

  app.post('/api/final-year/import-batch', adminAuth.requireAdminMiddleware, async (req, res) => {
    try {
      const body = req.body ?? {};
      let rawItems: Array<Partial<import('./src/types/medical.ts').McqItem>> = [];
      if (Array.isArray(body.items)) {
        rawItems = body.items;
      } else if (typeof body.rawText === 'string' && body.rawText.trim()) {
        const trimmed = body.rawText.trim();
        if (trimmed.startsWith('[')) {
          rawItems = JSON.parse(trimmed);
        } else if (trimmed.startsWith('{')) {
          rawItems = trimmed
            .split(/\r?\n/)
            .map((line: string) => line.trim())
            .filter(Boolean)
            .map((line: string) => JSON.parse(line));
        } else {
          const { parseBulkMcqText } = await import('./server/bulkImportParser.ts');
          const parsed = parseBulkMcqText(trimmed, 'csv');
          if (parsed.error) {
            res.status(400).json({ error: parsed.error });
            return;
          }
          rawItems = parsed.items;
        }
      }

      if (!Array.isArray(rawItems) || rawItems.length === 0) {
        res.status(400).json({ error: 'Provide a non-empty items array or valid JSON/JSONL/CSV batch.' });
        return;
      }

      const { importFinalYearMcqBatch } = await import('./server/finalYearBatchImporter.ts');
      const report = importFinalYearMcqBatch(store, {
        batchId: typeof body.batchId === 'string' ? body.batchId : undefined,
        sourceName: typeof body.sourceName === 'string' ? body.sourceName : 'admin_manual_batch',
        defaultSubject: typeof body.defaultSubject === 'string' ? body.defaultSubject : undefined,
        batchSize: body.batchSize ? Number(body.batchSize) : 1000,
        resumeFromIndex: body.resumeFromIndex ? Number(body.resumeFromIndex) : 0,
        items: rawItems,
      });

      res.status(201).json(report);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to validate and import Final Year MCQ batch.',
      });
    }
  });

  app.get('/api/final-year/exam-results', (req, res) => {
    const { isOwner, studyAccount } = resolveCallerEntitlement(req);
    const userId = studyAccount?.id || (req.query.userId ? String(req.query.userId) : undefined);
    const userEmail = studyAccount?.email || (req.query.email ? String(req.query.email) : undefined);
    const results = store.getExamHistory(
      isOwner && !userId && !userEmail ? { limit: 100 } : { userId, userEmail, limit: 50 }
    );
    res.json({ results });
  });

  app.post('/api/final-year/exam-results', (req, res) => {
    const { studyAccount } = resolveCallerEntitlement(req);
    const body = req.body ?? {};
    const saved = store.saveExamResult({
      title: String(body.title || 'Final Year MBBS Examination'),
      mode: String(body.mode || 'mock'),
      subject: body.subject ? String(body.subject) : undefined,
      topic: body.topic ? String(body.topic) : undefined,
      userId: studyAccount?.id || (body.userId ? String(body.userId) : 'student-guest'),
      userName: studyAccount?.name || (body.userName ? String(body.userName) : 'Student Learner'),
      userEmail: studyAccount?.email || (body.userEmail ? String(body.userEmail) : undefined),
      total: Number(body.total) || 0,
      attempted: Number(body.attempted) || 0,
      correct: Number(body.correct) || 0,
      incorrect: Number(body.incorrect) || 0,
      unanswered: Number(body.unanswered) || 0,
      totalMarks: Number(body.totalMarks) || 0,
      negativeMarking: Boolean(body.negativeMarking),
      percentage: Number(body.percentage) || 0,
      durationSec: Number(body.durationSec) || 0,
      bySubject: Array.isArray(body.bySubject) ? body.bySubject : [],
      byTopic: Array.isArray(body.byTopic) ? body.byTopic : [],
      weakAreas: Array.isArray(body.weakAreas) ? body.weakAreas : [],
      recommendedTopics: Array.isArray(body.recommendedTopics) ? body.recommendedTopics : [],
    });
    res.status(201).json(saved);
  });

  // Premium Subscription & Manual Easypaisa Verification APIs
  app.get('/api/subscriptions/plans', (_req, res) => {
    res.json({ plans: subscriptionStore.getPlans() });
  });

  app.patch('/api/subscriptions/plans/:id', adminAuth.requireAdminMiddleware, (req, res) => {
    const updated = subscriptionStore.updatePlan(req.params.id, req.body ?? {});
    if (!updated) {
      res.status(404).json({ error: 'Subscription plan not found.' });
      return;
    }
    res.json({ plan: updated, plans: subscriptionStore.getPlans() });
  });

  app.get('/api/subscriptions/status', (req, res) => {
    const email = req.query.email ? String(req.query.email).trim().toLowerCase() : '';
    const name = req.query.name ? String(req.query.name) : '';
    const status = subscriptionStore.getUserSubscriptionStatus(email, name);

    const { isOwner, studyAccount } = resolveCallerEntitlement(req);
    const isOwnerStudent = Boolean(
      studyAccount && email && studyAccount.email.toLowerCase() === email
    );

    if (isOwner) {
      res.json({
        ...status,
        isPremium: true,
        isOwner: true,
        planLabel: 'Owner Full Access',
      });
      return;
    }

    if (isOwnerStudent) {
      res.json({
        ...status,
        isOwner: false,
      });
      return;
    }

    const maskTid = (tid: string) =>
      tid.length > 4 ? `***${tid.slice(-4)}` : '****';

    res.json({
      ...status,
      isOwner: false,
      subscriptions: status.subscriptions.map((s) => ({
        ...s,
        customerEmail: s.customerEmail ? '[protected]' : '',
        transactionId: s.transactionId ? maskTid(s.transactionId) : undefined,
      })),
      paymentRequests: status.paymentRequests.map((r) => ({
        ...r,
        customerEmail: r.customerEmail ? '[protected]' : '',
        transactionId: maskTid(r.transactionId),
        screenshotDataUrl: '',
      })),
    });
  });

  app.post('/api/subscriptions/payment-request', (req, res) => {
    const body = req.body ?? {};
    const result = subscriptionStore.submitPaymentRequest({
      customerName: String(body.customerName || ''),
      customerEmail: String(body.customerEmail || ''),
      planId: String(body.planId || ''),
      transactionId: String(body.transactionId || ''),
      screenshotDataUrl: String(body.screenshotDataUrl || ''),
    });
    if (result.error) {
      res.status(result.status || 400).json({ error: result.error });
      return;
    }
    res.status(201).json({
      request: result.request,
      statusInfo: subscriptionStore.getUserSubscriptionStatus(
        String(body.customerEmail || ''),
        String(body.customerName || '')
      ),
    });
  });

  app.get('/api/admin/subscriptions', adminAuth.requireAdminMiddleware, (_req, res) => {
    res.json(subscriptionStore.getAdminOverview());
  });

  app.post('/api/admin/subscriptions/requests/:id/approve', adminAuth.requireAdminMiddleware, (req, res) => {
    const { expiresAt, adminNote } = req.body ?? {};
    const result = subscriptionStore.approvePaymentRequest(req.params.id, {
      expiresAt: expiresAt ? String(expiresAt) : undefined,
      adminNote: adminNote ? String(adminNote) : undefined,
    });
    if (result.error) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ ...result, overview: subscriptionStore.getAdminOverview() });
  });

  app.post('/api/admin/subscriptions/requests/:id/reject', adminAuth.requireAdminMiddleware, (req, res) => {
    const { adminNote } = req.body ?? {};
    const result = subscriptionStore.rejectPaymentRequest(
      req.params.id,
      adminNote ? String(adminNote) : undefined
    );
    if (result.error) {
      res.status(404).json({ error: result.error });
      return;
    }
    res.json({ ...result, overview: subscriptionStore.getAdminOverview() });
  });

  app.post('/api/admin/subscriptions/manual', adminAuth.requireAdminMiddleware, (req, res) => {
    const { customerName, customerEmail, planId, expiresAt, status } = req.body ?? {};
    const result = subscriptionStore.grantOrUpdateSubscription({
      customerName: String(customerName || ''),
      customerEmail: String(customerEmail || ''),
      planId: String(planId || 'monthly'),
      expiresAt: expiresAt ? String(expiresAt) : undefined,
      status: status === 'expired' || status === 'revoked' ? status : 'active',
    });
    if (result.error) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({ ...result, overview: subscriptionStore.getAdminOverview() });
  });

  app.patch('/api/admin/subscriptions/:id', adminAuth.requireAdminMiddleware, (req, res) => {
    const { status, expiresAt, planId } = req.body ?? {};
    const result = subscriptionStore.updateSubscription(req.params.id, {
      status:
        status === 'active' || status === 'expired' || status === 'revoked' ? status : undefined,
      expiresAt: expiresAt ? String(expiresAt) : undefined,
      planId: planId ? String(planId) : undefined,
    });
    if (result.error) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ ...result, overview: subscriptionStore.getAdminOverview() });
  });

  // ---------------------------------------------------------------------------
  // Focus Mode & Virtual Study Rooms (Auth, Persistence, & WebSocket Real-Time)
  // ---------------------------------------------------------------------------
  interface RoomSocketClient extends WebSocket {
    userId?: string;
    account?: StudyAccountPublic;
    roomId?: string;
    isAlive?: boolean;
  }

  const wssStudyRooms = new WebSocketServer({ noServer: true });
  const roomSockets = new Map<string, Set<RoomSocketClient>>();

  const broadcastRoomState = (room: StudyRoomRecord) => {
    const clients = roomSockets.get(room.id);
    if (!clients || clients.size === 0) return;
    const payload = JSON.stringify({
      type: 'room:state',
      room,
      serverNowMs: Date.now(),
    });
    for (const client of clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payload);
      }
    }
  };

  const broadcastDirectoryUpdate = () => {
    const payload = JSON.stringify({
      type: 'rooms:directory_updated',
      serverNowMs: Date.now(),
    });
    for (const client of wssStudyRooms.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payload);
      }
    }
  };

  const attachSocketToRoom = (ws: RoomSocketClient, roomId: string) => {
    if (!ws.account) return;
    const room = studyRoomStore.getRoomById(roomId);
    const isMember = room?.members.some((m) => m.userId === ws.account!.id && m.active);
    if (!room || !isMember) return;

    if (ws.roomId && ws.roomId !== roomId) {
      detachSocketFromRoom(ws);
    }
    let set = roomSockets.get(roomId);
    if (!set) {
      set = new Set();
      roomSockets.set(roomId, set);
    }
    ws.roomId = roomId;
    set.add(ws);
    const updated = studyRoomStore.setMemberPresence(ws.account.id, roomId, true);
    if (updated) {
      ws.send(JSON.stringify({ type: 'room:state', room: updated, serverNowMs: Date.now() }));
      broadcastRoomState(updated);
    }
  };

  const detachSocketFromRoom = (ws: RoomSocketClient) => {
    const prevRoomId = ws.roomId;
    if (!prevRoomId) return;
    const set = roomSockets.get(prevRoomId);
    if (set) {
      set.delete(ws);
      if (set.size === 0) {
        roomSockets.delete(prevRoomId);
      }
    }
    ws.roomId = undefined;
    if (ws.account) {
      const stillConnectedElsewhere = Array.from(roomSockets.get(prevRoomId) || []).some(
        (c) => c.userId === ws.userId && c.readyState === WebSocket.OPEN
      );
      if (!stillConnectedElsewhere) {
        const updated = studyRoomStore.setMemberPresence(ws.account.id, prevRoomId, false);
        if (updated) {
          broadcastRoomState(updated);
        }
      }
    }
  };

  const wsHeartbeatTimer = setInterval(() => {
    for (const rawClient of wssStudyRooms.clients) {
      const client = rawClient as RoomSocketClient;
      if (client.isAlive === false) {
        detachSocketFromRoom(client);
        client.terminate();
        continue;
      }
      client.isAlive = false;
      client.ping();
    }
  }, 25000);
  wsHeartbeatTimer.unref?.();

  wssStudyRooms.on('connection', (rawWs: WebSocket, account: StudyAccountPublic, initialRoomId?: string) => {
    const ws = rawWs as RoomSocketClient;
    ws.userId = account.id;
    ws.account = account;
    ws.isAlive = true;

    ws.on('pong', () => {
      ws.isAlive = true;
    });

    ws.send(JSON.stringify({ type: 'ws:connected', account, serverNowMs: Date.now() }));
    if (initialRoomId) {
      attachSocketToRoom(ws, initialRoomId);
    }

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw || '{}'));
        if (!ws.account) return;
        if (msg.type === 'ping') {
          ws.send(JSON.stringify({ type: 'pong', serverNowMs: Date.now() }));
          return;
        }
        if (msg.type === 'room:subscribe' && typeof msg.roomId === 'string') {
          const room = studyRoomStore.getRoomById(msg.roomId);
          const isMember = room?.members.some((m) => m.userId === ws.account!.id && m.active);
          if (room && isMember) {
            attachSocketToRoom(ws, room.id);
          } else {
            ws.send(JSON.stringify({ type: 'room:error', error: 'Room access denied or not joined.' }));
          }
          return;
        }
        if (msg.type === 'room:unsubscribe') {
          detachSocketFromRoom(ws);
          return;
        }
        if (msg.type === 'room:status' && ws.roomId) {
          const status =
            msg.status === 'studying' || msg.status === 'on_break' || msg.status === 'idle'
              ? msg.status
              : undefined;
          if (status) {
            const updated = studyRoomStore.setMemberPresence(ws.account.id, ws.roomId, true, status);
            if (updated) broadcastRoomState(updated);
          }
          return;
        }
        if (msg.type === 'timer:action' && ws.roomId) {
          const res = studyRoomStore.updateRoomTimer(
            ws.account,
            ws.roomId,
            msg.action,
            msg.payload || {},
            Date.now()
          );
          if (res.ok) {
            broadcastRoomState(res.room);
          } else {
            ws.send(JSON.stringify({ type: 'room:error', error: res.error }));
          }
          return;
        }
        if (msg.type === 'chat:send' && ws.roomId && typeof msg.text === 'string') {
          const res = studyRoomStore.addChatMessage(ws.account, ws.roomId, msg.text);
          if (res.ok) {
            broadcastRoomState(res.room);
          }
          return;
        }
        if (msg.type === 'goal:add' && ws.roomId && typeof msg.text === 'string') {
          const res = studyRoomStore.addRoomGoal(ws.account, ws.roomId, msg.text);
          if (res.ok) broadcastRoomState(res.room);
          return;
        }
        if (msg.type === 'goal:toggle' && ws.roomId && typeof msg.goalId === 'string') {
          const res = studyRoomStore.toggleRoomGoal(ws.account, ws.roomId, msg.goalId);
          if (res.ok) broadcastRoomState(res.room);
          return;
        }
        if (msg.type === 'progress:tick' && ws.roomId && typeof msg.deltaSeconds === 'number') {
          const res = studyRoomStore.recordMemberFocusProgress(ws.account, ws.roomId, msg.deltaSeconds);
          if (res.ok) broadcastRoomState(res.room);
        }
      } catch {
        /* ignore malformed ws frame */
      }
    });

    ws.on('close', () => {
      detachSocketFromRoom(ws);
    });
  });

  httpServer.on('upgrade', (req, socket, head) => {
    try {
      const parsed = new URL(req.url || '/', 'http://localhost');
      if (parsed.pathname !== '/ws/study-rooms') return;
      const cookies = parseCookieHeader(req.headers.cookie);
      const token = parsed.searchParams.get('token') || cookies[STUDY_SESSION_COOKIE] || '';
      const roomId = parsed.searchParams.get('roomId') || undefined;
      const account = studyRoomStore.getAccountByToken(token);
      if (!account) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }
      wssStudyRooms.handleUpgrade(req, socket, head, (ws) => {
        wssStudyRooms.emit('connection', ws, account, roomId);
      });
    } catch {
      socket.destroy();
    }
  });

  const extractStudyToken = (req: express.Request): string => extractStudyTokenEarly(req);

  const requireStudyAccount = (req: express.Request, res: express.Response): StudyAccountPublic | null => {
    const account = studyRoomStore.getAccountByToken(extractStudyToken(req));
    if (!account) {
      res.status(401).json({ error: 'Authentication required. Please sign in to Study Rooms.' });
      return null;
    }
    return account;
  };

  app.get('/api/study/auth/status', (req, res) => {
    const token = extractStudyToken(req);
    const account = token ? studyRoomStore.getAccountByToken(token) : null;
    res.json({
      authenticated: Boolean(account),
      account: account || null,
    });
  });

  app.post('/api/study/auth', (req, res) => {
    const { name, email, academicLevel, passcode } = req.body ?? {};
    const result = studyRoomStore.authenticateAccount({
      name: String(name || ''),
      email: String(email || ''),
      academicLevel: academicLevel ? String(academicLevel) : undefined,
      passcode: passcode ? String(passcode) : undefined,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    setStudySessionCookie(req, res, result.auth.token);
    res.json(result.auth);
  });

  app.post('/api/study/logout', (req, res) => {
    clearStudySessionCookie(req, res);
    res.json({ ok: true });
  });

  app.get('/api/study/me', (req, res) => {
    const account = requireStudyAccount(req, res);
    if (!account) return;
    res.json({
      account,
      summary: studyRoomStore.getDashboardSummary(account.id),
      myRooms: studyRoomStore.listUserRooms(account.id),
    });
  });

  app.get('/api/study/dashboard', (req, res) => {
    const account = requireStudyAccount(req, res);
    if (!account) return;
    res.json(studyRoomStore.getDashboardSummary(account.id));
  });

  app.post('/api/study/sessions', (req, res) => {
    const account = requireStudyAccount(req, res);
    if (!account) return;
    const session = studyRoomStore.logFocusSession(account, req.body ?? {});
    res.status(201).json({
      session,
      summary: studyRoomStore.getDashboardSummary(account.id),
    });
  });

  app.post('/api/study/goals', (req, res) => {
    const account = requireStudyAccount(req, res);
    if (!account) return;
    const goals = studyRoomStore.addPersonalGoal(account, String(req.body?.text || ''));
    res.status(201).json({ goals });
  });

  app.patch('/api/study/goals/:id', (req, res) => {
    const account = requireStudyAccount(req, res);
    if (!account) return;
    const goals = studyRoomStore.togglePersonalGoal(account.id, req.params.id);
    res.json({ goals });
  });

  app.delete('/api/study/goals/:id', (req, res) => {
    const account = requireStudyAccount(req, res);
    if (!account) return;
    const goals = studyRoomStore.deletePersonalGoal(account.id, req.params.id);
    res.json({ goals });
  });

  app.put('/api/study/sound-prefs', (req, res) => {
    const account = requireStudyAccount(req, res);
    if (!account) return;
    const soundPreferences = studyRoomStore.saveSoundPreferences(account.id, req.body ?? {});
    res.json({ soundPreferences });
  });

  app.get('/api/study/rooms', (req, res) => {
    const category = req.query.category ? String(req.query.category) : undefined;
    const account = studyRoomStore.getAccountByToken(extractStudyToken(req));
    res.json({
      publicRooms: studyRoomStore.listPublicGroupRooms(category),
      myDuoRooms: account ? studyRoomStore.listUserRooms(account.id, 'duo') : [],
      myGroupRooms: account ? studyRoomStore.listUserRooms(account.id, 'group') : [],
      serverNowMs: Date.now(),
    });
  });

  app.post('/api/study/rooms', (req, res) => {
    const account = requireStudyAccount(req, res);
    if (!account) return;
    const result = studyRoomStore.createRoom(account, req.body ?? {});
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    broadcastDirectoryUpdate();
    res.status(201).json({ room: result.room, serverNowMs: Date.now() });
  });

  app.post('/api/study/rooms/join', (req, res) => {
    const account = requireStudyAccount(req, res);
    if (!account) return;
    const { code, roomId, passcode } = req.body ?? {};
    const result = studyRoomStore.joinRoom(account, {
      code: code ? String(code) : undefined,
      roomId: roomId ? String(roomId) : undefined,
      passcode: passcode ? String(passcode) : undefined,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    broadcastRoomState(result.room);
    broadcastDirectoryUpdate();
    res.json({ room: result.room, serverNowMs: Date.now() });
  });

  app.post('/api/study/rooms/:id/leave', (req, res) => {
    const account = requireStudyAccount(req, res);
    if (!account) return;
    const result = studyRoomStore.leaveRoom(account, req.params.id);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    const leavingSockets = roomSockets.get(req.params.id);
    if (leavingSockets) {
      for (const client of Array.from(leavingSockets)) {
        if (client.userId === account.id) {
          detachSocketFromRoom(client);
        }
      }
    }
    broadcastRoomState(result.room);
    broadcastDirectoryUpdate();
    res.json({ room: result.room });
  });

  app.get('/api/study/rooms/:id', (req, res) => {
    const account = requireStudyAccount(req, res);
    if (!account) return;
    const room = studyRoomStore.getRoomById(req.params.id);
    if (!room) {
      res.status(404).json({ error: 'Room not found.' });
      return;
    }
    const isMember = room.members.some((m) => m.userId === account.id && m.active);
    if (!isMember) {
      res.status(403).json({ error: 'Join this room with its room code first.' });
      return;
    }
    res.json({ room, serverNowMs: Date.now() });
  });

  app.post('/api/study/rooms/:id/timer', (req, res) => {
    const account = requireStudyAccount(req, res);
    if (!account) return;
    const { action, ...payload } = req.body ?? {};
    const result = studyRoomStore.updateRoomTimer(account, req.params.id, action, payload, Date.now());
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    broadcastRoomState(result.room);
    res.json({ room: result.room, serverNowMs: Date.now() });
  });

  app.post('/api/study/rooms/:id/progress', (req, res) => {
    const account = requireStudyAccount(req, res);
    if (!account) return;
    const result = studyRoomStore.recordMemberFocusProgress(
      account,
      req.params.id,
      Number(req.body?.deltaSeconds) || 0
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    broadcastRoomState(result.room);
    res.json({ room: result.room, serverNowMs: Date.now() });
  });

  app.post('/api/study/rooms/:id/goals', (req, res) => {
    const account = requireStudyAccount(req, res);
    if (!account) return;
    const result = studyRoomStore.addRoomGoal(account, req.params.id, String(req.body?.text || ''));
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    broadcastRoomState(result.room);
    res.status(201).json({ room: result.room });
  });

  app.patch('/api/study/rooms/:id/goals/:goalId', (req, res) => {
    const account = requireStudyAccount(req, res);
    if (!account) return;
    const result = studyRoomStore.toggleRoomGoal(account, req.params.id, req.params.goalId);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    broadcastRoomState(result.room);
    res.json({ room: result.room });
  });

  app.delete('/api/study/rooms/:id/goals/:goalId', (req, res) => {
    const account = requireStudyAccount(req, res);
    if (!account) return;
    const result = studyRoomStore.deleteRoomGoal(account, req.params.id, req.params.goalId);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    broadcastRoomState(result.room);
    res.json({ room: result.room });
  });

  app.post('/api/study/rooms/:id/chat', (req, res) => {
    const account = requireStudyAccount(req, res);
    if (!account) return;
    const result = studyRoomStore.addChatMessage(account, req.params.id, String(req.body?.text || ''));
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    broadcastRoomState(result.room);
    res.status(201).json({ room: result.room, message: result.message });
  });

  app.post('/api/study/rooms/:id/members/:userId/moderate', (req, res) => {
    const account = requireStudyAccount(req, res);
    if (!account) return;
    const action = req.body?.action;
    if (action !== 'promote' && action !== 'demote' && action !== 'remove') {
      res.status(400).json({ error: 'Invalid moderation action.' });
      return;
    }
    const result = studyRoomStore.moderateMember(account, req.params.id, req.params.userId, action);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    if (action === 'remove') {
      const targetSockets = roomSockets.get(req.params.id);
      if (targetSockets) {
        for (const client of Array.from(targetSockets)) {
          if (client.userId === req.params.userId) {
            client.send(JSON.stringify({ type: 'room:removed', roomId: req.params.id }));
            detachSocketFromRoom(client);
          }
        }
      }
    }
    broadcastRoomState(result.room);
    broadcastDirectoryUpdate();
    res.json({ room: result.room });
  });

  app.patch('/api/study/rooms/:id/settings', (req, res) => {
    const account = requireStudyAccount(req, res);
    if (!account) return;
    const result = studyRoomStore.updateRoomSettings(account, req.params.id, req.body ?? {});
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    broadcastRoomState(result.room);
    broadcastDirectoryUpdate();
    res.json({ room: result.room });
  });

  // Persistent Medical Institutes Directory & Bulk Upload APIs
  app.get('/api/institutes/stats', (_req, res) => {
    res.json(instituteStore.getStats());
  });

  app.get('/api/institutes/export', (req, res) => {
    const format = String(req.query.format || 'json').toLowerCase();
    const all = instituteStore.getAll();
    if (format === 'csv') {
      const headers = [
        'id',
        'name',
        'shortCode',
        'type',
        'sector',
        'city',
        'provinceOrState',
        'country',
        'affiliation',
        'recognizedBy',
        'establishedYear',
        'annualIntake',
        'website',
        'email',
        'phone',
        'notes',
        'createdAt',
      ];
      const csvEscape = (v: unknown) => {
        const s = String(v ?? '');
        if (s.includes(',') || s.includes('"') || s.includes('\n')) {
          return `"${s.replace(/"/g, '""')}"`;
        }
        return s;
      };
      const rows = [
        headers.join(','),
        ...all.map((inst) =>
          headers.map((h) => csvEscape((inst as unknown as Record<string, unknown>)[h])).join(',')
        ),
      ];
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="medsurg_institutes.csv"');
      res.send(rows.join('\n'));
      return;
    }

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="medsurg_institutes.json"');
    res.json({ total: all.length, institutes: all });
  });

  app.get('/api/institutes', (req, res) => {
    const q = req.query;
    const sortByRaw = String(q.sortBy || 'createdAt');
    const sortBy = (['createdAt', 'name', 'city', 'country', 'establishedYear'] as const).includes(
      sortByRaw as 'createdAt' | 'name' | 'city' | 'country' | 'establishedYear'
    )
      ? (sortByRaw as 'createdAt' | 'name' | 'city' | 'country' | 'establishedYear')
      : 'createdAt';

    const result = instituteStore.queryInstitutes({
      q: q.q ? String(q.q) : undefined,
      type: q.type ? String(q.type) : undefined,
      sector: q.sector ? String(q.sector) : undefined,
      country: q.country ? String(q.country) : undefined,
      city: q.city ? String(q.city) : undefined,
      sortBy,
      sortDir: q.sortDir === 'asc' ? 'asc' : 'desc',
      page: q.page ? Number(q.page) : 1,
      pageSize: q.pageSize ? Number(q.pageSize) : 25,
    });
    res.json(result);
  });

  app.get('/api/institutes/:id', (req, res) => {
    const inst = instituteStore.getById(req.params.id);
    if (!inst) {
      res.status(404).json({ error: 'Institute not found.' });
      return;
    }
    res.json({ institute: inst });
  });

  app.post('/api/institutes', adminAuth.requireAdminMiddleware, (req, res) => {
    try {
      const result = instituteStore.addSingle((req.body ?? {}) as Record<string, unknown>);
      if (!result.ok) {
        if (result.status === 409) {
          res.status(409).json({
            error: result.duplicate?.reason || 'Duplicate institute already exists.',
            duplicate: result.duplicate,
          });
          return;
        }
        res.status(400).json({
          error: result.errors?.join(' ') || 'Invalid institute payload.',
          errors: result.errors || [],
        });
        return;
      }
      res.status(201).json({
        institute: result.institute,
        totalInDb: result.totalInDb,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to persist institute to database.',
      });
    }
  });

  app.post('/api/institutes/upload', adminAuth.requireAdminMiddleware, (req, res) => {
    try {
      const body = req.body ?? {};
      let items: Array<Record<string, unknown>> | null = null;

      if (Array.isArray(body.items)) {
        items = body.items as Array<Record<string, unknown>>;
      } else if (typeof body.rawText === 'string') {
        const parsed = parseInstitutePayload(body.rawText, body.defaults);
        if (parsed.parseError) {
          res.status(400).json({ error: parsed.parseError });
          return;
        }
        items = parsed.items;
      }

      if (!items || items.length === 0) {
        res.status(400).json({ error: 'Provide a non-empty "items" array or "rawText" payload.' });
        return;
      }

      const rowOffset = Math.max(0, Number(body.rowOffset) || 0);
      const result = instituteStore.uploadBatch(items, rowOffset);
      res.status(result.insertedCount > 0 ? 201 : 200).json(result);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to process institute batch upload.',
      });
    }
  });

  app.patch('/api/institutes/:id', adminAuth.requireAdminMiddleware, (req, res) => {
    try {
      const result = instituteStore.updateInstitute(
        req.params.id,
        (req.body ?? {}) as Record<string, unknown>
      );
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ institute: result.institute });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to update institute record.',
      });
    }
  });

  app.delete('/api/institutes/:id', adminAuth.requireAdminMiddleware, (req, res) => {
    try {
      const deleted = instituteStore.deleteInstitute(req.params.id);
      if (!deleted) {
        res.status(404).json({ error: 'Institute not found.' });
        return;
      }
      res.json({ ok: true, totalInDb: instituteStore.getStats().total });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to delete institute record.',
      });
    }
  });

  // AI Medical Tutor Endpoint
  app.post('/api/ai/tutor', async (req, res) => {
    try {
      const { prompt, mode, history = [], uploadedContext = '', curriculumContext = '' } = req.body ?? {};
      if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
        res.status(400).json({ error: 'Prompt is required.' });
        return;
      }

      const ai = await getAiClient();

      const systemInstruction = [
        `You are MedSurg Pro AI Medical Tutor operating in "${mode || 'MBBS Tutor'}" mode.`,
        'Provide accurate, structured, high-yield medical education aligned with standard MBBS, FCPS Part 1, FCPS Part 2, and Postgraduate curricula (Snell, Gray, Guyton, Robbins, Katzung, Bailey & Love, Harrison, Davidson, ATLS).',
        'Use clear bullet points, bold section headers in plain text, differential tables when helpful, and explicit textbook references.',
        'If mode is "Viva Examiner", ask 3 structured viva questions and evaluate the learner response.',
        'If mode is "Clinical Case Simulator", present a realistic case step-by-step without revealing the diagnosis prematurely unless asked.',
        'If mode is "MCQ Generator", generate high-yield single-best-answer MCQs with 5 options, the correct answer, and brief option-by-option explanations.',
        'Always include a brief reminder that this is for medical education only and not a substitute for clinical judgment.',
        uploadedContext ? `\nUser-uploaded study material excerpts:\n${uploadedContext.slice(0, 6000)}` : '',
        curriculumContext ? `\nRelevant curriculum notes:\n${curriculumContext.slice(0, 3000)}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      const recentHistory = Array.isArray(history)
        ? history.slice(-6).map((m: { role?: string; text?: string }) => ({
            role: m.role === 'user' ? 'user' : 'model',
            parts: [{ text: String(m.text || '') }],
          }))
        : [];

      const response = await withGeminiRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: [
            ...recentHistory,
            { role: 'user', parts: [{ text: prompt.trim() }] },
          ],
          config: {
            systemInstruction,
          },
        })
      );

      const reply = response.text?.trim();
      if (!reply) {
        res.status(502).json({ error: 'The AI model returned an empty response.' });
        return;
      }

      res.json({ reply });
    } catch (error) {
      const { status, message } = extractReadableError(error);
      res.status(status).json({ error: message });
    }
  });

  // Direct Synchronous Micro-Batch Endpoint (Admin Only)
  app.post('/api/ai/generate-questions', adminAuth.requireAdminMiddleware, async (req, res) => {
    try {
      const {
        collection = 'MBBS_MCQs',
        academicLevel = '4th Year MBBS',
        specialty = '',
        type = 'mcq',
        difficultyLevel = 2,
        batchSize = 5,
        subjectFocus = '',
        questionType = 'Clinical Scenario',
        existingSamples = [],
      } = req.body ?? {};

      const safeBatchSize = Math.min(20, Math.max(1, Number(batchSize) || 5));
      const items = await generateChunkWithGemini({
        collection: String(collection),
        academicLevel: String(academicLevel),
        specialty: String(specialty || subjectFocus || ''),
        subject: String(subjectFocus || specialty || ''),
        topic: '',
        type: type === 'oneliner' ? 'oneliner' : 'mcq',
        difficultyLevel: Number(difficultyLevel) || 2,
        questionType: String(questionType),
        chunkSize: safeBatchSize,
        avoidSamples: Array.isArray(existingSamples) ? existingSamples.map(String) : [],
      });

      res.json({ items });
    } catch (error) {
      const { status, message } = extractReadableError(error);
      res.status(status).json({ error: message });
    }
  });

  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  let getViteServer: (() => Promise<import('vite').ViteDevServer>) | null = null;

  if (!isProd) {
    const disableHmr = process.env.DISABLE_HMR === 'true';
    let viteReadyPromise: Promise<import('vite').ViteDevServer> | null = null;
    getViteServer = () => {
      if (!viteReadyPromise) {
        viteReadyPromise = import('vite').then(({ createServer: createViteServer }) =>
          createViteServer({
            server: {
              middlewareMode: true,
              hmr: disableHmr ? false : { server: httpServer },
              ws: disableHmr ? false : { server: httpServer },
            },
            appType: 'spa',
          })
        );
      }
      return viteReadyPromise;
    };

    if (disableHmr) {
      app.get('/@vite/client', async (req, res, next) => {
        try {
          const vite = await getViteServer!();
          const result = await vite.transformRequest('/@vite/client');
          if (!result?.code) {
            next();
            return;
          }
          const patched = result.code
            .replace(
              'transport.connect(createHMRHandler(handleMessage));',
              '/* HMR disabled */'
            )
            .replace(
              'setupForwardConsoleHandler(transport, forwardConsole);',
              '/* console forward disabled */'
            );
          res.setHeader('Content-Type', 'application/javascript');
          res.send(patched);
        } catch {
          next();
        }
      });
    }

    app.use(async (req, res, next) => {
      try {
        const vite = await getViteServer!();
        vite.middlewares(req, res, next);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  async function orchestrateBankStartup(): Promise<void> {
    try {
      if (store.getFcps1OneLinerStats().remaining > 0) {
        const { ensureFcps1OneLinerBankPopulated } = await import('./server/fcps1BankPopulator.ts');
        await ensureFcps1OneLinerBankPopulated(store, { batchSize: 400, maxRetries: 3 });
      }
    } catch (err) {
      console.error('FCPS1 One-Liner startup populator error:', err);
    }

    try {
      if (store.getMbbs10kStats().remaining > 0) {
        const { ensureMbbsMcqBankPopulated } = await import('./server/mbbsBankPopulator.ts');
        await ensureMbbsMcqBankPopulated(store, { batchSize: 250, maxRetries: 3 });
      }
    } catch (err) {
      console.error('MBBS 10k MCQ startup populator error:', err);
    }

    try {
      if (store.getExpansion200kStats().remainingTo200k > 0) {
        const { ensure200kBankPopulated } = await import('./server/expansion200kPopulator.ts');
        await ensure200kBankPopulated(store, {
          batchSize: 400,
          maxRetries: 3,
          yieldBetweenBatches: true,
        });
      }
    } catch (err) {
      console.error('200k MCQ bank startup populator error:', err);
    }

    if (store.getAutoGenState().enabled) {
      void startAutonomousMasterLoop();
    }
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`MedSurg Pro server listening on http://0.0.0.0:${PORT}`);
    const runStartup = async () => {
      if (getViteServer) {
        try {
          await getViteServer();
        } catch (err) {
          console.error('[server] Vite startup error:', err);
        }
      }
      await store.ensureReady();
      setTimeout(() => {
        void orchestrateBankStartup();
      }, 8000);
    };
    void runStartup().catch((err) => {
      console.error('[QuestionBankStore] Deferred initialization error:', err);
    });
  });

  let shuttingDown = false;
  const gracefulShutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.info(`[server] Received ${signal}. Checkpointing SQLite bank and closing server...`);
    clearInterval(wsHeartbeatTimer);
    try {
      store.close();
    } catch {
      // Ignore close error
    }
    httpServer.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 3000).unref();
  };

  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
}

startServer();
