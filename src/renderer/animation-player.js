export class AnimationPlayer {
  constructor({ imageElement, videoElement, canvasElement, fallbackElement }) {
    this.imageElement = imageElement;
    this.videoElement = videoElement;
    this.canvasElement = canvasElement;
    this.canvasContext = canvasElement.getContext('2d', { willReadFrequently: true });
    this.fallbackElement = fallbackElement || null;
    this.timer = null;
    this.movementTimer = null;
    this.canvasTimer = null;
    this.resolveCurrent = null;
    this.currentAction = 'sit_idle';
    this.currentFrameIndex = 0;
    this.stopped = false;
  }

  hideFallback() {
    if (this.fallbackElement) {
      this.fallbackElement.classList.remove('show');
    }
  }

  stop() {
    clearTimeout(this.timer);
    clearInterval(this.movementTimer);
    cancelAnimationFrame(this.canvasTimer);
    this.timer = null;
    this.movementTimer = null;
    this.canvasTimer = null;
    this.stopped = true;
    this.videoElement.pause();
    if (this.resolveCurrent) {
      this.resolveCurrent({ stopped: true, actionName: this.currentAction });
      this.resolveCurrent = null;
    }
  }

  setFrame(src) {
    this.videoElement.classList.add('missing');
    this.canvasElement.classList.add('missing');
    if (!src) {
      this.imageElement.classList.add('missing');
      this.hideFallback();
      return;
    }
    this.hideFallback();
    this.imageElement.classList.remove('missing');
    if (this.imageElement.src !== src) {
      this.imageElement.src = src;
    }
  }

  play(actionName, media, config = {}, options = {}) {
    this.stop();
    this.currentAction = actionName;
    this.currentFrameIndex = 0;
    this.stopped = false;

    const normalizedMedia = Array.isArray(media)
      ? { video: null, gif: null, frames: media }
      : { video: media && media.video, gif: media && media.gif, frames: (media && media.frames) || [] };

    if (normalizedMedia.video) {
      return this.playVideo(actionName, normalizedMedia.video, normalizedMedia.frames, config, options);
    }
    if (normalizedMedia.gif) {
      return this.playGif(actionName, normalizedMedia.gif, config, options);
    }

    return this.playFrames(actionName, normalizedMedia.frames, config, options);
  }

  playGif(actionName, gifUrl, config = {}, options = {}) {
    this.videoElement.classList.add('missing');
    this.canvasElement.classList.add('missing');
    this.videoElement.pause();
    this.hideFallback();
    this.imageElement.classList.remove('missing');
    if (this.imageElement.src !== gifUrl) {
      this.imageElement.src = gifUrl;
    }

    const playCount = Math.max(1, Math.round(Number(config.playCount) || 1));
    const holdMs = Number(options.holdMs) || 0;
    const fallbackDuration = Math.max(1600, (Number(config.minDuration) || 0) * 1000 || playCount * 2400);
    const duration = holdMs || fallbackDuration;
    let lastMovementAt = performance.now();

    return new Promise((resolve) => {
      this.resolveCurrent = resolve;

      const finish = () => {
        clearTimeout(this.timer);
        clearInterval(this.movementTimer);
        this.timer = null;
        this.movementTimer = null;
        this.resolveCurrent = null;
        resolve({ stopped: false, actionName });
      };

      this.movementTimer = setInterval(() => {
        if (this.stopped) {
          return;
        }
        const now = performance.now();
        const deltaSeconds = Math.max(0.001, (now - lastMovementAt) / 1000);
        lastMovementAt = now;
        this.currentFrameIndex += 1;
        if (typeof options.onFrame === 'function') {
          options.onFrame({
            actionName,
            frameIndex: this.currentFrameIndex,
            frameCount: Math.max(1, Math.round(duration / 1000 * (Number(config.fps) || 8))),
            loopsCompleted: 0,
            deltaSeconds,
            isGif: true
          });
        }
      }, 1000 / 60);

      if (!config.loop || holdMs > 0) {
        this.timer = setTimeout(finish, duration);
      }
    });
  }

  playFrames(actionName, frames, config = {}, options = {}) {
    this.videoElement.classList.add('missing');
    this.canvasElement.classList.add('missing');
    this.videoElement.pause();

    const fps = Math.max(1, Number(config.fps) || 8);
    const interval = 1000 / fps;
    const playCount = Math.max(1, Math.round(Number(config.playCount) || 1));
    const loop = Boolean(config.loop);
    const holdMs = Number(options.holdMs) || 0;
    const list = Array.isArray(frames) ? frames : [];
    const startedAt = Date.now();
    let loopsCompleted = 0;

    if (!list.length) {
      this.setFrame('');
    } else {
      this.setFrame(list[0]);
    }

    return new Promise((resolve) => {
      this.resolveCurrent = resolve;

      const tick = () => {
        if (this.stopped) {
          return;
        }

        if (list.length) {
          this.currentFrameIndex = (this.currentFrameIndex + 1) % list.length;
          if (this.currentFrameIndex === 0) {
            loopsCompleted += 1;
          }
          this.setFrame(list[this.currentFrameIndex]);
        } else {
          loopsCompleted += 1;
        }

        if (typeof options.onFrame === 'function') {
          options.onFrame({
            actionName,
            frameIndex: this.currentFrameIndex,
            frameCount: Math.max(1, list.length),
            loopsCompleted
          });
        }

        const heldLongEnough = holdMs > 0 && Date.now() - startedAt >= holdMs;
        const finiteDone = !loop && loopsCompleted >= playCount;
        const loopHoldDone = loop && heldLongEnough && this.currentFrameIndex === 0;

        if (finiteDone || loopHoldDone) {
          clearTimeout(this.timer);
          this.timer = null;
          this.resolveCurrent = null;
          resolve({ stopped: false, actionName });
          return;
        }

        this.timer = setTimeout(tick, interval);
      };

      this.timer = setTimeout(tick, interval);
    });
  }

  playVideo(actionName, videoUrl, fallbackFrames = [], config = {}, options = {}) {
    this.imageElement.classList.add('missing');
    this.hideFallback();
    this.videoElement.classList.remove('missing');
    this.canvasElement.classList.remove('missing');
    this.videoElement.src = videoUrl;
    this.videoElement.loop = Boolean(config.loop);
    this.videoElement.muted = true;
    this.videoElement.currentTime = 0;

    const fps = Math.max(1, Number(config.fps) || 8);
    const playCount = Math.max(1, Math.round(Number(config.playCount) || 1));
    const holdMs = Number(options.holdMs) || 0;
    let loopsCompleted = 0;
    let lastMovementAt = performance.now();

    return new Promise((resolve) => {
      this.resolveCurrent = resolve;

      const finish = (payload = {}) => {
        clearTimeout(this.timer);
        clearInterval(this.movementTimer);
        cancelAnimationFrame(this.canvasTimer);
        this.timer = null;
        this.movementTimer = null;
        this.canvasTimer = null;
        this.videoElement.onended = null;
        this.videoElement.onerror = null;
        this.resolveCurrent = null;
        resolve({ stopped: false, actionName, ...payload });
      };

      const fallbackToFrames = () => {
        clearTimeout(this.timer);
        clearInterval(this.movementTimer);
        cancelAnimationFrame(this.canvasTimer);
        this.timer = null;
        this.movementTimer = null;
        this.canvasTimer = null;
        this.videoElement.onerror = null;
        this.videoElement.onended = null;
        this.videoElement.pause();
        this.videoElement.classList.add('missing');
        this.canvasElement.classList.add('missing');
        this.resolveCurrent = null;
        this.playFrames(actionName, fallbackFrames, config, options).then(resolve);
      };

      const renderCanvas = () => {
        if (this.stopped || this.videoElement.paused || this.videoElement.ended) {
          return;
        }
        this.drawVideoWithBlackBackgroundRemoved();
        this.canvasTimer = requestAnimationFrame(renderCanvas);
      };

      this.videoElement.onloadeddata = () => {
        this.drawVideoWithBlackBackgroundRemoved();
        cancelAnimationFrame(this.canvasTimer);
        this.canvasTimer = requestAnimationFrame(renderCanvas);
      };

      this.movementTimer = setInterval(() => {
        if (this.stopped) {
          return;
        }
        const now = performance.now();
        const deltaSeconds = Math.max(0.001, (now - lastMovementAt) / 1000);
        lastMovementAt = now;
        this.currentFrameIndex += 1;
        if (typeof options.onFrame === 'function') {
          options.onFrame({
            actionName,
            frameIndex: this.currentFrameIndex,
            frameCount: Math.max(1, Math.round((this.videoElement.duration || 1) * fps)),
            loopsCompleted,
            deltaSeconds,
            isVideo: true
          });
        }
      }, 1000 / 60);

      if (config.loop && holdMs > 0) {
        this.timer = setTimeout(() => finish({ held: true }), holdMs);
      }

      this.videoElement.onended = () => {
        loopsCompleted += 1;
        if (config.loop) {
          return;
        }
        if (loopsCompleted < playCount) {
          this.videoElement.currentTime = 0;
          this.videoElement.play().catch(() => finish({ playFailed: true }));
          return;
        }
        finish();
      };

      this.videoElement.onerror = () => fallbackToFrames();

      this.videoElement.play().catch(() => {
        fallbackToFrames();
      });
    });
  }

  drawVideoWithBlackBackgroundRemoved() {
    const canvas = this.canvasElement;
    const ctx = this.canvasContext;
    const sourceWidth = this.videoElement.videoWidth || 512;
    const sourceHeight = this.videoElement.videoHeight || 512;
    const targetSize = 512;
    if (canvas.width !== targetSize || canvas.height !== targetSize) {
      canvas.width = targetSize;
      canvas.height = targetSize;
    }

    ctx.clearRect(0, 0, targetSize, targetSize);

    const scale = Math.min(targetSize / sourceWidth, targetSize / sourceHeight);
    const width = Math.round(sourceWidth * scale);
    const height = Math.round(sourceHeight * scale);
    const x = Math.round((targetSize - width) / 2);
    const y = Math.round(targetSize - height);
    ctx.drawImage(this.videoElement, x, y, width, height);

    const image = ctx.getImageData(0, 0, targetSize, targetSize);
    this.clearConnectedBlackBackground(image.data, targetSize, targetSize);
    ctx.putImageData(image, 0, 0);
  }

  clearConnectedBlackBackground(data, width, height) {
    const total = width * height;
    const seen = new Uint8Array(total);
    const queue = [];
    let head = 0;

    const metrics = (index) => {
      const offset = index * 4;
      const r = data[offset];
      const g = data[offset + 1];
      const b = data[offset + 2];
      return {
        offset,
        r,
        g,
        b,
        a: data[offset + 3],
        max: Math.max(r, g, b),
        min: Math.min(r, g, b)
      };
    };

    const isBackground = (index) => {
      const { a, max, min } = metrics(index);
      if (a === 0) {
        return true;
      }
      return max <= 58 && max - min <= 30;
    };

    const push = (index) => {
      if (index < 0 || index >= total || seen[index] || !isBackground(index)) {
        return;
      }
      seen[index] = 1;
      queue.push(index);
    };

    for (let x = 0; x < width; x += 1) {
      push(x);
      push((height - 1) * width + x);
    }
    for (let y = 0; y < height; y += 1) {
      push(y * width);
      push(y * width + width - 1);
    }

    while (head < queue.length) {
      const index = queue[head];
      head += 1;
      const x = index % width;
      const y = Math.floor(index / width);
      if (x > 0) push(index - 1);
      if (x < width - 1) push(index + 1);
      if (y > 0) push(index - width);
      if (y < height - 1) push(index + width);
    }

    for (let index = 0; index < total; index += 1) {
      if (seen[index]) {
        const offset = index * 4;
        data[offset + 3] = 0;
      }
    }

    this.featherBlackEdge(data, seen, width, height, metrics);
  }

  featherBlackEdge(data, backgroundMask, width, height, metrics) {
    const total = width * height;
    const alphaUpdates = [];

    const hasTransparentNeighbor = (index) => {
      const x = index % width;
      const y = Math.floor(index / width);
      for (let dy = -2; dy <= 2; dy += 1) {
        for (let dx = -2; dx <= 2; dx += 1) {
          if (dx === 0 && dy === 0) {
            continue;
          }
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || nx >= width || ny < 0 || ny >= height) {
            continue;
          }
          const neighbor = ny * width + nx;
          if (backgroundMask[neighbor] || data[neighbor * 4 + 3] === 0) {
            return true;
          }
        }
      }
      return false;
    };

    for (let index = 0; index < total; index += 1) {
      if (backgroundMask[index]) {
        continue;
      }
      const { offset, a, max, min } = metrics(index);
      if (!a || !hasTransparentNeighbor(index)) {
        continue;
      }

      const neutralDark = max <= 100 && max - min <= 42;
      if (!neutralDark) {
        continue;
      }

      const keepRatio = Math.max(0, Math.min(1, (max - 22) / 78));
      const nextAlpha = Math.round(a * keepRatio);
      if (nextAlpha < a) {
        alphaUpdates.push([offset, nextAlpha]);
      }
    }

    for (const [offset, alpha] of alphaUpdates) {
      data[offset + 3] = alpha;
    }
  }
}
