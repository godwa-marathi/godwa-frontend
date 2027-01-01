import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { AdminSuggestion, SuggestionListResponse } from "./suggestionQueue";

const { apiGet, apiPost } = vi.hoisted(() => ({ apiGet: vi.fn(), apiPost: vi.fn() }));
vi.mock("@/lib/api", () => ({ api: { get: apiGet, post: apiPost } }));
vi.mock("@/components/Navbar", () => ({ Navbar: () => null }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));
vi.mock("next/link", () => ({ default: ({ href, children, ...r }: any) => <a href={href} {...r}>{children}</a> }));

import { AdminSuggestions } from "./AdminSuggestions";
import { diffParts } from "./suggestionQueue";

function sug(id: number, extra: Partial<AdminSuggestion> = {}): AdminSuggestion {
    return {
        id, target_type: "word", kind: "add_meaning", field: "definition_en", line_no: null, status: "pending",
        word: { id: 5, devnagri: "गोडवा" }, word_text: "गोडवा", poem: null, old_value: null, new_value: "sweetness",
        applied_value: null, current_value: "", default_mode: "replace", stale: false,
        suggested_by: { id: 2, name: "Asha K." }, created_at: "2027-01-01T10:00:00", reviewed_by: null, reviewed_at: null,
        ...extra,
    };
}

const counts = { pending: 2, accepted: 1, rejected: 0, all: 3 };
let lists: Record<string, AdminSuggestion[]>;

function wrap() {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } } });
    return render(<QueryClientProvider client={qc}><AdminSuggestions /></QueryClientProvider>);
}

const cards = () => screen.getAllByTestId("suggestion");
const listCalls = () => apiGet.mock.calls.map((c) => new URLSearchParams(String(c[0]).split("?")[1]));

beforeEach(() => {
    apiGet.mockReset(); apiPost.mockReset();
    lists = {
        pending: [
            sug(1),
            sug(2, {
                target_type: "poem", kind: "correction", field: "line", line_no: 2, word: null, word_text: null,
                poem: { id: 9, title: "प्रेम", url_slug: "prem" }, old_value: "मी गोड्वा शोधला", new_value: "मी गोडवा शोधला",
            }),
        ],
        accepted: [sug(3, {
            status: "accepted", reviewed_by: { id: 1, name: "Godwa Admin" }, reviewed_at: "2027-01-02T09:30:00",
            applied_value: "sweetness; sweet taste",
        })],
    };
    apiGet.mockImplementation((url: string) => {
        const status = new URLSearchParams(url.split("?")[1]).get("status") || "pending";
        const items = lists[status] ?? [];
        return Promise.resolve({ status, items, total: items.length, page: 1, page_size: 50, counts } as SuggestionListResponse);
    });
    apiPost.mockImplementation((url: string) =>
        Promise.resolve(url.endsWith("/bulk") ? { done: [1, 2], failed: [], retokenize_poem_ids: [] } : { retokenize: false }));
});

describe("diffParts", () => {
    it("isolates the changed middle", () => {
        expect(diffParts("मी गोड्वा शोधला", "मी गोडवा शोधला")).toEqual({ prefix: "मी गोड", removed: "्", added: "", suffix: "वा शोधला" });
        expect(diffParts("abc", "abc")).toEqual({ prefix: "abc", removed: "", added: "", suffix: "" });
    });
});

