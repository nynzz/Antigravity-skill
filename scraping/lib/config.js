/**
 * Configuration loader for theme.json with environment variable overrides
 */
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import yaml from 'yaml';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let configCache = null;

export async function loadTheme(configPath = null) {
  if (configCache) return configCache;

  const candidates = [
    configPath,
    path.resolve(__dirname, '../../theme.json'),
    path.resolve(__dirname, '../../../theme.json'),
    path.resolve(process.cwd(), 'theme.json'),
  ].filter(Boolean);

  for (const candidate of candidates) {
    try {
      const content = await fs.readFile(candidate, 'utf-8');
      const ext = path.extname(candidate).toLowerCase();
      configCache = ext === '.yaml' || ext === '.yml'
        ? yaml.parse(content)
        : JSON.parse(content);
      return configCache;
    } catch (e) {
      // try next
    }
  }

  // Default minimal config
  configCache = {
    global: {
      rateLimit: 1,
      rateLimitBurst: 3,
      timeout: 30000,
      maxRetries: 3,
      retryBackoff: 2000,
      proxy: { enabled: false, list: [] },
      outputFormat: 'json',
      outputDir: 'output',
      downloadDir: 'output/media',
    },
  };
  return configCache;
}

export function getTheme() {
  return configCache;
}

export function setTheme(theme) {
  configCache = theme;
}

export function getDomainConfig(domain) {
  if (!configCache) throw new Error('Theme not loaded. Call loadTheme() first.');
  return { ...configCache.global, ...configCache[domain] };
}

export function resolveEnvVars(obj) {
  if (typeof obj === 'string') {
    return obj.replace(/\$\{([^}]+)\}/g, (_, key) => {
      const [envKey, defaultVal] = key.split(':-');
      return process.env[envKey] || defaultVal || '';
    });
  }
  if (Array.isArray(obj)) return obj.map(resolveEnvVars);
  if (obj && typeof obj === 'object') {
    const resolved = {};
    for (const [k, v] of Object.entries(obj)) {
      resolved[k] = resolveEnvVars(v);
    }
    return resolved;
  }
  return obj;
}

export async function loadThemeWithEnv(configPath = null) {
  const theme = await loadTheme(configPath);
  return resolveEnvVars(theme);
}