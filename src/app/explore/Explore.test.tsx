import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { LanguageProvider } from "@/lib/LanguageContext";
import type { ExplorePoem } from "@/lib/types";

const { apiGet } = vi.hoisted(() => ({ apiGet: vi.fn() }));
vi.mock("@/lib/api", () => ({ api: { get: apiGet } }));
vi.mock("@/components/Navbar", () => ({ Navbar: () => null }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));
vi.mock("next/link", () => ({
    default: ({ href, children, ...rest }: any) => <a href={href} {...rest}>{children}</a>,
}));

import { ExploreClientView } from "./ExploreClientView";
import { PoemRow, compactNumber } from "@/components/PoemRow";

// ---- IntersectionObserver stub: tests decide when the sentinel "comes into view".
let ioCallbacks: Array<(entries: any[]) => void> = [];
class FakeIO {
    cb: (entries: any[]) => void;
    constructor(cb: (entries: any[]) => void) { this.cb = cb; ioCallbacks.push(cb); }
    observe() {}
    disconnect() { ioCallbacks = ioCallbacks.filter((c) => c !== this.cb); }
    unobserve() {}
}
function sentinelVisible() {
    act(() => { ioCallbacks.forEach((cb) => cb([{ isIntersecting: true }])); });
}

function poem(id: number, extra: Partial<ExplorePoem> = {}): ExplorePoem {
    return {
        id, url_slug: `p-${id}`, title: `कविता ${id}`, title_roman: `Kavita ${id}`,
        first_line: `पहिली ओळ ${id}`, first_line_roman: `Pahili ol ${id}`,
        poet: { id: 100 + id, name: `कवी ${id}`, name_roman: `Kavi ${id}` },
        tags: [], tag_count: 0, like_count: 0, view_count: null, ...extra,
    };
}

function page(items: ExplorePoem[], pageNo: number, total: number) {
    return { items, total, page: pageNo, page_size: 30 };
}

function renderExplore() {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
    return render(
        <QueryClientProvider client={qc}>
            <LanguageProvider>
                <ExploreClientView />
            </LanguageProvider>
        </QueryClientProvider>
    );
}

function exploreCalls(): URLSearchParams[] {
    return apiGet.mock.calls
        .map((c) => String(c[0]))
        .filter((u) => u.startsWith("/api/poems/explore"))
        .map((u) => new URLSearchParams(u.split("?")[1]));
}

beforeEach(() => {
    localStorage.clear();
    window.history.replaceState(null, "", "/explore");
    ioCallbacks = [];
    (globalThis as any).IntersectionObserver = FakeIO;
    apiGet.mockReset();
});

describe("PoemRow", () => {
    it("shows title and poet on one line, first line, tags +N and likes·views together", () => {
        render(
            <LanguageProvider>
                <PoemRow poem={poem(1, {
                    tags: [{ name: "पाऊस", slug: "rain" }, { name: "ऋतू", slug: "season" }],
                    tag_count: 4, like_count: 24, view_count: 1234,
                })} />
            </LanguageProvider>
        );
        const row = screen.getByTestId("poem-row");
        const titleLine = row.firstElementChild as HTMLElement;
        expect(within(titleLine).getByText("कविता 1")).toBeTruthy();
        expect(within(titleLine).getByTestId("poem-row-poet").textContent).toBe("कवी 1");
        expect(screen.getByText("पहिली ओळ 1")).toBeTruthy();
        expect(screen.getByText("#पाऊस")).toBeTruthy();
        expect(screen.getByText("+2")).toBeTruthy();
        expect(screen.getByTestId("poem-row-stats").textContent).toBe("♥ 24 · ◎ 1.2k");
        expect(screen.getByText("कविता 1").closest("a")?.getAttribute("href")).toBe("/poem/p-1");
    });

    it("hides views until they exist and never shows a category", () => {
        render(<LanguageProvider><PoemRow poem={poem(2, { like_count: 3 })} /><PoemRow poem={poem(4, { like_count: 1, view_count: 0 })} /></LanguageProvider>);
        expect(screen.getAllByTestId("poem-row-stats").map((e) => e.textContent)).toEqual(["♥ 3", "♥ 1"]);
        expect(screen.queryByText(/◎/)).toBeNull();
    });

    it("uses the roman script when the language is roman", () => {
        localStorage.setItem("godwa_language", "roman");
        render(<LanguageProvider><PoemRow poem={poem(3)} /></LanguageProvider>);
        expect(screen.getByText("Kavita 3")).toBeTruthy();
        expect(screen.getByText("Pahili ol 3")).toBeTruthy();
        expect(screen.getByText("Kavi 3")).toBeTruthy();
    });

    it("formats counts", () => {
        expect(compactNumber(999)).toBe("999");
        expect(compactNumber(1000)).toBe("1k");
        expect(compactNumber(12_500)).toBe("13k");
    });
});

