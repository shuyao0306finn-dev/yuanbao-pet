const api = window.yuanbao;

const ACTION_ORDER = [
  'sit_idle',
  'scratch',
  'act_cute',
  'sleep',
  'teaser',
  'walk_right',
  'walk_left',
  'lick_face',
  'stretch',
  'pounce',
  'sit_down',
  'stand_up',
  'wake_up'
];

let config = await api.config.getAll();
let assets = await api.assets.list();
let status = null;
let saveTimer = null;
let selectedAction = 'sit_idle';
let selectedMaterialId = null;

const els = {
  saveState: document.getElementById('saveState'),
  statusAction: document.getElementById('statusAction'),
  statusSleep: document.getElementById('statusSleep'),
  statusAuto: document.getElementById('statusAuto'),
  statusLock: document.getElementById('statusLock'),
  petScale: document.getElementById('petScale'),
  petScaleLabel: document.getElementById('petScaleLabel'),
  walkSpeed: document.getElementById('walkSpeed'),
  walkSpeedLabel: document.getElementById('walkSpeedLabel'),
  autoBehaviorInterval: document.getElementById('autoBehaviorInterval'),
  autoIntervalLabel: document.getElementById('autoIntervalLabel'),
  idleMessageInterval: document.getElementById('idleMessageInterval'),
  idleIntervalLabel: document.getElementById('idleIntervalLabel'),
  autoBehaviorEnabled: document.getElementById('autoBehaviorEnabled'),
  idleMessageEnabled: document.getElementById('idleMessageEnabled'),
  alwaysOnTop: document.getElementById('alwaysOnTop'),
  resumeAuto: document.getElementById('resumeAuto'),
  openAssets: document.getElementById('openAssets'),
  openChat: document.getElementById('openChat'),
  focusMinutes: document.getElementById('focusMinutes'),
  timerDoneMessage: document.getElementById('timerDoneMessage'),
  startPomodoro: document.getElementById('startPomodoro'),
  stopTimer: document.getElementById('stopTimer'),
  rescanAssets: document.getElementById('rescanAssets'),
  uploadMaterial: document.getElementById('uploadMaterial'),
  assetActionList: document.getElementById('assetActionList'),
  materialList: document.getElementById('materialList'),
  selectedActionName: document.getElementById('selectedActionName'),
  selectedMaterialName: document.getElementById('selectedMaterialName'),
  dropZone: document.getElementById('dropZone'),
  materialPreview: document.getElementById('materialPreview'),
  bindMaterial: document.getElementById('bindMaterial'),
  clearBinding: document.getElementById('clearBinding'),
  deleteMaterial: document.getElementById('deleteMaterial'),
  revealMaterial: document.getElementById('revealMaterial'),
  materialActionBindings: document.getElementById('materialActionBindings'),
  manualActions: document.getElementById('manualActions'),
  actionTable: document.getElementById('actionTable'),
  clickMessages: document.getElementById('clickMessages'),
  idleMessages: document.getElementById('idleMessages'),
  interactions: document.getElementById('interactions'),
  addInteraction: document.getElementById('addInteraction'),
  appWhitelist: document.getElementById('appWhitelist'),
  allowedPaths: document.getElementById('allowedPaths'),
  addAllowedPath: document.getElementById('addAllowedPath'),
  assistantModel: document.getElementById('assistantModel'),
  toneMode: document.getElementById('toneMode'),
  awarenessEnabled: document.getElementById('awarenessEnabled'),
  studyAppDetectionEnabled: document.getElementById('studyAppDetectionEnabled'),
  lowBatteryThreshold: document.getElementById('lowBatteryThreshold'),
  bedtimeHour: document.getElementById('bedtimeHour'),
  studyApps: document.getElementById('studyApps'),
  focusModeState: document.getElementById('focusModeState'),
  studyModeEnabled: document.getElementById('studyModeEnabled'),
  studyModeSelect: document.getElementById('studyModeSelect'),
  studyProgress: document.getElementById('studyProgress'),
  studyCheckin: document.getElementById('studyCheckin'),
  moodToday: document.getElementById('moodToday'),
  moodNote: document.getElementById('moodNote'),
  saveMood: document.getElementById('saveMood'),
  encouragementEnabled: document.getElementById('encouragementEnabled'),
  comfortEnabled: document.getElementById('comfortEnabled'),
  encouragementMessages: document.getElementById('encouragementMessages'),
  comfortMessages: document.getElementById('comfortMessages'),
  newsEnabled: document.getElementById('newsEnabled'),
  newsCategories: document.getElementById('newsCategories'),
  dailyBrief: document.getElementById('dailyBrief')
};

