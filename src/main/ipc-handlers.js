const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { app, dialog, ipcMain, shell } = require('electron');
const { configManager } = require('./config-manager');
const { buildPetContextMenu, sendAction } = require('./menu');
const { petWindowSize, clampPointToScreen } = require('./window-manager');

let activeTimer = null;

function broadcast(windows, channel, data) {
  const targets = [windows.petWindow, windows.panelWindow, windows.chatWindow, ...(windows.chatWindows || [])];
  const seen = new Set();
  for (const win of targets) {
    if (!win || seen.has(win)) {
      continue;
    }
    seen.add(win);
    if (win && !win.isDestroyed()) {
      win.webContents.send(channel, data);
    }
  }
}

function sendPetBubble(windows, text, duration = 4200) {
  if (windows.petWindow && !windows.petWindow.isDestroyed()) {
    windows.petWindow.webContents.send('pet:bubble', { text, duration });
  }
}

const APP_ALIASES = {
  天气: 'Weather',
  日历: 'Calendar',
  待办: 'Reminders',
  提醒事项: 'Reminders',
  浏览器: 'Safari',
  safari: 'Safari',
  chrome: 'Google Chrome',
  谷歌浏览器: 'Google Chrome',
  备忘录: 'Notes',
  邮件: 'Mail',
  终端: 'Terminal',
  访达: 'Finder',
  finder: 'Finder',
  豆包: '豆包',
  vscode: 'Visual Studio Code',
  'vs code': 'Visual Studio Code'
};

function execOpen(args) {
  return new Promise((resolve, reject) => {
    execFile('/usr/bin/open', args, (error) => {
      if (error) {
        reject(error);
      } else {
        resolve(true);
      }
    });
  });
}

function execFileText(file, args = []) {
  return new Promise((resolve) => {
    execFile(file, args, { timeout: 5000 }, (error, stdout) => {
      resolve(error ? '' : String(stdout || ''));
    });
  });
}

function appDirs() {
  return [
    '/Applications',
    '/System/Applications',
    '/System/Applications/Utilities',
    path.join(app.getPath('home'), 'Applications')
  ];
}

function listInstalledApps() {
  const apps = [];
  for (const dir of appDirs()) {
    try {
      for (const item of fs.readdirSync(dir)) {
        if (item.endsWith('.app')) {
          apps.push({
            name: item.replace(/\.app$/i, ''),
            path: path.join(dir, item)
          });
        }
      }
    } catch (error) {
      // Some app folders may not exist on every machine.
    }
  }
  return apps.sort((a, b) => a.name.localeCompare(b.name));
}

function resolveAppName(rawName) {
  const name = String(rawName || '').trim();
  if (!name) {
    return '';
  }
  const lowered = name.toLowerCase();
  if (APP_ALIASES[name]) {
    return APP_ALIASES[name];
  }
  if (APP_ALIASES[lowered]) {
    return APP_ALIASES[lowered];
  }
  const appItem = listInstalledApps().find((item) => item.name.toLowerCase() === lowered);
  return appItem ? appItem.name : name;
}

function normalizedAppName(name) {
  return String(resolveAppName(name) || '').trim().toLowerCase();
}

function assertWhitelistedApp(appName) {
  const resolved = resolveAppName(appName);
  const whitelist = configManager.settings.systemAccess.appWhitelist || [];
  const allowed = whitelist.some((item) => normalizedAppName(item) === normalizedAppName(resolved));
  if (!allowed) {
    throw new Error(`「${resolved}」不在应用白名单中。请先到控制面板添加。`);
  }
  return resolved;
}

function assertAllowedPath(filePath) {
  const resolved = path.resolve(String(filePath || ''));
  const allowed = (configManager.settings.systemAccess.allowedPaths || []).some((item) => {
    const base = path.resolve(item);
    return resolved === base || resolved.startsWith(`${base}${path.sep}`);
  });
  if (!allowed) {
    throw new Error('该文件路径不在允许列表中。请先手动选择或加入允许路径。');
  }
  return resolved;
}

function extractOutputText(data) {
  if (typeof data.output_text === 'string') {
    return data.output_text;
  }
  const chunks = [];
  for (const item of data.output || []) {
    for (const content of item.content || []) {
      if (typeof content.text === 'string') {
        chunks.push(content.text);
      }
    }
  }
  return chunks.join('\n').trim();
}

