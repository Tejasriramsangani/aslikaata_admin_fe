import fs from 'node:fs';

export default async function globalSetup() {
  const response = await fetch('http://127.0.0.1:4100/api/v1/health');
  if (!response.ok) throw new Error(`Isolated backend health check failed: HTTP ${response.status}`);
  const body = await response.json();
  const health = body.data ?? body;
  if (health?.testIsolation?.confirmed !== true || health?.testIsolation?.database !== 'aslikaata_e2e') {
    throw new Error('Mutation tests refused: backend did not confirm the isolated aslikaata_e2e database.');
  }
  fs.mkdirSync('test-results/.auth', { recursive: true });
}
