import type { AssistantPersona, StarterPrompt } from "../types/chat";

export const DEFAULT_PERSONAS: AssistantPersona[] = [
  {
    id: "general",
    name: "Everyday Assistant",
    tagline: "Clear everyday answers, planning, spreadsheets, and advice",
    systemInstruction:
      "Give direct, helpful, and friendly answers. Favor clear language, clean bullet points, and well-structured Markdown tables when presenting data, comparisons, budgets, or lists so users can easily export them to Excel or PDF with one click.",
  },
  {
    id: "coder",
    name: "Code Architect",
    tagline: "Production-grade code, debugging, and system design",
    systemInstruction:
      "Act as a senior software engineer. Provide clean, idiomatic, runnable code with clear edge-case explanations and concise architectural trade-offs.",
  },
  {
    id: "writer",
    name: "Precision Writer",
    tagline: "Crisp prose, rewriting, summaries, and tone polish",
    systemInstruction:
      "Act as a sharp editorial writer. Favor clarity, rhythm, active voice, and zero fluff. Offer concrete alternatives when editing.",
  },
  {
    id: "study",
    name: "Study Coach",
    tagline: "Step-by-step explanations, analogies, and quick quizzes",
    systemInstruction:
      "Teach concepts from first principles using intuitive analogies, clear step-by-step breakdowns, and a short check-for-understanding question at the end.",
  },
  {
    id: "analyst",
    name: "Quick Analyst",
    tagline: "Structured comparisons, decision matrices, and pros/cons",
    systemInstruction:
      "Break down complex topics into structured Markdown tables, weighted pros and cons, key risks, and actionable recommendations.",
  },
];

export const STARTER_PROMPTS: StarterPrompt[] = [
  {
    id: "prompt-code",
    title: "Debug or architect a feature",
    subtitle: "Clean TypeScript patterns & edge-case review",
    prompt:
      "Design an offline-first message queue in TypeScript that retries failed API requests with exponential backoff when connectivity returns.",
    personaId: "coder",
  },
  {
    id: "prompt-search",
    title: "Live Real-Time Data (Free)",
    subtitle: "Live news, weather, crypto & events with citations",
    prompt:
      "What are the top breaking global news headlines, current tech updates, and financial market trends today?",
    personaId: "general",
    useSearch: true,
  },
  {
    id: "prompt-compare",
    title: "Compare options clearly",
    subtitle: "Decision matrix with pros, cons & trade-offs",
    prompt:
      "Compare IndexedDB, Cache Storage API, and localStorage for an offline-capable web app in a concise comparison table.",
    personaId: "analyst",
  },
  {
    id: "prompt-write",
    title: "Executive Report & PDF",
    subtitle: "Professional document ready to download as PDF",
    prompt:
      "Draft a structured executive proposal for a modern AI Progressive Web App with milestones, architecture, and benefits, formatted as a printable report.",
    personaId: "writer",
  },
];
