/** Types + helpers for the admin Suggestions page (GET /api/admin/suggestions). */

export type SuggestionView = "pending" | "accepted" | "rejected" | "all";
export const SUGGESTION_VIEWS: { id: SuggestionView; label: string }[] = [
    { id: "pending", label: "Pending" },
    { id: "accepted", label: "Accepted" },
    { id: "rejected", label: "Rejected" },
    { id: "all", label: "All" },
];

export type SuggestionTargetFilter = "all" | "word" | "poem";
export const TARGET_FILTERS: { id: SuggestionTargetFilter; label: string }[] = [
    { id: "all", label: "All" },
    { id: "word", label: "Words" },
    { id: "poem", label: "Poems" },
];

export type SuggestionMode = "replace" | "append";

export interface AdminSuggestion {
    id: number;
    target_type: "word" | "poem";
    kind: "add_meaning" | "correction" | "alternate_meaning";
    field: "definition_en" | "definition_mr" | "title" | "line";
    line_no: number | null;
    status: "pending" | "accepted" | "rejected";
    word: { id: number; devnagri: string } | null;
    word_text: string | null;
    poem: { id: number; title: string; url_slug: string | null } | null;
    old_value: string | null;
    new_value: string;
    applied_value: string | null;
    current_value: string | null;
    default_mode: SuggestionMode;
    stale: boolean;
    suggested_by: { id: number | null; name: string | null };
    created_at: string | null;
    reviewed_by: { id: number | null; name: string | null } | null;
    reviewed_at: string | null;
}

export interface SuggestionListResponse {
    status: SuggestionView;
    items: AdminSuggestion[];
    total: number;
    page: number;
    page_size: number;
    counts: Record<SuggestionView, number>;
}

export interface BulkResult {
    done: number[];
    failed: { id: number; detail: string }[];
    retokenize_poem_ids: number[];
}

const FIELD_LABEL: Record<AdminSuggestion["field"], string> = {
    definition_en: "English meaning",
    definition_mr: "Marathi meaning",
    title: "Title",
    line: "Line",
};

/** "English meaning" / "Line 3" / "Title". */
export function fieldLabel(s: Pick<AdminSuggestion, "field" | "line_no">): string {
    if (s.field === "line" && s.line_no !== null) return `Line ${s.line_no + 1}`;
    return FIELD_LABEL[s.field];
}

export const KIND_LABEL: Record<AdminSuggestion["kind"], string> = {
    add_meaning: "Add meaning",
    correction: "Correction",
    alternate_meaning: "Alternate meaning",
};

export interface DiffParts {
    prefix: string;
    removed: string;
    added: string;
    suffix: string;
}

/** The changed middle of two texts, so the page can highlight what the reader edited. */
export function diffParts(before: string, after: string): DiffParts {
    let start = 0;
    const max = Math.min(before.length, after.length);
    while (start < max && before[start] === after[start]) start++;
    let endB = before.length;
    let endA = after.length;
    while (endB > start && endA > start && before[endB - 1] === after[endA - 1]) { endB--; endA--; }
    return {
        prefix: before.slice(0, start),
        removed: before.slice(start, endB),
        added: after.slice(start, endA),
        suffix: before.slice(endB),
    };
}
