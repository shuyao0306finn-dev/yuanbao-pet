const fs = require('fs');
const path = require('path');
const { app } = require('electron');
const { pathToFileURL } = require('url');

const ACTION_NAMES = [
  'sit_idle',
  'scratch',
  'act_cute',
  'teaser',
  'walk_right',
  'walk_left',
  'lick_face',
  'stretch',
  'pounce',
  'sit_down',
  'stand_up',
  'sleep',
  'wake_up'
];

function readJson(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (error) {
    return fallback;
  }
}

function writeJsonAtomic(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tempPath, filePath);
}

function copyIfMissing(from, to) {
  if (!fs.existsSync(to)) {
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
  }
}

function copyDirIfMissing(from, to) {
  if (!fs.existsSync(from) || fs.existsSync(to)) {
    return;
  }
  fs.cpSync(from, to, { recursive: true });
}

function isPngFrame(fileName) {
  return /^frame_\d+\.png$/i.test(fileName);
}

function isVideoFile(fileName) {
  return /\.(mp4|mov|webm|m4v)$/i.test(fileName);
}

function isGifFile(fileName) {
  return /\.gif$/i.test(fileName);
}

function isPngFile(fileName) {
  return /\.png$/i.test(fileName);
}

function isSupportedMaterialFile(fileName) {
  return isPngFile(fileName) || isVideoFile(fileName) || isGifFile(fileName);
}

function safeId(prefix = 'material') {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
}

function normalizeActionNames(value) {
  const list = Array.isArray(value) ? value : [value];
  return Array.from(new Set(list.map((item) => String(item || '').trim()).filter((item) => ACTION_NAMES.includes(item))));
}

class ConfigManager {
  constructor() {
    this.projectRoot = path.resolve(__dirname, '../..');
    this.configDir = '';
    this.userAssetsDir = '';
    this.defaultConfigDir = app.isPackaged
      ? path.join(process.resourcesPath, 'config')
      : path.join(this.projectRoot, 'config');
    this.bundledAssetsDir = app.isPackaged
      ? path.join(process.resourcesPath, 'assets')
      : path.join(this.projectRoot, 'assets');
    this.settings = {};
    this.messages = {};
    this.actions = {};
    this.preferences = {};
    this.chatHistory = {};
    this.materials = {};
    this.saveTimer = null;
  }

  async init() {
    const userData = app.getPath('userData');
    this.migrateLegacyUserData(userData);
    this.configDir = path.join(userData, 'config');
    this.userAssetsDir = path.join(userData, 'assets');
    fs.mkdirSync(this.configDir, { recursive: true });
    fs.mkdirSync(this.userAssetsDir, { recursive: true });

    copyIfMissing(path.join(this.defaultConfigDir, 'settings.json'), path.join(this.configDir, 'settings.json'));
    copyIfMissing(path.join(this.defaultConfigDir, 'messages.json'), path.join(this.configDir, 'messages.json'));
    copyIfMissing(path.join(this.defaultConfigDir, 'actions.json'), path.join(this.configDir, 'actions.json'));
    copyIfMissing(path.join(this.defaultConfigDir, 'preferences.json'), path.join(this.configDir, 'preferences.json'));
    copyIfMissing(path.join(this.defaultConfigDir, 'chat-history.json'), path.join(this.configDir, 'chat-history.json'));
    copyIfMissing(path.join(this.defaultConfigDir, 'materials.json'), path.join(this.configDir, 'materials.json'));

    for (const actionName of ACTION_NAMES) {
      fs.mkdirSync(path.join(this.userAssetsDir, 'cat', actionName), { recursive: true });
    }

    this.load();
  }

  migrateLegacyUserData(userData) {
    const legacyUserData = path.join(app.getPath('appData'), '元宝桌宠');
    if (path.resolve(legacyUserData) === path.resolve(userData) || !fs.existsSync(legacyUserData)) {
      return;
    }
    fs.mkdirSync(userData, { recursive: true });
    copyDirIfMissing(path.join(legacyUserData, 'config'), path.join(userData, 'config'));
    copyDirIfMissing(path.join(legacyUserData, 'assets'), path.join(userData, 'assets'));
  }

