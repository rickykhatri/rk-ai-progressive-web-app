import * as XLSX from "xlsx";
import mammoth from "mammoth";

export interface ParsedFileResult {
  kind: "text" | "document";
  extractedText: string;
  metaLabel: string;
  isScannedPdf?: boolean;
}

function formatCellValue(val: unknown): string {
  if (val === null || val === undefined) return "";
  if (val instanceof Date) {
    return val.toISOString().split("T")[0];
  }
  return String(val).replace(/\|/g, "\\|").replace(/[\r\n]+/g, " ").trim();
}

function htmlToStructuredText(html: string): string {
  return html
    .replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, "\n# $1\n")
    .replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, "\n## $1\n")
    .replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, "\n### $1\n")
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, "\n• $1")
    .replace(/<tr[^>]*>([\s\S]*?)<\/tr>/gi, "\n| $1 |")
    .replace(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi, " $1 |")
    .replace(/<p[^>]*>([\s\S]*?)<\/p>/gi, "\n$1\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function extractReadableTextFromBinaryDoc(buffer: Buffer): string {
  // Attempt UTF-16LE and ASCII string extraction for legacy .doc binary files
  const asciiMatches = buffer.toString("latin1").match(/[\x20-\x7E\r\n\t]{5,}/g) || [];
  const filtered = asciiMatches
    .map((s) => s.trim())
    .filter(
      (s) =>
        s.length >= 6 &&
        !/^(Microsoft|Normal\.dot|Root Entry|WordDocument|SummaryInformation|DocumentSummaryInformation|1Table|0Table|CompObj|MsoDataStore)/.test(
          s
        )
    );
  return filtered.join("\n").slice(0, 30000);
}

function stripRtf(rtf: string): string {
  return rtf
    .replace(/\\par[d]?/g, "\n")
    .replace(/\\tab/g, "\t")
    .replace(/\\'[0-9a-fA-F]{2}/g, "")
    .replace(/\\[a-z]+-?\d* ?/g, "")
    .replace(/[{}]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function parsePdfBuffer(buffer: Buffer, fileName: string): Promise<ParsedFileResult> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    useWorkerFetch: false,
    verbosity: 0,
  });

  const pdf = await loadingTask.promise;
  const totalPages = pdf.numPages;
  const maxPages = Math.min(totalPages, 80);

  let metadataLine = `File: ${fileName} | Format: PDF | Total Pages: ${totalPages}`;
  try {
    const meta = await pdf.getMetadata();
    const info = meta?.info as Record<string, unknown> | undefined;
    if (info?.Title) metadataLine += ` | Title: ${String(info.Title)}`;
    if (info?.Author) metadataLine += ` | Author: ${String(info.Author)}`;
  } catch {
    // ignore metadata errors
  }

  const pageTexts: string[] = [];
  let charBudget = 55000;

  for (let pageNum = 1; pageNum <= maxPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();
    const items = content.items as Array<{ str?: string; hasEOL?: boolean }>;

    let pageStr = "";
    for (const item of items) {
      if (item.str) {
        pageStr += item.str;
        pageStr += item.hasEOL ? "\n" : " ";
      }
    }
    const cleanedPage = pageStr.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
    if (cleanedPage) {
      const block = `--- Page ${pageNum} ---\n${cleanedPage}`;
      if (block.length <= charBudget) {
        pageTexts.push(block);
        charBudget -= block.length;
      } else {
        pageTexts.push(block.slice(0, charBudget) + "\n...[truncated due to length]");
        break;
      }
    }
  }

  const combinedText = pageTexts.join("\n\n").trim();
  const isScannedPdf = combinedText.replace(/\s+/g, "").length < 40;

  const finalText = isScannedPdf
    ? `${metadataLine}\n\n[Note: This PDF appears to be scanned or image-based with minimal embedded text. Visual document analysis is enabled.]`
    : `${metadataLine}\n\n${combinedText}`;

  return {
    kind: isScannedPdf ? "document" : "text",
    extractedText: finalText,
    metaLabel: `PDF · ${totalPages} ${totalPages === 1 ? "page" : "pages"}`,
    isScannedPdf,
  };
}

