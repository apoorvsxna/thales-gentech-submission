const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  reporter: [
    ['list'],  // Keep console output
    ['../tests/playwright/customReporter.js']
  ],
  testDir: '../tests/playwright',
  outputDir: 'last-run-info',
  use: {
    trace: 'off'
  }
});