  load() {
    this.settings = readJson(path.join(this.configDir, 'settings.json'), {});
    this.messages = readJson(path.join(this.configDir, 'messages.json'), {});
    this.actions = readJson(path.join(this.configDir, 'actions.json'), {});
    this.preferences = readJson(path.join(this.configDir, 'preferences.json'), {});
    this.chatHistory = readJson(path.join(this.configDir, 'chat-history.json'), {});
    this.materials = readJson(path.join(this.configDir, 'materials.json'), {});
    this.normalize();
  }

  normalize() {
    this.settings = {
      petName: '元宝',
      petScale: 1,
      basePetSize: 155,
      walkSpeed: 4,
      pounceStep: 8,
      autoBehaviorEnabled: true,
      autoBehaviorInterval: 12,
      idleMessageEnabled: true,
      idleMessageInterval: 45,
      alwaysOnTop: true,
      lastPosition: null,
      assistant: {
        provider: 'doubao',
        arkApiKey: '',
        baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
        model: 'doubao-seed-2-0-mini-260428',
        toneMode: 'cute',
        liveSearch: false,
        persistChatHistory: false,
        systemPrompt: '你是元宝，一只住在 macOS 桌面的银白小猫助手。用简洁、亲切、可靠的中文回答用户。需要打开本机应用时提醒用户可以直接说“打开 日历”这类指令。'
      },
      systemAccess: {
        appWhitelist: ['Safari', 'Google Chrome', 'Visual Studio Code', 'Calendar', 'Weather', 'Reminders', 'Music', '网易云音乐', '豆包', 'Notes', 'Finder'],
        allowedPaths: []
      },
      news: {
        enabled: true,
        categories: ['国内要闻', '国际新闻', '科技动态', '艺术设计资讯'],
        pushOnStartup: true,
        lastPushDate: ''
      },
      timer: {
        focusMinutes: 25,
        breakMinutes: 5,
        completionMessage: '番茄钟完成啦，元宝为你鼓掌！',
        nearEndMessage: '快结束啦，再坚持一下。'
      },
      awareness: {
        enabled: true,
        lowBatteryEnabled: true,
        lowBatteryThreshold: 20,
        bedtimeEnabled: true,
        bedtimeHour: 23,
        studyAppDetectionEnabled: true,
        studyApps: ['Anki', 'Notion', 'Obsidian', 'Visual Studio Code', 'Pages', 'Microsoft Word'],
        focusModeActive: false,
        lastLowBatteryAlertAt: '',
        lastBedtimeAlertDate: ''
      },
      studyMode: {
        enabled: false,
        mode: 'cet6',
        lastReminderDate: '',
        checkins: []
      },
      emotion: {
        moodToday: '',
        moodNote: '',
        moodLog: [],
        encouragementEnabled: true,
        comfortEnabled: true,
        lastEncouragementDate: '',
        encouragementMessages: ['今天也慢慢来，元宝陪你。', '先做一小步，就已经很棒啦。', '你已经在路上了，别急喵。'],
        comfortMessages: ['如果今天有点累，先深呼吸一下。', '元宝贴贴你，难过也可以慢慢过去。', '不要一个人硬扛，先喝口水休息一下。']
      },
      interactions: [],
      ...this.settings
    };
    this.settings.assistant = {
      provider: 'doubao',
      arkApiKey: '',
      baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
      model: 'doubao-seed-2-0-mini-260428',
      toneMode: 'cute',
      liveSearch: false,
      persistChatHistory: false,
      systemPrompt: '你是元宝，一只住在 macOS 桌面的银白小猫助手。用简洁、亲切、可靠的中文回答用户。需要打开本机应用时提醒用户可以直接说“打开 日历”这类指令。',
      ...(this.settings.assistant || {})
    };
    this.settings.assistant.persistChatHistory = Boolean(this.settings.assistant.persistChatHistory);
    if (!this.settings.assistant.arkApiKey && this.settings.assistant.openAIKey) {
      this.settings.assistant.arkApiKey = this.settings.assistant.openAIKey;
    }
    if (this.settings.assistant.provider === 'doubao' && /^gpt-/i.test(String(this.settings.assistant.model || ''))) {
      this.settings.assistant.model = 'doubao-seed-2-0-mini-260428';
    }
    const defaultAppWhitelist = ['Safari', 'Google Chrome', 'Visual Studio Code', 'Calendar', 'Weather', 'Reminders', 'Music', '网易云音乐', '豆包', 'Notes', 'Finder'];
    this.settings.systemAccess = {
      appWhitelist: defaultAppWhitelist,
      allowedPaths: [],
      ...(this.settings.systemAccess || {})
    };
    this.settings.systemAccess.appWhitelist = Array.from(new Set([
      ...defaultAppWhitelist,
      ...this.normalizeTextList(this.settings.systemAccess.appWhitelist)
    ])).slice(0, 100);
    this.settings.systemAccess.allowedPaths = this.normalizeTextList(this.settings.systemAccess.allowedPaths).slice(0, 100);
    this.settings.news = {
      enabled: true,
      categories: ['国内要闻', '国际新闻', '科技动态', '艺术设计资讯'],
      pushOnStartup: true,
      lastPushDate: '',
      ...(this.settings.news || {})
    };
    this.settings.news.categories = this.normalizeTextList(this.settings.news.categories).slice(0, 20);
    this.settings.timer = {
      focusMinutes: 25,
      breakMinutes: 5,
      completionMessage: '番茄钟完成啦，元宝为你鼓掌！',
      nearEndMessage: '快结束啦，再坚持一下。',
      ...(this.settings.timer || {})
    };
    this.settings.timer.focusMinutes = this.clampNumber(this.settings.timer.focusMinutes, 1, 180, 25);
    this.settings.timer.breakMinutes = this.clampNumber(this.settings.timer.breakMinutes, 1, 60, 5);
    this.settings.awareness = {
      enabled: true,
      lowBatteryEnabled: true,
      lowBatteryThreshold: 20,
      bedtimeEnabled: true,
      bedtimeHour: 23,
      studyAppDetectionEnabled: true,
      studyApps: ['Anki', 'Notion', 'Obsidian', 'Visual Studio Code', 'Pages', 'Microsoft Word'],
      focusModeActive: false,
      lastLowBatteryAlertAt: '',
      lastBedtimeAlertDate: '',
      ...(this.settings.awareness || {})
    };
    this.settings.awareness.lowBatteryThreshold = this.clampNumber(this.settings.awareness.lowBatteryThreshold, 5, 60, 20);
    this.settings.awareness.bedtimeHour = this.clampNumber(this.settings.awareness.bedtimeHour, 0, 23, 23);
    this.settings.awareness.studyApps = this.normalizeTextList(this.settings.awareness.studyApps).slice(0, 50);
    this.settings.studyMode = {
      enabled: false,
      mode: 'cet6',
      lastReminderDate: '',
      checkins: [],
      ...(this.settings.studyMode || {})
    };
    if (!['cet6', 'ielts', 'postgrad', 'portfolio'].includes(this.settings.studyMode.mode)) {
      this.settings.studyMode.mode = 'cet6';
    }
    this.settings.studyMode.checkins = Array.isArray(this.settings.studyMode.checkins)
      ? this.settings.studyMode.checkins.slice(-120)
      : [];
    this.settings.emotion = {
      moodToday: '',
      moodNote: '',
      moodLog: [],
      encouragementEnabled: true,
      comfortEnabled: true,
      lastEncouragementDate: '',
      encouragementMessages: ['今天也慢慢来，元宝陪你。', '先做一小步，就已经很棒啦。', '你已经在路上了，别急喵。'],
      comfortMessages: ['如果今天有点累，先深呼吸一下。', '元宝贴贴你，难过也可以慢慢过去。', '不要一个人硬扛，先喝口水休息一下。'],
      ...(this.settings.emotion || {})
    };
    this.settings.emotion.moodLog = Array.isArray(this.settings.emotion.moodLog) ? this.settings.emotion.moodLog.slice(-120) : [];
    this.settings.emotion.encouragementMessages = this.normalizeTextList(this.settings.emotion.encouragementMessages);
    this.settings.emotion.comfortMessages = this.normalizeTextList(this.settings.emotion.comfortMessages);

    this.settings.petScale = this.clampNumber(this.settings.petScale, 0.5, 2.6, 1);
    this.settings.basePetSize = this.clampNumber(this.settings.basePetSize, 80, 320, 155);
    this.settings.walkSpeed = this.clampNumber(this.settings.walkSpeed, 1, 18, 4);
    this.settings.pounceStep = this.clampNumber(this.settings.pounceStep, 0, 28, 8);
    this.settings.autoBehaviorInterval = this.clampNumber(this.settings.autoBehaviorInterval, 5, 120, 12);
    this.settings.idleMessageInterval = this.clampNumber(this.settings.idleMessageInterval, 15, 600, 45);
    this.settings.interactions = Array.isArray(this.settings.interactions) ? this.settings.interactions : [];
    this.settings.interactions = this.settings.interactions.slice(0, 100).map((item) => ({
      id: String(item.id || safeId('interaction')),
      name: String(item.name || '互动'),
      action: ACTION_NAMES.includes(item.action) ? item.action : 'pounce',
      messages: this.normalizeTextList(item.messages || []),
      returnToAuto: item.returnToAuto !== false,
      allowWhenSleeping: Boolean(item.allowWhenSleeping),
      autoOnly: Boolean(item.autoOnly)
    }));

    this.messages = {
      clickMessages: [],
      idleMessages: [],
      ...this.messages
    };
    this.messages.clickMessages = this.normalizeTextList(this.messages.clickMessages);
    this.messages.idleMessages = this.normalizeTextList(this.messages.idleMessages);
    this.preferences = {
      longTermPreferences: [],
      lastUpdated: '',
      ...this.preferences
    };
    this.preferences.longTermPreferences = this.normalizeTextList(this.preferences.longTermPreferences).slice(0, 50);
    this.chatHistory = {
      messages: [],
      ...this.chatHistory
    };
    this.chatHistory.messages = Array.isArray(this.chatHistory.messages) ? this.chatHistory.messages.slice(-200) : [];
    this.materials = this.normalizeMaterials(this.materials);

    for (const actionName of ACTION_NAMES) {
      this.actions[actionName] = {
        label: actionName,
        fps: 8,
        loop: false,
        category: 'dynamic',
        playCount: 1,
        nextAction: 'sit_idle',
        allowAuto: false,
        minDuration: 0,
        assetPath: `assets/cat/${actionName}`,
        ...(this.actions[actionName] || {})
      };
      this.actions[actionName].fps = this.clampNumber(this.actions[actionName].fps, 1, 30, 8);
      this.actions[actionName].playCount = Math.max(1, Math.round(Number(this.actions[actionName].playCount) || 1));
      this.actions[actionName].minDuration = Math.max(0, Number(this.actions[actionName].minDuration) || 0);
    }

    this.actions.sleep.loop = true;
    this.actions.sleep.nextAction = null;
    this.actions.sit_down.loop = false;
    this.actions.wake_up.loop = false;
  }

