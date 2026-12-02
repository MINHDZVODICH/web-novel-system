'use client';
import {advisorErrorMessage} from '@/lib/story-advisor-policy';

import { useState, useEffect, useRef, useCallback } from 'react';
import type { AdvisorNovel, AdvisorFilters, AdvisorEligibility } from '@/lib/story-advisor-catalog';
import type { AdvisorRecord } from '@/lib/story-advisor-protocol';
import {
  createStoryAdvisorController,
  type StoryAdvisorController,
} from '@/lib/story-advisor';
import { readOpenCodeSettings } from '@/lib/opencode-settings';
import { useLocalAccount, accountId } from '@/lib/local-account';

export type AdvisorUIMessage = {
  id: string;
  role: 'user' | 'assistant';
  text?: string;
  records?: AdvisorRecord[];
  interrupted?: boolean;
  error?: string;
  createdAt: number;
};

export type AdvisorPhase = 'idle' | 'finding' | 'streaming' | 'interrupted' | 'unavailable';

export type StoredAdvisorState = {
  version: 1;
  sourceVersion: string;
  messages: AdvisorUIMessage[];
  filters: AdvisorFilters;
  isPending?: boolean;
  chatId?: string;
  contextKey?: string | null;
};

export function getAdvisorStorageKey(accountIdOrGuest: string): string {
  return `story-advisor:${accountIdOrGuest || 'guest'}`;
}

export function saveStoryAdvisorSession(
  accountIdOrGuest: string,
  state: StoredAdvisorState,
  storage?: Storage
): void {
  try {
    const target = storage || (typeof window !== 'undefined' ? window.sessionStorage : null);
    if (!target) return;
    const cleanState: StoredAdvisorState = {
      version: 1,
      sourceVersion: state.sourceVersion,
      messages: state.messages.slice(-30), // Max 30 UI messages
      filters: state.filters,
      isPending: state.isPending,
      chatId: state.chatId,
      contextKey: state.contextKey,
    };
    target.setItem(getAdvisorStorageKey(accountIdOrGuest), JSON.stringify(cleanState));
  } catch {
    // Quota exceeded or private browsing restricted: safely ignore
  }
}

export function loadStoryAdvisorSession(
  accountIdOrGuest: string,
  catalog: AdvisorNovel[],
  currentSourceVersion: string,
  storage?: Pick<Storage, 'getItem'>
): StoredAdvisorState | null {
  try {
    const target = storage || (typeof window !== 'undefined' ? window.sessionStorage : null);
    if (!target) return null;
    const raw = target.getItem(getAdvisorStorageKey(accountIdOrGuest));
    if (!raw) return null;

    const parsed = JSON.parse(raw) as StoredAdvisorState;
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.messages)) {
      return null;
    }

    const candidateKeys = new Set(catalog.map((c) => c.key));

    // Prune unknown book keys in recommendation cards and clean up pending flags
    const cleanedMessages: AdvisorUIMessage[] = parsed.messages.map((msg, idx) => {
      let records = msg.records;
      if (Array.isArray(records)) {
        records = records.filter((rec) => {
          if (rec.type === 'recommendation') {
            return candidateKeys.has(rec.bookKey);
          }
          return true;
        });
      }

      // If session was saved mid-flight upon reload, mark last message as interrupted
      const isLast = idx === parsed.messages.length - 1;
      const interrupted = Boolean(msg.interrupted || (parsed.isPending && isLast && msg.role === 'assistant'));

      return {
        ...msg,
        records,
        interrupted,
      };
    });

    return {
      version: 1,
      sourceVersion: currentSourceVersion,
      messages: cleanedMessages,
      filters: parsed.filters || {
        genres: [],
        tags: [],
        excludedGenres: [],
        excludedTags: [],
        keywords: [],
        unresolved: [],
      },
      isPending: false,
      chatId: typeof parsed.chatId === "string" ? parsed.chatId : undefined,
      contextKey: typeof parsed.contextKey === "string" && candidateKeys.has(parsed.contextKey) ? parsed.contextKey : null,
    };
  } catch {
    return null;
  }
}