function parseLocalCommand(message) {
  const text = String(message || '').trim();
  const openMatch = text.match(/^(打开|启动|调用)\s*(.+)$/);
  if (openMatch) {
    return { type: 'openApp', appName: openMatch[2].trim() };
  }
  const searchMatch = text.match(/^(搜索|查一下|查)\s*(.+)$/);
  if (searchMatch) {
    return { type: 'searchWeb', query: searchMatch[2].trim() };
  }
  const urlMatch = text.match(/^(打开网页|打开网址|访问)\s*(https?:\/\/\S+|\S+\.\S+)$/);
  if (urlMatch) {
    return { type: 'openUrl', url: urlMatch[2].trim() };
  }
  const timerMatch = text.match(/^(番茄钟|倒计时|计时)\s*(\d+)\s*(分钟|分|min|秒|s)?/i);
  if (timerMatch) {
    const value = Number(timerMatch[2]);
    const unit = timerMatch[3] || '分钟';
    return {
      type: 'timer',
      seconds: /秒|s/i.test(unit) ? value : value * 60,
      label: timerMatch[1]
    };
  }
  if (/天气/.test(text) && /(打开|看|查看|调用)/.test(text)) {
    return { type: 'openApp', appName: '天气' };
  }
  if (/日历/.test(text) && /(打开|看|查看|调用)/.test(text)) {
    return { type: 'openApp', appName: '日历' };
  }
  if (/(待办|提醒事项)/.test(text) && /(打开|看|查看|调用)/.test(text)) {
    return { type: 'openApp', appName: '提醒事项' };
  }
  if (/浏览器/.test(text) && /(打开|调用)/.test(text)) {
    return { type: 'openApp', appName: '浏览器' };
  }
  return null;
}

function toneInstruction(mode) {
  const map = {
    cute: '语气可爱，像一只亲近但不啰嗦的小猫，多用短句，但不要过度卖萌。',
    encouraging: '语气鼓励，优先给用户信心、下一步行动和温柔提醒。',
    calm: '语气冷静分析，结构清楚，少情绪化表达。',
    study: '语气像学习监督搭子，温和但有执行力，帮用户拆任务、提醒专注。'
  };
  return map[mode] || map.cute;
}

function actionForReply(text) {
  const reply = String(text || '');
  if (/(加油|你可以|很棒|做得好|开心|奖励|鼓励)/.test(reply)) {
    return 'act_cute';
  }
  if (/(学习|专注|复习|作业|计划|提醒|番茄钟)/.test(reply)) {
    return 'sit_idle';
  }
  if (/(完成|太好了|庆祝|成功)/.test(reply)) {
    return 'pounce';
  }
  return null;
}

function normalizeArkApiKey(value) {
  return String(value || '').trim().replace(/^Bearer\s+/i, '').trim();
}

function arkApiKeyProblem(key) {
  if (!key) {
    return '还没有配置火山方舟 ARK_API_KEY。打开聊天窗口右上角设置，填入豆包 API Key 后我就可以回答问题。';
  }
  if (/^AKLT[A-Za-z0-9]+$/.test(key)) {
    return [
      '这串看起来是火山引擎 Access Key ID，不是火山方舟模型调用用的 ARK_API_KEY。',
      '请到火山方舟控制台的 API Key 管理页面创建“API Key”，复制完整 Key 后再填入元宝助手设置。'
    ].join('');
  }
  if (/^(sk|ak|api[_-]?id)/i.test(key) || key.length < 24) {
    return '豆包 API Key 格式看起来不对。请确认填入的是火山方舟 API Key 管理页生成的完整 Key，不是 API ID、Access Key ID、模型 ID 或接入点 ID。';
  }
  return '';
}

