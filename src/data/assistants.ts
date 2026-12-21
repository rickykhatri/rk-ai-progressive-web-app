import type { AssistantPersona, StarterPrompt } from "../types/chat";

export const DEFAULT_PERSONAS: AssistantPersona[] = [
  {
    id: "general",
    name: "Smart General",
    tagline: "Clear everyday reasoning, planning, and answers",
    systemInstruction:
      "Give direct, well-structured answers. Anticipate helpful follow-ups without unnecessary filler.",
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
    title: "Research latest developments",
    subtitle: "Live web search with verified source citations",
    prompt:
      "What are the most important web platform and PWA capabilities supported across iOS Safari and Android Chrome right now?",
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
    title: "Draft or polish messaging",
    subtitle: "Sharp executive summary or release notes",
    prompt:
      "Write a concise, engaging product launch announcement for Rk Ai, a fast mobile-ready AI chat Progressive Web App.",
    personaId: "writer",
  },
];
