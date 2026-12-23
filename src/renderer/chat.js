const api = window.yuanbao;

let config = await api.config.getAll();
let history = [];

const messages = document.getElementById('messages');
const composer = document.getElementById('composer');
const promptInput = document.getElementById('prompt');
const settingsToggle = document.getElementById('settingsToggle');
const settingsPanel = document.getElementById('settingsPanel');
const apiKeyInput = document.getElementById('apiKey');
const modelInput = document.getElementById('model');
const toneModeInput = document.getElementById('toneMode');
const liveSearchInput = document.getElementById('liveSearch');
const preferencesInput = document.getElementById('preferences');
const saveSettings = document.getElementById('saveSettings');
const openPathButton = document.getElementById('openPath');
const dailyBriefButton = document.getElementById('dailyBrief');
const pomodoroButton = document.getElementById('pomodoro');
const clearHistoryButton = document.getElementById('clearHistory');

function assistantSettings() {
  return config.settings.assistant || {};
}

function syncSettings() {
  const settings = assistantSettings();
  apiKeyInput.value = settings.arkApiKey || settings.openAIKey || '';
  modelInput.value = settings.model || 'doubao-seed-2-0-mini-260428';
  toneModeInput.value = settings.toneMode || 'cute';
  liveSearchInput.checked = settings.liveSearch !== false;
  preferencesInput.value = (config.preferences?.longTermPreferences || []).join('\n');
}

function addMessage(role, content, options = {}) {
  const shouldStore = options.store !== false;
  const item = document.createElement('article');
  item.className = `message ${role}`;
  item.textContent = content;
  messages.appendChild(item);
  messages.scrollTop = messages.scrollHeight;
  if (shouldStore && (role === 'user' || role === 'assistant')) {
    history.push({ role, content });
  }
  return item;
}

async function sendPrompt(text) {
  const message = text.trim();
  if (!message) {
    return;
  }
  addMessage('user', message);
  promptInput.value = '';
  const pending = addMessage('assistant', '元宝想一想...', { store: false });
  try {
    const result = await api.assistant.ask({
      message,
      history: history.slice(-20)
    });
    pending.textContent = result.text || '喵，暂时没有回答。';
    history.push({ role: 'assistant', content: pending.textContent });
  } catch (error) {
    pending.textContent = `出错了：${error.message || error}`;
  }
}

settingsToggle.addEventListener('click', () => {
  settingsPanel.classList.toggle('hidden');
});

saveSettings.addEventListener('click', async () => {
  config = await api.assistant.updateSettings({
    arkApiKey: apiKeyInput.value.trim(),
    model: modelInput.value.trim() || 'doubao-seed-2-0-mini-260428',
    toneMode: toneModeInput.value,
    liveSearch: liveSearchInput.checked
  });
  config = await api.assistant.updatePreferences({
    longTermPreferences: preferencesInput.value
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
  });
  addMessage('system', '设置已保存。');
});

document.querySelector('.quick-actions').addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-app]');
  if (!button) {
    return;
  }
  const appName = button.dataset.app;
  try {
    const result = await api.system.openApp(appName);
    addMessage('system', `已打开 ${result.appName || appName}。`);
  } catch (error) {
    addMessage('system', `没有打开成功：${error.message || error}`);
  }
});

openPathButton.addEventListener('click', async () => {
  const result = await api.system.chooseAndOpenPath();
  if (result.ok) {
    addMessage('system', `已打开：${result.filePath}`);
  }
});

dailyBriefButton.addEventListener('click', async () => {
  const pending = addMessage('assistant', '元宝去看今天有什么新鲜事...', { store: false });
  try {
    const result = await api.assistant.dailyBrief();
    pending.textContent = result.text;
  } catch (error) {
    pending.textContent = `新闻摘要失败：${error.message || error}`;
  }
});

pomodoroButton.addEventListener('click', async () => {
  const minutes = Number(config.settings.timer?.focusMinutes || 25);
  await api.timer.startPomodoro(minutes);
  addMessage('system', `番茄钟已开始：${minutes} 分钟。`);
});

clearHistoryButton.addEventListener('click', async () => {
  await api.assistant.clearHistory();
  history = [];
  messages.innerHTML = '';
  addMessage('assistant', '聊天记录已清空。我们重新开始。');
});

composer.addEventListener('submit', (event) => {
  event.preventDefault();
  sendPrompt(promptInput.value);
});

api.onConfigUpdated((nextConfig) => {
  config = nextConfig;
  syncSettings();
});

syncSettings();
addMessage('assistant', '哈咯Finn，我是元宝，今天你想和我聊聊什么呢');
