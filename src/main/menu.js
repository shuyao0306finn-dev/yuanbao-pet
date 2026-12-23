const { execFile } = require('child_process');
const { app, Menu } = require('electron');
const { configManager } = require('./config-manager');

const STATIC_ACTIONS = [
  ['sit_idle', '坐着发呆'],
  ['scratch', '挠痒'],
  ['act_cute', '撒娇'],
  ['sleep', '趴下入睡']
];

const DYNAMIC_ACTIONS = [
  ['teaser', '逗猫棒'],
  ['walk_right', '向右走'],
  ['walk_left', '向左走'],
  ['lick_face', '舔爪洗脸'],
  ['stretch', '伸懒腰'],
  ['pounce', '扑玩具'],
  ['sit_down', '坐下'],
  ['stand_up', '起身'],
  ['wake_up', '睡醒']
];

function sendAction(windows, actionName, source = 'menu') {
  if (windows.petWindow && !windows.petWindow.isDestroyed()) {
    windows.petWindow.webContents.send('action:requested', { actionName, source });
  }
}

function openWhitelistedApp(appName, windows) {
  execFile('/usr/bin/open', ['-a', appName], () => {});
  if (windows.petWindow && !windows.petWindow.isDestroyed()) {
    windows.petWindow.webContents.send('action:requested', { actionName: 'walk_right', source: 'menu' });
    windows.petWindow.webContents.send('pet:bubble', { text: `已打开 ${appName}` });
  }
}

function buildPetContextMenu(windows) {
  const apps = (configManager.settings.systemAccess.appWhitelist || []).slice(0, 12);
  return Menu.buildFromTemplate([
    {
      label: '静态动作',
      submenu: STATIC_ACTIONS.map(([actionName, label]) => ({
        label,
        click: () => sendAction(windows, actionName)
      }))
    },
    {
      label: '动态动作',
      submenu: DYNAMIC_ACTIONS.map(([actionName, label]) => ({
        label,
        click: () => sendAction(windows, actionName)
      }))
    },
    { type: 'separator' },
    {
      label: '恢复自动',
      click: () => {
        if (windows.petWindow && !windows.petWindow.isDestroyed()) {
          windows.petWindow.webContents.send('action:resumeAuto');
        }
      }
    },
    {
      label: '打开后台控制面板',
      click: () => windows.createPanelWindow()
    },
    {
      label: '和元宝聊天',
      click: () => windows.createChatWindow()
    },
    {
      label: '打开白名单 App',
      submenu: apps.length
        ? apps.map((appName) => ({
          label: appName,
          click: () => openWhitelistedApp(appName, windows)
        }))
        : [{ label: '暂无白名单', enabled: false }]
    },
    { type: 'separator' },
    {
      label: '退出 App',
      click: () => app.quit()
    }
  ]);
}

module.exports = {
  buildPetContextMenu,
  sendAction
};
