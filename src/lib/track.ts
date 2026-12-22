/**
 * Anonymous view beacons (backend: app/routers/analytics.py). No cookies are set or read
 * except the existing login cookie, which is sent only so the API can skip admins' own visits.
 * Bodies are text/plain so anonymous requests need no CORS preflight. These never throw.
 */
import Cookies from "js-cookie";
import { API_BASE_URL } from "./api";

export interface TrackPoemResult {
    counted: boolean;
    view_count: number;
}

function isAutomated(): boolean {
    return typeof navigator !== "undefined" && !!(navigator as any).webdriver;
}

function headers(): Record<string, string> {
    const h: Record<string, string> = { "Content-Type": "text/plain" };
    const token = Cookies.get("godwa_access_token");
    if (token) h.Authorization = `Bearer ${token}`;
    return h;
}

export async function trackPoemView(poemId: number): Promise<TrackPoemResult | null> {
    if (isAutomated()) return null;
    try {
        const res = await fetch(`${API_BASE_URL}/api/track/poem/${poemId}`, {
            method: "POST", keepalive: true, headers: headers(), body: "",
        });
        if (!res.ok) return null;
        return (await res.json()) as TrackPoemResult;
    } catch {
        return null;
    }
}

export async function trackPage(path: string): Promise<void> {
    if (isAutomated() || path.startsWith("/admin")) return;
    try {
        await fetch(`${API_BASE_URL}/api/track/page`, {
            method: "POST", keepalive: true, headers: headers(), body: JSON.stringify({ path }),
        });
    } catch {
        /* analytics must never break the page */
    }
}
