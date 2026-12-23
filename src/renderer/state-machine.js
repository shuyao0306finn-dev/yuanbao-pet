const STATIC_ACTIONS = ['sit_idle', 'scratch', 'act_cute', 'sleep'];
const DYNAMIC_ACTIONS = ['teaser', 'walk_right', 'walk_left', 'lick_face', 'stretch', 'pounce'];

function randomItem(items, fallback = '') {
  if (!Array.isArray(items) || !items.length) {
    return fallback;
  }
  return items[Math.floor(Math.random() * items.length)];
}

function randomHoldMs(minSeconds = 10, maxSeconds = 18) {
  return Math.round((minSeconds + Math.random() * (maxSeconds - minSeconds)) * 1000);
}

export class PetStateMachine {
  constructor({ api, loader, player, bubble }) {
    this.api = api;
    this.loader = loader;
    this.player = player;
    this.bubble = bubble;
    this.currentAction = 'sit_idle';
    this.sleeping = false;
    this.transitionLock = false;
    this.queuedRequest = null;
    this.manualPaused = false;
    this.autoTimer = null;
    this.idleTimer = null;
    this.lastInteractionAt = Date.now();
  }

  init() {
    this.startLoop('sit_idle');
    this.scheduleAuto(900);
    this.scheduleIdleMessages();
    this.publishStatus();
  }

  onConfigUpdated() {
    this.scheduleIdleMessages();
    if (this.canAutoRun() && !this.autoTimer && !this.transitionLock) {
      this.scheduleAuto(500);
    }
    if (!this.canAutoRun()) {
      this.clearAutoTimer();
    }
    this.publishStatus();
  }

  settings() {
    return this.loader.settings();
  }

  isSleeping() {
    return this.sleeping;
  }

  isAutoIdle() {
    return !this.transitionLock && ['sit_idle', 'sleep'].includes(this.currentAction);
  }

  canAutoRun() {
    return Boolean(this.settings().autoBehaviorEnabled) && !this.manualPaused;
  }

  publishStatus() {
    this.api.pet.sendStatus({
      currentAction: this.currentAction,
      sleeping: this.sleeping,
      transitionLock: this.transitionLock,
      autoBehaviorEnabled: Boolean(this.settings().autoBehaviorEnabled),
      manualPaused: this.manualPaused,
      updatedAt: new Date().toISOString()
    });
  }

  showRandomClickMessage() {
    this.lastInteractionAt = Date.now();
    const messages = this.loader.messages().clickMessages || [];
    this.bubble.show(randomItem(messages, '喵？'));
  }

  showCustomMessage(messages) {
    this.lastInteractionAt = Date.now();
    this.bubble.show(randomItem(messages, '元宝来啦！'));
  }

  async clickInteract() {
    this.showRandomClickMessage();
    await this.requestAction('pounce', { source: 'click', returnToAuto: true });
  }

  async requestAction(actionName, options = {}) {
    const safeAction = this.loader.actionConfig(actionName) ? actionName : 'sit_idle';
    const source = options.source || 'auto';
    const returnToAuto = Boolean(options.returnToAuto);

    if ((source === 'menu' || source === 'panel') && !returnToAuto) {
      this.manualPaused = true;
    }

    if (this.transitionLock) {
      this.queuedRequest = { actionName: safeAction, options: { ...options, source, returnToAuto } };
      this.publishStatus();
      return;
    }

    this.clearAutoTimer();
    this.transitionLock = true;
    this.publishStatus();

    try {
      await this.runAction(safeAction, { ...options, source, returnToAuto });
    } finally {
      this.transitionLock = false;
      this.publishStatus();
    }

    if (this.queuedRequest) {
      const queued = this.queuedRequest;
      this.queuedRequest = null;
      await this.requestAction(queued.actionName, queued.options);
    }
  }

  async runAction(actionName, options = {}) {
    const source = options.source || 'auto';

    if (actionName === 'sleep') {
      await this.enterSleep(source);
      return;
    }

    if (this.sleeping) {
      await this.playFinite('wake_up');
      this.sleeping = false;
    }

    const config = this.loader.actionConfig(actionName);
    if (config.loop) {
      this.startLoop(actionName);
      if (source === 'auto' && this.canAutoRun()) {
        this.scheduleAuto(this.holdFor(actionName));
      }
      return;
    }

    const result = await this.playFinite(actionName);
    if (result && result.stopped) {
      return;
    }

    const nextAction = config.nextAction;
    if (nextAction === 'sleep') {
      await this.enterSleep(source);
    } else if (nextAction && nextAction !== actionName) {
      this.startLoop(nextAction);
    } else if (actionName !== 'sit_idle') {
      this.startLoop('sit_idle');
    }

    if ((source === 'auto' || options.returnToAuto) && this.canAutoRun()) {
      this.scheduleAuto(700);
    }
  }

