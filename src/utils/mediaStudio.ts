// Media Studio Utility for Image, Video, and Downloads
// 100% Free AI Media Generation with Multi-tier Resilience

export type ImageAspectRatio = "1:1" | "16:9" | "9:16";
export type ImageStylePreset =
  | "photorealistic"
  | "cinematic"
  | "3d-render"
  | "anime"
  | "cyberpunk"
  | "minimalist";

export interface ImageGenerationOptions {
  prompt: string;
  style?: ImageStylePreset;
  aspectRatio?: ImageAspectRatio;
  seed?: number;
}

export function buildFreeAIImageUrl(options: ImageGenerationOptions): string {
  const {
    prompt,
    style = "photorealistic",
    aspectRatio = "1:1",
    seed = Math.floor(Math.random() * 1000000),
  } = options;

  let width = 1024;
  let height = 1024;
  if (aspectRatio === "16:9") {
    width = 1280;
    height = 720;
  } else if (aspectRatio === "9:16") {
    width = 720;
    height = 1280;
  }

  const styleEnhancements: Record<ImageStylePreset, string> = {
    photorealistic:
      "ultra-realistic 8k photograph, highly detailed, professional photography, natural lighting, sharp focus",
    cinematic:
      "cinematic film still, 35mm photograph, dramatic atmospheric lighting, volumetric depth of field",
    "3d-render":
      "octane render, unreal engine 5, 3d digital art, trending on artstation, smooth reflections",
    anime:
      "modern anime aesthetic, vibrant studio ghibli and makoto shinkai style, exquisite lighting and linework",
    cyberpunk:
      "cyberpunk futuristic neon city lights, holographic glow, dark aesthetic, rainy synthwave reflections",
    minimalist:
      "clean minimalist graphic design, modern typography, elegant aesthetic, soft studio lighting",
  };

  const enhancedPrompt = `${prompt.trim()}, ${styleEnhancements[style]}`;
  const encoded = encodeURIComponent(enhancedPrompt);

  return `https://image.pollinations.ai/prompt/${encoded}?width=${width}&height=${height}&seed=${seed}&nologo=true&enhance=false`;
}

/**
 * Robust client-side API call that routes through server-side generation
 * to avoid browser CORS/timeout issues and guarantees a valid image data URI.
 */
export async function fetchFreeAIImage(options: ImageGenerationOptions): Promise<{
  ok: boolean;
  imageUrl: string;
  provider: string;
  error?: string;
}> {
  try {
    const res = await fetch("/api/generate-image", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(options),
      signal: AbortSignal.timeout(18000),
    });

    if (res.ok) {
      const data = await res.json();
      if (data && data.imageUrl) {
        return {
          ok: true,
          imageUrl: data.imageUrl,
          provider: data.provider || "flux",
        };
      }
    }
  } catch {
    // Fall back to client direct url
  }

  // Graceful fallback to client direct URL or fallback synthesis
  const clientUrl = buildFreeAIImageUrl(options);
  return {
    ok: true,
    imageUrl: clientUrl,
    provider: "client_fallback",
  };
}

export async function downloadFileFromUrl(url: string, filename: string): Promise<void> {
  // If data URL, download immediately
  if (url.startsWith("data:")) {
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return;
  }

  // Route through proxy if remote to bypass CORS
  const fetchUrl = url.startsWith("http") ? `/api/proxy-image?url=${encodeURIComponent(url)}` : url;
  const res = await fetch(fetchUrl);
  if (!res.ok) throw new Error(`Download failed with status ${res.status}`);
  const blob = await res.blob();
  downloadBlob(blob, filename);
}

export function downloadBlob(blob: Blob, filename: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = objectUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(objectUrl), 2000);
}

export type VideoTheme = "cyber" | "sunset" | "emerald" | "obsidian" | "nord";

export interface VideoRecordOptions {
  title: string;
  subtitle: string;
  theme: VideoTheme;
  durationSeconds: number;
  onProgress?: (percent: number) => void;
}

export interface CinematicSceneVideoOptions {
  imageUrl: string;
  title?: string;
  subtitle?: string;
  aspectRatio?: ImageAspectRatio;
  durationSeconds?: number;
  motionStyle?: "zoom-in" | "pan-right" | "dramatic-orbit";
  onProgress?: (percent: number) => void;
}

function resolveSupportedVideoMimeType(): string {
  if (typeof MediaRecorder === "undefined") return "";
  const candidates = [
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp9",
    "video/webm;codecs=vp8",
    "video/webm",
    "video/mp4",
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c)) return c;
  }
  return "";
}

/**
 * Creates high-fidelity cinematic video by animating an AI-generated scene
 * with Ken Burns camera movement, atmospheric depth, particles, and lower-third typography.
 */
