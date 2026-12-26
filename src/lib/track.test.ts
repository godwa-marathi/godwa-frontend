import { describe, it, expect, vi, beforeEach } from "vitest";

const { cookieGet } = vi.hoisted(() => ({ cookieGet: vi.fn() }));
vi.mock("js-cookie", () => ({ default: { get: cookieGet } }));

import { trackPage, trackPoemView } from "./track";

const fetchMock = vi.fn();

beforeEach(() => {
    fetchMock.mockReset();
    cookieGet.mockReset();
    (globalThis as any).fetch = fetchMock;
    Object.defineProperty(navigator, "webdriver", { configurable: true, get: () => false });
});

describe("track", () => {
    it("posts a poem view as text/plain with keepalive and returns the count", async () => {
        fetchMock.mockResolvedValue({ ok: true, json: async () => ({ counted: true, view_count: 5 }) });
        expect(await trackPoemView(3)).toEqual({ counted: true, view_count: 5 });
        const [url, opts] = fetchMock.mock.calls[0];
        expect(url).toMatch(/\/api\/track\/poem\/3$/);
        expect(opts).toMatchObject({ method: "POST", keepalive: true });
        expect(opts.headers["Content-Type"]).toBe("text/plain");
        expect(opts.headers.Authorization).toBeUndefined(); // anonymous: no login needed
    });

    it("sends the login token when present (so the API can skip admins)", async () => {
        cookieGet.mockReturnValue("tok");
        fetchMock.mockResolvedValue({ ok: true, json: async () => ({ counted: false, view_count: 1 }) });
        await trackPoemView(3);
        expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe("Bearer tok");
    });

    it("never throws and returns null on errors", async () => {
        fetchMock.mockRejectedValue(new Error("offline"));
        expect(await trackPoemView(3)).toBeNull();
        fetchMock.mockResolvedValue({ ok: false });
        expect(await trackPoemView(3)).toBeNull();
        await expect(trackPage("/x")).resolves.toBeUndefined();
    });

    it("sends the page path, skips admin pages and automated browsers", async () => {
        fetchMock.mockResolvedValue({ ok: true });
        await trackPage("/explore");
        expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ path: "/explore" });
        await trackPage("/admin");
        Object.defineProperty(navigator, "webdriver", { configurable: true, get: () => true });
        await trackPage("/");
        expect(await trackPoemView(1)).toBeNull();
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });
});
