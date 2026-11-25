"use client";

import React from 'react';
import { useAdminNav } from '../../context/AdminNavContext';
import { AdminAppShell } from '../../components/layout/AdminAppShell';
import { OutwardAndYardInventoryScreen } from '../../components/outward/OutwardAndYardInventoryScreen';

export default function OutwardPage() {
  const { selectedDivisionId } = useAdminNav();
  return (
    <AdminAppShell>
      <OutwardAndYardInventoryScreen key={selectedDivisionId} />
    </AdminAppShell>
  );
}
