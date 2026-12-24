import React, { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Music2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type { MusicTrack } from "../utils/musicIntent";
import { useInAppBrowser } from "./InAppBrowserModal";

interface HiddenMusicPlayerProps {
  tracks: MusicTrack[];
  activeIndex: number;
  isPlaying: boolean;
  onSelectIndex: (idx: number) => void;
  onTogglePlay: (playing: boolean) => void;
  onNext: () => void;
  onPrev: () => void;
  onClose: () => void;
}

function formatSec(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export const HiddenMusicPlayer: React.FC<HiddenMusicPlayerProps> = ({
  tracks,
  activeIndex,
  isPlaying,
  onSelectIndex,
  onTogglePlay,
  onNext,
  onPrev,
  onClose,
}) => {
  const { openLink } = useInAppBrowser();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(30);
  const [muted, setMuted] = useState(false);
  const [showQueue, setShowQueue] = useState(false);
  const [playBlocked, setPlayBlocked] = useState(false);

  const track = tracks[activeIndex] ?? null;

  // Load new track when track changes
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !track) return;
    setCurrentTime(0);
    setDuration(30);
    setPlayBlocked(false);
    audio.src = track.previewUrl;
    audio.load();
    if (isPlaying) {
      audio.play().catch(() => {
        setPlayBlocked(true);
        onTogglePlay(false);
      });
    }
  }, [track?.id]);

  // Sync play/pause state
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !track) return;
    if (isPlaying) {
      setPlayBlocked(false);
      audio.play().catch(() => {
        setPlayBlocked(true);
        onTogglePlay(false);
      });
    } else {
      audio.pause();
    }
  }, [isPlaying, track]);

  // Sync mute state
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.muted = muted;
    }
  }, [muted]);

  // Stay completely invisible when no song is active
  if (!track || tracks.length === 0) {
    return null;
  }

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div className="px-3 sm:px-6 pb-1.5 shrink-0">
      <audio
        ref={audioRef}
        preload="auto"
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          if (Number.isFinite(e.currentTarget.duration) && e.currentTarget.duration > 0) {
            setDuration(e.currentTarget.duration);
          }
        }}
        onEnded={() => {
          if (tracks.length > 1 && activeIndex < tracks.length - 1) {
            onNext();
          } else {
            onTogglePlay(false);
            setCurrentTime(0);
          }
        }}
        onError={() => {
          onTogglePlay(false);
        }}
      />

      <div className="mx-auto max-w-3xl rounded-2xl border border-accent-line bg-surface shadow-lg overflow-hidden">
        {/* Progress bar at top edge */}
        <div
          className="h-1 w-full bg-surface-raised cursor-pointer"
          onClick={(e) => {
            const audio = audioRef.current;
            if (!audio || !duration) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            audio.currentTime = ratio * duration;
            setCurrentTime(audio.currentTime);
          }}
        >
          <div
            className="h-full bg-accent transition-[width] duration-150"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="flex items-center justify-between gap-3 px-3 py-2.5">
          {/* Artwork + Meta */}
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            {track.artworkUrl ? (
              <img
                src={track.artworkUrl}
                alt={track.title}
                referrerPolicy="no-referrer"
                className="h-10 w-10 rounded-xl object-cover shrink-0 border border-line"
              />
            ) : (
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent-text shrink-0">
                <Music2 className="w-5 h-5" />
              </div>
            )}
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-semibold text-ink-strong truncate">
                {track.title}
              </div>
              <div className="text-[11px] text-ink-muted truncate flex items-center gap-1.5">
                <span className="truncate">{track.artist}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums shrink-0">
                  {formatSec(currentTime)} / {formatSec(duration)}
                </span>
                {playBlocked && (
                  <span className="text-amber-600 dark:text-amber-400 font-medium shrink-0">
                    · Tap play
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Controls */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onPrev}
              disabled={tracks.length <= 1}
              aria-label="Previous song"
              className="h-8 w-8 flex items-center justify-center rounded-lg text-ink-muted hover:text-ink-strong hover:bg-surface-hover disabled:opacity-35 cursor-pointer"
            >
              <SkipBack className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => onTogglePlay(!isPlaying)}
              aria-label={isPlaying ? "Pause song" : "Play song"}
              className="h-9 w-9 flex items-center justify-center rounded-xl bg-accent text-white hover:bg-accent-hover active:scale-[0.96] transition cursor-pointer"
            >
              {isPlaying ? (
                <Pause className="w-4 h-4 fill-current" />
              ) : (
                <Play className="w-4 h-4 fill-current ml-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={onNext}
              disabled={tracks.length <= 1}
              aria-label="Next song"
              className="h-8 w-8 flex items-center justify-center rounded-lg text-ink-muted hover:text-ink-strong hover:bg-surface-hover disabled:opacity-35 cursor-pointer"
            >
              <SkipForward className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              aria-label={muted ? "Unmute" : "Mute"}
              className="hidden sm:flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:text-ink-strong hover:bg-surface-hover cursor-pointer"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>

            {track.viewUrl && (
              <button
                type="button"
                onClick={() => openLink(track.viewUrl, `${track.title} — ${track.artist}`)}
                title="Open full track in app window"
                aria-label="Open full track"
                className="hidden sm:flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:text-accent-text hover:bg-surface-hover cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            )}

            {tracks.length > 1 && (
              <button
                type="button"
                onClick={() => setShowQueue((v) => !v)}
                aria-label="Show matched songs"
                title="Switch matched song"
                className="h-8 w-8 flex items-center justify-center rounded-lg text-ink-muted hover:text-ink-strong hover:bg-surface-hover cursor-pointer"
              >
                {showQueue ? (
                  <ChevronDown className="w-4 h-4" />
                ) : (
                  <ChevronUp className="w-4 h-4" />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close song player"
              className="h-8 w-8 flex items-center justify-center rounded-lg text-ink-muted hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Expandable Matched Tracks */}
        {showQueue && tracks.length > 1 && (
          <div className="border-t border-line bg-surface-raised/60 max-h-48 overflow-y-auto divide-y divide-line/60">
            {tracks.map((item, idx) => {
              const active = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelectIndex(idx);
                    onTogglePlay(true);
                    setShowQueue(false);
                  }}
                  className={`w-full px-3.5 py-2 flex items-center justify-between gap-2 text-left text-xs transition cursor-pointer ${
                    active
                      ? "bg-accent-soft text-accent-text font-semibold"
                      : "text-ink hover:bg-surface-hover"
                  }`}
                >
                  <div className="min-w-0 truncate">
                    <span className="font-medium">{item.title}</span>
                    <span className="text-ink-muted"> · {item.artist}</span>
                  </div>
                  <span className="text-[10px] text-ink-muted shrink-0">
                    {active && isPlaying ? "Playing" : "Preview"}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
