"use client";

import React, { useEffect, useRef, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { useAuth } from "@/lib/AuthContext";
import { useLanguage } from "@/lib/LanguageContext";
import { GoogleSignIn } from "./GoogleSignIn";

interface InlineEditProps {
    /** Text the reader is correcting (empty when there is no text yet). */
    initial: string;
    placeholder?: string;
    maxLength: number;
    /** A short text box (title, poem line) instead of a taller one (meanings). */
    singleLine?: boolean;
    className?: string;
    /** Sends the edit; a rejected promise shows its message under the box. */
    onSend: (value: string) => Promise<unknown>;
    /** Close without sending. */
    onCancel: () => void;
    /** Called a moment after a successful send, so the caller can close the editor. */
    onDone: () => void;
}

export const THANKS_MS = 1800;

/**
 * Edit a piece of text where it is shown. One Send button, no form. Sign-in is asked only when the
 * reader presses Send, and the typed text stays in the box, so they never type it twice.
 */
export function InlineEdit({
    initial, placeholder, maxLength, singleLine = false, className = "", onSend, onCancel, onDone,
}: InlineEditProps) {
    const { token } = useAuth();
    const { t } = useLanguage();
    const [value, setValue] = useState(initial);
    const [status, setStatus] = useState<"idle" | "needs_login" | "sending" | "sent">("idle");
    const [error, setError] = useState<string | null>(null);
    const box = useRef<HTMLTextAreaElement & HTMLInputElement>(null);

    const text = value.trim();
    const changed = text !== "" && text !== initial.trim();

    useEffect(() => { box.current?.focus(); }, []);

    const send = async () => {
        setStatus("sending");
        setError(null);
        try {
            await onSend(text);
            setStatus("sent");
        } catch (e) {
            setError(e instanceof Error ? e.message : String(e));
            setStatus("idle");
        }
    };

    // The reader signed in while their text was waiting: send it now.
    useEffect(() => {
        if (status === "needs_login" && token) void send();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [status, token]);

    useEffect(() => {
        if (status !== "sent") return;
        const id = setTimeout(onDone, THANKS_MS);
        return () => clearTimeout(id);
    }, [status, onDone]);

    const press = () => {
        if (!changed || status === "sending") return;
        if (!token) { setStatus("needs_login"); return; }
        void send();
    };

    if (status === "sent") {
        return (
            <div role="status" data-testid="suggest-thanks" className="flex items-center gap-2 text-sm text-green-700 font-english py-2">
                <Check className="w-4 h-4" aria-hidden="true" /> {t.suggest_thanks}
            </div>
        );
    }

    const common = {
        ref: box as React.Ref<never>,
        value,
        maxLength,
        placeholder,
        "aria-label": t.suggest_cta,
        disabled: status === "sending",
        onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setValue(e.target.value),
        onKeyDown: (e: React.KeyboardEvent) => {
            if (e.key === "Escape") { e.stopPropagation(); onCancel(); }
            else if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); press(); }
        },
        className: "w-full rounded-lg border border-maroon/30 bg-[#FFFDF2] px-3 py-2 text-sm text-foreground font-marathi select-text focus:outline-none focus:ring-2 focus:ring-maroon/20",
    };

    return (
        <div className={`font-english ${className}`} onClick={(e) => e.stopPropagation()}>
            {singleLine ? <input type="text" {...common} /> : <textarea rows={2} {...common} />}

            {status === "needs_login" ? (
                <div className="mt-2 flex flex-col gap-2" data-testid="suggest-signin">
                    <p className="text-xs text-foreground/70">{t.suggest_sign_in}</p>
                    <GoogleSignIn onError={(m) => { setError(m); setStatus("idle"); }} />
                </div>
            ) : (
                <div className="mt-2 flex items-center gap-3">
                    <button type="button" onClick={press} disabled={!changed || status === "sending"}
                        className="inline-flex items-center gap-1.5 min-h-9 px-4 rounded-full bg-maroon text-white text-sm font-semibold disabled:opacity-40">
                        {status === "sending" && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                        {t.suggest_send}
                    </button>
                    <button type="button" onClick={onCancel} className="text-sm text-maroon hover:underline">{t.suggest_cancel}</button>
                </div>
            )}
            {error && <p role="alert" className="mt-1.5 text-xs text-red-700">{error}</p>}
        </div>
    );
}