function setSaveState(text) {
  els.saveState.textContent = text;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    els.saveState.textContent = '准备就绪';
  }, 1400);
}

function lines(value) {
  return String(value || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function debounceSave(fn, delay = 220) {
  setSaveState('正在保存');
  clearTimeout(debounceSave.timer);
  debounceSave.timer = setTimeout(async () => {
    await fn();
    setSaveState('已保存');
  }, delay);
}

function actionLabel(actionName) {
  return config.actions[actionName]?.label || actionName;
}

function materialById(materialId) {
  return (assets.materials || []).find((item) => item.id === materialId) || null;
}

function actionMedia(actionName) {
  return (assets.actions && assets.actions[actionName]) || {};
}

function mediaKindLabel(media = {}) {
  if (media.video) {
    return '视频';
  }
  if (media.gif) {
    return 'GIF';
  }
  if (media.frames?.length) {
    return `${media.frames.length} 帧`;
  }
  return '无素材';
}

function selectedMaterial() {
  return materialById(selectedMaterialId);
}

function selectedPreviewMedia() {
  const material = selectedMaterial();
  if (material) {
    return material;
  }
  return actionMedia(selectedAction);
}

function renderStatus() {
  els.statusAction.textContent = status?.currentAction || '-';
  els.statusSleep.textContent = status?.sleeping ? '睡眠中' : '清醒';
  els.statusAuto.textContent = status?.manualPaused ? '手动暂停' : (status?.autoBehaviorEnabled ? '开启' : '关闭');
  els.statusLock.textContent = status?.transitionLock ? '切换中' : '空闲';
}

function renderSettings() {
  const settings = config.settings;
  els.petScale.value = settings.petScale;
  els.petScaleLabel.textContent = `${Math.round(settings.petScale * 100)}%`;
  els.walkSpeed.value = settings.walkSpeed;
  els.walkSpeedLabel.textContent = String(settings.walkSpeed);
  els.autoBehaviorInterval.value = settings.autoBehaviorInterval;
  els.autoIntervalLabel.textContent = `${settings.autoBehaviorInterval}s`;
  els.idleMessageInterval.value = settings.idleMessageInterval;
  els.idleIntervalLabel.textContent = `${settings.idleMessageInterval}s`;
  els.autoBehaviorEnabled.checked = Boolean(settings.autoBehaviorEnabled);
  els.idleMessageEnabled.checked = Boolean(settings.idleMessageEnabled);
  els.alwaysOnTop.checked = Boolean(settings.alwaysOnTop);
  els.focusMinutes.value = settings.timer?.focusMinutes || 25;
  els.timerDoneMessage.value = settings.timer?.completionMessage || '';
  if (document.activeElement !== els.appWhitelist) {
    els.appWhitelist.value = (settings.systemAccess?.appWhitelist || []).join('\n');
  }
  if (document.activeElement !== els.allowedPaths) {
    els.allowedPaths.value = (settings.systemAccess?.allowedPaths || []).join('\n');
  }
  els.assistantModel.value = settings.assistant?.model || 'doubao-seed-2-0-mini-260428';
  els.toneMode.value = settings.assistant?.toneMode || 'cute';
  const awareness = settings.awareness || {};
  els.awarenessEnabled.checked = Boolean(awareness.enabled);
  els.studyAppDetectionEnabled.checked = Boolean(awareness.studyAppDetectionEnabled);
  els.lowBatteryThreshold.value = awareness.lowBatteryThreshold || 20;
  els.bedtimeHour.value = awareness.bedtimeHour || 23;
  els.focusModeState.textContent = awareness.focusModeActive ? '专注陪伴中' : '专注未开启';
  if (document.activeElement !== els.studyApps) {
    els.studyApps.value = (awareness.studyApps || []).join('\n');
  }
  const studyMode = settings.studyMode || {};
  els.studyModeEnabled.checked = Boolean(studyMode.enabled);
  els.studyModeSelect.value = studyMode.mode || 'cet6';
  const emotion = settings.emotion || {};
  els.moodToday.value = emotion.moodToday || '';
  els.moodNote.value = emotion.moodNote || '';
  els.encouragementEnabled.checked = emotion.encouragementEnabled !== false;
  els.comfortEnabled.checked = emotion.comfortEnabled !== false;
  if (document.activeElement !== els.encouragementMessages) {
    els.encouragementMessages.value = (emotion.encouragementMessages || []).join('\n');
  }
  if (document.activeElement !== els.comfortMessages) {
    els.comfortMessages.value = (emotion.comfortMessages || []).join('\n');
  }
  els.newsEnabled.checked = Boolean(settings.news?.enabled);
  if (document.activeElement !== els.newsCategories) {
    els.newsCategories.value = (settings.news?.categories || []).join('\n');
  }
}

function renderManualActions() {
  els.manualActions.innerHTML = ACTION_ORDER.map((actionName) => (
    `<button type="button" data-action="trigger" data-name="${actionName}">${escapeHtml(actionLabel(actionName))}</button>`
  )).join('');
}

function renderMaterialManager() {
  const bindings = assets.bindings || {};
  const materials = assets.materials || [];
  const selectedMedia = actionMedia(selectedAction);
  const boundMaterial = materialById(bindings[selectedAction]);
  const activeMaterial = selectedMaterial() || boundMaterial;
  if (!selectedMaterialId && boundMaterial) {
    selectedMaterialId = boundMaterial.id;
  }

  els.assetActionList.innerHTML = ACTION_ORDER.map((actionName) => {
    const media = actionMedia(actionName);
    const material = materialById(bindings[actionName]);
    const active = actionName === selectedAction ? ' active' : '';
    const sourceText = material ? `使用：${material.name}` : `${media.source === 'bundled' ? '默认素材' : '本地动作目录'} · ${mediaKindLabel(media)}`;
    return `
      <button type="button" class="asset-item${active}" data-action-name="${actionName}">
        <strong>${escapeHtml(actionLabel(actionName))}</strong>
        <span>${escapeHtml(sourceText)}</span>
      </button>
    `;
  }).join('');

  els.materialList.innerHTML = materials.length ? materials.map((material) => {
    const active = material.id === selectedMaterialId ? ' active' : '';
    const actionText = material.actions?.length
      ? material.actions.map((name) => actionLabel(name)).join('、')
      : '未绑定';
    return `
      <button type="button" class="material-item${active}" data-material-id="${escapeHtml(material.id)}">
        <strong>${escapeHtml(material.name)}</strong>
        <span>${escapeHtml(material.kind.toUpperCase())} · ${escapeHtml(actionText)}</span>
      </button>
    `;
  }).join('') : '<div class="empty">还没有上传素材。先选择动作，再上传或拖入素材。</div>';

  els.selectedActionName.textContent = `${actionLabel(selectedAction)} (${selectedAction})`;
  els.selectedMaterialName.textContent = activeMaterial
    ? `${activeMaterial.name} · ${activeMaterial.kind.toUpperCase()}`
    : `${mediaKindLabel(selectedMedia)} · 默认/动作目录`;

  const preview = selectedPreviewMedia();
  if (preview.video) {
    els.materialPreview.innerHTML = `<video src="${escapeHtml(preview.video)}" controls autoplay muted loop playsinline></video>`;
  } else if (preview.gif) {
    els.materialPreview.innerHTML = `<img src="${escapeHtml(preview.gif)}" alt="素材预览">`;
  } else if (preview.frames?.length) {
    els.materialPreview.innerHTML = `<img src="${escapeHtml(preview.frames[0])}" alt="序列帧预览">`;
  } else {
    els.materialPreview.innerHTML = '<div class="empty">这个动作还没有素材，桌宠窗口会保持透明。</div>';
  }

  els.materialActionBindings.innerHTML = ACTION_ORDER.map((actionName) => {
    const checked = activeMaterial && activeMaterial.actions?.includes(actionName) ? 'checked' : '';
    const disabled = activeMaterial ? '' : 'disabled';
    return `
      <label>
        <input type="checkbox" value="${actionName}" ${checked} ${disabled}>
        ${escapeHtml(actionLabel(actionName))}
      </label>
    `;
  }).join('');

  els.bindMaterial.disabled = !activeMaterial;
  els.deleteMaterial.disabled = !activeMaterial;
  els.revealMaterial.disabled = !activeMaterial;
}

function renderActionTable() {
  const rows = [
    `<div class="action-row header">
      <div>动作</div><div>素材</div><div>FPS</div><div>循环</div><div>次数</div><div>自动</div><div>导入</div><div>触发</div>
    </div>`
  ];

  for (const actionName of ACTION_ORDER) {
    const action = config.actions[actionName];
    const media = assets.actions[actionName] || {};
    const mediaText = Array.isArray(media) ? `${media.length} 帧` : mediaKindLabel(media);
    rows.push(`
      <div class="action-row" data-name="${actionName}">
        <div class="action-name" title="${actionName}">${escapeHtml(action.label || actionName)}</div>
        <div class="frame-count">${escapeHtml(mediaText)}</div>
        <input type="number" min="1" max="30" step="1" value="${escapeHtml(action.fps)}" data-field="fps">
        <label class="switch"><input type="checkbox" ${action.loop ? 'checked' : ''} data-field="loop"><span>循环</span></label>
        <input type="number" min="1" max="20" step="1" value="${escapeHtml(action.playCount)}" data-field="playCount">
        <label class="switch"><input type="checkbox" ${action.allowAuto ? 'checked' : ''} data-field="allowAuto"><span>自动</span></label>
        <button type="button" data-action="import" data-name="${actionName}">导入</button>
        <button type="button" data-action="trigger" data-name="${actionName}">触发</button>
      </div>
    `);
  }
  els.actionTable.innerHTML = rows.join('');
}

function renderMessages() {
  if (document.activeElement !== els.clickMessages) {
    els.clickMessages.value = (config.messages.clickMessages || []).join('\n');
  }
  if (document.activeElement !== els.idleMessages) {
    els.idleMessages.value = (config.messages.idleMessages || []).join('\n');
  }
}

function renderInteractions() {
  const items = Array.isArray(config.settings.interactions) ? config.settings.interactions : [];
  els.interactions.innerHTML = items.map((item, index) => `
    <article class="interaction-card" data-index="${index}">
      <input type="text" value="${escapeHtml(item.name || '')}" placeholder="按钮名称" data-field="name">
      <select data-field="action">
        ${ACTION_ORDER.map((actionName) => `<option value="${actionName}" ${item.action === actionName ? 'selected' : ''}>${escapeHtml(actionLabel(actionName))}</option>`).join('')}
      </select>
      <div class="check-col">
        <label><input type="checkbox" ${item.returnToAuto ? 'checked' : ''} data-field="returnToAuto"> 回到自动</label>
        <label><input type="checkbox" ${item.allowWhenSleeping ? 'checked' : ''} data-field="allowWhenSleeping"> 睡眠可触发</label>
        <label><input type="checkbox" ${item.autoOnly ? 'checked' : ''} data-field="autoOnly"> 仅闲置/自动</label>
      </div>
      <button type="button" data-action="test-interaction">测试</button>
      <button class="danger" type="button" data-action="delete-interaction">删除</button>
      <textarea placeholder="该按钮随机文案，每行一条" data-field="messages">${escapeHtml((item.messages || []).join('\n'))}</textarea>
    </article>
  `).join('');
}

function render() {
  renderStatus();
  renderSettings();
  renderManualActions();
  renderMaterialManager();
  renderActionTable();
  renderMessages();
  renderInteractions();
}

function patchSettings(patch) {
  config.settings = { ...config.settings, ...patch };
  renderSettings();
  debounceSave(async () => {
    config = await api.config.updateSettings(patch);
  });
}

function updateMessages() {
  config.messages.clickMessages = lines(els.clickMessages.value);
  config.messages.idleMessages = lines(els.idleMessages.value);
  debounceSave(async () => {
    config = await api.config.updateMessages({
      clickMessages: config.messages.clickMessages,
      idleMessages: config.messages.idleMessages
    });
  }, 420);
}

function saveActions() {
  debounceSave(async () => {
    config = await api.config.updateActions(config.actions);
  }, 260);
}

function saveInteractions() {
  debounceSave(async () => {
    config = await api.config.updateInteractions(config.settings.interactions);
  }, 260);
}

els.petScale.addEventListener('input', () => patchSettings({ petScale: Number(els.petScale.value) }));
els.walkSpeed.addEventListener('input', () => patchSettings({ walkSpeed: Number(els.walkSpeed.value) }));
els.autoBehaviorInterval.addEventListener('input', () => patchSettings({ autoBehaviorInterval: Number(els.autoBehaviorInterval.value) }));
els.idleMessageInterval.addEventListener('input', () => patchSettings({ idleMessageInterval: Number(els.idleMessageInterval.value) }));
els.autoBehaviorEnabled.addEventListener('change', () => patchSettings({ autoBehaviorEnabled: els.autoBehaviorEnabled.checked }));
els.idleMessageEnabled.addEventListener('change', () => patchSettings({ idleMessageEnabled: els.idleMessageEnabled.checked }));
els.alwaysOnTop.addEventListener('change', () => patchSettings({ alwaysOnTop: els.alwaysOnTop.checked }));

els.clickMessages.addEventListener('input', updateMessages);
els.idleMessages.addEventListener('input', updateMessages);

els.resumeAuto.addEventListener('click', () => api.actions.resumeAuto());
els.openAssets.addEventListener('click', () => api.assets.reveal());
els.openChat.addEventListener('click', () => api.pet.openChat());
els.startPomodoro.addEventListener('click', () => api.timer.startPomodoro(Number(els.focusMinutes.value) || 25));
els.stopTimer.addEventListener('click', () => api.timer.stop());
els.focusMinutes.addEventListener('input', () => {
  patchSettings({
    timer: {
      ...config.settings.timer,
      focusMinutes: Number(els.focusMinutes.value) || 25
    }
  });
});
els.timerDoneMessage.addEventListener('input', () => {
  patchSettings({
    timer: {
      ...config.settings.timer,
      completionMessage: els.timerDoneMessage.value
    }
  });
});
els.appWhitelist.addEventListener('input', () => {
  patchSettings({
    systemAccess: {
      ...config.settings.systemAccess,
      appWhitelist: lines(els.appWhitelist.value)
    }
  });
});
els.allowedPaths.addEventListener('input', () => {
  patchSettings({
    systemAccess: {
      ...config.settings.systemAccess,
      allowedPaths: lines(els.allowedPaths.value)
    }
  });
});
els.addAllowedPath.addEventListener('click', async () => {
  config = await api.system.addAllowedPath();
  renderSettings();
});
els.assistantModel.addEventListener('input', () => {
  patchSettings({
    assistant: {
      ...config.settings.assistant,
      model: els.assistantModel.value
    }
  });
});
els.toneMode.addEventListener('change', () => {
  patchSettings({
    assistant: {
      ...config.settings.assistant,
      toneMode: els.toneMode.value
    }
  });
});
els.awarenessEnabled.addEventListener('change', () => {
  patchSettings({
    awareness: {
      ...config.settings.awareness,
      enabled: els.awarenessEnabled.checked
    }
  });
});
els.studyAppDetectionEnabled.addEventListener('change', () => {
  patchSettings({
    awareness: {
      ...config.settings.awareness,
      studyAppDetectionEnabled: els.studyAppDetectionEnabled.checked
    }
  });
});
els.lowBatteryThreshold.addEventListener('input', () => {
  patchSettings({
    awareness: {
      ...config.settings.awareness,
      lowBatteryThreshold: Number(els.lowBatteryThreshold.value) || 20
    }
  });
});
els.bedtimeHour.addEventListener('input', () => {
  patchSettings({
    awareness: {
      ...config.settings.awareness,
      bedtimeHour: Number(els.bedtimeHour.value) || 23
    }
  });
});
els.studyApps.addEventListener('input', () => {
  patchSettings({
    awareness: {
      ...config.settings.awareness,
      studyApps: lines(els.studyApps.value)
    }
  });
});
els.studyModeEnabled.addEventListener('change', () => {
  patchSettings({
    studyMode: {
      ...config.settings.studyMode,
      enabled: els.studyModeEnabled.checked
    }
  });
});
els.studyModeSelect.addEventListener('change', () => {
  patchSettings({
    studyMode: {
      ...config.settings.studyMode,
      mode: els.studyModeSelect.value
    }
  });
});
els.studyCheckin.addEventListener('click', () => {
  const today = new Date().toISOString().slice(0, 10);
  const checkins = [
    ...(config.settings.studyMode?.checkins || []),
    {
      date: today,
      mode: els.studyModeSelect.value,
      progress: els.studyProgress.value.trim()
    }
  ].slice(-120);
  patchSettings({
    studyMode: {
      ...config.settings.studyMode,
      enabled: true,
      mode: els.studyModeSelect.value,
      checkins
    }
  });
  setSaveState('学习打卡已记录');
});
els.saveMood.addEventListener('click', () => {
  const today = new Date().toISOString().slice(0, 10);
  const item = {
    date: today,
    mood: els.moodToday.value,
    note: els.moodNote.value.trim(),
    createdAt: new Date().toISOString()
  };
  const moodLog = [
    ...(config.settings.emotion?.moodLog || []).filter((entry) => entry.date !== today),
    item
  ].slice(-120);
  patchSettings({
    emotion: {
      ...config.settings.emotion,
      moodToday: item.mood,
      moodNote: item.note,
      moodLog
    }
  });
  setSaveState('心情已记录');
});
els.encouragementEnabled.addEventListener('change', () => {
  patchSettings({
    emotion: {
      ...config.settings.emotion,
      encouragementEnabled: els.encouragementEnabled.checked
    }
  });
});
els.comfortEnabled.addEventListener('change', () => {
  patchSettings({
    emotion: {
      ...config.settings.emotion,
      comfortEnabled: els.comfortEnabled.checked
    }
  });
});
els.encouragementMessages.addEventListener('input', () => {
  patchSettings({
    emotion: {
      ...config.settings.emotion,
      encouragementMessages: lines(els.encouragementMessages.value)
    }
  });
});
els.comfortMessages.addEventListener('input', () => {
  patchSettings({
    emotion: {
      ...config.settings.emotion,
      comfortMessages: lines(els.comfortMessages.value)
    }
  });
});
els.newsEnabled.addEventListener('change', () => {
  patchSettings({
    news: {
      ...config.settings.news,
      enabled: els.newsEnabled.checked
    }
  });
});
els.newsCategories.addEventListener('input', () => {
  patchSettings({
    news: {
      ...config.settings.news,
      categories: lines(els.newsCategories.value)
    }
  });
});
els.dailyBrief.addEventListener('click', () => api.assistant.dailyBrief());
els.rescanAssets.addEventListener('click', async () => {
  assets = await api.assets.rescan();
  renderMaterialManager();
  renderActionTable();
  setSaveState('已扫描');
});

els.uploadMaterial.addEventListener('click', async () => {
  try {
    assets = await api.assets.chooseAndImportMaterial([selectedAction]);
    selectedMaterialId = assets.bindings?.[selectedAction] || selectedMaterialId;
    renderMaterialManager();
    renderActionTable();
    setSaveState('素材已上传');
  } catch (error) {
    setSaveState(error.message || '上传失败');
  }
});

els.assetActionList.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-action-name]');
  if (!button) {
    return;
  }
  selectedAction = button.dataset.actionName;
  selectedMaterialId = assets.bindings?.[selectedAction] || null;
  renderMaterialManager();
});

