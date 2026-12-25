import React, { useState, useEffect } from "react";
import {
  Check,
  Clapperboard,
  Download,
  FileText,
  Film,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Share2,
  Sparkles,
  Video,
  X,
} from "lucide-react";
import {
  buildFreeAIImageUrl,
  downloadBlob,
  downloadFileFromUrl,
  type ImageAspectRatio,
  type ImageStylePreset,
  renderAndRecordMotionVideo,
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
  onShare?: (payload: SharePayload) => void;
}

export const MediaStudioModal: React.FC<MediaStudioModalProps> = ({
  isOpen,
  onClose,
  activeThread,
  initialTab = "image",
  onShare,
}) => {
  const { openLink } = useInAppBrowser();
  const [tab, setTab] = useState<"image" | "video" | "pdf">(initialTab);

  useEffect(() => {
    if (isOpen) {
      setTab(initialTab);
      if (activeThread && activeThread.title) {
        setPdfTitle(activeThread.title);
      }
    }
  }, [isOpen, initialTab, activeThread]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  // Image state
  const [imagePrompt, setImagePrompt] = useState(
    "A sleek futuristic holographic AI sphere floating in a dark minimalist studio"
  );
  const [imageStyle, setImageStyle] = useState<ImageStylePreset>("photorealistic");
  const [imageAspect, setImageAspect] = useState<ImageAspectRatio>("1:1");
  const [generatedImageUrl, setGeneratedImageUrl] = useState<string | null>(null);
  const [isGeneratingImage, setIsGeneratingImage] = useState(false);
  const [imageSeed, setImageSeed] = useState<number>(42);

  // Video state
  const [videoTitle, setVideoTitle] = useState("Rk Ai Smart Studio");
  const [videoSubtitle, setVideoSubtitle] = useState("Fast, Intelligent & Next-Generation PWA");
  const [videoTheme, setVideoTheme] = useState<VideoTheme>("cyber");
  const [videoDuration, setVideoDuration] = useState<number>(5);
  const [isRecordingVideo, setIsRecordingVideo] = useState(false);
  const [videoProgress, setVideoProgress] = useState(0);
  const [recordedVideoBlob, setRecordedVideoBlob] = useState<Blob | null>(null);
  const [recordedVideoUrl, setRecordedVideoUrl] = useState<string | null>(null);

  // PDF state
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

  if (!isOpen) return null;

  const handleGenerateImage = () => {
    if (!imagePrompt.trim()) return;
    setIsGeneratingImage(true);
    const newSeed = Math.floor(Math.random() * 1000000);
    setImageSeed(newSeed);
    const url = buildFreeAIImageUrl({
      prompt: imagePrompt,
      style: imageStyle,
      aspectRatio: imageAspect,
      seed: newSeed,
    });

    // Preload image to test readiness
    const img = new Image();
    img.onload = () => {
      setGeneratedImageUrl(url);
      setIsGeneratingImage(false);
    };
    img.onerror = () => {
      setGeneratedImageUrl(url);
      setIsGeneratingImage(false);
    };
    img.src = url;
  };

  const handleDownloadImage = async () => {
    if (!generatedImageUrl) return;
    try {
      const safeName = imagePrompt.slice(0, 30).replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "_");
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
        const res = await fetch(generatedImageUrl);
        const blob = await res.blob();
        return new File([blob], `${safeName}.png`, {
          type: blob.type || "image/png",
        });
      },
    });
  };

  const handleRecordVideo = async () => {
    setIsRecordingVideo(true);
    setVideoProgress(0);
    setRecordedVideoBlob(null);
    if (recordedVideoUrl) URL.revokeObjectURL(recordedVideoUrl);

    try {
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
    } catch (err) {
      console.error("Video record error:", err);
    } finally {
      setIsRecordingVideo(false);
    }
  };

  const handleDownloadVideo = () => {
    if (!recordedVideoBlob) return;
    const safeName = videoTitle.slice(0, 30).replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "_");
    downloadBlob(recordedVideoBlob, `${safeName || "motion_video"}.webm`);
  };

  const handleShareVideo = () => {
    if (!recordedVideoBlob || !onShare) return;
    const safeName =
      videoTitle.slice(0, 30).replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "_") ||
      "motion_video";
    const file = new File([recordedVideoBlob], `${safeName}.webm`, {
      type: recordedVideoBlob.type || "video/webm",
    });
    onShare({
      kind: "file",
      title: videoTitle || "Motion Video",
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
              <p className="text-xs text-ink-muted">Free AI Image, Motion Video &amp; PDF Creation</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close studio"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-ink-muted hover:bg-surface-hover cursor-pointer"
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
            <span>AI Image</span>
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
            <span>Motion Video</span>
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
                <label className="text-xs font-semibold text-ink-strong block mb-1.5">
                  Image Prompt
                </label>
                <textarea
                  value={imagePrompt}
                  onChange={(e) => setImagePrompt(e.target.value)}
                  placeholder="Describe the image you want to create..."
                  rows={3}
                  className="w-full rounded-xl border border-line bg-surface-raised p-3 text-sm text-ink-strong placeholder:text-ink-muted focus:border-accent focus:outline-none"
                />
              </div>

              {/* Sample Prompts */}
              <div>
                <div className="text-xs font-medium text-ink-muted mb-2">Quick Ideas:</div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    "Futuristic neon cyberpunk supercar in rainy Tokyo",
                    "A cozy wooden cabin in snowy pine mountains at sunrise",
                    "Abstract geometric 3D glass sculpture with rainbow refraction",
                    "Cosmic astronaut floating among nebula stars, 8k render",
                  ].map((idea) => (
                    <button
                      key={idea}
                      type="button"
                      onClick={() => setImagePrompt(idea)}
                      className="rounded-lg border border-line bg-surface-raised/60 px-2.5 py-1 text-xs text-ink-muted hover:border-line-strong hover:text-ink-strong transition cursor-pointer"
                    >
                      {idea.slice(0, 32)}...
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
                    <option value="photorealistic">Photorealistic (8K Ultra)</option>
                    <option value="cinematic">Cinematic 35mm Film</option>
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
                        {ar === "1:1" ? "Square (1:1)" : ar === "16:9" ? "Landscape (16:9)" : "Story (9:16)"}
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
                      <span>Generating with AI...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>Create AI Image</span>
                    </>
                  )}
                </button>
              </div>

              {/* Preview & Download */}
              {generatedImageUrl && (
                <div className="rounded-2xl border border-line bg-surface-raised/40 p-4 space-y-3">
                  <div className="text-xs font-semibold text-ink-strong">Generated Image Preview</div>
                  <div className="relative overflow-hidden rounded-xl border border-line bg-black flex items-center justify-center max-h-[380px]">
                    <img
                      src={generatedImageUrl}
                      alt={imagePrompt}
                      className="max-h-[380px] w-auto object-contain"
                    />
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <button
                      type="button"
                      onClick={handleDownloadImage}
                      className="flex-1 flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2 text-xs sm:text-sm font-medium text-white hover:bg-accent-hover transition cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                      <span>Download Image (.png)</span>
                    </button>
                    {onShare && (
                      <button
                        type="button"
                        onClick={handleShareImage}
                        className="flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-accent-line bg-accent-soft px-4 py-2 text-xs sm:text-sm font-semibold text-accent-text hover:opacity-90 transition cursor-pointer"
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
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-ink-strong block mb-1.5">
                    Video Title
                  </label>
                  <input
                    type="text"
                    value={videoTitle}
                    onChange={(e) => setVideoTitle(e.target.value)}
                    placeholder="Enter main headline..."
                    className="w-full rounded-xl border border-line bg-surface-raised px-3 py-2 text-sm text-ink-strong focus:border-accent focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-ink-strong block mb-1.5">
                    Subtitle / Message
                  </label>
                  <input
                    type="text"
                    value={videoSubtitle}
                    onChange={(e) => setVideoSubtitle(e.target.value)}
                    placeholder="Enter secondary caption..."
                    className="w-full rounded-xl border border-line bg-surface-raised px-3 py-2 text-sm text-ink-strong focus:border-accent focus:outline-none"
                  />
                </div>
              </div>

              {/* Theme & Duration */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-ink-strong block mb-1.5">
                    Motion Theme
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
                        {sec} seconds
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Record Button */}
              <div className="pt-1">
                <button
                  type="button"
                  onClick={handleRecordVideo}
                  disabled={isRecordingVideo || !videoTitle.trim()}
                  className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-accent-hover active:scale-[0.99] disabled:opacity-50 transition cursor-pointer"
                >
                  {isRecordingVideo ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Recording Video {videoProgress}%...</span>
                    </>
                  ) : (
                    <>
                      <Film className="w-4 h-4" />
                      <span>Create Motion Video</span>
                    </>
                  )}
                </button>
              </div>

              {/* Video Player & Download */}
              {recordedVideoUrl && (
                <div className="rounded-2xl border border-line bg-surface-raised/40 p-4 space-y-3">
                  <div className="text-xs font-semibold text-ink-strong">Video Playback Preview</div>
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
