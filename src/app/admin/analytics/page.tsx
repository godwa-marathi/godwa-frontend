"use client";

import React from "react";
import { AdminGuard } from "@/components/AdminGuard";
import { AdminAnalytics } from "@/components/admin/AdminAnalytics";

export default function AdminAnalyticsPage() {
    return (
        <AdminGuard>
            <AdminAnalytics />
        </AdminGuard>
    );
}