els.materialList.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-material-id]');
  if (!button) {
    return;
  }
  selectedMaterialId = button.dataset.materialId;
  renderMaterialManager();
});

els.bindMaterial.addEventListener('click', async () => {
  const material = selectedMaterial();
  if (!material) {
    return;
  }
  const checkedActions = Array.from(els.materialActionBindings.querySelectorAll('input:checked')).map((input) => input.value);
  const actionNames = checkedActions.length ? checkedActions : [selectedAction];
  assets = await api.assets.setMaterialActions(material.id, actionNames);
  selectedMaterialId = material.id;
  renderMaterialManager();
  renderActionTable();
  setSaveState('绑定已更新');
});

els.clearBinding.addEventListener('click', async () => {
  assets = await api.assets.clearActionBinding(selectedAction);
  selectedMaterialId = null;
  renderMaterialManager();
  renderActionTable();
  setSaveState('已恢复默认素材');
});

els.deleteMaterial.addEventListener('click', async () => {
  const material = selectedMaterial();
  if (!material || !window.confirm(`删除素材「${material.name}」？`)) {
    return;
  }
  assets = await api.assets.deleteMaterial(material.id);
  selectedMaterialId = null;
  renderMaterialManager();
  renderActionTable();
  setSaveState('素材已删除');
});

