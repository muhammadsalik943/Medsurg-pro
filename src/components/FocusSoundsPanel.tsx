import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  Pause,
  Play,
  Repeat,
  Square,
  Trash2,
  Volume2,
} from 'lucide-react';
import type {
  FavoriteSoundMix,
  SoundCategory,
  SoundTrackSetting,
  UserSoundPreferences,
} from '../types/medical';
import { FOCUS_SOUND_CATALOG, focusAudioEngine } from '../utils/focusAudioEngine';

interface FocusSoundsPanelProps {
  preferences: UserSoundPreferences;
  playingIds: string[];
  onToggleTrack: (soundId: string) => void;
  onChangeTrackVolume: (soundId: string, volume: number) => void;
  onToggleTrackLoop: (soundId: string) => void;
  onChangeMasterVolume: (volume: number) => void;
  onStopAll: () => void;
  onSaveFavoriteMix: (name: string) => void;
  onApplyFavoriteMix: (mix: FavoriteSoundMix) => void;
  onDeleteFavoriteMix: (mixId: string) => void;
  onPlayLastSelection: () => void;
}

const SOUND_CATEGORIES: Array<'All' | SoundCategory> = [
  'All',
  'Nature Sounds',
  'Study Ambience',
  'Relaxation',
];

export const FocusSoundsPanel: React.FC<FocusSoundsPanelProps> = ({
  preferences,
  playingIds,
  onToggleTrack,
  onChangeTrackVolume,
  onToggleTrackLoop,
  onChangeMasterVolume,
  onStopAll,
  onSaveFavoriteMix,
  onApplyFavoriteMix,
  onDeleteFavoriteMix,
  onPlayLastSelection,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<'All' | SoundCategory>('All');
  const [mixName, setMixName] = useState('');

  const trackMap = useMemo(() => {
    const map = new Map<string, SoundTrackSetting>();
    for (const t of preferences.activeTracks) {
      map.set(t.soundId, t);
    }
    return map;
  }, [preferences.activeTracks]);

  const filteredSounds = useMemo(() => {
    if (selectedCategory === 'All') return FOCUS_SOUND_CATALOG;
    return FOCUS_SOUND_CATALOG.filter((s) => s.category === selectedCategory);
  }, [selectedCategory]);

  const playingNames = useMemo(
    () =>
      playingIds
        .map((id) => FOCUS_SOUND_CATALOG.find((s) => s.id === id)?.name || id)
        .filter(Boolean),
    [playingIds]
  );

  const handleSaveFavorite = (e: React.FormEvent) => {
    e.preventDefault();
    if (!mixName.trim()) return;
    onSaveFavoriteMix(mixName.trim());
    setMixName('');
  };

  return (
    <div className="space-y-6">
      {/* Mixer & Master Controls */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Focus Sound Mixer
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {playingNames.length > 0
                ? `Playing now: ${playingNames.join(' + ')}`
                : preferences.activeTracks.length > 0
                ? `Last saved mix ready (${preferences.activeTracks.length} track${preferences.activeTracks.length > 1 ? 's' : ''}) — press Resume Last Mix or play any sound below.`
                : 'Select one or combine multiple sounds (e.g., Rainfall + Thunderstorm) using real-time synthesized Web Audio.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-800/80 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700">
              <Volume2 className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
              <label htmlFor="master-volume-slider" className="text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                Master
              </label>
              <input
                id="master-volume-slider"
                type="range"
                min={0}
                max={100}
                value={Math.round(preferences.masterVolume * 100)}
                onChange={(e) => onChangeMasterVolume(Number(e.target.value) / 100)}
                className="w-24 accent-teal-600 cursor-pointer"
              />
              <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 w-9 text-right">
                {Math.round(preferences.masterVolume * 100)}%
              </span>
            </div>

            {playingIds.length === 0 && preferences.activeTracks.length > 0 && (
              <button
                type="button"
                onClick={onPlayLastSelection}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Resume Last Mix</span>
              </button>
            )}

            <button
              type="button"
              onClick={onStopAll}
              disabled={playingIds.length === 0 && !focusAudioEngine.getActiveCount()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-700 dark:hover:bg-slate-600 disabled:opacity-45 text-white text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Square className="w-3.5 h-3.5" />
              <span>Stop All Sounds</span>
            </button>
          </div>
        </div>

        {/* Save Favorite Combination */}
        <form
          onSubmit={handleSaveFavorite}
          className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center gap-2.5"
        >
          <input
            type="text"
            value={mixName}
            onChange={(e) => setMixName(e.target.value)}
            placeholder="Name current sound mix (e.g., Rain + Brown Noise)..."
            aria-label="Favorite sound mix name"
            className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
          />
          <button
            type="submit"
            disabled={playingIds.length === 0 && preferences.activeTracks.length === 0}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Bookmark className="w-3.5 h-3.5" />
            <span>Save Favorite Mix</span>
          </button>
        </form>

        {/* Favorite Combinations List */}
        {preferences.favorites.length > 0 && (
          <div className="space-y-2 pt-2">
            <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Saved Favorite Combinations
            </div>
            <div className="flex flex-wrap gap-2">
              {preferences.favorites.map((fav) => (
                <div
                  key={fav.id}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 pl-3 pr-1.5 py-1.5 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => onApplyFavoriteMix(fav)}
                    className="font-semibold text-slate-800 dark:text-slate-100 hover:text-teal-600 dark:hover:text-teal-400 whitespace-nowrap"
                  >
                    {fav.name} ({fav.tracks.length})
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete favorite ${fav.name}`}
                    onClick={() => onDeleteFavoriteMix(fav.id)}
                    className="p-1 rounded text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Category Filter */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg w-fit">
        {SOUND_CATEGORIES.map((cat) => {
          const active = selectedCategory === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {cat}
            </button>
          );
        })}
      </div>

      {/* Sound Cards Grid */}
      <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {filteredSounds.map((sound) => {
          const isPlaying = playingIds.includes(sound.id);
          const setting = trackMap.get(sound.id) || {
            soundId: sound.id,
            volume: sound.defaultVolume,
            loop: true,
          };
          const volPct = Math.round(setting.volume * 100);

          return (
            <div
              key={sound.id}
              data-testid={`sound-card-${sound.id}`}
              className={`rounded-xl border p-4 space-y-3 transition-colors ${
                isPlaying
                  ? 'bg-slate-900 text-white border-teal-500 dark:bg-slate-900 dark:border-teal-500'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div
                    className={`text-xs font-medium ${
                      isPlaying ? 'text-teal-300' : 'text-teal-700 dark:text-teal-400'
                    }`}
                  >
                    {sound.category}
                  </div>
                  <h3
                    className={`font-bold text-sm truncate ${
                      isPlaying ? 'text-white' : 'text-slate-900 dark:text-white'
                    }`}
                  >
                    {sound.name}
                  </h3>
                  <p
                    className={`text-xs mt-0.5 line-clamp-2 ${
                      isPlaying ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {sound.description}
                  </p>
                </div>

                <button
                  type="button"
                  aria-label={isPlaying ? `Pause ${sound.name}` : `Play ${sound.name}`}
                  onClick={() => onToggleTrack(sound.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    isPlaying
                      ? 'bg-teal-600 hover:bg-teal-500 text-white'
                      : 'bg-slate-900 hover:bg-slate-800 dark:bg-teal-600 dark:hover:bg-teal-700 text-white'
                  }`}
                >
                  {isPlaying ? (
                    <>
                      <Pause className="w-3.5 h-3.5" />
                      <span>Pause</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" />
                      <span>Play</span>
                    </>
                  )}
                </button>
              </div>

              <div className="flex items-center gap-3 pt-1">
                <input
                  type="range"
                  aria-label={`${sound.name} volume`}
                  min={0}
                  max={100}
                  value={volPct}
                  onChange={(e) => onChangeTrackVolume(sound.id, Number(e.target.value) / 100)}
                  className="flex-1 accent-teal-500 cursor-pointer"
                />
                <span
                  className={`text-xs font-mono tabular-nums w-9 text-right ${
                    isPlaying ? 'text-slate-200' : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {volPct}%
                </span>
                <button
                  type="button"
                  aria-label={`Toggle repeat loop for ${sound.name}`}
                  aria-pressed={setting.loop}
                  onClick={() => onToggleTrackLoop(sound.id)}
                  title={setting.loop ? 'Looping continuously' : 'Single 60s play'}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 border ${
                    setting.loop
                      ? isPlaying
                        ? 'border-teal-400 text-teal-300 bg-slate-800'
                        : 'border-teal-600/40 text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50'
                      : isPlaying
                      ? 'border-slate-700 text-slate-400'
                      : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <Repeat className="w-3 h-3" />
                  <span>{setting.loop ? 'Loop' : 'Once'}</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
