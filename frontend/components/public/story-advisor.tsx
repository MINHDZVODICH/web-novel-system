'use client';

import React, { useRef, useEffect, useMemo, useState } from 'react';
import { usePathname } from 'next/navigation';
import { MessageCircle, X, RotateCcw, Send, Square, SquarePen, History, ArrowLeft } from 'lucide-react';
import type { AdvisorNovel } from '@/lib/story-advisor-catalog';
import { publicWorkToAdvisorNovel, searchPublicWorks } from '@/features/catalog/public-catalog-adapter';
import { usePreferences } from '../preferences';
import { useStoryAdvisor } from './use-story-advisor';
import { StoryAdvisorCard } from './story-advisor-card';

export function isStoryAdvisorRouteAllowed(pathname: string): boolean {
  if (!pathname) return false;

  // Disallowed: reader chapter routes e.g. /novels/slug/1 or /series/slug/2
  if (/^\/(?:novels|series)\/[^/]+\/\d+(?:\.\d+)?$/.test(pathname)) {
    return false;
  }

  // Disallowed: admin, author studio, auth, user profile/account
  if (
    pathname.startsWith('/admin') ||
    pathname.startsWith('/author') ||
    pathname.startsWith('/profile') ||
    pathname.startsWith('/member') ||
    ['/login', '/signup', '/login/reset'].includes(pathname)
  ) {
    return false;
  }

  return true;
}

