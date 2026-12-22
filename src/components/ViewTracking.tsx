"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { trackPage, trackPoemView } from "@/lib/track";

/** A poem view counts after the page has been VISIBLE for this long (hidden tabs don't count). */
export const POEM_VIEW_DELAY_MS = 3000;
const TICK_MS = 500;

/**
 * Sends one poem-view beacon per page view, after POEM_VIEW_DELAY_MS of visible time.
 * Returns the fresh all-time view count from the API (null until then).
 */
export function usePoemViewBeacon(poemId: number | undefined, enabled = true): number | null {
    const [count, setCount] = useState<number | null>(null);
    const sentFor = useRef<number | null>(null);

    useEffect(() => {
        if (!poemId || !enabled || sentFor.current === poemId) return;
        let visibleMs = 0;
        const timer = setInterval(() => {
            if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
            visibleMs += TICK_MS;
            if (visibleMs < POEM_VIEW_DELAY_MS || sentFor.current === poemId) return;
            sentFor.current = poemId;
            clearInterval(timer);
            trackPoemView(poemId).then((r) => { if (r) setCount(r.view_count); });
        }, TICK_MS);
        return () => clearInterval(timer);
    }, [poemId, enabled]);

    return count;
}

/** Counts a site page view on every route change (admin pages excluded). Renders nothing. */
export function PageViewTracker() {
    const pathname = usePathname();
    const last = useRef<string | null>(null);
    useEffect(() => {
        if (!pathname || pathname === last.current || pathname.startsWith("/admin")) return;
        last.current = pathname;
        trackPage(pathname);
    }, [pathname]);
    return null;
}
