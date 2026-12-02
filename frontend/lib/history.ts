"use client";
import { useEffect, useState } from "react";
import { accountStorageKey, readAccount, useLocalAccount } from "./local-account";
import { apiRequest } from "@/shared/api/client";
import { validCover } from "@/components/author/author-store";
import type { Medium } from "./public-data";
export type ReadingProgress = {
    key: string;
    slug: string;
    medium: Medium;
    title: string;
    image: string;
    chapter: number;
    chapterTitle: string;
    percent: number;
    updated: number;
    workId?: string;
    chapterId?: string;
};
const historyKey = "chikari-reading-history";
export type ReadingHistorySnapshot = { storageKey: string; entries: ReadingProgress[] };
const chapterKey = (entry: ReadingProgress) => `${entry.key}:${entry.chapter}`;
function readHistoryStored(): ReadingProgress[] {
        const value: unknown = JSON.parse(localStorage.getItem(accountStorageKey(historyKey)) || "[]");
        if (!Array.isArray(value))
            throw new Error("Invalid reading history");
        return value.filter((v): v is ReadingProgress => v && typeof v.key === "string" && typeof v.slug === "string" && ["comic", "novel"].includes(v.medium) && typeof v.title === "string" && typeof v.image === "string" && validCover(v.image) && typeof v.chapterTitle === "string" && Number.isFinite(v.chapter) && Number.isFinite(v.percent) && v.percent >= 0 && v.percent <= 100 && Number.isFinite(v.updated));
}
export function readHistory(): ReadingProgress[] {
    try { return readHistoryStored(); }
    catch {
        return [];
    }
}
export function saveProgress(progress: ReadingProgress, userId: string | null = readAccount()?.id ?? null) {
    if (userId !== (readAccount()?.id ?? null)) return false;
    if (userId && progress.workId && progress.chapterId) {
        void apiRequest(`/me/history/${encodeURIComponent(progress.workId)}`, {
            method: "PUT",
            skipAuthRefresh: true,
            keepalive: true,
            body: { chapterId: progress.chapterId, percent: progress.percent, eventId: crypto.randomUUID() },
        }).catch(() => { /* Local progress remains available when the device is offline. */ });
    }
    try {
        const previous = readHistoryStored();
        const existing = previous.find(p => chapterKey(p) === chapterKey(progress));
        const next = { ...progress, percent: Math.max(existing?.percent || 0, progress.percent) };
        localStorage.setItem(accountStorageKey(historyKey), JSON.stringify([next, ...previous.filter(p => chapterKey(p) !== chapterKey(progress))]));
        window.dispatchEvent(new Event("chikari-history"));
        if (progress.percent >= 100) {
            const key = accountStorageKey("chikari-read:" + progress.key);
            const value: unknown = JSON.parse(localStorage.getItem(key) || "[]");
            const ids = Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
            if (!ids.includes(String(progress.chapter))) localStorage.setItem(key, JSON.stringify([...ids, String(progress.chapter)]));
            window.dispatchEvent(new Event("chikari-read"));
        }
        return true;
    }
    catch { return false; /* Reading remains usable when storage is unavailable. */ }
}
export function restoreReadingHistory(snapshot: ReadingHistorySnapshot): boolean {
    if (snapshot.storageKey !== accountStorageKey(historyKey)) return false;
    try {
        const current = readHistoryStored(), keys = new Set(current.map(chapterKey));
        const restored = snapshot.entries.filter(p => { const key = chapterKey(p); if (keys.has(key)) return false; keys.add(key); return true; });
        const next = [...current, ...restored].sort((a, b) => b.updated - a.updated);
        localStorage.setItem(snapshot.storageKey, JSON.stringify(next));
        window.dispatchEvent(new Event("chikari-history"));
        return true;
    } catch { return false; }
}
export function useReadingHistory() {
    const [history, setHistory] = useState<ReadingProgress[]>([]);
    useEffect(() => {
        const update = () => setHistory(readHistory());
        update();
        window.addEventListener("storage", update);
        window.addEventListener("chikari-history", update);
        window.addEventListener("chikari-account", update);
        return () => { window.removeEventListener("storage", update); window.removeEventListener("chikari-history", update);
            window.removeEventListener("chikari-account", update); };
    }, []);
    function clear(key?: string, chapter?: number) {
        try {
            const snapshot: ReadingHistorySnapshot = { storageKey: accountStorageKey(historyKey), entries: readHistoryStored() };
            const next = key ? snapshot.entries.filter(p => p.key !== key || (chapter !== undefined && p.chapter !== chapter)) : [];
            localStorage.setItem(snapshot.storageKey, JSON.stringify(next));
            setHistory(next);
            window.dispatchEvent(new Event("chikari-history"));
            return snapshot;
        }
        catch { return null; }
    }
    return { history, clear };
}
export function useSavedIds(baseKey: string) {
    useLocalAccount();
    const storageKey = typeof window !== "undefined" ? accountStorageKey(baseKey) : baseKey;
    const [ids, setIds] = useState<string[]>([]);
    useEffect(() => {
        const update = () => { try {
            const value: unknown = JSON.parse(localStorage.getItem(storageKey) || "[]");
            setIds(Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : []);
        } catch { /* Optional persistence. */ } };
        setIds([]);
        update();
        window.addEventListener("chikari-read", update);
        window.addEventListener("storage", update);
        return () => { window.removeEventListener("chikari-read", update); window.removeEventListener("storage", update); };
    }, [storageKey]);
    function toggle(id: string) { replace(ids.includes(id) ? ids.filter(v => v !== id) : [...ids, id]); }
    function replace(next: string[]) { setIds(next); try {
        localStorage.setItem(storageKey, JSON.stringify(next));
        window.dispatchEvent(new Event("chikari-read"));
    }
    catch { /* Keep session state. */ } }
    return { ids, toggle, replace };
}
