import { jsPDF } from "jspdf";
import type { ChatMessage, ChatThread } from "../types/chat";
import { triggerBlobDownload } from "./fileGenerator";

export interface PDFExportOptions {
  title: string;
  subtitle?: string;
  author?: string;
  date?: string;
  content: string; // Markdown or plain text
}

export function buildCustomPDFFile({
  title,
  subtitle,
  author = "Rk Ai — Designed and Developed by Ricky Khatri",
  date = new Date().toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
  }),
  content,
}: PDFExportOptions): File {
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "pt",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 48;
  const contentWidth = pageWidth - margin * 2;
  let cursorY = margin;

  const checkPageBreak = (neededHeight: number) => {
    if (cursorY + neededHeight > pageHeight - margin - 30) {
      doc.addPage();
      cursorY = margin + 20;
      renderHeaderFooter();
    }
  };

  const renderHeaderFooter = () => {
    const pageCount = doc.getNumberOfPages();
    for (let i = 1; i <= pageCount; i++) {
      doc.setPage(i);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(140, 150, 165);

      // Top running rule
      doc.setDrawColor(220, 225, 235);
      doc.setLineWidth(0.5);
      doc.line(margin, 36, pageWidth - margin, 36);

      doc.text("Rk Ai Document", margin, 30);
      doc.text(date, pageWidth - margin, 30, { align: "right" });

      // Bottom running rule
      doc.line(margin, pageHeight - 34, pageWidth - margin, pageHeight - 34);
      doc.text(author, margin, pageHeight - 22);
      doc.text(`Page ${i} of ${pageCount}`, pageWidth - margin, pageHeight - 22, {
        align: "right",
      });
    }
  };

  // Header Section
  doc.setFont("helvetica", "bold");
  doc.setFontSize(22);
  doc.setTextColor(20, 30, 48);
  const titleLines = doc.splitTextToSize(title, contentWidth);
  doc.text(titleLines, margin, cursorY);
  cursorY += titleLines.length * 26 + 6;

  if (subtitle) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(12);
    doc.setTextColor(80, 95, 115);
    const subtitleLines = doc.splitTextToSize(subtitle, contentWidth);
    doc.text(subtitleLines, margin, cursorY);
    cursorY += subtitleLines.length * 16 + 8;
  }

  // Accent divider
  doc.setDrawColor(37, 99, 235);
  doc.setLineWidth(2);
  doc.line(margin, cursorY, margin + 44, cursorY);
  cursorY += 18;

  // Process Content lines
  const rawLines = content.split("\n");
  doc.setFont("helvetica", "normal");

  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i].trimEnd();

    // Empty line
    if (!line.trim()) {
      cursorY += 10;
      continue;
    }

    // Heading 1
    if (line.startsWith("# ")) {
      checkPageBreak(36);
      cursorY += 8;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(16);
      doc.setTextColor(20, 30, 50);
      const hText = line.replace(/^#\s+/, "");
      const wrapped = doc.splitTextToSize(hText, contentWidth);
      doc.text(wrapped, margin, cursorY);
      cursorY += wrapped.length * 20 + 4;
      continue;
    }

    // Heading 2
    if (line.startsWith("## ")) {
      checkPageBreak(30);
      cursorY += 6;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(14);
      doc.setTextColor(30, 45, 70);
      const hText = line.replace(/^##\s+/, "");
      const wrapped = doc.splitTextToSize(hText, contentWidth);
      doc.text(wrapped, margin, cursorY);
      cursorY += wrapped.length * 18 + 4;
      continue;
    }

    // Heading 3
    if (line.startsWith("### ")) {
      checkPageBreak(26);
      cursorY += 4;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(12);
      doc.setTextColor(40, 55, 80);
      const hText = line.replace(/^###\s+/, "");
      const wrapped = doc.splitTextToSize(hText, contentWidth);
      doc.text(wrapped, margin, cursorY);
      cursorY += wrapped.length * 16 + 4;
      continue;
    }

    // Blockquote
    if (line.startsWith("> ")) {
      checkPageBreak(24);
      doc.setFont("helvetica", "italic");
      doc.setFontSize(10);
      doc.setTextColor(70, 85, 105);
      const bText = line.replace(/^>\s+/, "");
      const wrapped = doc.splitTextToSize(bText, contentWidth - 18);
      const boxHeight = wrapped.length * 14 + 10;

      // Draw light bar
      doc.setFillColor(242, 246, 252);
      doc.rect(margin, cursorY - 10, contentWidth, boxHeight, "F");
      doc.setDrawColor(37, 99, 235);
      doc.setLineWidth(2);
      doc.line(margin, cursorY - 10, margin, cursorY - 10 + boxHeight);

      doc.text(wrapped, margin + 12, cursorY);
      cursorY += boxHeight + 4;
      continue;
    }

    // Code block marker
    if (line.startsWith("```")) {
      cursorY += 6;
      continue;
    }

    // List item (bullet or numbered)
    const listMatch = line.match(/^(\*|-|\d+\.)\s+(.+)$/);
    if (listMatch) {
      checkPageBreak(20);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(10.5);
      doc.setTextColor(45, 55, 72);

      const bullet = listMatch[1].endsWith(".") ? listMatch[1] : "•";
      const itemText = listMatch[2];
      const indent = 16;
      const wrapped = doc.splitTextToSize(itemText, contentWidth - indent);

      doc.setFont("helvetica", "bold");
      doc.text(bullet, margin + 4, cursorY);
      doc.setFont("helvetica", "normal");
      doc.text(wrapped, margin + indent, cursorY);
      cursorY += wrapped.length * 15 + 3;
      continue;
    }

    // Regular paragraph text
    checkPageBreak(18);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10.5);
    doc.setTextColor(45, 55, 72);
    // Remove inline markdown markers for cleaner PDF typography
    const cleanText = line
      .replace(/\*\*(.*?)\*\*/g, "$1")
      .replace(/\*(.*?)\*/g, "$1")
      .replace(/`([^`]+)`/g, "$1");
    const wrapped = doc.splitTextToSize(cleanText, contentWidth);
    doc.text(wrapped, margin, cursorY);
    cursorY += wrapped.length * 15 + 4;
  }

  // Stamp header and footer on all pages
  renderHeaderFooter();

  // Return PDF File object
  const safeName = title
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "_")
    .slice(0, 40);
  const blob = doc.output("blob");
  return new File([blob], `${safeName || "document"}.pdf`, {
    type: "application/pdf",
  });
}

export function generateCustomPDF(options: PDFExportOptions): void {
  const file = buildCustomPDFFile(options);
  triggerBlobDownload(file, file.name);
}

export function buildMessagePDFFile(
  message: ChatMessage,
  threadTitle: string
): File {
  return buildCustomPDFFile({
    title: threadTitle || "Rk Ai Response",
    subtitle: `Exported message (${message.role === "assistant" ? "Rk Ai" : "User"})`,
    date: new Date(message.createdAt).toLocaleString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }),
    content: message.text,
  });
}

export function exportMessageToPDF(message: ChatMessage, threadTitle: string): void {
  const file = buildMessagePDFFile(message, threadTitle);
  triggerBlobDownload(file, file.name);
}

export function buildThreadPDFFile(thread: ChatThread): File {
  const content = thread.messages
    .map((m) => {
      const sender = m.role === "assistant" ? "### Rk Ai" : "### You";
      const time = new Date(m.createdAt).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });
      return `${sender} (${time})\n\n${m.text}\n\n---`;
    })
    .join("\n\n");

  return buildCustomPDFFile({
    title: thread.title || "Rk Ai Conversation",
    subtitle: `Total messages: ${thread.messages.length} | Exported from Rk Ai`,
    date: new Date(thread.updatedAt).toLocaleDateString(undefined, {
      year: "numeric",
      month: "long",
      day: "numeric",
    }),
    content,
  });
}

export function exportThreadToPDF(thread: ChatThread): void {
  const file = buildThreadPDFFile(thread);
  triggerBlobDownload(file, file.name);
}
