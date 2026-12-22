import { extractCurrentPage, extractSelectedElements } from '../src/lib/extractor';
import type {
  ContentMessage,
  ExtractionOptions,
  PickerEventMessage,
} from '../src/types/extraction';

declare global {
  interface Window {
    __CTXMD_CONTENT_INITIALIZED__?: boolean;
  }
}

class VisualBlockPicker {
  private active = false;
  private host: HTMLDivElement | null = null;
  private shadow: ShadowRoot | null = null;
  private hoverBox: HTMLDivElement | null = null;
  private hoverLabel: HTMLDivElement | null = null;
  private selectedLayer: HTMLDivElement | null = null;
  private hudCount: HTMLSpanElement | null = null;
  private selected: Element[] = [];
  private currentOptions: ExtractionOptions | null = null;
  private rafId: number | null = null;

  start(options: ExtractionOptions) {
    this.currentOptions = options;
    if (this.active) {
      this.updateOverlays();
      return;
    }
    this.active = true;
    this.selected = [];
    this.mountShadowOverlay();
    window.addEventListener('mousemove', this.onMouseMove, true);
    window.addEventListener('click', this.onClick, true);
    window.addEventListener('keydown', this.onKeyDown, true);
    window.addEventListener('scroll', this.scheduleOverlaySync, true);
    window.addEventListener('resize', this.scheduleOverlaySync, true);
  }

  stop(notifyCancelled = false) {
    if (!this.active) return;
    this.active = false;
    window.removeEventListener('mousemove', this.onMouseMove, true);
    window.removeEventListener('click', this.onClick, true);
    window.removeEventListener('keydown', this.onKeyDown, true);
    window.removeEventListener('scroll', this.scheduleOverlaySync, true);
    window.removeEventListener('resize', this.scheduleOverlaySync, true);
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.host?.remove();
    this.host = null;
    this.shadow = null;
    this.hoverBox = null;
    this.hoverLabel = null;
    this.selectedLayer = null;
    this.hudCount = null;
    if (notifyCancelled) {
      this.emit({ type: 'CTXMD_PICKER_CANCELLED' });
    }
  }

  extractCurrentSelection(options: ExtractionOptions) {
    this.currentOptions = options;
    if (this.selected.length === 0) return null;
    return extractSelectedElements(this.selected, document, window.location.href, options);
  }

  private emit(msg: PickerEventMessage) {
    try {
      browser.runtime.sendMessage(msg).catch(() => {
        // Side panel may be closed
      });
    } catch {
      // Ignore messaging errors
    }
  }

