import * as XLSX from "xlsx";
import mammoth from "mammoth";
import JSZip from "jszip";

export interface ParsedSheetPreview {
  name: string;
  rows: string[][];
}

export interface ParsedFileResult {
  kind: "text" | "document";
  extractedText: string;
  metaLabel: string;
  isScannedPdf?: boolean;
  fileType?: "excel" | "csv" | "word" | "pdf" | "presentation" | "archive" | "text" | "binary";
  sheets?: ParsedSheetPreview[];
}

function formatCellValue(val: unknown): string {
  if (val === null || val === undefined) return "";
  if (val instanceof Date) {
    return val.toISOString().split("T")[0];
  }
  return String(val).replace(/\|/g, "\\|").replace(/[\r\n]+/g, " ").trim();
}

function formatRawCellValue(val: unknown): string {
  if (val === null || val === undefined) return "";
  if (val instanceof Date) {
    return val.toISOString().split("T")[0];
  }
  return String(val).replace(/[\r\n]+/g, " ").trim();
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

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, num) => {
      const code = Number(num);
      return Number.isFinite(code) ? String.fromCharCode(code) : "";
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCharCode(code) : "";
    });
}

function extractReadableTextFromBinaryDoc(buffer: Buffer): string {
  const seen = new Set<string>();
  const lines: string[] = [];

  // Extract UTF-16LE readable runs common in MS Word 97-2003 .doc files
  const utf16Text = buffer.toString("utf16le");
  const utf16Matches = utf16Text.match(/[\u0020-\u007E\u00A0-\u024F\u0900-\u097F\r\n\t]{6,}/g) || [];
  for (const raw of utf16Matches) {
    const s = raw.replace(/\s+/g, " ").trim();
    if (
      s.length >= 6 &&
      !/^(Microsoft|Normal\.dot|Root Entry|WordDocument|SummaryInformation|DocumentSummaryInformation|1Table|0Table|CompObj|MsoDataStore|Times New Roman|Calibri|Arial|Cambria)/i.test(
        s
      ) &&
      !seen.has(s)
    ) {
      seen.add(s);
      lines.push(s);
    }
  }

  // Also extract ASCII / Latin1 runs
  const asciiMatches = buffer.toString("latin1").match(/[\x20-\x7E\r\n\t]{6,}/g) || [];
  for (const raw of asciiMatches) {
    const s = raw.replace(/\s+/g, " ").trim();
    if (
      s.length >= 6 &&
      !/^(Microsoft|Normal\.dot|Root Entry|WordDocument|SummaryInformation|DocumentSummaryInformation|1Table|0Table|CompObj|MsoDataStore|Times New Roman|Calibri|Arial|Cambria)/i.test(
        s
      ) &&
      !seen.has(s)
    ) {
      seen.add(s);
      lines.push(s);
    }
  }

  return lines.join("\n").slice(0, 35000);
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

function detectBinarySignature(buffer: Buffer): string | null {
  if (buffer.length < 4) return null;
  const hex4 = buffer.subarray(0, 4).toString("hex").toLowerCase();
  if (hex4 === "25504446") return "PDF Document";
  if (hex4 === "504b0304" || hex4 === "504b0506") return "ZIP / OpenXML Archive";
  if (hex4 === "89504e47") return "PNG Image";
  if (hex4.startsWith("ffd8ff")) return "JPEG Image";
  if (hex4 === "47494638") return "GIF Image";
  if (buffer.subarray(0, 15).toString("ascii") === "SQLite format 3") return "SQLite 3 Database";
  if (hex4 === "7f454c46") return "Linux ELF Executable";
  if (buffer.subarray(0, 2).toString("ascii") === "MZ") return "Windows PE Executable";
  if (buffer.subarray(0, 3).toString("ascii") === "ID3") return "MP3 Audio";
  if (buffer.subarray(0, 4).toString("ascii") === "RIFF") return "RIFF Media (WAV/AVI/WEBP)";
  if (buffer.subarray(4, 8).toString("ascii") === "ftyp") return "MP4 / QuickTime Video";
  return null;
}

function isLikelyPlainText(buffer: Buffer): boolean {
  const sample = buffer.subarray(0, Math.min(buffer.length, 4096));
  if (sample.length === 0) return true;
  let controlCount = 0;
  for (let i = 0; i < sample.length; i++) {
    const b = sample[i];
    if (b === 0) return false;
    if (b < 32 && b !== 9 && b !== 10 && b !== 13) {
      controlCount++;
    }
  }
  return controlCount / sample.length < 0.05;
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
    fileType: "pdf",
  };
}