els.revealMaterial.addEventListener('click', () => {
  const material = selectedMaterial();
  if (material) {
    api.assets.revealMaterial(material.id);
  }
});

els.materialActionBindings.addEventListener('change', async () => {
  const material = selectedMaterial();
  if (!material) {
    return;
  }
  const actionNames = Array.from(els.materialActionBindings.querySelectorAll('input:checked')).map((input) => input.value);
  assets = await api.assets.setMaterialActions(material.id, actionNames);
  selectedMaterialId = material.id;
  renderMaterialManager();
  renderActionTable();
  setSaveState('绑定已同步');
});

for (const eventName of ['dragenter', 'dragover']) {
  els.dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    els.dropZone.classList.add('drag-over');
  });
}

for (const eventName of ['dragleave', 'drop']) {
  els.dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    els.dropZone.classList.remove('drag-over');
  });
}

els.dropZone.addEventListener('drop', async (event) => {
  const sourceFiles = Array.from(event.dataTransfer.files || [])
    .map((file) => file.path || api.files.pathForFile(file))
    .filter(Boolean);
  if (!sourceFiles.length) {
    setSaveState('没有读取到本地路径');
    return;
  }
  try {
    assets = await api.assets.importDroppedMaterial([selectedAction], sourceFiles);
    selectedMaterialId = assets.bindings?.[selectedAction] || selectedMaterialId;
    renderMaterialManager();
    renderActionTable();
    setSaveState('拖拽素材已导入');
  } catch (error) {
    setSaveState(error.message || '导入失败');
  }
});

