import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type http from 'node:http';

export interface PairingConfig {
  token: string;
  allowedExtensionIds: string[];
  createdAt: string;
}

export function getDefaultConfigDir(): string {
  if (process.platform === 'win32' && process.env.LOCALAPPDATA) {
    return path.join(process.env.LOCALAPPDATA, 'YapNCode');
  }
  return path.join(os.homedir(), '.yapncode');
}

export function generatePairingToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function loadOrCreatePairingConfig(configDir = getDefaultConfigDir()): PairingConfig {
  fs.mkdirSync(configDir, { recursive: true, mode: 0o700 });
  const filePath = path.join(configDir, 'pairing.json');
  if (fs.existsSync(filePath)) {
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<PairingConfig>;
    if (typeof raw.token === 'string' && raw.token.length >= 32) {
      return {
        token: raw.token,
        allowedExtensionIds: Array.isArray(raw.allowedExtensionIds) ? raw.allowedExtensionIds : [],
        createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString()
      };
    }
  }
  const fresh: PairingConfig = {
    token: generatePairingToken(),
    allowedExtensionIds: [],
    createdAt: new Date().toISOString()
  };
  fs.writeFileSync(filePath, JSON.stringify(fresh, null, 2), { mode: 0o600 });
  return fresh;
}

export function savePairingConfig(config: PairingConfig, configDir = getDefaultConfigDir()): void {
  fs.mkdirSync(configDir, { recursive: true, mode: 0o700 });
  const filePath = path.join(configDir, 'pairing.json');
  fs.writeFileSync(filePath, JSON.stringify(config, null, 2), { mode: 0o600 });
}

export function timingSafeTokenEqual(provided: string | undefined, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

const CHROME_EXT_ORIGIN_RE = /^chrome-extension:\/\/([a-p]{32})$/;

export function isValidLoopbackHost(hostHeader: string | undefined, expectedPort: number): boolean {
  if (!hostHeader) return false;
  return hostHeader === `127.0.0.1:${expectedPort}`;
}

export function validateExtensionOrigin(
  originHeader: string | undefined,
  allowedExtensionIds: string[]
): { ok: boolean; origin?: string; extensionId?: string; reason?: string } {
  if (!originHeader) {
    return { ok: false, reason: 'Missing Origin header' };
  }
  const match = CHROME_EXT_ORIGIN_RE.exec(originHeader);
  if (!match) {
    return { ok: false, reason: 'Origin must be a valid chrome-extension://<id>' };
  }
  const extensionId = match[1];
  if (allowedExtensionIds.length > 0 && !allowedExtensionIds.includes(extensionId)) {
    return { ok: false, reason: 'Extension ID is not in the allowed pairing list' };
  }
  return { ok: true, origin: originHeader, extensionId };
}

export function applyStrictCors(res: http.ServerResponse, validOrigin: string): void {
  res.setHeader('Access-Control-Allow-Origin', validOrigin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-YapNCode-Token');
  res.setHeader('X-Content-Type-Options', 'nosniff');
}
