export class AssetLoader {
  constructor(api) {
    this.api = api;
    this.config = null;
    this.assets = null;
  }

  async init() {
    const [config, assets] = await Promise.all([
      this.api.config.getAll(),
      this.api.assets.list()
    ]);
    this.config = config;
    this.assets = assets;
    return this;
  }

  updateConfig(config) {
    this.config = config;
  }

  updateAssets(assets) {
    this.assets = assets;
  }

  frames(actionName) {
    return this.media(actionName).frames;
  }

  media(actionName) {
    const media = (this.assets && this.assets.actions && this.assets.actions[actionName]) || {};
    if (Array.isArray(media)) {
      return { video: null, gif: null, frames: media };
    }
    return {
      video: media.video || null,
      gif: media.gif || null,
      frames: Array.isArray(media.frames) ? media.frames : []
    };
  }

  actionConfig(actionName) {
    return (this.config && this.config.actions && this.config.actions[actionName]) || {
      fps: 8,
      loop: false,
      playCount: 1,
      nextAction: 'sit_idle',
      category: 'dynamic',
      allowAuto: false,
      minDuration: 0
    };
  }

  settings() {
    return (this.config && this.config.settings) || {};
  }

  messages() {
    return (this.config && this.config.messages) || {};
  }
}
