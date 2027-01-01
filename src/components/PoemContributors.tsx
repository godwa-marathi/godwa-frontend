"use client";

import React, { useState } from "react";
import * as Popover from "@radix-ui/react-popover";
import { UserAvatar } from "@/components/Navbar";
import { useLanguage } from "@/lib/LanguageContext";
import { UserPublic } from "@/lib/types";

/** Small avatars shown before "+N". */
export const MAX_FACES = 5;

const nameOf = (u: UserPublic) => u.display_name || u.name;

function initials(u: UserPublic): string {
    const parts = nameOf(u).trim().split(/\s+/).filter(Boolean);
    return (parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : (parts[0] ?? "?").slice(0, 2)).toUpperCase();
}

/** Photo, else preset avatar, else initials (UserAvatar's generic icon says nothing about who it is). */
function Face({ user, size }: { user: UserPublic; size: number }) {
    if (user.avatar || (user.avatar_type === "preset" && user.avatar_preset)) {
        return <UserAvatar user={user} size={size} />;
    }
    return (
        <span
            aria-hidden="true"
            className="rounded-full bg-maroon/80 text-white font-semibold flex items-center justify-center font-english"
            style={{ width: size, height: size, fontSize: size * 0.38 }}
        >
            {initials(user)}
        </span>
    );
}

/**
 * Popover that opens on hover with a mouse and on tap with a finger (phones have no hover).
 * Each trigger carries the name as its accessible label.
 */
function NamePopover({ label, children, content, testId }: {
    label: string; children: React.ReactNode; content: React.ReactNode; testId?: string;
}) {
    const [open, setOpen] = useState(false);
    return (
        <Popover.Root open={open} onOpenChange={setOpen}>
            <Popover.Trigger asChild>
                <button
                    type="button"
                    aria-label={label}
                    data-testid={testId}
                    onPointerEnter={(e) => { if (e.pointerType === "mouse") setOpen(true); }}
                    onPointerLeave={(e) => { if (e.pointerType === "mouse") setOpen(false); }}
                    // A click only opens: with a mouse the hover already opened it, and Radix's
                    // toggle would close it again. Tapping outside or Escape closes it.
                    onClick={(e) => { e.preventDefault(); setOpen(true); }}
                    className="relative rounded-full ring-2 ring-white hover:z-10 focus:z-10 focus:outline-none focus-visible:ring-maroon/40 transition-transform hover:-translate-y-0.5"
                >
                    {children}
                </button>
            </Popover.Trigger>
            <Popover.Portal>
                <Popover.Content
                    side="top"
                    sideOffset={6}
                    onOpenAutoFocus={(e) => e.preventDefault()}
                    className="z-50 rounded-lg bg-[#2B2A27] px-3 py-1.5 text-xs text-white font-english shadow-lg max-w-[240px]"
                >
                    {content}
                    <Popover.Arrow className="fill-[#2B2A27]" />
                </Popover.Content>
            </Popover.Portal>
        </Popover.Root>
    );
}

interface Props {
    /** The person who submitted the poem (primary credit). */
    submitter?: UserPublic | null;
    /** Readers whose corrections were accepted (secondary credit), oldest first. */
    improvers?: UserPublic[];
    className?: string;
}

/** One "Contributors" block: the submitter by name, then everyone who improved the poem as small faces. */
export function PoemContributors({ submitter, improvers = [], className = "" }: Props) {
    const { t, language } = useLanguage();
    const others = improvers.filter((u) => u.id !== submitter?.id);
    if (!submitter && others.length === 0) return null;

    const shown = others.slice(0, MAX_FACES);
    const hidden = others.length - shown.length;
    const marathi = language === "devanagari";

    return (
        <section aria-label={t.contributors_title} data-testid="poem-contributors"
            className={`pt-6 border-t border-maroon/10 text-xs text-foreground/55 font-english ${className}`}>
            <h2 className="uppercase tracking-widest text-[10px] font-bold text-foreground/30 mb-2">{t.contributors_title}</h2>
            <div className="flex flex-wrap items-center justify-center lg:justify-start gap-x-3 gap-y-2">
                {submitter && (
                    <div className="flex items-center gap-2" data-testid="contributor-submitter">
                        <Face user={submitter} size={26} />
                        <div className="leading-tight text-left">
                            <div className="text-sm font-semibold text-foreground/80">{nameOf(submitter)}</div>
                            <div className={`text-[11px] text-foreground/45 ${marathi ? "font-marathi" : ""}`}>{t.contributors_submitted}</div>
                        </div>
                    </div>
                )}
                {others.length > 0 && (
                    <div className="flex items-center gap-2" data-testid="contributor-improvers">
                        {submitter && <span aria-hidden="true" className="text-foreground/25">·</span>}
                        <span className={marathi ? "font-marathi" : ""}>{t.contributors_improved_by}</span>
                        <div className="flex items-center -space-x-1.5">
                            {shown.map((u) => (
                                <NamePopover key={u.id} label={nameOf(u)} testId="contributor-face" content={nameOf(u)}>
                                    <Face user={u} size={22} />
                                </NamePopover>
                            ))}
                            {hidden > 0 && (
                                <NamePopover
                                    label={`+${hidden}`}
                                    testId="contributor-more"
                                    content={
                                        <ul className="space-y-0.5" aria-label={t.contributors_improved_by}>
                                            {others.map((u) => <li key={u.id}>{nameOf(u)}</li>)}
                                        </ul>
                                    }
                                >
                                    <span className="rounded-full bg-foreground/10 text-foreground/70 font-semibold flex items-center justify-center"
                                        style={{ width: 22, height: 22, fontSize: 9 }}>
                                        +{hidden}
                                    </span>
                                </NamePopover>
                            )}
                        </div>
                    </div>
                )}
            </div>
        </section>
    );
}
