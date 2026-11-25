"use client";

import React from 'react';
import { AdminAppShell } from '../../components/layout/AdminAppShell';
import { ScrapManagementScreen } from '../../components/rates/ScrapManagementScreen';

export default function PricingPage() {
  return (
    <AdminAppShell>
      <ScrapManagementScreen />
    </AdminAppShell>
  );
}