  private mountShadowOverlay() {
    document.getElementById('ctxmd-picker-host')?.remove();
    const host = document.createElement('div');
    host.id = 'ctxmd-picker-host';
    host.style.cssText =
      'position:fixed;inset:0;z-index:2147483647;pointer-events:none;font-family:system-ui,-apple-system,sans-serif;';
    const shadow = host.attachShadow({ mode: 'open' });

    shadow.innerHTML = `
      <style>
        .hover-box {
          position: fixed;
          pointer-events: none;
          border: 2px solid #d4af37;
          background: rgba(212, 175, 55, 0.14);
          border-radius: 6px;
          transition: all 60ms ease-out;
          display: none;
          box-sizing: border-box;
        }
        .hover-label {
          position: absolute;
          top: -22px;
          left: 0;
          background: linear-gradient(135deg, #f1cf65, #c89d28);
          color: #06110c;
          font-size: 11px;
          font-weight: 700;
          padding: 2px 7px;
          border-radius: 4px;
          white-space: nowrap;
          box-shadow: 0 2px 6px rgba(0,0,0,0.45);
        }
        .selected-box {
          position: fixed;
          pointer-events: none;
          border: 2px solid #10b981;
          background: rgba(16, 185, 129, 0.16);
          border-radius: 6px;
          box-sizing: border-box;
        }
        .selected-badge {
          position: absolute;
          top: -10px;
          right: -10px;
          background: #10b981;
          color: #022c22;
          font-size: 11px;
          font-weight: 800;
          width: 20px;
          height: 20px;
          border-radius: 999px;
          display: flex;
          align-items: center;
          justify-content: center;
          box-shadow: 0 2px 8px rgba(0,0,0,0.45);
        }
        .hud {
          position: fixed;
          top: 14px;
          left: 50%;
          transform: translateX(-50%);
          pointer-events: auto;
          background: rgba(8, 17, 13, 0.96);
          color: #eff3ef;
          border: 1px solid rgba(212, 175, 55, 0.55);
          border-radius: 999px;
          padding: 7px 14px;
          display: flex;
          align-items: center;
          gap: 10px;
          font-size: 12px;
          box-shadow: 0 12px 32px rgba(0,0,0,0.55);
          backdrop-filter: blur(10px);
        }
        .hud-title {
          font-weight: 700;
          color: #f5d36c;
        }
        .hud-btn {
          border: none;
          border-radius: 999px;
          padding: 4px 10px;
          font-size: 11px;
          font-weight: 700;
          cursor: pointer;
          transition: opacity 120ms;
        }
        .hud-btn:hover { opacity: 0.9; }
        .hud-primary { background: linear-gradient(135deg, #f1cf65, #d4af37); color: #06110c; }
        .hud-muted { background: #13261d; color: #d5e3da; border: 1px solid rgba(16,185,129,0.3); }
        .hud-danger { background: #dc2626; color: #fff; }
      </style>
      <div class="selected-layer"></div>
      <div class="hover-box"><div class="hover-label"></div></div>
      <div class="hud">
        <span class="hud-title">ContextMD Selector</span>
        <span class="hud-count">Haz clic en uno o más bloques</span>
        <button class="hud-btn hud-primary" data-action="done">Listo</button>
        <button class="hud-btn hud-muted" data-action="clear">Limpiar</button>
        <button class="hud-btn hud-danger" data-action="cancel">Esc</button>
      </div>
    `;

    this.host = host;
    this.shadow = shadow;
    this.hoverBox = shadow.querySelector('.hover-box');
    this.hoverLabel = shadow.querySelector('.hover-label');
    this.selectedLayer = shadow.querySelector('.selected-layer');
    this.hudCount = shadow.querySelector('.hud-count');

    shadow.querySelector('[data-action="done"]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.pushExtraction(true);
      this.stop(false);
    });
    shadow.querySelector('[data-action="clear"]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.selected = [];
      this.updateOverlays();
      this.emit({ type: 'CTXMD_PICKER_UPDATED', count: 0 });
    });
    shadow.querySelector('[data-action="cancel"]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.stop(true);
    });

    document.documentElement.appendChild(host);
  }

  private getTargetFromPoint(x: number, y: number): Element | null {
    const el = document.elementFromPoint(x, y);
    if (!el || el === document.documentElement || el === document.body) return null;
    if (el.id === 'ctxmd-picker-host' || el.closest('#ctxmd-picker-host')) return null;
    return el;
  }

  private onMouseMove = (e: MouseEvent) => {
    if (!this.active || !this.hoverBox || !this.hoverLabel) return;
    const target = this.getTargetFromPoint(e.clientX, e.clientY);
    if (!target) {
      this.hoverBox.style.display = 'none';
      return;
    }
    const rect = target.getBoundingClientRect();
    if (rect.width < 8 || rect.height < 8) {
      this.hoverBox.style.display = 'none';
      return;
    }
    this.hoverBox.style.display = 'block';
    this.hoverBox.style.left = `${rect.left}px`;
    this.hoverBox.style.top = `${rect.top}px`;
    this.hoverBox.style.width = `${rect.width}px`;
    this.hoverBox.style.height = `${rect.height}px`;
    const tag = target.tagName.toLowerCase();
    const idStr = target.id ? `#${target.id}` : '';
    this.hoverLabel.textContent = `${tag}${idStr} · ${Math.round(rect.width)}×${Math.round(rect.height)}`;
  };

  private onClick = (e: MouseEvent) => {
    if (!this.active) return;
    // Allow clicks inside our Shadow DOM HUD
    if (e.composedPath().includes(this.host as EventTarget)) return;

    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();

    const target = this.getTargetFromPoint(e.clientX, e.clientY);
    if (!target) return;

    const existingIdx = this.selected.indexOf(target);
    if (existingIdx >= 0) {
      this.selected.splice(existingIdx, 1);
    } else {
      // Remove any already-selected children if a parent container is selected
      this.selected = this.selected.filter((prev) => !target.contains(prev));
      this.selected.push(target);
    }

    this.updateOverlays();
    this.pushExtraction();
  };

  private onKeyDown = (e: KeyboardEvent) => {
    if (!this.active) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      this.stop(true);
    }
  };

  private scheduleOverlaySync = () => {
    if (this.rafId !== null) return;
    this.rafId = requestAnimationFrame(() => {
      this.rafId = null;
      this.updateOverlays();
    });
  };

  private updateOverlays() {
    if (!this.selectedLayer || !this.hudCount) return;
    this.selectedLayer.innerHTML = '';

    this.selected.forEach((el, idx) => {
      const rect = el.getBoundingClientRect();
      const box = document.createElement('div');
      box.className = 'selected-box';
      box.style.left = `${rect.left}px`;
      box.style.top = `${rect.top}px`;
      box.style.width = `${rect.width}px`;
      box.style.height = `${rect.height}px`;

      const badge = document.createElement('div');
      badge.className = 'selected-badge';
      badge.textContent = String(idx + 1);
      box.appendChild(badge);
      this.selectedLayer?.appendChild(box);
    });

    this.hudCount.textContent =
      this.selected.length === 0
        ? 'Haz clic en uno o más bloques'
        : `${this.selected.length} ${this.selected.length === 1 ? 'bloque' : 'bloques'} seleccionados`;
  }

  private pushExtraction(finished = false) {
    if (!this.currentOptions) return;
    if (this.selected.length === 0) {
      this.emit({ type: 'CTXMD_PICKER_UPDATED', count: 0, finished });
      return;
    }
    const doc = extractSelectedElements(
      this.selected,
      document,
      window.location.href,
      this.currentOptions
    );
    this.emit({ type: 'CTXMD_PICKER_UPDATED', count: this.selected.length, document: doc, finished });
  }
}

