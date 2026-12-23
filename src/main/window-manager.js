const path = require('path');
const { BrowserWindow, screen } = require('electron');
const { configManager } = require('./config-manager');

const windows = {
  petWindow: null,
  panelWindow: null,
  chatWindow: null,
  chatWindows: new Set(),
  recreatePetWindow: () => createPetWindow()
};

function petWindowSize() {
  const settings = configManager.settings;
  const scale = Number(settings.petScale) || 1;
  const petSize = Math.round(settings.basePetSize * scale);
  return {
    width: Math.max(350, petSize + Math.round(230 * scale)),
    height: Math.max(330, petSize + Math.round(185 * scale))
  };
}

function clampPointToScreen(x, y, width, height) {
  const display = screen.getDisplayNearestPoint({ x, y });
  const bounds = display.workArea;
  return {
    x: Math.min(bounds.x + bounds.width - width, Math.max(bounds.x, Math.round(x))),
    y: Math.min(bounds.y + bounds.height - height, Math.max(bounds.y, Math.round(y)))
  };
}

function applyPetBounds() {
  if (!windows.petWindow || windows.petWindow.isDestroyed()) {
    return;
  }

  const { width, height } = petWindowSize();
  const [x, y] = windows.petWindow.getPosition();
  const point = clampPointToScreen(x, y, width, height);
  windows.petWindow.setBounds({ x: point.x, y: point.y, width, height }, false);
  configManager.updateSettings({ lastPosition: [point.x, point.y] });
}

function createPetWindow() {
  const { width, height } = petWindowSize();
  const lastPosition = Array.isArray(configManager.settings.lastPosition)
    ? configManager.settings.lastPosition
    : null;

  const options = {
    width,
    height,
    x: lastPosition ? lastPosition[0] : undefined,
    y: lastPosition ? lastPosition[1] : undefined,
    frame: false,
    transparent: true,
    resizable: false,
    movable: true,
    hasShadow: false,
    skipTaskbar: true,
    alwaysOnTop: Boolean(configManager.settings.alwaysOnTop),
    backgroundColor: '#00000000',
    title: '元宝',
    webPreferences: {
      preload: path.join(__dirname, '../../preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  };

  windows.petWindow = new BrowserWindow(options);
  windows.petWindow.setAlwaysOnTop(Boolean(configManager.settings.alwaysOnTop), 'screen-saver');
  windows.petWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  windows.petWindow.loadFile(path.join(__dirname, '../renderer/index.html'));
  windows.petWindow.on('move', () => {
    if (!windows.petWindow || windows.petWindow.isDestroyed()) {
      return;
    }
    const [x, y] = windows.petWindow.getPosition();
    configManager.updateSettings({ lastPosition: [x, y] });
  });
  windows.petWindow.on('closed', () => {
    windows.petWindow = null;
  });

  return windows.petWindow;
}

function createPanelWindow() {
  if (windows.panelWindow && !windows.panelWindow.isDestroyed()) {
    windows.panelWindow.show();
    windows.panelWindow.focus();
    return windows.panelWindow;
  }

  windows.panelWindow = new BrowserWindow({
    width: 1100,
    height: 760,
    minWidth: 940,
    minHeight: 640,
    title: '元宝控制面板',
    backgroundColor: '#f6f7f4',
    webPreferences: {
      preload: path.join(__dirname, '../../preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  windows.panelWindow.loadFile(path.join(__dirname, '../renderer/control-panel.html'));
  windows.panelWindow.on('closed', () => {
    windows.panelWindow = null;
  });

  return windows.panelWindow;
}

function createChatWindow() {
  const chatWindow = new BrowserWindow({
    width: 520,
    height: 680,
    minWidth: 420,
    minHeight: 520,
    title: '和元宝聊天',
    backgroundColor: '#fbfcf8',
    webPreferences: {
      preload: path.join(__dirname, '../../preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  windows.chatWindow = chatWindow;
  windows.chatWindows.add(chatWindow);
  chatWindow.loadFile(path.join(__dirname, '../renderer/chat.html'));
  chatWindow.on('closed', () => {
    windows.chatWindows.delete(chatWindow);
    if (windows.chatWindow === chatWindow) {
      windows.chatWindow = Array.from(windows.chatWindows).pop() || null;
    }
  });

  return chatWindow;
}

function createWindows() {
  createPetWindow();
  windows.recreatePetWindow = () => createPetWindow();
  windows.createPanelWindow = createPanelWindow;
  windows.createChatWindow = createChatWindow;
  windows.applyPetBounds = applyPetBounds;
  windows.clampPointToScreen = clampPointToScreen;
  return windows;
}

module.exports = {
  createWindows,
  createPanelWindow,
  createChatWindow,
  petWindowSize,
  applyPetBounds,
  clampPointToScreen
};
