import { AnimationPlayer } from './animation-player.js';
import { AssetLoader } from './asset-loader.js';
import { Bubble } from './bubble.js';
import { EmotionService } from './emotion-service.js';
import { HoverBubbleService } from './hover-bubble-service.js';
import { PetStateMachine } from './state-machine.js';
import { StatusMonitorService } from './status-monitor-service.js';
import { StudyModeService } from './study-mode-service.js';

const api = window.yuanbao;
const stage = document.getElementById('stage');
const speech = document.getElementById('speech');
const petSurface = document.getElementById('petSurface');
const petVideo = document.getElementById('petVideo');
const petCanvas = document.getElementById('petCanvas');
const petFrame = document.getElementById('petFrame');
const interactionBar = document.getElementById('interactionBar');
const hoverBubbles = document.getElementById('hoverBubbles');
const featurePanel = document.getElementById('featurePanel');

const loader = await new AssetLoader(api).init();
const player = new AnimationPlayer({
  imageElement: petFrame,
  videoElement: petVideo,
  canvasElement: petCanvas
});
const bubble = new Bubble(speech);
const stateMachine = new PetStateMachine({ api, loader, player, bubble });
const hoverBubbleService = new HoverBubbleService({
  api,
  loader,
  stateMachine,
  bubble,
  petSurface,
  hoverRoot: hoverBubbles,
  panelRoot: featurePanel,
  isPetHit: (event) => isInsidePetHitArea(event),
  setPetHovering: (hovering) => setPetHovering(hovering)
});
const statusMonitorService = new StatusMonitorService({ api, loader, stateMachine, bubble });
const studyModeService = new StudyModeService({ api, loader, stateMachine, bubble });
const emotionService = new EmotionService({ api, loader, stateMachine, bubble });

let drag = null;
let clickTimer = null;
let petHovering = false;

function applySettings() {
  const settings = loader.settings();
  const size = Math.round((Number(settings.basePetSize) || 155) * (Number(settings.petScale) || 1));
  const scale = Math.max(0.5, Math.min(2.6, Number(settings.petScale) || 1));
  const scaled = (value) => `${Math.round(value * scale)}px`;
  document.documentElement.style.setProperty('--pet-size', `${size}px`);
  document.documentElement.style.setProperty('--pet-ui-scale', String(scale));
  document.documentElement.style.setProperty('--hover-bubble-size', scaled(40));
  document.documentElement.style.setProperty('--hover-bubble-gap', scaled(8));
  document.documentElement.style.setProperty('--hover-bubble-offset', scaled(10));
  document.documentElement.style.setProperty('--hover-bubble-bottom', scaled(58));
  document.documentElement.style.setProperty('--interaction-height', scaled(30));
  document.documentElement.style.setProperty('--interaction-gap', scaled(6));
  document.documentElement.style.setProperty('--interaction-bottom', scaled(5));
  document.documentElement.style.setProperty('--interaction-font', `${Math.max(11, Math.round(12 * scale))}px`);
  document.documentElement.style.setProperty('--interaction-padding-x', scaled(10));
  document.documentElement.style.setProperty('--interaction-max-width', scaled(92));
}

function setPetHovering(hovering) {
  petHovering = Boolean(hovering);
  stage.classList.toggle('pet-hovering', petHovering);
}

function eventPointInPet(event) {
  const rect = petSurface.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
  return {
    x,
    y,
    width: rect.width,
    height: rect.height,
    inside: x >= 0 && y >= 0 && x <= rect.width && y <= rect.height
  };
}

function alphaHitTest(point) {
  if (!point.inside || petCanvas.classList.contains('missing')) {
    return false;
  }
  try {
    const x = Math.max(0, Math.min(petCanvas.width - 1, Math.round((point.x / point.width) * petCanvas.width)));
    const y = Math.max(0, Math.min(petCanvas.height - 1, Math.round((point.y / point.height) * petCanvas.height)));
    return petCanvas.getContext('2d', { willReadFrequently: true }).getImageData(x, y, 1, 1).data[3] > 18;
  } catch (error) {
    return false;
  }
}

function shapeHitTest(point) {
  if (!point.inside) {
    return false;
  }
  const x = point.x / point.width;
  const y = point.y / point.height;
  const body = ((x - 0.5) / 0.38) ** 2 + ((y - 0.66) / 0.38) ** 2 <= 1;
  const head = ((x - 0.5) / 0.3) ** 2 + ((y - 0.34) / 0.25) ** 2 <= 1;
  const lower = x > 0.16 && x < 0.84 && y > 0.42 && y < 0.96;
  return head || body || lower;
}

function isInsidePetHitArea(event) {
  const point = eventPointInPet(event);
  return alphaHitTest(point) || shapeHitTest(point);
}

function renderInteractions() {
  const interactions = Array.isArray(loader.settings().interactions) ? loader.settings().interactions : [];
  interactionBar.innerHTML = '';
  for (const item of interactions) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'interaction-button';
    button.textContent = item.name || item.action || '互动';
    button.title = button.textContent;
    button.addEventListener('click', async (event) => {
      event.stopPropagation();
      const actionName = item.action || 'pounce';
      if (item.autoOnly && !stateMachine.isAutoIdle()) {
        bubble.show('等元宝忙完这个动作再来玩。');
        return;
      }
      if (stateMachine.isSleeping() && !item.allowWhenSleeping && actionName !== 'sleep') {
        bubble.show('元宝正在睡觉。');
        return;
      }
      stateMachine.showCustomMessage(item.messages || []);
      await stateMachine.requestAction(actionName, {
        source: 'interaction',
        returnToAuto: Boolean(item.returnToAuto)
      });
    });
    interactionBar.appendChild(button);
  }
}