  normalizeMaterials(value) {
    const normalized = {
      items: [],
      bindings: {}
    };
    const seenIds = new Set();
    const rawItems = Array.isArray(value.items) ? value.items : [];
    for (const item of rawItems) {
      const id = String(item.id || '').trim();
      if (!id || seenIds.has(id)) {
        continue;
      }
      seenIds.add(id);
      const kind = ['frames', 'video', 'gif'].includes(item.kind) ? item.kind : 'frames';
      normalized.items.push({
        id,
        name: String(item.name || id),
        kind,
        ext: String(item.ext || '').replace(/^\./, '').toLowerCase(),
        storagePath: this.normalizeStoragePath(item.storagePath || `cat/unbound/materials/${id}`),
        actions: normalizeActionNames(item.actions || []),
        frameCount: Math.max(0, Math.round(Number(item.frameCount) || 0)),
        createdAt: item.createdAt || new Date().toISOString(),
        updatedAt: item.updatedAt || item.createdAt || new Date().toISOString()
      });
    }

    const rawBindings = value.bindings && typeof value.bindings === 'object' ? value.bindings : {};
    for (const actionName of ACTION_NAMES) {
      const materialId = String(rawBindings[actionName] || '');
      if (materialId && seenIds.has(materialId)) {
        normalized.bindings[actionName] = materialId;
      }
    }

    for (const item of normalized.items) {
      for (const actionName of item.actions) {
        normalized.bindings[actionName] = item.id;
      }
    }

    for (const item of normalized.items) {
      item.actions = ACTION_NAMES.filter((actionName) => normalized.bindings[actionName] === item.id);
    }

    return normalized;
  }

