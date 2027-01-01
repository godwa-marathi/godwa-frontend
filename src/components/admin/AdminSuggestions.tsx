"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Search, X } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { api } from "@/lib/api";
import { formatApiDateTime } from "@/lib/formatDate";
import {
    AdminSuggestion, BulkResult, KIND_LABEL, SUGGESTION_VIEWS, SuggestionListResponse, SuggestionMode,
    SuggestionTargetFilter, SuggestionView, TARGET_FILTERS, diffParts, fieldLabel,
} from "./suggestionQueue";

const PAGE_SIZE = 50;
const TOAST_MS = 7000;

interface Toast { id: number; message: string; tone?: "ok" | "error"; href?: string; linkLabel?: string }
interface AcceptBody { applied_value?: string; mode?: SuggestionMode }

function useDebounced<T>(value: T, ms: number): T {
    const [v, setV] = useState(value);
    useEffect(() => {
        const id = setTimeout(() => setV(value), ms);
        return () => clearTimeout(id);
    }, [value, ms]);
    return v;
}

/** Admin: reader suggestions for words and poems, with the full who / when log. */
export function AdminSuggestions() {
    const qc = useQueryClient();
    const [view, setView] = useState<SuggestionView>("pending");
    const [target, setTarget] = useState<SuggestionTargetFilter>("all");
    const [query, setQuery] = useState("");
    const q = useDebounced(query.trim(), 250);
    const [page, setPage] = useState(1);
    const [selected, setSelected] = useState<Set<number>>(new Set());
    const [toast, setToast] = useState<Toast | null>(null);
    const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => { setPage(1); setSelected(new Set()); }, [view, target, q]);
    useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

    const showToast = useCallback((t: Omit<Toast, "id">) => {
        if (toastTimer.current) clearTimeout(toastTimer.current);
        const id = Date.now();
        setToast({ ...t, id });
        toastTimer.current = setTimeout(() => setToast((c) => (c?.id === id ? null : c)), TOAST_MS);
    }, []);

    const { data, isLoading, error } = useQuery({
        queryKey: ["admin", "suggestions", view, target, q, page],
        queryFn: () => {
            const p = new URLSearchParams({ status: view, target, page: String(page), page_size: String(PAGE_SIZE) });
            if (q) p.set("q", q);
            return api.get<SuggestionListResponse>(`/api/admin/suggestions?${p.toString()}`);
        },
    });
    const items = data?.items ?? [];
    const counts = data?.counts;
    const refresh = () => qc.invalidateQueries({ queryKey: ["admin", "suggestions"] });

    const retokenizeToast = (poemId: number | undefined, base: string): Omit<Toast, "id"> =>
        poemId
            ? { message: `${base} The poem's words may need re-tokenizing.`, href: `/admin/poems/${poemId}/words`, linkLabel: "Open words" }
            : { message: base };

    const acceptMut = useMutation({
        mutationFn: ({ s, body }: { s: AdminSuggestion; body: AcceptBody }) =>
            api.post<{ retokenize: boolean }>(`/api/admin/suggestions/${s.id}/accept`, body),
        onSuccess: (res, { s }) => {
            refresh();
            qc.invalidateQueries({ queryKey: ["admin", "changelog"] });
            showToast(res.retokenize ? retokenizeToast(s.poem?.id, "Accepted.") : { message: "Accepted." });
        },
        onError: (e: Error) => showToast({ message: e.message, tone: "error" }),
    });

    const rejectMut = useMutation({
        mutationFn: (s: AdminSuggestion) => api.post(`/api/admin/suggestions/${s.id}/reject`, {}),
        onSuccess: () => { refresh(); showToast({ message: "Rejected." }); },
        onError: (e: Error) => showToast({ message: e.message, tone: "error" }),
    });

    const bulkMut = useMutation({
        mutationFn: ({ ids, action }: { ids: number[]; action: "accept" | "reject" }) =>
            api.post<BulkResult>("/api/admin/suggestions/bulk", { ids, action }),
        onSuccess: (res, { action }) => {
            setSelected(new Set());
            refresh();
            qc.invalidateQueries({ queryKey: ["admin", "changelog"] });
            const verb = action === "accept" ? "Accepted" : "Rejected";
            const failed = res.failed.length ? ` · ${res.failed.length} failed (${res.failed[0].detail})` : "";
            showToast({ message: `${verb} ${res.done.length}${failed}`, tone: res.failed.length && !res.done.length ? "error" : "ok" });
        },
        onError: (e: Error) => showToast({ message: e.message, tone: "error" }),
    });

    const toggle = (id: number) => setSelected((s) => {
        const n = new Set(s);
        if (n.has(id)) n.delete(id); else n.add(id);
        return n;
    });
    const pendingItems = items.filter((s) => s.status === "pending");
    const allSelected = pendingItems.length > 0 && pendingItems.every((s) => selected.has(s.id));
    const selectedIds = useMemo(() => pendingItems.filter((s) => selected.has(s.id)).map((s) => s.id), [pendingItems, selected]);
    const busy = acceptMut.isPending || rejectMut.isPending || bulkMut.isPending;

    return (
        <main className="min-h-screen flex flex-col bg-background">
            <Navbar />
            <section className="flex-1 max-w-5xl mx-auto w-full px-4 py-8 sm:py-10 pb-28 font-english">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-baseline gap-3">
                        <h1 className="text-2xl font-bold text-foreground">Suggestions</h1>
                        {counts && (
                            <span className="text-sm text-foreground/50" data-testid="suggestions-summary">
                                {counts.pending.toLocaleString("en-IN")} pending · {counts.all.toLocaleString("en-IN")} total
                            </span>
                        )}
                    </div>
                    <label className="relative block w-full sm:w-72">
                        <span className="sr-only">Search suggestions</span>
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-foreground/40" />
                        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)}
                            placeholder="Search word, poem, text, person"
                            className="w-full pl-9 pr-3 py-2 rounded-lg border border-gold/20 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-maroon/20" />
                    </label>
                </div>

                <nav aria-label="Admin sections" className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-foreground/50">
                    <Link href="/admin" className="hover:text-maroon">Submissions</Link>
                    <Link href="/admin/analytics" className="hover:text-maroon">Analytics</Link>
                    <Link href="/admin/words" className="hover:text-maroon">Words</Link>
                    <span className="text-maroon font-semibold">Suggestions</span>
                    <Link href="/admin/tags" className="hover:text-maroon">Tags &amp; categories</Link>
                </nav>

                <div role="tablist" aria-label="Suggestion views"
                    className="mt-5 -mx-4 px-4 sm:mx-0 sm:px-0 flex gap-2 sm:gap-6 overflow-x-auto no-scrollbar sm:border-b border-gold/15">
                    {SUGGESTION_VIEWS.map((v) => {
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

                <div className="mt-3 flex items-center gap-2" role="group" aria-label="Show">
                    {TARGET_FILTERS.map((f) => (
                        <button key={f.id} type="button" aria-pressed={target === f.id} onClick={() => setTarget(f.id)}
                            className={`text-xs px-3 py-1 rounded-full border ${target === f.id ? "bg-foreground text-white border-foreground" : "border-gold/25 text-foreground/60 bg-white"}`}>
                            {f.label}
                        </button>
                    ))}
                    {pendingItems.length > 0 && (
                        <label className="ml-auto inline-flex items-center gap-2 text-xs text-foreground/60">
                            <input type="checkbox" className="accent-maroon" checked={allSelected}
                                onChange={() => setSelected(allSelected ? new Set() : new Set(pendingItems.map((s) => s.id)))} />
                            Select all pending
                        </label>
                    )}
                </div>

                {isLoading ? (
                    <div className="py-20 flex justify-center"><Loader2 className="w-6 h-6 text-maroon animate-spin" /></div>
                ) : error ? (
                    <p role="alert" className="py-10 text-center text-sm text-red-700">Couldn't load suggestions: {(error as Error).message}</p>
                ) : items.length === 0 ? (
                    <p className="py-16 text-center text-sm text-foreground/50">{q ? "Nothing matches your search." : view === "pending" ? "No pending suggestions." : "No suggestions here."}</p>
                ) : (
                    <ul className="mt-3 space-y-3" aria-label="Suggestions">
                        {items.map((s) => (
                            <SuggestionCard key={s.id} s={s} busy={busy}
                                checked={selected.has(s.id)} onToggle={() => toggle(s.id)}
                                onAccept={(body) => acceptMut.mutate({ s, body })}
                                onReject={() => rejectMut.mutate(s)} />
                        ))}
                    </ul>
                )}

                {data && data.total > PAGE_SIZE && (
                    <div className="flex items-center justify-center gap-4 py-4 text-sm text-foreground/60">
                        <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="hover:text-maroon disabled:opacity-40">← Previous</button>
                        <span>Page {page} of {Math.ceil(data.total / PAGE_SIZE)}</span>
                        <button type="button" disabled={page * PAGE_SIZE >= data.total} onClick={() => setPage((p) => p + 1)} className="hover:text-maroon disabled:opacity-40">Next →</button>
                    </div>
                )}
            </section>

            {selectedIds.length > 0 && (
                <div className="fixed inset-x-0 bottom-0 z-40 px-3 pb-3 sm:pb-5" role="region" aria-label="Bulk actions">
                    <div className="mx-auto max-w-4xl flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-[#2B2A27] px-4 py-3 text-sm text-white font-english shadow-lg">
                        <span className="font-semibold">{selectedIds.length} selected</span>
                        <button type="button" disabled={bulkMut.isPending} onClick={() => bulkMut.mutate({ ids: selectedIds, action: "accept" })}
                            className="min-h-9 px-3 rounded-lg bg-maroon font-semibold disabled:opacity-50">Accept</button>
                        <button type="button" disabled={bulkMut.isPending} onClick={() => bulkMut.mutate({ ids: selectedIds, action: "reject" })}
                            className="text-red-300 hover:text-red-200 disabled:opacity-50">Reject</button>
                        <button type="button" onClick={() => setSelected(new Set())} className="ml-auto text-white/60 hover:text-white">Clear</button>
                    </div>
                </div>
            )}

            {toast && (
                <div role="status" aria-live="polite"
                    className={`fixed left-1/2 -translate-x-1/2 z-50 w-[calc(100%-1.5rem)] max-w-md rounded-xl px-4 py-3 text-sm font-english shadow-lg flex items-center gap-3 ${selectedIds.length ? "bottom-24" : "bottom-5"} ${toast.tone === "error" ? "bg-red-700 text-white" : "bg-[#2B2A27] text-white"}`}>
                    <span className="flex-1 min-w-0">{toast.message}</span>
                    {toast.href && <Link href={toast.href} className="font-semibold text-amber-200 hover:underline">{toast.linkLabel}</Link>}
                    <button type="button" aria-label="Dismiss" onClick={() => setToast(null)} className="text-white/60 hover:text-white"><X className="w-4 h-4" /></button>
                </div>
            )}
            <Footer />
        </main>
    );
}

// --------------------------------------------------------------------------- one suggestion

function Change({ s }: { s: AdminSuggestion }) {
    const old = s.old_value ?? "";
    if (s.kind === "add_meaning") {
        return (
            <p className="text-sm break-words" data-testid="change">
                <span className="text-red-700/80">(no meaning yet)</span> → <ins className="no-underline font-semibold text-green-700">{s.new_value}</ins>
            </p>
        );
    }
    if (s.kind === "alternate_meaning") {
        return (
            <p className="text-sm break-words" data-testid="change">
                {old} <ins className="no-underline font-semibold text-green-700">; {s.new_value}</ins>
            </p>
        );
    }
    const d = diffParts(old, s.new_value);
    return (
        <p className="text-sm break-words font-marathi" data-testid="change">
            {d.prefix}
            {d.removed && <del className="text-red-700/80 bg-red-50">{d.removed}</del>}
            {d.added && <ins className="no-underline font-semibold text-green-700 bg-green-50">{d.added}</ins>}
            {d.suffix}
        </p>
    );
}

function SuggestionCard({ s, checked, busy, onToggle, onAccept, onReject }: {
    s: AdminSuggestion; checked: boolean; busy: boolean;
    onToggle: () => void; onAccept: (body: AcceptBody) => void; onReject: () => void;
}) {
    const pending = s.status === "pending";
    const [editing, setEditing] = useState(false);
    const [text, setText] = useState(s.new_value);
    const [mode, setMode] = useState<SuggestionMode>(s.default_mode);
    const isWord = s.target_type === "word";
    const when = formatApiDateTime(s.created_at) ?? s.created_at;
    const decided = formatApiDateTime(s.reviewed_at) ?? s.reviewed_at;
    const who = s.suggested_by.name ?? "a deleted account";
    const applied = s.applied_value && s.applied_value !== s.new_value ? s.applied_value : null;

    return (
        <li data-testid="suggestion" className={`rounded-xl border bg-white p-3 sm:p-4 ${checked ? "border-maroon/40" : "border-gold/15"}`}>
            <div className="flex items-start gap-3">
                {pending && (
                    <input type="checkbox" aria-label={`Select suggestion ${s.id}`} checked={checked} onChange={onToggle}
                        className="accent-maroon w-4 h-4 mt-1.5" />
                )}
                <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        {isWord ? (
                            <span className="font-marathi text-base font-bold text-foreground">{s.word?.devnagri ?? s.word_text}</span>
                        ) : s.poem ? (
                            <Link href={`/poem/${s.poem.url_slug ?? s.poem.id}`} className="font-marathi text-base font-bold text-foreground hover:text-maroon hover:underline">{s.poem.title}</Link>
                        ) : <span className="text-foreground/50">(poem removed)</span>}
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-gold/15 text-foreground/70">{KIND_LABEL[s.kind]} · {fieldLabel(s)}</span>
                        {isWord && !s.word && <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">New word</span>}
                        {isWord && s.poem && (
                            <span className="text-xs text-foreground/50" data-testid="from-poem">
                                in <Link href={`/poem/${s.poem.url_slug ?? s.poem.id}`} className="font-marathi hover:text-maroon hover:underline">{s.poem.title}</Link>
                            </span>
                        )}
                        {!pending && (
                            <span className={`text-[11px] px-2 py-0.5 rounded-full ${s.status === "accepted" ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"}`}>
                                {s.status === "accepted" ? "Accepted" : "Rejected"}
                            </span>
                        )}
                    </div>

                    <div className="mt-1.5"><Change s={s} /></div>
                    {applied && <p className="mt-1 text-xs text-foreground/60" data-testid="applied">Saved as: <span className="font-marathi">{applied}</span></p>}

                    {pending && s.stale && (
                        <p role="note" data-testid="stale" className="mt-1.5 text-xs text-amber-800 bg-amber-50 rounded px-2 py-1">
                            Changed since this was suggested. It now reads: <span className="font-marathi">{s.current_value ? `“${s.current_value}”` : "(not found)"}</span>
                            {isWord ? " Choose “Add as alternate” or reject." : " Reject it, or edit the poem."}
                        </p>
                    )}

                    <p className="mt-2 text-xs text-foreground/50" data-testid="log">
                        Suggested by <strong className="text-foreground/70">{who}</strong>{when ? ` · ${when}` : ""}
                        {s.reviewed_by && (
                            <> · {s.status === "accepted" ? "Accepted" : "Rejected"} by <strong className="text-foreground/70">{s.reviewed_by.name ?? "a deleted account"}</strong>{decided ? ` · ${decided}` : ""}</>
                        )}
                    </p>

                    {pending && editing && (
                        <div className="mt-3 rounded-lg border border-gold/20 bg-[#FFFDF2] p-3 space-y-2" data-testid="accept-editor">
                            <label className="block text-xs text-foreground/60">
                                Text to save
                                <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2}
                                    className="mt-1 w-full rounded-md border border-gold/25 bg-white px-2 py-1.5 text-sm font-marathi" />
                            </label>
                            {isWord && (
                                <div role="radiogroup" aria-label="How to save" className="flex flex-wrap gap-4 text-sm">
                                    <label className="inline-flex items-center gap-1.5"><input type="radio" name={`mode-${s.id}`} checked={mode === "replace"} onChange={() => setMode("replace")} className="accent-maroon" />Replace the meaning</label>
                                    <label className="inline-flex items-center gap-1.5"><input type="radio" name={`mode-${s.id}`} checked={mode === "append"} onChange={() => setMode("append")} className="accent-maroon" />Add as alternate</label>
                                </div>
                            )}
                            <div className="flex items-center gap-3">
                                <button type="button" disabled={busy || !text.trim()} onClick={() => { onAccept({ applied_value: text.trim(), mode: isWord ? mode : undefined }); setEditing(false); }}
                                    className="min-h-9 px-4 rounded-lg bg-maroon text-white text-sm font-semibold disabled:opacity-50">Accept with this text</button>
                                <button type="button" onClick={() => setEditing(false)} className="text-sm text-foreground/60">Cancel</button>
                            </div>
                        </div>
                    )}
                </div>

                {pending && !editing && (
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                        <button type="button" disabled={busy} onClick={() => onAccept({})}
                            className="min-h-10 px-4 rounded-lg bg-maroon text-white text-sm font-semibold disabled:opacity-50">Accept</button>
                        <button type="button" disabled={busy} onClick={() => setEditing(true)}
                            className="min-h-10 px-3 rounded-lg border border-gold/25 text-sm text-foreground/70">Edit</button>
                        <button type="button" disabled={busy} onClick={onReject}
                            className="min-h-10 px-3 rounded-lg text-sm text-red-700 hover:bg-red-50">Reject</button>
                    </div>
                )}
            </div>
        </li>
    );
}
