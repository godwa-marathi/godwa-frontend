"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, MoreHorizontal, Search, X } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { api } from "@/lib/api";
import { useLanguage } from "@/lib/LanguageContext";
import { formatApiDateTime, formatTimeAgo } from "@/lib/formatDate";
import type { QuickApproveResult } from "@/components/admin/QuickApproveButton";
import { ScheduledApprovals } from "./ScheduledApprovals";
import {
    BulkResult, INVERSE, QUEUE_VIEWS, QueueItem, QueueResponse, QueueView, StateAction,
    batchSplit, poemTitle,
} from "./adminQueue";

const PAGE_SIZE = 100;
const TOAST_MS = 6000;
const CONFIRM_MS = 4000;

interface Toast {
    id: number;
    message: string;
    undo?: () => void;
    action?: { label: string; run: () => void };
    tone?: "ok" | "error";
}

const ACTION_DONE: Record<StateAction, string> = {
    archive: "Archived", unarchive: "Moved back to the queue", delete: "Moved to Trash", restore: "Restored",
};

function useDebounced<T>(value: T, ms: number): T {
    const [v, setV] = useState(value);
    useEffect(() => {
        const id = setTimeout(() => setV(value), ms);
        return () => clearTimeout(id);
    }, [value, ms]);
    return v;
}

/** Which row/bulk actions make sense in each view. */
function actionsFor(view: QueueView) {
    return {
        approve: view === "pending" || view === "tokenized" || view === "archived",
        archive: view === "pending" || view === "tokenized",
        unarchive: view === "archived",
        delete: view !== "trash" && view !== "scheduled",
        restore: view === "trash",
    };
}

