import { useSyncExternalStore } from 'react';
import { mountPluginConfig } from '@dsh-plugin/dsh-config-api/client';
import { createComposerModel, type ComposerModelOwner, type ComposerModelProps } from './composer-model.js';
import { configId, isSelectorStyle, packageName, type SelectorStyle } from '../shared.js';
import { ModelSelector } from './selector.js';
import css from './selector.scss?inline';

export const name = packageName;
export const inject = ['locale', 'slots'];

interface Locale {
  subscribe(listener: () => void): () => void;
  getSnapshot(): { active: string };
}

interface ClientContext extends ComposerModelOwner {
  locale: Locale;
}

function injectStyle(owner: string, fileId: string, text: string): () => void {
  const style = document.createElement('style');
  style.dataset.plugin = owner;
  style.dataset.pluginCss = `${owner}/${fileId}`;
  style.textContent = text;
  document.head.appendChild(style);
  return () => { style.remove(); };
}

export function apply(ctx: ClientContext): void {
  const clientCtx: Parameters<typeof mountPluginConfig>[0] = {
    ...(ctx.get('slots') ? { slots: ctx.get('slots') as Parameters<typeof mountPluginConfig>[0]['slots'] } : {}),
    get: key => ctx.get(key),
    inject: (names, cb) => ctx.inject([...names], scope => cb({
      get: key => scope.get(key),
      effect: fn => scope.effect(() => fn() ?? (() => {})),
    })),
    effect: fn => ctx.effect(() => fn() ?? (() => {})),
  };
  const mounted = mountPluginConfig(clientCtx, {
    id: configId,
    packageName: name,
  });
  const configClient = mounted.client;
  const composerModel = createComposerModel();
  const locale = ctx.locale;
  const readConfig = () => configClient.read(configId);
  ctx.effect(() => {
    let request = 0;
    let active = true;
    let selected: SelectorStyle = 'normal';
    let unmount: (() => void) | undefined;
    const removeCss = injectStyle(name, 'selector.css', css);
    const subscribeLocale = (listener: () => void) => locale.subscribe(listener);
    const getLanguage = () => locale.getSnapshot().active;

    function update(style: SelectorStyle): void {
      if (style === selected) {
        return;
      }
      unmount?.();
      unmount = undefined;
      selected = 'normal';
      if (style !== 'normal') {
        const Seat = (props: ComposerModelProps) => {
          const language = useSyncExternalStore(subscribeLocale, getLanguage, getLanguage);
          return <ModelSelector {...props} style={style} language={language} />;
        };
        unmount = composerModel.register(ctx, Seat);
        selected = style;
      }
    }

    async function refresh(): Promise<void> {
      const started = ++request;
      try {
        const view = await readConfig();
        if (!active || started !== request) {
          return;
        }
        const style = view.value.style;
        if (!isSelectorStyle(style)) {
          throw new Error('未读取到有效的选择器样式');
        }
        update(style);
      } catch (error) {
        if (active && started === request) {
          update('normal');
          console.warn(`[${name}] 无法加载模型选择器样式，保留原生模型选择器。`, error);
        }
      }
    }

    const unsubscribe = configClient.subscribe(refresh);
    void refresh();
    return () => {
      active = false;
      unsubscribe();
      unmount?.();
      removeCss();
    };
  });
}
