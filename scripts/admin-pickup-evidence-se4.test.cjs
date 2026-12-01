const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('SE-4 Admin navigation exposes Pickup Photo Evidence under Pickup Management', () => {
  const sidebar = read('src/components/layout/AdminSidebar.tsx');
  assert.match(sidebar, /Pickup Photo Evidence/);
  assert.match(sidebar, /\/pickups\/evidence/);

  const page = read('src/app/pickups/evidence/page.tsx');
  assert.match(page, /PickupPhotoEvidenceMonitoringScreen/);
});

test('SE-4 PickupPhotoEvidenceMonitoringScreen implements metrics, search, filters, export & inspector', () => {
  const screen = read('src/components/pickups/PickupPhotoEvidenceMonitoringScreen.tsx');
  assert.match(screen, /Pickup Photo Evidence/);
  assert.match(screen, /Track customer scrap photos and employee purchase evidence across all pickups\./);
  assert.match(screen, /Export CSV/);
  assert.match(screen, /Reset Filters/);
  assert.match(screen, /PickupEvidenceDetailsSection/);
});

test('SE-4 PickupEvidenceDetailsSection separates Customer Scrap Photos from Employee Purchase Evidence', () => {
  const details = read('src/components/pickups/PickupEvidenceDetailsSection.tsx');
  assert.match(details, /Photos &amp; Evidence/);
  assert.match(details, /Customer Scrap Photos/);
  assert.match(details, /Employee Purchase Evidence/);
  assert.match(details, /Verified Photo/);
  assert.match(details, /Finalized/);
  assert.match(details, /Photo Missing/);
  assert.match(details, /Awaiting Verification/);
  assert.match(details, /Verification Failed/);
  assert.match(details, /No customer photos shared/);
  assert.match(details, /PickupEvidenceViewerModal/);
});

test('SE-5 Admin PickupManagementScreen integrates Evidence column and Photos & Evidence details section', () => {
  const mgmt = read('src/components/pickups/PickupManagementScreen.tsx');
  assert.match(mgmt, /PickupEvidenceDetailsSection/);
  assert.match(mgmt, /View Evidence/);
  assert.match(mgmt, /"Evidence"/);
});
