import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Globe,
  Loader2,
  Mail,
  MessageCircle,
  Send,
  Share2,
  Smartphone,
  X,
} from "lucide-react";
import { triggerBlobDownload } from "../utils/fileGenerator";
import {
  buildShareFileForPayload,
  copyTextSafely,
  getSharePayloadText,
  getSharePayloadTitle,
  getThirdPartyShareLinks,
  supportsNativeShare,
  triggerNativeShare,
  type ShareFormat,
  type SharePayload,
} from "../utils/shareHelper";

interface ShareModalProps {
  payload: SharePayload | null;
  onClose: () => void;
}

const FORMAT_OPTIONS: Array<{ id: ShareFormat; label: string; badge: string }> = [
  { id: "text", label: "Text", badge: ".txt" },
  { id: "pdf", label: "PDF", badge: ".pdf" },
  { id: "docx", label: "Word", badge: ".docx" },
  { id: "xlsx", label: "Excel", badge: ".xlsx" },
  { id: "csv", label: "CSV", badge: ".csv" },
  { id: "md", label: "Markdown", badge: ".md" },
];

function getTargetIcon(id: string) {
  switch (id) {
    case "whatsapp":
      return <MessageCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />;
    case "telegram":
      return <Send className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />;
    case "gmail":
    case "email":
      return <Mail className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />;
    case "linkedin":
    case "twitter":
    case "reddit":
    default:
      return <Globe className="w-4 h-4 text-accent-text shrink-0" />;
  }
}

