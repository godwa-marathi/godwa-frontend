"use client";

import { useLanguage } from "@/lib/LanguageContext";
import { PoemOut } from "@/lib/types";
import { splitMarathiText } from "@/lib/utils";
import { BookOpen, AlignCenter, AlignLeft, AlignJustify, FileText, Languages, Info } from "lucide-react";
import React from "react";
import { WordTooltip } from "./WordTooltip";
import { InlineEdit } from "@/components/suggest/InlineEdit";
import { sendSuggestion } from "@/lib/suggestionApi";
import { Pencil } from "lucide-react";

const MAX_LINE = 500;

interface RekhtaReaderProps {
    poem: PoemOut;
    /** Readers are fixing text: each line shows a pencil that opens an inline editor. */
    suggestMode?: boolean;
}

export const RekhtaReader: React.FC<RekhtaReaderProps> = ({ poem, suggestMode = false }) => {
    const { language, t } = useLanguage();
    const [editingRow, setEditingRow] = React.useState<number | null>(null);
    React.useEffect(() => { if (!suggestMode) setEditingRow(null); }, [suggestMode]);
    const [viewMode, setViewMode] = React.useState<"poem" | "with_meaning" | "meaning">("poem");
    const [alignment, setAlignment] = React.useState<"center" | "left" | "justify">("center");
    const [activeWordId, setActiveWordId] = React.useState<string | null>(null);

    const hasRoman = !!poem.body_roman;
    const showRoman = language === "roman" && hasRoman;

    const marathiBody = poem.body_marathi || "";
    const romanBody = poem.body_roman || "";
    const hasMeaning = !!poem.body_meaning;
    const meaningBody = poem.body_meaning || "";

    // Normalize all kinds of newlines (double-escaped \\n, \r\n, \r) to \n
    const normalizeNewlines = (text: string) => {
        return text
            .replace(/\\r\\n/g, "\n")
            .replace(/\\n/g, "\n")
            .replace(/\\r/g, "\n")
            .replace(/\r\n/g, "\n")
            .replace(/\r/g, "\n");
    };

    const cleanMarathi = marathiBody ? normalizeNewlines(marathiBody).split("\n").map(l => l.trim()).filter(l => l !== "") : [];
    const cleanRoman = romanBody ? normalizeNewlines(romanBody).split("\n").map(l => l.trim()).filter(l => l !== "") : [];
    const cleanMeaning = meaningBody ? normalizeNewlines(meaningBody).split("\n").map(l => l.trim()).filter(l => l !== "") : [];

    const originalLines = marathiBody ? normalizeNewlines(marathiBody).split("\n") : [];
    
    let cleanIdx = 0;
    const alignedRows: Array<{
        marathiLine: string;
        romanLine: string;
        meaningLine: string;
        isStanzaBreak: boolean;
    }> = [];

    for (const line of originalLines) {
        if (line.trim() === "") {
            alignedRows.push({
                marathiLine: "",
                romanLine: "",
                meaningLine: "",
                isStanzaBreak: true
            });
        } else {
            alignedRows.push({
                marathiLine: cleanMarathi[cleanIdx] || "",
                romanLine: cleanRoman[cleanIdx] || "",
                meaningLine: cleanMeaning[cleanIdx] || "",
                isStanzaBreak: false
            });
            cleanIdx++;
        }
    }

    const maxLeftover = Math.max(cleanRoman.length, cleanMeaning.length);
    while (cleanIdx < maxLeftover) {
        alignedRows.push({
            marathiLine: cleanMarathi[cleanIdx] || "",
            romanLine: cleanRoman[cleanIdx] || "",
            meaningLine: cleanMeaning[cleanIdx] || "",
            isStanzaBreak: false
        });
        cleanIdx++;
    }

    return (
        <div className="flex flex-col w-full">
            {/* Centered content container - max 600px like Rekhta, but responsive */}
            <div className="w-full max-w-[600px] mx-auto">

                {/* Minimal Reader Toolbar */}
                <div className="flex items-center justify-between gap-3 mb-4 pb-3 border-b border-gold/10">
                    {/* Left: Alignment Toggle */}
                    <div className="tour-step-align flex items-center bg-foreground/5 p-0.5 rounded-md border border-gold/5 animate-in fade-in duration-300">
                        <button
                            onClick={() => setAlignment("left")}
                            className={`p-1.5 rounded-md transition-all ${
                                alignment === "left"
                                    ? "bg-gold text-white shadow-sm"
                                    : "text-foreground/60 hover:text-foreground hover:bg-foreground/5"
                            }`}
                            title="Left Align"
                        >
                            <AlignLeft className="w-3.5 h-3.5" />
                        </button>
                        <button
                            onClick={() => setAlignment("center")}
                            className={`p-1.5 rounded-md transition-all ${
                                alignment === "center"
                                    ? "bg-gold text-white shadow-sm"
                                    : "text-foreground/60 hover:text-foreground hover:bg-foreground/5"
                            }`}
                            title="Center Align"
                        >
                            <AlignCenter className="w-3.5 h-3.5" />
                        </button>
                        <button
                            onClick={() => setAlignment("justify")}
                            className={`p-1.5 rounded-md transition-all ${
                                alignment === "justify"
                                    ? "bg-gold text-white shadow-sm"
                                    : "text-foreground/60 hover:text-foreground hover:bg-foreground/5"
                            }`}
                            title="Justify Align"
                        >
                            <AlignJustify className="w-3.5 h-3.5" />
                        </button>
                    </div>

                    {/* Right: Meaning Mode Toggle (Only if hasMeaning) */}
                    {hasMeaning && (
                        <div className="tour-step-translate flex items-center bg-foreground/5 p-0.5 rounded-md border border-gold/5 text-xs font-english animate-in fade-in duration-300">
                            <button
                                onClick={() => setViewMode("poem")}
                                className={`px-2.5 py-1.5 rounded-md transition-all flex items-center ${
                                    viewMode === "poem"
                                        ? "bg-gold text-white shadow-sm"
                                        : "text-foreground/60 hover:text-foreground hover:bg-foreground/5"
                                }`}
                                title="Poem Only"
                            >
                                <FileText className="w-3.5 h-3.5" />
                                {viewMode === "poem" && (
                                    <span className="text-[11px] font-medium ml-1.5 animate-in fade-in duration-200">Poem</span>
                                )}
                            </button>
                            <button
                                onClick={() => setViewMode("with_meaning")}
                                className={`px-2.5 py-1.5 rounded-md transition-all flex items-center ${
                                    viewMode === "with_meaning"
                                        ? "bg-gold text-white shadow-sm"
                                        : "text-foreground/60 hover:text-foreground hover:bg-foreground/5"
                                }`}
                                title="Poem + Meaning"
                            >
                                <Languages className="w-3.5 h-3.5" />
                                {viewMode === "with_meaning" && (
                                    <span className="text-[11px] font-medium ml-1.5 animate-in fade-in duration-200">Bilingual</span>
                                )}
                            </button>
                            <button
                                onClick={() => setViewMode("meaning")}
                                className={`px-2.5 py-1.5 rounded-md transition-all flex items-center ${
                                    viewMode === "meaning"
                                        ? "bg-gold text-white shadow-sm"
                                        : "text-foreground/60 hover:text-foreground hover:bg-foreground/5"
                                }`}
                                title="Meaning Only"
                            >
                                <Info className="w-3.5 h-3.5" />
                                {viewMode === "meaning" && (
                                    <span className="text-[11px] font-medium ml-1.5 animate-in fade-in duration-200">Meaning</span>
                                )}
                            </button>
                        </div>
                    )}
                </div>

                {/* Poem Body - Minimalist, centered, left-aligned or justified, tight line heights, stanza breaks */}
                <div className={`animate-in fade-in duration-700 w-full py-2 ${alignment === "center" ? "text-center" : (alignment === "justify" ? "text-justify" : "text-left")}`}>
                    {alignedRows.map((row, idx) => {
                        const isEmptyLine = row.isStanzaBreak;
                        const romanLine = row.romanLine;
                        const isRomanEmpty = !romanLine || romanLine.trim() === "";
                        const meaningLine = row.meaningLine;
                        const isMeaningEmpty = !meaningLine || meaningLine.trim() === "";

                        // Empty line = stanza break spacer
                        if (isEmptyLine && (!showRoman || isRomanEmpty) && (viewMode !== "meaning" || isMeaningEmpty)) {
                            return <div key={idx} className="h-5 md:h-7" />;
                        }

                        // Special case: meaning only empty line
                        if (viewMode === "meaning" && isMeaningEmpty) {
                            return <div key={idx} className="h-5 md:h-7" />;
                        }

                        const alignmentClass = alignment === "center" ? "justify-center text-center" : "justify-start text-left";

                        // A reader is fixing this line: show the Devanagari text in a box instead.
                        if (suggestMode && editingRow === idx && row.marathiLine) {
                            return (
                                <div key={idx} className="w-full my-1 text-left" data-testid="line-editor">
                                    <InlineEdit
                                        singleLine
                                        initial={row.marathiLine}
                                        maxLength={MAX_LINE}
                                        onSend={(value) => sendSuggestion({
                                            target: "poem", field: "line", poem_id: poem.id,
                                            line_no: idx, old_value: row.marathiLine, new_value: value,
                                        })}
                                        onCancel={() => setEditingRow(null)}
                                        onDone={() => setEditingRow(null)}
                                    />
                                </div>
                            );
                        }

                        return (
                            <div 
                                key={idx} 
                                className={`relative w-full mb-0.5 flex flex-col ${
                                    alignment === "center" 
                                        ? "items-center" 
                                        : (alignment === "justify" ? "items-stretch" : "items-start px-2 sm:px-4")
                                }`}
                            >
                                {/* Poem Line (only if NOT in meaning_only mode) */}
                                {viewMode !== "meaning" && (
                                    <>
                                        {/* Devanagari Line */}
                                        <div className={`${showRoman ? "hidden" : "block"} w-full`}>
                                            <div className={`text-[13px] min-[360px]:text-[14px] min-[400px]:text-[15px] sm:text-lg md:text-xl lg:text-[1.4rem] font-marathi leading-[1.7] text-foreground/90 py-0 ${
                                                alignment === "justify" 
                                                    ? "text-justify [text-align-last:justify] w-full max-w-[90%] mx-auto block" 
                                                    : `flex flex-wrap ${alignmentClass} gap-x-0.5 md:gap-x-1`
                                            }`}>
                                                {splitMarathiText(row.marathiLine).map((word, wordIdx) => {
                                                    const wordId = `mr-${idx}-${wordIdx}`;
                                                    return (
                                                        <React.Fragment key={wordIdx}>
                                                            <WordTooltip 
                                                                word={word}
                                                                poemId={poem.id}
                                                                isOpen={activeWordId === wordId}
                                                                onOpenChange={(open) => setActiveWordId(open ? wordId : null)}
                                                                className={idx === 0 && wordIdx === 0 ? "tour-step-word" : ""}
                                                            />
                                                            {wordIdx < splitMarathiText(row.marathiLine).length - 1 && " "}
                                                        </React.Fragment>
                                                    );
                                                })}
                                            </div>
                                        </div>

                                        {/* Roman Transliteration */}
                                        {romanLine && (
                                            <div className={`${showRoman ? "block" : "hidden"} text-[12px] min-[360px]:text-[13px] min-[400px]:text-[13.5px] sm:text-base md:text-[18px] lg:text-[19px] font-lora italic font-medium text-foreground/90 leading-[1.7] py-0 tracking-[0.01em] max-w-[55ch] mx-auto ${
                                                alignment === "justify" 
                                                    ? "text-justify [text-align-last:justify] w-full block" 
                                                    : `flex flex-wrap ${alignmentClass} gap-x-0.5 md:gap-x-1`
                                            }`}>
                                                {romanLine.split(" ").map((word, wordIdx) => {
                                                    const wordId = `rom-${idx}-${wordIdx}`;
                                                    return (
                                                        <React.Fragment key={wordIdx}>
                                                            <WordTooltip
                                                                word={word}
                                                                isRoman={true}
                                                                isOpen={activeWordId === wordId}
                                                                onOpenChange={(open) => setActiveWordId(open ? wordId : null)}
                                                            />
                                                            {wordIdx < romanLine.split(" ").length - 1 && " "}
                                                        </React.Fragment>
                                                    );
                                                })}
                                            </div>
                                        )}
                                    </>
                                )}

                                {suggestMode && viewMode !== "meaning" && row.marathiLine && (
                                    <button
                                        type="button"
                                        aria-label={t.suggest_edit_line}
                                        title={t.suggest_edit_line}
                                        data-testid="edit-line"
                                        onClick={() => setEditingRow(idx)}
                                        className="absolute right-0 top-1 p-1.5 rounded-full text-maroon/60 hover:text-maroon hover:bg-maroon/5"
                                    >
                                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                    </button>
                                )}

                                {/* Meaning Line (only if in with_meaning or meaning_only mode) */}
                                {!isMeaningEmpty && (
                                    <div 
                                        className={`${viewMode !== "poem" ? "block" : "hidden"} w-full font-english text-foreground/55 leading-snug ${
                                            viewMode === "meaning" 
                                                ? "text-sm sm:text-[15px] md:text-base py-0.5" 
                                                : "text-[10px] min-[360px]:text-[11px] min-[400px]:text-[12px] sm:text-xs md:text-sm italic mt-0.5 mb-0 py-0 border-l-2 border-gold/20 pl-2.5 ml-1"
                                        } ${
                                            alignment === "center" 
                                                ? "text-center border-l-0 pl-0 ml-0" 
                                                : (alignment === "justify" ? "text-justify w-full max-w-[90%] mx-auto border-l-0 pl-0 ml-0" : "text-left")
                                        }`}
                                    >
                                        {meaningLine}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>

                {/* Metre/Chhanda Info - Minimal card below poem */}
                {poem.chhanda_name && (
                    <div className="mt-16 p-5 rounded-lg bg-gold/3 border border-gold/10 flex flex-col gap-1.5">
                        <div className="text-[9px] uppercase tracking-[0.25em] text-gold/70 font-bold">Chhanda / Metre</div>
                        <div className="text-base font-marathi font-semibold text-maroon">
                            {poem.chhanda_name}
                        </div>
                        {poem.description && (
                            <p className="text-xs text-foreground/60 font-english leading-relaxed mt-1">
                                {poem.description}
                            </p>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
};