export default defineContentScript({
  registration: 'runtime',
  main() {
    if (window.__CTXMD_CONTENT_INITIALIZED__) return;
    window.__CTXMD_CONTENT_INITIALIZED__ = true;

    const picker = new VisualBlockPicker();

    browser.runtime.onMessage.addListener((message: ContentMessage, _sender, sendResponse) => {
      if (!message || typeof message !== 'object') return;

      if (message.type === 'CTXMD_PING') {
        sendResponse({ ok: true });
        return true;
      }

      if (message.type === 'CTXMD_EXTRACT') {
        try {
          picker.stop(false);
          const result = extractCurrentPage(message.options);
          sendResponse({ ok: true, document: result });
        } catch (err) {
          sendResponse({
            ok: false,
            error: err instanceof Error ? err.message : 'Error al extraer la página',
          });
        }
        return true;
      }

      if (message.type === 'CTXMD_START_PICKER') {
        picker.start(message.options);
        sendResponse({ ok: true });
        return true;
      }

      if (message.type === 'CTXMD_STOP_PICKER') {
        picker.stop(false);
        sendResponse({ ok: true });
        return true;
      }

      if (message.type === 'CTXMD_EXTRACT_SELECTED') {
        const result = picker.extractCurrentSelection(message.options);
        sendResponse({ ok: true, document: result });
        return true;
      }
    });
  },
});