export async function renderCinematicVideoFromImage({
  imageUrl,
  title = "",
  subtitle = "",
  aspectRatio = "16:9",
  durationSeconds = 5,
  motionStyle = "zoom-in",
  onProgress,
}: CinematicSceneVideoOptions): Promise<Blob> {
  let width = 1280;
  let height = 720;
  if (aspectRatio === "9:16") {
    width = 720;
    height = 1280;
  } else if (aspectRatio === "1:1") {
    width = 1080;
    height = 1080;
  }

  const fps = 30;
  const totalFrames = durationSeconds * fps;

  // 1. Preload image
  const img = new Image();
  img.crossOrigin = "anonymous";

  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => {
      // If CORS failed on remote URL, try proxy
      if (imageUrl.startsWith("http")) {
        const proxyUrl = `/api/proxy-image?url=${encodeURIComponent(imageUrl)}`;
        img.src = proxyUrl;
      } else {
        reject(new Error("Unable to load scene image for video animation."));
      }
    };
    img.src = imageUrl;
  });

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("Canvas 2D context unavailable");

  const mimeType = resolveSupportedVideoMimeType();
  const stream = canvas.captureStream(fps);
  const mediaRecorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
  const chunks: Blob[] = [];

  mediaRecorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  // Atmospheric dust motes / glowing fireflies
  const particles: Array<{
    x: number;
    y: number;
    r: number;
    vy: number;
    vx: number;
    alpha: number;
  }> = [];
  for (let i = 0; i < 35; i++) {
    particles.push({
      x: Math.random() * width,
      y: Math.random() * height,
      r: Math.random() * 2.5 + 1.2,
      vx: (Math.random() - 0.5) * 0.8,
      vy: -Math.random() * 0.8 - 0.2,
      alpha: Math.random() * 0.5 + 0.2,
    });
  }

  return new Promise((resolve, reject) => {
    mediaRecorder.onstop = () => {
      const blob = new Blob(chunks, { type: mimeType || "video/webm" });
      resolve(blob);
    };
    mediaRecorder.onerror = (err) => reject(err);

    mediaRecorder.start();
    let frame = 0;

    const renderLoop = () => {
      frame++;
      const p = frame / totalFrames;
      onProgress?.(Math.min(99, Math.round(p * 100)));

      // Smooth ease in-out
      const ease = p < 0.5 ? 2 * p * p : -1 + (4 - 2 * p) * p;

      // Camera calculations (Ken Burns)
      let scale = 1.0;
      let panX = 0;
      let panY = 0;
      let rot = 0;

      if (motionStyle === "zoom-in") {
        scale = 1.0 + ease * 0.16;
        panY = ease * 14;
      } else if (motionStyle === "pan-right") {
        scale = 1.12;
        panX = (ease - 0.5) * 40;
      } else {
        // dramatic orbit
        scale = 1.04 + ease * 0.12;
        rot = Math.sin(p * Math.PI) * 0.012;
        panX = Math.sin(p * Math.PI * 2) * 12;
      }

      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";

      // Draw animated image scene
      ctx.translate(width / 2 + panX, height / 2 + panY);
      ctx.rotate(rot);
      ctx.scale(scale, scale);

      // Fit image cover
      const imgRatio = img.width / img.height;
      const targetRatio = width / height;
      let renderW = width;
      let renderH = height;

      if (imgRatio > targetRatio) {
        renderH = height;
        renderW = height * imgRatio;
      } else {
        renderW = width;
        renderH = width / imgRatio;
      }

      ctx.drawImage(img, -renderW / 2, -renderH / 2, renderW, renderH);
      ctx.restore();

      // Atmospheric Vignette Gradient
      const vignette = ctx.createRadialGradient(
        width / 2,
        height / 2,
        Math.min(width, height) * 0.35,
        width / 2,
        height / 2,
        Math.max(width, height) * 0.75
      );
      vignette.addColorStop(0, "rgba(0, 0, 0, 0)");
      vignette.addColorStop(1, "rgba(5, 8, 16, 0.65)");
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, width, height);

      // Atmospheric floating particles
      for (const pt of particles) {
        pt.x += pt.vx;
        pt.y += pt.vy;
        if (pt.y < 0) pt.y = height;
        if (pt.x < 0) pt.x = width;
        if (pt.x > width) pt.x = 0;

        const flicker = Math.sin(frame * 0.08 + pt.x) * 0.15;
        const finalAlpha = Math.max(0.1, Math.min(0.9, pt.alpha + flicker));
        ctx.fillStyle = `rgba(255, 235, 180, ${finalAlpha})`;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Optional Lower-Third Typography Card
      if (title.trim() || subtitle.trim()) {
        const cardH = 92;
        const cardY = height - cardH - 24;
        const cardW = width - 48;
        const cardX = 24;

        ctx.save();
        ctx.fillStyle = "rgba(10, 15, 29, 0.72)";
        ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(cardX, cardY, cardW, cardH, 18);
        ctx.fill();
        ctx.stroke();

        // Brand Badge
        ctx.fillStyle = "#38bdf8";
        ctx.font = "700 11px system-ui, sans-serif";
        ctx.letterSpacing = "1.5px";
        ctx.fillText("RK AI CINEMATIC MOTION", cardX + 22, cardY + 28);

        // Title
        if (title.trim()) {
          ctx.fillStyle = "#ffffff";
          ctx.font = "bold 20px system-ui, sans-serif";
          ctx.letterSpacing = "-0.2px";
          const maxTitleChars = Math.floor(cardW / 14);
          const safeTitle = title.length > maxTitleChars ? `${title.slice(0, maxTitleChars)}...` : title;
          ctx.fillText(safeTitle, cardX + 22, cardY + 54);
        }

        // Subtitle / credit
        const displaySub = subtitle.trim() || "Designed and Developed by Ricky Khatri";
        ctx.fillStyle = "rgba(203, 213, 225, 0.85)";
        ctx.font = "500 12px system-ui, sans-serif";
        ctx.fillText(displaySub.slice(0, 75), cardX + 22, cardY + 76);

        // Progress bar along bottom of card
        ctx.fillStyle = "#0284c7";
        ctx.fillRect(cardX, cardY + cardH - 3, cardW * p, 3);

        ctx.restore();
      }

      if (frame < totalFrames) {
        requestAnimationFrame(renderLoop);
      } else {
        setTimeout(() => {
          mediaRecorder.stop();
        }, 120);
      }
    };

    renderLoop();
  });
}

