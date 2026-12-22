import { browser } from 'wxt/browser';
import {
  DEFAULT_OPTIONS,
  type BasketItem,
  type ExtractionOptions,
} from '../types/extraction';

const OPTIONS_KEY = 'ctxmd_options_v1';
const BASKET_KEY = 'ctxmd_basket_v1';

function hasExtensionStorage(): boolean {
  try {
    return typeof browser !== 'undefined' && Boolean(browser.storage?.local);
  } catch {
    return false;
  }
}

export async function loadOptions(): Promise<ExtractionOptions> {
  try {
    if (hasExtensionStorage()) {
      const res = await browser.storage.local.get(OPTIONS_KEY);
      if (res[OPTIONS_KEY]) {
        return { ...DEFAULT_OPTIONS, ...(res[OPTIONS_KEY] as Partial<ExtractionOptions>) };
      }
    } else if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(OPTIONS_KEY);
      if (raw) return { ...DEFAULT_OPTIONS, ...JSON.parse(raw) };
    }
  } catch {
    // Fallback to defaults
  }
  return { ...DEFAULT_OPTIONS };
}

export async function saveOptions(options: ExtractionOptions): Promise<void> {
  if (hasExtensionStorage()) {
    await browser.storage.local.set({ [OPTIONS_KEY]: options });
  } else if (typeof localStorage !== 'undefined') {
    localStorage.setItem(OPTIONS_KEY, JSON.stringify(options));
  } else {
    throw new Error('Almacenamiento local no disponible');
  }
}

export async function loadBasket(): Promise<BasketItem[]> {
  try {
    if (hasExtensionStorage()) {
      const res = await browser.storage.local.get(BASKET_KEY);
      if (Array.isArray(res[BASKET_KEY])) {
        return res[BASKET_KEY] as BasketItem[];
      }
      if (res[BASKET_KEY] !== undefined) throw new Error('Formato de sesión inválido');
    } else if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(BASKET_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
        throw new Error('Formato de sesión inválido');
      }
    }
  } catch (error) {
    throw new Error('No se pudo leer la sesión guardada', { cause: error });
  }
  return [];
}

export async function saveBasket(items: BasketItem[]): Promise<void> {
  if (hasExtensionStorage()) {
    await browser.storage.local.set({ [BASKET_KEY]: items });
  } else if (typeof localStorage !== 'undefined') {
    localStorage.setItem(BASKET_KEY, JSON.stringify(items));
  } else {
    throw new Error('Almacenamiento local no disponible');
  }
}
