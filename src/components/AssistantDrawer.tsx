import React, { useEffect, useRef, useState } from 'react';
import { Sparkles, X, Send, Trash2 } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { ConversationMessage } from '../types/career';

interface AssistantDrawerProps {
  open: boolean;
  initialPrompt?: string | null;
  onConsumeInitialPrompt: () => void;
  onClose: () => void;
}

const STARTER_PROMPTS = [
  'Find internships or entry roles matching my skills and suggest search queries',
  'How can I improve my resume for my target role?',
  'Identify my top missing skills and what to learn first',
  'Prepare 3 interview questions I should practice next',
  'Give me a strategy to research a target company before applying',
  'Outline a 4-week study plan based on my current roadmap',
];

export default function AssistantDrawer({
  open,
  initialPrompt,
  onConsumeInitialPrompt,
  onClose,
}: AssistantDrawerProps) {
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  async function loadMessages() {
    setLoading(true);
    try {
      const res = await apiRequest<{ messages: ConversationMessage[] }>('/assistant/messages');
      setMessages(res.messages);
    } catch {
      // handled cleanly
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (open) {
      loadMessages();
    }
  }, [open]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  useEffect(() => {
    if (open && initialPrompt) {
      setInput(initialPrompt);
      onConsumeInitialPrompt();
    }
  }, [open, initialPrompt, onConsumeInitialPrompt]);

  async function sendMessage(text: string) {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setSending(true);
    setError(null);
    setInput('');

    try {
      const res = await apiRequest<{
        userMessage: ConversationMessage;
        assistantMessage: ConversationMessage;
      }>('/assistant/chat', {
        method: 'POST',
        body: { message: trimmed },
      });
      setMessages((prev) => [...prev, res.userMessage, res.assistantMessage]);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to reach AI Career Assistant.');
      setInput(trimmed);
    } finally {
      setSending(false);
    }
  }

  async function clearHistory() {
    try {
      await apiRequest('/assistant/messages', { method: 'DELETE' });
      setMessages([]);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to clear conversation.');
    }
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="fixed inset-0 bg-black/45 backdrop-blur-xs" onClick={onClose} />
      <aside
        aria-label="AI Career Assistant"
        className="relative z-10 w-full max-w-[440px] h-full bg-white dark:bg-[#131B2E] border-l border-[#E5E9F2] dark:border-white/10 shadow-2xl flex flex-col"
      >
        <div className="px-5 py-4 border-b border-[#E5E9F2] dark:border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl cp-ai-accent text-white flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold truncate">AI Career Assistant</h2>
              <p className="text-[11px] text-[#66758D] dark:text-[#9AA8C0] truncate">
                Context-aware · Permissions managed in Settings
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={clearHistory}
                className="p-2 rounded-lg text-[#66758D] dark:text-[#9AA8C0] hover:text-[#FF7185] cursor-pointer"
                title="Clear conversation"
                aria-label="Clear conversation"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-[#66758D] dark:text-[#9AA8C0] hover:bg-[#EEF1F8] dark:hover:bg-[#1B2640] cursor-pointer"
              aria-label="Close assistant"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Messages Stream */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {loading && messages.length === 0 ? (
            <p className="text-xs text-[#66758D] dark:text-[#9AA8C0] text-center py-8">
              Loading conversation history...
            </p>
          ) : messages.length === 0 ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-[#F6F7FC] dark:bg-[#1B2640] space-y-1.5">
                <p className="text-xs font-semibold">How can I help with your career today?</p>
                <p className="text-xs text-[#66758D] dark:text-[#9AA8C0] leading-relaxed">
                  I can reference your authorized profile, latest resume analysis, active roadmap, and tracked applications to give tailored advice.
                </p>
              </div>

              <div className="space-y-2">
                <p className="text-[11px] font-semibold text-[#66758D] dark:text-[#9AA8C0]">
                  Suggested Prompts
                </p>
                {STARTER_PROMPTS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => sendMessage(p)}
                    className="w-full text-left px-3.5 py-2.5 rounded-xl text-xs bg-[#F6F7FC] dark:bg-[#1B2640] hover:border-[#7865F5]/45 border border-[#E5E9F2] dark:border-white/10 transition-colors cursor-pointer"
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[90%] rounded-2xl px-4 py-3 text-xs leading-relaxed whitespace-pre-wrap ${
                    m.role === 'user'
                      ? 'bg-[#6653E8] dark:bg-[#7865F5] text-white'
                      : 'bg-[#F6F7FC] dark:bg-[#1B2640] text-[#182238] dark:text-[#F4F6FF] border border-[#E5E9F2] dark:border-white/10'
                  }`}
                >
                  {m.content}
                </div>
                {m.role === 'assistant' && (
                  <p className="text-[10px] text-[#66758D] dark:text-[#9AA8C0] mt-1 px-1">
                    AI-Generated ({m.provider})
                    {m.context_used.length > 0 ? ` · Context: ${m.context_used.join(', ')}` : ''}
                  </p>
                )}
              </div>
            ))
          )}

          {sending && (
            <div className="flex items-start">
              <div className="px-4 py-3 rounded-2xl bg-[#F6F7FC] dark:bg-[#1B2640] text-xs text-[#66758D] dark:text-[#9AA8C0]">
                Thinking with your career context...
              </div>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-[#FF7185]/10 border border-[#FF7185]/30 text-xs text-[#D63354] dark:text-[#FF7185]">
              {error}
            </div>
          )}
          <div ref={endRef} />
        </div>

        {/* Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage(input);
          }}
          className="p-4 border-t border-[#E5E9F2] dark:border-white/10 flex items-end gap-2"
        >
          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                sendMessage(input);
              }
            }}
            placeholder="Ask about resumes, interviews, skills, or companies..."
            className="flex-1 px-3.5 py-2.5 rounded-xl text-xs bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10 focus:outline-none focus:ring-2 focus:ring-[#7865F5] resize-none"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="p-2.5 rounded-xl text-white cp-btn-primary hover:opacity-95 disabled:opacity-50 cursor-pointer shrink-0"
            aria-label="Send message"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </aside>
    </div>
  );
}
