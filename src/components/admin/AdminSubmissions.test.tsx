import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { QueueItem, QueueResponse, JobsResponse } from "./adminQueue";

const { apiGet, apiPost, push } = vi.hoisted(() => ({ apiGet: vi.fn(), apiPost: vi.fn(), push: vi.fn() }));
vi.mock("@/lib/api", () => ({ api: { get: apiGet, post: apiPost } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace: vi.fn() }) }));
vi.mock("@/components/Navbar", () => ({ Navbar: () => null }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));
vi.mock("next/link", () => ({
    default: ({ href, children, ...rest }: any) => <a href={href} {...rest}>{children}</a>,
}));

import { AdminSubmissions } from "./AdminSubmissions";
import { ScheduledApprovals } from "./ScheduledApprovals";
import { batchSplit, itemStepText } from "./adminQueue";

function item(id: number, extra: Partial<QueueItem> = {}): QueueItem {
    return {
        poem_id: id, submission_id: id + 100, title: `कविता ${id}`, title_roman: `Kavita ${id}`, url_slug: null,
        poet: { id: 1, name: "कवी", name_roman: "Kavi" }, category: "निसर्ग",
        submitted_by: { id: 5, name: "Asha", display_name: "Asha K" },
        submitted_at: "2026-11-01T10:00:00", status: "pending", has_meaning: false,
        approved_at: null, archived_at: null, deleted_at: null, ...extra,
    };
}

const counts = { pending: 7, scheduled: 0, tokenized: 1, approved: 3, archived: 0, trash: 2 };

function queue(view: string, items: QueueItem[]): QueueResponse {
    return { view: view as any, items, total: items.length, page: 1, page_size: 100, counts };
}

let views: Record<string, QueueItem[]>;
let jobs: JobsResponse;

function wrap(ui: React.ReactElement) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } } });
    return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

beforeEach(() => {
    localStorage.clear();
    push.mockReset();
    apiPost.mockReset();
    apiGet.mockReset();
    views = {
        pending: Array.from({ length: 7 }, (_, i) => item(i + 1)),
        trash: [item(50, { deleted_at: "2026-11-02T10:00:00" })],
    };
    jobs = { jobs: [], active: false };
    apiGet.mockImplementation((url: string) => {
        if (url.startsWith("/api/admin/approval-jobs")) return Promise.resolve(jobs);
        const view = new URLSearchParams(url.split("?")[1]).get("view") || "pending";
        return Promise.resolve(queue(view, views[view] ?? []));
    });
    apiPost.mockImplementation((url: string, body: any) => {
        if (url === "/api/admin/poems/bulk") {
            return Promise.resolve({ action: body.action, results: body.poem_ids.map((id: number) => ({ id, ok: true, changed: true, error: null })), ok: body.poem_ids.length, failed: 0 });
        }
        if (url === "/api/admin/approval-jobs") return Promise.resolve({ job: { id: 9, total: body.poem_ids.length }, skipped: [] });
        if (url.endsWith("/quick-approve")) {
            return Promise.resolve({ status: "approved", poem_id: 1, newly_approved: true, meaning_generated: true, new_words: 2, linked_words: 3, total_words: 5, words_missing_meaning: 1 });
        }
        return Promise.resolve({ changed: true });
    });
});

const rows = () => screen.getAllByTestId("queue-row");