export const ShareModal: React.FC<ShareModalProps> = ({ payload, onClose }) => {
  const [selectedFormat, setSelectedFormat] = useState<ShareFormat>("text");
  const [editableText, setEditableText] = useState("");
  const [isBusyFile, setIsBusyFile] = useState(false);
  const [copied, setCopied] = useState(false);
  const [downloadedName, setDownloadedName] = useState<string | null>(null);
  const [shareStatus, setShareStatus] = useState<{
    type: "success" | "info";
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!payload) return;
    setSelectedFormat("text");
    setEditableText(getSharePayloadText(payload));
    setCopied(false);
    setDownloadedName(null);
    setShareStatus(null);
  }, [payload]);

  useEffect(() => {
    if (!payload) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [payload, onClose]);

  const title = useMemo(
    () => (payload ? getSharePayloadTitle(payload) : "Share"),
    [payload]
  );

  const effectiveText = useMemo(() => {
    if (!payload) return "";
    return editableText;
  }, [payload, editableText]);

  const { targets, wasTruncated } = useMemo(
    () => getThirdPartyShareLinks(title, effectiveText),
    [title, effectiveText]
  );

  if (!payload) return null;

  const isFilePayload = payload.kind === "file";
  const allowFormatTabs = payload.kind === "thread" || payload.kind === "message";
  const modalHeading =
    payload.kind === "thread"
      ? "Share Conversation"
      : payload.kind === "message"
        ? "Share AI Output"
        : isFilePayload
          ? "Share File"
          : "Share Text & Code";

  const handleBuildActiveFile = async (): Promise<File> => {
    if (payload.kind === "text" && selectedFormat === "text") {
      return buildShareFileForPayload(
        { ...payload, text: editableText },
        "text"
      );
    }
    return buildShareFileForPayload(payload, selectedFormat);
  };

  const handleNativeDeviceShare = async () => {
    setShareStatus(null);
    setIsBusyFile(true);
    try {
      const shouldAttachFile = isFilePayload || selectedFormat !== "text";
      if (shouldAttachFile) {
        const file = await handleBuildActiveFile();
        const result = await triggerNativeShare({
          title,
          text: isFilePayload
            ? payload.description || `Shared file: ${file.name}`
            : `Shared from Rk Ai: ${title}`,
          file,
        });

        if (result.ok) {
          setShareStatus({
            type: "success",
            text: `Shared ${file.name} via device apps.`,
          });
          return;
        }
        if (result.cancelled) return;

        // If browser cannot share binary files directly, offer text fallback if not strictly binary-only
        if (result.reason === "file-unsupported") {
          setShareStatus({
            type: "info",
            text: `This browser doesn't support attaching ${file.name} directly via System Share. Use Download File below to attach it in WhatsApp, Gmail, or Slack, or switch to Text to share right away.`,
          });
          return;
        }

        setShareStatus({
          type: "info",
          text: "System Share Sheet is unavailable in this browser window. Use the app buttons, Copy Text, or Download File below.",
        });
        return;
      }

      const result = await triggerNativeShare({
        title,
        text: effectiveText,
      });
      if (result.ok) {
        setShareStatus({
          type: "success",
          text: "Shared via your device apps.",
        });
      } else if (!result.cancelled) {
        setShareStatus({
          type: "info",
          text: "System Share Sheet is unavailable in this browser window. Use any third-party app link or Copy Text below.",
        });
      }
    } finally {
      setIsBusyFile(false);
    }
  };

  const handleDownloadFile = async () => {
    setShareStatus(null);
    setIsBusyFile(true);
    try {
      const file = await handleBuildActiveFile();
      triggerBlobDownload(file, file.name);
      setDownloadedName(file.name);
      setTimeout(() => setDownloadedName(null), 2400);
    } finally {
      setIsBusyFile(false);
    }
  };

  const handleCopy = async () => {
    const ok = await copyTextSafely(effectiveText);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const activeFileLabel = isFilePayload
    ? payload.filename
    : `${title.replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "_").slice(0, 36) || "rk_ai_share"}${
        FORMAT_OPTIONS.find((f) => f.id === selectedFormat)?.badge || ".txt"
      }`;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-modal-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-xl flex-col rounded-2xl border border-line bg-surface shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-soft text-accent-text shrink-0">
              <Share2 className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h2
                id="share-modal-title"
                className="text-base sm:text-lg font-semibold text-ink-strong truncate"
              >
                {modalHeading}
              </h2>
              <p className="text-xs text-ink-muted truncate">{title}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-ink-muted hover:bg-surface-hover cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-5 space-y-4">
          {/* Format Selector for Thread / Message */}
          {allowFormatTabs && (
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-ink-strong">
                Choose format to share or send
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 rounded-xl bg-surface-raised p-1 border border-line">
                {FORMAT_OPTIONS.map((opt) => {
                  const selected = selectedFormat === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setSelectedFormat(opt.id);
                        setShareStatus(null);
                      }}
                      className={`min-h-[36px] rounded-lg px-2 py-1.5 text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                        selected
                          ? "bg-surface text-accent-text shadow-xs border border-accent-line"
                          : "text-ink-muted hover:text-ink-strong"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* File Card OR Editable Text Preview */}
          {isFilePayload || selectedFormat !== "text" ? (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-raised/60 px-4 py-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent-text shrink-0">
                  {activeFileLabel.endsWith(".xlsx") || activeFileLabel.endsWith(".csv") ? (
                    <FileSpreadsheet className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <FileText className="w-5 h-5" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-ink-strong truncate">
                    {activeFileLabel}
                  </div>
                  <div className="text-xs text-ink-muted truncate">
                    {isFilePayload
                      ? payload.formatLabel
                      : `Ready as ${FORMAT_OPTIONS.find((f) => f.id === selectedFormat)?.label} file`}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="share-preview-textarea"
                  className="text-xs font-semibold text-ink-strong"
                >
                  Message preview (editable before sharing)
                </label>
                <span className="text-[11px] text-ink-muted tabular-nums">
                  {effectiveText.length.toLocaleString()} chars
                </span>
              </div>
              <textarea
                id="share-preview-textarea"
                rows={5}
                value={editableText}
                onChange={(e) => setEditableText(e.target.value)}
                className="w-full rounded-xl border border-line bg-surface-raised p-3 text-xs sm:text-[13px] leading-relaxed text-ink-strong focus:border-accent focus:outline-none"
              />
            </div>
          )}

          {/* Primary Native Share + Download + Copy */}
          <div className="space-y-2.5">
            {supportsNativeShare() && (
              <button
                type="button"
                disabled={isBusyFile}
                onClick={() => void handleNativeDeviceShare()}
                className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-accent-hover active:scale-[0.99] disabled:opacity-50 transition cursor-pointer"
              >
                {isBusyFile ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Smartphone className="w-4 h-4" />
                )}
                <span>
                  {isFilePayload || selectedFormat !== "text"
                    ? "Share File via Device Apps"
                    : "Share via Device Apps"}
                </span>
              </button>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isBusyFile}
                onClick={() => void handleDownloadFile()}
                className="flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-line bg-surface-raised px-3.5 py-2 text-xs sm:text-sm font-semibold text-ink-strong hover:bg-surface-hover hover:border-accent-line disabled:opacity-50 transition cursor-pointer"
              >
                {downloadedName ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span className="truncate">Saved {downloadedName}</span>
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4 text-accent-text shrink-0" />
                    <span className="truncate">
                      Download {isFilePayload ? payload.formatLabel : FORMAT_OPTIONS.find((f) => f.id === selectedFormat)?.badge}
                    </span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => void handleCopy()}
                className="flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-line bg-surface-raised px-3.5 py-2 text-xs sm:text-sm font-semibold text-ink-strong hover:bg-surface-hover hover:border-accent-line transition cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span>Copied Text</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 text-accent-text shrink-0" />
                    <span>Copy Full Text</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Feedback banner when native share responds */}
          {shareStatus && (
            <div
              className={`rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed ${
                shareStatus.type === "success"
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                  : "border-accent-line bg-accent-soft/60 text-ink-strong"
              }`}
            >
              {shareStatus.text}
            </div>
          )}

          {/* Third-Party App Links */}
          <div className="space-y-2 pt-1 border-t border-line">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <span className="text-xs font-semibold text-ink-strong">
                Send to Third-Party Apps
              </span>
              {(isFilePayload || selectedFormat !== "text" || wasTruncated) && (
                <span className="text-[11px] text-ink-muted">
                  {isFilePayload || selectedFormat !== "text"
                    ? "App links send text summary; use Device Apps or Download for the file"
                    : "Long outputs auto-fit app link limits; Copy Text for full length"}
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {targets.map((target) => (
                <a
                  key={target.id}
                  href={target.href}
                  target={target.external ? "_blank" : undefined}
                  rel={target.external ? "noopener noreferrer" : undefined}
                  className="group flex min-h-[44px] items-center justify-between gap-2 rounded-xl border border-line bg-surface-raised/60 px-3 py-2 text-left hover:bg-surface-hover hover:border-accent-line active:scale-[0.99] transition cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {getTargetIcon(target.id)}
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-ink-strong truncate">
                        {target.label}
                      </div>
                      <div className="text-[10px] text-ink-muted truncate">
                        {target.description}
                      </div>
                    </div>
                  </div>
                  <ExternalLink className="w-3 h-3 text-ink-muted opacity-0 group-hover:opacity-100 transition shrink-0" />
                </a>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
