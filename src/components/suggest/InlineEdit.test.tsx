import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const auth = vi.hoisted(() => ({ token: null as string | null }));
vi.mock("@/lib/AuthContext", () => ({ useAuth: () => ({ token: auth.token, login: vi.fn() }) }));
vi.mock("./GoogleSignIn", () => ({ GoogleSignIn: () => <div data-testid="google-signin" /> }));

import { LanguageProvider } from "@/lib/LanguageContext";
import { InlineEdit } from "./InlineEdit";

function setup(props: Partial<React.ComponentProps<typeof InlineEdit>> = {}) {
    const onSend = vi.fn().mockResolvedValue({ id: 1 });
    const onCancel = vi.fn();
    const onDone = vi.fn();
    const ui = (p: Partial<React.ComponentProps<typeof InlineEdit>> = {}) => (
        <LanguageProvider>
            <InlineEdit initial="गोड्वा" maxLength={100} singleLine onSend={onSend} onCancel={onCancel} onDone={onDone} {...props} {...p} />
        </LanguageProvider>
    );
    const view = render(ui());
    return { ...view, ui, onSend, onCancel, onDone };
}

const box = () => screen.getByRole("textbox") as HTMLInputElement;
const sendBtn = () => screen.getAllByRole("button").find((b) => b.className.includes("bg-maroon")) as HTMLButtonElement;

beforeEach(() => { auth.token = null; });

describe("InlineEdit", () => {
    it("keeps Send disabled until the text really changes", async () => {
        const user = userEvent.setup();
        setup();
        expect(sendBtn().disabled).toBe(true);
        await user.type(box(), "x");
        expect(sendBtn().disabled).toBe(false);
        await user.clear(box());
        expect(sendBtn().disabled).toBe(true);
    });

    it("sends the trimmed text when signed in and then says thanks", async () => {
        auth.token = "t";
        const user = userEvent.setup();
        const { onSend } = setup();
        await user.clear(box());
        await user.type(box(), "  गोडवा ");
        await user.click(sendBtn());
        await waitFor(() => expect(onSend).toHaveBeenCalledWith("गोडवा"));
        expect(await screen.findByTestId("suggest-thanks")).toBeTruthy();
    });

    it("asks to sign in only on Send, keeps the text, and sends it after login", async () => {
        const user = userEvent.setup();
        const { onSend, ui, rerender } = setup();
        await user.clear(box());
        await user.type(box(), "गोडवा");
        expect(screen.queryByTestId("suggest-signin")).toBeNull();

        await user.click(sendBtn());
        expect(screen.getByTestId("suggest-signin")).toBeTruthy();
        expect(box().value).toBe("गोडवा");
        expect(onSend).not.toHaveBeenCalled();

        auth.token = "fresh";          // the reader finished the Google sign-in
        rerender(ui());
        await waitFor(() => expect(onSend).toHaveBeenCalledTimes(1));
        expect(onSend).toHaveBeenCalledWith("गोडवा");
    });

    it("shows the server's message and lets the reader try again", async () => {
        auth.token = "t";
        const user = userEvent.setup();
        const onSend = vi.fn().mockRejectedValueOnce(new Error("Daily limit reached")).mockResolvedValue({});
        setup({ onSend });
        await user.type(box(), "x");
        await user.click(sendBtn());
        expect((await screen.findByRole("alert")).textContent).toBe("Daily limit reached");
        expect(box().value).toBe("गोड्वाx");
        await user.click(sendBtn());
        await waitFor(() => expect(onSend).toHaveBeenCalledTimes(2));
    });

    it("Escape cancels", async () => {
        const user = userEvent.setup();
        const { onCancel } = setup();
        await user.type(box(), "{Escape}");
        expect(onCancel).toHaveBeenCalled();
    });
});