describe("Admin submissions", () => {
    it("lists the queue with counts in the tabs", async () => {
        wrap(<AdminSubmissions />);
        await waitFor(() => expect(rows()).toHaveLength(7));
        expect(screen.getByText("7 pending")).toBeTruthy();
        expect(screen.getByRole("tab", { name: "Pending 7" })).toBeTruthy();
        expect(screen.getByRole("tab", { name: "Scheduled" })).toBeTruthy(); // no count when 0
        expect(within(rows()[0]).getByText("कविता 1")).toBeTruthy();
        expect(within(rows()[0]).getAllByText(/Asha K/).length).toBeGreaterThan(0);
    });

    it("opens the poem when the row is clicked", async () => {
        const user = userEvent.setup();
        wrap(<AdminSubmissions />);
        await waitFor(() => expect(rows()).toHaveLength(7));
        await user.click(within(rows()[1]).getByText("कविता 2"));
        expect(push).toHaveBeenCalledWith("/admin/submissions/2");
    });

    it("Approve needs a confirm tap, then runs Quick Approve", async () => {
        const user = userEvent.setup();
        wrap(<AdminSubmissions />);
        await waitFor(() => expect(rows()).toHaveLength(7));
        await user.click(within(rows()[0]).getByRole("button", { name: "Approve" }));
        expect(apiPost).not.toHaveBeenCalled();
        await user.click(within(rows()[0]).getByRole("button", { name: "Confirm" }));
        await waitFor(() => expect(apiPost).toHaveBeenCalledWith("/api/admin/poems/1/quick-approve", {}));
        await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/Published .*5 words \(2 new\).*1 still need a meaning/));
    });

    it("Archive and Delete act at once and offer Undo", async () => {
        const user = userEvent.setup();
        wrap(<AdminSubmissions />);
        await waitFor(() => expect(rows()).toHaveLength(7));

        await user.click(screen.getByRole("button", { name: "More actions for कविता 3" }));
        await user.click(await screen.findByRole("button", { name: "Delete" }));
        await waitFor(() => expect(apiPost).toHaveBeenCalledWith("/api/admin/poems/3/delete", {}));
        expect(screen.getByRole("status").textContent).toContain("Moved to Trash");
        await user.click(screen.getByRole("button", { name: "Undo" }));
        await waitFor(() => expect(apiPost).toHaveBeenCalledWith("/api/admin/poems/3/restore", {}));

        await user.click(screen.getByRole("button", { name: "More actions for कविता 4" }));
        await user.click(await screen.findByRole("button", { name: "Archive" }));
        await waitFor(() => expect(apiPost).toHaveBeenCalledWith("/api/admin/poems/4/archive", {}));
        await user.click(screen.getByRole("button", { name: "Undo" }));
        await waitFor(() => expect(apiPost).toHaveBeenCalledWith("/api/admin/poems/4/unarchive", {}));
    });

    it("bulk approve shows the batch split and schedules the selected poems", async () => {
        const user = userEvent.setup();
        wrap(<AdminSubmissions />);
        await waitFor(() => expect(rows()).toHaveLength(7));
        for (let i = 1; i <= 6; i++) await user.click(screen.getByRole("checkbox", { name: `Select कविता ${i}` }));
        const bar = screen.getByRole("region", { name: "Bulk actions" });
        expect(within(bar).getByText("6 selected")).toBeTruthy();

        await user.click(within(bar).getByRole("button", { name: "Approve with AI meaning" }));
        expect(screen.getByTestId("batch-split").textContent).toBe("Runs in 2 batches of up to 4: batch 1 = 4, batch 2 = 2.");
        expect(apiPost).not.toHaveBeenCalled();
        await user.click(screen.getByRole("button", { name: "Schedule 6 approvals" }));
        await waitFor(() => expect(apiPost).toHaveBeenCalledWith("/api/admin/approval-jobs", { poem_ids: [1, 2, 3, 4, 5, 6] }));
        await waitFor(() => expect(screen.getByRole("status").textContent).toContain("6 approvals scheduled"));

        await user.click(screen.getByRole("button", { name: "View" }));
        await waitFor(() => expect(screen.getByRole("tab", { name: "Scheduled" }).getAttribute("aria-selected")).toBe("true"));
    });

    it("bulk delete posts one bulk request and can be undone", async () => {
        const user = userEvent.setup();
        wrap(<AdminSubmissions />);
        await waitFor(() => expect(rows()).toHaveLength(7));
        await user.click(screen.getByRole("checkbox", { name: "Select all" }));
        await user.click(within(screen.getByRole("region", { name: "Bulk actions" })).getByRole("button", { name: "Delete" }));
        await waitFor(() => expect(apiPost).toHaveBeenCalledWith("/api/admin/poems/bulk", { action: "delete", poem_ids: [1, 2, 3, 4, 5, 6, 7] }));
        await user.click(await screen.findByRole("button", { name: "Undo" }));
        await waitFor(() => expect(apiPost).toHaveBeenCalledWith("/api/admin/poems/bulk", { action: "restore", poem_ids: [1, 2, 3, 4, 5, 6, 7] }));
    });

    it("Trash view offers Restore instead of Approve", async () => {
        const user = userEvent.setup();
        wrap(<AdminSubmissions />);
        await waitFor(() => expect(rows()).toHaveLength(7));
        await user.click(screen.getByRole("tab", { name: "Trash 2" }));
        await waitFor(() => expect(rows()).toHaveLength(1));
        const row = rows()[0];
        expect(within(row).queryByRole("button", { name: "Approve" })).toBeNull();
        await user.click(within(row).getByRole("button", { name: "Restore" }));
        await waitFor(() => expect(apiPost).toHaveBeenCalledWith("/api/admin/poems/50/restore", {}));
    });
});

