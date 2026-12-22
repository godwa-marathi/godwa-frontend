"use client";

import React, { useState } from "react";
import { Navbar, UserAvatar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useLanguage } from "@/lib/LanguageContext";
import { PoemOut, PoetOut, PoetMiniOut } from "@/lib/types";
import { Check, X, Loader2, AlertCircle, Clock, BookOpen } from "lucide-react";
import Link from "next/link";
import { AdminGuard } from "@/components/AdminGuard";
import { QuickApproveButton, QuickApproveResult } from "@/components/admin/QuickApproveButton";
import { formatApiDateTime, formatTimeAgo } from "@/lib/formatDate";

export default function AdminDashboard() {
    return (
        <AdminGuard>
            <AdminDashboardInner />
        </AdminGuard>
    );
}

function AdminDashboardInner() {
    const queryClient = useQueryClient();
    const { language, t } = useLanguage();
    const [activeTab, setActiveTab] = useState<"review" | "tokenized" | "approved">("review");
    const [quickResult, setQuickResult] = useState<{ title: string; result: QuickApproveResult } | null>(null);

    // Fetch pending submissions (review queue)
    const { data: submissions, isLoading: loadingSubs } = useQuery({
        queryKey: ["admin", "submissions"],
        queryFn: () => api.get<any[]>("/api/admin/poems/submissions"),
        enabled: activeTab === "review",
    });

    // Fetch tokenized poems
    const { data: tokenizedPoems, isLoading: loadingTokenized } = useQuery({
        queryKey: ["admin", "tokenized"],
        queryFn: () => api.get<PoemOut[]>("/api/poems/?status=tokenized"),
        enabled: activeTab === "tokenized",
    });

    // Fetch approved poems
    const { data: approvedPoems, isLoading: loadingApproved } = useQuery({
        queryKey: ["admin", "approved"],
        queryFn: () => api.get<PoemOut[]>("/api/poems/?status=approved"),
        enabled: activeTab === "approved",
    });

    // Fetch reference data for lookups
    const { data: poets } = useQuery({
        queryKey: ["poets"],
        queryFn: () => api.get<PoetMiniOut[]>("/api/poets/all"),
    });

    // Fetch chhandas (simulated or real endpoint if available, assuming /api/chhandas/ exists or we use ID)
    // Since I don't see a clear chhanda list endpoint in my search, I will start with poets which is the critical request.
    // If chhanda names are needed and not in the poem object, we might need to fetch them too.
    // However, the interface has chhanda_name? in PoemOut. Let's see if we can rely on that or ID.
    // The user specifically asked for chhanda_id, but poet NAME.

    // Create lookup maps
    const poetMap = React.useMemo(() => {
        if (!poets) return new Map<number, PoetOut>();
        return new Map(poets.map(p => [p.id, p]));
    }, [poets]);

    // Mutation: Approve Poem
    const approveMutation = useMutation({
        mutationFn: (id: number) => api.post(`/api/admin/poems/${id}/approve`, {}),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["admin", "submissions"] });
            queryClient.invalidateQueries({ queryKey: ["admin", "tokenized"] });
            queryClient.invalidateQueries({ queryKey: ["admin", "approved"] });
        },
    });

    return (
        <main className="min-h-screen flex flex-col bg-background">
            <Navbar />

            <section className="flex-1 max-w-7xl mx-auto w-full px-4 py-12">
                <div className="mb-12">
                    <h1 className="text-4xl font-serif font-bold text-foreground">{t.admin_title}</h1>
                    <p className="text-foreground/60 font-english mt-1">{t.admin_subtitle}</p>
                    <nav aria-label="Admin sections" className="flex flex-wrap gap-2 mt-4">
                        {[
                            { href: "/admin/words", label: "Words" },
                            { href: "/admin/suggestions", label: "Suggestions" },
                            { href: "/admin/tags", label: "Tags & Categories" },
                        ].map((l) => (
                            <Link key={l.href} href={l.href} className="px-4 py-1.5 rounded-full border border-gold/20 text-xs font-english font-bold uppercase tracking-wider text-maroon hover:bg-gold/10">
                                {l.label}
                            </Link>
                        ))}
                    </nav>
                </div>

                {quickResult && (
                    <div role="status" className="mb-6 flex items-start justify-between gap-4 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm font-english text-green-800">
                        <span>
                            <strong>{quickResult.title}</strong>: {quickResult.result.newly_approved ? "published" : "already published"}.{" "}
                            {quickResult.result.total_words} words ({quickResult.result.new_words} new).{" "}
                            {quickResult.result.words_missing_meaning > 0
                                ? `${quickResult.result.words_missing_meaning} words still have no meaning; find them in the word queue.`
                                : "All words have a meaning."}
                        </span>
                        <button type="button" onClick={() => setQuickResult(null)} className="text-xs font-bold uppercase tracking-wider text-green-700 hover:underline">
                            Dismiss
                        </button>
                    </div>
                )}

                {/* Tabs */}
                <div className="flex bg-white rounded-2xl border border-gold/10 p-1 mb-6 sm:mb-8 w-full sm:w-fit shadow-sm">
                    <button
                        onClick={() => setActiveTab("review")}
                        className={`flex-1 sm:flex-none px-2 sm:px-6 py-2.5 rounded-xl text-center leading-tight font-english font-bold text-[10px] sm:text-xs uppercase tracking-wider sm:tracking-widest transition-all ${activeTab === "review" ? "bg-maroon text-white shadow-lg shadow-maroon/20" : "text-foreground/40 hover:text-maroon"
                            }`}
                    >
                        Review Queue
                    </button>
                    <button
                        onClick={() => setActiveTab("tokenized")}
                        className={`flex-1 sm:flex-none px-2 sm:px-6 py-2.5 rounded-xl text-center leading-tight font-english font-bold text-[10px] sm:text-xs uppercase tracking-wider sm:tracking-widest transition-all ${activeTab === "tokenized" ? "bg-maroon text-white shadow-lg shadow-maroon/20" : "text-foreground/40 hover:text-maroon"
                            }`}
                    >
                        Tokenized Poems
                    </button>
                    <button
                        onClick={() => setActiveTab("approved")}
                        className={`flex-1 sm:flex-none px-2 sm:px-6 py-2.5 rounded-xl text-center leading-tight font-english font-bold text-[10px] sm:text-xs uppercase tracking-wider sm:tracking-widest transition-all ${activeTab === "approved" ? "bg-maroon text-white shadow-lg shadow-maroon/20" : "text-foreground/40 hover:text-maroon"
                            }`}
                    >
                        Approved Poems
                    </button>
                </div>

                {activeTab === "review" && (
                    <div className="space-y-3">
                        {loadingSubs ? (
                            <div className="py-20 flex justify-center"><Loader2 className="w-8 h-8 text-maroon animate-spin" /></div>
                        ) : submissions?.length ? (
                            submissions.map((item: any) => {
                                const poem = item.poem || item;
                                const poemId = poem.id || item.poem_id || (item.poem ? undefined : item.id);
                                const poet = poem.poet || poetMap.get(poem.poet_id);
                                const poetName = language === "devanagari"
                                    ? (poet?.name || "Unknown Poet")
                                    : (poet?.name_roman || poet?.name || "Unknown Poet");

                                if (!poemId) {
                                    console.error("Could not resolve poem ID for item:", item);
                                    return null;
                                }

                                const submittedAtRaw = item.created_at ?? poem.created_at;
                                const submittedAt = formatApiDateTime(submittedAtRaw, language === "devanagari" ? "mr-IN" : "en-IN");
                                const submittedAgo = formatTimeAgo(submittedAtRaw, new Date(), language === "devanagari" ? "mr" : "en");
                                const submitterName = item.submitted_by?.display_name || item.submitted_by?.name;

                                return (
                                    <div key={poemId} className="bg-white rounded-xl border border-gold/10 p-3 sm:p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between hover:border-gold/30 hover:shadow-sm transition-all">
                                        <div className="flex items-start gap-3 sm:gap-4 flex-1 min-w-0">
                                            <div className="hidden sm:flex w-9 h-9 shrink-0 rounded-lg bg-gold/5 items-center justify-center text-gold">
                                                <BookOpen className="w-4 h-4" />
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <h3 className={`text-base font-bold leading-snug text-foreground break-words ${language === "devanagari" ? "font-marathi" : "font-english"}`}>
                                                    {language === "devanagari"
                                                        ? (poem.title || poem.title_roman)
                                                        : (poem.title_roman || poem.title)}
                                                </h3>
                                                <div className="text-xs font-english text-foreground/50 flex flex-wrap items-center gap-x-2 gap-y-1 mt-1">
                                                    <span className="font-bold text-gold uppercase tracking-wider">by {poetName}</span>
                                                    <span className="px-2 py-0.5 rounded-full bg-gold/5 text-gold text-[9px] font-bold uppercase tracking-wider border border-gold/10">
                                                        {poem.genre || "Uncategorized"}
                                                    </span>
                                                    {poem.chhanda_id && <span>Chhanda ID: {poem.chhanda_id}</span>}
                                                </div>

                                                {/* Who submitted it, and when: stacked on phones so neither gets squeezed */}
                                                <div className="mt-2 flex flex-col gap-1.5 rounded-lg border border-gold/15 bg-gold/[0.06] px-2.5 py-2 text-xs font-english sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-5">
                                                    <div className="flex items-center gap-2 min-w-0">
                                                        <span className="shrink-0 text-foreground/45">Submitted by</span>
                                                        {submitterName ? (
                                                            <span className="flex min-w-0 items-center gap-1.5 font-semibold text-foreground/80">
                                                                <UserAvatar user={item.submitted_by} size={18} />
                                                                <span className="truncate">{submitterName}</span>
                                                            </span>
                                                        ) : (
                                                            <span className="italic text-foreground/45">Unknown</span>
                                                        )}
                                                    </div>
                                                    {/* Shown once the API returns a submission timestamp (backend change pending). */}
                                                    {submittedAt && (
                                                        <div className="flex items-center gap-2">
                                                            <span className="shrink-0 text-foreground/45">When</span>
                                                            <span className="font-semibold text-foreground/80">
                                                                <time dateTime={submittedAtRaw}>{submittedAt}</time>
                                                                {submittedAgo && <span className="font-normal text-foreground/45"> · {submittedAgo}</span>}
                                                            </span>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:shrink-0">
                                            <Link
                                                href={`/admin/submissions/${poemId}`}
                                                className="w-full sm:w-auto min-h-11 sm:min-h-0 inline-flex items-center justify-center px-4 py-2 border border-gold/30 text-gold rounded-lg font-english font-bold text-xs uppercase tracking-wider hover:bg-gold/5 transition-all"
                                            >
                                                Review & Edit
                                            </Link>
                                            <QuickApproveButton
                                                poemId={poemId}
                                                onDone={(result) => setQuickResult({ title: poem.title || poem.title_roman || `#${poemId}`, result })}
                                            />
                                        </div>
                                    </div>
                                )
                            })

                        ) : (
                            <EmptyState title={t.admin_queue_empty} description="" />
                        )}
                    </div>
                )}

                {activeTab === "tokenized" && (
                    <div className="space-y-3">
                        {loadingTokenized ? (
                            <div className="py-20 flex justify-center"><Loader2 className="w-8 h-8 text-maroon animate-spin" /></div>
                        ) : tokenizedPoems?.length ? (
                            tokenizedPoems.map((item: any) => {
                                const poem = item.poem || item;
                                const poemId = poem.id || item.poem_id || (item.poem ? undefined : item.id);
                                const poet = poem.poet || poetMap.get(poem.poet_id);
                                const poetName = language === "devanagari"
                                    ? (poet?.name || "Unknown Poet")
                                    : (poet?.name_roman || poet?.name || "Unknown Poet");

                                if (!poemId) return null;

                                return (
                                    <div key={poemId} className="bg-white rounded-xl border border-gold/10 p-3 sm:p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between hover:border-gold/30 hover:shadow-sm transition-all">
                                        <div className="flex items-start sm:items-center gap-4 flex-1 min-w-0">
                                            <div className="hidden sm:flex w-9 h-9 shrink-0 rounded-lg bg-gold/5 items-center justify-center text-gold">
                                                <BookOpen className="w-4 h-4" />
                                            </div>
                                            <div>
                                                <h3 className={`text-base font-bold text-foreground ${language === "devanagari" ? "font-marathi" : "font-english"}`}>
                                                    {language === "devanagari"
                                                        ? (poem.title || poem.title_roman)
                                                        : (poem.title_roman || poem.title)}
                                                </h3>
                                                <div className="text-xs font-english text-foreground/50 flex flex-wrap items-center gap-x-2 gap-y-1 mt-1">
                                                    <span className="font-bold text-gold uppercase tracking-wider">by {poetName}</span>
                                                    <span className="hidden sm:inline">•</span>
                                                    <span className="px-2 py-0.5 rounded-full bg-gold/5 text-gold text-[9px] font-bold uppercase tracking-wider border border-gold/10">
                                                        {poem.genre || "Uncategorized"}
                                                    </span>
                                                    {poem.words && (
                                                        <>
                                                            <span className="hidden sm:inline">•</span>
                                                            <span>{poem.words.length} Words</span>
                                                        </>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                        <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center sm:shrink-0">
                                            <Link
                                                href={`/admin/poems/${poemId}/words`}
                                                className="min-h-11 sm:min-h-0 inline-flex items-center justify-center px-4 py-2 border border-maroon/20 text-maroon rounded-lg font-english font-bold text-xs uppercase tracking-wider hover:bg-maroon/5 transition-all"
                                            >
                                                Edit Words
                                            </Link>
                                            <button
                                                onClick={() => approveMutation.mutate(poemId)}
                                                disabled={approveMutation.isPending}
                                                className="min-h-11 sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-green-600 text-white rounded-lg font-english font-bold text-xs uppercase tracking-wider hover:bg-green-700 hover:shadow-md hover:shadow-green-600/15 disabled:opacity-50 disabled:shadow-none transition-all"
                                            >
                                                {approveMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                                                Approve
                                            </button>
                                        </div>
                                    </div>
                                )
                            })
                        ) : (
                            <EmptyState title="No Tokenized Poems" description="Tokenize poems to see them here" />
                        )}
                    </div>
                )}

                {activeTab === "approved" && (
                    <div className="space-y-3">
                        {loadingApproved ? (
                            <div className="py-20 flex justify-center"><Loader2 className="w-8 h-8 text-maroon animate-spin" /></div>
                        ) : approvedPoems?.length ? (
                            approvedPoems.map((item: any) => {
                                const poem = item.poem || item;
                                const poemId = poem.id || item.poem_id || (item.poem ? undefined : item.id);
                                const poet = poem.poet || poetMap.get(poem.poet_id);
                                const poetName = language === "devanagari"
                                    ? (poet?.name || "Unknown Poet")
                                    : (poet?.name_roman || poet?.name || "Unknown Poet");

                                if (!poemId) return null;

                                return (
                                    <div key={poemId} className="bg-white rounded-xl border border-gold/10 p-3 sm:p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between hover:border-gold/30 hover:shadow-sm transition-all">
                                        <div className="flex items-start sm:items-center gap-4 flex-1 min-w-0">
                                            <div className="hidden sm:flex w-9 h-9 shrink-0 rounded-lg bg-green-50 items-center justify-center text-green-600">
                                                <Check className="w-4 h-4" />
                                            </div>
                                            <div>
                                                <h3 className={`text-base font-bold text-foreground ${language === "devanagari" ? "font-marathi" : "font-english"}`}>
                                                    {language === "devanagari"
                                                        ? (poem.title || poem.title_roman)
                                                        : (poem.title_roman || poem.title)}
                                                </h3>
                                                <div className="text-xs font-english text-foreground/50 flex flex-wrap items-center gap-x-2 gap-y-1 mt-1">
                                                    <span className="font-bold text-gold uppercase tracking-wider">by {poetName}</span>
                                                    <span className="hidden sm:inline">•</span>
                                                    <span className="px-2 py-0.5 rounded-full bg-gold/5 text-gold text-[9px] font-bold uppercase tracking-wider border border-gold/10">
                                                        {poem.genre || "Uncategorized"}
                                                    </span>
                                                </div>
                                            </div>
                                        </div>
                                        <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center sm:shrink-0">
                                            <Link
                                                href={`/admin/submissions/${poemId}`}
                                                className="min-h-11 sm:min-h-0 inline-flex items-center justify-center px-4 py-2 border border-gold/20 text-gold rounded-lg font-english font-bold text-xs uppercase tracking-wider hover:bg-gold/5 transition-all"
                                            >
                                                Edit Poem
                                            </Link>
                                            <Link
                                                href={`/admin/poems/${poemId}/words`}
                                                className="min-h-11 sm:min-h-0 inline-flex items-center justify-center px-4 py-2 border border-maroon/20 text-maroon rounded-lg font-english font-bold text-xs uppercase tracking-wider hover:bg-maroon/5 transition-all"
                                            >
                                                Edit Words
                                            </Link>
                                        </div>
                                    </div>
                                )
                            })
                        ) : (
                            <EmptyState title="No Approved Poems" description="Approve poems to see them here" />
                        )}
                    </div>
                )}
            </section>

            <Footer />
        </main>
    );
}

function EmptyState({ title, description }: { title: string, description: string }) {
    return (
        <div className="py-24 text-center bg-white rounded-3xl border border-dashed border-gold/30">
            <AlertCircle className="w-12 h-12 text-gold/20 mx-auto mb-4" />
            <h3 className="text-xl font-serif font-bold text-foreground">{title}</h3>
            <p className="text-foreground/60 font-english mt-1">{description}</p>
        </div>
    );
}
