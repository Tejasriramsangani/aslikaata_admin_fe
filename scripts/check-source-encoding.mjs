import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const applications = ['aslikaata_admin_fe', 'aslikaata_be', 'customerApp_fe', 'employee_fe'];
const sourceExtensions = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.css', '.json']);
const mojibake = /(?:\u00c3[\u0080-\u00bf\u0192]|\u00c2[\u0080-\u00bf]|\u00e2(?:\u20ac|\u201a|\u2020|\u0153)|\u00ef\u00bf\u00bd|\ufffd)/u;
const failures = [];

async function visit(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.next' || entry.name === 'dist' || entry.name === 'build') continue;
    const filename = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      await visit(filename);
    } else if (sourceExtensions.has(path.extname(entry.name))) {
      const bytes = await readFile(filename);
      let content;
      try {
        content = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      } catch {
        failures.push(`${path.relative(root, filename)}: invalid UTF-8`);
        continue;
      }
      if (mojibake.test(content)) failures.push(`${path.relative(root, filename)}: suspicious mojibake or replacement character`);
    }
  }
}

for (const application of applications) await visit(path.join(root, application, 'src'));

if (failures.length) {
  console.error(failures.join('\n'));
  process.exitCode = 1;
} else {
  console.log(`UTF-8 and mojibake check passed for ${applications.length} application source trees.`);
}
