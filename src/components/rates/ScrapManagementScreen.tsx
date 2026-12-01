'use client';

import { useState } from 'react';
import { Button } from '../ui';
import { RatesAndMarginScreen } from './RatesAndMarginScreen';
import { ScrapCatalogManagementScreen } from './ScrapCatalogManagementScreen';

export function ScrapManagementScreen() {
  const [section, setSection] = useState<'catalog' | 'tools'>('catalog');
  return <div className="space-y-4">
    <nav className="panel flex flex-wrap gap-2 p-2 lg:sticky lg:top-14 lg:z-20" aria-label="Scrap Management sections">
      <Button size="sm" variant={section === 'catalog' ? 'secondary' : 'ghost'} onClick={() => setSection('catalog')}>Categories & rates</Button>
      <Button size="sm" variant={section === 'tools' ? 'secondary' : 'ghost'} onClick={() => setSection('tools')}>Per-KG margin tools</Button>
    </nav>
    {section === 'catalog' ? <ScrapCatalogManagementScreen /> : <RatesAndMarginScreen />}
  </div>;
}