async function askDoubao({ message, history = [] }) {
  const assistant = configManager.settings.assistant || {};
  const key = normalizeArkApiKey(assistant.arkApiKey || assistant.openAIKey || process.env.ARK_API_KEY);
  const keyProblem = arkApiKeyProblem(key);
  if (keyProblem) {
    return {
      text: keyProblem
    };
  }

  const messages = [
    {
      role: 'system',
      content: [
        assistant.systemPrompt || '你是元宝，一只简洁可靠的 macOS 桌面小猫助手。',
        toneInstruction(assistant.toneMode),
        '用户偏好：',
        ...(configManager.preferences.longTermPreferences || []).map((item) => `- ${item}`)
      ].join('\n')
    },
    ...(history.length ? history : (assistant.persistChatHistory ? configManager.chatHistory.messages : [])).slice(-12).map((item) => ({
      role: item.role === 'assistant' ? 'assistant' : 'user',
      content: String(item.content || '')
    })),
    {
      role: 'user',
      content: String(message || '')
    }
  ];

  const body = {
    model: assistant.model || 'doubao-seed-2-0-mini-260428',
    messages,
    temperature: 0.7
  };

  const baseUrl = String(assistant.baseUrl || 'https://ark.cn-beijing.volces.com/api/v3').replace(/\/+$/, '');
  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const messageText = data.error && data.error.message ? data.error.message : `豆包请求失败：${response.status}`;
    const code = data.error && data.error.code ? String(data.error.code) : '';
    if (/api key format is incorrect/i.test(messageText)) {
      throw new Error('豆包 API Key 格式不正确。请在火山方舟控制台的 API Key 管理页面创建模型调用 API Key，不要填写 Access Key ID、API ID、模型 ID 或接入点 ID。');
    }
    if (code === 'ModelNotOpen' || /has not activated the model/i.test(messageText)) {
      throw new Error(`当前账号还没有开通模型「${body.model}」。请在火山方舟控制台开通这个模型，或把元宝设置里的“模型 / 接入点 ID”改成你已经开通的 Endpoint ID（通常以 ep- 开头）。`);
    }
    if (code === 'InvalidEndpointOrModel.NotFound' || /model or endpoint .* does not exist/i.test(messageText)) {
      throw new Error(`方舟找不到或无权访问「${body.model}」。请把元宝设置里的“模型 / 接入点 ID”改成控制台里已开通的模型或推理接入点 ID。`);
    }
    throw new Error(messageText);
  }

  return {
    text: data.choices && data.choices[0] && data.choices[0].message
      ? data.choices[0].message.content
      : extractOutputText(data) || '我没有拿到有效回答。',
    raw: data
  };
}

function chinaDateKey(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(date);
}

async function dailyBrief(windows, force = false) {
  const news = configManager.settings.news || {};
  if (!news.enabled && !force) {
    return { text: '每日新闻摘要未开启。' };
  }
  const today = chinaDateKey();
  if (!force && news.pushOnStartup && news.lastPushDate === today) {
    return { text: '今日新闻已经推送过。' };
  }
  const categories = (news.categories || []).join('、') || '国内要闻、国际新闻、科技动态、艺术设计资讯';
  const result = await askDoubao({
    message: `请按中国时间今天生成一份简短新闻摘要，类别包括：${categories}。每类 1-2 条，控制在 160 字以内。`,
    history: []
  });
  const text = result.text || '今天的新闻摘要暂时没有拿到。';
  sendPetBubble(windows, text, 6500);
  sendAction(windows, 'sit_idle', 'news');
  configManager.updateSettings({ news: { ...news, lastPushDate: today } });
  broadcast(windows, 'config:updated', configManager.snapshot());
  return { text };
}

function clearActiveTimer() {
  if (!activeTimer) {
    return;
  }
  clearTimeout(activeTimer.nearEnd);
  clearTimeout(activeTimer.done);
  activeTimer = null;
}

function startCountdown(windows, seconds, label = '倒计时') {
  clearActiveTimer();
  const duration = Math.max(1, Number(seconds) || 1);
  sendAction(windows, 'sit_idle', 'timer');
  sendPetBubble(windows, `${label}开始：${Math.ceil(duration / 60)} 分钟。`, 3600);
  activeTimer = {
    label,
    startedAt: Date.now(),
    durationSeconds: duration,
    nearEnd: setTimeout(() => {
      const message = configManager.settings.timer.nearEndMessage || '快结束啦，再坚持一下。';
      sendAction(windows, 'stretch', 'timer');
      sendPetBubble(windows, message, 4200);
    }, Math.max(0, duration - 60) * 1000),
    done: setTimeout(() => {
      const message = configManager.settings.timer.completionMessage || '完成啦！';
      sendAction(windows, 'act_cute', 'timer');
      sendPetBubble(windows, message, 5200);
      activeTimer = null;
    }, duration * 1000)
  };
  return {
    ok: true,
    label,
    durationSeconds: duration,
    startedAt: activeTimer.startedAt
  };
}

