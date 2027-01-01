/** Types + helpers for the admin Words page (GET /api/admin/words/queue, word enrich jobs). */

export type WordView = "needs_meaning" | "tokenized" | "analyzed" | "approved" | "ignored" | "all";
export const WORD_VIEWS: { id: WordView; label: string }[] = [
    { id: "needs_meaning", label: "Needs meaning" },
    { id: "tokenized", label: "Tokenized" },
    { id: "analyzed", label: "AI-checked" },
    { id: "approved", label: "Approved" },
    { id: "ignored", label: "Not a word" },
    { id: "all", label: "All" },
];

export type WordStatusValue = "tokenized" | "analyzed" | "approved" | "ignored";

export interface QueueWord {
    id: number;
    devnagri: string;
    inscript: string | null;
    root_word: string | null;
    definition_en: string | null;
    definition_mr: string | null;
    gender: string | null;
    pronunciation: string | null;
    status: WordStatusValue;
    in_dictionary: boolean;
    has_meaning: boolean;
    poem_count: number;
    poems: { id: number; title: string; url_slug: string | null; status: string | null }[];
}

export interface WordQueueResponse {
    view: WordView;
    items: QueueWord[];
    total: number;
    page: number;
    page_size: number;
    counts: Record<WordView, number>;
}

/** Fields the inline editor sends to PATCH /api/admin/words/{id}. */
export interface WordEdit {
    definition_en: string;
    definition_mr: string;
    root_word: string;
    gender: string;
    pronunciation: string;
    inscript: string;
}

export function editFromWord(w: QueueWord): WordEdit {
    return {
        definition_en: w.definition_en ?? "",
        definition_mr: w.definition_mr ?? "",
        root_word: w.root_word ?? "",
        gender: w.gender ?? "",
        pronunciation: w.pronunciation ?? "",
        inscript: w.inscript ?? "",
    };
}

/** Only changed fields; empty strings become null so a field can be cleared. */
export function editPatch(before: WordEdit, after: WordEdit): Partial<Record<keyof WordEdit, string | null>> {
    const out: Partial<Record<keyof WordEdit, string | null>> = {};
    (Object.keys(after) as (keyof WordEdit)[]).forEach((k) => {
        const next = after[k].trim();
        if (next !== before[k].trim()) out[k] = next === "" ? null : next;
    });
    return out;
}

export type EnrichItemStatus = "queued" | "running" | "done" | "failed" | "cancelled";

export interface EnrichJob {
    id: number;
    status: "queued" | "running" | "done" | "cancelled";
    total: number;
    batch_size: number;
    created_at: string | null;
    created_by: { id: number; name: string } | null;
    counts: Record<EnrichItemStatus, number>;
    batches: {
        batch_no: number;
        status: "queued" | "running" | "done" | "cancelled";
        items: { id: number; word_id: number; devnagri: string | null; status: EnrichItemStatus; error: string | null }[];
    }[];
}

export interface EnrichJobsResponse {
    jobs: EnrichJob[];
    active: boolean;
}

export const ENRICH_BATCH_SIZE = 20;

/** 45 -> [20, 20, 5]. Mirrors the backend split. */
export function enrichSplit(n: number, size = ENRICH_BATCH_SIZE): number[] {
    const out: number[] = [];
    for (let left = n; left > 0; left -= size) out.push(Math.min(size, left));
    return out;
}

export const STATUS_LABEL: Record<WordStatusValue, string> = {
    tokenized: "Tokenized",
    analyzed: "AI-checked",
    approved: "Approved",
    ignored: "Not a word",
};
