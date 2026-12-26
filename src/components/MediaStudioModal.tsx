import React, { useState, useEffect } from "react";
import {
  Check,
  Clapperboard,
  Download,
  FileText,
  Film,
  Image as ImageIcon,
  Loader2,
  Play,
  RefreshCw,
  Share2,
  Sparkles,
  Video,
  Wand2,
  X,
} from "lucide-react";
import {
  downloadBlob,
  downloadFileFromUrl,
  fetchFreeAIImage,
  type ImageAspectRatio,
  type ImageStylePreset,
  renderAndRecordMotionVideo,
  renderCinematicVideoFromImage,
  type VideoTheme,
} from "../utils/mediaStudio";
import { buildCustomPDFFile, generateCustomPDF } from "../utils/pdfGenerator";
import { useInAppBrowser } from "./InAppBrowserModal";
import type { ChatThread } from "../types/chat";
import type { SharePayload } from "../utils/shareHelper";

interface MediaStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeThread?: ChatThread | null;
  initialTab?: "image" | "video" | "pdf";
  initialPrompt?: string;
  onShare?: (payload: SharePayload) => void;
}

export const MediaStudioModal: React.FC<MediaStudioModalProps> = ({
  isOpen,
  onClose,
  activeThread,
  initialTab = "image",
  initialPrompt = "",
  onShare,
}) => {
  const { openLink } = useInAppBrowser();
  const [tab, setTab] = useState<"image" | "video" | "pdf">(initialTab);

  // Image tab state
  const [imagePrompt, setImagePrompt] = useState(
    "A sleek futuristic holographic AI sphere floating in a dark minimalist studio"
  );
  const [imageStyle, setImageStyle] = useState<ImageStylePreset>("photorealistic");
  const [imageAspect, setImageAspect] = useState<ImageAspectRatio>("1:1");
  const [generatedImageUrl, setGeneratedImageUrl] = useState<string | null>(null);
  const [imageProvider, setImageProvider] = useState<string>("flux");
  const [isGeneratingImage, setIsGeneratingImage] = useState(false);
  const [imageStatusText, setImageStatusText] = useState("");

  // Video tab state
  const [videoMode, setVideoMode] = useState<"cinematic" | "card">("cinematic");
  const [videoPrompt, setVideoPrompt] = useState(
    "A breathtaking cinematic sunset over a calm ocean with gentle waves and glowing horizon"
  );
  const [videoSceneImage, setVideoSceneImage] = useState<string | null>(null);
  const [videoMotionStyle, setVideoMotionStyle] = useState<"zoom-in" | "pan-right" | "dramatic-orbit">(
    "zoom-in"
  );
  const [videoAspect, setVideoAspect] = useState<ImageAspectRatio>("16:9");
  const [videoTitle, setVideoTitle] = useState("Rk Ai Smart Studio");
  const [videoSubtitle, setVideoSubtitle] = useState("Fast, Intelligent & Next-Generation PWA");
  const [videoTheme, setVideoTheme] = useState<VideoTheme>("cyber");
  const [videoDuration, setVideoDuration] = useState<number>(5);
  const [isRecordingVideo, setIsRecordingVideo] = useState(false);
  const [videoProgress, setVideoProgress] = useState(0);
  const [videoStatusText, setVideoStatusText] = useState("");
  const [recordedVideoBlob, setRecordedVideoBlob] = useState<Blob | null>(null);
  const [recordedVideoUrl, setRecordedVideoUrl] = useState<string | null>(null);

  // PDF tab state
  const [pdfTitle, setPdfTitle] = useState(() => activeThread?.title || "Project Report");
  const [pdfSubtitle, setPdfSubtitle] = useState("Generated with Rk Ai");
  const [pdfContent, setPdfContent] = useState(() => {
    if (activeThread && activeThread.messages.length > 0) {
      return activeThread.messages
        .map((m) => `${m.role === "assistant" ? "### Rk Ai" : "### You"}\n\n${m.text}`)
        .join("\n\n---\n\n");
    }
    return `# Executive Summary\n\nWelcome to your professional document created with Rk Ai.\n\n## Key Highlights\n* Seamless cross-platform PWA experience\n* Built-in multi-theme custom styling\n* Instant media export and client-side processing\n\n> "Simplicity and precision define great technology."\n\nFeel free to customize this text and export your high-resolution PDF document.`;
  });
  const [pdfDownloaded, setPdfDownloaded] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setTab(initialTab);
      if (initialPrompt && initialPrompt.trim()) {
        setImagePrompt(initialPrompt.trim());
        setVideoPrompt(initialPrompt.trim());
        setVideoTitle(initialPrompt.trim().slice(0, 50));
      }
      if (activeThread && activeThread.title) {
        setPdfTitle(activeThread.title);
      }
    }
  }, [isOpen, initialTab, initialPrompt, activeThread]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  // Cleanup recorded object URL on unmount or tab switch
  useEffect(() => {
    return () => {
      if (recordedVideoUrl) {
        URL.revokeObjectURL(recordedVideoUrl);
      }
    };
  }, [recordedVideoUrl]);

  const handleGenerateImage = async () => {
    if (!imagePrompt.trim()) return;
    setIsGeneratingImage(true);
    setImageStatusText("Synthesizing high-resolution AI visual...");

    try {
      const res = await fetchFreeAIImage({
        prompt: imagePrompt,
        style: imageStyle,
        aspectRatio: imageAspect,
        seed: Math.floor(Math.random() * 1000000),
      });

      setGeneratedImageUrl(res.imageUrl);
      setImageProvider(res.provider);
    } catch (err) {
      console.error("AI image generation error:", err);
    } finally {
      setIsGeneratingImage(false);
      setImageStatusText("");
    }
  };

  const handleDownloadImage = async () => {
    if (!generatedImageUrl) return;
    try {
      const safeName = imagePrompt
        .slice(0, 30)
        .replace(/[^\w\s-]/g, "")
        .trim()
        .replace(/\s+/g, "_");
      await downloadFileFromUrl(generatedImageUrl, `${safeName || "ai_image"}.png`);
    } catch {
      openLink(generatedImageUrl, imagePrompt.slice(0, 60) || "Generated Image");
    }
  };

  const handleShareImage = () => {
    if (!generatedImageUrl || !onShare) return;
    const safeName =
      imagePrompt.slice(0, 30).replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "_") ||
      "ai_image";
    onShare({
      kind: "file",
      title: `AI Image: ${imagePrompt.slice(0, 50)}`,
      description: `Created with Rk Ai Studio (${imageStyle}, ${imageAspect})`,
      textPreview: `${imagePrompt}\n\nImage link: ${generatedImageUrl}`,
      filename: `${safeName}.png`,
      formatLabel: "PNG Image",
      buildFile: async () => {
        if (generatedImageUrl.startsWith("data:")) {
          const res = await fetch(generatedImageUrl);
          const blob = await res.blob();
          return new File([blob], `${safeName}.png`, { type: "image/png" });
        }
        const proxyUrl = `/api/proxy-image?url=${encodeURIComponent(generatedImageUrl)}`;
        const res = await fetch(proxyUrl);
        const blob = await res.blob();
        return new File([blob], `${safeName}.png`, { type: blob.type || "image/png" });
      },
    });
  };

  // Switch to Motion Video tab and pre-load this image as the scene
  const handleAnimateImageToVideo = () => {
    if (!generatedImageUrl) return;
    setVideoSceneImage(generatedImageUrl);
    setVideoTitle(imagePrompt.slice(0, 60));
    setVideoAspect(imageAspect);
    setVideoMode("cinematic");
    setTab("video");
  };

  const handleRecordVideo = async () => {
    setIsRecordingVideo(true);
    setVideoProgress(0);
    setRecordedVideoBlob(null);
    if (recordedVideoUrl) URL.revokeObjectURL(recordedVideoUrl);
    setRecordedVideoUrl(null);

    try {
      if (videoMode === "cinematic") {
        setVideoStatusText("Preparing cinematic scene...");
        let sceneUrl = videoSceneImage;

        // If no preloaded image, generate one first
        if (!sceneUrl) {
          setVideoStatusText("Generating AI visual scene...");
          const res = await fetchFreeAIImage({
            prompt: videoPrompt,
            style: "cinematic",
            aspectRatio: videoAspect,
          });
          sceneUrl = res.imageUrl;
          setVideoSceneImage(sceneUrl);
        }

        setVideoStatusText("Rendering Ken Burns motion & camera effects...");
        const blob = await renderCinematicVideoFromImage({
          imageUrl: sceneUrl,
          title: videoTitle || videoPrompt.slice(0, 50),
          subtitle: videoSubtitle,
          aspectRatio: videoAspect,
          durationSeconds: videoDuration,
          motionStyle: videoMotionStyle,
          onProgress: (pct) => setVideoProgress(pct),
        });

        setRecordedVideoBlob(blob);
        const url = URL.createObjectURL(blob);
        setRecordedVideoUrl(url);
      } else {
        // Mode B: Motion typography card
        setVideoStatusText("Rendering kinetic typography & particles...");
        const blob = await renderAndRecordMotionVideo({
          title: videoTitle,
          subtitle: videoSubtitle,
          theme: videoTheme,
          durationSeconds: videoDuration,
          onProgress: (pct) => setVideoProgress(pct),
        });

        setRecordedVideoBlob(blob);
        const url = URL.createObjectURL(blob);
        setRecordedVideoUrl(url);
      }
    } catch (err) {
      console.error("Video record error:", err);
    } finally {
      setIsRecordingVideo(false);
      setVideoStatusText("");
    }
  };

  const handleDownloadVideo = () => {
    if (!recordedVideoBlob) return;
    const safeName = (videoTitle || videoPrompt)
      .slice(0, 30)
      .replace(/[^\w\s-]/g, "")
      .trim()
      .replace(/\s+/g, "_");
    downloadBlob(recordedVideoBlob, `${safeName || "motion_video"}.webm`);
  };

  const handleShareVideo = () => {
    if (!recordedVideoBlob || !onShare) return;
    const safeName =
      (videoTitle || videoPrompt).slice(0, 30).replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "_") ||
      "motion_video";
    const file = new File([recordedVideoBlob], `${safeName}.webm`, {
      type: recordedVideoBlob.type || "video/webm",
    });
    onShare({
      kind: "file",
      title: videoTitle || videoPrompt || "Motion Video",
      description: videoSubtitle || "Created with Rk Ai Motion Studio",
      textPreview: `${videoTitle}\n${videoSubtitle}`,
      filename: file.name,
      formatLabel: "WebM Motion Video",
      file,
    });
  };

  const handleGeneratePDF = () => {
    generateCustomPDF({
      title: pdfTitle,
      subtitle: pdfSubtitle,
      content: pdfContent,
    });
    setPdfDownloaded(true);
    setTimeout(() => setPdfDownloaded(false), 2500);
  };

  const handleSharePDF = () => {
    if (!onShare) return;
    const file = buildCustomPDFFile({
      title: pdfTitle,
      subtitle: pdfSubtitle,
      content: pdfContent,
    });
    onShare({
      kind: "file",
      title: pdfTitle || "PDF Document",
      description: pdfSubtitle || "Generated with Rk Ai",
      textPreview: pdfContent,
      filename: file.name,
      formatLabel: "PDF Document",
      file,
    });
  };

  if (!isOpen) return null;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="studio-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col rounded-2xl border border-line bg-surface shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-soft text-accent-text">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 id="studio-title" className="text-base sm:text-lg font-semibold text-ink-strong">
                Rk Ai Creation Studio
              </h2>
              <p className="text-xs text-ink-muted">
                100% Free AI Image, Motion Video &amp; PDF Creation
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            aria-label="Close studio"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-ink-muted hover:bg-surface-hover cursor-pointer z-10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Studio Tabs */}
        <div className="flex border-b border-line bg-surface-raised/40 px-5 pt-2 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setTab("image")}
            className={`flex items-center gap-2 border-b-2 px-4 py-3 text-xs sm:text-sm font-medium transition cursor-pointer whitespace-nowrap shrink-0 ${
              tab === "image"
                ? "border-accent text-accent-text"
                : "border-transparent text-ink-muted hover:text-ink-strong"
            }`}
          >
            <ImageIcon className="w-4 h-4" />
            <span>AI Image (Free)</span>
          </button>
          <button
            type="button"
            onClick={() => setTab("video")}
            className={`flex items-center gap-2 border-b-2 px-4 py-3 text-xs sm:text-sm font-medium transition cursor-pointer whitespace-nowrap shrink-0 ${
              tab === "video"
                ? "border-accent text-accent-text"
                : "border-transparent text-ink-muted hover:text-ink-strong"
            }`}
          >
            <Video className="w-4 h-4" />
            <span>Motion Video (Cinematic)</span>
          </button>
          <button
            type="button"
            onClick={() => setTab("pdf")}
            className={`flex items-center gap-2 border-b-2 px-4 py-3 text-xs sm:text-sm font-medium transition cursor-pointer whitespace-nowrap shrink-0 ${
              tab === "pdf"
                ? "border-accent text-accent-text"
                : "border-transparent text-ink-muted hover:text-ink-strong"
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>PDF Document</span>
          </button>
        </div>

        {/* Tab Content */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-5 space-y-5">
          {/* TAB 1: AI IMAGE */}
          {tab === "image" && (
            <div className="space-y-4">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-ink-strong">
                    Image Prompt
                  </label>
                  <span className="text-[11px] font-medium text-emerald-500 bg-emerald-500/10 px-2 py-0.5 rounded-full">
                    Zero Cost · Flux &amp; Turbo
                  </span>
                </div>
                <textarea
                  value={imagePrompt}
                  onChange={(e) => setImagePrompt(e.target.value)}
                  placeholder="Describe what you want to visualize in vivid detail..."
                  rows={3}
                  className="w-full rounded-xl border border-line bg-surface-raised p-3 text-sm text-ink-strong placeholder:text-ink-muted focus:border-accent focus:outline-none"
                />
              </div>

              {/* Sample Prompts */}
              <div>
                <div className="text-xs font-medium text-ink-muted mb-2">Quick Visual Ideas:</div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    "Futuristic neon cyberpunk supercar in rainy Tokyo",
                    "A cozy wooden cabin in snowy pine mountains at sunrise",
                    "Abstract geometric 3D glass sculpture with rainbow refraction",
                    "Majestic golden eagle soaring over misty emerald valleys",
                  ].map((idea) => (
                    <button
                      key={idea}
                      type="button"
                      onClick={() => setImagePrompt(idea)}
                      className="rounded-lg border border-line bg-surface-raised/60 px-2.5 py-1 text-xs text-ink-muted hover:border-line-strong hover:text-ink-strong transition cursor-pointer"
                    >
                      {idea.slice(0, 36)}...
                    </button>
                  ))}
                </div>
              </div>

              {/* Style & Aspect Ratio */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-ink-strong block mb-1.5">
                    Artistic Style
                  </label>
                  <select
                    value={imageStyle}
                    onChange={(e) => setImageStyle(e.target.value as ImageStylePreset)}
                    className="w-full rounded-xl border border-line bg-surface-raised px-3 py-2 text-xs sm:text-sm text-ink-strong focus:border-accent focus:outline-none"
                  >
                    <option value="photorealistic">Photorealistic (8K Masterwork)</option>
                    <option value="cinematic">Cinematic 35mm Movie Still</option>
                    <option value="3d-render">3D Octane Digital Render</option>
                    <option value="anime">Anime &amp; Studio Ghibli</option>
                    <option value="cyberpunk">Cyberpunk Neon Synthwave</option>
                    <option value="minimalist">Minimalist Modern Graphic</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-semibold text-ink-strong block mb-1.5">
                    Aspect Ratio
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(["1:1", "16:9", "9:16"] as ImageAspectRatio[]).map((ar) => (
                      <button
                        key={ar}
                        type="button"
                        onClick={() => setImageAspect(ar)}
                        className={`rounded-xl border py-2 text-xs font-medium transition cursor-pointer ${
                          imageAspect === ar
                            ? "border-accent bg-accent-soft text-accent-text"
                            : "border-line bg-surface-raised text-ink-muted hover:text-ink-strong"
                        }`}
                      >
                        {ar === "1:1" ? "1:1 Square" : ar === "16:9" ? "16:9 Wide" : "9:16 Story"}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Generate Button */}
              <div className="pt-1">
                <button
                  type="button"
                  onClick={handleGenerateImage}
                  disabled={isGeneratingImage || !imagePrompt.trim()}
                  className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-accent-hover active:scale-[0.99] disabled:opacity-50 transition cursor-pointer"
                >
                  {isGeneratingImage ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{imageStatusText || "Generating with AI model..."}</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>Create Free AI Image</span>
                    </>
                  )}
                </button>
              </div>

              {/* Preview & Download */}
              {generatedImageUrl && (
                <div className="rounded-2xl border border-line bg-surface-raised/40 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-ink-strong">
                      Generated AI Preview
                    </span>
                    <span className="text-[11px] font-medium text-ink-muted uppercase">
                      Provider: {imageProvider}
                    </span>
                  </div>
                  <div className="relative overflow-hidden rounded-xl border border-line bg-black/90 flex items-center justify-center max-h-[380px]">
                    <img
                      src={generatedImageUrl}
                      alt={imagePrompt}
                      className="max-h-[380px] w-full object-contain"
                    />
                  </div>

                  {/* Actions Grid */}
                  <div className="flex flex-col sm:flex-row gap-2">
                    <button
                      type="button"
                      onClick={handleDownloadImage}
                      className="flex-1 flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2 text-xs sm:text-sm font-medium text-white hover:bg-accent-hover transition cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                      <span>Download Image (.png)</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleAnimateImageToVideo}
                      className="flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-accent bg-accent-soft px-4 py-2 text-xs sm:text-sm font-semibold text-accent-text hover:bg-accent/20 transition cursor-pointer"
                    >
                      <Wand2 className="w-4 h-4" />
                      <span>Animate to Video</span>
                    </button>

                    {onShare && (
                      <button
                        type="button"
                        onClick={handleShareImage}
                        className="flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-line bg-surface px-4 py-2 text-xs sm:text-sm font-medium text-ink hover:bg-surface-hover transition cursor-pointer"
                      >
                        <Share2 className="w-4 h-4" />
                        <span>Share</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={handleGenerateImage}
                      className="flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-line bg-surface px-4 py-2 text-xs sm:text-sm font-medium text-ink hover:bg-surface-hover transition cursor-pointer"
                    >
                      <RefreshCw className="w-4 h-4" />
                      <span>Regenerate</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: MOTION VIDEO */}
          {tab === "video" && (
            <div className="space-y-4">
              {/* Mode Selector */}
              <div className="flex rounded-xl border border-line bg-surface-raised p-1 gap-1">
                <button
                  type="button"
                  onClick={() => setVideoMode("cinematic")}
                  className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition cursor-pointer ${
                    videoMode === "cinematic"
                      ? "bg-accent text-white shadow-sm"
                      : "text-ink-muted hover:text-ink-strong"
                  }`}
                >
                  Cinematic AI Scene Video
                </button>
                <button
                  type="button"
                  onClick={() => setVideoMode("card")}
                  className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition cursor-pointer ${
                    videoMode === "card"
                      ? "bg-accent text-white shadow-sm"
                      : "text-ink-muted hover:text-ink-strong"
                  }`}
                >
                  Kinetic Motion Card
                </button>
              </div>

              {/* Mode A: Cinematic AI Scene Video */}
              {videoMode === "cinematic" && (
                <div className="space-y-3">
                  <div>
                    <label className="text-xs font-semibold text-ink-strong block mb-1.5">
                      Scene Description / Prompt
                    </label>
                    <textarea
                      value={videoPrompt}
                      onChange={(e) => setVideoPrompt(e.target.value)}
                      placeholder="Describe the cinematic scene to animate..."
                      rows={2}
                      className="w-full rounded-xl border border-line bg-surface-raised p-3 text-sm text-ink-strong placeholder:text-ink-muted focus:border-accent focus:outline-none"
                    />
                  </div>

                  {/* Preloaded Image Banner */}
                  {videoSceneImage && (
                    <div className="flex items-center gap-3 rounded-xl border border-accent/40 bg-accent-soft/40 p-2.5">
                      <img
                        src={videoSceneImage}
                        alt="Preloaded scene"
                        className="h-12 w-12 rounded-lg object-cover border border-line"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-semibold text-accent-text">
                          Preloaded Scene Visual Ready
                        </div>
                        <div className="text-[11px] text-ink-muted truncate">
                          Will apply cinematic camera movement to this visual
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setVideoSceneImage(null)}
                        className="text-xs text-ink-muted hover:text-red-400 p-1"
                      >
                        Reset
                      </button>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="text-xs font-semibold text-ink-strong block mb-1.5">
                        Camera Motion
                      </label>
                      <select
                        value={videoMotionStyle}
                        onChange={(e) =>
                          setVideoMotionStyle(
                            e.target.value as "zoom-in" | "pan-right" | "dramatic-orbit"
                          )
                        }
                        className="w-full rounded-xl border border-line bg-surface-raised px-3 py-2 text-xs sm:text-sm text-ink-strong focus:border-accent focus:outline-none"
                      >
                        <option value="zoom-in">Ken Burns Slow Zoom-In</option>
                        <option value="pan-right">Cinematic Slow Pan</option>
                        <option value="dramatic-orbit">Dramatic Horizon Sway</option>
                      </select>
                    </div>

                    <div>
                      <label className="text-xs font-semibold text-ink-strong block mb-1.5">
                        Aspect Ratio
                      </label>
                      <select
                        value={videoAspect}
                        onChange={(e) => setVideoAspect(e.target.value as ImageAspectRatio)}
                        className="w-full rounded-xl border border-line bg-surface-raised px-3 py-2 text-xs sm:text-sm text-ink-strong focus:border-accent focus:outline-none"
                      >
                        <option value="16:9">16:9 Landscape Video</option>
                        <option value="9:16">9:16 Reel / Story</option>
                        <option value="1:1">1:1 Square Post</option>
                      </select>
                    </div>

                    <div>
                      <label className="text-xs font-semibold text-ink-strong block mb-1.5">
                        Duration
                      </label>
                      <select
                        value={videoDuration}
                        onChange={(e) => setVideoDuration(Number(e.target.value))}
                        className="w-full rounded-xl border border-line bg-surface-raised px-3 py-2 text-xs sm:text-sm text-ink-strong focus:border-accent focus:outline-none"
                      >
                        <option value={4}>4 Seconds (Fast)</option>
                        <option value={6}>6 Seconds (Standard)</option>
                        <option value={8}>8 Seconds (Cinematic)</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-ink-strong block mb-1.5">
                      Lower-Third Overlay Headline (Optional)
                    </label>
                    <input
                      type="text"
                      value={videoTitle}
                      onChange={(e) => setVideoTitle(e.target.value)}
                      placeholder="Title or message overlaid on video..."
                      className="w-full rounded-xl border border-line bg-surface-raised px-3 py-2 text-sm text-ink-strong focus:border-accent focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {/* Mode B: Kinetic Typography Card */}
              {videoMode === "card" && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-semibold text-ink-strong block mb-1.5">
                        Headline
                      </label>
                      <input
                        type="text"
                        value={videoTitle}
                        onChange={(e) => setVideoTitle(e.target.value)}
                        placeholder="Enter headline..."
                        className="w-full rounded-xl border border-line bg-surface-raised px-3 py-2 text-sm text-ink-strong focus:border-accent focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-ink-strong block mb-1.5">
                        Subtitle / Caption
                      </label>
                      <input
                        type="text"
                        value={videoSubtitle}
                        onChange={(e) => setVideoSubtitle(e.target.value)}
                        placeholder="Enter caption..."
                        className="w-full rounded-xl border border-line bg-surface-raised px-3 py-2 text-sm text-ink-strong focus:border-accent focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-semibold text-ink-strong block mb-1.5">
                        Visual Theme
                      </label>
                      <select
                        value={videoTheme}
                        onChange={(e) => setVideoTheme(e.target.value as VideoTheme)}
                        className="w-full rounded-xl border border-line bg-surface-raised px-3 py-2 text-xs sm:text-sm text-ink-strong focus:border-accent focus:outline-none"
                      >
                        <option value="cyber">Cyber Neon (Cyan &amp; Blue Glow)</option>
                        <option value="sunset">Sunset Rose (Crimson &amp; Warm Amber)</option>
                        <option value="emerald">Emerald Aurora (Lush Green Glow)</option>
                        <option value="obsidian">Obsidian OLED (Pure Dark &amp; Minimal)</option>
                        <option value="nord">Nord Slate (Scandinavian Frost)</option>
                      </select>
                    </div>

                    <div>
                      <label className="text-xs font-semibold text-ink-strong block mb-1.5">
                        Duration
                      </label>
                      <div className="grid grid-cols-3 gap-1.5">
                        {[3, 5, 8].map((sec) => (
                          <button
                            key={sec}
                            type="button"
                            onClick={() => setVideoDuration(sec)}
                            className={`rounded-xl border py-2 text-xs font-medium transition cursor-pointer ${
                              videoDuration === sec
                                ? "border-accent bg-accent-soft text-accent-text"
                                : "border-line bg-surface-raised text-ink-muted hover:text-ink-strong"
                            }`}
                          >
                            {sec}s
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Record / Render Button */}
              <div className="pt-1">
                <button
                  type="button"
                  onClick={handleRecordVideo}
                  disabled={isRecordingVideo}
                  className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-accent-hover active:scale-[0.99] disabled:opacity-50 transition cursor-pointer"
                >
                  {isRecordingVideo ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>
                        {videoStatusText || `Rendering Video ${videoProgress}%`}...
                      </span>
                    </>
                  ) : (
                    <>
                      <Film className="w-4 h-4" />
                      <span>
                        {videoMode === "cinematic"
                          ? "Render Cinematic Scene Video"
                          : "Create Motion Typography Video"}
                      </span>
                    </>
                  )}
                </button>
              </div>

              {/* Video Player & Download */}
              {recordedVideoUrl && (
                <div className="rounded-2xl border border-line bg-surface-raised/40 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-ink-strong">
                      Rendered Motion Video Playback
                    </span>
                    <span className="text-[11px] font-medium text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full">
                      Ready to Download
                    </span>
                  </div>
                  <div className="overflow-hidden rounded-xl border border-line bg-black">
                    <video
                      src={recordedVideoUrl}
                      controls
                      autoPlay
                      loop
                      playsInline
                      className="w-full aspect-video object-contain"
                    />
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <button
                      type="button"
                      onClick={handleDownloadVideo}
                      className="flex-1 flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2 text-xs sm:text-sm font-medium text-white hover:bg-accent-hover transition cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                      <span>Download Video (.webm)</span>
                    </button>
                    {onShare && (
                      <button
                        type="button"
                        onClick={handleShareVideo}
                        className="flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-accent-line bg-accent-soft px-4 py-2 text-xs sm:text-sm font-semibold text-accent-text hover:opacity-90 transition cursor-pointer"
                      >
                        <Share2 className="w-4 h-4" />
                        <span>Share Video</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: PDF DOCUMENT */}
          {tab === "pdf" && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-ink-strong block mb-1.5">
                    Document Title
                  </label>
                  <input
                    type="text"
                    value={pdfTitle}
                    onChange={(e) => setPdfTitle(e.target.value)}
                    placeholder="Enter document title..."
                    className="w-full rounded-xl border border-line bg-surface-raised px-3 py-2 text-sm text-ink-strong focus:border-accent focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-ink-strong block mb-1.5">
                    Subtitle / Header Note
                  </label>
                  <input
                    type="text"
                    value={pdfSubtitle}
                    onChange={(e) => setPdfSubtitle(e.target.value)}
                    placeholder="Subtitle or organization..."
                    className="w-full rounded-xl border border-line bg-surface-raised px-3 py-2 text-sm text-ink-strong focus:border-accent focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-ink-strong">
                    Document Content (Markdown &amp; Text)
                  </label>
                  {activeThread && activeThread.messages.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const compiled = activeThread.messages
                          .map((m) => `${m.role === "assistant" ? "### Rk Ai" : "### You"}\n\n${m.text}`)
                          .join("\n\n---\n\n");
                        setPdfTitle(activeThread.title);
                        setPdfContent(compiled);
                      }}
                      className="text-xs text-accent-text hover:underline cursor-pointer"
                    >
                      Pre-fill from current chat
                    </button>
                  )}
                </div>
                <textarea
                  value={pdfContent}
                  onChange={(e) => setPdfContent(e.target.value)}
                  placeholder="Enter or paste your text or markdown report here..."
                  rows={8}
                  className="w-full rounded-xl border border-line bg-surface-raised p-3 text-xs sm:text-sm font-mono text-ink-strong placeholder:text-ink-muted focus:border-accent focus:outline-none leading-relaxed"
                />
              </div>

              {/* Generate & Share PDF Buttons */}
              <div className="flex flex-col sm:flex-row gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleGeneratePDF}
                  disabled={!pdfTitle.trim() || !pdfContent.trim()}
                  className="flex-1 flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-accent-hover active:scale-[0.99] disabled:opacity-50 transition cursor-pointer"
                >
                  {pdfDownloaded ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-300" />
                      <span>PDF Downloaded!</span>
                    </>
                  ) : (
                    <>
                      <Download className="w-4 h-4" />
                      <span>Generate &amp; Download PDF</span>
                    </>
                  )}
                </button>
                {onShare && (
                  <button
                    type="button"
                    onClick={handleSharePDF}
                    disabled={!pdfTitle.trim() || !pdfContent.trim()}
                    className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-accent-line bg-accent-soft px-4 py-2.5 text-sm font-semibold text-accent-text hover:opacity-90 disabled:opacity-50 transition cursor-pointer"
                  >
                    <Share2 className="w-4 h-4" />
                    <span>Share PDF</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
