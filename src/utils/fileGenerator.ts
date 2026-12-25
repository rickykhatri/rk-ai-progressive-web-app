import * as XLSX from "xlsx";
import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";

export interface SpreadsheetSheetInput {
  name: string;
  rows: string[][];
}

export interface WordExportOptions {
  title: string;
  subtitle?: string;
  content: string;
  author?: string;
  filename?: string;
}

export function sanitizeFilename(name: string, fallback = "rk-ai-file"): string {
  const cleaned = name
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, "")
    .trim()
    .replace(/\s+/g, "_")
    .slice(0, 64);
  return cleaned || fallback;
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function base64ToFile(
  base64: string,
  filename: string,
  mimeType = "application/octet-stream"
): File {
  const cleanB64 = base64.includes(",") ? base64.split(",")[1] : base64;
  const binary = atob(cleanB64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new File([bytes], filename, { type: mimeType || "application/octet-stream" });
}

function stripInlineMarkdown(text: string): string {
  return text
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/__(.*?)__/g, "$1")
    .replace(/\*(.*?)\*/g, "$1")
    .replace(/_(.*?)_/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/<br\s*\/?>/gi, " ")
    .trim();
}

function splitMarkdownTableRow(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith("|")) trimmed = trimmed.slice(1);
  if (trimmed.endsWith("|")) trimmed = trimmed.slice(0, -1);
  const cells: string[] = [];
  let current = "";
  for (let i = 0; i < trimmed.length; i++) {
    if (trimmed[i] === "\\" && trimmed[i + 1] === "|") {
      current += "|";
      i++;
    } else if (trimmed[i] === "|") {
      cells.push(stripInlineMarkdown(current));
      current = "";
    } else {
      current += trimmed[i];
    }
  }
  cells.push(stripInlineMarkdown(current));
  return cells;
}

function isSeparatorRow(cells: string[]): boolean {
  return (
    cells.length > 0 &&
    cells.every((c) => /^:?-{2,}:?$/.test(c.replace(/\s+/g, "")))
  );
}

export function parseCsvOrTsvText(raw: string, forcedDelimiter?: string): string[][] {
  const lines = raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n").filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];

  const delimiter =
    forcedDelimiter ||
    (lines[0].includes("\t") ? "\t" : ",");

  const rows: string[][] = [];
  for (const line of lines) {
    if (delimiter === "\t") {
      rows.push(line.split("\t").map((c) => c.trim()));
      continue;
    }
    const cells: string[] = [];
    let current = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        cells.push(current.trim());
        current = "";
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    rows.push(cells);
  }
  return rows;
}

