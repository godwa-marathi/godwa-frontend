/** Types + helpers for the admin submissions page (GET /api/admin/queue, approval jobs). */

export type QueueView = "pending" | "scheduled" | "tokenized" | "approved" | "archived" | "trash";
export const QUEUE_VIEWS: { id: QueueView; label: string }[] = [
    { id: "pending", label: "Pending" },
    { id: "scheduled", label: "Scheduled" },
    { id: "tokenized", label: "Tokenized" },
    { id: "approved", label: "Approved" },
    { id: "archived", label: "Archived" },
    { id: "trash", label: "Trash" },
];

export interface QueueItem {
    poem_id: number;
    submission_id: number | null;
    title: string;
    title_roman?: string | null;
    url_slug?: string | null;
    poet: { id: number; name: string; name_roman?: string | null } | null;
    category: string | null;
    submitted_by: { id: number; name: string; display_name?: string | null } | null;
    submitted_at: string | null;
    status: "draft" | "pending" | "tokenized" | "approved";
    has_meaning: boolean;
    approved_at: string | null;
    archived_at: string | null;
    deleted_at: string | null;
}

export interface QueueResponse {
    view: QueueView;
    items: QueueItem[];
    total: number;
    page: number;
    page_size: number;
    counts: Record<QueueView, number>;
}

export type StateAction = "archive" | "unarchive" | "delete" | "restore";
export const INVERSE: Record<StateAction, StateAction> = {
    archive: "unarchive", unarchive: "archive", delete: "restore", restore: "delete",
};

export interface BulkResult {
    action: StateAction;
    results: { id: number; ok: boolean; changed: boolean; error: string | null }[];
    ok: number;
    failed: number;
}

export type JobItemStatus = "queued" | "running" | "done" | "failed" | "cancelled";

export interface JobItem {
    id: number;
    poem_id: number;
    title: string | null;
    title_roman?: string | null;
    poet_name: string | null;
    status: JobItemStatus;
    step: "meaning" | "tokenize" | "approve" | "email" | null;
    error: string | null;
    summary: {
        newly_approved?: boolean;
        total_words?: number;
        new_words?: number;
        words_missing_meaning?: number;
        email?: string | null;
    } | null;
    started_at: string | null;
    finished_at: string | null;
}

export interface ApprovalJob {
    id: number;
    status: "queued" | "running" | "done" | "cancelled";
    total: number;
    batch_size: number;
    created_at: string | null;
    created_by: { id: number; name: string } | null;
    counts: Record<JobItemStatus, number>;
    batches: { batch_no: number; status: "queued" | "running" | "done" | "cancelled"; items: JobItem[] }[];
}

export interface JobsResponse {
    jobs: ApprovalJob[];
    active: boolean;
}

export const BATCH_SIZE = 4;

/** 6 -> [4, 2]; 9 -> [4, 4, 1]; 3 -> [3]. Mirrors the backend split. */
export function batchSplit(n: number, size = BATCH_SIZE): number[] {
    const out: number[] = [];
    for (let left = n; left > 0; left -= size) out.push(Math.min(size, left));
    return out;
}

/** Human text for what a scheduled poem is doing right now. */
export function itemStepText(item: JobItem): string {
    switch (item.status) {
        case "queued":
            return "Waiting";
        case "cancelled":
            return "Removed from the schedule";
        case "failed":
            return item.error || "Failed";
        case "running":
            return {
                meaning: "Generating meaning…",
                tokenize: "Linking words and publishing…",
                approve: "Publishing…",
                email: "Emailing the contributor…",
            }[item.step ?? "meaning"] ?? "Starting…";
        case "done": {
            const s = item.summary ?? {};
            if (s.newly_approved === false) return "Already published";
            const parts = ["Published"];
            if (typeof s.total_words === "number") parts.push(`${s.total_words} words linked`);
            if (s.new_words) parts.push(`${s.new_words} new`);
            if (s.email === "sent") parts.push("emailed");
            return parts.join(" · ");
        }
    }
}

export function poemTitle(item: { title: string | null; title_roman?: string | null }, roman: boolean): string {
    return (roman ? item.title_roman || item.title : item.title || item.title_roman) || "Untitled";
}
