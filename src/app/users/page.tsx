"use client";

import React from "react";
import { AdminAppShell } from "../../components/layout/AdminAppShell";
import { UserManagementScreen } from "../../components/users/UserManagementScreen";
import { StaffLocationAccess } from "../../components/users/StaffLocationAccess";

export default function UsersPage() {
  return (
    <AdminAppShell>
      <StaffLocationAccess />
      <UserManagementScreen />
    </AdminAppShell>
  );
}