function parseExcelBuffer(buffer: Buffer, fileName: string, ext: string): ParsedFileResult {
  const workbook = XLSX.read(buffer, { type: "buffer", cellDates: true });
  const sheetNames = workbook.SheetNames;
  const maxSheets = Math.min(sheetNames.length, 15);

  const sections: string[] = [];
  const sheetsPreview: ParsedSheetPreview[] = [];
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
      sheetsPreview.push({ name: sheetName, rows: [] });
      continue;
    }

    const colCount = Math.max(...nonEmptyRows.map((r) => r.length));
    const displayRows = nonEmptyRows.slice(0, 180);

    const previewRows: string[][] = nonEmptyRows.slice(0, 250).map((row) =>
      Array.from({ length: Math.min(colCount, 30) }, (_, cIdx) => formatRawCellValue(row[cIdx]))
    );
    sheetsPreview.push({ name: sheetName, rows: previewRows });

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

  const isCsv = ext === "csv" || ext === "tsv";
  const formatName = isCsv ? ext.toUpperCase() : "Spreadsheet/Excel";
  const header = `File: ${fileName} | Format: ${formatName} | Sheets: ${sheetNames.length} (${sheetNames.join(", ")}) | Total Rows: ${totalRowsAllSheets}`;

  return {
    kind: "text",
    extractedText: `${header}\n\n${sections.join("\n\n")}`,
    metaLabel: `${isCsv ? ext.toUpperCase() : "Excel"} · ${
      isCsv ? "" : `${sheetNames.length} ${sheetNames.length === 1 ? "sheet" : "sheets"} · `
    }${totalRowsAllSheets} rows`,
    fileType: isCsv ? "csv" : "excel",
    sheets: sheetsPreview,
  };
}