export function AdminSubmissions() {
    const router = useRouter();
    const qc = useQueryClient();
    const { language } = useLanguage();
    const roman = language === "roman";

    const [view, setView] = useState<QueueView>("pending");
    const [query, setQuery] = useState("");
    const q = useDebounced(query.trim(), 250);
    const [selected, setSelected] = useState<Set<number>>(new Set());
    const [selectMode, setSelectMode] = useState(false); // phones: checkboxes only after "Select"
    const [confirmId, setConfirmId] = useState<number | null>(null);
    const [bulkConfirm, setBulkConfirm] = useState(false);
    const [sheetItem, setSheetItem] = useState<QueueItem | null>(null);
    const [toast, setToast] = useState<Toast | null>(null);
    const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const confirmTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

    const queueKey = ["admin", "queue", view, q] as const;
    const { data, isLoading, error } = useQuery({
        queryKey: queueKey,
        queryFn: () => {
            const p = new URLSearchParams({ view, page_size: String(PAGE_SIZE) });
            if (q) p.set("q", q);
            return api.get<QueueResponse>(`/api/admin/queue?${p.toString()}`);
        },
    });
    const items = data?.items ?? [];
    const counts = data?.counts;
    const allowed = actionsFor(view);

    const showToast = useCallback((t: Omit<Toast, "id">) => {
        if (toastTimer.current) clearTimeout(toastTimer.current);
        const id = Date.now();
        setToast({ ...t, id });
        toastTimer.current = setTimeout(() => setToast((cur) => (cur?.id === id ? null : cur)), TOAST_MS);
    }, []);
    useEffect(() => () => {
        if (toastTimer.current) clearTimeout(toastTimer.current);
        if (confirmTimer.current) clearTimeout(confirmTimer.current);
    }, []);

    // Reset selection when the list changes underneath it.
    useEffect(() => { setSelected(new Set()); setBulkConfirm(false); setConfirmId(null); }, [view, q]);

    const refresh = () => qc.invalidateQueries({ queryKey: ["admin"] });
    const removeFromList = (ids: number[]) => {
        qc.setQueryData<QueueResponse>(queueKey, (old) => old && {
            ...old, items: old.items.filter((i) => !ids.includes(i.poem_id)), total: Math.max(0, old.total - ids.length),
        });
    };

    // ---------------- single-poem state change (optimistic, with Undo)
    const stateMut = useMutation({
        mutationFn: ({ id, action }: { id: number; action: StateAction; title: string; undoable: boolean }) =>
            api.post(`/api/admin/poems/${id}/${action}`, {}),
        onMutate: ({ id }) => removeFromList([id]),
        onSuccess: (_d, { id, action, title, undoable }) => {
            refresh();
            showToast({
                message: `${ACTION_DONE[action]}: “${title}”`,
                undo: undoable ? () => stateMut.mutate({ id, action: INVERSE[action], title, undoable: false }) : undefined,
            });
        },
        onError: (e: Error) => { refresh(); showToast({ message: e.message, tone: "error" }); },
    });

    // ---------------- bulk archive / delete / restore
    const bulkMut = useMutation({
        mutationFn: ({ ids, action }: { ids: number[]; action: StateAction; undoable: boolean }) =>
            api.post<BulkResult>("/api/admin/poems/bulk", { action, poem_ids: ids }),
        onMutate: ({ ids }) => removeFromList(ids),
        onSuccess: (res, { action, undoable }) => {
            setSelected(new Set());
            refresh();
            const okIds = res.results.filter((r) => r.ok).map((r) => r.id);
            const failed = res.results.filter((r) => !r.ok);
            showToast({
                message: `${ACTION_DONE[action]}: ${okIds.length} ${okIds.length === 1 ? "poem" : "poems"}`
                    + (failed.length ? ` · ${failed.length} skipped (${failed[0].error})` : ""),
                undo: undoable && okIds.length ? () => bulkMut.mutate({ ids: okIds, action: INVERSE[action], undoable: false }) : undefined,
                tone: failed.length && !okIds.length ? "error" : "ok",
            });
        },
        onError: (e: Error) => { refresh(); showToast({ message: e.message, tone: "error" }); },
    });

    // ---------------- single Quick Approve (publishes + emails: needs a confirm tap)
    const approveMut = useMutation({
        mutationFn: ({ id }: { id: number; title: string }) =>
            api.post<QuickApproveResult>(`/api/admin/poems/${id}/quick-approve`, {}),
        onSuccess: (r, { title }) => {
            setConfirmId(null);
            refresh();
            qc.invalidateQueries({ queryKey: ["poem"] });
            showToast({
                message: `Published “${title}” · ${r.total_words} words (${r.new_words} new)`
                    + (r.words_missing_meaning > 0 ? ` · ${r.words_missing_meaning} still need a meaning` : ""),
            });
        },
        onError: (e: Error) => { setConfirmId(null); showToast({ message: `Approve failed: ${e.message}`, tone: "error" }); },
    });

    // ---------------- scheduled bulk approve (AI meaning, batches of 4)
    const scheduleMut = useMutation({
        mutationFn: (ids: number[]) =>
            api.post<{ job: { id: number; total: number }; skipped: { poem_id: number; reason: string }[] }>(
                "/api/admin/approval-jobs", { poem_ids: ids }),
        onSuccess: (res) => {
            setSelected(new Set());
            setBulkConfirm(false);
            refresh();
            showToast({
                message: `${res.job.total} approvals scheduled`
                    + (res.skipped.length ? ` · ${res.skipped.length} skipped (${res.skipped[0].reason})` : ""),
                action: { label: "View", run: () => setView("scheduled") },
            });
        },
        onError: (e: Error) => { setBulkConfirm(false); showToast({ message: e.message, tone: "error" }); },
    });

    const runState = (item: QueueItem, action: StateAction) => {
        setSheetItem(null);
        stateMut.mutate({ id: item.poem_id, action, title: poemTitle(item, roman), undoable: true });
    };
    const askApprove = (item: QueueItem) => {
        if (confirmId === item.poem_id) {
            approveMut.mutate({ id: item.poem_id, title: poemTitle(item, roman) });
            return;
        }
        setConfirmId(item.poem_id);
        if (confirmTimer.current) clearTimeout(confirmTimer.current);
        confirmTimer.current = setTimeout(() => setConfirmId(null), CONFIRM_MS);
    };

    const toggle = (id: number) => setSelected((s) => {
        const n = new Set(s);
        if (n.has(id)) n.delete(id); else n.add(id);
        return n;
    });
    const allSelected = items.length > 0 && items.every((i) => selected.has(i.poem_id));
    const toggleAll = () => setSelected(allSelected ? new Set() : new Set(items.map((i) => i.poem_id)));
    const selectedIds = useMemo(() => items.filter((i) => selected.has(i.poem_id)).map((i) => i.poem_id), [items, selected]);
    const split = batchSplit(selectedIds.length);
    const showChecks = selectMode || selectedIds.length > 0;

    const open = (item: QueueItem) => router.push(`/admin/submissions/${item.poem_id}`);
    const locale = roman ? "en-IN" : "mr-IN";

    return (
        <main className="min-h-screen flex flex-col bg-background">
            <Navbar />

            <section className="flex-1 max-w-6xl mx-auto w-full px-4 py-8 sm:py-10 pb-28">
                {/* Header */}
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-baseline gap-3">
                        <h1 className="text-2xl font-bold text-foreground font-english">Submissions</h1>
                        {counts && <span className="text-sm text-foreground/50 font-english">{counts.pending} pending</span>}
                    </div>
                    <div className="flex items-center gap-2">
                        <label className="relative block w-full sm:w-72">
                            <span className="sr-only">Search submissions</span>
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-foreground/40" />
                            <input
                                type="search"
                                value={query}
                                onChange={(e) => setQuery(e.target.value)}
                                placeholder="Search title, poet, submitter"
                                className="w-full pl-9 pr-3 py-2 rounded-lg border border-gold/20 bg-white text-sm font-english focus:outline-none focus:ring-2 focus:ring-maroon/20"
                            />
                        </label>
                        {view !== "scheduled" && (
                            <button
                                type="button"
                                onClick={() => { setSelectMode((m) => !m); setSelected(new Set()); }}
                                className="sm:hidden shrink-0 min-h-10 px-3 rounded-lg border border-gold/20 text-sm font-english text-foreground/70"
                            >
                                {selectMode ? "Done" : "Select"}
                            </button>
                        )}
                    </div>
                </div>

                <nav aria-label="Admin sections" className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs font-english text-foreground/50">
                    <Link href="/admin/analytics" className="hover:text-maroon">Analytics</Link>
                    <Link href="/admin/words" className="hover:text-maroon">Words</Link>
                    <Link href="/admin/suggestions" className="hover:text-maroon">Suggestions</Link>
                    <Link href="/admin/tags" className="hover:text-maroon">Tags &amp; categories</Link>
                </nav>

                {/* Views: text tabs on desktop, scrollable chips on phones */}
                <div role="tablist" aria-label="Submission views"
                    className="mt-5 -mx-4 px-4 sm:mx-0 sm:px-0 flex gap-2 sm:gap-6 overflow-x-auto no-scrollbar sm:border-b border-gold/15">
                    {QUEUE_VIEWS.map((v) => {
                        const active = view === v.id;
                        const n = counts?.[v.id];
                        return (
                            <button
                                key={v.id}
                                role="tab"
                                aria-selected={active}
                                onClick={() => setView(v.id)}
                                className={`shrink-0 font-english text-sm transition-colors rounded-full px-3 py-1.5 sm:rounded-none sm:px-0 sm:py-2 sm:border-b-2 ${active
                                    ? "bg-maroon text-white font-semibold sm:bg-transparent sm:text-maroon sm:border-maroon"
                                    : "border border-gold/20 bg-white text-foreground/60 hover:text-maroon sm:border-0 sm:border-b-2 sm:border-transparent sm:bg-transparent"}`}
                            >
                                {v.label}{n ? ` ${n}` : ""}
                            </button>
                        );
                    })}
                </div>

                {view === "scheduled" ? (
                    <div className="mt-6">
                        <ScheduledApprovals roman={roman} onNotice={(m) => showToast({ message: m, tone: "error" })} />
                    </div>
                ) : isLoading ? (
                    <div className="py-20 flex justify-center"><Loader2 className="w-6 h-6 text-maroon animate-spin" /></div>
                ) : error ? (
                    <p role="alert" className="py-10 text-center text-sm text-red-700">Couldn't load submissions: {(error as Error).message}</p>
                ) : items.length === 0 ? (
                    <p className="py-16 text-center text-sm text-foreground/50 font-english">{emptyText(view, !!q)}</p>
                ) : (
                    <div className="mt-2" role="table" aria-label={`${view} submissions`}>
                        {/* Desktop header */}
                        <div role="row" className="hidden sm:flex items-center gap-3 px-2 py-2 text-[11px] font-semibold uppercase tracking-wide text-foreground/45 font-english border-b border-gold/15">
                            <span className="w-5">
                                <input type="checkbox" aria-label="Select all" checked={allSelected} onChange={toggleAll} className="accent-maroon" />
                            </span>
                            <span role="columnheader" className="flex-1">Poem</span>
                            <span role="columnheader" className="w-40">Submitted by</span>
                            <span role="columnheader" className="w-28">{view === "trash" ? "Deleted" : view === "approved" ? "Approved" : "Submitted"}</span>
                            <span className="w-32" />
                        </div>

                        {items.map((item) => {
                            const title = poemTitle(item, roman);
                            const poet = item.poet ? (roman ? item.poet.name_roman || item.poet.name : item.poet.name) : "Unknown poet";
                            const submitter = item.submitted_by ? item.submitted_by.display_name || item.submitted_by.name : null;
                            const when = view === "trash" ? item.deleted_at : view === "approved" ? item.approved_at : item.submitted_at;
                            const ago = formatTimeAgo(when, new Date(), "en");
                            const abs = formatApiDateTime(when, locale) ?? undefined;
                            const checked = selected.has(item.poem_id);
                            const confirming = confirmId === item.poem_id;
                            return (
                                <div
                                    key={item.poem_id}
                                    role="row"
                                    data-testid="queue-row"
                                    onClick={() => (showChecks ? toggle(item.poem_id) : open(item))}
                                    className={`flex items-center gap-3 px-2 py-2.5 border-b border-gold/10 cursor-pointer hover:bg-gold/[0.04] ${checked ? "bg-maroon/[0.04]" : ""}`}
                                >
                                    <span className={`w-5 ${showChecks ? "" : "hidden sm:block"}`} onClick={(e) => e.stopPropagation()}>
                                        <input type="checkbox" aria-label={`Select ${title}`} checked={checked} onChange={() => toggle(item.poem_id)} className="accent-maroon w-4 h-4" />
                                    </span>
                                    <div role="cell" className="min-w-0 flex-1">
                                        <div className={`truncate text-[15px] font-semibold text-foreground ${roman ? "font-english" : "font-marathi"}`}>{title}</div>
                                        <div className="truncate text-xs text-foreground/50 font-english">
                                            {poet}{item.category ? ` · ${item.category}` : ""}
                                            <span className="sm:hidden">{submitter ? ` · ${submitter}` : ""}{ago ? ` · ${ago}` : ""}</span>
                                        </div>
                                    </div>
                                    <div role="cell" className="hidden sm:block w-40 truncate text-sm text-foreground/70 font-english">{submitter ?? "—"}</div>
                                    <div role="cell" className="hidden sm:block w-28 text-sm text-foreground/70 font-english" title={abs}>{ago ?? "—"}</div>
                                    <div className="flex items-center justify-end gap-1 sm:w-32" onClick={(e) => e.stopPropagation()}>
                                        {allowed.approve && (
                                            <button
                                                type="button"
                                                onClick={() => askApprove(item)}
                                                disabled={approveMut.isPending}
                                                className={`hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded text-sm font-semibold font-english disabled:opacity-50 ${confirming ? "bg-maroon text-white" : "text-maroon hover:bg-maroon/5"}`}
                                            >
                                                {approveMut.isPending && approveMut.variables?.id === item.poem_id && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                                {confirming ? "Confirm" : "Approve"}
                                            </button>
                                        )}
                                        {allowed.restore && (
                                            <button type="button" onClick={() => runState(item, "restore")}
                                                className="hidden sm:inline px-2 py-1 rounded text-sm font-semibold text-maroon hover:bg-maroon/5 font-english">
                                                Restore
                                            </button>
                                        )}
                                        <button
                                            type="button"
                                            aria-label={`More actions for ${title}`}
                                            onClick={() => setSheetItem(item)}
                                            className="w-10 h-10 sm:w-8 sm:h-8 inline-flex items-center justify-center rounded-lg text-foreground/50 hover:bg-gold/10"
                                        >
                                            <MoreHorizontal className="w-5 h-5" />
                                        </button>
                                    </div>
                                </div>
                            );
                        })}
                        {data && data.total > items.length && (
                            <p className="py-3 text-center text-xs text-foreground/50 font-english">
                                Showing the newest {items.length} of {data.total}. Use search to find older ones.
                            </p>
                        )}
                    </div>
                )}
            </section>

            {/* Row action sheet: bottom sheet on phones, small dialog on desktop */}
            <Dialog.Root open={!!sheetItem} onOpenChange={(o) => { if (!o) setSheetItem(null); }}>
                <Dialog.Portal>
                    <Dialog.Overlay className="fixed inset-0 z-50 bg-black/30" />
                    <Dialog.Content
                        aria-describedby={undefined}
                        className="fixed z-50 inset-x-0 bottom-0 rounded-t-2xl bg-white p-2 pb-6 shadow-xl sm:inset-auto sm:left-1/2 sm:top-1/2 sm:w-80 sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-xl sm:pb-2 font-english"
                    >
                        {sheetItem && (
                            <>
                                <Dialog.Title className={`px-3 pt-2 pb-1 text-base font-semibold truncate ${roman ? "" : "font-marathi"}`}>
                                    {poemTitle(sheetItem, roman)}
                                </Dialog.Title>
                                <p className="px-3 pb-2 text-xs text-foreground/50 truncate">
                                    {sheetItem.poet ? sheetItem.poet.name : "Unknown poet"}
                                </p>
                                <div className="flex flex-col">
                                    {allowed.approve && (
                                        <SheetButton onClick={() => { const it = sheetItem; setSheetItem(null); approveMut.mutate({ id: it.poem_id, title: poemTitle(it, roman) }); }} strong>
                                            Approve &amp; publish (AI meaning)
                                        </SheetButton>
                                    )}
                                    <SheetButton onClick={() => { const it = sheetItem; setSheetItem(null); open(it); }}>Open &amp; edit</SheetButton>
                                    {allowed.archive && <SheetButton onClick={() => runState(sheetItem, "archive")}>Archive</SheetButton>}
                                    {allowed.unarchive && <SheetButton onClick={() => runState(sheetItem, "unarchive")}>Unarchive</SheetButton>}
                                    {allowed.restore && <SheetButton onClick={() => runState(sheetItem, "restore")}>Restore</SheetButton>}
                                    {allowed.delete && <SheetButton danger onClick={() => runState(sheetItem, "delete")}>Delete</SheetButton>}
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
            {selectedIds.length > 0 && view !== "scheduled" && (
                <div className="fixed inset-x-0 bottom-0 z-40 px-3 pb-3 sm:pb-5" role="region" aria-label="Bulk actions">
                    <div className="relative mx-auto max-w-5xl">
                        {bulkConfirm && (
                            <div role="dialog" aria-label="Confirm bulk approve"
                                className="absolute bottom-full mb-2 left-0 sm:left-24 w-full sm:w-96 rounded-xl border border-gold/20 bg-white p-4 shadow-lg font-english">
                                <p className="text-sm font-bold text-foreground">Approve {selectedIds.length} {selectedIds.length === 1 ? "poem" : "poems"} with AI meaning?</p>
                                <p className="mt-2 text-xs text-foreground/75" data-testid="batch-split">
                                    {split.length === 1
                                        ? `Runs as 1 batch of ${split[0]}.`
                                        : `Runs in ${split.length} batches of up to 4: ${split.map((n, i) => `batch ${i + 1} = ${n}`).join(", ")}.`}
                                </p>
                                <p className="mt-1 text-xs text-foreground/75">Each poem: AI meaning → link words → publish → email.</p>
                                <p className="mt-1 text-xs text-foreground/50">Queued batches can be cancelled. Failures stay in Pending.</p>
                                <div className="mt-3 flex items-center gap-3">
                                    <button type="button" onClick={() => scheduleMut.mutate(selectedIds)} disabled={scheduleMut.isPending}
                                        className="inline-flex items-center gap-1.5 min-h-10 px-4 rounded-lg bg-maroon text-white text-sm font-semibold disabled:opacity-50">
                                        {scheduleMut.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
                                        Schedule {selectedIds.length} {selectedIds.length === 1 ? "approval" : "approvals"}
                                    </button>
                                    <button type="button" onClick={() => setBulkConfirm(false)} className="text-sm text-foreground/60">Cancel</button>
                                </div>
                            </div>
                        )}
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-[#2B2A27] px-4 py-3 text-sm text-white font-english shadow-lg">
                            <span className="font-semibold">{selectedIds.length} selected</span>
                            {allowed.approve && (
                                <button type="button" onClick={() => setBulkConfirm((b) => !b)}
                                    className="min-h-9 px-3 rounded-lg bg-maroon font-semibold">
                                    Approve with AI meaning
                                </button>
                            )}
                            {allowed.archive && (
                                <button type="button" disabled={bulkMut.isPending}
                                    onClick={() => bulkMut.mutate({ ids: selectedIds, action: "archive", undoable: true })}
                                    className="text-white/85 hover:text-white disabled:opacity-50">Archive</button>
                            )}
                            {allowed.unarchive && (
                                <button type="button" disabled={bulkMut.isPending}
                                    onClick={() => bulkMut.mutate({ ids: selectedIds, action: "unarchive", undoable: true })}
                                    className="text-white/85 hover:text-white disabled:opacity-50">Unarchive</button>
                            )}
                            {allowed.restore && (
                                <button type="button" disabled={bulkMut.isPending}
                                    onClick={() => bulkMut.mutate({ ids: selectedIds, action: "restore", undoable: true })}
                                    className="text-white/85 hover:text-white disabled:opacity-50">Restore</button>
                            )}
                            {allowed.delete && (
                                <button type="button" disabled={bulkMut.isPending}
                                    onClick={() => bulkMut.mutate({ ids: selectedIds, action: "delete", undoable: true })}
                                    className="text-red-300 hover:text-red-200 disabled:opacity-50">Delete</button>
                            )}
                            <button type="button" onClick={() => { setSelected(new Set()); setBulkConfirm(false); }}
                                className="ml-auto text-white/60 hover:text-white">Clear</button>
                        </div>
                    </div>
                </div>
            )}

            {/* Toast */}
            {toast && (
                <div role="status" aria-live="polite"
                    className={`fixed left-1/2 -translate-x-1/2 z-50 w-[calc(100%-1.5rem)] max-w-md rounded-xl px-4 py-3 text-sm font-english shadow-lg flex items-center gap-3 ${selectedIds.length ? "bottom-24" : "bottom-5"} ${toast.tone === "error" ? "bg-red-700 text-white" : "bg-[#2B2A27] text-white"}`}>
                    <span className="flex-1 min-w-0">{toast.message}</span>
                    {toast.undo && (
                        <button type="button" onClick={() => { const u = toast.undo; setToast(null); u?.(); }} className="font-semibold text-amber-200 hover:underline">Undo</button>
                    )}
                    {toast.action && (
                        <button type="button" onClick={() => { const a = toast.action; setToast(null); a?.run(); }} className="font-semibold text-amber-200 hover:underline">{toast.action.label}</button>
                    )}
                    <button type="button" aria-label="Dismiss" onClick={() => setToast(null)} className="text-white/60 hover:text-white"><X className="w-4 h-4" /></button>
                </div>
            )}

            <Footer />
        </main>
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

function emptyText(view: QueueView, searching: boolean): string {
    if (searching) return "Nothing matches your search.";
    return {
        pending: "No pending submissions.",
        scheduled: "No scheduled approvals.",
        tokenized: "No tokenized poems.",
        approved: "No approved poems yet.",
        archived: "Nothing archived.",
        trash: "Trash is empty.",
    }[view];
}
