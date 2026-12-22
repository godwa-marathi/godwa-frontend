"use client";

import React from "react";
import { AdminGuard } from "@/components/AdminGuard";
import { AdminSubmissions } from "@/components/admin/AdminSubmissions";

export default function AdminDashboard() {
    return (
        <AdminGuard>
            <AdminSubmissions />
        </AdminGuard>
    );
}
