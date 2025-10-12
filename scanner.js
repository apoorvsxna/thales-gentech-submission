const { ipcRenderer } = require('electron');
const { showErrorMessage } = require('./messages');
const { getScanConfig } = require('./settings');
const { showSuccessMessage } = require('./messages.js');

let lastScanResults = null;  // Store the most recent scan results

async function selectFolder() {
  try {
    const folderPath = await ipcRenderer.invoke('select-folder');
    
    if (folderPath) {
      updateScanningUI(true);
      const currentConfig = require('./settings').getScanConfig();
      lastScanResults = await ipcRenderer.invoke('scan-folder', folderPath, currentConfig);
      updateScanningUI(false);
      
      if (!lastScanResults) {
        displayError('No results received from scanner');
        return;
      }
      
      updateScanSummary(lastScanResults);
      displayResults(lastScanResults);
    }
  } catch (error) {
    handleScanError(error);
  }
}

function updateScanningUI(isScanning) {
  const progressElement = document.querySelector('.scan-progress');
  const summaryElement = document.getElementById('scanSummary');
  const resultsDiv = document.getElementById('results');
  
  if (isScanning) {
    progressElement.classList.remove('hidden');
    summaryElement.classList.add('hidden');
    resultsDiv.innerHTML = '';
    
    // Update status messages
    document.getElementById('scanStatus').textContent = 'Scanning folder...';
    document.getElementById('fileProgress').textContent = 'Analyzing source code for vulnerabilities';
  } else {
    progressElement.classList.add('hidden');
  }
}

function updateScanSummary(results) {
  const totalFiles = results.length;
  const totalIssues = results.reduce((sum, file) => 
    sum + (file.results?.length || 0), 0);
  
  const severityCounts = results.reduce((counts, file) => {
    file.results?.forEach(result => {
      const severity = result.severity || 'info';
      counts[severity] = (counts[severity] || 0) + 1;
    });
    return counts;
  }, {});
  
  // update summary display
  document.getElementById('filesScanned').textContent = totalFiles;
  document.getElementById('issuesFound').textContent = totalIssues;
  
  // Update severity breakdown
  document.getElementById('severityBreakdown').innerHTML = `
    <span class="severity-tag error">High: ${severityCounts.error || 0}</span>
    <span class="severity-tag warning">Medium: ${severityCounts.warning || 0}</span>
    <span class="severity-tag info">Low: ${severityCounts.info || 0}</span>
  `;
  
  document.getElementById('scanSummary').classList.remove('hidden');
}

function displayResults(results) {
  if (!results || !Array.isArray(results)) {
    displayError('Invalid results format received');
    return;
  }

  const resultsDiv = document.getElementById('results');
  resultsDiv.innerHTML = '';
  
  if (results.length === 0) {
    resultsDiv.innerHTML = `
      <div class="result-item">
        <div class="vulnerability info">
          No files were scanned or no results were found.
        </div>
      </div>
    `;
    return;
  }

  // Sort results by severity (error > warning > info)
  const severityOrder = { error: 0, warning: 1, info: 2 };
  results.sort((a, b) => {
    const aSeverity = a.results?.[0]?.severity || 'info';
    const bSeverity = b.results?.[0]?.severity || 'info';
    return severityOrder[aSeverity] - severityOrder[bSeverity];
  });
  
  results.forEach(({ file, results: fileResults, error }) => {
    const resultItem = createResultItem(file, fileResults, error);
    resultsDiv.appendChild(resultItem);
  });
}

