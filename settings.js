const { ipcRenderer } = require('electron');
const { showSuccessMessage, showErrorMessage } = require('./messages');

let appSettings = null;
let scanConfig = {
  includeExtensions: ['.js', '.jsx', '.ts', '.tsx'],
  excludeExtensions: ['.cpp', '.java'],
  ignorePatterns: ['node_modules/**', '.git/**', 'dist/**'],
  autoSaveInterval: 5
};

async function loadSettings() {
  try {
    appSettings = await ipcRenderer.invoke('load-settings');
    
    // Update UI with loaded settings
    document.getElementById('includeExt').value = appSettings.scanSettings.includeExtensions.join(', ');
    document.getElementById('excludeExt').value = appSettings.scanSettings.excludeExtensions.join(', ');
    document.getElementById('ignorePatterns').value = appSettings.scanSettings.ignorePatterns.join('\n');
    document.getElementById('autoSaveInterval').value = appSettings.rulesSettings.autoSaveInterval;
    document.getElementById('maxConcurrentRules').value = appSettings.scanSettings.maxConcurrentRules || 4;
    
    // Apply settings
    scanConfig = appSettings.scanSettings;
    startAutoSave();
  } catch (error) {
    console.error('Failed to load settings:', error);
  }
}

async function saveSettings() {
  try {
    appSettings = {
      scanSettings: {
        includeExtensions: document.getElementById('includeExt').value
          .split(',')
          .map(ext => ext.trim())
          .filter(Boolean),
        excludeExtensions: document.getElementById('excludeExt').value
          .split(',')
          .map(ext => ext.trim())
          .filter(Boolean),
        ignorePatterns: document.getElementById('ignorePatterns').value
          .split('\n')
          .map(pattern => pattern.trim())
          .filter(Boolean),
        maxConcurrentRules: parseInt(document.getElementById('maxConcurrentRules').value) || 4
      },
      rulesSettings: {
        autoSaveInterval: parseInt(document.getElementById('autoSaveInterval').value) || 0
      }
    };
    
    await ipcRenderer.invoke('save-settings', appSettings);
    
    // Apply settings
    scanConfig = appSettings.scanSettings;
    startAutoSave();
    
    showSuccessMessage('Settings saved successfully!');
  } catch (error) {
    showErrorMessage('Failed to save settings: ' + error.message);
  }
}

function resetSettings() {
  if (confirm('Are you sure you want to reset all settings to defaults?')) {
    ipcRenderer.invoke('delete-settings').then(() => {
      loadSettings();
    });
  }
}

function startAutoSave() {
  const { startAutoSave: startRulesAutoSave } = require('./rules');
  if (appSettings?.rulesSettings?.autoSaveInterval > 0) {
    startRulesAutoSave();
  }
}

module.exports = {
  loadSettings,
  saveSettings,
  resetSettings,
  getScanConfig: () => scanConfig
};