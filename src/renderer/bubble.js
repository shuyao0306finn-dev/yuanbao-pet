export class Bubble {
  constructor(element) {
    this.element = element;
    this.timer = null;
  }

  show(text, duration = 3200) {
    if (!text) {
      return;
    }
    this.element.textContent = text;
    this.element.classList.add('show');
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.hide(), duration);
  }

  hide() {
    this.element.classList.remove('show');
  }
}
