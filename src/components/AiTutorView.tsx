import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Bot, Send } from 'lucide-react';
import { AI_MODES } from '../data/curriculum';
import type { AiChatMessage, AppState } from '../types/medical';

interface AiTutorViewProps {
  state: AppState;
  activeMode: string;
  onModeChange: (mode: string) => void;
  onAppendMessages: (msgs: AiChatMessage[]) => void;
  onClearChat: () => void;
  onUploadDoc: (name: string, content: string) => void;
  onNotify: (msg: string, type?: 'info' | 'success' | 'warn' | 'error') => void;
}

export const AiTutorView: React.FC<AiTutorViewProps> = ({
  state,
  activeMode,
  onModeChange,
  onAppendMessages,
  onClearChat,
  onUploadDoc,
  onNotify,
}) => {
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [state.aiMessages.length, loading]);

  const submitPrompt = async (textToSend: string) => {
    const clean = textToSend.trim();
    if (!clean || loading) return;

    const userMsg: AiChatMessage = { role: 'user', text: clean };
    onAppendMessages([userMsg]);
    setPrompt('');
    setLoading(true);

    try {
      const uploadedContext = state.uploadedDocs
        .map((d) => `[${d.name}]\n${d.content.slice(0, 2000)}`)
        .join('\n\n');

      const qLower = clean.toLowerCase();
      const matchedTopics: string[] = [];
      Object.entries(state.topics).forEach(([subj, list]) => {
        list.forEach((t) => {
          if (qLower.includes(subj.toLowerCase()) || qLower.includes(t.title.toLowerCase().split(' ')[0])) {
            matchedTopics.push(`${t.title} (${subj}): ${t.highYield.join(' ')} ${t.notes}`);
          }
        });
      });

      const res = await fetch('/api/ai/tutor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: clean,
          mode: activeMode,
          history: state.aiMessages.slice(-6),
          uploadedContext,
          curriculumContext: matchedTopics.slice(0, 3).join('\n\n'),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Server error (${res.status})`);
      }

      onAppendMessages([
        {
          role: 'assistant',
          mode: activeMode,
          text: data.reply,
        },
      ]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach AI Tutor.';
      onAppendMessages([
        {
          role: 'assistant',
          mode: activeMode,
          text: `Unable to generate AI response: ${msg}`,
          error: true,
        },
      ]);
      onNotify(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      onUploadDoc(file.name, String(reader.result || ''));
      onNotify(`Indexed "${file.name}" for AI Q&A.`, 'success');
    };
    reader.readAsText(file);
  };

  return (
    <div className="space-y-4">
      <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl p-3.5 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
        <span>
          <strong>Medical Education Disclaimer:</strong> AI Tutor responses are for educational study only and are not
          a substitute for clinical judgment or patient-specific medical care.
        </span>
      </div>

      <div className="grid lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">Select Tutor Mode</div>
            <div className="grid grid-cols-1 gap-1.5">
              {AI_MODES.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onModeChange(m)}
                  className={`text-left px-3 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors ${
                    activeMode === m
                      ? 'bg-slate-900 text-white dark:bg-teal-600'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400" htmlFor="ai-doc-upload">
              Upload Study Text (.txt / .md / .csv)
            </label>
            <input
              id="ai-doc-upload"
              type="file"
              accept=".txt,.md,.csv"
              onChange={handleFileUpload}
              className="block w-full text-xs text-slate-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-teal-50 dark:file:bg-teal-950 file:text-teal-700 dark:file:text-teal-300 file:font-semibold"
            />
            <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {state.uploadedDocs.length} uploaded document(s) indexed for Q&amp;A.
            </div>
          </div>
        </div>

        <div className="lg:col-span-8 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col h-[560px]">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div className="font-bold text-sm flex items-center gap-2 text-slate-900 dark:text-white">
              <Bot className="w-4 h-4 text-teal-600 dark:text-teal-400" />
              <span>Mode: {activeMode}</span>
            </div>
            <button
              type="button"
              onClick={onClearChat}
              className="text-xs text-slate-500 hover:text-rose-600 dark:hover:text-rose-400"
            >
              Clear Chat
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3 scrollbar-thin">
            {state.aiMessages.map((m, idx) => (
              <div key={idx} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[85%] rounded-xl px-4 py-3 text-sm whitespace-pre-wrap leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-slate-900 text-white dark:bg-teal-700'
                      : m.error
                        ? 'bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100'
                  }`}
                >
                  {m.mode && m.role === 'assistant' && (
                    <div className="text-[11px] font-semibold text-teal-700 dark:text-teal-400 mb-1">
                      {m.mode}
                    </div>
                  )}
                  {m.text}
                </div>
              </div>
            ))}
            {loading && (
              <div className="flex justify-start">
                <div className="rounded-xl px-4 py-3 text-xs bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                  Generating curriculum-aligned medical response...
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
            <div className="flex flex-wrap gap-1.5">
              {[
                { label: 'Generate 2 MCQs', text: 'Generate 2 FCPS Part 1 MCQs on Brachial Plexus injuries' },
                { label: 'Compare STEMI vs NSTEMI', text: 'Compare STEMI vs NSTEMI management and ECG findings' },
                { label: 'Clinical Case', text: 'Present an educational clinical case on acute appendicitis' },
                { label: 'ATLS Steps', text: 'Explain ATLS Primary Survey ABCDE step by step' },
              ].map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => submitPrompt(chip.text)}
                  className="text-xs px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-teal-50 dark:hover:bg-teal-950 text-slate-700 dark:text-slate-300"
                >
                  {chip.label}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                submitPrompt(prompt);
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                required
                aria-label="Ask AI Medical Tutor"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Ask a medical topic, lab interpretation, surgical step, or viva question..."
                className="flex-1 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-sm focus:outline-none focus:border-teal-500"
              />
              <button
                type="submit"
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-sm font-semibold whitespace-nowrap shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send</span>
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