els.manualActions.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-action="trigger"]');
  if (button) {
    api.actions.request(button.dataset.name, { source: 'panel' });
  }
});

els.actionTable.addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button) {
    return;
  }
  if (button.dataset.action === 'trigger') {
    api.actions.request(button.dataset.name, { source: 'panel' });
  }
  if (button.dataset.action === 'import') {
    selectedAction = button.dataset.name;
    assets = await api.assets.chooseAndImportMaterial([button.dataset.name]);
    selectedMaterialId = assets.bindings?.[selectedAction] || selectedMaterialId;
    renderMaterialManager();
    renderActionTable();
  }
});

els.actionTable.addEventListener('input', (event) => {
  const input = event.target.closest('[data-field]');
  const row = event.target.closest('.action-row[data-name]');
  if (!input || !row) {
    return;
  }
  const actionName = row.dataset.name;
  const field = input.dataset.field;
  let value = input.type === 'checkbox' ? input.checked : input.value;
  if (field === 'fps' || field === 'playCount') {
    value = Number(value);
  }
  config.actions[actionName] = {
    ...config.actions[actionName],
    [field]: value
  };
  saveActions();
});

els.addInteraction.addEventListener('click', () => {
  config.settings.interactions = [
    ...(config.settings.interactions || []),
    {
      id: `interaction-${Date.now()}`,
      name: '新互动',
      action: 'pounce',
      messages: ['元宝来啦！'],
      returnToAuto: true,
      allowWhenSleeping: true,
      autoOnly: false
    }
  ];
  renderInteractions();
  saveInteractions();
});