describe("Scheduled approvals", () => {
    beforeEach(() => {
        jobs = {
            active: true,
            jobs: [{
                id: 9, status: "running", total: 6, batch_size: 4, created_at: "2026-11-04T10:42:00",
                created_by: { id: 1, name: "Pratham" },
                counts: { queued: 3, running: 1, done: 1, failed: 1, cancelled: 0 },
                batches: [
                    { batch_no: 1, status: "running", items: [
                        { id: 1, poem_id: 1, title: "पाऊस", poet_name: "कवी", status: "done", step: null, error: null,
                          summary: { newly_approved: true, total_words: 31, new_words: 2, email: "sent" }, started_at: null, finished_at: null },
                        { id: 2, poem_id: 2, title: "वाट", poet_name: "कवी", status: "running", step: "meaning", error: null, summary: null, started_at: null, finished_at: null },
                        { id: 3, poem_id: 3, title: "गाव", poet_name: "कवी", status: "failed", step: null, error: "AI did not return a meaning", summary: null, started_at: null, finished_at: null },
                        { id: 4, poem_id: 4, title: "मैत्री", poet_name: "कवी", status: "queued", step: null, error: null, summary: null, started_at: null, finished_at: null },
                    ] },
                    { batch_no: 2, status: "queued", items: [
                        { id: 5, poem_id: 5, title: "शब्द", poet_name: "कवी", status: "queued", step: null, error: null, summary: null, started_at: null, finished_at: null },
                        { id: 6, poem_id: 6, title: "संध्याकाळ", poet_name: "कवी", status: "queued", step: null, error: null, summary: null, started_at: null, finished_at: null },
                    ] },
                ],
            }],
        };
    });

    it("shows batches, steps and per-poem actions", async () => {
        const user = userEvent.setup();
        wrap(<ScheduledApprovals />);
        await waitFor(() => expect(screen.getAllByTestId("job-item")).toHaveLength(6));
        expect(screen.getByText("Running · 2 of 4 done")).toBeTruthy();
        expect(screen.getByText("Queued · starts after batch 1")).toBeTruthy();
        expect(screen.getByText("Published · 31 words linked · 2 new · emailed")).toBeTruthy();
        expect(screen.getByText("Generating meaning…")).toBeTruthy();
        expect(screen.getByText("AI did not return a meaning")).toBeTruthy();

        await user.click(screen.getByRole("button", { name: "Retry" }));
        await waitFor(() => expect(apiPost).toHaveBeenCalledWith("/api/admin/approval-job-items/3/retry", {}));
        const batch2 = screen.getByTestId("batch-9-2");
        await user.click(within(batch2).getByRole("button", { name: "Cancel batch" }));
        await waitFor(() => expect(apiPost).toHaveBeenCalledWith("/api/admin/approval-jobs/9/batches/2/cancel", {}));
        await user.click(within(batch2).getAllByRole("button", { name: "Remove" })[0]);
        await waitFor(() => expect(apiPost).toHaveBeenCalledWith("/api/admin/approval-job-items/5/cancel", {}));
        await user.click(screen.getByRole("button", { name: "Cancel all queued" }));
        await waitFor(() => expect(apiPost).toHaveBeenCalledWith("/api/admin/approval-jobs/9/cancel", {}));
    });

    it("polls only while something is active", async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
        try {
            wrap(<ScheduledApprovals />);
            await waitFor(() => expect(apiGet).toHaveBeenCalledTimes(1));
            await vi.advanceTimersByTimeAsync(3100);
            await waitFor(() => expect(apiGet).toHaveBeenCalledTimes(2));

            jobs = { jobs: [], active: false };
            await vi.advanceTimersByTimeAsync(3100);
            await waitFor(() => expect(apiGet).toHaveBeenCalledTimes(3));
            await vi.advanceTimersByTimeAsync(10_000);
            expect(apiGet).toHaveBeenCalledTimes(3); // stopped
            expect(screen.getByText(/No scheduled approvals/)).toBeTruthy();
        } finally {
            vi.useRealTimers();
        }
    });
});

describe("helpers", () => {
    it("splits selections into batches of up to 4", () => {
        expect(batchSplit(3)).toEqual([3]);
        expect(batchSplit(4)).toEqual([4]);
        expect(batchSplit(6)).toEqual([4, 2]);
        expect(batchSplit(9)).toEqual([4, 4, 1]);
        expect(batchSplit(0)).toEqual([]);
    });

    it("describes cancelled and already-approved items", () => {
        const base = { id: 1, poem_id: 1, title: "x", poet_name: null, step: null, error: null, started_at: null, finished_at: null };
        expect(itemStepText({ ...base, status: "cancelled", summary: null })).toBe("Removed from the schedule");
        expect(itemStepText({ ...base, status: "done", summary: { newly_approved: false } })).toBe("Already published");
    });
});
