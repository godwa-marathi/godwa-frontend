import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const { apiGet } = vi.hoisted(() => ({ apiGet: vi.fn() }));
vi.mock("@/lib/api", () => ({ api: { get: apiGet } }));
vi.mock("@/components/Navbar", () => ({ Navbar: () => null }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));
vi.mock("next/link", () => ({ default: ({ href, children, ...r }: any) => <a href={href} {...r}>{children}</a> }));

import { AdminAnalytics, PoemViewsPanel } from "./AdminAnalytics";

const totals = (p: number, u: number, v: number) => ({ page_views: p, unique_visitors: u, poem_views: v });
const summary = {
    today: totals(4, 2, 2), last_7: totals(10, 5, 6), last_30: totals(1500, 300, 900),
    all_time_poem_views: 900,
    series: Array.from({ length: 30 }, (_, i) => ({ day: `2026-10-${String(i + 1).padStart(2, "0")}`, ...totals(i, 1, i % 3) })),
    by_page_group: [{ page_group: "poem", page_views: 800 }, { page_group: "home", page_views: 300 }],
    enabled: true,
};
const poems = (days: number) => ({
    days, total: 2,
    items: [
        { poem_id: 1, title: "पाऊस", title_roman: "Paus", url_slug: "paus", poet: { id: 1, name: "कवी" }, views_in_range: days === 7 ? 3 : 30, view_count: 40, like_count: 2 },
        { poem_id: 2, title: "वाट", url_slug: null, poet: null, views_in_range: 1, view_count: 9, like_count: 5 },
    ],
});

function wrap(ui: React.ReactElement) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
    return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

beforeEach(() => {
    apiGet.mockReset();
    apiGet.mockImplementation((url: string) => {
        if (url.startsWith("/api/admin/analytics/summary")) return Promise.resolve(summary);
        if (url.startsWith("/api/admin/analytics/poems/")) {
            return Promise.resolve({ view_count: 40, views_in_range: 12, series: [{ day: "2026-11-04", views: 3 }] });
        }
        const days = Number(new URLSearchParams(url.split("?")[1]).get("days"));
        return Promise.resolve(poems(days));
    });
});

describe("Admin analytics", () => {
    it("shows today / 7 / 30 day totals, the chart and page groups", async () => {
        wrap(<AdminAnalytics />);
        await waitFor(() => expect(screen.getByTestId("stat-blocks")).toBeTruthy());
        const today = screen.getByTestId("stat-Today");
        expect(within(today).getByText("4")).toBeTruthy();
        expect(within(screen.getByTestId("stat-Last 30 days")).getByText("1.5k")).toBeTruthy();
        expect(screen.getByText(/All-time poem views/).textContent).toContain("900");
        expect(screen.getByTestId("traffic-chart").querySelectorAll("path")).toHaveLength(2);
        expect(within(screen.getByTestId("page-groups")).getByText("Poem pages")).toBeTruthy();
    });

    it("lists top poems and switches range and sort", async () => {
        const user = userEvent.setup();
        wrap(<AdminAnalytics />);
        const table = await screen.findByTestId("top-poems");
        expect(within(table).getByText("पाऊस").closest("a")?.getAttribute("href")).toBe("/poem/paus");
        expect(within(table).getByText("वाट").closest("a")?.getAttribute("href")).toBe("/poem/2");
        expect(within(table).getByText("30")).toBeTruthy();

        await user.click(screen.getByRole("tab", { name: "7 days" }));
        await waitFor(() => expect(apiGet).toHaveBeenCalledWith(expect.stringContaining("days=7&sort=views")));
        await user.selectOptions(screen.getByRole("combobox"), "likes");
        await waitFor(() => expect(apiGet).toHaveBeenCalledWith(expect.stringContaining("days=7&sort=likes")));
        await user.click(screen.getByRole("tab", { name: "All time" }));
        await waitFor(() => expect(apiGet).toHaveBeenCalledWith(expect.stringContaining("days=0&sort=likes")));
    });

    it("warns when counting is switched off", async () => {
        apiGet.mockImplementation((url: string) =>
            Promise.resolve(url.includes("summary") ? { ...summary, enabled: false } : poems(30)));
        wrap(<AdminAnalytics />);
        expect((await screen.findByRole("alert")).textContent).toContain("ANALYTICS_SECRET");
    });

    it("poem views panel shows totals", async () => {
        wrap(<PoemViewsPanel poemId={1} />);
        expect((await screen.findByTestId("poem-views-panel")).textContent).toContain("40 views · 12 in 30 days");
    });
});
