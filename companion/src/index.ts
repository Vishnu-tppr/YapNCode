import os from 'node:os';
import path from 'node:path';
import { getDefaultConfigDir, loadOrCreatePairingConfig } from './security.js';
import { PistonClient } from './pistonClient.js';
import { createCompanionServer } from './server.js';

const port = Number(process.env.YAPNCODE_PORT || '48123');
const pistonUrl = process.env.YAPNCODE_PISTON_URL || 'http://127.0.0.1:2000';
const workspaceRoot =
  process.env.YAPNCODE_WORKSPACE || path.join(os.homedir(), 'YapNCodeWorkspaces');
const configDir = getDefaultConfigDir();

const pairing = loadOrCreatePairingConfig(configDir);
const pistonClient = new PistonClient(pistonUrl);

const { server } = createCompanionServer({
  port,
  pairing,
  configDir,
  workspaceRoot,
  pistonClient
});

// Bind strictly to IPv4 loopback 127.0.0.1 (never 0.0.0.0)
server.listen(port, '127.0.0.1', () => {
  console.log(`YapNCode Companion listening on http://127.0.0.1:${port}`);
  console.log(`Workspace root: ${workspaceRoot}`);
  console.log(`Piston target:  ${pistonUrl}`);
  console.log(`Pairing config: ${path.join(configDir, 'pairing.json')}`);
});