function parseBattery(raw) {
  const text = String(raw || '');
  const percentMatch = text.match(/(\d+)%/);
  const percent = percentMatch ? Number(percentMatch[1]) : null;
  return {
    percent,
    charging: /AC Power|charging|charged/i.test(text),
    source: /Battery Power/i.test(text) ? 'battery' : (/AC Power/i.test(text) ? 'ac' : 'unknown')
  };
}

async function runningStudyApps() {
  const configured = configManager.settings.awareness.studyApps || [];
  const names = configured.map((item) => String(item || '').trim()).filter(Boolean);
  if (!names.length) {
    return [];
  }

  const script = 'tell application "System Events" to get name of (processes where background only is false)';
  const visibleApps = await execFileText('/usr/bin/osascript', ['-e', script]);
  const processList = await execFileText('/bin/ps', ['-axo', 'comm=']);
  const haystack = `${visibleApps}\n${processList}`.toLowerCase();
  return names.filter((name) => {
    const lowered = name.toLowerCase();
    if (haystack.includes(lowered)) {
      return true;
    }
    if (/visual studio code/i.test(name)) {
      return haystack.includes('/code') || haystack.includes('visual studio code');
    }
    if (/microsoft word/i.test(name)) {
      return haystack.includes('word');
    }
    return false;
  });
}

async function statusSnapshot() {
  const batteryRaw = await execFileText('/usr/bin/pmset', ['-g', 'batt']);
  const now = new Date();
  return {
    battery: parseBattery(batteryRaw),
    hour: now.getHours(),
    afterBedtime: now.getHours() >= Number(configManager.settings.awareness.bedtimeHour || 23),
    runningStudyApps: await runningStudyApps(),
    focusModeActive: Boolean(configManager.settings.awareness.focusModeActive),
    checkedAt: now.toISOString()
  };
}

function normalizeActionPayload(actionNames) {
  if (Array.isArray(actionNames)) {
    return actionNames;
  }
  if (typeof actionNames === 'string') {
    return [actionNames];
  }
  return [];
}

