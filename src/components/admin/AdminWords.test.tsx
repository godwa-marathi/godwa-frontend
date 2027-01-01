import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { QueueWord, WordQueueResponse, EnrichJobsResponse } from "./wordQueue";

const { apiGet, apiPost, apiPatch } = vi.hoisted(() => ({ apiGet: vi.fn(), apiPost: vi.fn(), apiPatch: vi.fn() }));
vi.mock("@/lib/api", () => ({ api: { get: apiGet, post: apiPost, patch: apiPatch } }));
vi.mock("@/components/Navbar", () => ({ Navbar: () => null }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));
vi.mock("next/link", () => ({ default: ({ href, children, ...r }: any) => <a href={href} {...r}>{children}</a> }));

import { AdminWords } from "./AdminWords";
import { editPatch, enrichSplit } from "./wordQueue";

function word(id: number, extra: Partial<QueueWord> = {}): QueueWord {
    return {
        id, devnagri: `शब्द${id}`, inscript: `shabda${id}`, root_word: null, definition_en: null, definition_mr: null,
        gender: null, pronunciation: null, status: "tokenized", in_dictionary: false, has_meaning: false,
        poem_count: 2, poems: [{ id: 10, title: "पाऊस", url_slug: "paus", status: "approved" }], ...extra,
    };
}

const counts = { needs_meaning: 412, tokenized: 1130, analyzed: 860, approved: 796, ignored: 3, all: 2786 };
let queue: Record<string, QueueWord[]>;
let jobs: EnrichJobsResponse;

function wrap() {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } } });
    return render(<QueryClientProvider client={qc}><AdminWords /></QueryClientProvider>);
}

const rows = () => screen.getAllByTestId("word-row");
const queueCalls = () => apiGet.mock.calls.map((c) => String(c[0])).filter((u) => u.startsWith("/api/admin/words/queue"))
    .map((u) => new URLSearchParams(u.split("?")[1]));

beforeEach(() => {
    apiGet.mockReset(); apiPost.mockReset(); apiPatch.mockReset();
    queue = {
        needs_meaning: Array.from({ length: 25 }, (_, i) => word(i + 1)),
        ignored: [word(99, { devnagri: "ABC", status: "ignored" })],
    };
    jobs = { jobs: [], active: false };
    apiGet.mockImplementation((url: string) => {
        if (url.startsWith("/api/admin/word-enrich-jobs")) return Promise.resolve(jobs);
        const view = new URLSearchParams(url.split("?")[1]).get("view") || "needs_meaning";
        const items = queue[view] ?? [];
        return Promise.resolve({ view, items, total: items.length, page: 1, page_size: 50, counts } as WordQueueResponse);
    });
    apiPost.mockImplementation((url: string, body: any) => {
        if (url === "/api/admin/word-enrich-jobs") return Promise.resolve({ job: { id: 5, total: body.word_ids.length }, skipped: [] });
        if (url === "/api/admin/words/bulk") return Promise.resolve({ ok: body.word_ids.length, failed: 0 });
        return Promise.resolve({ changed: true });
    });
    apiPatch.mockResolvedValue({});
});

