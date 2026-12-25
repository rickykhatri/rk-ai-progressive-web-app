import React, { useEffect, useRef, useState } from "react";
import {
  Check,
  Code2,
  Columns3,
  Download,
  FileArchive,
  FilePlus2,
  FileSearch,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Loader2,
  Plus,
  Rows3,
  Send,
  Share2,
  Table2,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type { ChatAttachment, ChatThread } from "../types/chat";
import {
  base64ToFile,
  buildCsvFile,
  buildCustomTextFile,
  buildExcelFile,
  buildWordFile,
  exportCsvFile,
  exportCustomTextFile,
  exportExcelWorkbook,
  exportWordDocument,
  extractTablesFromMarkdown,
  markdownOrTextToRows,
  parseCsvOrTsvText,
  sanitizeFilename,
} from "../utils/fileGenerator";
import { buildCustomPDFFile, generateCustomPDF } from "../utils/pdfGenerator";
import type { ParsedFileResult } from "../utils/fileParser";
import type { SharePayload } from "../utils/shareHelper";

export type FileWorkspaceTab = "create" | "read";
export type CreateFormat = "xlsx" | "csv" | "docx" | "pdf" | "custom";

interface FileWorkspaceModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: FileWorkspaceTab;
  initialFormat?: CreateFormat;
  activeThread?: ChatThread | null;
  onAttachAndExplain?: (prompt: string, attachments: ChatAttachment[]) => void;
  onShare?: (payload: SharePayload) => void;
}

interface CreatedDownloadNotice {
  filename: string;
  formatLabel: string;
  timestamp: number;
  redownload: () => void;
  share?: () => void;
}

const DEFAULT_SHEET_ROWS: string[][] = [
  ["Item", "Category", "Quantity", "Price", "Total"],
  ["Notebook", "Stationery", "5", "120", "600"],
  ["Wireless Mouse", "Electronics", "2", "750", "1500"],
  ["Desk Lamp", "Office", "1", "1299", "1299"],
];

