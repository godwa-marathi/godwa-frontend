/**
 * Format a timestamp from the API for display.
 *
 * The backend stores naive UTC datetimes (`DateTime` without timezone) and
 * serializes them without a "Z" suffix, e.g. "2026-11-04T10:00:00". JavaScript
 * would read that as LOCAL time and show it hours off. If the string carries no
 * timezone, treat it as UTC.
 */
export function parseApiDate(value: string | null | undefined): Date | null {
    if (!value) return null;
    const hasZone = /([zZ]|[+-]\d{2}:?\d{2})$/.test(value);
    const date = new Date(hasZone ? value : `${value}Z`);
    return Number.isNaN(date.getTime()) ? null : date;
}

/** "4 Nov 2026, 3:14 pm" in the reader's locale, or null when there is no date. */
export function formatApiDateTime(value: string | null | undefined, locale = "en-IN"): string | null {
    const date = parseApiDate(value);
    if (!date) return null;
    return new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }).format(date);
}

/** "2 days ago", "3 hours ago", "just now". Falls back to null without a date. */
export function formatTimeAgo(value: string | null | undefined, now: Date = new Date(), locale = "en"): string | null {
    const date = parseApiDate(value);
    if (!date) return null;
    const seconds = Math.round((date.getTime() - now.getTime()) / 1000);
    const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
    const units: [Intl.RelativeTimeFormatUnit, number][] = [
        ["day", 86400],
        ["hour", 3600],
        ["minute", 60],
    ];
    for (const [unit, size] of units) {
        if (Math.abs(seconds) >= size) return rtf.format(Math.round(seconds / size), unit);
    }
    return rtf.format(0, "second");
}