  async enterSleep(source = 'auto') {
    if (!this.sleeping) {
      await this.playFinite('sit_down');
      this.sleeping = true;
    }
    this.startLoop('sleep');
    if (source === 'auto' && this.canAutoRun()) {
      this.scheduleAuto(this.holdFor('sleep'));
    }
  }

  holdFor(actionName) {
    const config = this.loader.actionConfig(actionName);
    const minDuration = Math.max(10, Number(config.minDuration) || 10);
    const maxDuration = Math.max(minDuration, 18);
    return randomHoldMs(minDuration, maxDuration);
  }

  playFinite(actionName) {
    const config = { ...this.loader.actionConfig(actionName), loop: false };
    const media = this.loader.media(actionName);
    this.currentAction = actionName;
    this.publishStatus();
    return this.player.play(actionName, media, config, {
      onFrame: (frameInfo) => this.handleFrameMovement(frameInfo)
    });
  }

  startLoop(actionName) {
    const config = { ...this.loader.actionConfig(actionName), loop: true };
    const media = this.loader.media(actionName);
    this.currentAction = actionName;
    this.player.play(actionName, media, config, {
      onFrame: (frameInfo) => this.handleFrameMovement(frameInfo)
    });
    this.publishStatus();
  }

  handleFrameMovement({ actionName }) {
    const settings = this.settings();
    if (actionName === 'walk_right') {
      this.api.pet.moveBy({ x: this.walkDelta(arguments[0]), y: 0 });
    }
    if (actionName === 'walk_left') {
      this.api.pet.moveBy({ x: -this.walkDelta(arguments[0]), y: 0 });
    }
  }

  walkDelta(frameInfo) {
    const speed = Number(this.settings().walkSpeed) || 4;
    if (frameInfo && (frameInfo.isVideo || frameInfo.isGif)) {
      return speed * 10 * (frameInfo.deltaSeconds || 1 / 60);
    }
    return speed;
  }

  resumeAuto() {
    this.manualPaused = false;
    if (!this.settings().autoBehaviorEnabled) {
      this.api.config.updateSettings({ autoBehaviorEnabled: true });
    }
    this.scheduleAuto(400);
    this.publishStatus();
  }

  clearAutoTimer() {
    clearTimeout(this.autoTimer);
    this.autoTimer = null;
  }

  scheduleAuto(delayMs) {
    this.clearAutoTimer();
    if (!this.canAutoRun()) {
      return;
    }
    const interval = Math.max(5, Number(this.settings().autoBehaviorInterval) || 12) * 1000;
    const delay = typeof delayMs === 'number' ? delayMs : interval;
    this.autoTimer = setTimeout(() => {
      this.requestAction(this.pickAutoAction(), { source: 'auto', returnToAuto: true });
    }, delay);
  }

  pickAutoAction() {
    const actions = this.loader.config.actions || {};
    const staticActions = STATIC_ACTIONS.filter((name) => actions[name] && actions[name].allowAuto);
    const dynamicActions = DYNAMIC_ACTIONS.filter((name) => actions[name] && actions[name].allowAuto);
    const useStatic = Math.random() < 0.5;
    const pool = useStatic ? staticActions : dynamicActions;
    return randomItem(pool.length ? pool : staticActions.concat(dynamicActions), 'sit_idle');
  }

  scheduleIdleMessages() {
    clearInterval(this.idleTimer);
    if (!this.settings().idleMessageEnabled) {
      return;
    }

    this.idleTimer = setInterval(() => {
      const focusMode = Boolean(this.settings().awareness && this.settings().awareness.focusModeActive);
      const baseInterval = Math.max(15, Number(this.settings().idleMessageInterval) || 45);
      const interval = (focusMode ? Math.max(baseInterval * 3, 300) : baseInterval) * 1000;
      if (Date.now() - this.lastInteractionAt < interval) {
        return;
      }
      if (focusMode && Math.random() < 0.75) {
        return;
      }
      this.lastInteractionAt = Date.now();
      const messages = this.loader.messages().idleMessages || [];
      this.bubble.show(randomItem(messages, '喵呜。'), 3000);
    }, 5000);
  }
}