export function clearStoryAdvisorSession(accountIdOrGuest: string, storage?: Storage): void {
  try {
    const target = storage || (typeof window !== 'undefined' ? window.sessionStorage : null);
    if (target) {
      target.removeItem(getAdvisorStorageKey(accountIdOrGuest));
    }
  } catch {
    // ignore
  }
}

export type AdvisorHistoryEntry = { id: string; updatedAt: number; state: StoredAdvisorState };
const historyKey = (account: string) => `story-advisor-history:${account}`;

function readHistory(account: string, catalog: AdvisorNovel[], sourceVersion: string): AdvisorHistoryEntry[] {
  try {
    const raw: unknown = JSON.parse(sessionStorage.getItem(historyKey(account)) || '[]');
    if (!Array.isArray(raw)) return [];
    return raw.slice(0, 20).flatMap(entry => {
      if (!entry || typeof entry.id !== 'string' || !Number.isFinite(entry.updatedAt)) return [];
      const state = loadStoryAdvisorSession(account, catalog, sourceVersion, { getItem: () => JSON.stringify(entry.state) });
      return state?.messages.some(message => message.role === 'user') ? [{ id: entry.id, updatedAt: entry.updatedAt, state }] : [];
    });
  } catch { return []; }
}

const defaultFilters: AdvisorFilters = {
  genres: [],
  tags: [],
  excludedGenres: [],
  excludedTags: [],
  keywords: [],
  unresolved: [],
};

