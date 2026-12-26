"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { api } from "@/lib/api";
import { compactNumber } from "@/lib/format";
import { useLanguage } from "@/lib/LanguageContext";

interface Totals { page_views: number; unique_visitors: number; poem_views: number }
export interface AnalyticsSummary {
    today: Totals;
    last_7: Totals;
    last_30: Totals;
    all_time_poem_views: number;
    series: ({ day: string } & Totals)[];
    by_page_group: { page_group: string; page_views: number }[];
    enabled: boolean;
}
export interface TopPoemsResponse {
    days: number;
    items: {
        poem_id: number; title: string; title_roman?: string | null; url_slug?: string | null;
        poet: { id: number; name: string; name_roman?: string | null } | null;
        views_in_range: number; view_count: number; like_count: number;
    }[];
    total: number;
}

const RANGES = [{ days: 7, label: "7 days" }, { days: 30, label: "30 days" }, { days: 0, label: "All time" }];
const GROUP_LABELS: Record<string, string> = {
    home: "Home", explore: "Explore", poem: "Poem pages", poet: "Poet pages", poets: "Poets list",
    submit: "Submit", about: "About", profile: "Profile", other: "Other",
};

/** Admin: website traffic and poem views (backend: /api/admin/analytics/*). */
export function AdminAnalytics() {
    const { language } = useLanguage();
    const roman = language === "roman";
    const [range, setRange] = useState(30);
    const [sort, setSort] = useState<"views" | "likes">("views");

    const summary = useQuery({
        queryKey: ["admin", "analytics", "summary"],
        queryFn: () => api.get<AnalyticsSummary>("/api/admin/analytics/summary?days=30"),
    });
    const top = useQuery({
        queryKey: ["admin", "analytics", "poems", range, sort],
        queryFn: () => api.get<TopPoemsResponse>(`/api/admin/analytics/poems?days=${range}&sort=${sort}&page_size=25`),
    });

    const s = summary.data;
    return (
        <main className="min-h-screen flex flex-col bg-background">
            <Navbar />
            <section className="flex-1 max-w-6xl mx-auto w-full px-4 py-8 sm:py-10 font-english">
                <div className="flex items-baseline justify-between gap-3">
                    <h1 className="text-2xl font-bold text-foreground">Analytics</h1>
                    <Link href="/admin" className="text-sm text-foreground/50 hover:text-maroon">← Submissions</Link>
                </div>
                <p className="mt-1 text-xs text-foreground/50">
                    Anonymous counts, no cookies. A poem view counts once per visitor per day after 3 seconds on the page. Admin visits and bots are not counted. Days are India time.
                </p>

                {summary.isLoading ? (
                    <div className="py-16 flex justify-center"><Loader2 className="w-6 h-6 text-maroon animate-spin" /></div>
                ) : summary.error ? (
                    <p role="alert" className="py-10 text-sm text-red-700">Couldn't load analytics: {(summary.error as Error).message}</p>
                ) : s ? (
                    <>
                        {!s.enabled && (
                            <p role="alert" className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
                                View counting is off: set the <code>ANALYTICS_SECRET</code> secret on the Space.
                            </p>
                        )}

                        <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-3" data-testid="stat-blocks">
                            <StatBlock title="Today" t={s.today} />
                            <StatBlock title="Last 7 days" t={s.last_7} />
                            <StatBlock title="Last 30 days" t={s.last_30} />
                        </div>
                        <p className="mt-2 text-xs text-foreground/50">All-time poem views: <strong className="text-foreground/80">{s.all_time_poem_views.toLocaleString("en-IN")}</strong>. Unique visitors are counted per day (they can't be added up across days).</p>

                        <h2 className="mt-8 text-sm font-semibold text-foreground">Last 30 days</h2>
                        <TrafficChart series={s.series} />

                        <h2 className="mt-8 text-sm font-semibold text-foreground">Page views by section (30 days)</h2>
                        <GroupBars groups={s.by_page_group} />
                    </>
                ) : null}

                <div className="mt-10 flex flex-wrap items-center justify-between gap-3">
                    <h2 className="text-sm font-semibold text-foreground">Top poems</h2>
                    <div className="flex items-center gap-4 text-sm">
                        <div role="tablist" aria-label="Range" className="flex gap-3">
                            {RANGES.map((r) => (
                                <button key={r.days} role="tab" aria-selected={range === r.days} onClick={() => setRange(r.days)}
                                    className={range === r.days ? "font-semibold text-maroon border-b-2 border-maroon" : "text-foreground/60 hover:text-maroon"}>
                                    {r.label}
                                </button>
                            ))}
                        </div>
                        <label className="flex items-center gap-1 text-foreground/60">
                            Sort
                            <select value={sort} onChange={(e) => setSort(e.target.value as "views" | "likes")} className="bg-transparent font-semibold text-foreground">
                                <option value="views">Views</option>
                                <option value="likes">Likes</option>
                            </select>
                        </label>
                    </div>
                </div>

                {top.isLoading ? (
                    <div className="py-10 flex justify-center"><Loader2 className="w-5 h-5 text-maroon animate-spin" /></div>
                ) : top.data && top.data.items.length ? (
                    <table className="mt-3 w-full text-sm" data-testid="top-poems">
                        <thead>
                            <tr className="text-left text-[11px] uppercase tracking-wide text-foreground/45 border-b border-gold/15">
                                <th className="py-2 pr-2 w-8">#</th>
                                <th className="py-2 pr-2">Poem</th>
                                <th className="py-2 pr-2 text-right">{range ? `Views (${range} d)` : "Views"}</th>
                                <th className="py-2 pr-2 text-right hidden sm:table-cell">All time</th>
                                <th className="py-2 text-right">Likes</th>
                            </tr>
                        </thead>
                        <tbody>
                            {top.data.items.map((p, i) => (
                                <tr key={p.poem_id} className="border-b border-gold/10">
                                    <td className="py-2 pr-2 text-foreground/40">{i + 1}</td>
                                    <td className="py-2 pr-2 min-w-0">
                                        <Link href={`/poem/${p.url_slug || p.poem_id}`} className={`font-semibold text-foreground hover:text-maroon ${roman ? "" : "font-marathi"}`}>
                                            {roman ? p.title_roman || p.title : p.title}
                                        </Link>
                                        {p.poet && <span className="text-foreground/50"> · {roman ? p.poet.name_roman || p.poet.name : p.poet.name}</span>}
                                    </td>
                                    <td className="py-2 pr-2 text-right font-semibold">{p.views_in_range.toLocaleString("en-IN")}</td>
                                    <td className="py-2 pr-2 text-right text-foreground/60 hidden sm:table-cell">{p.view_count.toLocaleString("en-IN")}</td>
                                    <td className="py-2 text-right text-foreground/60">{p.like_count}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                ) : (
                    <p className="py-8 text-sm text-foreground/50">No poems yet.</p>
                )}
            </section>
            <Footer />
        </main>
    );
}

function StatBlock({ title, t }: { title: string; t: Totals }) {
    return (
        <div className="rounded-xl border border-gold/15 bg-white px-4 py-3" data-testid={`stat-${title}`}>
            <div className="text-xs text-foreground/50">{title}</div>
            <dl className="mt-1 grid grid-cols-3 gap-2">
                <Stat label="Page views" value={t.page_views} />
                <Stat label="Visitors" value={t.unique_visitors} />
                <Stat label="Poem views" value={t.poem_views} />
            </dl>
        </div>
    );
}

function Stat({ label, value }: { label: string; value: number }) {
    return (
        <div>
            <dt className="text-[11px] text-foreground/45">{label}</dt>
            <dd className="text-lg font-bold text-foreground" title={value.toLocaleString("en-IN")}>{compactNumber(value)}</dd>
        </div>
    );
}

/** Inline SVG line chart: page views (maroon) and poem views (gold). No chart library. */
export function TrafficChart({ series }: { series: AnalyticsSummary["series"] }) {
    const W = 600, H = 140, P = 6;
    const max = Math.max(1, ...series.map((d) => Math.max(d.page_views, d.poem_views)));
    const x = (i: number) => P + (i * (W - 2 * P)) / Math.max(1, series.length - 1);
    const y = (v: number) => H - P - (v * (H - 2 * P)) / max;
    const line = (key: "page_views" | "poem_views") => series.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(d[key]).toFixed(1)}`).join(" ");
    const first = series[0]?.day, last = series[series.length - 1]?.day;
    return (
        <div className="mt-2 rounded-xl border border-gold/15 bg-white p-3">
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-36" role="img" aria-label="Page views and poem views per day" data-testid="traffic-chart">
                <line x1={P} x2={W - P} y1={H - P} y2={H - P} stroke="#EFEAE0" />
                <path d={line("page_views")} fill="none" stroke="#7A1F2B" strokeWidth={2} />
                <path d={line("poem_views")} fill="none" stroke="#C98A1B" strokeWidth={2} strokeDasharray="4 3" />
            </svg>
            <div className="mt-1 flex justify-between text-[11px] text-foreground/45">
                <span>{first}</span>
                <span className="flex gap-3">
                    <span><span className="inline-block w-3 h-0.5 bg-[#7A1F2B] align-middle mr-1" />Page views</span>
                    <span><span className="inline-block w-3 h-0.5 bg-[#C98A1B] align-middle mr-1" />Poem views</span>
                    <span>max {max}/day</span>
                </span>
                <span>{last}</span>
            </div>
        </div>
    );
}

function GroupBars({ groups }: { groups: AnalyticsSummary["by_page_group"] }) {
    if (!groups.length) return <p className="mt-2 text-sm text-foreground/50">No page views yet.</p>;
    const max = Math.max(...groups.map((g) => g.page_views));
    return (
        <ul className="mt-2 space-y-1.5" data-testid="page-groups">
            {groups.map((g) => (
                <li key={g.page_group} className="flex items-center gap-3 text-sm">
                    <span className="w-28 shrink-0 text-foreground/70">{GROUP_LABELS[g.page_group] ?? g.page_group}</span>
                    <span className="h-2 rounded bg-maroon/70" style={{ width: `${Math.max(2, (g.page_views / max) * 100)}%`, maxWidth: "60%" }} />
                    <span className="text-foreground/60">{g.page_views.toLocaleString("en-IN")}</span>
                </li>
            ))}
        </ul>
    );
}

/** Small panel for the admin poem page: all-time views + 30-day sparkline. */
export function PoemViewsPanel({ poemId }: { poemId: number }) {
    const { data } = useQuery({
        queryKey: ["admin", "analytics", "poem", poemId],
        queryFn: () => api.get<{ view_count: number; views_in_range: number; series: { day: string; views: number }[] }>(
            `/api/admin/analytics/poems/${poemId}?days=30`),
    });
    if (!data) return null;
    const max = Math.max(1, ...data.series.map((d) => d.views));
    return (
        <div className="mt-3 inline-flex items-center gap-3 rounded-lg border border-gold/15 bg-white px-3 py-1.5 text-xs font-english text-foreground/60" data-testid="poem-views-panel">
            <span><strong className="text-foreground">{data.view_count.toLocaleString("en-IN")}</strong> views · {data.views_in_range} in 30 days</span>
            <span className="flex items-end gap-px h-4" aria-hidden="true">
                {data.series.map((d) => (
                    <span key={d.day} className="w-1 bg-maroon/60" style={{ height: `${Math.max(1, (d.views / max) * 16)}px` }} />
                ))}
            </span>
        </div>
    );
}
