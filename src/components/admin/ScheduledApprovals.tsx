"use client";

import React, { useEffect, useRef } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { api } from "@/lib/api";
import { formatApiDateTime } from "@/lib/formatDate";
import { ApprovalJob, JobItem, JobsResponse, itemStepText, poemTitle } from "./adminQueue";

export const JOBS_POLL_MS = 3000;

/**
 * "Scheduled" view: every bulk-approve job, its batches and each poem's current step.
 * Polls only while something is queued or running.
 */
export function ScheduledApprovals({ roman = false, onNotice }: { roman?: boolean; onNotice?: (msg: string) => void }) {
    const qc = useQueryClient();
    const { data, isLoading, error } = useQuery({
        queryKey: ["admin", "approval-jobs"],
        queryFn: () => api.get<JobsResponse>("/api/admin/approval-jobs?active=true"),
        refetchInterval: (query) => (query.state.data?.active ? JOBS_POLL_MS : false),
    });

    // When poems finish, the Pending / Approved / Scheduled counts change too.
    const doneSignature = (data?.jobs ?? []).map((j) => `${j.id}:${j.counts.done}:${j.counts.failed}:${j.counts.cancelled}`).join("|");
    const lastSig = useRef(doneSignature);
    useEffect(() => {
        if (lastSig.current !== doneSignature) {
            lastSig.current = doneSignature;
            qc.invalidateQueries({ queryKey: ["admin", "queue"] });
        }
    }, [doneSignature, qc]);

    const act = useMutation({
        mutationFn: (path: string) => api.post(path, {}),
        onSuccess: () => qc.invalidateQueries({ queryKey: ["admin"] }),
        onError: (e: Error) => onNotice?.(e.message),
    });

    if (isLoading) return <div className="py-16 flex justify-center"><Loader2 className="w-6 h-6 text-maroon animate-spin" /></div>;
    if (error) return <p role="alert" className="py-10 text-center text-sm text-red-700">Couldn't load scheduled approvals: {(error as Error).message}</p>;

    const jobs = data?.jobs ?? [];
    if (!jobs.length) {
        return <p className="py-16 text-center text-sm text-foreground/50">No scheduled approvals. Select poems in Pending and choose “Approve with AI meaning”.</p>;
    }

    return (
        <div className="space-y-8" data-testid="scheduled-approvals">
            {jobs.map((job) => (
                <JobBlock key={job.id} job={job} roman={roman} busy={act.isPending} run={(path) => act.mutate(path)} />
            ))}
        </div>
    );
}

