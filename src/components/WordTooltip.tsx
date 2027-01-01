"use client";

import React from "react";
import * as Tooltip from "@radix-ui/react-tooltip";
import { motion, AnimatePresence } from "framer-motion";
import { WordOut } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useLanguage } from "@/lib/LanguageContext";
import { Loader2, AlertCircle, X, Pencil } from "lucide-react";
import { InlineEdit } from "@/components/suggest/InlineEdit";
import { sendSuggestion } from "@/lib/suggestionApi";

type MeaningField = "definition_en" | "definition_mr";
const MAX_MEANING = 300;

interface WordTooltipProps {
    word: string;
    data?: WordOut;
    isRoman?: boolean;
    isOpen: boolean;
    onOpenChange: (open: boolean) => void;
    className?: string;
    /** The poem this word appears in, sent with a suggested meaning. */
    poemId?: number;
}

export const WordTooltip: React.FC<WordTooltipProps> = ({ 
    word, 
    data, 
    isRoman = false,
    isOpen,
    onOpenChange,
    className,
    poemId,
}) => {
    const { t, language } = useLanguage();
    const [showNotFound, setShowNotFound] = React.useState(false);
    // Which meaning the reader is editing right now (null = just reading).
    const [editField, setEditField] = React.useState<MeaningField | null>(null);

    React.useEffect(() => {
        if (!isOpen) setEditField(null);
    }, [isOpen]);

    // Extract clean word based on script type
    const cleanWord = isRoman
        ? word.trim().replace(/[^\p{L}\p{M}\p{N}]/gu, "")
        : word.trim().replace(/[^\u0900-\u097F]/g, "");

    // 3-Second Timeout Logic
    React.useEffect(() => {
        let timer: NodeJS.Timeout;
        if (isOpen && !data && !showNotFound) {
            timer = setTimeout(() => {
                setShowNotFound(true);
            }, 3000);
        } else if (!isOpen) {
            setShowNotFound(false);
        }
        return () => clearTimeout(timer);
    }, [isOpen, data, showNotFound]);

    // Lazy load word meaning when tooltip opens (only if not pre-loaded)
    const { data: fetchedMeanings, isLoading } = useQuery({
        queryKey: ["word", "meaning", cleanWord],
        queryFn: async () => {
            if (!cleanWord) return [];
            // If Roman, we might want to hint the API, but typically it auto-detects or searches 'word_alternate'
            const result = await api.get<WordOut[]>(`/api/words/meaning?word=${encodeURIComponent(cleanWord)}`);
            return result;
        },
        enabled: isOpen && !data && cleanWord.length > 0 && !showNotFound, // Only fetch when tooltip opens and no pre-loaded data
    });

    // Use pre-loaded data if available, otherwise use fetched data
    const wordData = data || (fetchedMeanings && fetchedMeanings.length > 0 ? fetchedMeanings[0] : null);

    // If forced timeout (and still loading or no data), shows not found
    const effectiveLoading = isLoading && !showNotFound;
    const effectiveNotFound = showNotFound || (!effectiveLoading && !wordData);

    // If no word data and no clean word to search, just render text
    if (!data && !isOpen && !cleanWord) return <span>{word}</span>;

    // Readers can suggest meanings for Devanagari words (spelling fixes are made on the poem line itself).
    const canSuggest = !isRoman && cleanWord.length > 0 && wordData?.script_detected !== "roman";

    const sendMeaning = (field: MeaningField) => (value: string) =>
        sendSuggestion({
            target: "word",
            field,
            new_value: value,
            word_id: typeof wordData?.id === "number" ? wordData.id : undefined,
            word_text: cleanWord,
            // The poem being read: an accepted meaning shows in its changelog and credits the reader.
            ...(poemId ? { poem_id: poemId } : {}),
        });

    const editBox = (field: MeaningField, initial: string) => (
        <InlineEdit
            key={field}
            initial={initial}
            maxLength={MAX_MEANING}
            placeholder={t.suggest_meaning_placeholder}
            onSend={sendMeaning(field)}
            onCancel={() => setEditField(null)}
            onDone={() => setEditField(null)}
        />
    );

    const pencil = (field: MeaningField) => canSuggest && (
        <button
            type="button"
            aria-label={t.suggest_cta}
            title={t.suggest_cta}
            data-testid={`suggest-${field}`}
            onClick={(e) => { e.stopPropagation(); setEditField(field); }}
            className="p-1 -m-1 rounded text-maroon/50 hover:text-maroon hover:bg-maroon/5 cursor-pointer"
        >
            <Pencil className="w-3 h-3" aria-hidden="true" />
        </button>
    );

    /** "Do you know the meaning? Please contribute." as a button that opens the editor. */
    const contribute = () => {
        if (!canSuggest) {
            return <span data-testid="word-contribute" className="block mt-1 text-maroon/80">{t.word_no_meaning_contribute}</span>;
        }
        if (editField) {
            return (
                <div className="mt-2 text-left" data-testid="contribute-editor">
                    <div className="flex gap-2 mb-1.5" role="group">
                        {(["definition_en", "definition_mr"] as MeaningField[]).map((f) => (
                            <button key={f} type="button" aria-pressed={editField === f} onClick={() => setEditField(f)}
                                className={`text-xs px-2.5 py-1 rounded-full border ${editField === f ? "bg-maroon text-white border-maroon" : "border-maroon/30 text-maroon"}`}>
                                {f === "definition_en" ? "English" : "मराठी"}
                            </button>
                        ))}
                    </div>
                    {editBox(editField, "")}
                </div>
            );
        }
        return (
            <button type="button" data-testid="word-contribute" onClick={(e) => { e.stopPropagation(); setEditField("definition_en"); }}
                className="mt-1 inline-flex items-center gap-1.5 text-maroon font-medium hover:underline cursor-pointer text-left">
                <Pencil className="w-3 h-3 shrink-0" aria-hidden="true" />
                {t.word_no_meaning_contribute}
            </button>
        );
    };

    return (
        <Tooltip.Provider delayDuration={0}>
            <Tooltip.Root open={isOpen} onOpenChange={(newOpen) => {
                // Prevent automatic hover behavior - only allow manual control for closing.
                // While the reader is typing a suggestion, the card must not vanish under them.
                if (!newOpen && !editField) {
                    onOpenChange(false);
                }
            }}>
                <Tooltip.Trigger asChild>
                    <span
                        onClick={(e) => {
                            e.stopPropagation();
                            onOpenChange(!isOpen);
                        }}
                        onPointerEnter={(e) => {
                            // Prevent hover from opening tooltip
                            e.preventDefault();
                        }}
                        onPointerLeave={(e) => {
                            // Prevent hover leave from closing tooltip
                            e.preventDefault();
                        }}
                        className={`cursor-pointer hover:text-maroon transition-colors decoration-gold/30 hover:underline underline-offset-4 decoration-2 inline-block mx-0.5 ${className || ''}`}
                    >
                        {word}
                    </span>
                </Tooltip.Trigger>
                <Tooltip.Portal>
                    <Tooltip.Content
                        // Without a label Radix renders the whole card a second time (hidden, for screen
                        // readers), which would duplicate the editor and steal its focus.
                        aria-label={cleanWord || word}
                        className="z-50 select-none animate-in fade-in zoom-in-95 duration-200"
                        sideOffset={5}
                    >
                        <motion.div
                            initial={{ opacity: 0, y: 5, scale: 0.98 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, y: 5, scale: 0.98 }}
                            className="bg-white border border-border/40 shadow-xl rounded-xl p-5 w-[350px] md:w-[400px] max-w-[90vw] relative overflow-hidden"
                            onClick={(e) => e.stopPropagation()}
                        >
                            {/* Absolute Close Button */}
                            <button
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onOpenChange(false);
                                }}
                                className="absolute top-4 right-4 p-1 rounded-full text-foreground/30 hover:text-foreground/75 hover:bg-foreground/5 transition-colors cursor-pointer z-10"
                                title="Close"
                            >
                                <X className="w-4 h-4" />
                            </button>

                            {effectiveLoading ? (
                                <div className="flex items-center justify-center py-6">
                                    <Loader2 className="w-6 h-6 text-maroon animate-spin" />
                                    <span className="ml-2 text-sm text-foreground/60">Searching dictionary...</span>
                                </div>
                            ) : wordData ? (
                                <div className="flex flex-col gap-3">
                                    {/* Header: Word + Gender + Alternate */}
                                    <div className="flex flex-col border-b pb-2">
                                        <div className="flex items-start justify-between pr-6">
                                            <span className="text-2xl font-marathi font-bold text-maroon leading-none">
                                                {wordData.devnagri || wordData.word || cleanWord}
                                            </span>
                                            {wordData.gender && (
                                                <span className="text-xs px-2 py-0.5 bg-maroon/10 text-maroon rounded-full font-medium shrink-0 ml-2">
                                                    {wordData.gender === 'm' ? 'पुल्लिंग' : wordData.gender === 'f' ? 'स्त्रीलिंग' : 'नपुंसकलिंग'}
                                                </span>
                                            )}
                                        </div>

                                        {/* Alternate Word / Transliteration */}
                                        {wordData.word_alternate && (
                                            <div className="text-sm text-foreground/60 font-english mt-1">
                                                {wordData.word_alternate}
                                            </div>
                                        )}

                                        {wordData.pronunciation && (
                                            <div className="text-xs italic text-gray-500 font-english mt-0.5">
                                                /{wordData.pronunciation}/
                                            </div>
                                        )}
                                    </div>

                                    {/* Definitions: Primary (Marathi) & Secondary (English) */}
                                    {(() => {
                                        const isRomanScript = wordData.script_detected === "roman";
                                        const marathiDefinition = isRomanScript
                                            ? (wordData.definition_secondary || wordData.definition_mr)
                                            : (wordData.definition_primary || wordData.definition_mr);
                                        const englishDefinition = isRomanScript
                                            ? (wordData.definition_primary || wordData.definition_en)
                                            : (wordData.definition_secondary || wordData.definition_en);

                                        return (
                                            <div className="space-y-3">
                                                {!marathiDefinition && !englishDefinition && (
                                                    <div className={`text-sm text-foreground/60 leading-relaxed ${language === "devanagari" ? "font-marathi" : "font-english"}`}>
                                                        {t.word_no_meaning_body}
                                                        {contribute()}
                                                    </div>
                                                )}
                                                {marathiDefinition && (
                                                    <div className="bg-gold/5 p-2 rounded-lg border border-gold/10">
                                                        <div className="flex items-center justify-between mb-1">
                                                            <div className="text-[9px] uppercase tracking-wider text-gold font-bold">MARATHI</div>
                                                            {editField !== "definition_mr" && pencil("definition_mr")}
                                                        </div>
                                                        {editField === "definition_mr" ? (
                                                            editBox("definition_mr", wordData.definition_mr ?? marathiDefinition)
                                                        ) : (
                                                            <p className="text-sm font-marathi text-foreground leading-relaxed font-medium">
                                                                {marathiDefinition}
                                                            </p>
                                                        )}
                                                    </div>
                                                )}

                                                {englishDefinition && (
                                                    <div>
                                                        <div className="flex items-center justify-between mb-0.5">
                                                            <div className="text-[9px] uppercase tracking-wider text-foreground/30 font-bold">ENGLISH</div>
                                                            {editField !== "definition_en" && pencil("definition_en")}
                                                        </div>
                                                        {editField === "definition_en" ? (
                                                            editBox("definition_en", wordData.definition_en ?? englishDefinition)
                                                        ) : (
                                                            <p className="text-sm font-english text-foreground leading-relaxed">
                                                                {englishDefinition}
                                                            </p>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })()}

                                    {/* Rich Metadata (if strictly available in metadata_json) */}
                                    {wordData.metadata_json && (
                                        <div className="space-y-3 pt-2 border-t border-dashed border-gray-200">
                                            {/* Synonyms */}
                                            {wordData.metadata_json.synonyms?.length > 0 && (
                                                <div>
                                                    <span className="text-[10px] text-foreground/40 uppercase font-bold mr-2">Synonyms:</span>
                                                    <div className="flex flex-wrap gap-1 mt-1">
                                                        {wordData.metadata_json.synonyms.map((syn: string, idx: number) => (
                                                            <span key={idx} className="text-xs px-1.5 py-0.5 bg-gray-100 rounded text-gray-700 hover:bg-gray-200 transition-colors cursor-default">
                                                                {syn}
                                                            </span>
                                                        ))}
                                                    </div>
                                                </div>
                                            )}
                                            {/* Antonyms */}
                                            {wordData.metadata_json.antonyms?.length > 0 && (
                                                <div>
                                                    <span className="text-[10px] text-foreground/40 uppercase font-bold mr-2">Antonyms:</span>
                                                    <div className="flex flex-wrap gap-1 mt-1">
                                                        {wordData.metadata_json.antonyms.map((ant: string, idx: number) => (
                                                            <span key={idx} className="text-xs px-1.5 py-0.5 bg-red-50 text-red-700 rounded decoration-red-200">
                                                                {ant}
                                                            </span>
                                                        ))}
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>
                            ) : (
                                <div className="flex flex-col items-center justify-center py-8 text-center">
                                    <div className="w-10 h-10 bg-red-50 rounded-full flex items-center justify-center text-red-400 mb-3">
                                        <AlertCircle className="w-5 h-5" />
                                    </div>
                                    <span className="text-sm font-medium text-foreground/80">{t.word_no_meaning_title}</span>
                                    <span className="text-xs text-foreground/50 mt-1 max-w-[240px]">
                                        {t.word_no_meaning_body}
                                    </span>
                                    <div className="text-xs mt-1 w-full max-w-[300px]">
                                        {contribute()}
                                    </div>
                                </div>
                            )}
                            <Tooltip.Arrow className="fill-white border-gold/20" />
                        </motion.div>
                    </Tooltip.Content>
                </Tooltip.Portal>
            </Tooltip.Root>
        </Tooltip.Provider>
    );
};
