const path = require('path');
const { app } = require('electron');
const { createWindows } = require('./src/main/window-manager');
const { registerIpcHandlers } = require('./src/main/ipc-handlers');
const { configManager } = require('./src/main/config-manager');

app.setName('元宝');

app.whenReady().then(async () => {
  if (process.platform === 'darwin' && app.dock) {
    const iconPath = app.isPackaged
      ? path.join(process.resourcesPath, 'assets/icon/yuanbao-dock.png')
      : path.join(__dirname, 'assets/icon/yuanbao-dock.png');
    app.dock.setIcon(iconPath);
    app.dock.show();
  }
  await configManager.init();
  const windows = createWindows();
  registerIpcHandlers(windows);

  app.on('activate', () => {
    if (!windows.petWindow || windows.petWindow.isDestroyed()) {
      windows.recreatePetWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  configManager.flush();
});