describe("Admin words page", () => {
    it("shows counts, tabs and rows with meanings and poems", async () => {
        wrap();
        await waitFor(() => expect(rows()).toHaveLength(25));
        expect(screen.getByTestId("words-summary").textContent).toBe("412 need a meaning · 2,786 total");
        expect(screen.getByRole("tab", { name: "Needs meaning 412" }).getAttribute("aria-selected")).toBe("true");
        expect(screen.getByRole("tab", { name: "Not a word 3" })).toBeTruthy();
        const first = rows()[0];
        expect(within(first).getByText("शब्द1")).toBeTruthy();
        expect(within(first).getAllByText("No meaning yet").length).toBeGreaterThan(0);
        expect(within(first).getByText("पाऊस").closest("a")?.getAttribute("href")).toBe("/admin/submissions/10");
    });

    it("tab and search change the query", async () => {
        const user = userEvent.setup();
        wrap();
        await waitFor(() => expect(rows()).toHaveLength(25));
        await user.click(screen.getByRole("tab", { name: "Not a word 3" }));
        await waitFor(() => expect(queueCalls().at(-1)?.get("view")).toBe("ignored"));
        await user.type(screen.getByRole("searchbox"), "पाणी");
        await waitFor(() => expect(queueCalls().at(-1)?.get("q")).toBe("पाणी"));
        expect(queueCalls().at(-1)?.get("page")).toBe("1");
    });

    it("inline edit saves only changed fields, then approves", async () => {
        const user = userEvent.setup();
        wrap();
        await waitFor(() => expect(rows()).toHaveLength(25));
        await user.click(within(rows()[0]).getByRole("button", { name: "Edit" }));
        const editor = screen.getByTestId("word-editor");
        await user.type(within(editor).getByLabelText("English meaning"), "evening");
        await user.click(within(editor).getByRole("button", { name: "Save & approve" }));
        await waitFor(() => expect(apiPatch).toHaveBeenCalledWith("/api/admin/words/1", { definition_en: "evening" }));
        await waitFor(() => expect(apiPost).toHaveBeenCalledWith("/api/admin/words/1/approve", {}));
        await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Saved and approved"));
    });

    it("bulk AI fill shows the batch split and schedules a job", async () => {
        const user = userEvent.setup();
        wrap();
        await waitFor(() => expect(rows()).toHaveLength(25));
        await user.click(screen.getByRole("checkbox", { name: "Select all" }));
        const bar = screen.getByRole("region", { name: "Bulk actions" });
        expect(within(bar).getByText("25 selected")).toBeTruthy();
        await user.click(within(bar).getByRole("button", { name: "Fill meanings with AI" }));
        expect(screen.getByTestId("enrich-split").textContent).toBe("Runs in 2 batches of up to 20: batch 1 = 20, batch 2 = 5.");
        expect(apiPost).not.toHaveBeenCalled();
        await user.click(screen.getByRole("button", { name: "Schedule AI fill" }));
        await waitFor(() => expect(apiPost).toHaveBeenCalledWith("/api/admin/word-enrich-jobs",
            { word_ids: Array.from({ length: 25 }, (_, i) => i + 1) }));
        await waitFor(() => expect(screen.getByRole("status").textContent).toContain("AI fill scheduled for 25 words"));
    });

    it("bulk mark as not a word and bulk approve", async () => {
        const user = userEvent.setup();
        wrap();
        await waitFor(() => expect(rows()).toHaveLength(25));
        await user.click(screen.getByRole("checkbox", { name: "Select शब्द1" }));
        await user.click(screen.getByRole("checkbox", { name: "Select शब्द2" }));
        const bar = screen.getByRole("region", { name: "Bulk actions" });
        await user.click(within(bar).getByRole("button", { name: "Mark as not a word" }));
        await waitFor(() => expect(apiPost).toHaveBeenCalledWith("/api/admin/words/bulk", { action: "ignore", word_ids: [1, 2] }));
        await user.click(screen.getByRole("checkbox", { name: "Select शब्द3" }));
        await user.click(within(screen.getByRole("region", { name: "Bulk actions" })).getByRole("button", { name: "Approve" }));
        await waitFor(() => expect(apiPost).toHaveBeenCalledWith("/api/admin/words/bulk", { action: "approve", word_ids: [3] }));
    });

    it("row menu marks a word as not a word with Undo, and restores in the Not a word tab", async () => {
        const user = userEvent.setup();
        wrap();
        await waitFor(() => expect(rows()).toHaveLength(25));
        await user.click(screen.getByRole("button", { name: "More actions for शब्द4" }));
        await user.click(await screen.findByRole("button", { name: "Mark as not a word" }));
        await waitFor(() => expect(apiPost).toHaveBeenCalledWith("/api/admin/words/4/ignore", {}));
        await user.click(await screen.findByRole("button", { name: "Undo" }));
        await waitFor(() => expect(apiPost).toHaveBeenCalledWith("/api/admin/words/4/unignore", {}));

        await user.click(screen.getByRole("tab", { name: "Not a word 3" }));
        await waitFor(() => expect(rows()).toHaveLength(1));
        expect(within(rows()[0]).queryByRole("button", { name: "AI fill" })).toBeNull();
        await user.click(screen.getByRole("button", { name: "More actions for ABC" }));
        await user.click(await screen.findByRole("button", { name: "Restore as a word" }));
        await waitFor(() => expect(apiPost).toHaveBeenCalledWith("/api/admin/words/99/unignore", {}));
    });

    it("single AI fill schedules a one-word job", async () => {
        const user = userEvent.setup();
        wrap();
        await waitFor(() => expect(rows()).toHaveLength(25));
        await user.click(within(rows()[1]).getByRole("button", { name: "AI fill" }));
        await waitFor(() => expect(apiPost).toHaveBeenCalledWith("/api/admin/word-enrich-jobs", { word_ids: [2] }));
    });

    it("shows AI fill progress while a job runs", async () => {
        jobs = {
            active: true,
            jobs: [{
                id: 5, status: "running", total: 45, batch_size: 20, created_at: null, created_by: null,
                counts: { queued: 25, running: 0, done: 18, failed: 2, cancelled: 0 },
                batches: [
                    { batch_no: 1, status: "done", items: [] },
                    { batch_no: 2, status: "running", items: [] },
                    { batch_no: 3, status: "queued", items: [] },
                ],
            }],
        };
        wrap();
        const strip = await screen.findByTestId("enrich-progress");
        expect(strip.textContent).toContain("AI fill: 20 of 45 words done · batch 2 of 3 running · 2 failed");
        await userEvent.setup().click(within(strip).getByRole("button", { name: "Cancel queued" }));
        await waitFor(() => expect(apiPost).toHaveBeenCalledWith("/api/admin/word-enrich-jobs/5/cancel", {}));
    });
});

describe("helpers", () => {
    it("splits into batches of 20", () => {
        expect(enrichSplit(45)).toEqual([20, 20, 5]);
        expect(enrichSplit(20)).toEqual([20]);
        expect(enrichSplit(3)).toEqual([3]);
    });

    it("builds a patch of changed fields and clears emptied ones", () => {
        const base = { definition_en: "a", definition_mr: "", root_word: "र", gender: "", pronunciation: "", inscript: "x" };
        expect(editPatch(base, { ...base, definition_en: " b ", root_word: "" })).toEqual({ definition_en: "b", root_word: null });
        expect(editPatch(base, base)).toEqual({});
    });
});
