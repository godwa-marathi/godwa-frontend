"use client";

import React, { useEffect, useRef } from "react";
import { useAuth } from "@/lib/AuthContext";

/**
 * Google's own sign-in button, rendered in place (no page change). After a successful login the
 * AuthContext token changes, so whoever rendered this can carry on with what the reader was doing.
 */
export function GoogleSignIn({ onError }: { onError?: (message: string) => void }) {
    const { login } = useAuth();
    const ref = useRef<HTMLDivElement>(null);
    const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;

    useEffect(() => {
        if (!clientId) return;
        const render = () => {
            const gsi = (typeof window !== "undefined" ? (window as any).google?.accounts?.id : null);
            if (!gsi || !ref.current) return false;
            gsi.initialize({
                client_id: clientId,
                callback: async (response: { credential: string }) => {
                    try {
                        await login(response.credential);
                    } catch {
                        onError?.("Sign-in failed. Please try again.");
                    }
                },
            });
            gsi.renderButton(ref.current, { theme: "outline", size: "medium" });
            return true;
        };
        if (render()) return;
        const timer = setInterval(() => { if (render()) clearInterval(timer); }, 500);
        return () => clearInterval(timer);
    }, [clientId, login, onError]);

    if (!clientId) return <p className="text-xs text-red-700">Sign-in is not configured.</p>;
    return <div ref={ref} data-testid="google-signin" className="min-h-[34px]" />;
}