export function useStoryAdvisor(
  catalog: AdvisorNovel[],
  currentSourceVersion: string,
  eligibility: AdvisorEligibility = { allowNsfw: true, excludedGenres: [], excludedTags: [] }
) {
  const { user } = useLocalAccount();
  const currentAccount = user ? accountId(user) : 'guest';

  const [messages, setMessages] = useState<AdvisorUIMessage[]>([]);
  const [filters, setFilters] = useState<AdvisorFilters>(defaultFilters);
  const [phase, setPhase] = useState<AdvisorPhase>('idle');
  const [draft, setDraft] = useState('');
  const [contextKey, setContextKey] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [chatId, setChatId] = useState('');
  const [chatHistory, setChatHistory] = useState<AdvisorHistoryEntry[]>([]);

  const controllerRef = useRef<StoryAdvisorController | null>(null);
  const generationTokenRef = useRef(0);
  const sendingRef = useRef(false);
  const [restoredAccount,setRestoredAccount]=useState(currentAccount);
  const currentAccountRef = useRef(currentAccount);

  // Initialize or restore session for current account
  useEffect(() => {
    // If account changed, abort existing in-flight controller
    if (currentAccountRef.current !== currentAccount) {
      generationTokenRef.current++;
      sendingRef.current=false;
      if (controllerRef.current) {
        controllerRef.current.cancel();
      }
      controllerRef.current=null;
      currentAccountRef.current = currentAccount;
    }

    const saved = loadStoryAdvisorSession(currentAccount, catalog, currentSourceVersion);
    setChatHistory(readHistory(currentAccount, catalog, currentSourceVersion));
    setChatId(saved?.chatId || crypto.randomUUID());
    if (saved) {
      setMessages(saved.messages);
      setFilters(saved.filters);
    } else {
      setMessages([]);
      setFilters(defaultFilters);
    }
    setRestoredAccount(currentAccount);
    setPhase('idle');
  }, [currentAccount, catalog, currentSourceVersion]);

  // Sync state to sessionStorage whenever messages or filters change
  useEffect(() => {
    if(restoredAccount!==currentAccount)return;
    if (messages.length > 0 || filters.genres.length > 0 || filters.tags.length > 0) {
      saveStoryAdvisorSession(currentAccount, {
        version: 1,
        sourceVersion: currentSourceVersion,
        messages,
        filters,
        isPending: phase === 'finding' || phase === 'streaming',
        chatId,
        contextKey,
      });
    }
  }, [messages, filters, phase, currentAccount, currentSourceVersion,restoredAccount,chatId,contextKey]);

  // Re-create or refresh controller on settings changed
  const getController = useCallback(() => {
    const settings = readOpenCodeSettings();
    if (!settings.connection?.url) {
      return null;
    }
    if (!controllerRef.current) {
      controllerRef.current = createStoryAdvisorController({
        connection: settings.connection,
        catalog,
        model: settings.model,
      });
    }
    return controllerRef.current;
  }, [catalog]);

  useEffect(() => {
    function onSettingsChanged() {
      const wasGenerating=sendingRef.current;
      generationTokenRef.current++;
      sendingRef.current=false;
      if (controllerRef.current) {
        controllerRef.current.cancel();
        controllerRef.current = null;
      }
      setPhase((prev) => (prev === 'finding' || prev === 'streaming' ? 'interrupted' : prev));
      if(wasGenerating)setMessages(previous=>previous.map((message,index)=>index===previous.length-1&&message.role==='assistant'?{...message,interrupted:true}:message));
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('opencode-settings-changed', onSettingsChanged);
    }
    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('opencode-settings-changed', onSettingsChanged);
      }
      if (controllerRef.current) {
        controllerRef.current.dispose();
        controllerRef.current = null;
      }
    };
  }, []);

  const stopGenerating = useCallback(() => {
    generationTokenRef.current++;
    sendingRef.current=false;
    if (controllerRef.current) {
      const controller=controllerRef.current;controllerRef.current=null;void controller.cancel();
    }
    setPhase('interrupted');
    setMessages((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      if (last.role === 'assistant') {
        return [...prev.slice(0, -1), { ...last, interrupted: true }];
      }
      return prev;
    });
  }, []);

  const archiveCurrent = useCallback(() => {
    if (restoredAccount !== currentAccount || !chatId || !messages.some(message => message.role === 'user')) return;
    const entry: AdvisorHistoryEntry = { id: chatId, updatedAt: Date.now(), state: {
      version: 1, sourceVersion: currentSourceVersion, messages: messages.slice(-30), filters, contextKey, chatId,
      isPending: phase === 'finding' || phase === 'streaming',
    } };
    const next = [entry, ...chatHistory.filter(item => item.id !== chatId)].slice(0, 20);
    setChatHistory(next);
    try { sessionStorage.setItem(historyKey(currentAccount), JSON.stringify(next)); } catch { /* Keep history in memory when storage is unavailable. */ }
  }, [restoredAccount, currentAccount, chatId, messages, currentSourceVersion, filters, contextKey, phase, chatHistory]);

  const restoreChat = useCallback((id: string) => {
    if (id === chatId) return;
    const entry = chatHistory.find(item => item.id === id);
    if (!entry) return;
    const state = loadStoryAdvisorSession(currentAccount, catalog, currentSourceVersion, { getItem: () => JSON.stringify(entry.state) });
    if (!state) return;
    archiveCurrent();
    stopGenerating();
    setChatId(id);setMessages(state.messages);setFilters(state.filters);setContextKey(state.contextKey || null);setDraft('');setPhase('idle');
  }, [chatId, chatHistory, currentAccount, catalog, currentSourceVersion, archiveCurrent, stopGenerating]);

  const newChat = useCallback(() => {
    archiveCurrent();
    stopGenerating();
    setChatId(crypto.randomUUID());
    setDraft('');
    setMessages([]);
    setFilters(defaultFilters);
    clearStoryAdvisorSession(currentAccount);
    setRestoredAccount(currentAccount);
    setPhase('idle');
  }, [currentAccount, stopGenerating, archiveCurrent]);

  const send = useCallback(
    async (customText?: string, replaceLastTurn = false) => {
      if (sendingRef.current || phase === 'finding' || phase === 'streaming') {
        return;
      }

      const inputText = (customText !== undefined ? customText : draft).trim();
      if (!inputText) return;

      const controller = getController();
      if (!controller) {
        setPhase('unavailable');
        return;
      }

      sendingRef.current=true;
      const turnToken = ++generationTokenRef.current;
      setDraft('');
      setPhase('finding');

      const userMsgId = `user-${Date.now()}`;
      const assistantMsgId = `assistant-${Date.now()}`;

      const userMsg: AdvisorUIMessage = {
        id: userMsgId,
        role: 'user',
        text: inputText,
        createdAt: Date.now(),
      };

      const assistantMsg: AdvisorUIMessage = {
        id: assistantMsgId,
        role: 'assistant',
        records: [],
        createdAt: Date.now(),
      };

      // Retry replaces the last turn instead of duplicating the user's question.
      const lastUserIndex = messages.map(message => message.role).lastIndexOf('user');
      const conversation = replaceLastTurn && lastUserIndex >= 0 ? messages.slice(0, lastUserIndex) : messages;
      setMessages([...conversation.slice(-28), userMsg, assistantMsg]);

      // Prepare history for model (last 12)
      const modelHistory = conversation.slice(-12).map((m) => ({
        role: m.role,
        content: m.text || (m.records ? m.records.map((r) => ('text' in r ? r.text : '')).join(' ') : ''),
      }));

      try {
        const result = await controller.send({
          input: inputText,
          history: modelHistory,
          filters,
          contextKey: contextKey || undefined,
          eligibility,
          onRecord: (record) => {
            if (turnToken !== generationTokenRef.current) return;
            setPhase('streaming');
            setMessages((prev) => {
              const idx = prev.findIndex((m) => m.id === assistantMsgId);
              if (idx === -1) return prev;
              const target = prev[idx];
              const updatedRecords = [...(target.records || []), record];
              return [...prev.slice(0, idx), { ...target, records: updatedRecords }, ...prev.slice(idx + 1)];
            });
          },
        });

        if (turnToken !== generationTokenRef.current) return;
        setFilters(result.filters);
        setPhase('idle');
      } catch (err: any) {
        if (turnToken !== generationTokenRef.current) return;
        const isAbort = err?.name === 'AbortError' || err?.message?.includes('aborted') || err?.message?.includes('cancelled');
        if (isAbort) {
          setPhase('interrupted');
          setMessages((prev) => {
            const idx = prev.findIndex((m) => m.id === assistantMsgId);
            if (idx === -1) return prev;
            return [...prev.slice(0, idx), { ...prev[idx], interrupted: true }, ...prev.slice(idx + 1)];
          });
        } else {
          setPhase('unavailable');
          setMessages((prev) => {
            const idx = prev.findIndex((m) => m.id === assistantMsgId);
            if (idx === -1) return prev;
            return [
              ...prev.slice(0, idx),
              {
                ...prev[idx],
                error: advisorErrorMessage(err),
                interrupted: true,
              },
              ...prev.slice(idx + 1),
            ];
          });
        }
      } finally {if(turnToken===generationTokenRef.current)sendingRef.current=false;}
    },
    [draft, phase, getController, messages, filters, contextKey, eligibility]
  );

  const retry = useCallback(() => {
    const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user');
    if (lastUserMsg?.text) {
      void send(lastUserMsg.text, true);
    }
  }, [messages, send]);

  const clearFilters=useCallback(()=>{if(phase==='finding'||phase==='streaming')return;setFilters(defaultFilters);},[phase]);

  return {
    clearFilters,
    chatId,
    chatHistory,
    restoreChat,
    messages,
    filters,
    phase,
    draft,
    setDraft,
    contextKey,
    setContextKey,
    open,
    setOpen,
    send,
    stopGenerating,
    newChat,
    retry,
  };
}
