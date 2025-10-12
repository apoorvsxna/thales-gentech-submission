const { ipcRenderer } = require('electron');
const jsyaml = require('js-yaml');
const esprima = require('esprima');
const { showSuccessMessage, showErrorMessage } = require('./messages');

let rulesState = [];
let autoSaveInterval;

function startAutoSave() {
  clearInterval(autoSaveInterval);
  const { getScanConfig } = require('./settings');
  const scanConfig = getScanConfig();
  
  if (scanConfig.autoSaveInterval > 0) {
    autoSaveInterval = setInterval(saveRules, scanConfig.autoSaveInterval * 60 * 1000);
  }
}

async function loadRules() {
  try {
    const rulesYaml = await ipcRenderer.invoke('get-rules');
    rulesState = jsyaml.load(rulesYaml) || [];
    renderRules();
  } catch (error) {
    displayRulesError('Failed to load rules: ' + error.message);
  }
}

async function loadDefaultRules() {
  try {
    if (rulesState.length > 0) {
      const confirm = window.confirm(
        'Loading default rules will replace your current rules. Are you sure you want to continue?'
      );
      if (!confirm) return;
    }

    // Show loading state
    const container = document.getElementById('rulesContainer');
    container.innerHTML = `
      <div class="result-item">
        <div class="vulnerability info">
          Loading default rules...
        </div>
      </div>
    `;

    const defaultRules = await ipcRenderer.invoke('load-default-rules');
    rulesState = jsyaml.load(defaultRules) || [];
    
    renderRules();
    setupRuleEditors();
    
    // Show success message
    const errorDiv = document.getElementById('rulesError');
    if (errorDiv) {
      errorDiv.innerHTML = `
        <div class="success-message">Default rules loaded successfully!</div>
      `;
      errorDiv.style.display = 'block';
      setTimeout(() => {
        errorDiv.style.display = 'none';
      }, 2000);
    }
  } catch (error) {
    console.error('Error loading default rules:', error);
    displayRulesError('Failed to load default rules: ' + error.message);
  }
}

function validatePatternNode(node, ruleId, path = []) {
  const patternProps = ['precedes', 'follows', 'inside', 'has'];
  
  if (node.pattern) {
    try {
      esprima.parseScript(node.pattern);
    } catch (jsError) {
      const location = path.length ? ` (in ${path.join(' > ')})` : '';
      throw new Error(`Invalid JavaScript syntax in rule ${ruleId}${location}: ${jsError.description}`);
    }
  }
  
  for (const prop of patternProps) {
    if (node[prop]) {
      validatePatternNode(node[prop], ruleId, [...path, prop]);
    }
  }
}

function validatePatternInRule(rule, index) {
  try {
    if (rule.rule) {
      validatePatternNode(rule.rule, rule.id);
    }
    document.getElementById(`error-${index}`).textContent = '';
    return true;
  } catch (error) {
    document.getElementById(`error-${index}`).textContent = error.message;
    return false;
  }
}

function renderRules() {
  const container = document.getElementById('rulesContainer');
  container.innerHTML = '';

  rulesState.forEach((rule, index) => {
    const ruleCard = document.createElement('div');
    ruleCard.className = 'rule-card';
    
    const ruleHeader = document.createElement('div');
    ruleHeader.className = 'rule-header';
    
    const ruleTitle = document.createElement('div');
    ruleTitle.className = 'rule-title';
    ruleTitle.id = `title-${index}`;
    ruleTitle.textContent = rule.id || 'New Rule';
    ruleHeader.appendChild(ruleTitle);
    
    const ruleActions = document.createElement('div');
    ruleActions.className = 'rule-actions';
    const deleteButton = document.createElement('button');
    deleteButton.className = 'button delete-rule';
    deleteButton.textContent = 'Delete';
    deleteButton.onclick = () => deleteRule(index);
    ruleActions.appendChild(deleteButton);
    ruleHeader.appendChild(ruleActions);
    
    ruleCard.appendChild(ruleHeader);
    
    const textarea = document.createElement('textarea');
    textarea.className = 'rule-editor';
    textarea.setAttribute('data-index', index.toString());
    textarea.spellcheck = false;
    textarea.value = jsyaml.dump([rule]);
    
    textarea.addEventListener('input', handleRuleEdit);
    textarea.addEventListener('focus', (e) => {
      e.target.style.caretColor = 'auto';
    });
    textarea.addEventListener('click', (e) => {
      e.target.focus();
    });
    
    ruleCard.appendChild(textarea);
    
    const errorDiv = document.createElement('div');
    errorDiv.className = 'rule-error';
    errorDiv.id = `error-${index}`;
    ruleCard.appendChild(errorDiv);
    
    container.appendChild(ruleCard);
  });
}

