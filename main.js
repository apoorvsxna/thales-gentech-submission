const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs/promises');
const ignore = require('ignore');
const { GoogleGenAI } = require('@google/genai');
require('dotenv').config();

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
    maxConcurrentRules: 4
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
let wingmanChat;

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

async function initializeWingman() {
    if (!process.env.GEMINI_API_KEY) {
      console.error('Gemini API key is not configured. Please set GEMINI_API_KEY in the .env file.');
      return;
    }
  
    try {
      const defaultRules = await fs.readFile(PATHS.DEFAULT_RULES, 'utf-8');
  
      const systemPrompt = `
        You are "Wingman", an expert AI assistant for the "Judge" SAST tool. Your purpose is to help users write, understand, and fix security rules.
        The rule syntax is YAML. It includes fields like 'id', 'severity', 'message', and a 'rule' object containing the pattern logic.
        Here is the complete set of default rules. Use them as the definitive examples for the structure, style, and complexity of the rules you generate. Do not deviate from this format.
        --- BEGIN EXAMPLES ---
        ${defaultRules}
        --- END EXAMPLES ---
        Your responses must be helpful, concise, and friendly. When you provide a rule, always format it inside a YAML code block (e.g., \`\`\`yaml).
      `;
  
      const genAI = new GoogleGenAI(process.env.GEMINI_API_KEY);
  
      const initialHistory = [
        { role: "user", parts: [{ text: systemPrompt }] },
        { role: "model", parts: [{ text: "Understood. I am Wingman, ready to assist with Judge SAST rules." }] }
      ];
  
      wingmanChat = genAI.chats.create({
          model: "gemini-2.5-flash",
          history: initialHistory,
          generationConfig: {
            maxOutputTokens: 2048,
          },
      });
  
      console.log('Wingman initialized successfully.');
    } catch (error) {
      console.error('Failed to initialize Wingman:', error); 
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

async function scanFiles(filteredFiles, rules, maxConcurrentRules) {
  try {
    const [{ PatternFinder }, { RuleAnalyzer }] = await Promise.all([
      import('./core/src/semantic-search/PatternFinder.js'),
      import('./core/src/rule-analysis/RuleAnalyzer.js')
    ]);

    const patternFinder = new PatternFinder();
    const analyzer = new RuleAnalyzer(patternFinder);
    
    if (typeof maxConcurrentRules === 'number' && maxConcurrentRules > 0) {
      analyzer.setMaxConcurrentRules(maxConcurrentRules);
    }

    const results = [];
    const loadedRules = analyzer.loadRules(rules);

    for (const file of filteredFiles) {
      try {
        const sourceCode = await fs.readFile(file, 'utf-8');
        
        if (sourceCode.length > 1000000) {
          throw new ApplicationError('Source code too large', 400, 'Source code must be less than 1MB');
        }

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
    if (operation === 'load') return DEFAULT_SETTINGS;
    if (operation === 'delete' && error.code === 'ENOENT') return true;
    throw error;
  }
}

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
    if (operation === 'load') {
      await fs.writeFile(PATHS.RULES, DEFAULT_RULE);
      return DEFAULT_RULE;
    }
    throw error;
  }
}

function setupIpcHandlers() {
  ipcMain.handle('load-settings', () => handleSettingsOperation('load'));
  ipcMain.handle('save-settings', (_, settings) => handleSettingsOperation('save', settings));
  ipcMain.handle('delete-settings', () => handleSettingsOperation('delete'));
  ipcMain.handle('get-rules', () => handleRulesOperation('load'));
  ipcMain.handle('save-rules', (_, content) => handleRulesOperation('save', content));
  ipcMain.handle('load-default-rules', () => handleRulesOperation('loadDefault'));
  
  ipcMain.handle('select-folder', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ['openDirectory']
    });
    return result.filePaths[0];
  });

  ipcMain.handle('scan-folder', async (_, folderPath, config) => {
    console.log('\n=== Starting Scan Process ===');
    console.log('Target Directory:', folderPath);
    console.log('Scan Configuration:', JSON.stringify(config, null, 2));

    const scanConfig = {
      includeExtensions: config?.includeExtensions?.length ? config.includeExtensions : [],
      excludeExtensions: config?.excludeExtensions?.length ? config.excludeExtensions : [],
      ignorePatterns: config?.ignorePatterns?.length ? config.ignorePatterns : DEFAULT_SETTINGS.scanSettings.ignorePatterns,
      maxConcurrentRules: config?.maxConcurrentRules || DEFAULT_SETTINGS.scanSettings.maxConcurrentRules
    };

    const ig = ignore().add(scanConfig.ignorePatterns);
    const allFiles = await getAllFiles(folderPath);
    console.log(`\nTotal files found: ${allFiles.length}`);
    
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

  ipcMain.handle('export-report', async (_, results) => {
    const { filePath } = await dialog.showSaveDialog(mainWindow, {
      defaultPath: `security-report-${new Date().toISOString().split('T')[0]}.json`,
      filters: [
        { name: 'JSON', extensions: ['json'] },
        { name: 'HTML', extensions: ['html'] }
      ]
    });

    if (!filePath) return;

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

  ipcMain.handle('ask-wingman', async (_, userQuery) => {
    if (!wingmanChat) {
      throw new Error('Wingman assistant is not initialized. Check the main process logs for errors.');
    }

    try {
      const result = await wingmanChat.sendMessage({ message: userQuery });
      const text = result.text;
      return text;
    } catch (error) {
      console.error('Error calling Gemini:', error);
      if (error.response && error.response.promptFeedback) {
         return 'My safety filters prevented me from responding. Please rephrase your question, focusing on the security rule structure.';
      }
      throw new ApplicationError('Failed to get response from Wingman', 500, error.message);
    }
  });
}

app.whenReady().then(() => {
  createWindow();
  setupIpcHandlers();
  initializeWingman();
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