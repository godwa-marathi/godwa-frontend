import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const { sendSuggestion } = vi.hoisted(() => ({ sendSuggestion: vi.fn().mockResolvedValue({ id: 1 }) }));
vi.mock("@/lib/suggestionApi", () => ({ sendSuggestion }));
vi.mock("@/lib/api", () => ({ api: { get: vi.fn().mockResolvedValue([]) } }));
vi.mock("@/lib/AuthContext", () => ({ useAuth: () => ({ token: "t", login: vi.fn() }) }));

class ResizeObserverStub { observe() {} unobserve() {} disconnect() {} }
(globalThis as any).ResizeObserver = (globalThis as any).ResizeObserver ?? ResizeObserverStub;

import { LanguageProvider } from "@/lib/LanguageContext";
import { translations } from "@/lib/translations";
import { RekhtaReader } from "./RekhtaReader";
import { PoemOut } from "@/lib/types";

const SEND = new RegExp(`^(${Object.values(translations).map((d) => d.suggest_send).join("|")})$`);

const poem = {
    id: 42, title: "प्रेम", poet_id: 1, status: "approved", like_count: 0, words: [],
    body_marathi: "पाणी वाहते\n\nमन गाते\nगोड्वा शोधला",
} as unknown as PoemOut;

function wrap(suggestMode: boolean) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
        <QueryClientProvider client={qc}>
            <LanguageProvider><RekhtaReader poem={poem} suggestMode={suggestMode} /></LanguageProvider>
        </QueryClientProvider>
    );
}

beforeEach(() => sendSuggestion.mockClear());

describe("RekhtaReader line suggestions", () => {
    it("shows no pencils while reading", () => {
        wrap(false);
        expect(screen.queryAllByTestId("edit-line")).toHaveLength(0);
    });

    it("shows a pencil on each non-empty line", () => {
        wrap(true);
        expect(screen.getAllByTestId("edit-line")).toHaveLength(3);
    });

    it("edits one line and sends its index and the text the reader saw", async () => {
        const user = userEvent.setup();
        wrap(true);
        await user.click(screen.getAllByTestId("edit-line")[2]);   // last line, after a blank stanza-break line
        const box = screen.getByRole("textbox") as HTMLInputElement;
        expect(box.value).toBe("गोड्वा शोधला");
        await user.clear(box);
        await user.type(box, "गोडवा शोधला");
        await user.click(screen.getByRole("button", { name: SEND }));
        await waitFor(() => expect(sendSuggestion).toHaveBeenCalledTimes(1));
        expect(sendSuggestion).toHaveBeenCalledWith({
            target: "poem", field: "line", poem_id: 42, line_no: 3,
            old_value: "गोड्वा शोधला", new_value: "गोडवा शोधला",
        });
    });
});