function registerIpcHandlers(windows) {
  setTimeout(() => {
    if (configManager.settings.news.pushOnStartup) {
      dailyBrief(windows).catch(() => {});
    }
  }, 3000);

  ipcMain.handle('config:getAll', () => configManager.snapshot());
  ipcMain.handle('config:updateSettings', (_event, patch) => {
    const snapshot = configManager.updateSettings(patch);
    if (Object.prototype.hasOwnProperty.call(patch || {}, 'alwaysOnTop') && windows.petWindow && !windows.petWindow.isDestroyed()) {
      windows.petWindow.setAlwaysOnTop(Boolean(configManager.settings.alwaysOnTop), 'screen-saver');
    }
    if (
      Object.prototype.hasOwnProperty.call(patch || {}, 'petScale') ||
      Object.prototype.hasOwnProperty.call(patch || {}, 'basePetSize')
    ) {
      windows.applyPetBounds();
    }
    broadcast(windows, 'config:updated', snapshot);
    return snapshot;
  });
  ipcMain.handle('config:updateMessages', (_event, patch) => {
    const snapshot = configManager.updateMessages(patch);
    broadcast(windows, 'config:updated', snapshot);
    return snapshot;
  });
  ipcMain.handle('config:updateActions', (_event, patch) => {
    const snapshot = configManager.updateActions(patch);
    broadcast(windows, 'config:updated', snapshot);
    return snapshot;
  });
  ipcMain.handle('config:updateInteractions', (_event, items) => {
    const snapshot = configManager.updateInteractions(items);
    broadcast(windows, 'config:updated', snapshot);
    return snapshot;
  });

  ipcMain.handle('assets:list', () => configManager.assetSnapshot());
  ipcMain.handle('assets:rescan', () => {
    const data = configManager.assetSnapshot();
    broadcast(windows, 'assets:updated', data);
    return data;
  });
  ipcMain.handle('assets:reveal', async () => {
    await shell.openPath(configManager.userAssetsDir);
    return true;
  });
  ipcMain.handle('assets:importFrames', async (_event, actionName) => {
    const result = await dialog.showOpenDialog(windows.panelWindow || undefined, {
      title: `导入 ${actionName} PNG 序列帧`,
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'PNG frames', extensions: ['png'] }]
    });
    if (result.canceled) {
      return configManager.assetSnapshot();
    }
    const data = configManager.importFrames(actionName, result.filePaths);
    broadcast(windows, 'assets:updated', data);
    return data;
  });
  ipcMain.handle('assets:chooseAndImportMaterial', async (_event, actionNames = []) => {
    const actions = normalizeActionPayload(actionNames);
    const actionLabel = actions.length ? actions.join(', ') : '未绑定动作';
    const result = await dialog.showOpenDialog(windows.panelWindow || undefined, {
      title: `上传素材到 ${actionLabel}`,
      properties: ['openFile', 'openDirectory', 'multiSelections'],
      filters: [
        { name: 'Yuanbao Assets', extensions: ['png', 'mp4', 'mov', 'gif'] },
        { name: 'PNG Frames', extensions: ['png'] },
        { name: 'Video', extensions: ['mp4', 'mov'] },
        { name: 'GIF', extensions: ['gif'] }
      ]
    });
    if (result.canceled || !result.filePaths.length) {
      return configManager.assetSnapshot();
    }
    const data = configManager.importMaterial({
      actionNames: actions,
      sourceFiles: result.filePaths
    });
    broadcast(windows, 'assets:updated', data);
    return data;
  });
  ipcMain.handle('assets:importDroppedMaterial', (_event, actionNames = [], sourceFiles = []) => {
    const data = configManager.importMaterial({
      actionNames: normalizeActionPayload(actionNames),
      sourceFiles
    });
    broadcast(windows, 'assets:updated', data);
    return data;
  });
  ipcMain.handle('assets:bindMaterial', (_event, materialId, actionNames = []) => {
    const data = configManager.bindMaterial(materialId, normalizeActionPayload(actionNames));
    broadcast(windows, 'assets:updated', data);
    return data;
  });
  ipcMain.handle('assets:setMaterialActions', (_event, materialId, actionNames = []) => {
    const data = configManager.setMaterialActions(materialId, normalizeActionPayload(actionNames));
    broadcast(windows, 'assets:updated', data);
    return data;
  });
  ipcMain.handle('assets:clearActionBinding', (_event, actionName) => {
    const data = configManager.clearActionBinding(actionName);
    broadcast(windows, 'assets:updated', data);
    return data;
  });
  ipcMain.handle('assets:deleteMaterial', (_event, materialId) => {
    const data = configManager.deleteMaterial(materialId);
    broadcast(windows, 'assets:updated', data);
    return data;
  });
  ipcMain.handle('assets:revealMaterial', async (_event, materialId) => {
    await shell.openPath(configManager.materialDirectory(materialId));
    return true;
  });

  ipcMain.handle('panel:open', () => {
    windows.createPanelWindow();
    return true;
  });
  ipcMain.handle('chat:open', () => {
    windows.createChatWindow();
    return true;
  });

  ipcMain.handle('system:listApps', () => listInstalledApps());
  ipcMain.handle('system:openApp', async (_event, appName) => {
    const resolved = assertWhitelistedApp(appName);
    await execOpen(['-a', resolved]);
    sendAction(windows, 'walk_right', 'system');
    return { ok: true, appName: resolved };
  });
  ipcMain.handle('system:chooseAndOpenPath', async () => {
    const result = await dialog.showOpenDialog(windows.chatWindow || windows.panelWindow || undefined, {
      title: '选择要打开的文件或文件夹',
      properties: ['openFile', 'openDirectory']
    });
    if (result.canceled || !result.filePaths[0]) {
      return { ok: false, canceled: true };
    }
    const filePath = result.filePaths[0];
    const snapshot = configManager.updateSettings({
      systemAccess: {
        ...configManager.settings.systemAccess,
        allowedPaths: Array.from(new Set([...(configManager.settings.systemAccess.allowedPaths || []), filePath]))
      }
    });
    broadcast(windows, 'config:updated', snapshot);
    await shell.openPath(filePath);
    sendAction(windows, 'walk_left', 'system');
    return { ok: true, filePath };
  });
  ipcMain.handle('system:addAllowedPath', async () => {
    const result = await dialog.showOpenDialog(windows.panelWindow || windows.chatWindow || undefined, {
      title: '加入允许打开的文件或文件夹',
      properties: ['openFile', 'openDirectory']
    });
    if (result.canceled || !result.filePaths[0]) {
      return configManager.snapshot();
    }
    const filePath = result.filePaths[0];
    const snapshot = configManager.updateSettings({
      systemAccess: {
        ...configManager.settings.systemAccess,
        allowedPaths: Array.from(new Set([...(configManager.settings.systemAccess.allowedPaths || []), filePath]))
      }
    });
    broadcast(windows, 'config:updated', snapshot);
    return snapshot;
  });
  ipcMain.handle('system:openAllowedPath', async (_event, filePath) => {
    const allowedPath = assertAllowedPath(filePath);
    await shell.openPath(allowedPath);
    sendAction(windows, 'walk_left', 'system');
    return { ok: true, filePath: allowedPath };
  });
  ipcMain.handle('system:openUrl', async (_event, url) => {
    const raw = String(url || 'https://www.google.com').trim();
    const target = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    await shell.openExternal(target);
    sendAction(windows, 'sit_idle', 'system');
    return { ok: true };
  });
  ipcMain.handle('system:searchWeb', async (_event, query) => {
    const target = `https://www.google.com/search?q=${encodeURIComponent(String(query || ''))}`;
    await shell.openExternal(target);
    sendAction(windows, 'sit_idle', 'system');
    return { ok: true, url: target };
  });

  ipcMain.handle('assistant:updateSettings', (_event, patch) => {
    const settings = {
      ...configManager.settings,
      assistant: {
        ...(configManager.settings.assistant || {}),
        ...(patch || {})
      }
    };
    const snapshot = configManager.updateSettings(settings);
    broadcast(windows, 'config:updated', snapshot);
    return snapshot;
  });
  ipcMain.handle('assistant:updatePreferences', (_event, patch) => {
    const snapshot = configManager.updatePreferences(patch);
    broadcast(windows, 'config:updated', snapshot);
    return snapshot;
  });
  ipcMain.handle('assistant:getHistory', () => (
    configManager.settings.assistant.persistChatHistory ? configManager.chatHistory : { messages: [] }
  ));
  ipcMain.handle('assistant:clearHistory', () => {
    const snapshot = configManager.clearChatHistory();
    broadcast(windows, 'config:updated', snapshot);
    return snapshot.chatHistory;
  });
  ipcMain.handle('assistant:dailyBrief', () => dailyBrief(windows, true));

  ipcMain.handle('status:getSnapshot', () => statusSnapshot());

  ipcMain.handle('assistant:ask', async (_event, payload = {}) => {
    const message = String(payload.message || '').trim();
    const shouldPersistChat = Boolean(configManager.settings.assistant.persistChatHistory);
    const storeChatMessage = (item) => {
      if (shouldPersistChat) {
        configManager.appendChatMessage(item);
      }
    };
    if (message) {
      storeChatMessage({ role: 'user', content: message });
    }
    const command = parseLocalCommand(message);
    if (command && command.type === 'openApp') {
      const resolved = assertWhitelistedApp(command.appName);
      await execOpen(['-a', resolved]);
      const text = `已为你打开 ${resolved}。`;
      storeChatMessage({ role: 'assistant', content: text });
      sendPetBubble(windows, text, 3200);
      sendAction(windows, 'walk_right', 'assistant');
      return { text, localAction: { type: 'openApp', appName: resolved }, action: 'walk_right' };
    }
    if (command && command.type === 'searchWeb') {
      const target = `https://www.google.com/search?q=${encodeURIComponent(command.query)}`;
      await shell.openExternal(target);
      const text = `我帮你打开浏览器搜索：${command.query}`;
      storeChatMessage({ role: 'assistant', content: text });
      sendPetBubble(windows, text, 3200);
      sendAction(windows, 'sit_idle', 'assistant');
      return { text, localAction: { type: 'searchWeb', query: command.query }, action: 'sit_idle' };
    }
    if (command && command.type === 'openUrl') {
      const raw = command.url;
      const target = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
      await shell.openExternal(target);
      const text = `网页已打开：${target}`;
      storeChatMessage({ role: 'assistant', content: text });
      sendPetBubble(windows, text, 3200);
      sendAction(windows, 'sit_idle', 'assistant');
      return { text, localAction: { type: 'openUrl', url: target }, action: 'sit_idle' };
    }
    if (command && command.type === 'timer') {
      startCountdown(windows, command.seconds, command.label);
      const text = `${command.label}已经开始。`;
      storeChatMessage({ role: 'assistant', content: text });
      return { text, localAction: { type: 'timer', seconds: command.seconds }, action: 'sit_idle' };
    }
    const result = await askDoubao(payload);
    const action = actionForReply(result.text);
    storeChatMessage({ role: 'assistant', content: result.text });
    if (result.text) {
      sendPetBubble(windows, result.text.slice(0, 90), 5200);
    }
    if (action) {
      sendAction(windows, action, 'assistant');
    }
    return { ...result, action };
  });

  ipcMain.handle('timer:startPomodoro', (_event, minutes) => {
    const seconds = Math.max(1, Number(minutes) || configManager.settings.timer.focusMinutes) * 60;
    return startCountdown(windows, seconds, '番茄钟');
  });
  ipcMain.handle('timer:startCountdown', (_event, seconds, label) => startCountdown(windows, seconds, label || '倒计时'));
  ipcMain.handle('timer:stop', () => {
    clearActiveTimer();
    sendPetBubble(windows, '计时已停止。', 3000);
    sendAction(windows, 'act_cute', 'timer');
    return { ok: true };
  });

  ipcMain.handle('action:request', (_event, actionName, options = {}) => {
    sendAction(windows, actionName, options.source || 'panel');
    return true;
  });
  ipcMain.handle('action:resumeAuto', () => {
    if (windows.petWindow && !windows.petWindow.isDestroyed()) {
      windows.petWindow.webContents.send('action:resumeAuto');
    }
    return true;
  });

  ipcMain.handle('app:quit', () => {
    app.quit();
    return true;
  });

  ipcMain.on('pet:status', (_event, status) => {
    if (windows.panelWindow && !windows.panelWindow.isDestroyed()) {
      windows.panelWindow.webContents.send('pet:status', status);
    }
  });
  ipcMain.on('pet:showContextMenu', () => {
    if (!windows.petWindow || windows.petWindow.isDestroyed()) {
      return;
    }
    buildPetContextMenu(windows).popup({ window: windows.petWindow });
  });
  ipcMain.on('pet:setIgnoreMouseEvents', (_event, ignored) => {
    if (windows.petWindow && !windows.petWindow.isDestroyed()) {
      windows.petWindow.setIgnoreMouseEvents(Boolean(ignored), { forward: true });
    }
  });
  ipcMain.on('pet:moveBy', (_event, delta) => {
    if (!windows.petWindow || windows.petWindow.isDestroyed()) {
      return;
    }
    const [x, y] = windows.petWindow.getPosition();
    const { width, height } = petWindowSize();
    const next = clampPointToScreen(x + Number(delta.x || 0), y + Number(delta.y || 0), width, height);
    windows.petWindow.setPosition(next.x, next.y, false);
    configManager.updateSettings({ lastPosition: [next.x, next.y] });
  });
  ipcMain.on('pet:moveTo', (_event, point) => {
    if (!windows.petWindow || windows.petWindow.isDestroyed() || !point) {
      return;
    }
    const { width, height } = petWindowSize();
    const next = clampPointToScreen(Number(point.x), Number(point.y), width, height);
    windows.petWindow.setPosition(next.x, next.y, false);
    configManager.updateSettings({ lastPosition: [next.x, next.y] });
  });
}

module.exports = {
  registerIpcHandlers
};
