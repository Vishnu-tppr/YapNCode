import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { DSA_68_CATEGORIES, DSA_68_PROBLEMS } from '../extension/src/data/dsa68';
import { NEETCODE_150 } from '../extension/src/data/neetcode150';
import { PLACEMENT_PLAN_MODULES } from '../extension/src/data/placementNotebook';

describe('Study Desk (Prep) ordering and button color integrity', () => {
  it('orders 68 DSA problems strictly #1 through #68 with #62 in Scenarios', () => {
    expect(DSA_68_PROBLEMS).toHaveLength(68);
    expect(DSA_68_PROBLEMS.map((p) => p.id)).toEqual(
      Array.from({ length: 68 }, (_, i) => i + 1)
    );
    expect(DSA_68_PROBLEMS[0].id).toBe(1);
    expect(DSA_68_PROBLEMS[61].id).toBe(62);
    expect(DSA_68_PROBLEMS[61].category).toBe('Scenarios');
    expect(DSA_68_CATEGORIES.length).toBeGreaterThanOrEqual(8);
  });

  it('orders NeetCode 150 strictly #1 through #150 and includes all 28 Placement Plan modules', () => {
    expect(NEETCODE_150).toHaveLength(150);
    expect(NEETCODE_150.map((p) => p.id)).toEqual(
      Array.from({ length: 150 }, (_, i) => i + 1)
    );
    expect(PLACEMENT_PLAN_MODULES).toHaveLength(28);
  });

  it('scopes solid Apple HIG colored pills to Settings (.ca-modal) and keeps zero splash bursts', () => {
    const css = fs.readFileSync(
      path.resolve(__dirname, '../extension/src/panel/styles/v28-polish.css'),
      'utf8'
    );
    expect(css).toContain("[data-kl='blue'] .ca-svg-icon");
    expect(css).toContain('.ca-modal .ca-pill.ca-btn-accent-cyan');
    expect(css).toContain('.ca-modal .ca-pill.ca-btn-accent-indigo');
    expect(css).toContain('.ca-modal .ca-pill.ca-btn-accent-amber');
    expect(css).toContain('.ca-modal .ca-pill.ca-btn-accent-purple');
    expect(css).toContain('.ca-modal .ca-pill.ca-btn-accent-rose');
    expect(css).not.toMatch(/ca-halftone-burst|ca-press-ripple|radial-glow-burst/i);
  });
});
