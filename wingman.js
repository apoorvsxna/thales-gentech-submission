const { ipcRenderer } = require('electron');

const userInput = document.getElementById('userInput');
const sendMessageBtn = document.getElementById('sendMessageBtn');
const chatMessages = document.getElementById('chatMessages');

function initWingman() {
  sendMessageBtn.addEventListener('click', sendMessage);
  userInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });
}

function addMessage(content, sender, isHtml = false) {
  const messageDiv = document.createElement('div');
  messageDiv.className = `chat-message ${sender}`;
  
  const contentDiv = document.createElement('div');
  contentDiv.className = 'message-content';
  
  if (isHtml) {
    contentDiv.innerHTML = content;
  } else {
    contentDiv.textContent = content;
  }
  
  messageDiv.appendChild(contentDiv);
  chatMessages.appendChild(messageDiv);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

async function sendMessage() {
  const message = userInput.value.trim();
  if (!message) return;

  addMessage(message, 'user');
  userInput.value = '';
  userInput.disabled = true;
  sendMessageBtn.disabled = true;

  addMessage('<div class="progress-spinner"></div>', 'bot', true);

  try {
    const response = await ipcRenderer.invoke('ask-wingman', message);
    
    chatMessages.removeChild(chatMessages.lastChild); // Remove spinner

    // Use a simple markdown-to-html converter for code blocks
    const formattedResponse = response
      .replace(/```yaml\n/g, '<pre>')
      .replace(/```/g, '</pre>');
      
    addMessage(formattedResponse, 'bot', true);
  } catch (error) {
    chatMessages.removeChild(chatMessages.lastChild);
    addMessage(`Sorry, an error occurred: ${error.message}`, 'bot');
  } finally {
    userInput.disabled = false;
    sendMessageBtn.disabled = false;
    userInput.focus();
  }
}

module.exports = { initWingman };