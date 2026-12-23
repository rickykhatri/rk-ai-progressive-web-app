import React, { useEffect, useState } from "react";
import { Check, Plus, Trash2, X } from "lucide-react";
import type { AssistantPersona } from "../types/chat";

interface AssistantsModalProps {
  isOpen: boolean;
  onClose: () => void;
  personas: AssistantPersona[];
  activePersonaId: string;
  onSelectPersona: (id: string) => void;
  onAddCustomPersona: (persona: Omit<AssistantPersona, "id" | "isCustom">) => void;
  onDeleteCustomPersona: (id: string) => void;
}

export const AssistantsModal: React.FC<AssistantsModalProps> = ({
  isOpen,
  onClose,
  personas,
  activePersonaId,
  onSelectPersona,
  onAddCustomPersona,
  onDeleteCustomPersona,
}) => {
  const [showCreator, setShowCreator] = useState(false);
  const [name, setName] = useState("");
  const [tagline, setTagline] = useState("");
  const [systemInstruction, setSystemInstruction] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !systemInstruction.trim()) return;
    onAddCustomPersona({
      name: name.trim(),
      tagline: tagline.trim() || "Custom Smart Assistant",
      systemInstruction: systemInstruction.trim(),
    });
    setName("");
    setTagline("");
    setSystemInstruction("");
    setShowCreator(false);
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="assistants-modal-title"
    >
      <div className="flex max-h-[85vh] w-full max-w-xl flex-col rounded-2xl border border-line bg-surface shadow-2xl">
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <div>
            <h2
              id="assistants-modal-title"
              className="text-lg font-semibold text-ink-strong"
            >
              Smart Assistants
            </h2>
            <p className="text-xs text-ink-muted">
              Choose a persona or create a custom assistant for your chat
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close assistants modal"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-ink-muted hover:bg-surface-hover cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {!showCreator ? (
            <>
              <div className="space-y-2.5">
                {personas.map((persona) => {
                  const selected = persona.id === activePersonaId;
                  return (
                    <div
                      key={persona.id}
                      className={`flex items-start justify-between gap-3 rounded-xl border p-3.5 transition ${
                        selected
                          ? "border-accent bg-accent-soft"
                          : "border-line hover:border-line-strong"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSelectPersona(persona.id);
                          onClose();
                        }}
                        className="min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-ink-strong">
                            {persona.name}
                          </span>
                          {persona.isCustom && (
                            <span className="text-[11px] text-accent-text">
                              Custom
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-ink-muted">
                          {persona.tagline}
                        </p>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        {selected && (
                          <span className="flex h-8 w-8 items-center justify-center text-accent-text">
                            <Check className="w-4 h-4" />
                          </span>
                        )}
                        {persona.isCustom && (
                          <button
                            type="button"
                            onClick={() => onDeleteCustomPersona(persona.id)}
                            aria-label={`Delete ${persona.name}`}
                            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-ink-muted hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setShowCreator(true)}
                className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl border border-dashed border-line-strong py-2.5 text-sm font-medium text-ink hover:border-accent hover:text-accent-text transition cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Create Custom Assistant</span>
              </button>
            </>
          ) : (
            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-ink mb-1.5">
                  Assistant Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Fitness Coach or SQL Reviewer"
                  className="w-full min-h-[42px] rounded-xl border border-line bg-canvas px-3 text-sm text-ink-strong placeholder:text-ink-muted focus:border-accent focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-ink mb-1.5">
                  Short Description
                </label>
                <input
                  type="text"
                  value={tagline}
                  onChange={(e) => setTagline(e.target.value)}
                  placeholder="What this assistant specializes in"
                  className="w-full min-h-[42px] rounded-xl border border-line bg-canvas px-3 text-sm text-ink-strong placeholder:text-ink-muted focus:border-accent focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-ink mb-1.5">
                  System Instructions
                </label>
                <textarea
                  required
                  rows={4}
                  value={systemInstruction}
                  onChange={(e) => setSystemInstruction(e.target.value)}
                  placeholder="Describe tone, expertise, formatting preferences, and rules..."
                  className="w-full rounded-xl border border-line bg-canvas p-3 text-sm text-ink-strong placeholder:text-ink-muted focus:border-accent focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreator(false)}
                  className="min-h-[42px] rounded-xl border border-line px-4 text-sm font-medium text-ink hover:bg-surface-hover cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[42px] rounded-xl bg-accent px-4 text-sm font-medium text-white hover:bg-accent-hover cursor-pointer"
                >
                  Save Assistant
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