const CUSTOM_EXTENSIONS = [
  { ext: "txt", label: "Plain Text (.txt)" },
  { ext: "md", label: "Markdown (.md)" },
  { ext: "json", label: "JSON Data (.json)" },
  { ext: "html", label: "HTML Page (.html)" },
  { ext: "xml", label: "XML (.xml)" },
  { ext: "yaml", label: "YAML (.yaml)" },
  { ext: "sql", label: "SQL Script (.sql)" },
  { ext: "py", label: "Python (.py)" },
  { ext: "js", label: "JavaScript (.js)" },
  { ext: "ts", label: "TypeScript (.ts)" },
  { ext: "css", label: "Stylesheet (.css)" },
  { ext: "svg", label: "SVG Vector (.svg)" },
];

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === "string" ? reader.result : "";
      resolve(res.includes(",") ? res.split(",")[1] : res);
    };
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const FileWorkspaceModal: React.FC<FileWorkspaceModalProps> = ({
  isOpen,
  onClose,
  initialTab = "create",
  initialFormat = "xlsx",
  activeThread,
  onAttachAndExplain,
  onShare,
}) => {
  const [tab, setTab] = useState<FileWorkspaceTab>(initialTab);
  const [createFormat, setCreateFormat] = useState<CreateFormat>(initialFormat);

  // Create Excel / CSV state
  const [sheetFilename, setSheetFilename] = useState("my_spreadsheet");
  const [sheetName, setSheetName] = useState("Sheet1");
  const [rows, setRows] = useState<string[][]>(() => DEFAULT_SHEET_ROWS.map((r) => [...r]));
  const [pasteBoxOpen, setPasteBoxOpen] = useState(false);
  const [pasteData, setPasteData] = useState("");

  // Create Word / PDF state
  const [docFilename, setDocFilename] = useState("my_document");
  const [docTitle, setDocTitle] = useState("Project Summary & Notes");
  const [docSubtitle, setDocSubtitle] = useState("Created Free with Rk Ai");
  const [docContent, setDocContent] = useState(
    `# Overview\n\nWrite or paste your document content here. Headings, bullet points, numbered lists, and Markdown tables automatically format cleanly in both Word (.docx) and PDF (.pdf).\n\n## Key Items\n- Fast 100% free local file creation\n- Supports Microsoft Word (.docx) & PDF\n- Ready to download immediately\n\n| Item | Status | Notes |\n| --- | --- | --- |\n| Setup | Complete | Ready to share |\n| Export | Free | Works offline |`
  );

  // Create Any Custom File state
  const [customFilename, setCustomFilename] = useState("notes");
  const [customExt, setCustomExt] = useState("txt");
  const [customBody, setCustomBody] = useState(
    "Hello from Rk Ai!\nCreate and download any file format completely free."
  );

  // Created Download Confirmation Banner
  const [createdNotice, setCreatedNotice] = useState<CreatedDownloadNotice | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  // Read & Convert state
  const readInputRef = useRef<HTMLInputElement | null>(null);
  const [isReading, setIsReading] = useState(false);
  const [readError, setReadError] = useState<string | null>(null);
  const [openedFileMeta, setOpenedFileMeta] = useState<{
    name: string;
    mimeType: string;
    size: number;
    rawBase64: string;
  } | null>(null);
  const [parsedResult, setParsedResult] = useState<ParsedFileResult | null>(null);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [isDraggingRead, setIsDraggingRead] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setTab(initialTab);
      setCreateFormat(initialFormat);
    }
  }, [isOpen, initialTab, initialFormat]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const updateCell = (rIdx: number, cIdx: number, val: string) => {
    setRows((prev) =>
      prev.map((row, ri) =>
        ri === rIdx ? row.map((cell, ci) => (ci === cIdx ? val : cell)) : row
      )
    );
  };

  const addRow = () => {
    const cols = Math.max(rows[0]?.length || 3, 1);
    setRows((prev) => [...prev, Array.from({ length: cols }, () => "")]);
  };

  const removeRow = (rIdx: number) => {
    if (rows.length <= 1) return;
    setRows((prev) => prev.filter((_, i) => i !== rIdx));
  };

  const addColumn = () => {
    setRows((prev) =>
      prev.map((row, ri) => [...row, ri === 0 ? `Column ${row.length + 1}` : ""])
    );
  };

  const removeLastColumn = () => {
    const cols = rows[0]?.length || 1;
    if (cols <= 1) return;
    setRows((prev) => prev.map((row) => row.slice(0, -1)));
  };

  const handleImportPastedTable = () => {
    if (!pasteData.trim()) return;
    const mdTables = extractTablesFromMarkdown(pasteData);
    const parsed =
      mdTables.length > 0 ? mdTables[0].rows : parseCsvOrTsvText(pasteData);
    if (parsed.length > 0) {
      const maxCols = Math.max(...parsed.map((r) => r.length), 1);
      setRows(
        parsed.map((r) => Array.from({ length: maxCols }, (_, i) => r[i] ?? ""))
      );
      setPasteBoxOpen(false);
      setPasteData("");
    }
  };

  const handlePreFillFromChat = (target: "sheet" | "doc" | "custom") => {
    if (!activeThread || activeThread.messages.length === 0) return;
    const lastAssistant = [...activeThread.messages]
      .reverse()
      .find((m) => m.role === "assistant" && m.text.trim());
    const fullTranscript = activeThread.messages
      .map((m) => `${m.role === "assistant" ? "### Rk Ai" : "### You"}\n\n${m.text}`)
      .join("\n\n---\n\n");

    if (target === "sheet") {
      const sourceText = lastAssistant?.text || fullTranscript;
      const tables = extractTablesFromMarkdown(sourceText);
      const parsed =
        tables.length > 0 ? tables[0].rows : markdownOrTextToRows(sourceText);
      const maxCols = Math.max(...parsed.map((r) => r.length), 1);
      setRows(
        parsed.map((r) => Array.from({ length: maxCols }, (_, i) => r[i] ?? ""))
      );
      setSheetFilename(sanitizeFilename(activeThread.title || "chat_data", "chat_data"));
    } else if (target === "doc") {
      setDocTitle(activeThread.title || "Rk Ai Document");
      setDocFilename(sanitizeFilename(activeThread.title || "rk_ai_doc", "rk_ai_doc"));
      setDocContent(lastAssistant?.text || fullTranscript);
    } else {
      setCustomFilename(sanitizeFilename(activeThread.title || "rk_ai_notes", "rk_ai_notes"));
      setCustomBody(lastAssistant?.text || fullTranscript);
    }
  };

  const handleShareCreatedSpreadsheet = (asCsv: boolean) => {
    if (!onShare) return;
    const base = sanitizeFilename(sheetFilename, "spreadsheet");
    const file = asCsv
      ? buildCsvFile(base, rows, ",")
      : buildExcelFile(base, [{ name: sheetName || "Sheet1", rows }]);
    const preview = rows
      .slice(0, 12)
      .map((r) => r.join(" | "))
      .join("\n");
    onShare({
      kind: "file",
      title: file.name,
      description: `${asCsv ? "CSV" : "Excel"} file (${rows.length} rows) created with Rk Ai`,
      textPreview: preview,
      filename: file.name,
      formatLabel: asCsv ? "CSV File (.csv)" : "Excel Workbook (.xlsx)",
      file,
    });
  };

  const handleDownloadCreatedSpreadsheet = (asCsv: boolean) => {
    const base = sanitizeFilename(sheetFilename, "spreadsheet");
    const run = () => {
      if (asCsv) {
        exportCsvFile(base, rows, ",");
      } else {
        exportExcelWorkbook(base, [{ name: sheetName || "Sheet1", rows }]);
      }
    };
    run();
    setCreatedNotice({
      filename: `${base}.${asCsv ? "csv" : "xlsx"}`,
      formatLabel: asCsv ? "CSV File" : "Excel Workbook",
      timestamp: Date.now(),
      redownload: run,
      share: onShare ? () => handleShareCreatedSpreadsheet(asCsv) : undefined,
    });
  };

  const handleShareCreatedDocument = async (asPdf: boolean) => {
    if (!onShare) return;
    const base = sanitizeFilename(docFilename || docTitle, "document");
    const file = asPdf
      ? buildCustomPDFFile({
          title: docTitle || base,
          subtitle: docSubtitle,
          content: docContent,
        })
      : await buildWordFile({
          title: docTitle || base,
          subtitle: docSubtitle,
          content: docContent,
          filename: base,
        });
    onShare({
      kind: "file",
      title: docTitle || file.name,
      description: `${asPdf ? "PDF" : "Word"} document created with Rk Ai`,
      textPreview: docContent,
      filename: file.name,
      formatLabel: asPdf ? "PDF Document (.pdf)" : "Word Document (.docx)",
      file,
    });
  };

  const handleDownloadCreatedDocument = async (asPdf: boolean) => {
    const base = sanitizeFilename(docFilename || docTitle, "document");
    setIsExporting(true);
    try {
      const run = async () => {
        if (asPdf) {
          generateCustomPDF({
            title: docTitle || base,
            subtitle: docSubtitle,
            content: docContent,
          });
        } else {
          await exportWordDocument({
            title: docTitle || base,
            subtitle: docSubtitle,
            content: docContent,
            filename: base,
          });
        }
      };
      await run();
      setCreatedNotice({
        filename: `${base}.${asPdf ? "pdf" : "docx"}`,
        formatLabel: asPdf ? "PDF Document" : "Word Document",
        timestamp: Date.now(),
        redownload: () => {
          void run();
        },
        share: onShare ? () => { void handleShareCreatedDocument(asPdf); } : undefined,
      });
    } finally {
      setIsExporting(false);
    }
  };

  const handleShareCreatedCustom = () => {
    if (!onShare) return;
    const cleanExt = customExt.replace(/^\.+/, "").trim() || "txt";
    const base = sanitizeFilename(customFilename, "file").replace(/\.[^.]+$/, "");
    const fullName = `${base}.${cleanExt}`;
    const file = buildCustomTextFile(fullName, customBody);
    onShare({
      kind: "file",
      title: fullName,
      description: `${cleanExt.toUpperCase()} file created with Rk Ai`,
      textPreview: customBody,
      filename: fullName,
      formatLabel: `${cleanExt.toUpperCase()} File`,
      file,
    });
  };

  const handleDownloadCreatedCustom = () => {
    const cleanExt = customExt.replace(/^\.+/, "").trim() || "txt";
    const base = sanitizeFilename(customFilename, "file").replace(/\.[^.]+$/, "");
    const fullName = `${base}.${cleanExt}`;
    const run = () => exportCustomTextFile(fullName, customBody);
    run();
    setCreatedNotice({
      filename: fullName,
      formatLabel: `${cleanExt.toUpperCase()} File`,
      timestamp: Date.now(),
      redownload: run,
      share: onShare ? handleShareCreatedCustom : undefined,
    });
  };

  const handleOpenFileToRead = async (file: File | null | undefined) => {
    if (!file) return;
    setReadError(null);
    if (file.size > 18 * 1024 * 1024) {
      setReadError(`"${file.name}" exceeds the 18 MB limit.`);
      return;
    }

    setIsReading(true);
    try {
      const base64 = await fileToBase64(file);
      const res = await fetch("/api/parse-file", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: file.name,
          mimeType: file.type,
          dataBase64: base64,
        }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || `Unable to read "${file.name}".`);
      }
      const parsed = (await res.json()) as ParsedFileResult;
      setOpenedFileMeta({
        name: file.name,
        mimeType: file.type || "application/octet-stream",
        size: file.size,
        rawBase64: base64,
      });
      setParsedResult(parsed);
      setActiveSheetIdx(0);
    } catch (err) {
      setReadError(err instanceof Error ? err.message : `Failed to open "${file.name}".`);
    } finally {
      setIsReading(false);
    }
  };

  const handleEditOpenedSheetInCreator = () => {
    if (!parsedResult?.sheets || parsedResult.sheets.length === 0) return;
    const sheet = parsedResult.sheets[activeSheetIdx] || parsedResult.sheets[0];
    const maxCols = Math.max(...sheet.rows.map((r) => r.length), 1);
    setRows(
      sheet.rows.length > 0
        ? sheet.rows.map((r) => Array.from({ length: maxCols }, (_, i) => r[i] ?? ""))
        : [["Column 1", "Column 2"], ["", ""]]
    );
    setSheetName(sheet.name || "Sheet1");
    setSheetFilename(
      sanitizeFilename(
        (openedFileMeta?.name || "edited_sheet").replace(/\.[^.]+$/, ""),
        "edited_sheet"
      )
    );
    setCreateFormat("xlsx");
    setTab("create");
  };

  const handleShareOpenedFile = () => {
    if (!openedFileMeta || !parsedResult || !onShare) return;
    const file = base64ToFile(
      openedFileMeta.rawBase64,
      openedFileMeta.name,
      openedFileMeta.mimeType
    );
    onShare({
      kind: "file",
      title: openedFileMeta.name,
      description: `${parsedResult.metaLabel} · ${formatSize(openedFileMeta.size)}`,
      textPreview: parsedResult.extractedText.slice(0, 3000),
      filename: openedFileMeta.name,
      formatLabel: parsedResult.metaLabel,
      file,
    });
  };

  const handleConvertOpenedFile = async (target: "xlsx" | "csv" | "docx" | "pdf" | "txt") => {
    if (!parsedResult || !openedFileMeta) return;
    const base = sanitizeFilename(openedFileMeta.name.replace(/\.[^.]+$/, ""), "converted");
    if (target === "xlsx") {
      const sheets =
        parsedResult.sheets && parsedResult.sheets.length > 0
          ? parsedResult.sheets
          : [{ name: "Data", rows: markdownOrTextToRows(parsedResult.extractedText) }];
      exportExcelWorkbook(base, sheets);
      setCreatedNotice({
        filename: `${base}.xlsx`,
        formatLabel: "Converted Excel",
        timestamp: Date.now(),
        redownload: () => handleConvertOpenedFile("xlsx"),
        share: onShare
          ? () => {
              const file = buildExcelFile(base, sheets);
              onShare({
                kind: "file",
                title: file.name,
                description: `Converted from ${openedFileMeta.name}`,
                textPreview: parsedResult.extractedText.slice(0, 2000),
                filename: file.name,
                formatLabel: "Excel Workbook (.xlsx)",
                file,
              });
            }
          : undefined,
      });
    } else if (target === "csv") {
      const sheetRows =
        parsedResult.sheets?.[activeSheetIdx]?.rows ||
        markdownOrTextToRows(parsedResult.extractedText);
      exportCsvFile(base, sheetRows, ",");
      setCreatedNotice({
        filename: `${base}.csv`,
        formatLabel: "Converted CSV",
        timestamp: Date.now(),
        redownload: () => handleConvertOpenedFile("csv"),
        share: onShare
          ? () => {
              const file = buildCsvFile(base, sheetRows, ",");
              onShare({
                kind: "file",
                title: file.name,
                description: `Converted from ${openedFileMeta.name}`,
                textPreview: parsedResult.extractedText.slice(0, 2000),
                filename: file.name,
                formatLabel: "CSV File (.csv)",
                file,
              });
            }
          : undefined,
      });
    } else if (target === "docx") {
      await exportWordDocument({
        title: base,
        subtitle: parsedResult.metaLabel,
        content: parsedResult.extractedText,
        filename: base,
      });
      setCreatedNotice({
        filename: `${base}.docx`,
        formatLabel: "Converted Word",
        timestamp: Date.now(),
        redownload: () => {
          void handleConvertOpenedFile("docx");
        },
        share: onShare
          ? () => {
              onShare({
                kind: "file",
                title: `${base}.docx`,
                description: `Converted from ${openedFileMeta.name}`,
                textPreview: parsedResult.extractedText.slice(0, 2000),
                filename: `${base}.docx`,
                formatLabel: "Word Document (.docx)",
                buildFile: () =>
                  buildWordFile({
                    title: base,
                    subtitle: parsedResult.metaLabel,
                    content: parsedResult.extractedText,
                    filename: base,
                  }),
              });
            }
          : undefined,
      });
    } else if (target === "pdf") {
      generateCustomPDF({
        title: base,
        subtitle: parsedResult.metaLabel,
        content: parsedResult.extractedText,
      });
      setCreatedNotice({
        filename: `${base}.pdf`,
        formatLabel: "Converted PDF",
        timestamp: Date.now(),
        redownload: () => handleConvertOpenedFile("pdf"),
        share: onShare
          ? () => {
              const file = buildCustomPDFFile({
                title: base,
                subtitle: parsedResult.metaLabel,
                content: parsedResult.extractedText,
              });
              onShare({
                kind: "file",
                title: file.name,
                description: `Converted from ${openedFileMeta.name}`,
                textPreview: parsedResult.extractedText.slice(0, 2000),
                filename: file.name,
                formatLabel: "PDF Document (.pdf)",
                file,
              });
            }
          : undefined,
      });
    } else {
      exportCustomTextFile(`${base}.txt`, parsedResult.extractedText);
      setCreatedNotice({
        filename: `${base}.txt`,
        formatLabel: "Extracted Text",
        timestamp: Date.now(),
        redownload: () => handleConvertOpenedFile("txt"),
        share: onShare
          ? () => {
              const file = buildCustomTextFile(`${base}.txt`, parsedResult.extractedText);
              onShare({
                kind: "file",
                title: file.name,
                description: `Extracted from ${openedFileMeta.name}`,
                textPreview: parsedResult.extractedText.slice(0, 2000),
                filename: file.name,
                formatLabel: "Plain Text (.txt)",
                file,
              });
            }
          : undefined,
      });
    }
  };

  const handleSendOpenedToChat = () => {
    if (!openedFileMeta || !parsedResult || !onAttachAndExplain) return;
    const attachment: ChatAttachment = {
      id: `att-${Date.now()}`,
      name: openedFileMeta.name,
      mimeType: openedFileMeta.mimeType,
      size: openedFileMeta.size,
      kind: parsedResult.kind,
      data: parsedResult.extractedText,
      rawBase64:
        parsedResult.isScannedPdf && openedFileMeta.rawBase64.length < 10_000_000
          ? openedFileMeta.rawBase64
          : undefined,
      metaLabel: parsedResult.metaLabel,
    };
    onAttachAndExplain(
      `Read and explain "${openedFileMeta.name}" thoroughly, summarizing all data, tables, and key points.`,
      [attachment]
    );
    onClose();
  };

  const currentPreviewSheet = parsedResult?.sheets?.[activeSheetIdx];

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-2.5 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="files-workspace-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col rounded-2xl border border-line bg-surface shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-line px-4 sm:px-5 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-soft text-accent-text shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="files-workspace-title"
                className="text-base sm:text-lg font-semibold text-ink-strong truncate"
              >
                Files &amp; Docs Studio
              </h2>
              <p className="text-xs text-ink-muted truncate">
                100% Free — Create, Read, Edit &amp; Download Excel, Word, CSV, PDF &amp; All Files
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Files & Docs Studio"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-ink-muted hover:bg-surface-hover cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="flex items-center justify-between border-b border-line bg-surface-raised/40 px-4 sm:px-5 pt-1.5">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setTab("create")}
              className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-xs sm:text-sm font-medium transition cursor-pointer ${
                tab === "create"
                  ? "border-accent text-accent-text"
                  : "border-transparent text-ink-muted hover:text-ink-strong"
              }`}
            >
              <FilePlus2 className="w-4 h-4" />
              <span>Create &amp; Download</span>
            </button>
            <button
              type="button"
              onClick={() => setTab("read")}
              className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-xs sm:text-sm font-medium transition cursor-pointer ${
                tab === "read"
                  ? "border-accent text-accent-text"
                  : "border-transparent text-ink-muted hover:text-ink-strong"
              }`}
            >
              <FolderOpen className="w-4 h-4" />
              <span>Read &amp; Convert Any File</span>
            </button>
          </div>
        </div>

        {/* Created / Downloaded Confirmation Bar */}
        {createdNotice && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-500/25 bg-emerald-500/10 px-4 sm:px-5 py-2.5 text-xs">
            <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 font-medium min-w-0">
              <Check className="w-4 h-4 shrink-0" />
              <span className="truncate">
                Created <strong>{createdNotice.filename}</strong> ({createdNotice.formatLabel}) — ready &amp; downloaded
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {createdNotice.share && (
                <button
                  type="button"
                  onClick={createdNotice.share}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-accent-line bg-surface px-3 py-1 text-xs font-semibold text-accent-text hover:bg-surface-hover transition cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Share</span>
                </button>
              )}
              <button
                type="button"
                onClick={createdNotice.redownload}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-700 transition cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Again</span>
              </button>
              <button
                type="button"
                onClick={() => setCreatedNotice(null)}
                aria-label="Dismiss download notice"
                className="p-1 text-ink-muted hover:text-ink-strong cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4">
          {tab === "create" && (
            <>
              {/* Format selector */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {(
                  [
                    { id: "xlsx", label: "Excel (.xlsx)", Icon: FileSpreadsheet },
                    { id: "csv", label: "CSV (.csv)", Icon: Table2 },
                    { id: "docx", label: "Word (.docx)", Icon: FileText },
                    { id: "pdf", label: "PDF (.pdf)", Icon: FileText },
                    { id: "custom", label: "Any File (.ext)", Icon: Code2 },
                  ] as const
                ).map(({ id, label, Icon }) => {
                  const selected = createFormat === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setCreateFormat(id)}
                      className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition cursor-pointer ${
                        selected
                          ? "border-accent bg-accent-soft text-accent-text shadow-2xs"
                          : "border-line bg-surface-raised/50 text-ink hover:bg-surface-hover"
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{label}</span>
                    </button>
                  );
                })}
              </div>

              {/* EXCEL & CSV CREATOR */}
              {(createFormat === "xlsx" || createFormat === "csv") && (
                <div className="space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-semibold text-ink-strong block mb-1">
                        File Name
                      </label>
                      <input
                        type="text"
                        value={sheetFilename}
                        onChange={(e) => setSheetFilename(e.target.value)}
                        placeholder="e.g. monthly_expenses"
                        className="w-full rounded-xl border border-line bg-surface-raised px-3 py-2 text-sm text-ink-strong focus:border-accent focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-ink-strong block mb-1">
                        Sheet Tab Name
                      </label>
                      <input
                        type="text"
                        value={sheetName}
                        onChange={(e) => setSheetName(e.target.value)}
                        placeholder="Sheet1"
                        className="w-full rounded-xl border border-line bg-surface-raised px-3 py-2 text-sm text-ink-strong focus:border-accent focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Quick Toolbar */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={addRow}
                        className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface-raised px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-surface-hover cursor-pointer"
                      >
                        <Rows3 className="w-3.5 h-3.5 text-accent-text" />
                        <span>+ Row</span>
                      </button>
                      <button
                        type="button"
                        onClick={addColumn}
                        className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface-raised px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-surface-hover cursor-pointer"
                      >
                        <Columns3 className="w-3.5 h-3.5 text-accent-text" />
                        <span>+ Column</span>
                      </button>
                      <button
                        type="button"
                        onClick={removeLastColumn}
                        disabled={(rows[0]?.length || 1) <= 1}
                        className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface-raised px-2.5 py-1.5 text-xs font-medium text-ink-muted hover:text-ink-strong disabled:opacity-40 cursor-pointer"
                      >
                        <span>- Col</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPasteBoxOpen((v) => !v)}
                        className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface-raised px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-surface-hover cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5 text-accent-text" />
                        <span>Paste CSV / Table</span>
                      </button>
                    </div>

                    {activeThread && activeThread.messages.length > 0 && (
                      <button
                        type="button"
                        onClick={() => handlePreFillFromChat("sheet")}
                        className="text-xs font-medium text-accent-text hover:underline cursor-pointer"
                      >
                        Fill from current chat
                      </button>
                    )}
                  </div>

                  {pasteBoxOpen && (
                    <div className="rounded-xl border border-line bg-surface-raised/60 p-3 space-y-2">
                      <textarea
                        rows={4}
                        value={pasteData}
                        onChange={(e) => setPasteData(e.target.value)}
                        placeholder="Paste CSV, TSV (copied from Excel), or a Markdown table..."
                        className="w-full rounded-lg border border-line bg-surface p-2.5 text-xs font-mono text-ink-strong focus:border-accent focus:outline-none"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setPasteBoxOpen(false)}
                          className="rounded-lg border border-line px-3 py-1.5 text-xs text-ink-muted hover:text-ink-strong cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={handleImportPastedTable}
                          className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover cursor-pointer"
                        >
                          Load into Grid
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Editable Spreadsheet Grid */}
                  <div className="overflow-x-auto rounded-xl border border-line bg-surface-raised/30">
                    <table className="w-full border-collapse text-xs">
                      <tbody>
                        {rows.map((row, rIdx) => (
                          <tr
                            key={rIdx}
                            className={
                              rIdx === 0
                                ? "bg-accent-soft/50 font-semibold text-ink-strong"
                                : "border-t border-line/70"
                            }
                          >
                            <td className="w-8 select-none px-2 py-1.5 text-center text-[11px] text-ink-muted border-r border-line/70">
                              {rIdx + 1}
                            </td>
                            {row.map((cell, cIdx) => (
                              <td key={cIdx} className="min-w-[110px] border-r border-line/70 p-0">
                                <input
                                  type="text"
                                  value={cell}
                                  onChange={(e) => updateCell(rIdx, cIdx, e.target.value)}
                                  aria-label={`Row ${rIdx + 1} Column ${cIdx + 1}`}
                                  className={`w-full bg-transparent px-2.5 py-2 text-xs text-ink-strong focus:bg-surface focus:outline-none focus:ring-1 focus:ring-inset focus:ring-accent ${
                                    rIdx === 0 ? "font-semibold" : ""
                                  }`}
                                />
                              </td>
                            ))}
                            <td className="w-8 px-1 text-center">
                              {rows.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => removeRow(rIdx)}
                                  title="Delete row"
                                  aria-label={`Delete row ${rIdx + 1}`}
                                  className="p-1 text-ink-muted hover:text-rose-500 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Download & Share Actions */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => handleDownloadCreatedSpreadsheet(false)}
                      className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition cursor-pointer ${
                        createFormat === "xlsx"
                          ? "bg-accent text-white hover:bg-accent-hover shadow-sm"
                          : "border border-line bg-surface-raised text-ink-strong hover:bg-surface-hover"
                      }`}
                    >
                      <Download className="w-4 h-4" />
                      <span>Download Excel (.xlsx)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadCreatedSpreadsheet(true)}
                      className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition cursor-pointer ${
                        createFormat === "csv"
                          ? "bg-accent text-white hover:bg-accent-hover shadow-sm"
                          : "border border-line bg-surface-raised text-ink-strong hover:bg-surface-hover"
                      }`}
                    >
                      <Download className="w-4 h-4" />
                      <span>Download CSV (.csv)</span>
                    </button>
                  </div>
                  {onShare && (
                    <button
                      type="button"
                      onClick={() => handleShareCreatedSpreadsheet(createFormat === "csv")}
                      className="flex w-full min-h-[40px] items-center justify-center gap-2 rounded-xl border border-accent-line bg-accent-soft px-4 py-2 text-xs sm:text-sm font-semibold text-accent-text hover:opacity-90 transition cursor-pointer"
                    >
                      <Share2 className="w-4 h-4" />
                      <span>
                        Share {createFormat === "csv" ? "CSV (.csv)" : "Excel (.xlsx)"} to Apps
                      </span>
                    </button>
                  )}
                </div>
              )}

              {/* WORD (.DOCX) & PDF CREATOR */}
              {(createFormat === "docx" || createFormat === "pdf") && (
                <div className="space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="text-xs font-semibold text-ink-strong block mb-1">
                        File Name
                      </label>
                      <input
                        type="text"
                        value={docFilename}
                        onChange={(e) => setDocFilename(e.target.value)}
                        placeholder="my_document"
                        className="w-full rounded-xl border border-line bg-surface-raised px-3 py-2 text-sm text-ink-strong focus:border-accent focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-ink-strong block mb-1">
                        Document Title
                      </label>
                      <input
                        type="text"
                        value={docTitle}
                        onChange={(e) => setDocTitle(e.target.value)}
                        placeholder="Document heading..."
                        className="w-full rounded-xl border border-line bg-surface-raised px-3 py-2 text-sm text-ink-strong focus:border-accent focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-ink-strong block mb-1">
                        Subtitle / Note
                      </label>
                      <input
                        type="text"
                        value={docSubtitle}
                        onChange={(e) => setDocSubtitle(e.target.value)}
                        placeholder="Optional subtitle..."
                        className="w-full rounded-xl border border-line bg-surface-raised px-3 py-2 text-sm text-ink-strong focus:border-accent focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-semibold text-ink-strong">
                        Document Content (Text, Markdown, Headings &amp; Tables)
                      </label>
                      {activeThread && activeThread.messages.length > 0 && (
                        <button
                          type="button"
                          onClick={() => handlePreFillFromChat("doc")}
                          className="text-xs font-medium text-accent-text hover:underline cursor-pointer"
                        >
                          Fill from current chat
                        </button>
                      )}
                    </div>
                    <textarea
                      rows={10}
                      value={docContent}
                      onChange={(e) => setDocContent(e.target.value)}
                      placeholder="Write your document here..."
                      className="w-full rounded-xl border border-line bg-surface-raised p-3 text-xs sm:text-sm font-mono text-ink-strong placeholder:text-ink-muted focus:border-accent focus:outline-none leading-relaxed"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                    <button
                      type="button"
                      disabled={isExporting || !docContent.trim()}
                      onClick={() => handleDownloadCreatedDocument(false)}
                      className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-50 transition cursor-pointer ${
                        createFormat === "docx"
                          ? "bg-accent text-white hover:bg-accent-hover shadow-sm"
                          : "border border-line bg-surface-raised text-ink-strong hover:bg-surface-hover"
                      }`}
                    >
                      {isExporting ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Download className="w-4 h-4" />
                      )}
                      <span>Download Word (.docx)</span>
                    </button>
                    <button
                      type="button"
                      disabled={isExporting || !docContent.trim()}
                      onClick={() => handleDownloadCreatedDocument(true)}
                      className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-50 transition cursor-pointer ${
                        createFormat === "pdf"
                          ? "bg-accent text-white hover:bg-accent-hover shadow-sm"
                          : "border border-line bg-surface-raised text-ink-strong hover:bg-surface-hover"
                      }`}
                    >
                      <Download className="w-4 h-4" />
                      <span>Download PDF (.pdf)</span>
                    </button>
                  </div>
                  {onShare && (
                    <button
                      type="button"
                      disabled={isExporting || !docContent.trim()}
                      onClick={() => void handleShareCreatedDocument(createFormat === "pdf")}
                      className="flex w-full min-h-[40px] items-center justify-center gap-2 rounded-xl border border-accent-line bg-accent-soft px-4 py-2 text-xs sm:text-sm font-semibold text-accent-text hover:opacity-90 disabled:opacity-50 transition cursor-pointer"
                    >
                      <Share2 className="w-4 h-4" />
                      <span>
                        Share {createFormat === "pdf" ? "PDF (.pdf)" : "Word (.docx)"} to Apps
                      </span>
                    </button>
                  )}
                </div>
              )}

              {/* ANY CUSTOM FILE CREATOR */}
              {createFormat === "custom" && (
                <div className="space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="text-xs font-semibold text-ink-strong block mb-1">
                        File Name
                      </label>
                      <input
                        type="text"
                        value={customFilename}
                        onChange={(e) => setCustomFilename(e.target.value)}
                        placeholder="e.g. config"
                        className="w-full rounded-xl border border-line bg-surface-raised px-3 py-2 text-sm text-ink-strong focus:border-accent focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-ink-strong block mb-1">
                        Preset Type
                      </label>
                      <select
                        value={
                          CUSTOM_EXTENSIONS.some((c) => c.ext === customExt) ? customExt : "custom"
                        }
                        onChange={(e) => {
                          if (e.target.value !== "custom") setCustomExt(e.target.value);
                        }}
                        className="w-full rounded-xl border border-line bg-surface-raised px-3 py-2 text-sm text-ink-strong focus:border-accent focus:outline-none"
                      >
                        {CUSTOM_EXTENSIONS.map((c) => (
                          <option key={c.ext} value={c.ext}>
                            {c.label}
                          </option>
                        ))}
                        <option value="custom">Custom extension...</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-ink-strong block mb-1">
                        Extension (any)
                      </label>
                      <input
                        type="text"
                        value={customExt}
                        onChange={(e) => setCustomExt(e.target.value.replace(/^\.+/, ""))}
                        placeholder="txt, json, html, py..."
                        className="w-full rounded-xl border border-line bg-surface-raised px-3 py-2 text-sm font-mono text-ink-strong focus:border-accent focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-semibold text-ink-strong">
                        File Contents
                      </label>
                      {activeThread && activeThread.messages.length > 0 && (
                        <button
                          type="button"
                          onClick={() => handlePreFillFromChat("custom")}
                          className="text-xs font-medium text-accent-text hover:underline cursor-pointer"
                        >
                          Fill from current chat
                        </button>
                      )}
                    </div>
                    <textarea
                      rows={10}
                      value={customBody}
                      onChange={(e) => setCustomBody(e.target.value)}
                      placeholder="Write or paste JSON, HTML, XML, SQL, Python, Markdown, YAML, or plain text..."
                      className="w-full rounded-xl border border-line bg-surface-raised p-3 text-xs sm:text-sm font-mono text-ink-strong placeholder:text-ink-muted focus:border-accent focus:outline-none leading-relaxed"
                    />
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <button
                      type="button"
                      onClick={handleDownloadCreatedCustom}
                      className="flex-1 flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-accent-hover transition cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                      <span>
                        Create &amp; Download{" "}
                        {sanitizeFilename(customFilename, "file").replace(/\.[^.]+$/, "")}.
                        {customExt.replace(/^\.+/, "") || "txt"}
                      </span>
                    </button>
                    {onShare && (
                      <button
                        type="button"
                        onClick={handleShareCreatedCustom}
                        className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-accent-line bg-accent-soft px-4 py-2.5 text-sm font-semibold text-accent-text hover:opacity-90 transition cursor-pointer"
                      >
                        <Share2 className="w-4 h-4" />
                        <span>Share File</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          {/* READ & CONVERT ANY FILE TAB */}
          {tab === "read" && (
            <div className="space-y-4">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingRead(true);
                }}
                onDragLeave={() => setIsDraggingRead(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDraggingRead(false);
                  handleOpenFileToRead(e.dataTransfer.files?.[0]);
                }}
                className={`flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed p-6 text-center transition ${
                  isDraggingRead
                    ? "border-accent bg-accent-soft/60"
                    : "border-line bg-surface-raised/40 hover:border-line-strong"
                }`}
              >
                <input
                  ref={readInputRef}
                  type="file"
                  onChange={(e) => {
                    handleOpenFileToRead(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                  className="hidden"
                />
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent-soft text-accent-text">
                  {isReading ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <Upload className="w-5 h-5" />
                  )}
                </div>
                <div className="text-sm font-semibold text-ink-strong">
                  {isReading ? "Reading file..." : "Open or Drop Any File to Read"}
                </div>
                <p className="text-xs text-ink-muted max-w-md">
                  Excel (.xlsx, .xls, .ods), CSV/TSV, Word (.docx, .doc, .rtf, .odt), PDF,
                  PowerPoint (.pptx, .odp), EPUB, ZIP archives, JSON, HTML, Code, or Binary files
                </p>
                <button
                  type="button"
                  onClick={() => readInputRef.current?.click()}
                  className="mt-1 inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-white hover:bg-accent-hover transition cursor-pointer"
                >
                  <FileSearch className="w-3.5 h-3.5" />
                  <span>Choose Any File</span>
                </button>
              </div>

              {readError && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-600 dark:text-rose-300">
                  {readError}
                </div>
              )}

              {openedFileMeta && parsedResult && (
                <div className="space-y-3 rounded-2xl border border-line bg-surface-raised/30 p-4">
                  {/* File Metadata Header & Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-soft text-accent-text shrink-0">
                        {parsedResult.fileType === "excel" || parsedResult.fileType === "csv" ? (
                          <FileSpreadsheet className="w-4 h-4" />
                        ) : parsedResult.fileType === "archive" ? (
                          <FileArchive className="w-4 h-4" />
                        ) : (
                          <FileText className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-ink-strong truncate">
                          {openedFileMeta.name}
                        </div>
                        <div className="text-[11px] text-ink-muted">
                          {parsedResult.metaLabel} · {formatSize(openedFileMeta.size)}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {onShare && (
                        <button
                          type="button"
                          onClick={handleShareOpenedFile}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-accent-line bg-accent-soft px-3 py-1.5 text-xs font-semibold text-accent-text hover:opacity-90 transition cursor-pointer"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                          <span>Share File</span>
                        </button>
                      )}
                      {onAttachAndExplain && (
                        <button
                          type="button"
                          onClick={handleSendOpenedToChat}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover transition cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>Ask Rk Ai</span>
                        </button>
                      )}
                      {parsedResult.sheets && parsedResult.sheets.length > 0 && (
                        <button
                          type="button"
                          onClick={handleEditOpenedSheetInCreator}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink-strong hover:bg-surface-hover transition cursor-pointer"
                        >
                          <Table2 className="w-3.5 h-3.5 text-accent-text" />
                          <span>Edit in Grid</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Free Export / Convert Bar */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-ink-muted mr-1">
                      Convert &amp; Download:
                    </span>
                    <button
                      type="button"
                      onClick={() => handleConvertOpenedFile("xlsx")}
                      className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink-strong hover:border-accent-line cursor-pointer"
                    >
                      <Download className="w-3 h-3 text-emerald-500" />
                      <span>Excel (.xlsx)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleConvertOpenedFile("csv")}
                      className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink-strong hover:border-accent-line cursor-pointer"
                    >
                      <Download className="w-3 h-3 text-emerald-500" />
                      <span>CSV (.csv)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleConvertOpenedFile("docx")}
                      className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink-strong hover:border-accent-line cursor-pointer"
                    >
                      <Download className="w-3 h-3 text-accent-text" />
                      <span>Word (.docx)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleConvertOpenedFile("pdf")}
                      className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink-strong hover:border-accent-line cursor-pointer"
                    >
                      <Download className="w-3 h-3 text-accent-text" />
                      <span>PDF (.pdf)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleConvertOpenedFile("txt")}
                      className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink-strong hover:border-accent-line cursor-pointer"
                    >
                      <Download className="w-3 h-3 text-ink-muted" />
                      <span>TXT (.txt)</span>
                    </button>
                  </div>

                  {/* Interactive Spreadsheet Viewer OR Text/Document Viewer */}
                  {parsedResult.sheets && parsedResult.sheets.length > 0 ? (
                    <div className="space-y-2">
                      {parsedResult.sheets.length > 1 && (
                        <div className="flex flex-wrap gap-1.5">
                          {parsedResult.sheets.map((sh, i) => (
                            <button
                              key={sh.name}
                              type="button"
                              onClick={() => setActiveSheetIdx(i)}
                              className={`rounded-lg px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                                activeSheetIdx === i
                                  ? "bg-accent text-white"
                                  : "border border-line bg-surface text-ink-muted hover:text-ink-strong"
                              }`}
                            >
                              {sh.name}
                            </button>
                          ))}
                        </div>
                      )}
                      {currentPreviewSheet && currentPreviewSheet.rows.length > 0 ? (
                        <div className="max-h-[300px] overflow-auto rounded-xl border border-line bg-surface">
                          <table className="w-full border-collapse text-left text-xs">
                            <tbody>
                              {currentPreviewSheet.rows.slice(0, 120).map((r, rIdx) => (
                                <tr
                                  key={rIdx}
                                  className={
                                    rIdx === 0
                                      ? "sticky top-0 bg-surface-raised font-semibold text-ink-strong border-b border-line"
                                      : "border-b border-line/60 hover:bg-surface-hover/40"
                                  }
                                >
                                  <td className="w-9 px-2 py-1.5 text-center text-[10px] text-ink-muted border-r border-line/60">
                                    {rIdx + 1}
                                  </td>
                                  {r.map((cell, cIdx) => (
                                    <td
                                      key={cIdx}
                                      className="px-2.5 py-1.5 text-ink border-r border-line/40 whitespace-nowrap max-w-[220px] truncate"
                                      title={cell}
                                    >
                                      {cell}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <div className="rounded-xl border border-line bg-surface p-4 text-xs text-ink-muted text-center">
                          This sheet is empty.
                        </div>
                      )}
                    </div>
                  ) : (
                    <pre className="max-h-[320px] overflow-auto rounded-xl border border-line bg-surface p-3.5 text-xs font-mono text-ink leading-relaxed whitespace-pre-wrap break-words">
                      {parsedResult.extractedText}
                    </pre>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