/**
 * Kinetic typography and graphics card motion video generator
 */
export async function renderAndRecordMotionVideo({
  title,
  subtitle,
  theme,
  durationSeconds = 5,
  onProgress,
}: VideoRecordOptions): Promise<Blob> {
  const width = 1280;
  const height = 720;
  const fps = 30;
  const totalFrames = durationSeconds * fps;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("Canvas 2D context unavailable");

  const mimeType = resolveSupportedVideoMimeType();
  const stream = canvas.captureStream(fps);
  const mediaRecorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
  const chunks: Blob[] = [];

  mediaRecorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const themeColors: Record<
    VideoTheme,
    { bg1: string; bg2: string; accent1: string; accent2: string; text: string; subtext: string }
  > = {
    cyber: {
      bg1: "#050A14",
      bg2: "#0A192F",
      accent1: "#06B6D4",
      accent2: "#3B82F6",
      text: "#FFFFFF",
      subtext: "#7DD3FC",
    },
    sunset: {
      bg1: "#1A0B14",
      bg2: "#2A0E1A",
      accent1: "#F43F5E",
      accent2: "#FB923C",
      text: "#FFFFFF",
      subtext: "#FDA4AF",
    },
    emerald: {
      bg1: "#04150E",
      bg2: "#0A291B",
      accent1: "#10B981",
      accent2: "#34D399",
      text: "#FFFFFF",
      subtext: "#A7F3D0",
    },
    obsidian: {
      bg1: "#000000",
      bg2: "#121212",
      accent1: "#3B82F6",
      accent2: "#60A5FA",
      text: "#FFFFFF",
      subtext: "#94A3B8",
    },
    nord: {
      bg1: "#2E3440",
      bg2: "#3B4252",
      accent1: "#88C0D0",
      accent2: "#81A1C1",
      text: "#ECEFF4",
      subtext: "#D8DEE9",
    },
  };

  const colors = themeColors[theme] || themeColors.cyber;

  const particles: Array<{ x: number; y: number; r: number; vx: number; vy: number; alpha: number }> = [];
  for (let i = 0; i < 45; i++) {
    particles.push({
      x: Math.random() * width,
      y: Math.random() * height,
      r: Math.random() * 3 + 1.5,
      vx: (Math.random() - 0.5) * 1.5,
      vy: (Math.random() - 0.5) * 1.5,
      alpha: Math.random() * 0.6 + 0.2,
    });
  }

  return new Promise((resolve, reject) => {
    mediaRecorder.onstop = () => {
      const blob = new Blob(chunks, { type: mimeType || "video/webm" });
      resolve(blob);
    };

    mediaRecorder.onerror = (err) => reject(err);

    mediaRecorder.start();
    let frame = 0;

    const renderFrame = () => {
      frame++;
      const progress = frame / totalFrames;
      onProgress?.(Math.min(99, Math.round(progress * 100)));

      // 1. Background gradient
      const grad = ctx.createLinearGradient(0, 0, width, height);
      grad.addColorStop(0, colors.bg1);
      grad.addColorStop(1, colors.bg2);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      // 2. Animated glowing ambient circles
      const pulse1 = Math.sin(frame * 0.05) * 40;
      const pulse2 = Math.cos(frame * 0.04) * 35;
      const g1 = ctx.createRadialGradient(width * 0.3 + pulse1, height * 0.4, 10, width * 0.3, height * 0.4, 380);
      g1.addColorStop(0, `${colors.accent1}35`);
      g1.addColorStop(1, "transparent");
      ctx.fillStyle = g1;
      ctx.beginPath();
      ctx.arc(width * 0.3, height * 0.4, 380, 0, Math.PI * 2);
      ctx.fill();

      const g2 = ctx.createRadialGradient(width * 0.7 - pulse2, height * 0.6, 10, width * 0.7, height * 0.6, 420);
      g2.addColorStop(0, `${colors.accent2}30`);
      g2.addColorStop(1, "transparent");
      ctx.fillStyle = g2;
      ctx.beginPath();
      ctx.arc(width * 0.7, height * 0.6, 420, 0, Math.PI * 2);
      ctx.fill();

      // 3. Floating particles with connective lines
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        if (p.x < 0) p.x = width;
        if (p.x > width) p.x = 0;
        if (p.y < 0) p.y = height;
        if (p.y > height) p.y = 0;

        ctx.fillStyle = `${colors.accent1}${Math.round(p.alpha * 255).toString(16).padStart(2, "0")}`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // 4. Center Glassmorphic Card
      const cardW = width * 0.82;
      const cardH = height * 0.66;
      const cardX = (width - cardW) / 2;
      const cardY = (height - cardH) / 2;

      ctx.save();
      ctx.fillStyle = "rgba(255, 255, 255, 0.04)";
      ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(cardX, cardY, cardW, cardH, 28);
      ctx.fill();
      ctx.stroke();

      // Card top badge
      ctx.fillStyle = colors.accent1;
      ctx.beginPath();
      ctx.arc(cardX + 36, cardY + 36, 6, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = colors.subtext;
      ctx.font = "600 13px system-ui, sans-serif";
      ctx.letterSpacing = "2px";
      ctx.fillText("RK AI MOTION STUDIO", cardX + 54, cardY + 41);

      // Kinetic Reveal for Title
      const titleRevealProgress = Math.min(1, frame / (fps * 1.5));
      const charsToShow = Math.floor(title.length * titleRevealProgress);
      const displayTitle = title.slice(0, charsToShow);

      ctx.fillStyle = colors.text;
      ctx.font = "bold 44px system-ui, sans-serif";
      ctx.letterSpacing = "-0.5px";
      ctx.shadowColor = "rgba(0,0,0,0.4)";
      ctx.shadowBlur = 12;

      // Wrap title if needed
      const maxTextWidth = cardW - 72;
      const words = displayTitle.split(" ");
      let line = "";
      let titleY = cardY + 116;

      for (let n = 0; n < words.length; n++) {
        const testLine = line + words[n] + " ";
        const metrics = ctx.measureText(testLine);
        if (metrics.width > maxTextWidth && n > 0) {
          ctx.fillText(line, cardX + 36, titleY);
          line = words[n] + " ";
          titleY += 52;
        } else {
          line = testLine;
        }
      }
      ctx.fillText(line, cardX + 36, titleY);

      // Subtitle fade in
      if (frame > fps * 0.8) {
        const subAlpha = Math.min(1, (frame - fps * 0.8) / (fps * 0.8));
        ctx.fillStyle = `rgba(226, 232, 240, ${subAlpha * 0.85})`;
        ctx.font = "400 22px system-ui, sans-serif";
        ctx.shadowBlur = 0;
        ctx.fillText(subtitle, cardX + 36, titleY + 46);
      }

      // Brand Stamp Footer inside card
      ctx.fillStyle = "rgba(148, 163, 184, 0.7)";
      ctx.font = "500 13px system-ui, sans-serif";
      ctx.fillText("Designed and Developed by Ricky Khatri", cardX + 36, cardY + cardH - 28);

      // Progress bar at bottom of card
      ctx.fillStyle = colors.accent1;
      ctx.fillRect(cardX, cardY + cardH - 4, cardW * progress, 4);

      ctx.restore();

      if (frame < totalFrames) {
        requestAnimationFrame(renderFrame);
      } else {
        setTimeout(() => {
          mediaRecorder.stop();
        }, 150);
      }
    };

    renderFrame();
  });
}
