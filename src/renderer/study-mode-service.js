const MODE_MESSAGES = {
  cet6: [
    '六级模式：今天记一组单词，再做一段听力喵。',
    '六级打卡提醒：阅读练习做一点，元宝陪你稳稳推进。'
  ],
  ielts: [
    '雅思模式：今天准备一个口语话题，再积累一句表达。',
    '写作计时可以开始啦，元宝在旁边安静陪你。'
  ],
  postgrad: [
    '保研模式：今天检查一下 GPA、竞赛、科研或作品集进度。',
    '本周复盘别忘啦，把做过的事情记下来。'
  ],
  portfolio: [
    '作品集模式：今天推进一个小模块，整理一个案例。',
    '作品集慢慢打磨，元宝提醒你记录项目进度。'
  ]
};

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function randomItem(items) {
  return items[Math.floor(Math.random() * items.length)];
}

export class StudyModeService {
  constructor({ api, loader, stateMachine, bubble }) {
    this.api = api;
    this.loader = loader;
    this.stateMachine = stateMachine;
    this.bubble = bubble;
    this.timer = null;
  }

  start() {
    this.check();
    this.timer = setInterval(() => this.check(), 10 * 60 * 1000);
  }

  async patchStudyMode(patch) {
    const settings = this.loader.settings();
    await this.api.config.updateSettings({
      studyMode: {
        ...(settings.studyMode || {}),
        ...patch
      }
    });
  }

  async check() {
    const study = this.loader.settings().studyMode || {};
    if (!study.enabled || study.lastReminderDate === todayKey()) {
      return;
    }
    const pool = MODE_MESSAGES[study.mode] || MODE_MESSAGES.cet6;
    this.bubble.show(randomItem(pool), 6200);
    await this.patchStudyMode({ lastReminderDate: todayKey() });
    if (this.stateMachine.isAutoIdle() && !this.stateMachine.isSleeping()) {
      await this.stateMachine.requestAction('act_cute', { source: 'study', returnToAuto: true });
    }
  }
}