els.interactions.addEventListener('input', (event) => {
  const card = event.target.closest('.interaction-card');
  const input = event.target.closest('[data-field]');
  if (!card || !input) {
    return;
  }
  const index = Number(card.dataset.index);
  const field = input.dataset.field;
  let value = input.type === 'checkbox' ? input.checked : input.value;
  if (field === 'messages') {
    value = lines(input.value);
  }
  config.settings.interactions[index] = {
    ...config.settings.interactions[index],
    [field]: value
  };
  saveInteractions();
});

els.interactions.addEventListener('change', (event) => {
  const card = event.target.closest('.interaction-card');
  const input = event.target.closest('[data-field]');
  if (!card || !input) {
    return;
  }
  const index = Number(card.dataset.index);
  const field = input.dataset.field;
  const value = input.type === 'checkbox' ? input.checked : input.value;
  config.settings.interactions[index] = {
    ...config.settings.interactions[index],
    [field]: value
  };
  saveInteractions();
});

els.interactions.addEventListener('click', (event) => {
  const card = event.target.closest('.interaction-card');
  const button = event.target.closest('button[data-action]');
  if (!card || !button) {
    return;
  }
  const index = Number(card.dataset.index);
  if (button.dataset.action === 'delete-interaction') {
    config.settings.interactions.splice(index, 1);
    renderInteractions();
    saveInteractions();
  }
  if (button.dataset.action === 'test-interaction') {
    const item = config.settings.interactions[index];
    api.actions.request(item.action || 'pounce', { source: 'panel', returnToAuto: Boolean(item.returnToAuto) });
  }
});

api.onConfigUpdated((nextConfig) => {
  config = nextConfig;
  render();
});

api.onAssetsUpdated((nextAssets) => {
  assets = nextAssets;
  if (selectedMaterialId && !materialById(selectedMaterialId)) {
    selectedMaterialId = assets.bindings?.[selectedAction] || null;
  }
  renderMaterialManager();
  renderActionTable();
});

api.onStatusUpdated((nextStatus) => {
  status = nextStatus;
  renderStatus();
});

render();