export function extractTablesFromMarkdown(markdown: string): SpreadsheetSheetInput[] {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const tables: SpreadsheetSheetInput[] = [];
  let i = 0;
  let lastHeading = "";

  while (i < lines.length) {
    const trimmed = lines[i].trim();
    const headingMatch = trimmed.match(/^#{1,4}\s+(.+)$/);
    if (headingMatch) {
      lastHeading = stripInlineMarkdown(headingMatch[1]).slice(0, 28);
      i++;
      continue;
    }

    // Check if current + next line form a Markdown table
    if (
      trimmed.includes("|") &&
      i + 1 < lines.length &&
      lines[i + 1].trim().includes("|")
    ) {
      const headerCells = splitMarkdownTableRow(trimmed);
      const secondCells = splitMarkdownTableRow(lines[i + 1].trim());
      if (headerCells.length >= 2 && isSeparatorRow(secondCells)) {
        const rows: string[][] = [headerCells];
        i += 2;
        while (i < lines.length) {
          const rowLine = lines[i].trim();
          if (!rowLine || !rowLine.includes("|")) break;
          const rowCells = splitMarkdownTableRow(rowLine);
          if (!isSeparatorRow(rowCells)) {
            rows.push(rowCells);
          }
          i++;
        }
        const rawSheetName = lastHeading || `Sheet ${tables.length + 1}`;
        const safeSheetName = rawSheetName.replace(/[\\/?*[\]:]/g, "").trim().slice(0, 31) || `Sheet ${tables.length + 1}`;
        tables.push({ name: safeSheetName, rows });
        lastHeading = "";
        continue;
      }
    }
    i++;
  }

  // Fallback: fenced csv/tsv code block
  if (tables.length === 0) {
    const csvBlockMatch = markdown.match(/```(?:csv|tsv)\s*\n([\s\S]*?)```/i);
    if (csvBlockMatch?.[1]) {
      const parsed = parseCsvOrTsvText(csvBlockMatch[1]);
      if (parsed.length > 0) {
        tables.push({ name: "Sheet 1", rows: parsed });
      }
    }
  }

  return tables;
}

export function markdownOrTextToRows(markdown: string): string[][] {
  const tables = extractTablesFromMarkdown(markdown);
  if (tables.length > 0) {
    return tables[0].rows;
  }

  // Convert lines / bullet points cleanly into structured spreadsheet rows
  const lines = markdown
    .split(/\r?\n/)
    .map((l) => stripInlineMarkdown(l))
    .filter((l) => l && !/^```/.test(l) && !/^---+$/.test(l));

  if (lines.length === 0) return [["Content"], [""]];

  const kvLines = lines.map((line) => {
    const colonIdx = line.indexOf(":");
    if (colonIdx > 1 && colonIdx < 48) {
      return [line.slice(0, colonIdx).replace(/^[-•*\d.]+\s*/, "").trim(), line.slice(colonIdx + 1).trim()];
    }
    return [line.replace(/^[-•*]\s*/, "").trim()];
  });

  const hasTwoCols = kvLines.some((r) => r.length === 2);
  if (hasTwoCols) {
    return [["Item", "Details"], ...kvLines.map((r) => (r.length === 2 ? r : [r[0], ""]))];
  }
  return [["Line", "Content"], ...kvLines.map((r, idx) => [String(idx + 1), r[0]])];
}

export function buildExcelFile(
  filename: string,
  sheets: SpreadsheetSheetInput[]
): File {
  const wb = XLSX.utils.book_new();
  const usedNames = new Set<string>();

  const normalizedSheets =
    sheets.length > 0 ? sheets : [{ name: "Sheet1", rows: [[""]] }];

  normalizedSheets.forEach((sheet, idx) => {
    let baseName = (sheet.name || `Sheet${idx + 1}`)
      .replace(/[\\/?*[\]:]/g, "")
      .trim()
      .slice(0, 28) || `Sheet${idx + 1}`;
    let uniqueName = baseName;
    let suffix = 2;
    while (usedNames.has(uniqueName.toLowerCase())) {
      uniqueName = `${baseName.slice(0, 25)}_${suffix++}`;
    }
    usedNames.add(uniqueName.toLowerCase());

    const rows = sheet.rows.length > 0 ? sheet.rows : [[""]];
    const parsedRows = rows.map((row) =>
      row.map((cell) => {
        const trimmed = String(cell ?? "").trim();
        // Keep strings starting with 0 (like phone/ZIP/ID) as text; convert clean numbers for Excel formulas
        if (/^-?\d+(\.\d+)?$/.test(trimmed) && !/^0\d+/.test(trimmed) && trimmed.length <= 15) {
          return Number(trimmed);
        }
        return trimmed;
      })
    );

    const ws = XLSX.utils.aoa_to_sheet(parsedRows);

    // Compute clean auto column widths
    const colCount = Math.max(...rows.map((r) => r.length), 1);
    ws["!cols"] = Array.from({ length: colCount }, (_, cIdx) => {
      const maxLen = rows.reduce((max, r) => {
        const cellLen = String(r[cIdx] ?? "").length;
        return Math.max(max, cellLen);
      }, 8);
      return { wch: Math.min(Math.max(maxLen + 3, 12), 48) };
    });

    XLSX.utils.book_append_sheet(wb, ws, uniqueName);
  });

  const out = XLSX.write(wb, { bookType: "xlsx", type: "array" });
  const mime =
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  const base = sanitizeFilename(filename.replace(/\.xlsx?$/i, ""), "spreadsheet");
  return new File([out], `${base}.xlsx`, { type: mime });
}

export function exportExcelWorkbook(
  filename: string,
  sheets: SpreadsheetSheetInput[]
): void {
  const file = buildExcelFile(filename, sheets);
  triggerBlobDownload(file, file.name);
}

export function buildMarkdownExcelFile(
  markdown: string,
  title = "rk_ai_sheet"
): File {
  const tables = extractTablesFromMarkdown(markdown);
  const sheets =
    tables.length > 0
      ? tables
      : [{ name: "Data", rows: markdownOrTextToRows(markdown) }];
  return buildExcelFile(title, sheets);
}

export function exportMarkdownToExcel(markdown: string, title = "rk_ai_sheet"): void {
  const file = buildMarkdownExcelFile(markdown, title);
  triggerBlobDownload(file, file.name);
}

function escapeCsvCell(value: unknown, delimiter: string): string {
  const str = String(value ?? "");
  if (
    str.includes(delimiter) ||
    str.includes('"') ||
    str.includes("\n") ||
    str.includes("\r")
  ) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvFile(
  filename: string,
  rows: string[][],
  delimiter: "," | "\t" = ","
): File {
  const safeRows = rows.length > 0 ? rows : [[""]];
  const csvBody = safeRows
    .map((row) => row.map((cell) => escapeCsvCell(cell, delimiter)).join(delimiter))
    .join("\r\n");

  const ext = delimiter === "\t" ? "tsv" : "csv";
  const base = sanitizeFilename(filename.replace(/\.(csv|tsv)$/i, ""), "data");
  const mime =
    delimiter === "\t"
      ? "text/tab-separated-values;charset=utf-8"
      : "text/csv;charset=utf-8";
  // Prepend UTF-8 BOM so Microsoft Excel renders ₹, Unicode, and accents properly
  return new File(["\uFEFF" + csvBody], `${base}.${ext}`, { type: mime });
}

export function exportCsvFile(
  filename: string,
  rows: string[][],
  delimiter: "," | "\t" = ","
): void {
  const file = buildCsvFile(filename, rows, delimiter);
  triggerBlobDownload(file, file.name);
}

export function buildMarkdownCsvFile(
  markdown: string,
  title = "rk_ai_data"
): File {
  const rows = markdownOrTextToRows(markdown);
  return buildCsvFile(title, rows, ",");
}

export function exportMarkdownToCsv(markdown: string, title = "rk_ai_data"): void {
  const file = buildMarkdownCsvFile(markdown, title);
  triggerBlobDownload(file, file.name);
}

function parseInlineRuns(text: string): TextRun[] {
  const runs: TextRun[] = [];
  const pattern = /(\*\*[^*]+\*\*|__[^_]+__|\*[^*]+\*|_[^_]+_|`[^`]+`)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIdx) {
      runs.push(
        new TextRun({
          text: text.slice(lastIdx, match.index),
          size: 22,
          color: "1E293B",
        })
      );
    }
    const token = match[0];
    if (token.startsWith("**") || token.startsWith("__")) {
      runs.push(
        new TextRun({
          text: token.slice(2, -2),
          bold: true,
          size: 22,
          color: "0F172A",
        })
      );
    } else if (token.startsWith("`")) {
      runs.push(
        new TextRun({
          text: token.slice(1, -1),
          font: "Consolas",
          size: 20,
          color: "1D4ED8",
        })
      );
    } else {
      runs.push(
        new TextRun({
          text: token.slice(1, -1),
          italics: true,
          size: 22,
          color: "334155",
        })
      );
    }
    lastIdx = pattern.lastIndex;
  }

  if (lastIdx < text.length) {
    runs.push(
      new TextRun({
        text: text.slice(lastIdx),
        size: 22,
        color: "1E293B",
      })
    );
  }

  return runs.length > 0 ? runs : [new TextRun({ text: "", size: 22 })];
}

