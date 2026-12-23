function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function randomItem(items, fallback) {
  if (!Array.isArray(items) || !items.length) {
    return fallback;
  }
  return items[Math.floor(Math.random() * items.length)];
}

function isLowMood(mood) {
  return ['sad', 'tired', 'stressed'].includes(String(mood || ''));
}

export class EmotionService {
  constructor({ api, loader, stateMachine, bubble }) {
    this.api = api;
    this.loader = loader;
    this.stateMachine = stateMachine;
    this.bubble = bubble;
    this.timer = null;
    this.lowMoodComfortShown = false;
  }

  start() {
    this.check();
    this.timer = setInterval(() => this.check(), 5 * 60 * 1000);
  }

  async patchEmotion(patch) {
    const settings = this.loader.settings();
    await this.api.config.updateSettings({
      emotion: {
        ...(settings.emotion || {}),
        ...patch
      }
    });
  }

  async suggestCute() {
    if (this.stateMachine.isAutoIdle() && !this.stateMachine.isSleeping()) {
      await this.stateMachine.requestAction('act_cute', { source: 'emotion', returnToAuto: true });
    }
  }

  async check() {
    const emotion = this.loader.settings().emotion || {};
    if (emotion.encouragementEnabled && emotion.lastEncouragementDate !== todayKey()) {
      this.bubble.show(randomItem(emotion.encouragementMessages, '今天也要开心喵。'), 5200);
      await this.patchEmotion({ lastEncouragementDate: todayKey() });
      await this.suggestCute();
      return;
    }

    if (emotion.comfortEnabled && isLowMood(emotion.moodToday) && !this.lowMoodComfortShown) {
      this.lowMoodComfortShown = true;
      this.bubble.show(randomItem(emotion.comfortMessages, '元宝陪着你，慢慢来。'), 5600);
      await this.suggestCute();
      return;
    }

    const idleMinutes = (Date.now() - this.stateMachine.lastInteractionAt) / 60000;
    if (emotion.comfortEnabled && idleMinutes > 90 && Math.random() < 0.35) {
      this.bubble.show(randomItem(emotion.comfortMessages, '要不要休息一下？元宝在这里。'), 5200);
    }
  }
}