function createResultItem(file, fileResults, error) {
  const resultItem = document.createElement('div');
  resultItem.className = 'result-item';
  
  const filePath = document.createElement('div');
  filePath.className = 'file-path';
  filePath.textContent = file;
  resultItem.appendChild(filePath);
  
  if (error) {
    const errorDiv = document.createElement('div');
    errorDiv.className = 'vulnerability error';
    errorDiv.textContent = `Error: ${error}`;
    resultItem.appendChild(errorDiv);
  } else if (fileResults && fileResults.length > 0) {
    fileResults.forEach(result => {
      const vulnDiv = createVulnerabilityDiv(result);
      resultItem.appendChild(vulnDiv);
    });
  } else {
    const infoDiv = document.createElement('div');
    infoDiv.className = 'vulnerability info';
    infoDiv.textContent = 'No issues found in this file';
    resultItem.appendChild(infoDiv);
  }
  
  return resultItem;
}

function createVulnerabilityDiv(result) {
  const vulnDiv = document.createElement('div');
  vulnDiv.className = `vulnerability ${result.severity || 'info'}`;
  
  const titleDiv = document.createElement('div');
  titleDiv.innerHTML = `<strong>${result.ruleId || 'Unknown Rule'}</strong> (${result.severity || 'info'})`;
  vulnDiv.appendChild(titleDiv);
  
  const messageDiv = document.createElement('div');
  messageDiv.textContent = result.message || 'No message provided';
  vulnDiv.appendChild(messageDiv);
  
  if (result.startLine) {
    const locationDiv = document.createElement('div');
    locationDiv.textContent = `Lines: ${result.startLine}-${result.endLine}`;
    vulnDiv.appendChild(locationDiv);
  }
  
  if (result.matchedText) {
    const codeDiv = document.createElement('pre');
    codeDiv.textContent = result.matchedText;
    vulnDiv.appendChild(codeDiv);
  }
  
  return vulnDiv;
}

function displayError(message) {
  const resultsDiv = document.getElementById('results');
  resultsDiv.innerHTML = `
    <div class="result-item">
      <div class="vulnerability error">
        <div class="error-title">Error</div>
        <div class="error-message">${message}</div>
      </div>
    </div>
  `;
}

function handleScanError(error) {
  updateScanningUI(false);
  
  console.error('Error during folder scanning:', error);
  let errorMessage = error.message || 'An unknown error occurred';
  
  if (errorMessage.includes('Error invoking remote method')) {
    errorMessage = errorMessage.split('Error invoking remote method')[1] || errorMessage;
    errorMessage = errorMessage.replace(/^[:'"\s]+|[:'"\s]+$/g, '');
  }
  
  displayError(`Scanning error: ${errorMessage}`);
}

async function exportReport() {
  try {
    if (!lastScanResults) {
      showErrorMessage('No scan results available to export');
      return;
    }

    // Generate summary statistics
    const stats = {
      totalFiles: lastScanResults.length,
      totalIssues: lastScanResults.reduce((sum, file) => sum + (file.results?.length || 0), 0),
      severityCounts: lastScanResults.reduce((counts, file) => {
        file.results?.forEach(result => {
          counts[result.severity] = (counts[result.severity] || 0) + 1;
        });
        return counts;
      }, {})
    };

    // Create report to be exported
    const report = {
      summary: {
        scanDate: new Date().toISOString(),
        statistics: {
          filesScanned: stats.totalFiles,
          totalIssues: stats.totalIssues,
          issuesBySeverity: stats.severityCounts
        }
      },
      findings: lastScanResults
        .map(file => {
          if (!file.results?.length) return null;

          return {
            file: file.file,
            issues: file.results.map(issue => ({
              ruleId: issue.ruleId,
              severity: issue.severity,
              message: issue.message,
              location: {
                startLine: issue.startLine,
                endLine: issue.endLine
              },
              code: issue.matchedText
            }))
          };
        })
        .filter(Boolean)
    };

    await ipcRenderer.invoke('export-report', report);
    showSuccessMessage('Report exported successfully');
  } catch (error) {
    showErrorMessage('Failed to export report: ' + error.message);
  }
}

module.exports = {
  selectFolder,
  exportReport,
  _getLastScanResults: () => lastScanResults  // exposed for testing
};