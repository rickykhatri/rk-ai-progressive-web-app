import React, { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Maximize2,
  Minimize2,
  Music2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Video,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { ChatMediaPayload } from "../types/chat";
import { useInAppBrowser } from "./InAppBrowserModal";

interface InlineChatMediaCardProps {
  messageId: string;
  media: ChatMediaPayload;
  isActive: boolean;
  isPlaying: boolean;
  activeIndex: number;
  onActivate: (messageId: string, index: number, play: boolean) => void;
  onTogglePlay: (messageId: string, play: boolean) => void;
  onSelectIndex: (messageId: string, index: number) => void;
}

function formatSec(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export const InlineChatMediaCard: React.FC<InlineChatMediaCardProps> = ({
  messageId,
  media,
  isActive,
  isPlaying,
  activeIndex,
  onActivate,
  onTogglePlay,
  onSelectIndex,
}) => {
  const { openLink } = useInAppBrowser();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [localIndex, setLocalIndex] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [muted, setMuted] = useState(false);
  const [showQueue, setShowQueue] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [playBlocked, setPlayBlocked] = useState(false);

  const effectiveIndex = isActive
    ? Math.min(activeIndex, Math.max(0, media.items.length - 1))
    : Math.min(localIndex, Math.max(0, media.items.length - 1));
  const item = media.items[effectiveIndex] ?? null;
  const shouldPlay = isActive && isPlaying;
  const isVideo = media.kind === "video";

  // Sync audio / video element with active playback state
  useEffect(() => {
    const el = isVideo ? videoRef.current : audioRef.current;
    if (!el || !item) return;

    if (shouldPlay) {
      const p = el.play();
      if (p && typeof p.catch === "function") {
        p.then(() => setPlayBlocked(false)).catch(() => {
          setPlayBlocked(true);
          onTogglePlay(messageId, false);
        });
      }
    } else {
      el.pause();
    }
  }, [shouldPlay, item?.previewUrl, isVideo, messageId, onTogglePlay]);

  // Reset seek bar when switching tracks
  useEffect(() => {
    setCurrentTime(0);
    setDuration(0);
    setPlayBlocked(false);
  }, [item?.previewUrl]);

  if (!item) return null;

  const progress = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  const handlePlayPauseClick = () => {
    if (!isActive) {
      onActivate(messageId, effectiveIndex, true);
    } else {
      onTogglePlay(messageId, !isPlaying);
    }
  };

  const handleSelect = (idx: number) => {
    setLocalIndex(idx);
    onActivate(messageId, idx, true);
    setShowQueue(false);
  };

  const handleNext = () => {
    const nextIdx = (effectiveIndex + 1) % media.items.length;
    setLocalIndex(nextIdx);
    onActivate(messageId, nextIdx, true);
    if (isActive) onSelectIndex(messageId, nextIdx);
  };

  const handlePrev = () => {
    const prevIdx = (effectiveIndex - 1 + media.items.length) % media.items.length;
    setLocalIndex(prevIdx);
    onActivate(messageId, prevIdx, true);
    if (isActive) onSelectIndex(messageId, prevIdx);
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = Number(e.target.value);
    const el = isVideo ? videoRef.current : audioRef.current;
    if (!el || !duration) return;
    const nextTime = (val / 100) * duration;
    el.currentTime = nextTime;
    setCurrentTime(nextTime);
  };

  const handleFullscreen = () => {
    const el = videoRef.current as
      | (HTMLVideoElement & { webkitEnterFullscreen?: () => void })
      | null;
    if (!el) return;
    if (el.requestFullscreen) {
      el.requestFullscreen().catch(() => {});
    } else if (el.webkitEnterFullscreen) {
      el.webkitEnterFullscreen();
    }
  };

  const fullUrl = item.viewUrl || media.youtubeSearchUrl || "";

  if (isVideo) {
    const isYoutube = Boolean(item.youtubeId);

    if (isYoutube && item.youtubeId) {
      const embedSrc = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(
        item.youtubeId
      )}?autoplay=1&rel=0&modestbranding=1&playsinline=1`;

      return (
        <div className="mt-2.5 overflow-hidden rounded-2xl border border-accent-line/60 bg-surface shadow-sm max-w-xl">
          <div className="relative w-full aspect-video bg-black overflow-hidden">
            {shouldPlay ? (
              <iframe
                key={item.youtubeId}
                src={embedSrc}
                title={item.title}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
                className="w-full h-full border-0"
              />
            ) : (
              <button
                type="button"
                onClick={handlePlayPauseClick}
                aria-label={`Play ${item.title}`}
                className="group relative w-full h-full cursor-pointer"
              >
                <img
                  src={item.artworkUrl || `https://i.ytimg.com/vi/${item.youtubeId}/hqdefault.jpg`}
                  alt={item.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 flex items-center justify-center bg-black/30 group-hover:bg-black/20 transition">
                  <div className="flex h-14 w-14 items-center justify-center rounded-full bg-red-600 text-white shadow-xl group-hover:scale-105 transition">
                    <Play className="w-6 h-6 fill-current ml-0.5" />
                  </div>
                </div>
                {item.durationText && (
                  <span className="absolute right-2.5 bottom-2.5 rounded-md bg-black/80 px-2 py-0.5 text-[11px] font-semibold text-white tabular-nums">
                    {item.durationText}
                  </span>
                )}
              </button>
            )}
          </div>

          <div className="p-3 space-y-2.5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-ink-strong line-clamp-2 leading-snug">
                  {item.title}
                </div>
                <div className="text-xs text-ink-muted truncate mt-0.5">
                  {item.artist}
                  {item.durationText ? ` · ${item.durationText}` : ""}
                </div>
              </div>
              {fullUrl && (
                <button
                  type="button"
                  onClick={() => openLink(fullUrl, item.title)}
                  className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-line bg-surface-raised px-2.5 py-1 text-[11px] font-medium text-ink hover:border-accent-line hover:text-accent-text transition cursor-pointer"
                >
                  <span>Full</span>
                  <ExternalLink className="w-3 h-3" />
                </button>
              )}
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                {media.items.length > 1 && (
                  <button
                    type="button"
                    onClick={handlePrev}
                    aria-label="Previous video"
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-hover hover:text-ink-strong transition cursor-pointer"
                  >
                    <SkipBack className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={handlePlayPauseClick}
                  aria-label={shouldPlay ? "Pause video" : "Play video"}
                  className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-white hover:bg-accent-hover transition cursor-pointer"
                >
                  {shouldPlay ? (
                    <Pause className="w-4 h-4 fill-current" />
                  ) : (
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  )}
                </button>
                {media.items.length > 1 && (
                  <button
                    type="button"
                    onClick={handleNext}
                    aria-label="Next video"
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-hover hover:text-ink-strong transition cursor-pointer"
                  >
                    <SkipForward className="w-4 h-4" />
                  </button>
                )}
              </div>

              {media.items.length > 1 && (
                <button
                  type="button"
                  onClick={() => setShowQueue((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface-raised px-2.5 py-1 text-[11px] font-medium text-ink hover:bg-surface-hover transition cursor-pointer"
                >
                  <span>More ({media.items.length})</span>
                  {showQueue ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              )}
            </div>

            {showQueue && media.items.length > 1 && (
              <div className="pt-2 border-t border-line space-y-1 max-h-56 overflow-y-auto">
                {media.items.map((v, idx) => {
                  const selected = idx === effectiveIndex;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => handleSelect(idx)}
                      className={`w-full flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition cursor-pointer ${
                        selected
                          ? "bg-accent-soft border border-accent-line"
                          : "hover:bg-surface-hover"
                      }`}
                    >
                      {v.artworkUrl ? (
                        <img
                          src={v.artworkUrl}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="h-10 w-16 rounded-lg object-cover shrink-0 bg-black"
                        />
                      ) : (
                        <div className="h-10 w-16 rounded-lg bg-surface-raised flex items-center justify-center shrink-0">
                          <Video className="w-4 h-4 text-ink-muted" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-ink-strong line-clamp-1">
                          {v.title}
                        </div>
                        <div className="text-[11px] text-ink-muted truncate">
                          {v.artist}
                          {v.durationText ? ` · ${v.durationText}` : ""}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      );
    }

    return (
      <div className="mt-2.5 overflow-hidden rounded-2xl border border-accent-line/60 bg-surface shadow-sm max-w-xl">
        {/* Video Viewport */}
        <div
          className={`relative w-full bg-black overflow-hidden transition-all duration-200 ${
            expanded ? "aspect-video" : "aspect-[16/9] max-h-[260px]"
          }`}
        >
          <video
            ref={videoRef}
            src={item.previewUrl}
            poster={item.artworkUrl || undefined}
            muted={muted}
            playsInline
            preload="metadata"
            onClick={handlePlayPauseClick}
            onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
            onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
            onEnded={() => {
              if (media.items.length > 1) {
                handleNext();
              } else {
                onTogglePlay(messageId, false);
              }
            }}
            className="w-full h-full object-contain cursor-pointer"
          />

          {(!shouldPlay || playBlocked) && (
            <button
              type="button"
              onClick={handlePlayPauseClick}
              aria-label={`Play ${item.title}`}
              className="absolute inset-0 flex items-center justify-center bg-black/35 hover:bg-black/25 transition cursor-pointer"
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-accent text-white shadow-lg">
                <Play className="w-5 h-5 fill-current ml-0.5" />
              </div>
            </button>
          )}

          <div className="pointer-events-none absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-black/65 px-2.5 py-0.5 text-[10px] font-medium text-white backdrop-blur-xs">
            <Video className="w-3 h-3" />
            <span>Inline Video</span>
          </div>

          <div className="absolute right-2 top-2 flex items-center gap-1">
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              title={expanded ? "Compact size" : "Expand video"}
              aria-label={expanded ? "Compact size" : "Expand video"}
              className="flex h-7 w-7 items-center justify-center rounded-lg bg-black/60 text-white hover:bg-black/80 transition cursor-pointer"
            >
              {expanded ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={handleFullscreen}
              title="Fullscreen"
              aria-label="Fullscreen video"
              className="px-2 h-7 flex items-center justify-center rounded-lg bg-black/60 text-[10px] font-semibold text-white hover:bg-black/80 transition cursor-pointer"
            >
              FS
            </button>
          </div>
        </div>

        {/* Video Info & Controls */}
        <div className="p-3 space-y-2.5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-semibold text-ink-strong truncate">{item.title}</div>
              <div className="text-xs text-ink-muted truncate">
                {item.artist}
                {item.album ? ` · ${item.album}` : ""}
              </div>
            </div>
            {fullUrl && (
              <button
                type="button"
                onClick={() => openLink(fullUrl, `${item.title} — ${item.artist}`)}
                className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-line bg-surface-raised px-2.5 py-1 text-[11px] font-medium text-ink hover:border-accent-line hover:text-accent-text transition cursor-pointer"
              >
                <span>Full</span>
                <ExternalLink className="w-3 h-3" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <span className="w-8 text-[10px] text-ink-muted tabular-nums text-right">
              {formatSec(currentTime)}
            </span>
            <input
              type="range"
              min={0}
              max={100}
              step={0.5}
              value={progress}
              onChange={handleSeek}
              aria-label="Seek video"
              className="flex-1 h-1.5 accent-accent cursor-pointer"
            />
            <span className="w-8 text-[10px] text-ink-muted tabular-nums">
              {formatSec(duration)}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              {media.items.length > 1 && (
                <button
                  type="button"
                  onClick={handlePrev}
                  aria-label="Previous video"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-hover hover:text-ink-strong transition cursor-pointer"
                >
                  <SkipBack className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={handlePlayPauseClick}
                aria-label={shouldPlay ? "Pause video" : "Play video"}
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-white hover:bg-accent-hover transition cursor-pointer"
              >
                {shouldPlay ? (
                  <Pause className="w-4 h-4 fill-current" />
                ) : (
                  <Play className="w-4 h-4 fill-current ml-0.5" />
                )}
              </button>
              {media.items.length > 1 && (
                <button
                  type="button"
                  onClick={handleNext}
                  aria-label="Next video"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-hover hover:text-ink-strong transition cursor-pointer"
                >
                  <SkipForward className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                aria-label={muted ? "Unmute video" : "Mute video"}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-hover hover:text-ink-strong transition cursor-pointer"
              >
                {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
            </div>

            {media.items.length > 1 && (
              <button
                type="button"
                onClick={() => setShowQueue((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface-raised px-2.5 py-1 text-[11px] font-medium text-ink hover:bg-surface-hover transition cursor-pointer"
              >
                <span>More ({media.items.length})</span>
                {showQueue ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            )}
          </div>

          {showQueue && media.items.length > 1 && (
            <div className="pt-2 border-t border-line space-y-1 max-h-48 overflow-y-auto">
              {media.items.map((v, idx) => {
                const selected = idx === effectiveIndex;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => handleSelect(idx)}
                    className={`w-full flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition cursor-pointer ${
                      selected
                        ? "bg-accent-soft border border-accent-line"
                        : "hover:bg-surface-hover"
                    }`}
                  >
                    {v.artworkUrl ? (
                      <img
                        src={v.artworkUrl}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="h-9 w-14 rounded-lg object-cover shrink-0 bg-black"
                      />
                    ) : (
                      <div className="h-9 w-14 rounded-lg bg-surface-raised flex items-center justify-center shrink-0">
                        <Video className="w-4 h-4 text-ink-muted" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-ink-strong truncate">
                        {v.title}
                      </div>
                      <div className="text-[11px] text-ink-muted truncate">{v.artist}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  // Music Player Card inside Chat Message
  return (
    <div className="mt-2.5 overflow-hidden rounded-2xl border border-accent-line/60 bg-surface shadow-sm max-w-lg p-3 space-y-2.5">
      <audio
        ref={audioRef}
        src={item.previewUrl}
        muted={muted}
        preload="metadata"
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        onEnded={() => {
          if (media.items.length > 1) {
            handleNext();
          } else {
            onTogglePlay(messageId, false);
          }
        }}
      />

      <div className="flex items-center gap-3">
        {item.artworkUrl ? (
          <img
            src={item.artworkUrl}
            alt={item.title}
            referrerPolicy="no-referrer"
            className="h-14 w-14 rounded-xl object-cover shrink-0 border border-line bg-surface-raised"
          />
        ) : (
          <div className="h-14 w-14 rounded-xl bg-accent-soft text-accent-text flex items-center justify-center shrink-0">
            <Music2 className="w-6 h-6" />
          </div>
        )}

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-[10px] font-medium text-accent-text">
            <Music2 className="w-3 h-3" />
            <span>{shouldPlay ? "Playing in chat" : "Audio preview"}</span>
          </div>
          <div className="text-sm font-semibold text-ink-strong truncate">{item.title}</div>
          <div className="text-xs text-ink-muted truncate">
            {item.artist}
            {item.album ? ` · ${item.album}` : ""}
          </div>
        </div>

        {fullUrl && (
          <button
            type="button"
            onClick={() => openLink(fullUrl, `${item.title} — ${item.artist}`)}
            className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-line bg-surface-raised px-2.5 py-1 text-[11px] font-medium text-ink hover:border-accent-line hover:text-accent-text transition cursor-pointer"
          >
            <span>Full</span>
            <ExternalLink className="w-3 h-3" />
          </button>
        )}
      </div>

      <div className="flex items-center gap-2">
        <span className="w-8 text-[10px] text-ink-muted tabular-nums text-right">
          {formatSec(currentTime)}
        </span>
        <input
          type="range"
          min={0}
          max={100}
          step={0.5}
          value={progress}
          onChange={handleSeek}
          aria-label="Seek song"
          className="flex-1 h-1.5 accent-accent cursor-pointer"
        />
        <span className="w-8 text-[10px] text-ink-muted tabular-nums">
          {formatSec(duration)}
        </span>
      </div>

      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          {media.items.length > 1 && (
            <button
              type="button"
              onClick={handlePrev}
              aria-label="Previous song"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-hover hover:text-ink-strong transition cursor-pointer"
            >
              <SkipBack className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={handlePlayPauseClick}
            aria-label={shouldPlay ? "Pause song" : "Play song"}
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-white hover:bg-accent-hover transition cursor-pointer"
          >
            {shouldPlay ? (
              <Pause className="w-4 h-4 fill-current" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" />
            )}
          </button>
          {media.items.length > 1 && (
            <button
              type="button"
              onClick={handleNext}
              aria-label="Next song"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-hover hover:text-ink-strong transition cursor-pointer"
            >
              <SkipForward className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            aria-label={muted ? "Unmute song" : "Mute song"}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-hover hover:text-ink-strong transition cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>

        {playBlocked && (
          <span className="text-[10px] text-amber-600 dark:text-amber-400">
            Tap play to start audio
          </span>
        )}

        {media.items.length > 1 && (
          <button
            type="button"
            onClick={() => setShowQueue((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface-raised px-2.5 py-1 text-[11px] font-medium text-ink hover:bg-surface-hover transition cursor-pointer"
          >
            <span>More ({media.items.length})</span>
            {showQueue ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        )}
      </div>

      {showQueue && media.items.length > 1 && (
        <div className="pt-2 border-t border-line space-y-1 max-h-48 overflow-y-auto">
          {media.items.map((t, idx) => {
            const selected = idx === effectiveIndex;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => handleSelect(idx)}
                className={`w-full flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition cursor-pointer ${
                  selected
                    ? "bg-accent-soft border border-accent-line"
                    : "hover:bg-surface-hover"
                }`}
              >
                {t.artworkUrl ? (
                  <img
                    src={t.artworkUrl}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="h-9 w-9 rounded-lg object-cover shrink-0 bg-surface-raised"
                  />
                ) : (
                  <div className="h-9 w-9 rounded-lg bg-surface-raised flex items-center justify-center shrink-0">
                    <Music2 className="w-4 h-4 text-ink-muted" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-ink-strong truncate">{t.title}</div>
                  <div className="text-[11px] text-ink-muted truncate">{t.artist}</div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
