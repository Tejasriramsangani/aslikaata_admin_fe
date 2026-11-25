const path = require('node:path');

module.exports = {
  testDir: __dirname,
  testMatch: 'dispatch-eligibility-unit.spec.ts',
  fullyParallel: true,
  reporter: 'list',
  use: {},
};