  clampNumber(value, min, max, fallback) {
    const number = Number(value);
    if (!Number.isFinite(number)) {
      return fallback;
    }
    return Math.min(max, Math.max(min, number));
  }

  normalizeTextList(value) {
    if (!Array.isArray(value)) {
      return [];
    }
    return value.map((item) => String(item || '').trim()).filter(Boolean).slice(0, 100);
  }

  normalizeStoragePath(value) {
    const cleaned = String(value || '')
      .replace(/\\/g, '/')
      .replace(/^\/+/, '')
      .split('/')
      .filter((part) => part && part !== '.' && part !== '..')
      .join('/');
    return cleaned || 'cat/unbound/materials';
  }

  storagePathToAbsolute(storagePath) {
    const root = path.resolve(this.userAssetsDir);
    const target = path.resolve(root, this.normalizeStoragePath(storagePath));
    if (target !== root && !target.startsWith(`${root}${path.sep}`)) {
      throw new Error('素材路径不安全。');
    }
    return target;
  }

  snapshot() {
    return {
      settings: this.settings,
      messages: this.messages,
      actions: this.actions,
      preferences: this.preferences,
      chatHistory: this.chatHistory,
      paths: {
        userData: app.getPath('userData'),
        configDir: this.configDir,
        userAssetsDir: this.userAssetsDir,
        defaultConfigDir: this.defaultConfigDir,
        bundledAssetsDir: this.bundledAssetsDir
      }
    };
  }