function parseExcelBuffer(buffer: Buffer, fileName: string): ParsedFileResult {
  const workbook = XLSX.read(buffer, { type: "buffer", cellDates: true });
  const sheetNames = workbook.SheetNames;
  const maxSheets = Math.min(sheetNames.length, 15);

  const sections: string[] = [];
  let totalRowsAllSheets = 0;
  let charBudget = 55000;

  for (let i = 0; i < maxSheets; i++) {
    const sheetName = sheetNames[i];
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;

    const rawRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: "",
      blankrows: false,
    });

    const nonEmptyRows = rawRows.filter((row) =>
      row.some((cell) => String(cell ?? "").trim() !== "")
    );

    const rowCount = nonEmptyRows.length;
    totalRowsAllSheets += rowCount;

    if (rowCount === 0) {
      sections.push(`### Sheet: "${sheetName}" (Empty sheet)`);
      continue;
    }

    const colCount = Math.max(...nonEmptyRows.map((r) => r.length));
    const displayRows = nonEmptyRows.slice(0, 180);

    const tableLines: string[] = [];
    displayRows.forEach((row, rIdx) => {
      const padded = Array.from({ length: Math.min(colCount, 24) }, (_, cIdx) =>
        formatCellValue(row[cIdx])
      );
      tableLines.push(`| ${padded.join(" | ")} |`);
      if (rIdx === 0) {
        tableLines.push(`| ${padded.map(() => "---").join(" | ")} |`);
      }
    });

    if (rowCount > 180) {
      tableLines.push(`... (${rowCount - 180} additional rows omitted for brevity)`);
    }

    const sheetBlock = `### Sheet: "${sheetName}" (${rowCount} rows × ${colCount} columns)\n${tableLines.join("\n")}`;
    if (sheetBlock.length <= charBudget) {
      sections.push(sheetBlock);
      charBudget -= sheetBlock.length;
    } else {
      sections.push(sheetBlock.slice(0, charBudget) + "\n...[truncated]");
      break;
    }
  }

  const header = `File: ${fileName} | Format: Spreadsheet/Excel | Sheets: ${sheetNames.length} (${sheetNames.join(", ")}) | Total Rows: ${totalRowsAllSheets}`;

  return {
    kind: "text",
    extractedText: `${header}\n\n${sections.join("\n\n")}`,
    metaLabel: `Excel · ${sheetNames.length} ${sheetNames.length === 1 ? "sheet" : "sheets"} · ${totalRowsAllSheets} rows`,
  };
}

async function parseWordBuffer(buffer: Buffer, fileName: string, ext: string): Promise<ParsedFileResult> {
  let bodyText = "";

  if (ext === "docx") {
    try {
      const htmlRes = await mammoth.convertToHtml({ buffer });
      bodyText = htmlToStructuredText(htmlRes.value);
    } catch {
      const rawRes = await mammoth.extractRawText({ buffer });
      bodyText = rawRes.value.trim();
    }
  } else if (ext === "rtf") {
    bodyText = stripRtf(buffer.toString("utf-8"));
  } else {
    // Legacy .doc binary
    bodyText = extractReadableTextFromBinaryDoc(buffer);
    if (!bodyText) {
      bodyText =
        "[Legacy .doc binary format detected. For full formatting & tables, convert to .docx or PDF if needed.]";
    }
  }

  const words = bodyText ? bodyText.split(/\s+/).filter(Boolean).length : 0;
  const header = `File: ${fileName} | Format: Word Document (.${ext}) | Word Count: ~${words}`;

  return {
    kind: "text",
    extractedText: `${header}\n\n${bodyText.slice(0, 55000)}`,
    metaLabel: `Word · ${words.toLocaleString()} words`,
  };
}

export async function parseUploadedFile(
  fileName: string,
  mimeType: string,
  dataBase64: string
): Promise<ParsedFileResult> {
  const cleanBase64 = dataBase64.includes(",") ? dataBase64.split(",")[1] : dataBase64;
  const buffer = Buffer.from(cleanBase64, "base64");
  const ext = (fileName.split(".").pop() || "").toLowerCase();
  const mime = (mimeType || "").toLowerCase();

  // 1. PDF
  if (ext === "pdf" || mime === "application/pdf") {
    return parsePdfBuffer(buffer, fileName);
  }

  // 2. Excel / Spreadsheets / CSV
  if (
    ["xlsx", "xls", "xlsm", "xlsb", "ods", "csv", "tsv"].includes(ext) ||
    mime.includes("spreadsheet") ||
    mime.includes("excel") ||
    mime === "text/csv"
  ) {
    return parseExcelBuffer(buffer, fileName);
  }

  // 3. Word Documents / RTF
  if (
    ["docx", "doc", "rtf"].includes(ext) ||
    mime.includes("wordprocessingml") ||
    mime === "application/msword" ||
    mime === "application/rtf"
  ) {
    return parseWordBuffer(buffer, fileName, ext || "docx");
  }

  // 4. Plain text / Code / Structured data fallback
  const text = buffer.toString("utf-8").slice(0, 55000);
  const lineCount = text.split("\n").length;
  return {
    kind: "text",
    extractedText: `File: ${fileName} | Lines: ${lineCount}\n\n${text}`,
    metaLabel: `${ext ? ext.toUpperCase() : "File"} · ${lineCount} lines`,
  };
}
