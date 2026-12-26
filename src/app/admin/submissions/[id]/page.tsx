"use client";

import React from "react";
import { Navbar, UserAvatar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useLanguage } from "@/lib/LanguageContext";
import { PoemOut } from "@/lib/types";
import { Loader2, ArrowLeft, Check, X, User, Edit3, Link2, Unlink, Plus, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Sanscript from "@indic-transliteration/sanscript";
import { transliterateMarathi } from "@/lib/transliteration";
import { AdminGuard } from "@/components/AdminGuard";
import { QuickApproveButton } from "@/components/admin/QuickApproveButton";
import { PoemViewsPanel } from "@/components/admin/AdminAnalytics";

interface Props {
    params: Promise<{
        id: string;
    }>;
}

export default function SubmissionDetailPage(props: Props) {
    return (
        <AdminGuard>
            <SubmissionDetail {...props} />
        </AdminGuard>
    );
}

function SubmissionDetail({ params }: Props) {
    // Next.js 15: params is now a Promise, must unwrap it
    const unwrappedParams = React.use(params);
    const { id } = unwrappedParams;
    const { t, language } = useLanguage();
    const router = useRouter();
    const queryClient = useQueryClient();

    // Edit state
    const [isEditing, setIsEditing] = React.useState(false);
    const [editedTitle, setEditedTitle] = React.useState("");
    const [editedTitleRoman, setEditedTitleRoman] = React.useState("");
    const [editedMarathi, setEditedMarathi] = React.useState("");
    const [editedRoman, setEditedRoman] = React.useState("");
    const [editedMeaning, setEditedMeaning] = React.useState("");
    const [editedGenre, setEditedGenre] = React.useState("");
    const [editedDescription, setEditedDescription] = React.useState("");
    const [editedPoetName, setEditedPoetName] = React.useState("");
    const [editedPoetId, setEditedPoetId] = React.useState<number | null>(null);
    const [editedChandaId, setEditedChandaId] = React.useState<number | null>(null);
    const [editedChandaName, setEditedChandaName] = React.useState(""); // For input display
    const [chhandaSuggestions, setChhandaSuggestions] = React.useState<any[]>([]);
    const [isSearchingChhanda, setIsSearchingChhanda] = React.useState(false);

    const [editedMetadata, setEditedMetadata] = React.useState("");
    const [editedPoetImageUrl, setEditedPoetImageUrl] = React.useState("");
    // Image belonging to the poem's ORIGINAL poet, captured when the editor opens.
    // Used so we only PATCH a poet's image when the admin actually changed it.
    const initialPoetImageUrlRef = React.useRef("");
    const [poetSuggestions, setPoetSuggestions] = React.useState<any[]>([]);
    const [isSearchingPoets, setIsSearchingPoets] = React.useState(false);
    // Genre state
    const [isSearchingGenre, setIsSearchingGenre] = React.useState(false);
    const [genreSuggestions, setGenreSuggestions] = React.useState<string[]>([]);

    // Note: COMMON_GENRES and COMMON_CHHANDAS removed. Using API data only.

    const [autoSync, setAutoSync] = React.useState(false);

    // Fetch poem details using /api/poems/{id}
    const { data: poem, isLoading, error } = useQuery({
        queryKey: ["poem", id],
        queryFn: () => api.get<PoemOut>(`/api/poems/${id}`),
    });

    // Fetch poets for lookup
    const { data: poets } = useQuery({
        queryKey: ["poets"],
        queryFn: () => api.get<any[]>("/api/poets/all"),
    });

    // Fetch chhandas
    const { data: chhandas } = useQuery({
        queryKey: ["chhandas"],
        queryFn: async () => {
            // User specified endpoint: /api/chhanda/list
            try {
                return await api.get<any[]>("/api/chhanda/list");
            } catch (e) {
                console.warn("Failed to fetch chhandas", e);
                return [];
            }
        },
    });

    // Fetch genres
    const { data: genres } = useQuery({
        queryKey: ["genres"],
        queryFn: async () => {
            // Assuming endpoint: /api/genres/
            // If this doesn't exist, we might need a fallback or verify with user.
            // For now, attempting to fetch.
            try {
                // Return type might be string[] or object[]. Assuming string[] or {name: string}[]? 
                // Let's assume it returns a list of objects or strings. 
                // Adjusting based on common API patterns: likely a list of strings or objects.
                // If it fails, empty list.
                const res = await api.get<any[]>("/api/genres/");
                return res;
            } catch (e) {
                console.warn("Failed to fetch genres", e);
                return [];
            }
        },
    });

    // Get poet info
    const poet = React.useMemo(() => {
        if (!poem) return null;
        if (poem.poet) return poem.poet;
        if (poets && poem.poet_id) {
            return poets.find((p: any) => p.id === poem.poet_id);
        }
        return null;
    }, [poem, poets]);

    // Initialize edit state when poem loads
    React.useEffect(() => {
        if (poem) {
            console.log("Initializing edit state with poem data:", poem);
            setEditedTitle(poem.title || "");
            setEditedTitleRoman(poem.title_roman || "");
            setEditedMarathi(poem.body_marathi || "");
            setEditedRoman(poem.body_roman || "");
            setEditedMeaning(poem.body_meaning || "");
            setEditedGenre(poem.genre || "");
            setEditedDescription(poem.description || "");
            setEditedPoetId(poem.poet_id || null);
            setEditedChandaId(poem.chhanda_id || null);
            // Assuming metadata is stored as JSON
            setEditedMetadata(poem.metadata_json ? JSON.stringify(poem.metadata_json, null, 2) : "");
            setEditedPoetImageUrl(poem.poet?.image_url || "");
            initialPoetImageUrlRef.current = poem.poet?.image_url || "";

            // Set poet name from poet object if available
            if (poem.poet) {
                setEditedPoetName(poem.poet.name || "");
            } else if (poets && poem.poet_id) {
                const foundPoet = poets.find((p: any) => p.id == poem.poet_id);
                if (foundPoet) {
                    setEditedPoetName(foundPoet.name || "");
                }
            }

            // Set Chhanda Name if ID exists and list is loaded
            if (poem.chhanda_id && chhandas) {
                const foundChhanda = chhandas.find((c: any) => c.id == poem.chhanda_id);
                if (foundChhanda) {
                    setEditedChandaName(foundChhanda.name || "");
                } else {
                    setEditedChandaName(String(poem.chhanda_id)); // Fallback
                }
            } else if (poem.chhanda_name) {
                setEditedChandaName(poem.chhanda_name);
            }

            console.log("Edit state initialized.");
        }
    }, [poem, poets, chhandas]); // Depend on chhandas too to resolve name later logic


    // Poet search handler
    // Poet search handler
    // We can now use client-side filtering if 'poets' is available
    const handlePoetSearch = (query: string) => {
        setEditedPoetName(query);
        setEditedPoetId(null); // Clear ID when typing new name

        // If query is empty, show all (or top 20) poets from the fetched list
        // If query has text, filter the fetched list client-side
        if (poets) {
            const filtered = poets.filter((p: any) =>
                p.name.toLowerCase().includes(query.toLowerCase()) ||
                (p.name_roman && p.name_roman.toLowerCase().includes(query.toLowerCase()))
            ).slice(0, 20); // Limit to 20 results
            setPoetSuggestions(filtered);
        }
    };

    // Initialize suggestions when poets load or on focus
    const refreshPoetSuggestions = () => {
        if (poets) {
            // If field is empty, show default list. If has text, filter.
            const query = editedPoetName;
            const filtered = poets.filter((p: any) =>
                !query ||
                p.name.toLowerCase().includes(query.toLowerCase()) ||
                (p.name_roman && p.name_roman.toLowerCase().includes(query.toLowerCase()))
            ).slice(0, 20);
            setPoetSuggestions(filtered);
        }
    };

    // Mutation: Save edited content
    const saveMutation = useMutation({
        mutationFn: async (data: {
            title: string;
            title_roman?: string;
            body_marathi: string;
            body_roman?: string;
            genre?: string;
            description?: string;
            poet_name?: string;
            poet_id?: number | null;
            chhanda_id?: number | null;
            chhanda_name?: string;
            metadata_json?: any;
            poet_image_url?: string;
            body_meaning?: string;
        }) => {
            // poet_image_url is a POET-level field, not a poem field — save it separately.
            const { poet_image_url, ...poemData } = data;
            console.log('Saving poem with data:', poemData);
            const poemRes = await api.patch<PoemOut>(`/api/admin/poems/${id}`, poemData);

            // Only touch the poet's image when the admin actually changed it from the
            // value shown when the editor opened / the poet was selected. This avoids
            // blanking an existing poet's image, and avoids overwriting the image of a
            // poet we just reassigned to. Target the poet the poem actually ended up on.
            const imageChanged =
                typeof poet_image_url !== "undefined" &&
                (poet_image_url || "") !== initialPoetImageUrlRef.current;
            const targetPoetId = poemRes?.poet_id ?? data.poet_id ?? poem?.poet_id ?? null;
            if (imageChanged && targetPoetId != null) {
                await api.patch(`/api/admin/poets/${targetPoetId}`, { image_url: poet_image_url });
            }
            return poemRes;
        },
        onSuccess: (data) => {
            console.log('Save successful:', data);
            queryClient.invalidateQueries({ queryKey: ["poem", id] });
            queryClient.invalidateQueries({ queryKey: ["admin", "submissions"] });
            queryClient.invalidateQueries({ queryKey: ["poets"] }); // Refresh poets list in case new poet was created
            setIsEditing(false);
        },
        onError: (error: any) => {
            console.error('Save failed:', error);
            alert(`Failed to save: ${error.message}`);
        },
    });

    // Mutation: Generate line-by-line English meaning via AI (overwrites body_meaning)
    const generateMeaningMutation = useMutation({
        mutationFn: () => api.post<PoemOut>(`/api/admin/poems/${id}/generate-meaning`, {}),
        onSuccess: (data) => {
            queryClient.invalidateQueries({ queryKey: ["poem", id] });
            queryClient.invalidateQueries({ queryKey: ["admin", "submissions"] });
            // Keep the edit buffer in sync if the admin is mid-edit
            if (data && typeof data.body_meaning !== "undefined") {
                setEditedMeaning(data.body_meaning || "");
            }
        },
        onError: (error: any) => {
            console.error('Meaning generation failed:', error);
            alert(`Failed to generate meaning: ${error.message}`);
        },
    });

    // Mutation: Tokenize Poem (creates words from poem body)
    const tokenizeMutation = useMutation({
        mutationFn: () => api.post(`/api/admin/poems/${id}/tokenize`, {}),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["poem", id] });
            queryClient.invalidateQueries({ queryKey: ["admin", "submissions"] });
            // Navigate to word enrichment page
            router.push(`/admin/poems/${id}/words`);
        },
        onError: (error: any) => {
            console.error('Tokenization failed:', error);
            alert(`Failed to tokenize: ${error.message}`);
        },
    });

    if (isLoading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-background">
                <Loader2 className="w-10 h-10 text-maroon animate-spin" />
            </div>
        );
    }

    if (error || !poem) {
        return (
            <div className="min-h-screen flex flex-col bg-background">
                <Navbar />
                <div className="flex-1 flex flex-col items-center justify-center">
                    <h2 className="text-2xl font-serif font-bold text-foreground mb-4">Poem Not Found</h2>
                    <p className="text-foreground/60 mb-4">The poem with ID {id} could not be found.</p>
                    <Link href="/admin" className="text-maroon hover:underline">Back to Admin</Link>
                </div>
                <Footer />
            </div>
        );
    }

    return (
        <main className="min-h-screen flex flex-col bg-background">
            <Navbar />

            <section className="flex-1 max-w-7xl mx-auto w-full px-4 py-12">
                <div className="mb-8">
                    <Link href="/admin" className="inline-flex items-center gap-2 text-sm font-english font-bold text-foreground/40 hover:text-maroon mb-6 transition-colors">
                        <ArrowLeft className="w-4 h-4" />
                        Back to Queue
                    </Link>

                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                        <div>
                            <div className="flex items-center gap-3 mb-2">
                                <span className="px-3 py-1 rounded-full bg-gold/10 text-gold text-[10px] font-bold uppercase tracking-widest border border-gold/20">
                                    {poem.genre || "Uncategorized"}
                                </span>
                                <span className="text-xs font-english text-foreground/40">ID: {id}</span>
                            </div>
                            <h1 className="text-3xl md:text-4xl font-serif font-bold text-foreground">
                                {language === "devanagari" ? (poem.title || poem.title_roman) : (poem.title_roman || poem.title)}
                            </h1>
                            {poem.status === "approved" && <PoemViewsPanel poemId={poem.id} />}
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mt-2 text-foreground/60 font-english">
                                <div className="flex items-center gap-2">
                                    <User className="w-4 h-4" />
                                    <span>{language === "devanagari" ? (poet?.name || "Unknown") : (poet?.name_roman || poet?.name || "Unknown")}</span>
                                </div>
                                {poem.contributed_by && (
                                    <>
                                        <div className="w-1.5 h-1.5 rounded-full bg-gold/30 hidden sm:block" />
                                        <div className="flex items-center gap-1.5">
                                            <span className="text-foreground/45 text-xs">Submitted by:</span>
                                            <span className="flex items-center gap-1 bg-gold/5 px-2 py-0.5 rounded-full border border-gold/10 text-xs font-semibold">
                                                <UserAvatar user={poem.contributed_by} size={16} />
                                                {poem.contributed_by.display_name || poem.contributed_by.name}
                                            </span>
                                        </div>
                                    </>
                                )}
                            </div>
                        </div>

                        <div className="flex items-center gap-3 flex-wrap">
                            {isEditing ? (
                                <>
                                    <button
                                        onClick={() => {
                                            setIsEditing(false);
                                            setEditedTitle(poem.title || "");
                                            setEditedTitleRoman(poem.title_roman || "");
                                            setEditedMarathi(poem.body_marathi || "");
                                            setEditedRoman(poem.body_roman || "");
                                            setEditedMeaning(poem.body_meaning || "");
                                            setEditedGenre(poem.genre || "");
                                            setEditedDescription(poem.description || "");
                                            setEditedPoetName(poem.poet?.name || "");
                                            setEditedPoetId(poem.poet_id || null);
                                            setEditedChandaId(poem.chhanda_id || null);
                                            setEditedChandaName(poem.chhanda_name || (poem.chhanda_id && chhandas?.find((c: any) => c.id == poem.chhanda_id)?.name) || String(poem.chhanda_id || ""));
                                            setEditedMetadata(poem.metadata_json ? JSON.stringify(poem.metadata_json, null, 2) : "");
                                            setEditedPoetImageUrl(poem.poet?.image_url || "");
                                            initialPoetImageUrlRef.current = poem.poet?.image_url || "";
                                            setPoetSuggestions([]); // Clear suggestions
                                            setChhandaSuggestions([]);
                                        }}
                                        className="px-6 py-3 rounded-xl border border-foreground/20 text-foreground/60 font-english font-bold text-sm uppercase tracking-widest hover:bg-foreground/5 transition-all"
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        onClick={() => {
                                            // Parse metadata JSON if it's valid
                                            let metadataJson = null;
                                            if (editedMetadata.trim()) {
                                                try {
                                                    metadataJson = JSON.parse(editedMetadata);
                                                } catch (e) {
                                                    alert("Invalid metadata JSON format");
                                                    return;
                                                }
                                            }

                                            saveMutation.mutate({
                                                title: editedTitle,
                                                title_roman: editedTitleRoman,
                                                body_marathi: editedMarathi,
                                                body_roman: editedRoman,
                                                body_meaning: editedMeaning,
                                                genre: editedGenre,
                                                description: editedDescription,
                                                poet_name: editedPoetName,
                                                poet_id: editedPoetId,
                                                chhanda_id: editedChandaId,
                                                chhanda_name: editedChandaName,
                                                metadata_json: metadataJson,
                                                poet_image_url: editedPoetImageUrl,
                                            });
                                        }}
                                        disabled={saveMutation.isPending}
                                        className="px-6 py-3 rounded-xl bg-gold text-white font-english font-bold text-sm uppercase tracking-widest shadow-lg shadow-gold/20 hover:shadow-xl hover:scale-105 transition-all flex items-center gap-2"
                                    >
                                        {saveMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                                        Save Changes
                                    </button>
                                </>
                            ) : (
                                <>
                                    <button
                                        onClick={() => {
                                            console.log("Edit button clicked. Current state values:", {
                                                editedTitle,
                                                editedTitleRoman,
                                                editedMarathi: editedMarathi.substring(0, 50) + "...",
                                                editedRoman: editedRoman.substring(0, 50) + "...",
                                                editedGenre,
                                                editedDescription,
                                                editedChandaId,
                                                editedPoetImageUrl
                                            });
                                            setIsEditing(true);
                                        }}
                                        className="px-6 py-3 rounded-xl border border-gold/20 text-gold font-english font-bold text-sm uppercase tracking-widest hover:bg-gold/5 transition-all flex items-center gap-2"
                                    >
                                        <Edit3 className="w-4 h-4" />
                                        Edit Content
                                    </button>

                                    <button
                                        onClick={() => generateMeaningMutation.mutate()}
                                        disabled={generateMeaningMutation.isPending}
                                        title="Use AI to generate a line-by-line English meaning (overwrites the current meaning)"
                                        className="px-6 py-3 rounded-xl border border-emerald-500/30 text-emerald-700 font-english font-bold text-sm uppercase tracking-widest hover:bg-emerald-50 transition-all flex items-center gap-2 disabled:opacity-50"
                                    >
                                        {generateMeaningMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                                        Generate Linewise Meaning
                                    </button>

                                    <button
                                        onClick={() => tokenizeMutation.mutate()}
                                        disabled={tokenizeMutation.isPending}
                                        className="px-6 py-3 rounded-xl bg-maroon text-white font-english font-bold text-sm uppercase tracking-widest shadow-lg shadow-maroon/20 hover:shadow-xl hover:scale-105 transition-all flex items-center gap-2"
                                    >
                                        {tokenizeMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                                        Tokenize
                                    </button>

                                    <QuickApproveButton poemId={Number(id)} />
                                </>
                            )}
                        </div>
                    </div>
                </div>

                {/* Metadata Display (View Mode) */}
                {!isEditing && (
                    <div className="mb-8 bg-white rounded-3xl border border-gold/10 shadow-sm p-8">
                        <h2 className="text-xl font-serif font-bold text-foreground mb-6 pb-4 border-b border-gold/10">
                            Poem Metadata
                        </h2>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                            {/* Title */}
                            <div>
                                <label className="block text-xs font-bold text-gold uppercase tracking-widest mb-2">
                                    Title (Marathi)
                                </label>
                                <p className="text-foreground/80 font-marathi text-lg">
                                    {poem.title || "—"}
                                </p>
                            </div>

                            {/* Title Roman */}
                            <div>
                                <label className="block text-xs font-bold text-gold uppercase tracking-widest mb-2">
                                    Title (Roman)
                                </label>
                                <p className="text-foreground/80 font-english text-lg">
                                    {poem.title_roman || "—"}
                                </p>
                            </div>

                            {/* Genre */}
                            <div>
                                <label className="block text-xs font-bold text-gold uppercase tracking-widest mb-2">
                                    Genre
                                </label>
                                <p className="text-foreground/80 font-english text-lg">
                                    {poem.genre || "—"}
                                </p>
                            </div>

                            {/* Poet Name */}
                            <div>
                                <label className="block text-xs font-bold text-gold uppercase tracking-widest mb-2">
                                    Poet Name
                                </label>
                                <p className="text-foreground/80 font-marathi text-lg">
                                    {poet?.name || "—"}
                                    {poet?.name_roman && (
                                        <span className="text-sm text-foreground/40 font-english ml-2">({poet.name_roman})</span>
                                    )}
                                </p>
                            </div>

                            {/* Chanda ID */}
                            <div>
                                <label className="block text-xs font-bold text-gold uppercase tracking-widest mb-2">
                                    Chhanda
                                </label>
                                <p className="text-foreground/80 font-english text-lg">
                                    {chhandas?.find((c: any) => c.id === poem.chhanda_id)?.name
                                        ? `${chhandas.find((c: any) => c.id === poem.chhanda_id)?.name} (${poem.chhanda_id})`
                                        : (poem.chhanda_id || "—")}
                                </p>
                            </div>

                            {/* Poet Image URL */}
                            <div className="md:col-span-2">
                                <label className="block text-xs font-bold text-gold uppercase tracking-widest mb-2">
                                    Poet Image URL
                                </label>
                                <div className="flex items-center gap-4">
                                    {poem.poet?.image_url ? (
                                        <img
                                            src={poem.poet.image_url}
                                            alt={poem.poet?.name || "Poet"}
                                            className="w-14 h-14 rounded-full object-cover border border-gold/20"
                                        />
                                    ) : (
                                        <div className="w-14 h-14 rounded-full bg-gold/5 border border-gold/20 flex items-center justify-center">
                                            <User className="w-5 h-5 text-gold/40" />
                                        </div>
                                    )}
                                    <p className="text-foreground/80 font-english text-sm break-all">
                                        {poem.poet?.image_url || "—"}
                                    </p>
                                </div>
                            </div>

                            {/* Description */}
                            <div className="md:col-span-2">
                                <label className="block text-xs font-bold text-gold uppercase tracking-widest mb-2">
                                    Description
                                </label>
                                <p className="text-foreground/80 font-english text-base">
                                    {poem.description || "—"}
                                </p>
                            </div>

                            {/* Metadata JSON */}
                            {poem.metadata_json && (
                                <div className="md:col-span-2">
                                    <label className="block text-xs font-bold text-gold uppercase tracking-widest mb-2">
                                        Metadata (JSON)
                                    </label>
                                    <pre className="text-foreground/60 font-mono text-sm bg-gray-50 p-4 rounded-xl border border-gold/10 overflow-x-auto">
                                        {JSON.stringify(poem.metadata_json, null, 2)}
                                    </pre>
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {/* Auto-Sync Toggle */}
                {isEditing && (
                    <div className="mb-6 flex items-center justify-center gap-3 p-4 bg-white rounded-2xl border border-gold/10 shadow-sm">
                        <button
                            onClick={() => setAutoSync(!autoSync)}
                            className={`flex items-center gap-2 px-4 py-2 rounded-xl font-english font-bold text-sm uppercase tracking-widest transition-all ${autoSync
                                ? "bg-gold text-white shadow-lg shadow-gold/20"
                                : "bg-gray-100 text-foreground/40 hover:bg-gray-200"
                                }`}
                        >
                            {autoSync ? <Link2 className="w-4 h-4" /> : <Unlink className="w-4 h-4" />}
                            {autoSync ? "Auto-Sync ON" : "Auto-Sync OFF"}
                        </button>
                        <span className="text-xs text-foreground/60 font-english italic">
                            {autoSync ? "Changes sync between scripts" : "Edit scripts independently"}
                        </span>
                    </div>
                )}

                {/* Metadata Edit Section */}
                {isEditing && (
                    <div className="mb-8 bg-white rounded-3xl border border-gold/10 shadow-sm p-8">
                        <h2 className="text-xl font-serif font-bold text-foreground mb-6 pb-4 border-b border-gold/10">
                            Poem Metadata
                        </h2>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                            {/* Title */}
                            <div>
                                <label className="block text-sm font-bold text-gold uppercase tracking-widest mb-2">
                                    Title (Marathi)
                                </label>
                                <input
                                    type="text"
                                    value={editedTitle}
                                    onChange={(e) => setEditedTitle(e.target.value)}
                                    className="w-full px-4 py-3 bg-white border border-gold/20 rounded-xl focus:ring-2 focus:ring-gold/40 focus:border-gold outline-none transition-all font-marathi text-lg"
                                    placeholder="शीर्षक"
                                />
                            </div>

                            {/* Title Roman */}
                            <div>
                                <label className="block text-sm font-bold text-gold uppercase tracking-widest mb-2">
                                    Title (Roman)
                                </label>
                                <input
                                    type="text"
                                    value={editedTitleRoman}
                                    onChange={(e) => setEditedTitleRoman(e.target.value)}
                                    className="w-full px-4 py-3 bg-white border border-gold/20 rounded-xl focus:ring-2 focus:ring-gold/40 focus:border-gold outline-none transition-all font-english text-lg"
                                    placeholder="Title"
                                />
                            </div>

                            {/* Genre */}
                            <div className="relative">
                                <label className="block text-sm font-bold text-gold uppercase tracking-widest mb-2">
                                    Genre
                                </label>
                                <input
                                    type="text"
                                    value={editedGenre}
                                    onChange={(e) => {
                                        const val = e.target.value;
                                        setEditedGenre(val);
                                        // Filter fetched genres. Assuming 'genres' is a list of strings or objects {name: string}
                                        if (genres && genres.length > 0) {
                                            // Handle both string[] and object[] cases safely
                                            const filtered = genres.filter((g: any) => {
                                                const name = typeof g === 'string' ? g : g.name || "";
                                                return name.toLowerCase().includes(val.toLowerCase());
                                            }).map((g: any) => typeof g === 'string' ? g : g.name);
                                            setGenreSuggestions(filtered);
                                        }
                                        setIsSearchingGenre(true);
                                    }}
                                    onFocus={() => {
                                        const val = editedGenre;
                                        if (genres && genres.length > 0) {
                                            const filtered = genres.filter((g: any) => {
                                                const name = typeof g === 'string' ? g : g.name || "";
                                                return name.toLowerCase().includes(val.toLowerCase());
                                            }).map((g: any) => typeof g === 'string' ? g : g.name);
                                            setGenreSuggestions(filtered);
                                        }
                                        setIsSearchingGenre(true);
                                    }}
                                    // Delay hiding to allow click event on suggestions
                                    onBlur={() => setTimeout(() => setIsSearchingGenre(false), 200)}
                                    className="w-full px-4 py-3 bg-white border border-gold/20 rounded-xl focus:ring-2 focus:ring-gold/40 focus:border-gold outline-none transition-all font-english text-lg"
                                    placeholder="e.g. Abhang, Ovi, Lavani"
                                />
                                {isSearchingGenre && (
                                    <div className="absolute top-full left-0 w-full mt-2 bg-white border border-gold/20 rounded-xl shadow-xl z-50 overflow-hidden max-h-60 overflow-y-auto">
                                        {genreSuggestions.length > 0 ? genreSuggestions.map((genre) => (
                                            <button
                                                key={genre}
                                                type="button"
                                                onClick={() => {
                                                    setEditedGenre(genre);
                                                    setIsSearchingGenre(false);
                                                }}
                                                className="w-full text-left px-4 py-3 hover:bg-gold/5 flex items-center justify-between border-b border-gold/5 last:border-0 transition-colors"
                                            >
                                                <span className="font-english font-medium">{genre}</span>
                                                <Plus className="w-4 h-4 text-maroon" />
                                            </button>
                                        )) : (
                                            <div className="px-4 py-3 text-sm text-foreground/40 italic">
                                                Type to add "{editedGenre}"
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>

                            {/* Poet Name */}
                            <div className="relative">
                                <label className="block text-sm font-bold text-gold uppercase tracking-widest mb-2">
                                    Poet Name
                                </label>
                                <input
                                    type="text"
                                    value={editedPoetName}
                                    onChange={(e) => {
                                        setEditedPoetName(e.target.value);
                                        // Free-typing means "new/renamed poet": drop any id picked
                                        // earlier so the backend treats this as a name, not a
                                        // reassignment to a different poet.
                                        setEditedPoetId(null);
                                        // Trigger search logic locally
                                        if (poets) {
                                            const query = e.target.value.toLowerCase();
                                            const filtered = poets.filter((p: any) =>
                                                p.name.toLowerCase().includes(query) ||
                                                (p.name_roman && p.name_roman.toLowerCase().includes(query))
                                            ).slice(0, 20);
                                            setPoetSuggestions(filtered);
                                        }
                                        setIsSearchingPoets(true); // Re-using state to show dropdown
                                    }}
                                    onFocus={() => {
                                        refreshPoetSuggestions();
                                        setIsSearchingPoets(true);
                                    }}
                                    onBlur={() => setTimeout(() => setIsSearchingPoets(false), 200)}
                                    className="w-full px-4 py-3 bg-white border border-gold/20 rounded-xl focus:ring-2 focus:ring-gold/40 focus:border-gold outline-none transition-all font-marathi text-lg"
                                    placeholder="e.g. तुकाराम"
                                />
                                {isSearchingPoets && poetSuggestions.length > 0 && (
                                    <div className="absolute top-full left-0 w-full mt-2 bg-white border border-gold/20 rounded-xl shadow-xl z-50 overflow-hidden max-h-60 overflow-y-auto">
                                        {poetSuggestions.map((poet: any) => (
                                            <button
                                                key={poet.id}
                                                type="button"
                                                // onMouseDown fires BEFORE the input's onBlur, so the
                                                // selection registers instead of the blur closing the
                                                // dropdown first (which left the field empty).
                                                onMouseDown={(e) => {
                                                    e.preventDefault();
                                                    setEditedPoetName(poet.name);
                                                    setEditedPoetId(poet.id);
                                                    // Prepopulate the selected poet's image so the admin
                                                    // sees it; make it the baseline so we don't re-PATCH
                                                    // (and never blank) that poet's image unless changed.
                                                    setEditedPoetImageUrl(poet.image_url || "");
                                                    initialPoetImageUrlRef.current = poet.image_url || "";
                                                    setIsSearchingPoets(false);
                                                }}
                                                className="w-full text-left px-4 py-3 hover:bg-gold/5 flex items-center justify-between border-b border-gold/5 last:border-0 transition-colors"
                                            >
                                                <div>
                                                    <span className="font-marathi font-bold text-lg">{poet.name}</span>
                                                    {poet.name_roman && (
                                                        <span className="text-xs text-foreground/40 font-english ml-2">({poet.name_roman})</span>
                                                    )}
                                                </div>
                                                <Plus className="w-4 h-4 text-maroon" />
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {/* Chanda ID / Name */}
                            <div className="relative">
                                <label className="block text-sm font-bold text-gold uppercase tracking-widest mb-2">
                                    Chhanda
                                </label>
                                <input
                                    type="text"
                                    value={editedChandaName}
                                    onChange={(e) => {
                                        const query = e.target.value;
                                        setEditedChandaName(query);
                                        setEditedChandaId(null); // Clear ID when modifying name

                                        if (chhandas && chhandas.length > 0) {
                                            const filtered = chhandas.filter((c: any) =>
                                                c.name.toLowerCase().includes(query.toLowerCase())
                                            );
                                            setChhandaSuggestions(filtered);
                                        }
                                        setIsSearchingChhanda(true);
                                    }}
                                    onFocus={() => {
                                        if (chhandas && chhandas.length > 0) {
                                            setChhandaSuggestions(chhandas);
                                        }
                                        setIsSearchingChhanda(true);
                                    }}
                                    onBlur={() => setTimeout(() => setIsSearchingChhanda(false), 200)}
                                    className="w-full px-4 py-3 bg-white border border-gold/20 rounded-xl focus:ring-2 focus:ring-gold/40 focus:border-gold outline-none transition-all font-marathi text-lg"
                                    placeholder="Select or type Chhanda"
                                />
                                {isSearchingChhanda && (
                                    <div className="absolute top-full left-0 w-full mt-2 bg-white border border-gold/20 rounded-xl shadow-xl z-50 overflow-hidden max-h-60 overflow-y-auto">
                                        {chhandaSuggestions.length > 0 ? chhandaSuggestions.map((ch: any, index: number) => {
                                            return (
                                                <button
                                                    key={index}
                                                    type="button"
                                                    onClick={() => {
                                                        setEditedChandaName(ch.name);
                                                        setEditedChandaId(ch.id);
                                                        setIsSearchingChhanda(false);
                                                    }}
                                                    className="w-full text-left px-4 py-3 hover:bg-gold/5 flex items-center justify-between border-b border-gold/5 last:border-0 transition-colors"
                                                >
                                                    <div>
                                                        <span className="font-marathi font-bold text-lg">{ch.name}</span>
                                                        {ch.name_roman && <span className="text-xs text-foreground/40 font-english ml-2">({ch.name_roman})</span>}
                                                    </div>
                                                    <Plus className="w-4 h-4 text-maroon" />
                                                </button>
                                            )
                                        }) : (
                                            <div className="px-4 py-3 text-sm text-foreground/40 italic">
                                                Type to create "{editedChandaName}"
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>

                            {/* Poet Image URL */}
                            <div className="md:col-span-2">
                                <label className="block text-sm font-bold text-gold uppercase tracking-widest mb-2">
                                    Poet Image URL
                                </label>
                                <div className="flex items-center gap-4">
                                    {editedPoetImageUrl ? (
                                        <img
                                            src={editedPoetImageUrl}
                                            alt={editedPoetName || "Poet"}
                                            className="w-14 h-14 rounded-full object-cover border border-gold/20 shrink-0"
                                        />
                                    ) : (
                                        <div className="w-14 h-14 rounded-full bg-gold/5 border border-gold/20 flex items-center justify-center shrink-0">
                                            <User className="w-5 h-5 text-gold/40" />
                                        </div>
                                    )}
                                    <input
                                        type="url"
                                        value={editedPoetImageUrl}
                                        onChange={(e) => setEditedPoetImageUrl(e.target.value)}
                                        className="w-full px-4 py-3 bg-white border border-gold/20 rounded-xl focus:ring-2 focus:ring-gold/40 focus:border-gold outline-none transition-all font-english text-lg"
                                        placeholder="https://example.com/poet-photo.jpg"
                                    />
                                </div>
                                <p className="mt-1 text-xs text-foreground/40 font-english italic">
                                    Saved to the poet — appears on the poet's page everywhere.
                                </p>
                            </div>

                            {/* Description */}
                            <div className="md:col-span-2">
                                <label className="block text-sm font-bold text-gold uppercase tracking-widest mb-2">
                                    Description
                                </label>
                                <textarea
                                    value={editedDescription}
                                    onChange={(e) => setEditedDescription(e.target.value)}
                                    rows={3}
                                    className="w-full px-4 py-3 bg-white border border-gold/20 rounded-xl focus:ring-2 focus:ring-gold/40 focus:border-gold outline-none transition-all font-english text-base resize-none"
                                    placeholder="Brief description of the poem..."
                                />
                            </div>

                            {/* Metadata JSON */}
                            <div className="md:col-span-2">
                                <label className="block text-sm font-bold text-gold uppercase tracking-widest mb-2">
                                    Metadata (JSON)
                                </label>
                                <textarea
                                    value={editedMetadata}
                                    onChange={(e) => setEditedMetadata(e.target.value)}
                                    rows={5}
                                    className="w-full px-4 py-3 bg-white border border-gold/20 rounded-xl focus:ring-2 focus:ring-gold/40 focus:border-gold outline-none transition-all font-mono text-sm resize-none"
                                    placeholder='{"key": "value"}'
                                />
                                <p className="mt-1 text-xs text-foreground/40 font-english italic">
                                    Must be valid JSON format
                                </p>
                            </div>
                        </div>
                    </div>
                )}


                {/* 3-Column Split View */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 lg:gap-8 mb-8">
                    {/* Devanagari Column */}
                    <div className="bg-white rounded-3xl border border-gold/10 shadow-sm p-6 flex flex-col">
                        <div className="pb-4 mb-4 border-b border-gold/10 flex items-center justify-between">
                            <span className="text-xs font-bold text-gold uppercase tracking-widest">Devanagari (Original)</span>
                            <span className="text-xs text-foreground/40 font-marathi">मराठी</span>
                        </div>
                        {isEditing ? (
                            <textarea
                                value={editedMarathi}
                                onChange={(e) => {
                                    const newValue = e.target.value;
                                    setEditedMarathi(newValue);
                                    if (autoSync) {
                                        // Transliterate Devanagari to Pratham Roman Style
                                        const transliterated = transliterateMarathi(newValue);
                                        setEditedRoman(transliterated);
                                    }
                                }}
                                className="w-full min-h-[400px] px-4 py-4 bg-white border border-gold/20 rounded-xl focus:ring-2 focus:ring-gold/40 focus:border-gold outline-none transition-all font-marathi text-lg leading-loose resize-none"
                                placeholder="Enter Devanagari content..."
                            />
                        ) : (
                            <div className="prose prose-lg max-w-none font-marathi leading-loose text-foreground/80 whitespace-pre-wrap">
                                {poem.body_marathi || "No Marathi content available."}
                            </div>
                        )}
                    </div>

                    {/* Roman Column */}
                    <div className="bg-white rounded-3xl border border-gold/10 shadow-sm p-6 flex flex-col bg-slate-50/50">
                        <div className="pb-4 mb-4 border-b border-gold/10 flex items-center justify-between">
                            <span className="text-xs font-bold text-gold uppercase tracking-widest">Roman Transliteration</span>
                            <span className="text-xs text-foreground/40 font-english">English Translit</span>
                        </div>
                        {isEditing ? (
                            <textarea
                                value={editedRoman}
                                onChange={(e) => {
                                    const newValue = e.target.value;
                                    setEditedRoman(newValue);
                                    if (autoSync) {
                                        // Transliterate IAST to Devanagari
                                        const transliterated = Sanscript.t(newValue, "iast", "devanagari");
                                        setEditedMarathi(transliterated);
                                    }
                                }}
                                className="w-full min-h-[400px] px-4 py-4 bg-white border border-gold/20 rounded-xl focus:ring-2 focus:ring-gold/40 focus:border-gold outline-none transition-all font-english text-lg leading-loose resize-none"
                                placeholder="Enter Roman transliteration..."
                            />
                        ) : (
                            <div className="prose prose-lg max-w-none font-english leading-loose text-foreground/80 whitespace-pre-wrap">
                                {poem.body_roman || "Roman transliteration not available."}
                            </div>
                        )}
                    </div>

                    {/* Meaning Column */}
                    <div className="bg-white rounded-3xl border border-gold/10 shadow-sm p-6 flex flex-col bg-emerald-50/10">
                        <div className="pb-4 mb-4 border-b border-gold/10 flex items-center justify-between">
                            <span className="text-xs font-bold text-gold uppercase tracking-widest">English Meaning</span>
                            <span className="text-xs text-foreground/40 font-english">Translation</span>
                        </div>
                        {isEditing ? (
                            <textarea
                                value={editedMeaning}
                                onChange={(e) => setEditedMeaning(e.target.value)}
                                className="w-full min-h-[400px] px-4 py-4 bg-white border border-gold/20 rounded-xl focus:ring-2 focus:ring-gold/40 focus:border-gold outline-none transition-all font-english text-lg leading-loose resize-none"
                                placeholder="Enter line-by-line English meaning..."
                            />
                        ) : (
                            <div className="prose prose-lg max-w-none font-english leading-loose text-foreground/80 whitespace-pre-wrap">
                                {poem.body_meaning || "No English meaning available."}
                            </div>
                        )}
                    </div>
                </div>

                {/* Line-by-Line Alignment Check (View Mode Only) */}
                {!isEditing && (() => {
                    const normalizeNewlines = (text: string) => {
                        if (!text) return "";
                        return text
                            .replace(/\\r\\n/g, "\n")
                            .replace(/\\n/g, "\n")
                            .replace(/\\r/g, "\n")
                            .replace(/\r\n/g, "\n")
                            .replace(/\r/g, "\n");
                    };

                    const marathi = poem.body_marathi || "";
                    const roman = poem.body_roman || "";
                    const meaning = poem.body_meaning || "";

                    const originalLines = marathi ? normalizeNewlines(marathi).split("\n") : [];
                    const cleanMarathi = marathi ? normalizeNewlines(marathi).split("\n").map(l => l.trim()).filter(l => l !== "") : [];
                    const cleanRoman = roman ? normalizeNewlines(roman).split("\n").map(l => l.trim()).filter(l => l !== "") : [];
                    const cleanMeaning = meaning ? normalizeNewlines(meaning).split("\n").map(l => l.trim()).filter(l => l !== "") : [];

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
                        <div className="mt-8 bg-white rounded-3xl border border-gold/10 shadow-sm p-8 animate-in fade-in duration-300">
                            <h2 className="text-xl font-serif font-bold text-foreground mb-6 pb-4 border-b border-gold/10">
                                Line-by-Line Meaning Alignment
                            </h2>
                            <div className="space-y-4">
                                {alignedRows.map((row, idx) => {
                                    if (row.isStanzaBreak) {
                                        return <div key={idx} className="h-6 border-b border-gold/5" />;
                                    }

                                    return (
                                        <div key={idx} className="grid grid-cols-1 lg:grid-cols-3 gap-4 py-3 border-b border-gold/5 last:border-0 hover:bg-gold/5 rounded-xl px-4 transition-colors">
                                            <div className="font-marathi text-lg text-foreground/90 leading-relaxed">
                                                {row.marathiLine || <span className="text-foreground/20 italic">Empty line</span>}
                                            </div>
                                            <div className="font-english italic text-foreground/60 leading-relaxed">
                                                {row.romanLine || <span className="text-foreground/20 italic">No transliteration</span>}
                                            </div>
                                            <div className="font-english text-foreground/75 font-medium leading-relaxed">
                                                {row.meaningLine || <span className="text-foreground/20 italic">No meaning</span>}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    );
                })()}


            </section>
            <Footer />
        </main>
    );
}