  updateSettings(patch) {
    this.settings = { ...this.settings, ...(patch || {}) };
    this.normalize();
    this.scheduleSave('settings');
    return this.snapshot();
  }

  updateMessages(patch) {
    this.messages = { ...this.messages, ...(patch || {}) };
    this.normalize();
    this.scheduleSave('messages');
    return this.snapshot();
  }

  updateActions(patch) {
    this.actions = { ...this.actions, ...(patch || {}) };
    this.normalize();
    this.scheduleSave('actions');
    return this.snapshot();
  }

  updateInteractions(items) {
    this.settings.interactions = Array.isArray(items) ? items : [];
    this.normalize();
    this.scheduleSave('settings');
    return this.snapshot();
  }

  updatePreferences(patch) {
    this.preferences = { ...this.preferences, ...(patch || {}), lastUpdated: new Date().toISOString() };
    this.normalize();
    this.scheduleSave('preferences');
    return this.snapshot();
  }

  appendChatMessage(message) {
    const item = {
      id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      role: message.role === 'assistant' ? 'assistant' : 'user',
      content: String(message.content || ''),
      createdAt: message.createdAt || new Date().toISOString()
    };
    this.chatHistory.messages.push(item);
    this.chatHistory.messages = this.chatHistory.messages.slice(-200);
    this.scheduleSave('chatHistory');
    return item;
  }

  clearChatHistory() {
    this.chatHistory.messages = [];
    this.scheduleSave('chatHistory');
    return this.snapshot();
  }

