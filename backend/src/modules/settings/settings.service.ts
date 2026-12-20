import type { Prisma } from '@prisma/client';
import { prisma, type Tx } from '../../common/prisma.js';
import { DEFAULT_SETTINGS } from './settings.defaults.js';
import { SETTINGS, type SettingKey, type SettingValue } from './settings.schema.js';

// Small in-process cache; settings are read on almost every request and change rarely.
const cache = new Map<SettingKey, { value: unknown; at: number }>();
const TTL_MS = 30_000;

export async function getSetting<K extends SettingKey>(key: K, tx: Tx = prisma): Promise<SettingValue<K>> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value as SettingValue<K>;
  const row = await tx.setting.findUnique({ where: { key } });
  const merged = { ...DEFAULT_SETTINGS[key], ...((row?.value as object) ?? {}) };
  const parsed = SETTINGS[key].safeParse(merged);
  const value = (parsed.success ? parsed.data : DEFAULT_SETTINGS[key]) as SettingValue<K>;
  cache.set(key, { value, at: Date.now() });
  return value;
}

export async function setSetting<K extends SettingKey>(key: K, input: unknown): Promise<SettingValue<K>> {
  const value = SETTINGS[key].parse(input) as SettingValue<K>;
  await prisma.setting.upsert({
    where: { key },
    create: { key, value: value as Prisma.InputJsonValue },
    update: { value: value as Prisma.InputJsonValue },
  });
  cache.delete(key);
  return value;
}

export const clearSettingsCache = () => cache.clear();
