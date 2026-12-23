const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('yuanbao', {
  config: {
    getAll: () => ipcRenderer.invoke('config:getAll'),
    updateSettings: (patch) => ipcRenderer.invoke('config:updateSettings', patch),
    updateMessages: (patch) => ipcRenderer.invoke('config:updateMessages', patch),
    updateActions: (patch) => ipcRenderer.invoke('config:updateActions', patch),
    updateInteractions: (items) => ipcRenderer.invoke('config:updateInteractions', items)
  },
  assets: {
    list: () => ipcRenderer.invoke('assets:list'),
    importFrames: (actionName) => ipcRenderer.invoke('assets:importFrames', actionName),
    chooseAndImportMaterial: (actionNames) => ipcRenderer.invoke('assets:chooseAndImportMaterial', actionNames),
    importDroppedMaterial: (actionNames, sourceFiles) => ipcRenderer.invoke('assets:importDroppedMaterial', actionNames, sourceFiles),
    bindMaterial: (materialId, actionNames) => ipcRenderer.invoke('assets:bindMaterial', materialId, actionNames),
    setMaterialActions: (materialId, actionNames) => ipcRenderer.invoke('assets:setMaterialActions', materialId, actionNames),
    clearActionBinding: (actionName) => ipcRenderer.invoke('assets:clearActionBinding', actionName),
    deleteMaterial: (materialId) => ipcRenderer.invoke('assets:deleteMaterial', materialId),
    revealMaterial: (materialId) => ipcRenderer.invoke('assets:revealMaterial', materialId),
    reveal: () => ipcRenderer.invoke('assets:reveal'),
    rescan: () => ipcRenderer.invoke('assets:rescan')
  },
  pet: {
    moveBy: (delta) => ipcRenderer.send('pet:moveBy', delta),
    moveTo: (point) => ipcRenderer.send('pet:moveTo', point),
    setIgnoreMouseEvents: (ignored) => ipcRenderer.send('pet:setIgnoreMouseEvents', ignored),
    showContextMenu: () => ipcRenderer.send('pet:showContextMenu'),
    sendStatus: (status) => ipcRenderer.send('pet:status', status),
    openPanel: () => ipcRenderer.invoke('panel:open'),
    openChat: () => ipcRenderer.invoke('chat:open'),
    quit: () => ipcRenderer.invoke('app:quit')
  },
  assistant: {
    ask: (payload) => ipcRenderer.invoke('assistant:ask', payload),
    updateSettings: (patch) => ipcRenderer.invoke('assistant:updateSettings', patch),
    getHistory: () => ipcRenderer.invoke('assistant:getHistory'),
    clearHistory: () => ipcRenderer.invoke('assistant:clearHistory'),
    updatePreferences: (patch) => ipcRenderer.invoke('assistant:updatePreferences', patch),
    dailyBrief: () => ipcRenderer.invoke('assistant:dailyBrief')
  },
  system: {
    listApps: () => ipcRenderer.invoke('system:listApps'),
    openApp: (appName) => ipcRenderer.invoke('system:openApp', appName),
    chooseAndOpenPath: () => ipcRenderer.invoke('system:chooseAndOpenPath'),
    addAllowedPath: () => ipcRenderer.invoke('system:addAllowedPath'),
    openAllowedPath: (filePath) => ipcRenderer.invoke('system:openAllowedPath', filePath),
    openUrl: (url) => ipcRenderer.invoke('system:openUrl', url),
    searchWeb: (query) => ipcRenderer.invoke('system:searchWeb', query)
  },
  timer: {
    startPomodoro: (minutes) => ipcRenderer.invoke('timer:startPomodoro', minutes),
    startCountdown: (seconds, label) => ipcRenderer.invoke('timer:startCountdown', seconds, label),
    stop: () => ipcRenderer.invoke('timer:stop')
  },
  status: {
    getSnapshot: () => ipcRenderer.invoke('status:getSnapshot')
  },
  files: {
    pathForFile: (file) => (webUtils && webUtils.getPathForFile ? webUtils.getPathForFile(file) : (file && file.path) || '')
  },
  actions: {
    request: (actionName, options = {}) => ipcRenderer.invoke('action:request', actionName, options),
    resumeAuto: () => ipcRenderer.invoke('action:resumeAuto')
  },
  onConfigUpdated: (callback) => {
    ipcRenderer.on('config:updated', (_event, data) => callback(data));
  },
  onAssetsUpdated: (callback) => {
    ipcRenderer.on('assets:updated', (_event, data) => callback(data));
  },
  onActionRequested: (callback) => {
    ipcRenderer.on('action:requested', (_event, data) => callback(data));
  },
  onResumeAuto: (callback) => {
    ipcRenderer.on('action:resumeAuto', () => callback());
  },
  onStatusUpdated: (callback) => {
    ipcRenderer.on('pet:status', (_event, data) => callback(data));
  },
  onPetBubble: (callback) => {
    ipcRenderer.on('pet:bubble', (_event, data) => callback(data));
  }
});
