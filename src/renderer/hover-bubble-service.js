const HOVER_ITEMS = [
  { id: 'teaser', label: '逗猫棒', icon: '棒' },
  { id: 'pounce', label: '扑玩具', icon: '扑' },
  { id: 'pomodoro', label: '番茄钟', icon: '钟' },
  { id: 'news', label: '今日新闻', icon: '闻' },
  { id: 'study_mode', label: '学习监督', icon: '学' }
];

const STUDY_LABELS = {
  cet6: '六级模式',
  ielts: '雅思模式',
  postgrad: '保研模式',
  portfolio: '作品集模式'
};

export class HoverBubbleService {
  constructor({ api, loader, stateMachine, bubble, petSurface, hoverRoot, panelRoot, isPetHit, setPetHovering }) {
    this.api = api;
    this.loader = loader;
    this.stateMachine = stateMachine;
    this.bubble = bubble;
    this.petSurface = petSurface;
    this.hoverRoot = hoverRoot;
    this.panelRoot = panelRoot;
    this.isPetHit = isPetHit;
    this.setPetHovering = setPetHovering;
    this.hideTimer = null;
  }

  init() {
    this.renderBubbles();
    this.petSurface.addEventListener('pointermove', (event) => {
      if (this.isPetHit(event)) {
        this.show();
      } else {
        this.hideSoon();
      }
    });
    this.petSurface.addEventListener('mouseleave', () => this.hideSoon());
    this.hoverRoot.addEventListener('mouseenter', () => {
      this.show();
      this.setPetHovering(true);
    });
    this.hoverRoot.addEventListener('mouseleave', () => {
      this.setPetHovering(false);
      this.hideSoon();
    });
    this.hoverRoot.addEventListener('click', (event) => this.handleBubbleClick(event));
    this.panelRoot.addEventListener('click', (event) => this.handlePanelClick(event));
    this.panelRoot.addEventListener('input', (event) => this.handlePanelInput(event));
  }

  renderBubbles() {
    this.hoverRoot.innerHTML = HOVER_ITEMS.map((item) => `
      <button class="hover-bubble-button" type="button" data-hover-action="${item.id}" title="${item.label}" aria-label="${item.label}">
        ${item.icon}
      </button>
    `).join('');
  }

  show() {
    clearTimeout(this.hideTimer);
    this.hoverRoot.classList.add('show');
  }

  hideSoon() {
    clearTimeout(this.hideTimer);
    this.hideTimer = setTimeout(() => {
      this.hoverRoot.classList.remove('show');
    }, 220);
  }

  closePanel() {
    this.panelRoot.classList.add('hidden');
    this.panelRoot.innerHTML = '';
  }

  async handleBubbleClick(event) {
    const button = event.target.closest('button[data-hover-action]');
    if (!button) {
      return;
    }
    if (!this.hoverRoot.classList.contains('show')) {
      return;
    }
    event.stopPropagation();
    const action = button.dataset.hoverAction;
    if (action === 'teaser' || action === 'pounce') {
      this.bubble.show(action === 'teaser' ? '陪我玩逗猫棒喵！' : '元宝扑过去啦！');
      await this.stateMachine.requestAction(action, { source: 'hover', returnToAuto: true });
      return;
    }
    if (action === 'pomodoro') {
      this.renderPomodoroPanel();
    }
    if (action === 'news') {
      this.renderNewsPanel();
    }
    if (action === 'study_mode') {
      this.renderStudyPanel();
    }
  }

  renderPomodoroPanel() {
    const minutes = Number(this.loader.settings().timer?.focusMinutes || 25);
    this.panelRoot.classList.remove('hidden');
    this.panelRoot.innerHTML = `
      <h3>设置番茄钟</h3>
      <p>开始后元宝会安静陪你专注。</p>
      <input id="hoverPomodoroMinutes" type="number" min="1" max="180" value="${minutes}">
      <div class="button-row">
        <button class="primary" type="button" data-panel-action="start-pomodoro">开始</button>
        <button type="button" data-panel-action="close">关闭</button>
      </div>
    `;
  }

  renderNewsPanel(text = '') {
    this.panelRoot.classList.remove('hidden');
    this.panelRoot.innerHTML = `
      <h3>今日新闻</h3>
      <p>${text || '点击推送后，元宝会把今日摘要显示成气泡。'}</p>
      <div class="button-row">
        <button class="primary" type="button" data-panel-action="push-news">推送新闻</button>
        <button type="button" data-panel-action="close">关闭</button>
      </div>
    `;
  }

  renderStudyPanel() {
    const study = this.loader.settings().studyMode || {};
    this.panelRoot.classList.remove('hidden');
    this.panelRoot.innerHTML = `
      <h3>学习监督模式</h3>
      <p>选择一个模式，元宝每天提醒你推进任务。</p>
      <select id="hoverStudyMode">
        ${Object.entries(STUDY_LABELS).map(([value, label]) => `<option value="${value}" ${study.mode === value ? 'selected' : ''}>${label}</option>`).join('')}
      </select>
      <div class="button-row">
        <button class="primary" type="button" data-panel-action="save-study">开启</button>
        <button type="button" data-panel-action="close">关闭</button>
      </div>
    `;
  }

  handlePanelInput() {}

  async handlePanelClick(event) {
    const button = event.target.closest('button[data-panel-action]');
    if (!button) {
      return;
    }
    const action = button.dataset.panelAction;
    if (action === 'close') {
      this.closePanel();
      return;
    }
    if (action === 'start-pomodoro') {
      const minutes = Number(document.getElementById('hoverPomodoroMinutes')?.value || 25);
      await this.api.timer.startPomodoro(minutes);
      this.bubble.show(`番茄钟开始：${minutes} 分钟。`);
      this.closePanel();
      return;
    }
    if (action === 'push-news') {
      this.renderNewsPanel('元宝正在整理新闻...');
      try {
        const result = await this.api.assistant.dailyBrief();
        this.renderNewsPanel((result.text || '').slice(0, 120));
      } catch (error) {
        this.renderNewsPanel(`新闻推送失败：${error.message || error}`);
      }
      return;
    }
    if (action === 'save-study') {
      const mode = document.getElementById('hoverStudyMode')?.value || 'cet6';
      const settings = this.loader.settings();
      await this.api.config.updateSettings({
        studyMode: {
          ...(settings.studyMode || {}),
          enabled: true,
          mode
        }
      });
      this.bubble.show(`${STUDY_LABELS[mode]}已开启，元宝监督你。`);
      await this.stateMachine.requestAction('act_cute', { source: 'study', returnToAuto: true });
      this.closePanel();
    }
  }
}
