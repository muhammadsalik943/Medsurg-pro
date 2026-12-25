import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { FlashcardItem, NoteRecord } from '../types/medical';
import { calculateBMI, calculateMAP } from '../utils/medicalEngine';

interface StudyToolsModalProps {
  flashcards: FlashcardItem[];
  notes: NoteRecord[];
  onAddNote: (content: string) => void;
  onClose: () => void;
}

export const StudyToolsModal: React.FC<StudyToolsModalProps> = ({
  flashcards,
  notes,
  onAddNote,
  onClose,
}) => {
  const [weight, setWeight] = useState('');
  const [height, setHeight] = useState('');
  const [bmiResult, setBmiResult] = useState<string>('');

  const [sbp, setSbp] = useState('');
  const [dbp, setDbp] = useState('');
  const [mapResult, setMapResult] = useState<string>('');

  const [pomoSeconds, setPomoSeconds] = useState(25 * 60);
  const [pomoRunning, setPomoRunning] = useState(false);

  const [fcIndex, setFcIndex] = useState(0);
  const [fcRevealed, setFcRevealed] = useState(false);
  const [noteInput, setNoteInput] = useState('');

  useEffect(() => {
    if (!pomoRunning) return;
    const id = window.setInterval(() => {
      setPomoSeconds((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [pomoRunning]);

  const fc = flashcards[fcIndex % Math.max(1, flashcards.length)];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Medical Study Tools"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-5 text-sm">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 pb-3">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">Medical Study Tools</h2>
          <button
            type="button"
            aria-label="Close Study Tools"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Clinical Calculators */}
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 space-y-3">
          <h3 className="font-bold text-slate-900 dark:text-white">Clinical Calculators (BMI &amp; MAP)</h3>
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">BMI Calculator</div>
              <div className="flex gap-2">
                <input
                  type="number"
                  aria-label="Weight in kg"
                  value={weight}
                  onChange={(e) => setWeight(e.target.value)}
                  placeholder="Weight (kg)"
                  className="w-1/2 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs tabular-nums"
                />
                <input
                  type="number"
                  aria-label="Height in cm"
                  value={height}
                  onChange={(e) => setHeight(e.target.value)}
                  placeholder="Height (cm)"
                  className="w-1/2 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs tabular-nums"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  const res = calculateBMI(Number(weight), Number(height));
                  setBmiResult(
                    res ? `BMI: ${res.bmi} kg/m² (${res.category})` : 'Enter valid positive weight and height.'
                  );
                }}
                className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold"
              >
                Calculate BMI
              </button>
              {bmiResult && (
                <div className="text-xs font-semibold text-teal-700 dark:text-teal-300 tabular-nums">
                  {bmiResult}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Mean Arterial Pressure (MAP)
              </div>
              <div className="flex gap-2">
                <input
                  type="number"
                  aria-label="Systolic BP"
                  value={sbp}
                  onChange={(e) => setSbp(e.target.value)}
                  placeholder="SBP"
                  className="w-1/2 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs tabular-nums"
                />
                <input
                  type="number"
                  aria-label="Diastolic BP"
                  value={dbp}
                  onChange={(e) => setDbp(e.target.value)}
                  placeholder="DBP"
                  className="w-1/2 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs tabular-nums"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  const res = calculateMAP(Number(sbp), Number(dbp));
                  setMapResult(res ? `MAP: ${res.map} mmHg · ${res.status}` : 'Enter valid SBP > DBP.');
                }}
                className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold"
              >
                Calculate MAP
              </button>
              {mapResult && (
                <div className="text-xs font-semibold text-slate-800 dark:text-teal-300 tabular-nums">
                  {mapResult}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Pomodoro Timer */}
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between">
          <div>
            <div className="font-bold text-slate-900 dark:text-white">Pomodoro Study Timer</div>
            <div className="text-2xl font-mono tabular-nums font-bold text-teal-600 dark:text-teal-400">
              {Math.floor(pomoSeconds / 60)}:{String(pomoSeconds % 60).padStart(2, '0')}
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setPomoRunning((r) => !r)}
              className="px-3.5 py-1.5 rounded-lg bg-teal-600 text-white text-xs font-semibold"
            >
              {pomoRunning ? 'Pause' : 'Start'}
            </button>
            <button
              type="button"
              onClick={() => {
                setPomoRunning(false);
                setPomoSeconds(25 * 60);
              }}
              className="px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
            >
              Reset
            </button>
          </div>
        </div>

        {/* Spaced Repetition Flashcard */}
        {fc && (
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="font-bold text-slate-900 dark:text-white">
                Spaced Repetition Flashcard ({fc.subject})
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {(fcIndex % flashcards.length) + 1} / {flashcards.length}
              </span>
            </div>
            <div className="p-3.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
              <div className="font-semibold text-slate-900 dark:text-white">{fc.front}</div>
              {fcRevealed && (
                <div className="mt-2 pt-2 border-t border-slate-200 dark:border-slate-700 text-teal-700 dark:text-teal-300">
                  {fc.back}
                </div>
              )}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setFcRevealed((r) => !r)}
                className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold"
              >
                {fcRevealed ? 'Hide Answer' : 'Reveal Answer'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setFcIndex((i) => (i + 1) % flashcards.length);
                  setFcRevealed(false);
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
              >
                Next Card
              </button>
            </div>
          </div>
        )}

        {/* Digital Medical Notebook */}
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 space-y-2.5">
          <div className="font-bold text-slate-900 dark:text-white tabular-nums">
            Digital Medical Notebook ({notes.length} notes)
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!noteInput.trim()) return;
              onAddNote(noteInput.trim());
              setNoteInput('');
            }}
            className="flex gap-2"
          >
            <input
              required
              aria-label="New clinical revision note"
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="Write a quick clinical pearl or revision note..."
              className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            />
            <button
              type="submit"
              className="px-3.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold"
            >
              Save
            </button>
          </form>
          <div className="max-h-28 overflow-y-auto space-y-1.5 scrollbar-thin">
            {notes.map((n) => (
              <div
                key={n.id}
                className="text-xs p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
              >
                {n.content}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