async function parseOdtOrOdpBuffer(
  buffer: Buffer,
  fileName: string,
  ext: "odt" | "odp"
): Promise<ParsedFileResult> {
  const zip = await JSZip.loadAsync(buffer);
  const contentFile = zip.file("content.xml");
  if (!contentFile) {
    throw new Error("Missing content.xml inside OpenDocument file.");
  }
  const xml = await contentFile.async("string");

  const blocks: string[] = [];
  if (ext === "odp") {
    const pageRegex = /<draw:page\b[^>]*>([\s\S]*?)<\/draw:page>/gi;
    let slideIdx = 0;
    let match: RegExpExecArray | null;
    while ((match = pageRegex.exec(xml)) !== null) {
      slideIdx++;
      const textParts = Array.from(
        match[1].matchAll(/<text:p[^>]*>([\s\S]*?)<\/text:p>/gi),
        (m) => decodeXmlEntities(m[1].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim()
      ).filter(Boolean);
      if (textParts.length > 0) {
        blocks.push(`--- Slide ${slideIdx} ---\n${textParts.join("\n")}`);
      }
    }
  }

  if (blocks.length === 0) {
    const textParts = Array.from(
      xml.matchAll(/<text:(?:p|h)[^>]*>([\s\S]*?)<\/text:(?:p|h)>/gi),
      (m) => decodeXmlEntities(m[1].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim()
    ).filter(Boolean);
    blocks.push(textParts.join("\n\n"));
  }

  const body = blocks.join("\n\n").slice(0, 55000);
  const words = body ? body.split(/\s+/).filter(Boolean).length : 0;

  return {
    kind: "text",
    extractedText: `File: ${fileName} | Format: OpenDocument (.${ext}) | Word Count: ~${words}\n\n${body}`,
    metaLabel: `${ext.toUpperCase()} · ${words.toLocaleString()} words`,
    fileType: ext === "odp" ? "presentation" : "word",
  };
}

async function parsePptxBuffer(buffer: Buffer, fileName: string): Promise<ParsedFileResult> {
  const zip = await JSZip.loadAsync(buffer);
  const slidePaths = Object.keys(zip.files)
    .filter((p) => /^ppt\/slides\/slide\d+\.xml$/i.test(p))
    .sort((a, b) => {
      const na = parseInt(a.match(/slide(\d+)\.xml/i)?.[1] || "0", 10);
      const nb = parseInt(b.match(/slide(\d+)\.xml/i)?.[1] || "0", 10);
      return na - nb;
    });

  const slideTexts: string[] = [];
  for (let i = 0; i < Math.min(slidePaths.length, 100); i++) {
    const file = zip.file(slidePaths[i]);
    if (!file) continue;
    const xml = await file.async("string");
    const paragraphs = Array.from(
      xml.matchAll(/<a:p\b[^>]*>([\s\S]*?)<\/a:p>/gi),
      (m) => {
        const runs = Array.from(m[1].matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/gi), (r) =>
          decodeXmlEntities(r[1])
        );
        return runs.join("").trim();
      }
    ).filter(Boolean);

    if (paragraphs.length > 0) {
      slideTexts.push(`### Slide ${i + 1}\n${paragraphs.join("\n")}`);
    } else {
      slideTexts.push(`### Slide ${i + 1}\n(No text on slide)`);
    }
  }

  const combined = slideTexts.join("\n\n").slice(0, 55000);
  return {
    kind: "text",
    extractedText: `File: ${fileName} | Format: PowerPoint (.pptx) | Total Slides: ${slidePaths.length}\n\n${combined}`,
    metaLabel: `PPTX · ${slidePaths.length} ${slidePaths.length === 1 ? "slide" : "slides"}`,
    fileType: "presentation",
  };
}

async function parseEpubBuffer(buffer: Buffer, fileName: string): Promise<ParsedFileResult> {
  const zip = await JSZip.loadAsync(buffer);
  const htmlPaths = Object.keys(zip.files)
    .filter((p) => /\.(xhtml|html|htm)$/i.test(p) && !zip.files[p].dir)
    .sort();

  const sections: string[] = [];
  let charBudget = 55000;
  for (const p of htmlPaths.slice(0, 60)) {
    const entry = zip.file(p);
    if (!entry) continue;
    const rawHtml = await entry.async("string");
    const text = htmlToStructuredText(
      rawHtml.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<style[\s\S]*?<\/style>/gi, "")
    );
    if (text.length > 20) {
      const chunk = `--- ${p.split("/").pop()} ---\n${text}`;
      if (chunk.length <= charBudget) {
        sections.push(chunk);
        charBudget -= chunk.length;
      } else {
        sections.push(chunk.slice(0, charBudget) + "\n...[truncated]");
        break;
      }
    }
  }

  const combined = sections.join("\n\n");
  const words = combined ? combined.split(/\s+/).filter(Boolean).length : 0;
  return {
    kind: "text",
    extractedText: `File: ${fileName} | Format: EPUB E-book | Chapters Parsed: ${sections.length}\n\n${combined}`,
    metaLabel: `EPUB · ${words.toLocaleString()} words`,
    fileType: "word",
  };
}