function handleRuleEdit(event) {
  const textarea = event.target || event;
  const index = parseInt(textarea.getAttribute('data-index'));
  const content = textarea.value;
  
  textarea.focus();
  
  try {
    const parsed = jsyaml.load(content);
    if (Array.isArray(parsed) && parsed.length === 1) {
      const newRule = parsed[0];
      rulesState[index] = newRule;
      
      const titleElement = document.getElementById(`title-${index}`);
      if (titleElement) {
        titleElement.textContent = newRule.id || 'New Rule';
      }
      
      const errorElement = document.getElementById(`error-${index}`);
      if (errorElement) {
        errorElement.textContent = '';
      }
      
      validatePatternInRule(newRule, index);
    } else {
      throw new Error('Each rule must be a single YAML document');
    }
  } catch (error) {
    const errorElement = document.getElementById(`error-${index}`);
    if (errorElement) {
      errorElement.textContent = error.message;
    }
  }
  
  textarea.style.pointerEvents = 'auto';
  textarea.style.userSelect = 'text';
}

function setupRuleEditors() {
  const editors = document.querySelectorAll('.rule-editor');
  editors.forEach(editor => {
    editor.replaceWith(editor.cloneNode(true));
    
    const freshEditor = document.querySelector(`[data-index="${editor.dataset.index}"]`);
    if (freshEditor) {
      freshEditor.addEventListener('input', handleRuleEdit);
      freshEditor.addEventListener('focus', (e) => {
        e.target.style.caretColor = 'auto';
      });
      freshEditor.addEventListener('click', (e) => {
        e.target.focus();
      });
    }
  });
}

function addNewRule() {
  const newRule = {
    id: `rule_${Date.now()}`,
    severity: 'warning',
    rule: {
      pattern: 'const a = 5; // replace this with your pattern'
    }
  };
  
  rulesState.push(newRule);
  renderRules();
  
  setTimeout(() => {
    const newIndex = rulesState.length - 1;
    const textareas = document.querySelectorAll('.rule-editor');
    const newTextarea = textareas[newIndex];
    if (newTextarea) {
      newTextarea.focus();
      newTextarea.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, 100);
}

function deleteRule(index) {
  if (confirm('Are you sure you want to delete this rule?')) {
    rulesState.splice(index, 1);
    renderRules();
  }
}

function displayRulesError(errorMessage) {
  const errorDiv = document.getElementById('rulesError');
  if (errorDiv) {
    errorDiv.innerHTML = `
      <div class="error-title">Error:</div>
      <pre class="error-details">${errorMessage}</pre>
    `;
    errorDiv.style.display = 'block';
  }
}

async function saveRules() {
  const hasErrors = rulesState.some((rule, index) => {
    return !validatePatternInRule(rule, index);
  });

  if (hasErrors) {
    alert('Please fix all errors before saving');
    return;
  }

  try {
    const yamlContent = jsyaml.dump(rulesState);
    await ipcRenderer.invoke('save-rules', yamlContent);
    showSuccessMessage('Rules saved successfully!');
  } catch (error) {
    showErrorMessage('Failed to save rules: ' + error.message);
  }
}

async function exportRuleset() {
  try {
    const yamlContent = jsyaml.dump(rulesState);
    await ipcRenderer.invoke('export-ruleset', yamlContent);
  } catch (error) {
    displayRulesError('Failed to export ruleset: ' + error.message);
  }
}

async function importRuleset() {
  try {
    const content = await ipcRenderer.invoke('import-ruleset');
    if (content) {
      rulesState = jsyaml.load(content) || [];
      renderRules();
    }
  } catch (error) {
    displayRulesError('Failed to import ruleset: ' + error.message);
  }
}

module.exports = {
  loadRules,
  loadDefaultRules,
  saveRules,
  addNewRule,
  deleteRule,
  importRuleset,
  exportRuleset,
  startAutoSave,
  setupRuleEditors
};