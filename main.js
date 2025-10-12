const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs/promises');
const ignore = require('ignore');

// Application paths for configuration and rules storage
const PATHS = {
  RULES: path.join(app.getPath('userData'), 'rules.yaml'),
  DEFAULT_RULES: path.join(__dirname, 'default_rules.yaml'),
  SETTINGS: path.join(app.getPath('userData'), 'settings.json')
};

// Default application settings
const DEFAULT_SETTINGS = {
  scanSettings: {
    includeExtensions: [],
    excludeExtensions: ['.test.js', '.spec.js', '.cpp'],
    ignorePatterns: ['node_modules/**', '.git/**', 'dist/**'],
    maxConcurrentRules: 4  // default maxConcurrentRules
  },
  rulesSettings: {
    autoSaveInterval: 5
  }
};

// Template for default security rule
const DEFAULT_RULE = `- id: default_rule
  severity: warning
  rule:
    pattern: `;

let mainWindow;

// Custom error class for better error handling and client feedback
class ApplicationError extends Error {
  constructor(message, status = 500, details = null) {
    super(message);
    this.name = this.constructor.name;
    this.status = status;
    this.details = details;
    Error.captureStackTrace(this, this.constructor);
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    }
  });
  mainWindow.loadFile('index.html');
}

// Recursively retrieves all files from a directory and its subdirectories
async function getAllFiles(dir) {
  const files = await fs.readdir(dir);
  const fileList = [];
  
  for (const file of files) {
    const filePath = path.join(dir, file);
    const stat = await fs.stat(filePath);
    if (stat.isDirectory()) {
      fileList.push(...(await getAllFiles(filePath)));
    } else {
      fileList.push(filePath);
    }
  }
  return fileList;
}

// Core scanning functionality that processes files against security rules
async function scanFiles(filteredFiles, rules, maxConcurrentRules) {
  try {
    // Dynamic import of core scanning modules
    const [{ PatternFinder }, { RuleAnalyzer }] = await Promise.all([
      import('./core/src/semantic-search/PatternFinder.js'),
      import('./core/src/rule-analysis/RuleAnalyzer.js')
    ]);

    const patternFinder = new PatternFinder();
    const analyzer = new RuleAnalyzer(patternFinder);
    
    // Set maxConcurrentRules if provided
    if (typeof maxConcurrentRules === 'number' && maxConcurrentRules > 0) {
      analyzer.setMaxConcurrentRules(maxConcurrentRules);
    }

    const results = [];
    const loadedRules = analyzer.loadRules(rules);

    for (const file of filteredFiles) {
      try {
        const sourceCode = await fs.readFile(file, 'utf-8');
        
        // Prevent memory issues with large files
        if (sourceCode.length > 1000000) {
          throw new ApplicationError('Source code too large', 400, 'Source code must be less than 1MB');
        }

        // Execute scan with 30-second timeout
        const scanResults = await Promise.race([
          analyzer.scan(sourceCode, loadedRules),
          new Promise((_, reject) => setTimeout(() => reject(new ApplicationError('Scan operation timed out', 408)), 30000))
        ]);
        
        results.push({ 
          file,
          results: scanResults.map(result => ({
            ruleId: result.ruleId,
            severity: result.severity,
            message: result.message,
            startLine: result.startLine,
            endLine: result.endLine,
            matchedText: result.matchedText
          }))
        });
      } catch (error) {
        results.push({ file, error: error.message || 'Unknown error occurred during scan' });
      }
    }
    return results;
  } catch (error) {
    throw new ApplicationError('Scanning failed', 500, error.message);
  }
}

// Manages settings operations (load/save/delete)
async function handleSettingsOperation(operation, settings = null) {
  try {
    switch (operation) {
      case 'load':
        const settingsData = await fs.readFile(PATHS.SETTINGS, 'utf-8');
        return JSON.parse(settingsData);
      case 'save':
        await fs.writeFile(PATHS.SETTINGS, JSON.stringify(settings, null, 2));
        return true;
      case 'delete':
        await fs.access(PATHS.SETTINGS);
        await fs.unlink(PATHS.SETTINGS);
        return true;
      default:
        throw new Error('Invalid settings operation');
    }
  } catch (error) {
    // Return defaults if settings file doesn't exist
    if (operation === 'load') return DEFAULT_SETTINGS;
    if (operation === 'delete' && error.code === 'ENOENT') return true;
    throw error;
  }
}

// Manages security rule operations (load/save/load defaults)
async function handleRulesOperation(operation, content = null) {
  try {
    switch (operation) {
      case 'load':
        return await fs.readFile(PATHS.RULES, 'utf-8');
      case 'save':
        await fs.writeFile(PATHS.RULES, content, 'utf-8');
        return true;
      case 'loadDefault':
        return await fs.readFile(PATHS.DEFAULT_RULES, 'utf-8');
      default:
        throw new Error('Invalid rules operation');
    }
  } catch (error) {
    // Create default rule if none exists
    if (operation === 'load') {
      await fs.writeFile(PATHS.RULES, DEFAULT_RULE);
      return DEFAULT_RULE;
    }
    throw error;
  }
}

