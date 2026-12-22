"use client";

import React from "react";
import Link from "next/link";
import { ExplorePoem } from "@/lib/types";
import { useLanguage } from "@/lib/LanguageContext";

/** 1234 -> "1.2k". Keeps the likes/views group short. */
export function compactNumber(n: number): string {
    if (n < 1000) return String(n);
    if (n < 1_000_000) return `${(n / 1000).toFixed(n < 10_000 ? 1 : 0).replace(/\.0$/, "")}k`;
    return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
}

interface Props {
    poem: ExplorePoem;
    /** Called when a tag is clicked (filters the list instead of navigating away). */
    onTagClick?: (slug: string) => void;
}

/**
 * Compact 3-line poem row (Explore). Same layout on phone and desktop:
 *   1. title ............................ poet
 *   2. first line of the poem (one line, ellipsis)
 *   3. #tags +N ...................... ♥ likes · ◎ views
 * The title link is stretched over the whole row; poet and tags sit above it (z-10),
 * so there are no nested links.
 */
export function PoemRow({ poem, onTagClick }: Props) {
    const { language } = useLanguage();
    const roman = language === "roman";
    const title = roman ? (poem.title_roman || poem.title) : poem.title;
    const line = roman ? (poem.first_line_roman || poem.first_line) : poem.first_line;
    const poetName = poem.poet ? (roman ? (poem.poet.name_roman || poem.poet.name) : poem.poet.name) : null;
    const href = `/poem/${poem.url_slug || poem.id}`;
    const extraTags = Math.max(0, poem.tag_count - poem.tags.length);
    const fontClass = roman ? "font-english" : "font-marathi";

    return (
        <article
            data-testid="poem-row"
            className="group relative border-b border-gold/10 py-3 hover:bg-gold/[0.03] transition-colors"
        >
            <div className="flex items-baseline justify-between gap-3 min-w-0">
                <h3 className={`min-w-0 truncate text-[15px] font-bold text-foreground ${fontClass}`}>
                    <Link href={href} className="after:absolute after:inset-0 group-hover:text-maroon focus:outline-none focus-visible:underline">
                        {title}
                    </Link>
                </h3>
                {poetName && poem.poet && (
                    <Link
                        href={`/poets/${poem.poet.id}`}
                        data-testid="poem-row-poet"
                        className={`relative z-10 shrink-0 max-w-[45%] truncate text-[13px] text-foreground/60 hover:text-maroon hover:underline ${fontClass}`}
                    >
                        {poetName}
                    </Link>
                )}
            </div>

            {line && (
                <p className={`mt-1 truncate text-[13px] text-foreground/70 ${fontClass}`}>{line}</p>
            )}

            <div className="mt-1 flex items-center justify-between gap-3 text-xs min-w-0">
                <div className="flex min-w-0 items-center gap-2 overflow-hidden whitespace-nowrap text-foreground/45">
                    {poem.tags.map((tag) => (
                        <button
                            key={tag.slug}
                            type="button"
                            onClick={(e) => { e.preventDefault(); e.stopPropagation(); onTagClick?.(tag.slug); }}
                            className="relative z-10 truncate hover:text-maroon hover:underline"
                        >
                            #{tag.name}
                        </button>
                    ))}
                    {extraTags > 0 && <span className="shrink-0">+{extraTags}</span>}
                </div>
                <span data-testid="poem-row-stats" className="shrink-0 whitespace-nowrap font-english text-foreground/60">
                    <span aria-label={`${poem.like_count} likes`}>♥ {compactNumber(poem.like_count)}</span>
                    {typeof poem.view_count === "number" && (
                        <span aria-label={`${poem.view_count} views`}> · ◎ {compactNumber(poem.view_count)}</span>
                    )}
                </span>
            </div>
        </article>
    );
}