  scheduleSave(scope = 'all') {
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.flush(scope), 120);
  }

  flush(scope = 'all') {
    if (!this.configDir) {
      return;
    }
    if (scope === 'settings' || scope === 'all') {
      writeJsonAtomic(path.join(this.configDir, 'settings.json'), this.settings);
    }
    if (scope === 'messages' || scope === 'all') {
      writeJsonAtomic(path.join(this.configDir, 'messages.json'), this.messages);
    }
    if (scope === 'actions' || scope === 'all') {
      writeJsonAtomic(path.join(this.configDir, 'actions.json'), this.actions);
    }
    if (scope === 'preferences' || scope === 'all') {
      writeJsonAtomic(path.join(this.configDir, 'preferences.json'), this.preferences);
    }
    if (scope === 'chatHistory' || scope === 'all') {
      writeJsonAtomic(path.join(this.configDir, 'chat-history.json'), this.chatHistory);
    }
    if (scope === 'materials' || scope === 'all') {
      writeJsonAtomic(path.join(this.configDir, 'materials.json'), this.materials);
    }
  }

  framesForAction(actionName) {
    return this.mediaForAction(actionName).frames;
  }

  videoForAction(actionName) {
    return this.mediaForAction(actionName).video;
  }

  gifForAction(actionName) {
    return this.mediaForAction(actionName).gif;
  }

  mediaForAction(actionName) {
    const boundMaterial = this.materialById(this.materials.bindings[actionName]);
    if (boundMaterial) {
      const media = this.mediaForMaterial(boundMaterial);
      if (media.video || media.gif || media.frames.length) {
        return {
          ...media,
          source: 'material',
          materialId: boundMaterial.id,
          materialName: boundMaterial.name,
          kind: boundMaterial.kind
        };
      }
    }

    const userDir = path.join(this.userAssetsDir, 'cat', actionName);
    const bundledDir = path.join(this.bundledAssetsDir, 'cat', actionName);
    const userMedia = this.mediaForDirectory(userDir);
    if (userMedia.video || userMedia.gif || userMedia.frames.length) {
      return { ...userMedia, source: 'user-action', kind: userMedia.kind };
    }
    return { ...this.mediaForDirectory(bundledDir), source: 'bundled' };
  }

  mediaForMaterial(material) {
    if (!material) {
      return { video: null, gif: null, frames: [], preview: null, frameCount: 0, kind: 'missing' };
    }
    return this.mediaForDirectory(this.storagePathToAbsolute(material.storagePath), material.kind);
  }

  mediaForDirectory(dir, preferredKind = '') {
    const videoFile = this.listVideos(dir)[0] || null;
    const gifFile = this.listGifs(dir)[0] || null;
    const frames = this.listFrames(dir);
    const video = videoFile ? pathToFileURL(videoFile).href : null;
    const gif = gifFile ? pathToFileURL(gifFile).href : null;
    const frameUrls = frames.map((filePath) => pathToFileURL(filePath).href);
    let kind = preferredKind || 'missing';
    if (!preferredKind) {
      kind = video ? 'video' : (gif ? 'gif' : (frameUrls.length ? 'frames' : 'missing'));
    }
    return {
      video,
      gif,
      frames: frameUrls,
      preview: video || gif || frameUrls[0] || null,
      frameCount: frameUrls.length,
      kind
    };
  }

  listFrames(dir) {
    try {
      return fs.readdirSync(dir)
        .filter(isPngFrame)
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
        .map((fileName) => path.join(dir, fileName));
    } catch (error) {
      return [];
    }
  }

  listVideos(dir) {
    try {
      return fs.readdirSync(dir)
        .filter(isVideoFile)
        .sort((a, b) => {
          if (a === 'source.mp4') return -1;
          if (b === 'source.mp4') return 1;
          return a.localeCompare(b, undefined, { numeric: true });
        })
        .map((fileName) => path.join(dir, fileName));
    } catch (error) {
      return [];
    }
  }

  listGifs(dir) {
    try {
      return fs.readdirSync(dir)
        .filter(isGifFile)
        .sort((a, b) => {
          if (a === 'source.gif') return -1;
          if (b === 'source.gif') return 1;
          return a.localeCompare(b, undefined, { numeric: true });
        })
        .map((fileName) => path.join(dir, fileName));
    } catch (error) {
      return [];
    }
  }

  materialById(materialId) {
    return (this.materials.items || []).find((item) => item.id === materialId) || null;
  }

  publicMaterial(material) {
    const media = this.mediaForMaterial(material);
    return {
      ...material,
      storagePath: this.storagePathToAbsolute(material.storagePath),
      video: media.video,
      gif: media.gif,
      frames: media.frames,
      preview: media.preview,
      frameCount: media.frameCount,
      missing: !media.video && !media.gif && !media.frames.length
    };
  }

  assetSnapshot() {
    const actions = {};
    for (const actionName of ACTION_NAMES) {
      actions[actionName] = this.mediaForAction(actionName);
    }
    return {
      actions,
      materials: (this.materials.items || []).map((item) => this.publicMaterial(item)),
      bindings: { ...(this.materials.bindings || {}) },
      userAssetsDir: this.userAssetsDir,
      bundledAssetsDir: this.bundledAssetsDir
    };
  }

  importFrames(actionName, sourceFiles) {
    if (!ACTION_NAMES.includes(actionName) || !Array.isArray(sourceFiles) || !sourceFiles.length) {
      return this.assetSnapshot();
    }

    const targetDir = path.join(this.userAssetsDir, 'cat', actionName);
    fs.mkdirSync(targetDir, { recursive: true });
    for (const existing of this.listFrames(targetDir)) {
      fs.unlinkSync(existing);
    }

    sourceFiles
      .filter((filePath) => path.extname(filePath).toLowerCase() === '.png')
      .sort((a, b) => path.basename(a).localeCompare(path.basename(b), undefined, { numeric: true }))
      .forEach((filePath, index) => {
        fs.copyFileSync(filePath, path.join(targetDir, `frame_${String(index + 1).padStart(4, '0')}.png`));
      });

    return this.assetSnapshot();
  }

  collectMaterialSources(sourceFiles) {
    const collected = [];
    for (const source of Array.isArray(sourceFiles) ? sourceFiles : []) {
      const filePath = path.resolve(String(source || ''));
      if (!fs.existsSync(filePath)) {
        continue;
      }
      const stat = fs.statSync(filePath);
      if (stat.isDirectory()) {
        const files = fs.readdirSync(filePath)
          .map((fileName) => path.join(filePath, fileName))
          .filter((item) => fs.statSync(item).isFile() && isSupportedMaterialFile(item));
        collected.push(...files);
      } else if (stat.isFile() && isSupportedMaterialFile(filePath)) {
        collected.push(filePath);
      }
    }
    return collected;
  }

  materialKindFromSources(sourceFiles) {
    const video = sourceFiles.find(isVideoFile);
    const gif = sourceFiles.find(isGifFile);
    const pngs = sourceFiles.filter(isPngFile);
    if (video) {
      return { kind: 'video', files: [video], ext: path.extname(video).slice(1).toLowerCase() };
    }
    if (gif) {
      return { kind: 'gif', files: [gif], ext: 'gif' };
    }
    if (pngs.length) {
      return {
        kind: 'frames',
        files: pngs.sort((a, b) => path.basename(a).localeCompare(path.basename(b), undefined, { numeric: true })),
        ext: 'png'
      };
    }
    return null;
  }

  importMaterial({ actionNames = [], sourceFiles = [], name = '' } = {}) {
    const actions = normalizeActionNames(actionNames);
    const sources = this.collectMaterialSources(sourceFiles);
    const materialSource = this.materialKindFromSources(sources);
    if (!materialSource) {
      throw new Error('没有找到可用素材。支持 PNG 序列帧、MP4、MOV、WEBM、GIF。');
    }

    const materialId = safeId('material');
    const primaryAction = actions[0] || 'unbound';
    const storagePath = `cat/${primaryAction}/materials/${materialId}`;
    const targetDir = this.storagePathToAbsolute(storagePath);
    fs.mkdirSync(targetDir, { recursive: true });

    if (materialSource.kind === 'frames') {
      materialSource.files.forEach((filePath, index) => {
        fs.copyFileSync(filePath, path.join(targetDir, `frame_${String(index + 1).padStart(4, '0')}.png`));
      });
    } else {
      fs.copyFileSync(materialSource.files[0], path.join(targetDir, `source.${materialSource.ext}`));
    }

    const now = new Date().toISOString();
    const defaultName = name || `${actions[0] || '未绑定'} ${materialSource.kind === 'frames' ? '序列帧' : materialSource.ext.toUpperCase()}`;
    this.materials.items.push({
      id: materialId,
      name: defaultName,
      kind: materialSource.kind,
      ext: materialSource.ext,
      storagePath,
      actions: [],
      frameCount: materialSource.kind === 'frames' ? materialSource.files.length : 0,
      createdAt: now,
      updatedAt: now
    });
    this.bindMaterial(materialId, actions);
    return this.assetSnapshot();
  }

  bindMaterial(materialId, actionNames) {
    const material = this.materialById(materialId);
    if (!material) {
      throw new Error('素材不存在。');
    }
    const actions = normalizeActionNames(actionNames);
    const now = new Date().toISOString();
    for (const actionName of actions) {
      for (const item of this.materials.items) {
        item.actions = (item.actions || []).filter((name) => name !== actionName);
      }
      this.materials.bindings[actionName] = material.id;
      material.actions = Array.from(new Set([...(material.actions || []), actionName]));
    }
    material.updatedAt = now;
    this.materials = this.normalizeMaterials(this.materials);
    this.scheduleSave('materials');
    return this.assetSnapshot();
  }

  setMaterialActions(materialId, actionNames) {
    const material = this.materialById(materialId);
    if (!material) {
      throw new Error('素材不存在。');
    }
    for (const actionName of Object.keys(this.materials.bindings || {})) {
      if (this.materials.bindings[actionName] === materialId) {
        delete this.materials.bindings[actionName];
      }
    }
    material.actions = [];
    return this.bindMaterial(materialId, actionNames);
  }

  clearActionBinding(actionName) {
    if (!ACTION_NAMES.includes(actionName)) {
      return this.assetSnapshot();
    }
    const materialId = this.materials.bindings[actionName];
    if (materialId) {
      const material = this.materialById(materialId);
      if (material) {
        material.actions = (material.actions || []).filter((name) => name !== actionName);
        material.updatedAt = new Date().toISOString();
      }
      delete this.materials.bindings[actionName];
      this.materials = this.normalizeMaterials(this.materials);
      this.scheduleSave('materials');
    }
    return this.assetSnapshot();
  }

  deleteMaterial(materialId) {
    const material = this.materialById(materialId);
    if (!material) {
      return this.assetSnapshot();
    }
    const targetDir = this.storagePathToAbsolute(material.storagePath);
    this.materials.items = this.materials.items.filter((item) => item.id !== materialId);
    for (const actionName of Object.keys(this.materials.bindings || {})) {
      if (this.materials.bindings[actionName] === materialId) {
        delete this.materials.bindings[actionName];
      }
    }
    const root = path.resolve(this.userAssetsDir);
    const resolvedTarget = path.resolve(targetDir);
    if (resolvedTarget.startsWith(`${root}${path.sep}`)) {
      fs.rmSync(resolvedTarget, { recursive: true, force: true });
    }
    this.materials = this.normalizeMaterials(this.materials);
    this.scheduleSave('materials');
    return this.assetSnapshot();
  }

  materialDirectory(materialId) {
    const material = this.materialById(materialId);
    return material ? this.storagePathToAbsolute(material.storagePath) : this.userAssetsDir;
  }
}

const configManager = new ConfigManager();

module.exports = {
  ACTION_NAMES,
  configManager
};