interactionBar.addEventListener('mouseenter', () => setPetHovering(true));
interactionBar.addEventListener('mouseleave', () => {
  setTimeout(() => {
    if (!hoverBubbles.matches(':hover') && !petSurface.matches(':hover') && featurePanel.classList.contains('hidden')) {
      setPetHovering(false);
    }
  }, 180);
});

function updateMousePassthrough(event) {
  if (drag) {
    api.pet.setIgnoreMouseEvents(false);
    return;
  }
  const target = event.target;
  const onPetSurface = target.closest && target.closest('#petSurface');
  const onPet = Boolean(onPetSurface && isInsidePetHitArea(event));
  const onHoverButton = Boolean(target.closest && target.closest('#hoverBubbles.show .hover-bubble-button'));
  const onInteractionButton = Boolean(target.closest && target.closest('#interactionBar .interaction-button') && petHovering);
  const onFeaturePanel = Boolean(target.closest && target.closest('#featurePanel:not(.hidden)'));
  const interactive = onPet || onHoverButton || onInteractionButton || onFeaturePanel;
  if (onPet) {
    setPetHovering(true);
  } else if (!onHoverButton && !onInteractionButton && !onFeaturePanel && !target.closest('#hoverBubbles')) {
    setPetHovering(false);
  }
  api.pet.setIgnoreMouseEvents(!interactive);
}

function beginDrag(event) {
  if (event.button !== 0 || event.target.closest('button') || !isInsidePetHitArea(event)) {
    api.pet.setIgnoreMouseEvents(true);
    return;
  }
  drag = {
    pointerId: event.pointerId,
    offsetX: event.clientX,
    offsetY: event.clientY,
    startScreenX: event.screenX,
    startScreenY: event.screenY,
    moved: false
  };
  api.pet.setIgnoreMouseEvents(false);
  stage.classList.add('dragging');
  petSurface.setPointerCapture(event.pointerId);
}

function moveDrag(event) {
  if (!drag || event.pointerId !== drag.pointerId) {
    return;
  }
  const dx = Math.abs(event.screenX - drag.startScreenX);
  const dy = Math.abs(event.screenY - drag.startScreenY);
  if (dx > 4 || dy > 4) {
    drag.moved = true;
  }
  api.pet.moveTo({
    x: event.screenX - drag.offsetX,
    y: event.screenY - drag.offsetY
  });
}

function finishDrag(event) {
  if (!drag || event.pointerId !== drag.pointerId) {
    return;
  }
  const shouldClick = !drag.moved;
  try {
    petSurface.releasePointerCapture(event.pointerId);
  } catch (error) {
    // Pointer capture may already be released if macOS interrupts a drag.
  }
  drag = null;
  stage.classList.remove('dragging');
  if (shouldClick && !event.target.closest('button')) {
    clearTimeout(clickTimer);
    clickTimer = setTimeout(() => {
      stateMachine.clickInteract();
    }, 220);
  }
}

petSurface.addEventListener('pointerdown', beginDrag);
petSurface.addEventListener('pointermove', moveDrag);
petSurface.addEventListener('pointermove', (event) => {
  setPetHovering(isInsidePetHitArea(event));
});
petSurface.addEventListener('pointerleave', () => {
  setTimeout(() => {
    if (!hoverBubbles.matches(':hover') && !interactionBar.matches(':hover') && featurePanel.classList.contains('hidden')) {
      setPetHovering(false);
    }
  }, 180);
});
petSurface.addEventListener('pointerup', finishDrag);
petSurface.addEventListener('pointercancel', finishDrag);
petSurface.addEventListener('dblclick', (event) => {
  if (!isInsidePetHitArea(event)) {
    return;
  }
  event.preventDefault();
  clearTimeout(clickTimer);
  api.pet.openChat();
});
document.addEventListener('mousemove', updateMousePassthrough);

window.addEventListener('contextmenu', (event) => {
  if (!event.target.closest('#petSurface') || !isInsidePetHitArea(event)) {
    api.pet.setIgnoreMouseEvents(true);
    return;
  }
  event.preventDefault();
  api.pet.setIgnoreMouseEvents(false);
  api.pet.showContextMenu();
});

api.onConfigUpdated((config) => {
  loader.updateConfig(config);
  applySettings();
  renderInteractions();
  stateMachine.onConfigUpdated();
});

api.onAssetsUpdated((assets) => {
  loader.updateAssets(assets);
});

api.onActionRequested(({ actionName, source }) => {
  stateMachine.requestAction(actionName, { source: source || 'menu', returnToAuto: false });
});

api.onResumeAuto(() => {
  stateMachine.resumeAuto();
});

api.onPetBubble(({ text, duration }) => {
  bubble.show(text, duration || 3600);
});

applySettings();
renderInteractions();
hoverBubbleService.init();
api.pet.setIgnoreMouseEvents(true);
stateMachine.init();
statusMonitorService.start();
studyModeService.start();
emotionService.start();