function buildDocxTable(rows: string[][]): Table {
  const colCount = Math.max(...rows.map((r) => r.length), 1);
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: rows.map((row, rIdx) => {
      const isHeader = rIdx === 0;
      const padded = Array.from({ length: colCount }, (_, cIdx) => row[cIdx] ?? "");
      return new TableRow({
        tableHeader: isHeader,
        children: padded.map(
          (cellText) =>
            new TableCell({
              shading: isHeader
                ? { type: ShadingType.CLEAR, fill: "EFF6FF" }
                : rIdx % 2 === 1
                  ? undefined
                  : { type: ShadingType.CLEAR, fill: "F8FAFC" },
              borders: {
                top: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
                bottom: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
                left: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
                right: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
              },
              margins: { top: 80, bottom: 80, left: 120, right: 120 },
              children: [
                new Paragraph({
                  children: [
                    new TextRun({
                      text: cellText,
                      bold: isHeader,
                      size: 20,
                      color: isHeader ? "1E3A8A" : "1E293B",
                    }),
                  ],
                }),
              ],
            })
        ),
      });
    }),
  });
}

export async function buildWordFile({
  title,
  subtitle,
  content,
  author = "Rk Ai — Designed and Developed by Ricky Khatri",
  filename,
}: WordExportOptions): Promise<File> {
  const children: Array<Paragraph | Table> = [];

  // Title
  children.push(
    new Paragraph({
      heading: HeadingLevel.TITLE,
      spacing: { after: 100 },
      children: [
        new TextRun({
          text: title || "Rk Ai Document",
          bold: true,
          size: 44,
          color: "0F172A",
        }),
      ],
    })
  );

  // Subtitle / Date
  const dateLabel = new Date().toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  children.push(
    new Paragraph({
      spacing: { after: 220 },
      children: [
        new TextRun({
          text: subtitle ? `${subtitle}  ·  ${dateLabel}` : dateLabel,
          size: 20,
          color: "64748B",
        }),
      ],
    })
  );

  const lines = content.replace(/\r\n/g, "\n").split("\n");
  let i = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith("```")) {
      i++;
      const codeLines: string[] = [];
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i++;
      }
      i++; // skip closing fence
      for (const cLine of codeLines) {
        children.push(
          new Paragraph({
            spacing: { before: 20, after: 20 },
            shading: { type: ShadingType.CLEAR, fill: "F1F5F9" },
            indent: { left: 240, right: 240 },
            children: [
              new TextRun({
                text: cLine || " ",
                font: "Consolas",
                size: 19,
                color: "0F172A",
              }),
            ],
          })
        );
      }
      children.push(new Paragraph({ spacing: { after: 100 }, children: [] }));
      continue;
    }

    // Markdown table
    if (
      trimmed.includes("|") &&
      i + 1 < lines.length &&
      lines[i + 1].trim().includes("|") &&
      isSeparatorRow(splitMarkdownTableRow(lines[i + 1].trim()))
    ) {
      const tableRows: string[][] = [splitMarkdownTableRow(trimmed)];
      i += 2;
      while (i < lines.length) {
        const rowLine = lines[i].trim();
        if (!rowLine || !rowLine.includes("|")) break;
        const cells = splitMarkdownTableRow(rowLine);
        if (!isSeparatorRow(cells)) {
          tableRows.push(cells);
        }
        i++;
      }
      children.push(buildDocxTable(tableRows));
      children.push(new Paragraph({ spacing: { after: 140 }, children: [] }));
      continue;
    }

    // Horizontal rule
    if (/^---+$/.test(trimmed)) {
      children.push(
        new Paragraph({
          border: {
            bottom: { style: BorderStyle.SINGLE, size: 6, color: "E2E8F0" },
          },
          spacing: { before: 120, after: 120 },
          children: [],
        })
      );
      i++;
      continue;
    }

    // Headings
    if (trimmed.startsWith("# ")) {
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_1,
          spacing: { before: 240, after: 100 },
          children: [
            new TextRun({
              text: stripInlineMarkdown(trimmed.slice(2)),
              bold: true,
              size: 32,
              color: "0F172A",
            }),
          ],
        })
      );
      i++;
      continue;
    }

    if (trimmed.startsWith("## ")) {
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_2,
          spacing: { before: 200, after: 80 },
          children: [
            new TextRun({
              text: stripInlineMarkdown(trimmed.slice(3)),
              bold: true,
              size: 27,
              color: "1E293B",
            }),
          ],
        })
      );
      i++;
      continue;
    }

    if (trimmed.startsWith("### ") || trimmed.startsWith("#### ")) {
      const text = trimmed.replace(/^#{3,4}\s+/, "");
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_3,
          spacing: { before: 160, after: 60 },
          children: [
            new TextRun({
              text: stripInlineMarkdown(text),
              bold: true,
              size: 24,
              color: "334155",
            }),
          ],
        })
      );
      i++;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith("> ")) {
      children.push(
        new Paragraph({
          indent: { left: 360 },
          border: {
            left: { style: BorderStyle.SINGLE, size: 16, color: "2563EB" },
          },
          shading: { type: ShadingType.CLEAR, fill: "EFF6FF" },
          spacing: { before: 80, after: 100 },
          children: [
            new TextRun({
              text: stripInlineMarkdown(trimmed.slice(2)),
              italics: true,
              size: 22,
              color: "334155",
            }),
          ],
        })
      );
      i++;
      continue;
    }

    // Bullet list
    const bulletMatch = trimmed.match(/^([*\-•])\s+(.+)$/);
    if (bulletMatch) {
      children.push(
        new Paragraph({
          bullet: { level: 0 },
          spacing: { before: 40, after: 40 },
          children: parseInlineRuns(bulletMatch[2]),
        })
      );
      i++;
      continue;
    }

    // Numbered list
    const numMatch = trimmed.match(/^(\d+\.)\s+(.+)$/);
    if (numMatch) {
      children.push(
        new Paragraph({
          indent: { left: 360 },
          spacing: { before: 40, after: 40 },
          children: [
            new TextRun({ text: `${numMatch[1]} `, bold: true, size: 22, color: "1E293B" }),
            ...parseInlineRuns(numMatch[2]),
          ],
        })
      );
      i++;
      continue;
    }

    // Regular paragraph
    children.push(
      new Paragraph({
        spacing: { before: 40, after: 110 },
        children: parseInlineRuns(trimmed),
      })
    );
    i++;
  }

  // Footer attribution line
  children.push(
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      spacing: { before: 280 },
      children: [
        new TextRun({
          text: author,
          size: 16,
          italics: true,
          color: "94A3B8",
        }),
      ],
    })
  );

  const doc = new Document({
    creator: author,
    title: title || "Rk Ai Document",
    sections: [{ children }],
  });

  const blob = await Packer.toBlob(doc);
  const safeName = sanitizeFilename((filename || title || "document").replace(/\.docx?$/i, ""), "document");
  return new File([blob], `${safeName}.docx`, {
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
}

export async function exportWordDocument(options: WordExportOptions): Promise<void> {
  const file = await buildWordFile(options);
  triggerBlobDownload(file, file.name);
}

export function buildCustomTextFile(
  filename: string,
  content: string,
  mimeType?: string
): File {
  const safe = filename.replace(/[<>:"/\\|?*\x00-\x1F]/g, "").trim() || "file.txt";
  const ext = (safe.split(".").pop() || "txt").toLowerCase();
  const mimeMap: Record<string, string> = {
    txt: "text/plain;charset=utf-8",
    md: "text/markdown;charset=utf-8",
    json: "application/json;charset=utf-8",
    html: "text/html;charset=utf-8",
    htm: "text/html;charset=utf-8",
    css: "text/css;charset=utf-8",
    js: "application/javascript;charset=utf-8",
    ts: "text/typescript;charset=utf-8",
    py: "text/x-python;charset=utf-8",
    sql: "application/sql;charset=utf-8",
    xml: "application/xml;charset=utf-8",
    svg: "image/svg+xml;charset=utf-8",
    yaml: "text/yaml;charset=utf-8",
    yml: "text/yaml;charset=utf-8",
    csv: "text/csv;charset=utf-8",
    tsv: "text/tab-separated-values;charset=utf-8",
  };
  return new File([content], safe, {
    type: mimeType || mimeMap[ext] || "text/plain;charset=utf-8",
  });
}

export function exportCustomTextFile(
  filename: string,
  content: string,
  mimeType?: string
): void {
  const file = buildCustomTextFile(filename, content, mimeType);
  triggerBlobDownload(file, file.name);
}

export function getCodeBlockExtension(language?: string): string {
  const lang = (language || "").toLowerCase().trim();
  const map: Record<string, string> = {
    json: "json",
    csv: "csv",
    tsv: "tsv",
    html: "html",
    htm: "html",
    xml: "xml",
    svg: "svg",
    css: "css",
    scss: "scss",
    js: "js",
    javascript: "js",
    jsx: "jsx",
    ts: "ts",
    typescript: "ts",
    tsx: "tsx",
    py: "py",
    python: "py",
    sql: "sql",
    yaml: "yaml",
    yml: "yml",
    md: "md",
    markdown: "md",
    bash: "sh",
    sh: "sh",
    shell: "sh",
    powershell: "ps1",
    java: "java",
    cpp: "cpp",
    c: "c",
    go: "go",
    rust: "rs",
    rs: "rs",
    php: "php",
    ruby: "rb",
    rb: "rb",
    ini: "ini",
    toml: "toml",
    txt: "txt",
    text: "txt",
  };
  return map[lang] || "txt";
}
