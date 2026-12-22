import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen } from "@testing-library/react";

const { trackPoemView, trackPage, pathname } = vi.hoisted(() => ({
    trackPoemView: vi.fn(), trackPage: vi.fn(), pathname: { current: "/" },
}));
vi.mock("@/lib/track", () => ({ trackPoemView, trackPage }));
vi.mock("next/navigation", () => ({ usePathname: () => pathname.current }));

import { PageViewTracker, POEM_VIEW_DELAY_MS, usePoemViewBeacon } from "./ViewTracking";

function Probe({ id, enabled = true }: { id?: number; enabled?: boolean }) {
    const n = usePoemViewBeacon(id, enabled);
    return <span data-testid="count">{n === null ? "none" : n}</span>;
}

let visibility: DocumentVisibilityState = "visible";

beforeEach(() => {
    vi.useFakeTimers();
    trackPoemView.mockReset();
    trackPage.mockReset();
    trackPoemView.mockResolvedValue({ counted: true, view_count: 42 });
    visibility = "visible";
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => visibility });
});
afterEach(() => vi.useRealTimers());

describe("usePoemViewBeacon", () => {
    it("sends once after 3 s visible and returns the fresh count", async () => {
        const { rerender } = render(<Probe id={7} />);
        await act(async () => { vi.advanceTimersByTime(POEM_VIEW_DELAY_MS - 500); });
        expect(trackPoemView).not.toHaveBeenCalled();
        await act(async () => { vi.advanceTimersByTime(500); });
        expect(trackPoemView).toHaveBeenCalledWith(7);
        await act(async () => { await Promise.resolve(); });
        expect(screen.getByTestId("count").textContent).toBe("42");

        rerender(<Probe id={7} />);
        await act(async () => { vi.advanceTimersByTime(10_000); });
        expect(trackPoemView).toHaveBeenCalledTimes(1);
    });

    it("does not count time while the tab is hidden", async () => {
        visibility = "hidden";
        render(<Probe id={7} />);
        await act(async () => { vi.advanceTimersByTime(10_000); });
        expect(trackPoemView).not.toHaveBeenCalled();
        visibility = "visible";
        await act(async () => { vi.advanceTimersByTime(POEM_VIEW_DELAY_MS); });
        expect(trackPoemView).toHaveBeenCalledTimes(1);
    });

    it("does nothing when disabled or without an id, or if the user leaves early", async () => {
        const { unmount } = render(<><Probe id={undefined} /><Probe id={9} enabled={false} /></>);
        await act(async () => { vi.advanceTimersByTime(10_000); });
        expect(trackPoemView).not.toHaveBeenCalled();
        unmount();
        const early = render(<Probe id={3} />);
        await act(async () => { vi.advanceTimersByTime(1000); });
        early.unmount();
        await act(async () => { vi.advanceTimersByTime(10_000); });
        expect(trackPoemView).not.toHaveBeenCalled();
    });
});

describe("PageViewTracker", () => {
    it("sends on each route change, once per path, never for /admin", () => {
        pathname.current = "/";
        const { rerender } = render(<PageViewTracker />);
        rerender(<PageViewTracker />);
        pathname.current = "/explore";
        rerender(<PageViewTracker />);
        pathname.current = "/admin/analytics";
        rerender(<PageViewTracker />);
        expect(trackPage.mock.calls.map((c) => c[0])).toEqual(["/", "/explore"]);
    });
});