// Sets up all IPC communication channels between main and renderer processes
function setupIpcHandlers() {
  // Settings and rules management handlers
  ipcMain.handle('load-settings', () => handleSettingsOperation('load'));
  ipcMain.handle('save-settings', (_, settings) => handleSettingsOperation('save', settings));
  ipcMain.handle('delete-settings', () => handleSettingsOperation('delete'));
  ipcMain.handle('get-rules', () => handleRulesOperation('load'));
  ipcMain.handle('save-rules', (_, content) => handleRulesOperation('save', content));
  ipcMain.handle('load-default-rules', () => handleRulesOperation('loadDefault'));
  
  // Directory selection handler
  ipcMain.handle('select-folder', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ['openDirectory']
    });
    return result.filePaths[0];
  });

  // Main scanning functionality handler
  ipcMain.handle('scan-folder', async (_, folderPath, config) => {
    console.log('\n=== Starting Scan Process ===');
    console.log('Target Directory:', folderPath);
    console.log('Scan Configuration:', JSON.stringify(config, null, 2));

    // Normalize scan configuration with defaults
    const scanConfig = {
      includeExtensions: config?.includeExtensions?.length ? config.includeExtensions : [],
      excludeExtensions: config?.excludeExtensions?.length ? config.excludeExtensions : [],
      ignorePatterns: config?.ignorePatterns?.length ? config.ignorePatterns : DEFAULT_SETTINGS.scanSettings.ignorePatterns,
      maxConcurrentRules: config?.maxConcurrentRules || DEFAULT_SETTINGS.scanSettings.maxConcurrentRules
    };

    // Set up ignore patterns for file filtering
    const ig = ignore().add(scanConfig.ignorePatterns);
    const allFiles = await getAllFiles(folderPath);
    console.log(`\nTotal files found: ${allFiles.length}`);
    
    // Filter files based on inclusion/exclusion rules
    const filteredFiles = allFiles.filter(file => {
      const relativePath = path.relative(folderPath, file);
      if (ig.ignores(relativePath)) return false;
      
      if (scanConfig.includeExtensions.length > 0 && 
          !scanConfig.includeExtensions.some(ext => file.toLowerCase().endsWith(ext.toLowerCase()))) {
        return false;
      }
      
      if (scanConfig.excludeExtensions.length > 0 && 
          scanConfig.excludeExtensions.some(ext => file.toLowerCase().endsWith(ext.toLowerCase()))) {
        return false;
      }
      
      return true;
    });
    
    console.log(`Files after filtering: ${filteredFiles.length}`);
    
    // Log filtered files details
    console.log('\nFiles to be scanned:');
    filteredFiles.forEach(file => {
      console.log(`- ${path.relative(folderPath, file)}`);
    });

    if (filteredFiles.length === 0) {
      console.log('\nNo files match the scanning criteria. Exiting scan.');
      return [];
    }
    
    console.log('\nLoading security rules...');
    const rules = await handleRulesOperation('load');
    console.log('\nStarting security scan...');
    const results = await scanFiles(filteredFiles, rules, scanConfig.maxConcurrentRules);
    
    console.log('\n=== Scan Complete ===');
    console.log(`Total files scanned: ${filteredFiles.length}`);
    console.log(`Files with issues: ${results.filter(r => r.results?.length > 0 || r.error).length}`);
    
    // Log summary of findings
    results.forEach(result => {
      if (result.error) {
        console.log(`\nError scanning ${path.relative(folderPath, result.file)}:`);
        console.log(`   ${result.error}`);
      } else if (result.results.length > 0) {
        console.log(`\nFound ${result.results.length} issues in ${path.relative(folderPath, result.file)}`);
        result.results.forEach(issue => {
          console.log(`   - ${issue.severity}: ${issue.message} (Rule: ${issue.ruleId})`);
        });
      }
    });
    
    return results;
  });

  // Report export handler
  ipcMain.handle('export-report', async (_, results) => {
    const { filePath } = await dialog.showSaveDialog(mainWindow, {
      defaultPath: `security-report-${new Date().toISOString().split('T')[0]}.json`,
      filters: [
        { name: 'JSON', extensions: ['json'] },
        { name: 'HTML', extensions: ['html'] }
      ]
    });

    if (!filePath) return;

    // Generate either JSON or HTML report based on file extension
    const content = filePath.endsWith('.json') 
      ? JSON.stringify(results, null, 2)
      : `<!DOCTYPE html>
         <html>
           <head><title>Security Scan Report</title></head>
           <body>
             <h1>Security Scan Report - ${new Date().toLocaleDateString()}</h1>
             <pre>${JSON.stringify(results, null, 2)}</pre>
           </body>
         </html>`;

    await fs.writeFile(filePath, content);
    return true;
  });

  // Rule set import/export handlers
  ipcMain.handle('export-ruleset', async (_, rules) => {
    const { filePath } = await dialog.showSaveDialog(mainWindow, {
      defaultPath: 'security-rules.yaml',
      filters: [{ name: 'YAML', extensions: ['yaml', 'yml'] }]
    });
    
    if (filePath) {
      await fs.writeFile(filePath, rules);
      return true;
    }
  });

  ipcMain.handle('import-ruleset', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      filters: [{ name: 'YAML', extensions: ['yaml', 'yml'] }],
      properties: ['openFile']
    });
    
    if (result.filePaths[0]) {
      return await fs.readFile(result.filePaths[0], 'utf-8');
    }
  });
}

// Application lifecycle management
app.whenReady().then(() => {
  createWindow();
  setupIpcHandlers();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});