describe("Explore page", () => {
    function mockPages(total: number, perPage = 30) {
        apiGet.mockImplementation((url: string) => {
            if (url.startsWith("/api/tags")) return Promise.resolve([{ id: 1, name: "निसर्ग", slug: "nature", is_category: true, poem_count: 3 }]);
            const p = new URLSearchParams(url.split("?")[1]);
            const n = Number(p.get("page"));
            const start = (n - 1) * perPage;
            const items = Array.from({ length: Math.max(0, Math.min(perPage, total - start)) }, (_, i) => poem(start + i + 1));
            return Promise.resolve(page(items, n, total));
        });
    }

    it("loads page 1, then page 2 when the sentinel is reached, then shows the end marker", async () => {
        mockPages(45);
        renderExplore();
        await waitFor(() => expect(screen.getAllByTestId("poem-row")).toHaveLength(30));
        expect(screen.getByTestId("explore-count").textContent).toContain("45");

        sentinelVisible();
        await waitFor(() => expect(screen.getAllByTestId("poem-row")).toHaveLength(45));
        expect(exploreCalls().map((p) => p.get("page"))).toEqual(["1", "2"]);
        expect(screen.getByTestId("explore-end").textContent).toContain("45");

        sentinelVisible(); // nothing more to load
        await new Promise((r) => setTimeout(r, 20));
        expect(exploreCalls()).toHaveLength(2);
    });

    it("renders two columns on wide screens via the grid classes", async () => {
        mockPages(2);
        renderExplore();
        await waitFor(() => expect(screen.getByTestId("explore-list")).toBeTruthy());
        expect(screen.getByTestId("explore-list").className).toContain("lg:grid-cols-2");
    });

    it("stops auto-loading after a failed page and retries on request", async () => {
        let failPage2 = true;
        apiGet.mockImplementation((url: string) => {
            if (url.startsWith("/api/tags")) return Promise.resolve([]);
            const n = Number(new URLSearchParams(url.split("?")[1]).get("page"));
            if (n === 2 && failPage2) return Promise.reject(new Error("boom"));
            return Promise.resolve(page(Array.from({ length: n === 1 ? 30 : 5 }, (_, i) => poem((n - 1) * 30 + i + 1)), n, 35));
        });
        renderExplore();
        await waitFor(() => expect(screen.getAllByTestId("poem-row")).toHaveLength(30));
        sentinelVisible();
        await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
        sentinelVisible(); // must not loop
        await new Promise((r) => setTimeout(r, 20));
        expect(exploreCalls().filter((p) => p.get("page") === "2")).toHaveLength(1);

        failPage2 = false;
        await userEvent.setup().click(screen.getByRole("button", { name: "पुन्हा प्रयत्न करा" }));
        await waitFor(() => expect(screen.getAllByTestId("poem-row")).toHaveLength(35));
    });

    it("tag, sort and search change the query and start again from page 1", async () => {
        mockPages(3);
        const user = userEvent.setup();
        renderExplore();
        await waitFor(() => expect(screen.getAllByTestId("poem-row")).toHaveLength(3));

        await user.click(await screen.findByRole("button", { name: "निसर्ग" }));
        await waitFor(() => expect(exploreCalls().at(-1)?.get("tag")).toBe("nature"));
        expect(exploreCalls().at(-1)?.get("page")).toBe("1");
        expect(window.location.search).toContain("tag=nature");

        await user.selectOptions(screen.getByRole("combobox"), "liked");
        await waitFor(() => expect(exploreCalls().at(-1)?.get("sort")).toBe("liked"));
        await user.selectOptions(screen.getByRole("combobox"), "सर्वाधिक वाचलेल्या"); // Most read
        await waitFor(() => expect(exploreCalls().at(-1)?.get("sort")).toBe("views"));
        expect(window.location.search).toContain("sort=views");

        await user.type(screen.getByRole("searchbox"), "पाऊस");
        await waitFor(() => expect(exploreCalls().at(-1)?.get("q")).toBe("पाऊस"));
        expect(exploreCalls().at(-1)?.get("page")).toBe("1");
    });

    it("clicking a tag on a row filters by it", async () => {
        apiGet.mockImplementation((url: string) => {
            if (url.startsWith("/api/tags")) return Promise.resolve([]);
            return Promise.resolve(page([poem(1, { tags: [{ name: "पाऊस", slug: "rain" }], tag_count: 1 })], 1, 1));
        });
        renderExplore();
        await userEvent.setup().click(await screen.findByText("#पाऊस"));
        await waitFor(() => expect(exploreCalls().at(-1)?.get("tag")).toBe("rain"));
    });

    it("reads tag/q/sort deep links from the URL", async () => {
        window.history.replaceState(null, "", "/explore?tag=nature&sort=title");
        mockPages(1);
        renderExplore();
        await waitFor(() => expect(exploreCalls().some((p) => p.get("tag") === "nature" && p.get("sort") === "title")).toBe(true));
    });

    it("shows the empty state and has no dead filter button", async () => {
        mockPages(0);
        renderExplore();
        await waitFor(() => expect(screen.getByText("कोणत्याही कविता सापडल्या नाहीत")).toBeTruthy());
        expect(screen.queryByText("फिल्टर")).toBeNull();
    });
});
