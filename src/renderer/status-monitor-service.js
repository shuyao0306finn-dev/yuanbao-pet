function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function minutesSince(value) {
  const time = Date.parse(value || '');
  return Number.isFinite(time) ? (Date.now() - time) / 60000 : Infinity;
}

export class StatusMonitorService {
  constructor({ api, loader, stateMachine, bubble }) {
    this.api = api;
    this.loader = loader;
    this.stateMachine = stateMachine;
    this.bubble = bubble;
    this.timer = null;
    this.lastFocusState = false;
  }

  start() {
    this.check();
    this.timer = setInterval(() => this.check(), 60000);
  }

  settings() {
    return this.loader.settings().awareness || {};
  }

  async patchAwareness(patch) {
    const settings = this.loader.settings();
    await this.api.config.updateSettings({
      awareness: {
        ...(settings.awareness || {}),
        ...patch
      }
    });
  }

  async suggestAction(actionName) {
    if (this.stateMachine.isAutoIdle() && !this.stateMachine.isSleeping()) {
      await this.stateMachine.requestAction(actionName, { source: 'status', returnToAuto: true });
    }
  }

  async check() {
    const awareness = this.settings();
    if (!awareness.enabled) {
      return;
    }
    let snapshot;
    try {
      snapshot = await this.api.status.getSnapshot();
    } catch (error) {
      return;
    }

    const battery = snapshot.battery || {};
    if (
      awareness.lowBatteryEnabled &&
      battery.source === 'battery' &&
      Number(battery.percent) <= Number(awareness.lowBatteryThreshold || 20) &&
      minutesSince(awareness.lastLowBatteryAlertAt) > 30
    ) {
      this.bubble.show('电脑快没电了，快去充电喵', 5200);
      await this.patchAwareness({ lastLowBatteryAlertAt: new Date().toISOString() });
      await this.suggestAction('act_cute');
    }

    if (
      awareness.bedtimeEnabled &&
      snapshot.afterBedtime &&
      awareness.lastBedtimeAlertDate !== todayKey()
    ) {
      this.bubble.show('已经很晚了，快去睡觉啦喵', 5200);
      await this.patchAwareness({ lastBedtimeAlertDate: todayKey() });
      await this.suggestAction('sit_idle');
    }

    const hasStudyApp = awareness.studyAppDetectionEnabled && (snapshot.runningStudyApps || []).length > 0;
    if (hasStudyApp !== Boolean(awareness.focusModeActive)) {
      await this.patchAwareness({ focusModeActive: hasStudyApp });
    }
    if (hasStudyApp && !this.lastFocusState) {
      this.bubble.show('检测到学习软件，元宝进入安静陪伴模式。', 4200);
      await this.suggestAction('sit_idle');
    }
    this.lastFocusState = hasStudyApp;
  }
}
