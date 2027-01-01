import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/api", () => ({ api: { get: vi.fn().mockResolvedValue([]) } }));

// Radix Tooltip measures its content with ResizeObserver, which jsdom does not implement.
class ResizeObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
}
(globalThis as any).ResizeObserver = (globalThis as any).ResizeObserver ?? ResizeObserverStub;

import { LanguageProvider } from "@/lib/LanguageContext";
import { translations } from "@/lib/translations";
import { WordTooltip } from "./WordTooltip";
import { WordOut } from "@/lib/types";

// Matches the message in either UI language (the provider's default may be Marathi).
const NO_MEANING = new RegExp(
    Object.values(translations)
        .map((d) => d.word_no_meaning_body.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
        .join("|")
);

const SEND = new RegExp(`^(${Object.values(translations).map((d) => d.suggest_send).join("|")})$`);

function wrap(ui: React.ReactElement) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
        <QueryClientProvider client={qc}>
            <LanguageProvider>{ui}</LanguageProvider>
        </QueryClientProvider>
    );
}

const { sendSuggestion, auth } = vi.hoisted(() => ({
    sendSuggestion: vi.fn().mockResolvedValue({ id: 1, status: "pending", kind: "add_meaning" }),
    auth: { token: "t" as string | null },
}));
vi.mock("@/lib/suggestionApi", () => ({ sendSuggestion }));
vi.mock("@/lib/AuthContext", () => ({ useAuth: () => ({ token: auth.token, login: vi.fn() }) }));

describe("WordTooltip suggestions", () => {
    beforeEach(() => { sendSuggestion.mockClear(); auth.token = "t"; });

    it("lets a reader write a missing meaning in place", async () => {
        const user = userEvent.setup();
        const data = { id: 7, devnagri: "अज्ञात", definition_en: null, definition_mr: null } as unknown as WordOut;
        wrap(<WordTooltip word="अज्ञात" data={data} isOpen onOpenChange={() => {}} />);
        await user.click(screen.getAllByTestId("word-contribute")[0]);
        await user.type(screen.getByRole("textbox"), "unknown");
        await user.click(screen.getByRole("button", { name: SEND }));
        await waitFor(() => expect(sendSuggestion).toHaveBeenCalledTimes(1));
        expect(sendSuggestion).toHaveBeenCalledWith({
            target: "word", field: "definition_en", new_value: "unknown", word_id: 7, word_text: "अज्ञात",
        });
    });

    it("can write the Marathi meaning instead", async () => {
        const user = userEvent.setup();
        const data = { id: 7, devnagri: "अज्ञात", definition_en: null, definition_mr: null } as unknown as WordOut;
        wrap(<WordTooltip word="अज्ञात" data={data} isOpen onOpenChange={() => {}} />);
        await user.click(screen.getAllByTestId("word-contribute")[0]);
        await user.click(screen.getByRole("button", { name: "मराठी" }));
        await user.type(screen.getByRole("textbox"), "माहीत नसलेले");
        await user.click(screen.getByRole("button", { name: SEND }));
        await waitFor(() => expect(sendSuggestion).toHaveBeenCalled());
        expect(sendSuggestion.mock.calls[0][0].field).toBe("definition_mr");
    });

    it("prefills an existing meaning, so a correction starts from the current text", async () => {
        const user = userEvent.setup();
        const data = { id: 3, devnagri: "पाणी", definition_en: "watr", definition_mr: null } as unknown as WordOut;
        wrap(<WordTooltip word="पाणी" data={data} isOpen onOpenChange={() => {}} />);
        await user.click(screen.getByTestId("suggest-definition_en"));
        const box = screen.getByRole("textbox") as HTMLTextAreaElement;
        expect(box.value).toBe("watr");
        await user.clear(box);
        await user.type(box, "water");
        await user.click(screen.getByRole("button", { name: SEND }));
        await waitFor(() => expect(sendSuggestion).toHaveBeenCalled());
        expect(sendSuggestion.mock.calls[0][0]).toMatchObject({ field: "definition_en", new_value: "water", word_id: 3 });
    });

    it("sends the poem being read, so the poem gets the credit and the log entry", async () => {
        const user = userEvent.setup();
        const data = { id: 7, devnagri: "अज्ञात", definition_en: null, definition_mr: null } as unknown as WordOut;
        wrap(<WordTooltip word="अज्ञात" data={data} poemId={103} isOpen onOpenChange={() => {}} />);
        await user.click(screen.getAllByTestId("word-contribute")[0]);
        await user.type(screen.getByRole("textbox"), "unknown");
        await user.click(screen.getByRole("button", { name: SEND }));
        await waitFor(() => expect(sendSuggestion).toHaveBeenCalled());
        expect(sendSuggestion.mock.calls[0][0]).toMatchObject({ target: "word", word_id: 7, poem_id: 103 });
    });

    it("stays plain text for Roman-script words (no editing)", () => {
        const data = { id: 1, devnagri: "x", definition_en: null, definition_mr: null } as unknown as WordOut;
        wrap(<WordTooltip word="godwa" isRoman data={data} isOpen onOpenChange={() => {}} />);
        expect(screen.getAllByTestId("word-contribute")[0].tagName).toBe("SPAN");
    });
});

describe("WordTooltip missing meaning", () => {
    it("explains that a known word has no meaning in the database yet", () => {
        const data = { id: 1, devnagri: "अज्ञात", definition_en: null, definition_mr: null } as unknown as WordOut;
        wrap(<WordTooltip word="अज्ञात" data={data} isOpen onOpenChange={() => {}} />);
        expect(screen.getAllByText(NO_MEANING).length).toBeGreaterThan(0);
        const contribute = screen.getAllByTestId("word-contribute")[0].textContent ?? "";
        expect(Object.values(translations).some((d) => d.word_no_meaning_contribute === contribute)).toBe(true);
    });

    it("does not show the message when a definition exists", () => {
        const data = { id: 1, devnagri: "पाणी", definition_en: "water", definition_mr: null } as unknown as WordOut;
        wrap(<WordTooltip word="पाणी" data={data} isOpen onOpenChange={() => {}} />);
        expect(screen.getAllByText("water").length).toBeGreaterThan(0);
        expect(screen.queryByText(NO_MEANING)).toBeNull();
        expect(screen.queryByTestId("word-contribute")).toBeNull();
    });
});
