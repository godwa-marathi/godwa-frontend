"use client";

import React from "react";
import { AdminGuard } from "@/components/AdminGuard";
import { AdminWords } from "@/components/admin/AdminWords";

export default function AdminWordsPage() {
    return (
        <AdminGuard>
            <AdminWords />
        </AdminGuard>
    );
}
