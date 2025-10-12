require('./navigation');  // set up window.showPage immediately
const { loadSettings } = require('./settings');
const { startAutoSave } = require('./rules');
const scanner = require('./scanner');
const settings = require('./settings');
const rules = require('./rules');
const { initWingman } = require('./wingman');

// Set up all window functions
window.selectFolder = scanner.selectFolder;
window.exportReport = scanner.exportReport;
window.saveSettings = settings.saveSettings;
window.resetSettings = settings.resetSettings;
window.loadDefaultRules = rules.loadDefaultRules;
window.importRuleset = rules.importRuleset;
window.exportRuleset = rules.exportRuleset;
window.saveRules = rules.saveRules;
window.addNewRule = rules.addNewRule;

// Initialize app
window.addEventListener('load', () => {
  loadSettings();
  window.showPage('scan');
});

// Initialize lucide icons
window.addEventListener('DOMContentLoaded', () => {
  lucide.createIcons();
  initWingman();
});