const { loadRules } = require('./rules');
const { loadSettings } = require('./settings');

// Define showPage function as window property
window.showPage = function(pageId) {
  // Update navigation buttons
  document.querySelectorAll('.nav-button').forEach(btn => {
    btn.classList.remove('active');
  });
  document.querySelector(`[onclick="showPage('${pageId}')"]`).classList.add('active');
  
  // Update page visibility
  document.querySelectorAll('.page').forEach(page => {
    page.classList.remove('active');
  });
  const activePage = document.getElementById(`${pageId}Page`);
  activePage.classList.add('active');
  
  // Initialize page-specific content
  if (pageId === 'rules') {
    loadRules();
  } else if (pageId === 'settings') {
    loadSettings();
  }
};

module.exports = {
  showPage: window.showPage
};