export function StoryAdvisor() {
  const pathname = usePathname();
  const { discovery } = usePreferences();

  const isAllowed = isStoryAdvisorRouteAllowed(pathname);

  const [catalog, setCatalog] = useState<AdvisorNovel[]>([]);
  const [catalogRequested, setCatalogRequested] = useState(false);
  const [catalogStatus, setCatalogStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const allowNsfw = discovery.ratings.includes('erotica') || discovery.ratings.includes('pornographic');

  useEffect(() => {
    if (!catalogRequested) return;
    let active = true;
    setCatalogStatus('loading');
    async function loadCatalog() {
      const novels: AdvisorNovel[] = [];
      for (let page = 1; active; page++) {
        const { items, hasNext } = await searchPublicWorks({
          page, limit: 100, sort: 'popularity', contentMode: allowNsfw ? 'all' : 'safe',
        });
        novels.push(...items.map(publicWorkToAdvisorNovel));
        if (!hasNext || items.length === 0) break;
      }
      if (active) {
        setCatalog(novels);
        setCatalogStatus('ready');
      }
    }
    void loadCatalog().catch(() => { if (active) setCatalogStatus('failed'); });
    return () => { active = false; };
  }, [catalogRequested, allowNsfw]);

  // Eligibility from preferences
  const eligibility = useMemo(() => {
    return {
      allowNsfw: discovery.ratings.includes('erotica') || discovery.ratings.includes('pornographic'),
      excludedGenres: discovery.excludedGenres || [],
      excludedTags: discovery.excludedTags || [],
    };
  }, [discovery]);

  const {
    messages,
    chatId,
    chatHistory,
    restoreChat,
    filters,
    clearFilters,
    phase,
    draft,
    setDraft,
    contextKey,
    setContextKey,
    open,
    setOpen,
    send: sendMessage,
    stopGenerating,
    newChat,
    retry,
  } = useStoryAdvisor(catalog, 'public-api-v1', eligibility);

  const send = (prompt?: string) => {
    if (catalogStatus === 'ready') return sendMessage(prompt);
  };

  const [historyOpen, setHistoryOpen] = useState(false);

  const launcherRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Detect current novel page context
  useEffect(() => {
    const novelMatch = pathname.match(/^\/novels\/([^/]+)$/);
    if (novelMatch) {
      const slug = novelMatch[1];
      const match = catalog.find((n) => n.slug === slug);
      if (match) {
        setContextKey(match.key);
        return;
      }
    }
    // Clear contextKey if route changed away from novel page
    if (!pathname.startsWith('/novels/')) {
      setContextKey(null);
    }
  }, [pathname, catalog, setContextKey]);

  // Context novel record
  const contextNovel = useMemo(() => {
    if (!contextKey) return null;
    return catalog.find((n) => n.key === contextKey) || null;
  }, [catalog, contextKey]);

  // Escape key and focus restoration
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && open) {
        e.preventDefault();
        setOpen(false);
        launcherRef.current?.focus();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, setOpen]);

  // Focus textarea when panel opens
  useEffect(() => {
    if (open && !historyOpen) {
      textareaRef.current?.focus();
    }
  }, [open, historyOpen]);

  // Conditional auto-scroll to latest message
  useEffect(() => {
    if (open && transcriptEndRef.current) {
      transcriptEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, phase, open]);

  // If route is not allowed, do not render launcher
  if (!isAllowed) {
    return null;
  }

  const isGenerating = phase === 'finding' || phase === 'streaming';
  const historyEntries = chatHistory.filter(entry => entry.id !== chatId).map(entry => ({
    id: entry.id, updatedAt: entry.updatedAt, title: entry.state.messages.find(message => message.role === 'user')?.text || 'Untitled chat',
  }));
  if (messages.some(message => message.role === 'user')) historyEntries.unshift({
    id: chatId, updatedAt: messages[messages.length - 1]?.createdAt || Date.now(), title: messages.find(message => message.role === 'user')?.text || 'Untitled chat',
  });
  const retryMode = !draft.trim() && messages.some(message => message.role === 'user');
  function submit() {
    if (isGenerating) return;
    if (retryMode) retry();
    else void send();
  }

  return (
    <div className="story-advisor-widget">
      {/* Launcher Button */}
      <button
        ref={launcherRef}
        type="button"
        className="story-advisor-launcher"
        aria-label="Find a story"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls="story-advisor-panel"
        onClick={() => {
          setCatalogRequested(true);
          setOpen(!open);
        }}
      >
        <MessageCircle size={20} aria-hidden="true" />
        <span className="launcher-label">Find a story</span>
      </button>

      {/* Advisor Panel */}
      {open && (
        <>
          <div
            className="story-advisor-backdrop"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <div
            ref={panelRef}
            id="story-advisor-panel"
            role="dialog"
            aria-label="Story advisor"
            className="story-advisor-panel"
          >
            {/* Header */}
            <div className="advisor-header">
              <div className="advisor-title-group">
                <h3 className="advisor-title">Story advisor</h3>
                <span className="advisor-novel-count" role="status">
                  {catalogStatus === 'loading' ? 'Loading novels…' : catalogStatus === 'failed' ? 'Unable to load novels' : `${catalog.length} novels`}
                </span>
              </div>
              <div className="advisor-header-actions">
                <button type="button" className="icon-button advisor-action-btn" title="History" aria-label="History" aria-expanded={historyOpen} aria-controls="advisor-chat-history" onClick={() => setHistoryOpen(!historyOpen)}>
                  <History size={17}/>
                </button>
                <button
                  type="button"
                  className="icon-button advisor-action-btn"
                  title="New chat"
                  aria-label="New chat"
                  onClick={() => { newChat(); setHistoryOpen(false); }}
                >
                  <SquarePen size={16} />
                </button>
                <button
                  type="button"
                  className="icon-button advisor-action-btn"
                  title="Close advisor"
                  aria-label="Close advisor"
                  onClick={() => {
                    setOpen(false);
                    launcherRef.current?.focus();
                  }}
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Context Chip if on a novel page */}
            {!historyOpen && contextNovel && (
              <div className="advisor-context-bar">
                <span className="advisor-context-label">
                  About: <strong>{contextNovel.title}</strong>
                </span>
                <button
                  type="button"
                  className="advisor-context-clear"
                  aria-label="Remove context"
                  onClick={() => setContextKey(null)}
                >
                  <X size={14} />
                </button>
              </div>
            )}

            {!historyOpen && (filters.genres.length>0||filters.status||filters.author||filters.minChapters!==undefined||filters.maxChapters!==undefined||filters.tags.length>0||filters.keywords.length>0||filters.excludedGenres.length>0||filters.excludedTags.length>0) && <div className="advisor-active-filters" aria-label="Active filters">
              <span>Active filters:</span>
              {filters.genres.map(g=><span key={g}>{catalog.flatMap(b=>b.genres).find(x=>x.slug===g)?.name||g}</span>)}
              {filters.status&&<span>Status: {filters.status}</span>}
              {filters.author&&<span>Author: {filters.author}</span>}
              {filters.minChapters!==undefined&&<span>At least {filters.minChapters} chapters</span>}
              {filters.maxChapters!==undefined&&<span>At most {filters.maxChapters} chapters</span>}
              {filters.tags.map(t=><span key={t}>Tag: {catalog.flatMap(b=>b.tags).find(x=>x.id===t)?.name||t}</span>)}
              {filters.excludedGenres.map(g=><span key={'excluded-'+g}>Exclude genre: {g}</span>)}
              {filters.excludedTags.map(t=><span key={'excluded-'+t}>Exclude tag: {catalog.flatMap(b=>b.tags).find(x=>x.id===t)?.name||t}</span>)}
              {filters.keywords.map(k=><span key={k}>Keyword: {k}</span>)}
              <button type="button" className="advisor-chip" disabled={phase==='finding'||phase==='streaming'} onClick={clearFilters}>Clear filters</button>
            </div>}

            {/* Live announcements */}
            <div className="sr-only" role="status" aria-live="polite">
              {phase === 'finding'
                ? 'Finding stories'
                : phase === 'streaming'
                ? 'Recommendations ready'
                : phase === 'interrupted'
                ? 'Advisor interrupted'
                : ''}
            </div>

            {/* Messages Body */}
            <div className="advisor-body">
              {historyOpen ? (
                <section id="advisor-chat-history" className="advisor-chat-history" aria-label="Chat history">
                  <div className="advisor-history-heading"><h4>History</h4><button type="button" className="text-button" onClick={() => setHistoryOpen(false)}><ArrowLeft size={14}/>Back to chat</button></div>
                  {historyEntries.length ? <div className="advisor-history-list">{historyEntries.slice(0, 20).map(entry => <button type="button" key={entry.id} aria-current={entry.id === chatId ? 'true' : undefined} onClick={() => { restoreChat(entry.id); setHistoryOpen(false); }}>
                    <strong>{entry.title}</strong><span>{entry.id === chatId ? 'Current chat · ' : ''}{new Date(entry.updatedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>
                  </button>)}</div> : <p className="muted">No chat history yet.</p>}
                </section>
              ) : messages.length === 0 ? (
                <div className="advisor-empty-state">
                  <p className="advisor-greeting">What would you like to read?</p>
                  <div className="advisor-suggestions">
                    {contextNovel ? (
                      <>
                        <button
                          type="button"
                          className="advisor-chip"
                          onClick={() => send(`Find something similar to ${contextNovel.title}`)}
                        >
                          Find similar stories
                        </button>
                        <button
                          type="button"
                          className="advisor-chip"
                          onClick={() => send(`Tell me about ${contextNovel.title}`)}
                        >
                          Tell me about this story
                        </button>
                        <button
                          type="button"
                          className="advisor-chip"
                          onClick={() => send('Completed fantasy')}
                        >
                          Completed fantasy
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="advisor-chip"
                          onClick={() => send('Completed fantasy')}
                        >
                          Completed fantasy
                        </button>
                        <button
                          type="button"
                          className="advisor-chip"
                          onClick={() => send('Smart protagonist with a magic system')}
                        >
                          Smart protagonist
                        </button>
                        <button
                          type="button"
                          className="advisor-chip"
                          onClick={() => send('Help me choose a popular story')}
                        >
                          Help me choose
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ) : (
                <div className="advisor-transcript">
                  {messages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`advisor-message advisor-message-${msg.role}`}
                    >
                      {msg.role === 'user' ? (
                        <div className="advisor-user-bubble">{msg.text}</div>
                      ) : (
                        <div className="advisor-assistant-content">
                          {msg.records && msg.records.length > 0 && (
                            <div className="advisor-records-list">
                              {msg.records.map((rec, rIdx) => {
                                if (rec.type === 'message') {
                                  return (
                                    <p key={rIdx} className="advisor-record-text">
                                      {rec.text}
                                    </p>
                                  );
                                }
                                if (rec.type === 'recommendation') {
                                  return (
                                    <StoryAdvisorCard
                                      key={rec.bookKey}
                                      novel={rec.novel}
                                      reasons={rec.reasons}
                                      onNavigate={() => setOpen(false)}
                                    />
                                  );
                                }
                                if (rec.type === 'followup') {
                                  return (
                                    <p key={rIdx} className="advisor-record-followup">
                                      {rec.text}
                                    </p>
                                  );
                                }
                                return null;
                              })}
                            </div>
                          )}

                          {msg.interrupted && (
                            <div className={`advisor-notice ${msg.error?"error":"interrupted"}`}>
                              <span>{msg.error||"Reply interrupted."}</span>
                            </div>
                          )}


                        </div>
                      )}
                    </div>
                  ))}

                  {/* Status indicator while in progress */}
                  {phase === 'finding' && (
                    <div className="advisor-status finding">
                      <span className="advisor-pulse-dot" />
                      <span>Finding stories…</span>
                    </div>
                  )}
                  {phase === 'streaming' && (
                    <div className="advisor-status streaming">
                      <span className="advisor-pulse-dot" />
                      <span>Preparing recommendations…</span>
                    </div>
                  )}

                  <div ref={transcriptEndRef} />
                </div>
              )}
            </div>

            {/* Footer Form */}
            {!historyOpen && <form
              className="advisor-footer"
              onSubmit={(e) => {
                e.preventDefault();
                submit();
              }}
            >
              <textarea
                ref={textareaRef}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    submit();
                  }
                }}
                placeholder="Tell me what you like…"
                maxLength={2000}
                rows={1}
                className="advisor-input"
              />
              {isGenerating ? (
                <button
                  type="button"
                  className="button secondary advisor-stop-btn"
                  title="Stop generating"
                  aria-label="Stop generating"
                  onClick={stopGenerating}
                >
                  <Square size={16} />
                  <span>Stop</span>
                </button>
              ) : (
                <button
                  type="submit"
                  className="button primary advisor-send-btn"
                  title={retryMode ? "Retry" : "Send"}
                  aria-label={retryMode ? "Retry" : "Send"}
              disabled={catalogStatus !== 'ready' || (!draft.trim() && !retryMode)}
                >
                  {retryMode ? <RotateCcw size={16} /> : <Send size={16} />}
                </button>
              )}
            </form>}
          </div>
        </>
      )}
    </div>
  );
}
