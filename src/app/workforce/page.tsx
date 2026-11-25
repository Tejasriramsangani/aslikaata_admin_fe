"use client";

import React from 'react';
import { AdminAppShell } from '../../components/layout/AdminAppShell';
import { EmployeeManagementScreen } from '../../components/workforce/EmployeeManagementScreen';

export default function WorkforcePage() {
  return (
    <AdminAppShell>
      <EmployeeManagementScreen />
    </AdminAppShell>
  );
}
