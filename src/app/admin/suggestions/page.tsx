"use client";

import React from "react";
import { AdminGuard } from "@/components/AdminGuard";
import { AdminSuggestions } from "@/components/admin/AdminSuggestions";

export default function AdminSuggestionsPage() {
    return (
        <AdminGuard>
            <AdminSuggestions />
        </AdminGuard>
    );
}
