'use client';

import { useState } from 'react';
import { Button } from '../ui';
import { EmployeeDirectoryScreen } from './EmployeeDirectoryScreen';
import { WorkforceHRMScreen } from './WorkforceHRMScreen';
import { EmployeeLocationControls } from './EmployeeLocationControls';

export function EmployeeManagementScreen() {
  const [view, setView] = useState<'directory' | 'operations'>('directory');
  return <div className="space-y-4">
    <EmployeeLocationControls />
    <nav className="panel flex flex-wrap gap-2 p-2" aria-label="Employee Management sections">
      <Button size="sm" variant={view === 'directory' ? 'secondary' : 'ghost'} onClick={() => setView('directory')}>Employee directory</Button>
      <Button size="sm" variant={view === 'operations' ? 'secondary' : 'ghost'} onClick={() => setView('operations')}>Existing HR operations</Button>
    </nav>
    {view === 'directory' ? <EmployeeDirectoryScreen /> : <WorkforceHRMScreen />}
  </div>;
}