function JobBlock({ job, roman, busy, run }: { job: ApprovalJob; roman: boolean; busy: boolean; run: (path: string) => void }) {
    const finished = job.status === "done" || job.status === "cancelled";
    const when = formatApiDateTime(job.created_at);
    return (
        <section aria-label={`Bulk approve #${job.id}`} className={finished ? "opacity-80" : ""}>
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs text-foreground/55">
                <span>
                    {job.total} poems · {job.batches.length} {job.batches.length === 1 ? "batch" : "batches"} of up to {job.batch_size}
                    {when ? ` · scheduled ${when}` : ""}{job.created_by ? ` by ${job.created_by.name}` : ""}
                    {finished ? ` · ${job.counts.done} published${job.counts.failed ? `, ${job.counts.failed} failed` : ""}` : ""}
                </span>
                {job.counts.queued > 0 && (
                    <button type="button" disabled={busy} onClick={() => run(`/api/admin/approval-jobs/${job.id}/cancel`)}
                        className="text-red-700 hover:underline disabled:opacity-50">
                        Cancel all queued
                    </button>
                )}
            </div>

            {job.batches.map((batch, idx) => {
                const done = batch.items.filter((i) => i.status === "done" || i.status === "failed").length;
                const pct = batch.items.length ? Math.round((done / batch.items.length) * 100) : 0;
                const allQueued = batch.items.every((i) => i.status === "queued");
                const pill =
                    batch.status === "running" ? { text: `Running · ${done} of ${batch.items.length} done`, cls: "bg-amber-50 text-amber-800" }
                        : batch.status === "queued" ? { text: idx > 0 ? `Queued · starts after batch ${job.batches[idx - 1].batch_no}` : "Queued · starting soon", cls: "bg-gold/10 text-foreground/60" }
                            : batch.status === "cancelled" ? { text: "Cancelled", cls: "bg-gold/10 text-foreground/50" }
                                : { text: "Done", cls: "bg-green-50 text-green-800" };
                return (
                    <div key={batch.batch_no} className="mt-4" data-testid={`batch-${job.id}-${batch.batch_no}`}>
                        <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                                <h3 className="text-sm font-bold text-foreground">Batch {batch.batch_no}</h3>
                                <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${pill.cls}`}>{pill.text}</span>
                            </div>
                            {allQueued && (
                                <button type="button" disabled={busy}
                                    onClick={() => run(`/api/admin/approval-jobs/${job.id}/batches/${batch.batch_no}/cancel`)}
                                    className="text-xs text-red-700 hover:underline disabled:opacity-50">
                                    Cancel batch
                                </button>
                            )}
                        </div>
                        {batch.status === "running" && (
                            <div className="mt-2 h-1 rounded bg-gold/10" aria-hidden="true">
                                <div className="h-1 rounded bg-maroon transition-all" style={{ width: `${pct}%` }} />
                            </div>
                        )}
                        <ul className="mt-1">
                            {batch.items.map((item) => (
                                <ItemRow key={item.id} item={item} roman={roman} busy={busy} run={run} />
                            ))}
                        </ul>
                    </div>
                );
            })}
        </section>
    );
}

function StatusIcon({ status }: { status: JobItem["status"] }) {
    const base = "inline-block w-4 h-4 shrink-0 rounded-full";
    if (status === "done") return <span aria-label="done" className={`${base} bg-green-700 text-white text-[10px] leading-4 text-center`}>✓</span>;
    if (status === "failed") return <span aria-label="failed" className={`${base} bg-red-700 text-white text-[10px] leading-4 text-center`}>!</span>;
    if (status === "running") return <span aria-label="running" className={`${base} border-2 border-amber-600 border-t-transparent animate-spin`} />;
    return <span aria-label={status} className={`${base} border-2 border-foreground/25`} />;
}

function ItemRow({ item, roman, busy, run }: { item: JobItem; roman: boolean; busy: boolean; run: (path: string) => void }) {
    const color = item.status === "done" ? "text-green-800" : item.status === "failed" ? "text-red-700"
        : item.status === "running" ? "text-amber-800" : "text-foreground/50";
    return (
        <li className="flex items-start gap-3 border-b border-gold/10 py-2.5 sm:items-center" data-testid="job-item">
            <span className="mt-0.5 sm:mt-0"><StatusIcon status={item.status} /></span>
            <div className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-4">
                <div className="min-w-0 sm:w-80 truncate text-sm">
                    <span className={`font-semibold text-foreground ${roman ? "font-english" : "font-marathi"}`}>{poemTitle(item, roman)}</span>
                    {item.poet_name && <span className="text-foreground/50"> · {item.poet_name}</span>}
                </div>
                <div className={`min-w-0 truncate text-xs sm:text-sm ${color}`}>{itemStepText(item)}</div>
            </div>
            <div className="shrink-0 text-xs sm:text-sm">
                {item.status === "done" && <Link href={`/admin/submissions/${item.poem_id}`} className="text-maroon hover:underline">Open</Link>}
                {item.status === "queued" && (
                    <button type="button" disabled={busy} onClick={() => run(`/api/admin/approval-job-items/${item.id}/cancel`)}
                        className="text-foreground/60 hover:text-red-700 disabled:opacity-50">Remove</button>
                )}
                {item.status === "failed" && (
                    <button type="button" disabled={busy} onClick={() => run(`/api/admin/approval-job-items/${item.id}/retry`)}
                        className="font-semibold text-maroon hover:underline disabled:opacity-50">Retry</button>
                )}
            </div>
        </li>
    );
}
