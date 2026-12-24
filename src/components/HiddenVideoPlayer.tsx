import React, { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Video,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type { VideoTrack } from "../utils/musicIntent";
import { useInAppBrowser } from "./InAppBrowserModal";

interface HiddenVideoPlayerProps {
  videos: VideoTrack[];
  activeIndex: number;
  isPlaying: boolean;
  youtubeSearchUrl?: string;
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

export const HiddenVideoPlayer: React.FC<HiddenVideoPlayerProps> = ({
  videos,
  activeIndex,
  isPlaying,
  youtubeSearchUrl,
  onSelectIndex,
  onTogglePlay,
  onNext,
  onPrev,
  onClose,
}) => {
  const { openLink } = useInAppBrowser();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [muted, setMuted] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [showQueue, setShowQueue] = useState(false);
  const [playBlocked, setPlayBlocked] = useState(false);

  const video = videos[activeIndex] ?? null;

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !video) return;
    setCurrentTime(0);
    setDuration(0);
    setPlayBlocked(false);
    el.src = video.previewUrl;
    el.load();
    if (isPlaying) {
      el.play().catch(() => {
        setPlayBlocked(true);
        onTogglePlay(false);
      });
    }
  }, [video?.id]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !video) return;
    if (isPlaying) {
      setPlayBlocked(false);
      el.play().catch(() => {
        setPlayBlocked(true);
        onTogglePlay(false);
      });
    } else {
      el.pause();
    }
  }, [isPlaying, video]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.muted = muted;
    }
  }, [muted]);

  // Completely invisible when no video is active
  if (!video || videos.length === 0) {
    return null;
  }

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div className="px-3 sm:px-6 pb-1.5 shrink-0">
      <div
        className={`mx-auto rounded-2xl border border-accent-line bg-surface shadow-xl overflow-hidden transition-all ${
          expanded ? "max-w-2xl" : "max-w-3xl"
        }`}
      >
        <div
          className={`flex ${
            expanded ? "flex-col" : "flex-row items-center gap-3 p-2.5"
          }`}
        >
          {/* Video Surface */}
          <div
            className={`relative bg-black overflow-hidden shrink-0 cursor-pointer group ${
              expanded
                ? "w-full aspect-video max-h-[300px]"
                : "w-32 sm:w-44 aspect-video rounded-xl"
            }`}
            onClick={() => onTogglePlay(!isPlaying)}
          >
            <video
              ref={videoRef}
              poster={video.artworkUrl || undefined}
              playsInline
              preload="auto"
              onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
              onLoadedMetadata={(e) => {
                if (Number.isFinite(e.currentTarget.duration) && e.currentTarget.duration > 0) {
                  setDuration(e.currentTarget.duration);
                }
              }}
              onEnded={() => {
                if (videos.length > 1 && activeIndex < videos.length - 1) {
                  onNext();
                } else {
                  onTogglePlay(false);
                  setCurrentTime(0);
                }
              }}
              onError={() => onTogglePlay(false)}
              className="w-full h-full object-contain bg-black"
            />
            {(!isPlaying || playBlocked) && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/35">
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-accent text-white shadow-lg">
                  <Play className="w-4 h-4 fill-current ml-0.5" />
                </div>
              </div>
            )}
          </div>

          {/* Info & Controls */}
          <div className={`min-w-0 flex-1 space-y-2 ${expanded ? "p-3" : ""}`}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-semibold text-ink-strong truncate flex items-center gap-1.5">
                  <Video className="w-3.5 h-3.5 text-accent-text shrink-0" />
                  <span className="truncate">{video.title}</span>
                </div>
                <div className="text-[11px] text-ink-muted truncate">
                  {video.artist} · {formatSec(currentTime)} / {formatSec(duration)}
                  {playBlocked ? " · Tap play" : ""}
                </div>
              </div>

              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setExpanded((e) => !e)}
                  title={expanded ? "Compact video player" : "Expand video player"}
                  aria-label={expanded ? "Compact video player" : "Expand video player"}
                  className="h-7 w-7 flex items-center justify-center rounded-lg text-ink-muted hover:text-ink-strong hover:bg-surface-hover cursor-pointer"
                >
                  {expanded ? (
                    <Minimize2 className="w-3.5 h-3.5" />
                  ) : (
                    <Maximize2 className="w-3.5 h-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const el = videoRef.current;
                    if (el && el.requestFullscreen) {
                      void el.requestFullscreen().catch(() => {});
                    }
                  }}
                  title="Fullscreen"
                  aria-label="Fullscreen video"
                  className="hidden sm:flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted hover:text-ink-strong hover:bg-surface-hover cursor-pointer"
                >
                  <span className="text-[10px] font-bold">FS</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close video player"
                  className="h-7 w-7 flex items-center justify-center rounded-lg text-ink-muted hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Seek Bar */}
            <div
              className="h-1.5 w-full rounded-full bg-surface-raised cursor-pointer overflow-hidden"
              onClick={(e) => {
                const el = videoRef.current;
                if (!el || !duration) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                el.currentTime = ratio * duration;
                setCurrentTime(el.currentTime);
              }}
            >
              <div
                className="h-full bg-accent transition-[width] duration-150"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            {/* Control Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={onPrev}
                  disabled={videos.length <= 1}
                  aria-label="Previous video"
                  className="h-8 w-8 flex items-center justify-center rounded-lg text-ink-muted hover:text-ink-strong hover:bg-surface-hover disabled:opacity-35 cursor-pointer"
                >
                  <SkipBack className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onTogglePlay(!isPlaying)}
                  aria-label={isPlaying ? "Pause video" : "Play video"}
                  className="h-8 w-8 flex items-center justify-center rounded-xl bg-accent text-white hover:bg-accent-hover cursor-pointer"
                >
                  {isPlaying ? (
                    <Pause className="w-3.5 h-3.5 fill-current" />
                  ) : (
                    <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={onNext}
                  disabled={videos.length <= 1}
                  aria-label="Next video"
                  className="h-8 w-8 flex items-center justify-center rounded-lg text-ink-muted hover:text-ink-strong hover:bg-surface-hover disabled:opacity-35 cursor-pointer"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setMuted((m) => !m)}
                  aria-label={muted ? "Unmute video" : "Mute video"}
                  className="h-8 w-8 flex items-center justify-center rounded-lg text-ink-muted hover:text-ink-strong hover:bg-surface-hover cursor-pointer"
                >
                  {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                {(video.viewUrl || youtubeSearchUrl) && (
                  <button
                    type="button"
                    onClick={() =>
                      openLink(
                        video.viewUrl || youtubeSearchUrl!,
                        `${video.title} — ${video.artist}`
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface-raised px-2 py-1 text-[11px] font-medium text-ink hover:border-accent-line hover:text-accent-text cursor-pointer"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>Full</span>
                  </button>
                )}

                {videos.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setShowQueue((v) => !v)}
                    className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface-raised px-2 py-1 text-[11px] font-medium text-ink hover:border-accent-line cursor-pointer"
                  >
                    <span>More</span>
                    {showQueue ? (
                      <ChevronDown className="w-3 h-3" />
                    ) : (
                      <ChevronUp className="w-3 h-3" />
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Matched Videos List */}
        {showQueue && videos.length > 1 && (
          <div className="border-t border-line bg-surface-raised/60 max-h-44 overflow-y-auto divide-y divide-line/60">
            {videos.map((item, idx) => {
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
                    {active && isPlaying ? "Playing" : "Watch"}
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
