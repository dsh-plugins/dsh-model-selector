import { defineConfig, registerPluginConfig } from '@dsh-plugin/dsh-config-api/host';
import { configId, defaultStyle, packageName, styles } from './shared.js';

export const name = packageName;
export const inject: readonly string[] = [];

interface HostContext {
  baseUrl?: string;
  get(key: string): unknown;
  effect(fn: () => (() => void) | void, name?: string): unknown;
  inject?(deps: readonly string[], callback: (ctx: HostContext) => void): void;
}

const labels = { normal: 'Normal', kimicode: 'KimiCode', codex: 'Codex', gugle: 'Gugle' } as const;
const template = defineConfig({
  id: configId,
  packageName,
  title: '模型选择器',
  fields: [{
    type: 'select',
    key: 'style',
    label: '样式',
    description: '保存后立即更新输入框右下角的模型选择器。Normal 使用 DSH 原版。',
    required: true,
    default: defaultStyle,
    options: styles.map(value => ({ value, label: labels[value] })),
  }],
});

export async function apply(ctx: HostContext): Promise<void> {
  const injectFn = ctx.inject;
  const configCtx: Parameters<typeof registerPluginConfig>[0] = {
    ...(ctx.baseUrl === undefined ? {} : { baseUrl: ctx.baseUrl }),
    get: key => ctx.get(key),
    ...(typeof injectFn === 'function'
      ? {
          inject: (names, cb) => injectFn.call(ctx, names, scope => cb({
            ...(scope.baseUrl === undefined ? {} : { baseUrl: scope.baseUrl }),
            get: key => scope.get(key),
            effect: fn => scope.effect(() => fn() ?? (() => {})),
          })),
        }
      : {}),
    effect: fn => ctx.effect(() => fn() ?? (() => {})),
  };
  await registerPluginConfig(configCtx, template, { moduleUrl: import.meta.url });
}