async function parseZipArchiveBuffer(buffer: Buffer, fileName: string): Promise<ParsedFileResult> {
  const zip = await JSZip.loadAsync(buffer);
  const entries = Object.values(zip.files).filter((f) => !f.dir);
  const listing = entries
    .slice(0, 120)
    .map((f) => `- ${f.name}`)
    .join("\n");

  const textExts = /\.(txt|md|json|csv|tsv|xml|yaml|yml|html|htm|js|ts|tsx|py|sql|css|ini|log|env)$/i;
  const previews: string[] = [];
  let budget = 35000;

  for (const entry of entries) {
    if (previews.length >= 12 || budget <= 400) break;
    if (!textExts.test(entry.name)) continue;
    try {
      const content = await entry.async("string");
      if (!content.trim()) continue;
      const snippet = content.slice(0, Math.min(4500, budget));
      const block = `#### ${entry.name}\n${snippet}`;
      previews.push(block);
      budget -= block.length;
    } catch {
      // skip unreadable entries
    }
  }

  const fullText = [
    `File: ${fileName} | Format: ZIP Archive | Total Files: ${entries.length}`,
    `\n### Archive Contents (${Math.min(entries.length, 120)} shown):\n${listing}`,
    previews.length > 0 ? `\n### Readable Text File Previews:\n${previews.join("\n\n")}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  return {
    kind: "text",
    extractedText: fullText.slice(0, 55000),
    metaLabel: `Archive · ${entries.length} ${entries.length === 1 ? "file" : "files"}`,
    fileType: "archive",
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
  } else if (ext === "odt") {
    return parseOdtOrOdpBuffer(buffer, fileName, "odt");
  } else {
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
    fileType: "word",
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

  // 2. Excel / Spreadsheets / CSV / TSV
  if (
    ["xlsx", "xls", "xlsm", "xlsb", "ods", "csv", "tsv"].includes(ext) ||
    mime.includes("spreadsheet") ||
    mime.includes("excel") ||
    mime === "text/csv" ||
    mime === "text/tab-separated-values"
  ) {
    return parseExcelBuffer(buffer, fileName, ext || "xlsx");
  }

  // 3. Word Documents / RTF / ODT
  if (
    ["docx", "doc", "rtf", "odt"].includes(ext) ||
    mime.includes("wordprocessingml") ||
    mime === "application/msword" ||
    mime === "application/rtf" ||
    mime === "application/vnd.oasis.opendocument.text"
  ) {
    return parseWordBuffer(buffer, fileName, ext || "docx");
  }

  // 4. PowerPoint / Presentations (.pptx, .odp)
  if (
    ext === "pptx" ||
    mime.includes("presentationml")
  ) {
    return parsePptxBuffer(buffer, fileName);
  }
  if (ext === "odp" || mime === "application/vnd.oasis.opendocument.presentation") {
    return parseOdtOrOdpBuffer(buffer, fileName, "odp");
  }

  // 5. EPUB E-books
  if (ext === "epub" || mime === "application/epub+zip") {
    return parseEpubBuffer(buffer, fileName);
  }

  // 6. ZIP / JAR Archives
  if (
    ["zip", "jar"].includes(ext) ||
    mime === "application/zip" ||
    mime === "application/x-zip-compressed"
  ) {
    return parseZipArchiveBuffer(buffer, fileName);
  }

  // 7. JSON pretty-print helper
  if (ext === "json" || mime === "application/json") {
    const raw = buffer.toString("utf-8");
    let formatted = raw;
    try {
      formatted = JSON.stringify(JSON.parse(raw), null, 2);
    } catch {
      // keep raw
    }
    const lines = formatted.split("\n").length;
    return {
      kind: "text",
      extractedText: `File: ${fileName} | Format: JSON | Lines: ${lines}\n\n${formatted.slice(0, 55000)}`,
      metaLabel: `JSON · ${lines} lines`,
      fileType: "text",
    };
  }

  // 8. Plain text / Code / Structured data fallback (or safe binary inspection)
  if (isLikelyPlainText(buffer)) {
    const text = buffer.toString("utf-8").slice(0, 55000);
    const lineCount = text ? text.split("\n").length : 0;
    return {
      kind: "text",
      extractedText: `File: ${fileName} | Lines: ${lineCount}\n\n${text}`,
      metaLabel: `${ext ? ext.toUpperCase() : "Text"} · ${lineCount} lines`,
      fileType: "text",
    };
  }

  // 9. Unknown binary fallback (extract readable strings + signature)
  const sig = detectBinarySignature(buffer);
  const readableStrings = extractReadableTextFromBinaryDoc(buffer);
  const hexHeader = buffer.subarray(0, 32).toString("hex").match(/.{1,2}/g)?.join(" ") || "";
  const summary = [
    `File: ${fileName} | Size: ${buffer.length.toLocaleString()} bytes`,
    `Detected Signature: ${sig || `Binary (.${ext || "bin"})`}`,
    `Header (first 32 bytes): ${hexHeader}`,
    readableStrings
      ? `\n### Extracted Readable Strings:\n${readableStrings.slice(0, 30000)}`
      : "\n[No readable UTF-16 or ASCII text segments found inside this binary file.]",
  ].join("\n");

  return {
    kind: "text",
    extractedText: summary,
    metaLabel: `${ext ? ext.toUpperCase() : "Binary"} · ${Math.max(1, Math.round(buffer.length / 1024))} KB`,
    fileType: "binary",
  };
}
