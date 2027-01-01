"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import * as Dialog from "@radix-ui/react-dialog";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, MoreHorizontal, Search, X } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { api } from "@/lib/api";
import {
    EnrichJobsResponse, QueueWord, STATUS_LABEL, WORD_VIEWS, WordEdit, WordQueueResponse, WordView,
    editFromWord, editPatch, enrichSplit,
} from "./wordQueue";

const PAGE_SIZE = 50;
const TOAST_MS = 6000;
export const ENRICH_POLL_MS = 3000;

interface Toast { id: number; message: string; tone?: "ok" | "error"; undo?: () => void }

function useDebounced<T>(value: T, ms: number): T {
    const [v, setV] = useState(value);
    useEffect(() => {
        const id = setTimeout(() => setV(value), ms);
        return () => clearTimeout(id);
    }, [value, ms]);
    return v;
}

/** Admin: every word that needs work, with the poems it appears in. */
export function AdminWords() {
    const qc = useQueryClient();
    const [view, setView] = useState<WordView>("needs_meaning");
    const [query, setQuery] = useState("");
    const q = useDebounced(query.trim(), 250);
    const [page, setPage] = useState(1);
    const [selected, setSelected] = useState<Set<number>>(new Set());
    const [selectMode, setSelectMode] = useState(false);
    const [editing, setEditing] = useState<number | null>(null);
    const [sheetWord, setSheetWord] = useState<QueueWord | null>(null);
    const [enrichConfirm, setEnrichConfirm] = useState(false);
    const [toast, setToast] = useState<Toast | null>(null);
    const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => { setPage(1); setSelected(new Set()); setEditing(null); setEnrichConfirm(false); }, [view, q]);
    useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

    const showToast = useCallback((t: Omit<Toast, "id">) => {
        if (toastTimer.current) clearTimeout(toastTimer.current);
        const id = Date.now();
        setToast({ ...t, id });
        toastTimer.current = setTimeout(() => setToast((c) => (c?.id === id ? null : c)), TOAST_MS);
    }, []);

    const { data, isLoading, error } = useQuery({
        queryKey: ["admin", "words", "queue", view, q, page],
        queryFn: () => {
            const p = new URLSearchParams({ view, page: String(page), page_size: String(PAGE_SIZE) });
            if (q) p.set("q", q);
            return api.get<WordQueueResponse>(`/api/admin/words/queue?${p.toString()}`);
        },
    });
    const jobs = useQuery({
        queryKey: ["admin", "words", "enrich-jobs"],
        queryFn: () => api.get<EnrichJobsResponse>("/api/admin/word-enrich-jobs?active=true"),
        refetchInterval: (query) => (query.state.data?.active ? ENRICH_POLL_MS : false),
    });

    // When AI fills finish, the queue counts and meanings change.
    const doneSig = (jobs.data?.jobs ?? []).map((j) => `${j.id}:${j.counts.done}:${j.counts.failed}`).join("|");
    const lastSig = useRef(doneSig);
    useEffect(() => {
        if (lastSig.current !== doneSig) {
            lastSig.current = doneSig;
            qc.invalidateQueries({ queryKey: ["admin", "words", "queue"] });
        }
    }, [doneSig, qc]);

    const items = data?.items ?? [];
    const counts = data?.counts;
    const refresh = () => qc.invalidateQueries({ queryKey: ["admin", "words"] });

    // ---------------- mutations
    const saveMut = useMutation({
        mutationFn: async ({ word, patch, approve }: { word: QueueWord; patch: Record<string, string | null>; approve: boolean }) => {
            if (Object.keys(patch).length) await api.patch(`/api/admin/words/${word.id}`, patch);
            if (approve) await api.post(`/api/admin/words/${word.id}/approve`, {});
            return { word, approve };
        },
        onSuccess: ({ word, approve }) => {
            setEditing(null);
            refresh();
            showToast({ message: `${approve ? "Saved and approved" : "Saved"}: ${word.devnagri}` });
        },
        onError: (e: Error) => showToast({ message: e.message, tone: "error" }),
    });

    const stateMut = useMutation({
        mutationFn: ({ word, action }: { word: QueueWord; action: "approve" | "ignore" | "unignore"; undoable: boolean }) =>
            action === "approve"
                ? api.post(`/api/admin/words/${word.id}/approve`, {})
                : api.post(`/api/admin/words/${word.id}/${action}`, {}),
        onSuccess: (_d, { word, action, undoable }) => {
            refresh();
            const label = action === "approve" ? "Approved" : action === "ignore" ? "Marked as not a word" : "Restored";
            showToast({
                message: `${label}: ${word.devnagri}`,
                undo: undoable && action !== "approve"
                    ? () => stateMut.mutate({ word, action: action === "ignore" ? "unignore" : "ignore", undoable: false })
                    : undefined,
            });
        },
        onError: (e: Error) => showToast({ message: e.message, tone: "error" }),
    });

    const bulkMut = useMutation({
        mutationFn: ({ ids, action }: { ids: number[]; action: "approve" | "ignore" | "unignore" }) =>
            api.post<{ ok: number; failed: number }>("/api/admin/words/bulk", { action, word_ids: ids }),
        onSuccess: (res, { action }) => {
            setSelected(new Set());
            refresh();
            const label = action === "approve" ? "Approved" : action === "ignore" ? "Marked as not a word" : "Restored";
            showToast({ message: `${label}: ${res.ok} ${res.ok === 1 ? "word" : "words"}${res.failed ? ` · ${res.failed} failed` : ""}` });
        },
        onError: (e: Error) => showToast({ message: e.message, tone: "error" }),
    });

    const enrichMut = useMutation({
        mutationFn: (ids: number[]) =>
            api.post<{ job: { id: number; total: number }; skipped: { word_id: number; reason: string }[] }>(
                "/api/admin/word-enrich-jobs", { word_ids: ids }),
        onSuccess: (res) => {
            setSelected(new Set());
            setEnrichConfirm(false);
            qc.invalidateQueries({ queryKey: ["admin", "words", "enrich-jobs"] });
            showToast({
                message: `AI fill scheduled for ${res.job.total} ${res.job.total === 1 ? "word" : "words"}`
                    + (res.skipped.length ? ` · ${res.skipped.length} skipped (${res.skipped[0].reason})` : ""),
            });
        },
        onError: (e: Error) => { setEnrichConfirm(false); showToast({ message: e.message, tone: "error" }); },
    });

    // ---------------- selection
    const toggle = (id: number) => setSelected((s) => {
        const n = new Set(s);
        if (n.has(id)) n.delete(id); else n.add(id);
        return n;
    });
    const allSelected = items.length > 0 && items.every((w) => selected.has(w.id));
    const toggleAll = () => setSelected(allSelected ? new Set() : new Set(items.map((w) => w.id)));
    const selectedIds = useMemo(() => items.filter((w) => selected.has(w.id)).map((w) => w.id), [items, selected]);
    const showChecks = selectMode || selectedIds.length > 0;
    const split = enrichSplit(selectedIds.length);
    const activeJobs = (jobs.data?.jobs ?? []).filter((j) => j.status === "queued" || j.status === "running");

    const runSheet = (fn: () => void) => { setSheetWord(null); fn(); };

    return (
        <main className="min-h-screen flex flex-col bg-background">
            <Navbar />
            <section className="flex-1 max-w-6xl mx-auto w-full px-4 py-8 sm:py-10 pb-28 font-english">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-baseline gap-3">
                        <h1 className="text-2xl font-bold text-foreground">Words</h1>
                        {counts && (
                            <span className="text-sm text-foreground/50" data-testid="words-summary">
                                {counts.needs_meaning.toLocaleString("en-IN")} need a meaning · {counts.all.toLocaleString("en-IN")} total
                            </span>
                        )}
                    </div>
                    <div className="flex items-center gap-2">
                        <label className="relative block w-full sm:w-72">
                            <span className="sr-only">Search words</span>
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-foreground/40" />
                            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)}
                                placeholder="Search word, root, meaning"
                                className="w-full pl-9 pr-3 py-2 rounded-lg border border-gold/20 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-maroon/20" />
                        </label>
                        <button type="button" onClick={() => { setSelectMode((m) => !m); setSelected(new Set()); }}
                            className="sm:hidden shrink-0 min-h-10 px-3 rounded-lg border border-gold/20 text-sm text-foreground/70">
                            {selectMode ? "Done" : "Select"}
                        </button>
                    </div>
                </div>

                <nav aria-label="Admin sections" className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-foreground/50">
                    <Link href="/admin" className="hover:text-maroon">Submissions</Link>
                    <Link href="/admin/analytics" className="hover:text-maroon">Analytics</Link>
                    <span className="text-maroon font-semibold">Words</span>
                    <Link href="/admin/suggestions" className="hover:text-maroon">Suggestions</Link>
                    <Link href="/admin/tags" className="hover:text-maroon">Tags &amp; categories</Link>
                </nav>

                {activeJobs.length > 0 && (
                    <div role="status" data-testid="enrich-progress" className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                        {activeJobs.map((j) => {
                            const finished = j.counts.done + j.counts.failed;
                            const running = j.batches.find((b) => b.status === "running");
                            return (
                                <div key={j.id} className="flex flex-wrap items-center justify-between gap-2">
                                    <span>
                                        AI fill: {finished} of {j.total} words done
                                        {running ? ` · batch ${running.batch_no} of ${j.batches.length} running` : ` · ${j.batches.length} batches queued`}
                                        {j.counts.failed ? ` · ${j.counts.failed} failed` : ""}
                                    </span>
                                    {j.counts.queued > 0 && (
                                        <button type="button" className="text-red-700 hover:underline"
                                            onClick={() => api.post(`/api/admin/word-enrich-jobs/${j.id}/cancel`, {})
                                                .then(() => qc.invalidateQueries({ queryKey: ["admin", "words", "enrich-jobs"] }))
                                                .catch((e: Error) => showToast({ message: e.message, tone: "error" }))}>
                                            Cancel queued
                                        </button>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}

                <div role="tablist" aria-label="Word views"
                    className="mt-5 -mx-4 px-4 sm:mx-0 sm:px-0 flex gap-2 sm:gap-6 overflow-x-auto no-scrollbar sm:border-b border-gold/15">
                    {WORD_VIEWS.map((v) => {
                        const active = view === v.id;
                        const n = counts?.[v.id];
                        return (
                            <button key={v.id} role="tab" aria-selected={active} onClick={() => setView(v.id)}
                                className={`shrink-0 text-sm transition-colors rounded-full px-3 py-1.5 sm:rounded-none sm:px-0 sm:py-2 sm:border-b-2 ${active
                                    ? "bg-maroon text-white font-semibold sm:bg-transparent sm:text-maroon sm:border-maroon"
                                    : "border border-gold/20 bg-white text-foreground/60 hover:text-maroon sm:border-0 sm:border-b-2 sm:border-transparent sm:bg-transparent"}`}>
                                {v.label}{n ? ` ${n.toLocaleString("en-IN")}` : ""}
                            </button>
                        );
                    })}
                </div>

                {isLoading ? (
                    <div className="py-20 flex justify-center"><Loader2 className="w-6 h-6 text-maroon animate-spin" /></div>
                ) : error ? (
                    <p role="alert" className="py-10 text-center text-sm text-red-700">Couldn't load words: {(error as Error).message}</p>
                ) : items.length === 0 ? (
                    <p className="py-16 text-center text-sm text-foreground/50">{q ? "Nothing matches your search." : "No words here."}</p>
                ) : (
                    <div className="mt-2" role="table" aria-label={`${view} words`}>
                        <div role="row" className="hidden sm:flex items-center gap-3 px-2 py-2 text-[11px] font-semibold uppercase tracking-wide text-foreground/45 border-b border-gold/15">
                            <span className="w-5"><input type="checkbox" aria-label="Select all" checked={allSelected} onChange={toggleAll} className="accent-maroon" /></span>
                            <span role="columnheader" className="w-40">Word</span>
                            <span role="columnheader" className="flex-1">Meaning (EN · MR)</span>
                            <span role="columnheader" className="w-28">Root</span>
                            <span role="columnheader" className="w-44">In poems</span>
                            <span className="w-32" />
                        </div>
                        {items.map((w) => (
                            <WordRow key={w.id} word={w} checked={selected.has(w.id)} showChecks={showChecks}
                                editing={editing === w.id}
                                onToggle={() => toggle(w.id)}
                                onEdit={() => setEditing(editing === w.id ? null : w.id)}
                                onMore={() => setSheetWord(w)}
                                onAiFill={() => enrichMut.mutate([w.id])}
                                onSave={(patch, approve) => saveMut.mutate({ word: w, patch, approve })}
                                saving={saveMut.isPending && saveMut.variables?.word.id === w.id}
                                onCancel={() => setEditing(null)} />
                        ))}
                        {data && data.total > PAGE_SIZE && (
                            <div className="flex items-center justify-center gap-4 py-4 text-sm text-foreground/60">
                                <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="hover:text-maroon disabled:opacity-40">← Previous</button>
                                <span data-testid="words-page">Page {page} of {Math.ceil(data.total / PAGE_SIZE)}</span>
                                <button type="button" disabled={page * PAGE_SIZE >= data.total} onClick={() => setPage((p) => p + 1)} className="hover:text-maroon disabled:opacity-40">Next →</button>
                            </div>
                        )}
                    </div>
                )}
            </section>

            {/* Row action sheet: bottom sheet on phones, small dialog on desktop */}
            <Dialog.Root open={!!sheetWord} onOpenChange={(o) => { if (!o) setSheetWord(null); }}>
                <Dialog.Portal>
                    <Dialog.Overlay className="fixed inset-0 z-50 bg-black/30" />
                    <Dialog.Content aria-describedby={undefined}
                        className="fixed z-50 inset-x-0 bottom-0 rounded-t-2xl bg-white p-2 pb-6 shadow-xl sm:inset-auto sm:left-1/2 sm:top-1/2 sm:w-80 sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-xl sm:pb-2 font-english">
                        {sheetWord && (
                            <>
                                <Dialog.Title className="px-3 pt-2 pb-1 text-base font-semibold font-marathi">{sheetWord.devnagri}</Dialog.Title>
                                <p className="px-3 pb-2 text-xs text-foreground/50">
                                    {sheetWord.inscript ? `${sheetWord.inscript} · ` : ""}in {sheetWord.poem_count} {sheetWord.poem_count === 1 ? "poem" : "poems"}
                                </p>
                                <div className="flex flex-col">
                                    {sheetWord.status !== "ignored" && (
                                        <SheetButton strong onClick={() => runSheet(() => enrichMut.mutate([sheetWord.id]))}>Fill meaning with AI</SheetButton>
                                    )}
                                    <SheetButton onClick={() => runSheet(() => setEditing(sheetWord.id))}>Edit meanings</SheetButton>
                                    {sheetWord.status !== "approved" && (
                                        <SheetButton onClick={() => runSheet(() => stateMut.mutate({ word: sheetWord, action: "approve", undoable: false }))}>Approve</SheetButton>
                                    )}
                                    {sheetWord.status === "ignored" ? (
                                        <SheetButton onClick={() => runSheet(() => stateMut.mutate({ word: sheetWord, action: "unignore", undoable: true }))}>Restore as a word</SheetButton>
                                    ) : (
                                        <SheetButton danger onClick={() => runSheet(() => stateMut.mutate({ word: sheetWord, action: "ignore", undoable: true }))}>Mark as not a word</SheetButton>
                                    )}
                                    <Dialog.Close asChild>
                                        <button type="button" className="mt-1 min-h-11 rounded-lg text-sm text-foreground/60 hover:bg-gold/10 sm:hidden">Cancel</button>
                                    </Dialog.Close>
                                </div>
                            </>
                        )}
                    </Dialog.Content>
                </Dialog.Portal>
            </Dialog.Root>

            {/* Bulk bar */}
            {selectedIds.length > 0 && (
                <div className="fixed inset-x-0 bottom-0 z-40 px-3 pb-3 sm:pb-5" role="region" aria-label="Bulk actions">
                    <div className="relative mx-auto max-w-5xl">
                        {enrichConfirm && (
                            <div role="dialog" aria-label="Confirm AI fill"
                                className="absolute bottom-full mb-2 left-0 sm:left-24 w-full sm:w-96 rounded-xl border border-gold/20 bg-white p-4 shadow-lg font-english">
                                <p className="text-sm font-bold text-foreground">Fill meanings with AI for {selectedIds.length} {selectedIds.length === 1 ? "word" : "words"}?</p>
                                <p className="mt-2 text-xs text-foreground/75" data-testid="enrich-split">
                                    {split.length === 1
                                        ? `Runs as 1 batch of ${split[0]}.`
                                        : `Runs in ${split.length} batches of up to 20: ${split.map((n, i) => `batch ${i + 1} = ${n}`).join(", ")}.`}
                                </p>
                                <p className="mt-1 text-xs text-foreground/50">Checks the dictionary first, then asks the AI. Words the AI can't fill stay as they are.</p>
                                <div className="mt-3 flex items-center gap-3">
                                    <button type="button" onClick={() => enrichMut.mutate(selectedIds)} disabled={enrichMut.isPending}
                                        className="inline-flex items-center gap-1.5 min-h-10 px-4 rounded-lg bg-maroon text-white text-sm font-semibold disabled:opacity-50">
                                        {enrichMut.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
                                        Schedule AI fill
                                    </button>
                                    <button type="button" onClick={() => setEnrichConfirm(false)} className="text-sm text-foreground/60">Cancel</button>
                                </div>
                            </div>
                        )}
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-[#2B2A27] px-4 py-3 text-sm text-white font-english shadow-lg">
                            <span className="font-semibold">{selectedIds.length} selected</span>
                            {view !== "ignored" && (
                                <button type="button" onClick={() => setEnrichConfirm((b) => !b)} className="min-h-9 px-3 rounded-lg bg-maroon font-semibold">
                                    Fill meanings with AI
                                </button>
                            )}
                            <button type="button" disabled={bulkMut.isPending} onClick={() => bulkMut.mutate({ ids: selectedIds, action: "approve" })}
                                className="text-white/85 hover:text-white disabled:opacity-50">Approve</button>
                            {view === "ignored" ? (
                                <button type="button" disabled={bulkMut.isPending} onClick={() => bulkMut.mutate({ ids: selectedIds, action: "unignore" })}
                                    className="text-white/85 hover:text-white disabled:opacity-50">Restore as words</button>
                            ) : (
                                <button type="button" disabled={bulkMut.isPending} onClick={() => bulkMut.mutate({ ids: selectedIds, action: "ignore" })}
                                    className="text-red-300 hover:text-red-200 disabled:opacity-50">Mark as not a word</button>
                            )}
                            <button type="button" onClick={() => { setSelected(new Set()); setEnrichConfirm(false); }} className="ml-auto text-white/60 hover:text-white">Clear</button>
                        </div>
                    </div>
                </div>
            )}

            {toast && (
                <div role="status" aria-live="polite"
                    className={`fixed left-1/2 -translate-x-1/2 z-50 w-[calc(100%-1.5rem)] max-w-md rounded-xl px-4 py-3 text-sm font-english shadow-lg flex items-center gap-3 ${selectedIds.length ? "bottom-24" : "bottom-5"} ${toast.tone === "error" ? "bg-red-700 text-white" : "bg-[#2B2A27] text-white"}`}>
                    <span className="flex-1 min-w-0">{toast.message}</span>
                    {toast.undo && (
                        <button type="button" onClick={() => { const u = toast.undo; setToast(null); u?.(); }} className="font-semibold text-amber-200 hover:underline">Undo</button>
                    )}
                    <button type="button" aria-label="Dismiss" onClick={() => setToast(null)} className="text-white/60 hover:text-white"><X className="w-4 h-4" /></button>
                </div>
            )}
            <Footer />
        </main>
    );
}

interface RowProps {
    word: QueueWord;
    checked: boolean;
    showChecks: boolean;
    editing: boolean;
    saving: boolean;
    onToggle: () => void;
    onEdit: () => void;
    onMore: () => void;
    onAiFill: () => void;
    onSave: (patch: Record<string, string | null>, approve: boolean) => void;
    onCancel: () => void;
}

function WordRow({ word, checked, showChecks, editing, saving, onToggle, onEdit, onMore, onAiFill, onSave, onCancel }: RowProps) {
    const en = (word.definition_en ?? "").trim();
    const mr = (word.definition_mr ?? "").trim();
    return (
        <div className="border-b border-gold/10" data-testid="word-row">
            <div role="row" className={`flex items-start sm:items-center gap-3 px-2 py-2.5 ${checked ? "bg-maroon/[0.04]" : ""}`}>
                <span className={`w-5 pt-1 sm:pt-0 ${showChecks ? "" : "hidden sm:block"}`}>
                    <input type="checkbox" aria-label={`Select ${word.devnagri}`} checked={checked} onChange={onToggle} className="accent-maroon w-4 h-4" />
                </span>
                <div role="cell" className="min-w-0 flex-1 sm:flex-none sm:w-40">
                    <div className="font-marathi text-[15px] font-bold text-foreground truncate">{word.devnagri}</div>
                    <div className="text-xs text-foreground/50 truncate">
                        {word.inscript || "—"}
                        {word.status !== "tokenized" && <span className="ml-1.5 text-foreground/40">· {STATUS_LABEL[word.status]}</span>}
                    </div>
                    {/* phone: meaning + poems under the word */}
                    <div className="sm:hidden text-xs mt-0.5 truncate">
                        {en || mr ? <span className="text-foreground/70">{en || mr}</span> : <span className="text-red-700">No meaning yet</span>}
                        <span className="text-foreground/50"> · {word.poem_count} {word.poem_count === 1 ? "poem" : "poems"}</span>
                    </div>
                </div>
                <div role="cell" className="hidden sm:block flex-1 min-w-0 text-sm">
                    {en || mr ? (
                        <>
                            <div className="truncate text-foreground">{en || <span className="text-foreground/40">(EN missing)</span>}</div>
                            <div className="truncate text-xs text-foreground/60 font-marathi">{mr || <span className="font-english text-foreground/40">(MR missing)</span>}</div>
                        </>
                    ) : (
                        <span className="text-red-700">No meaning yet</span>
                    )}
                </div>
                <div role="cell" className="hidden sm:block w-28 truncate text-sm text-foreground/70 font-marathi">{word.root_word || "—"}</div>
                <div role="cell" className="hidden sm:block w-44 min-w-0 text-xs">
                    {word.poem_count ? (
                        <>
                            <span className="text-[#2F6DB5] font-semibold">{word.poem_count} {word.poem_count === 1 ? "poem" : "poems"}</span>
                            <span className="block truncate text-foreground/50 font-marathi">
                                {word.poems.map((p, i) => (
                                    <React.Fragment key={p.id}>
                                        {i > 0 && ", "}
                                        <Link href={`/admin/submissions/${p.id}`} className="hover:text-maroon hover:underline">{p.title}</Link>
                                    </React.Fragment>
                                ))}
                            </span>
                        </>
                    ) : <span className="text-foreground/40">Not in any poem</span>}
                </div>
                <div className="flex items-center justify-end gap-1 sm:w-32">
                    {word.status !== "ignored" && (
                        <button type="button" onClick={onAiFill} className="hidden sm:inline px-2 py-1 rounded text-sm font-semibold text-maroon hover:bg-maroon/5">AI fill</button>
                    )}
                    <button type="button" onClick={onEdit} className="hidden sm:inline px-2 py-1 rounded text-sm text-foreground/70 hover:bg-gold/10">{editing ? "Close" : "Edit"}</button>
                    <button type="button" aria-label={`More actions for ${word.devnagri}`} onClick={onMore}
                        className="w-10 h-10 sm:w-8 sm:h-8 inline-flex items-center justify-center rounded-lg text-foreground/50 hover:bg-gold/10">
                        <MoreHorizontal className="w-5 h-5" />
                    </button>
                </div>
            </div>
            {editing && <WordEditor word={word} saving={saving} onSave={onSave} onCancel={onCancel} />}
        </div>
    );
}

const FIELDS: { key: keyof WordEdit; label: string; wide?: boolean; marathi?: boolean }[] = [
    { key: "definition_en", label: "English meaning", wide: true },
    { key: "definition_mr", label: "Marathi meaning", wide: true, marathi: true },
    { key: "root_word", label: "Root word", marathi: true },
    { key: "gender", label: "Gender (m / f / n)" },
    { key: "pronunciation", label: "Pronunciation" },
    { key: "inscript", label: "Roman spelling" },
];

function WordEditor({ word, saving, onSave, onCancel }: { word: QueueWord; saving: boolean;
    onSave: (patch: Record<string, string | null>, approve: boolean) => void; onCancel: () => void }) {
    const initial = useMemo(() => editFromWord(word), [word]);
    const [form, setForm] = useState<WordEdit>(initial);
    const patch = editPatch(initial, form);
    return (
        <form data-testid="word-editor" className="mx-2 mb-3 rounded-lg border border-gold/20 bg-white p-3"
            onSubmit={(e) => { e.preventDefault(); onSave(patch, false); }}>
            <p className="text-sm font-semibold text-foreground">
                Edit · <span className="font-marathi">{word.devnagri}</span>
                <span className="font-normal text-foreground/50"> · in {word.poem_count} {word.poem_count === 1 ? "poem" : "poems"}</span>
            </p>
            <div className="mt-2 grid grid-cols-1 sm:grid-cols-4 gap-3">
                {FIELDS.map((f) => (
                    <label key={f.key} className={`block text-[11px] text-foreground/50 ${f.wide ? "sm:col-span-2" : ""}`}>
                        {f.label}
                        <input value={form[f.key]} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                            className={`mt-1 w-full rounded-md border border-gold/20 bg-[#FDFCF7] px-2 py-1.5 text-sm text-foreground ${f.marathi ? "font-marathi" : ""}`} />
                    </label>
                ))}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-3">
                <button type="button" disabled={saving} onClick={() => onSave(patch, true)}
                    className="inline-flex items-center gap-1.5 min-h-9 px-3 rounded-lg bg-maroon text-white text-sm font-semibold disabled:opacity-50">
                    {saving && <Loader2 className="w-4 h-4 animate-spin" />}Save &amp; approve
                </button>
                <button type="submit" disabled={saving || Object.keys(patch).length === 0}
                    className="min-h-9 px-3 rounded-lg border border-gold/20 text-sm disabled:opacity-40">Save</button>
                <button type="button" onClick={onCancel} className="text-sm text-foreground/60">Cancel</button>
            </div>
        </form>
    );
}

function SheetButton({ children, onClick, danger, strong }: { children: React.ReactNode; onClick: () => void; danger?: boolean; strong?: boolean }) {
    return (
        <button type="button" onClick={onClick}
            className={`min-h-11 sm:min-h-9 px-3 text-left rounded-lg text-sm hover:bg-gold/10 ${danger ? "text-red-700" : strong ? "text-maroon font-semibold" : "text-foreground"}`}>
            {children}
        </button>
    );
}
