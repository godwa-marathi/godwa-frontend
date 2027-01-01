import { api } from "@/lib/api";

export type SuggestionFieldId = "definition_en" | "definition_mr" | "title" | "line";

/** Body of POST /api/suggestions (login required). The server works out the kind of edit. */
export interface NewSuggestion {
    target: "word" | "poem";
    field: SuggestionFieldId;
    new_value: string;
    old_value?: string;
    word_id?: number;
    word_text?: string;
    poem_id?: number;
    line_no?: number;
}

export interface SuggestionReceipt {
    id: number;
    status: string;
    kind: string;
}

export function sendSuggestion(body: NewSuggestion): Promise<SuggestionReceipt> {
    return api.post<SuggestionReceipt>("/api/suggestions", body);
}