describe("Admin suggestions page", () => {
    it("lists pending suggestions with counts, diff and who suggested", async () => {
        wrap();
        await waitFor(() => expect(cards()).toHaveLength(2));
        expect(screen.getByTestId("suggestions-summary").textContent).toBe("2 pending · 3 total");
        expect(screen.getByRole("tab", { name: "Pending 2" }).getAttribute("aria-selected")).toBe("true");
        expect(within(cards()[0]).getByText("गोडवा")).toBeTruthy();
        expect(within(cards()[0]).getByText("sweetness")).toBeTruthy();
        const poemCard = cards()[1];
        expect(within(poemCard).getByText("प्रेम").closest("a")?.getAttribute("href")).toBe("/poem/prem");
        expect(poemCard.querySelector("del")?.textContent).toBe("्");
        expect(within(poemCard).getByText(/Line 3/)).toBeTruthy();
        expect(within(poemCard).getByTestId("log").textContent).toContain("Asha K.");
    });

    it("tabs and the Words/Poems filter change the query", async () => {
        const user = userEvent.setup();
        wrap();
        await waitFor(() => expect(cards()).toHaveLength(2));
        await user.click(screen.getByRole("button", { name: "Poems" }));
        await waitFor(() => expect(listCalls().at(-1)?.get("target")).toBe("poem"));
        await user.click(screen.getByRole("tab", { name: "Accepted 1" }));
        await waitFor(() => expect(listCalls().at(-1)?.get("status")).toBe("accepted"));
    });

    it("shows who accepted and when in the log of a decided suggestion", async () => {
        const user = userEvent.setup();
        wrap();
        await waitFor(() => expect(cards()).toHaveLength(2));
        await user.click(screen.getByRole("tab", { name: "Accepted 1" }));
        await waitFor(() => expect(screen.getAllByTestId("log")[0].textContent).toContain("Accepted by Godwa Admin"));
        expect(screen.getByTestId("applied").textContent).toContain("sweetness; sweet taste");
        expect(screen.queryByRole("button", { name: "Accept" })).toBeNull();
    });

    it("accepts with the default text", async () => {
        const user = userEvent.setup();
        wrap();
        await waitFor(() => expect(cards()).toHaveLength(2));
        await user.click(within(cards()[0]).getByRole("button", { name: "Accept" }));
        await waitFor(() => expect(apiPost).toHaveBeenCalledWith("/api/admin/suggestions/1/accept", {}));
    });

    it("lets the admin edit the text and choose to add it as an alternate", async () => {
        const user = userEvent.setup();
        wrap();
        await waitFor(() => expect(cards()).toHaveLength(2));
        await user.click(within(cards()[0]).getByRole("button", { name: "Edit" }));
        const editor = within(screen.getByTestId("accept-editor"));
        const box = editor.getByRole("textbox");
        await user.clear(box);
        await user.type(box, "sweet taste");
        await user.click(editor.getByLabelText("Add as alternate"));
        await user.click(editor.getByRole("button", { name: "Accept with this text" }));
        await waitFor(() => expect(apiPost).toHaveBeenCalledWith(
            "/api/admin/suggestions/1/accept", { applied_value: "sweet taste", mode: "append" }));
    });

    it("warns when the text changed since it was suggested", async () => {
        lists.pending = [sug(1, { kind: "correction", old_value: "watr", new_value: "water", stale: true, current_value: "liquid" })];
        wrap();
        await waitFor(() => expect(cards()).toHaveLength(1));
        expect(screen.getByTestId("stale").textContent).toContain("liquid");
    });

    it("rejects one suggestion and bulk-accepts a selection", async () => {
        const user = userEvent.setup();
        wrap();
        await waitFor(() => expect(cards()).toHaveLength(2));
        await user.click(within(cards()[1]).getByRole("button", { name: "Reject" }));
        await waitFor(() => expect(apiPost).toHaveBeenCalledWith("/api/admin/suggestions/2/reject", {}));

        await user.click(screen.getByLabelText("Select all pending"));
        const bar = within(screen.getByRole("region", { name: "Bulk actions" }));
        expect(bar.getByText("2 selected")).toBeTruthy();
        await user.click(bar.getByRole("button", { name: "Accept" }));
        await waitFor(() => expect(apiPost).toHaveBeenCalledWith("/api/admin/suggestions/bulk", { ids: [1, 2], action: "accept" }));
    });
});
