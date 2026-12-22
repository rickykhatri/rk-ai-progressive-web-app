// Media Studio Utility for Image, Video, and Downloads

export type ImageAspectRatio = "1:1" | "16:9" | "9:16";
export type ImageStylePreset = "photorealistic" | "cinematic" | "3d-render" | "anime" | "cyberpunk" | "minimalist";

export interface ImageGenerationOptions {
  prompt: string;
  style?: ImageStylePreset;
  aspectRatio?: ImageAspectRatio;
  seed?: number;
}

export function buildFreeAIImageUrl(options: ImageGenerationOptions): string {
  const { prompt, style = "photorealistic", aspectRatio = "1:1", seed = Math.floor(Math.random() * 1000000) } = options;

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
    photorealistic: "ultra-realistic 8k photograph, highly detailed, professional photography, natural lighting, sharp focus",
    cinematic: "cinematic film still, 35mm photograph, dramatic atmospheric lighting, volumetric depth of field",
    "3d-render": "octane render, unreal engine 5, 3d digital art, trending on artstation, smooth reflections",
    anime: "modern anime aesthetic, vibrant studio ghibli and makoto shinkai style, exquisite lighting and linework",
    cyberpunk: "cyberpunk futuristic neon city lights, holographic glow, dark aesthetic, rainy synthwave reflections",
    minimalist: "clean minimalist graphic design, modern typography, elegant aesthetic, soft studio lighting",
  };

  const enhancedPrompt = `${prompt.trim()}, ${styleEnhancements[style]}`;
  const encoded = encodeURIComponent(enhancedPrompt);

  return `https://image.pollinations.ai/prompt/${encoded}?width=${width}&height=${height}&seed=${seed}&nologo=true&enhance=false`;
}

export async function downloadFileFromUrl(url: string, filename: string): Promise<void> {
  const res = await fetch(url);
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
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable");

  const stream = canvas.captureStream(fps);
  let mimeType = "video/webm;codecs=vp9";
  if (!MediaRecorder.isTypeSupported(mimeType)) {
    mimeType = "video/webm";
    if (!MediaRecorder.isTypeSupported(mimeType)) {
      mimeType = "";
    }
  }

  const mediaRecorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
  const chunks: Blob[] = [];

  mediaRecorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) {
      chunks.push(e.data);
    }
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

  // Particle array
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
      const cardW = width * 0.78;
      const cardH = height * 0.64;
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
      ctx.font = "600 13px sans-serif";
      ctx.letterSpacing = "2px";
      ctx.fillText("RK AI MOTION STUDIO", cardX + 54, cardY + 41);

      // Kinetic Reveal for Title
      const titleRevealProgress = Math.min(1, frame / (fps * 1.5));
      const charsToShow = Math.floor(title.length * titleRevealProgress);
      const displayTitle = title.slice(0, charsToShow);

      ctx.fillStyle = colors.text;
      ctx.font = "bold 44px sans-serif";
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
        ctx.font = "400 22px sans-serif";
        ctx.shadowBlur = 0;
        ctx.fillText(subtitle, cardX + 36, titleY + 46);
      }

      // Brand Stamp Footer inside card
      ctx.fillStyle = "rgba(148, 163, 184, 0.7)";
      ctx.font = "500 13px sans-serif";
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
