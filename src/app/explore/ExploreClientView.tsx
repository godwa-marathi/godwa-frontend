"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { PoemRow } from "@/components/PoemRow";
import { ArrowUp, Loader2, Search } from "lucide-react";
import { ExplorePage, ExploreSort, TagWithCount } from "@/lib/types";
import { useLanguage } from "@/lib/LanguageContext";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

export const EXPLORE_PAGE_SIZE = 30;
const SORTS: ExploreSort[] = ["new", "liked", "views", "title"];

function readUrl() {
    if (typeof window === "undefined") return { tag: "", q: "", sort: "new" as ExploreSort };
    const p = new URLSearchParams(window.location.search);
    const sort = p.get("sort") as ExploreSort | null;
    return {
        tag: (p.get("tag") || "").trim().toLocaleLowerCase(),
        q: p.get("q") || "",
        sort: sort && SORTS.includes(sort) ? sort : "new",
    };
}

function useDebounced<T>(value: T, ms: number): T {
    const [v, setV] = useState(value);
    useEffect(() => {
        const id = setTimeout(() => setV(value), ms);
        return () => clearTimeout(id);
    }, [value, ms]);
    return v;
}

export function ExploreClientView() {
    const { t, language } = useLanguage();
    // "" = All. Otherwise a tag slug (categories are tags too), e.g. /explore?tag=nature
    const [tag, setTag] = useState("");
    const [query, setQuery] = useState("");
    const [sort, setSort] = useState<ExploreSort>("new");
    const debouncedQuery = useDebounced(query.trim(), 250);
    const listTopRef = useRef<HTMLDivElement>(null);
    const sentinelRef = useRef<HTMLDivElement>(null);
    const [showTop, setShowTop] = useState(false);
    const firstRender = useRef(true);

    useEffect(() => {
        const u = readUrl();
        setTag(u.tag);
        setQuery(u.q);
        setSort(u.sort);
    }, []);

    // Keep tag / q / sort in the URL (shareable, Back-friendly) without a navigation.
    useEffect(() => {
        if (firstRender.current) { firstRender.current = false; return; }
        const p = new URLSearchParams();
        if (tag) p.set("tag", tag);
        if (debouncedQuery) p.set("q", debouncedQuery);
        if (sort !== "new") p.set("sort", sort);
        const qs = p.toString();
        window.history.replaceState(null, "", qs ? `?${qs}` : window.location.pathname);
    }, [tag, debouncedQuery, sort]);

    // Category chips are admin-managed (see /admin/tags).
    const { data: categories } = useQuery({
        queryKey: ["tags", "categories"],
        queryFn: () => api.get<TagWithCount[]>("/api/tags?categories_only=true"),
        staleTime: 60_000,
    });

    const {
        data, isLoading, isError, error, fetchNextPage, hasNextPage,
        isFetchingNextPage, isFetchNextPageError, refetch,
    } = useInfiniteQuery({
        queryKey: ["poems", "explore", tag, debouncedQuery, sort],
        initialPageParam: 1,
        queryFn: ({ pageParam }) => {
            const p = new URLSearchParams({ page: String(pageParam), page_size: String(EXPLORE_PAGE_SIZE), sort });
            if (tag) p.set("tag", tag);
            if (debouncedQuery) p.set("q", debouncedQuery);
            return api.get<ExplorePage>(`/api/poems/explore?${p.toString()}`);
        },
        getNextPageParam: (last) => (last.page * last.page_size < last.total ? last.page + 1 : undefined),
        staleTime: 5 * 60_000, // Back from a poem keeps the loaded pages (and scroll position)
    });

    const poems = useMemo(() => data?.pages.flatMap((p) => p.items) ?? [], [data]);
    const total = data?.pages[0]?.total ?? 0;
    const pagesLoaded = data?.pages.length ?? 0;

    // Infinite scroll: load the next page when the sentinel is ~600px from the viewport.
    // Stops after a failed page load until the user presses retry (no request loop).
    useEffect(() => {
        const el = sentinelRef.current;
        if (!el || typeof IntersectionObserver === "undefined") return;
        const io = new IntersectionObserver(
            (entries) => {
                if (entries.some((e) => e.isIntersecting) && hasNextPage && !isFetchingNextPage && !isFetchNextPageError) {
                    fetchNextPage();
                }
            },
            { rootMargin: "600px 0px" },
        );
        io.observe(el);
        return () => io.disconnect();
    }, [hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage, poems.length]);

    useEffect(() => {
        const onScroll = () => setShowTop(window.scrollY > 800);
        window.addEventListener("scroll", onScroll, { passive: true });
        return () => window.removeEventListener("scroll", onScroll);
    }, []);

    const scrollToList = () => listTopRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
    const changeTag = (slug: string) => { setTag(slug); scrollToList(); };
    const changeSort = (s: ExploreSort) => { setSort(s); scrollToList(); };

    const tabClass = (active: boolean) =>
        `shrink-0 rounded-full px-3.5 py-1.5 text-sm transition-colors sm:rounded-none sm:px-0 sm:py-1 sm:border-b-2 ${active
            ? "bg-maroon text-white font-semibold sm:bg-transparent sm:text-maroon sm:border-maroon"
            : "bg-white border border-gold/15 text-foreground/70 hover:text-maroon sm:bg-transparent sm:border-0 sm:border-b-2 sm:border-transparent"
        }`;
    const isFreeTagSelected = !!tag && !(categories ?? []).some((c) => c.slug === tag);
    const fontClass = language === "roman" ? "font-english" : "font-marathi";

    return (
        <main className="min-h-screen flex flex-col bg-background">
            <Navbar />

            <section className="pt-8 sm:pt-10 pb-16 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full">
                <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between mb-5">
                    <h1 className="text-3xl sm:text-4xl font-serif font-bold text-foreground">{t.explore_title}</h1>
                    <label className="relative block w-full md:max-w-md">
                        <span className="sr-only">{t.explore_search_placeholder}</span>
                        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-foreground/40" />
                        <input
                            type="search"
                            placeholder={t.explore_search_placeholder}
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            className="w-full pl-10 pr-4 py-2.5 bg-white border border-gold/15 rounded-xl focus:outline-none focus:ring-2 focus:ring-maroon/20 focus:border-maroon text-sm"
                        />
                    </label>
                </div>

                {/* Filter tabs (plain text; categories are filters, not shown on rows) */}
                <nav aria-label="Filter by category" className="-mx-4 px-4 sm:mx-0 sm:px-0 flex gap-2 sm:gap-5 overflow-x-auto no-scrollbar border-gold/15 sm:border-b">
                    <button type="button" onClick={() => changeTag("")} className={tabClass(!tag)} aria-pressed={!tag}>
                        {t.cat_all}
                    </button>
                    {(categories ?? []).map((c) => (
                        <button
                            key={c.id}
                            type="button"
                            onClick={() => changeTag(c.slug)}
                            className={`${tabClass(tag === c.slug)} ${fontClass}`}
                            aria-pressed={tag === c.slug}
                        >
                            {(t as any)[`cat_${c.slug}`] || c.name}
                        </button>
                    ))}
                    {isFreeTagSelected && (
                        <button type="button" onClick={() => changeTag("")} className={tabClass(true)} aria-label={t.explore_clear_tag}>
                            #{tag} ✕
                        </button>
                    )}
                </nav>

                <div ref={listTopRef} className="flex items-center justify-between mt-4 mb-1 text-xs scroll-mt-24">
                    <span className="text-foreground/50" data-testid="explore-count">
                        {isLoading ? "" : `${total} ${t.explore_poems_count}`}
                    </span>
                    <label className="flex items-center gap-1.5 text-foreground/70">
                        <span>{t.explore_sort_label}:</span>
                        <select
                            value={sort}
                            onChange={(e) => changeSort(e.target.value as ExploreSort)}
                            className="bg-transparent font-semibold text-foreground focus:outline-none cursor-pointer"
                        >
                            <option value="new">{t.explore_sort_new}</option>
                            <option value="liked">{t.explore_sort_liked}</option>
                            <option value="views">{t.explore_sort_views}</option>
                            <option value="title">{t.explore_sort_title}</option>
                        </select>
                    </label>
                </div>

                {isLoading ? (
                    <div className="grid grid-cols-1 lg:grid-cols-2 lg:gap-x-10" aria-busy="true">
                        {Array.from({ length: 8 }).map((_, i) => <SkeletonRow key={i} />)}
                    </div>
                ) : isError && !data ? (
                    <ErrorLine message={t.explore_load_error} retry={t.explore_retry} onRetry={() => refetch()} detail={(error as Error)?.message} />
                ) : poems.length === 0 ? (
                    <div className="py-20 text-center">
                        <h3 className="text-xl font-serif font-bold text-foreground">{t.explore_no_results_title}</h3>
                        <p className="text-foreground/60 font-english mt-1">{t.explore_no_results_desc}</p>
                    </div>
                ) : (
                    <>
                        <div className="grid grid-cols-1 lg:grid-cols-2 lg:gap-x-10" data-testid="explore-list">
                            {poems.map((poem) => (
                                <PoemRow key={poem.id} poem={poem} onTagClick={changeTag} />
                            ))}
                            {isFetchingNextPage && (<><SkeletonRow /><SkeletonRow /></>)}
                        </div>

                        <div ref={sentinelRef} data-testid="explore-sentinel" className="h-px" />

                        <div className="py-6 text-center text-xs text-foreground/50" aria-live="polite">
                            {isFetchingNextPage ? (
                                <span className="inline-flex items-center gap-2">
                                    <Loader2 className="w-3.5 h-3.5 animate-spin text-maroon" /> {t.explore_loading_more}
                                </span>
                            ) : isFetchNextPageError ? (
                                <ErrorLine message={t.explore_load_error} retry={t.explore_retry} onRetry={() => fetchNextPage()} />
                            ) : !hasNextPage ? (
                                <span data-testid="explore-end">
                                    {t.explore_end.replace("{n}", String(total))}
                                    {pagesLoaded > 1 && (
                                        <>
                                            {" · "}
                                            <button type="button" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })} className="text-maroon hover:underline">
                                                {t.explore_back_to_top} ↑
                                            </button>
                                        </>
                                    )}
                                </span>
                            ) : null}
                        </div>
                    </>
                )}
            </section>

            {showTop && pagesLoaded > 0 && (
                <button
                    type="button"
                    onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
                    aria-label={t.explore_back_to_top}
                    className="fixed bottom-5 right-5 z-40 w-11 h-11 rounded-full bg-white border border-gold/20 shadow-md flex items-center justify-center text-foreground/70 hover:text-maroon"
                >
                    <ArrowUp className="w-5 h-5" />
                </button>
            )}

            <Footer />
        </main>
    );
}

function SkeletonRow() {
    return (
        <div className="border-b border-gold/10 py-3 animate-pulse" data-testid="skeleton-row">
            <div className="flex justify-between"><div className="h-3.5 w-32 rounded bg-gold/10" /><div className="h-3 w-20 rounded bg-gold/10" /></div>
            <div className="mt-2 h-3 w-3/4 rounded bg-gold/10" />
            <div className="mt-2 flex justify-between"><div className="h-2.5 w-24 rounded bg-gold/10" /><div className="h-2.5 w-16 rounded bg-gold/10" /></div>
        </div>
    );
}

function ErrorLine({ message, retry, onRetry, detail }: { message: string; retry: string; onRetry: () => void; detail?: string }) {
    return (
        <div role="alert" className="py-10 text-center text-sm text-foreground/70">
            {message}
            {detail ? <span className="sr-only"> ({detail})</span> : null}
            {" · "}
            <button type="button" onClick={onRetry} className="font-semibold text-maroon hover:underline">{retry}</button>
        </div>
    );
}
