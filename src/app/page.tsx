'use client';

import { AdminAppShell } from '../components/layout/AdminAppShell';
import { CommandDashboard } from '../components/dashboard/CommandDashboard';

export default function OperationsDashboardPage() {
  return <AdminAppShell><CommandDashboard /></AdminAppShell>;
}
