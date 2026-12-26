import { describe, expect, it } from 'vitest';

const MIN_YT_RATIO = 0.35;
const MAX_YT_RATIO = 0.75;
const MIN_EDITOR_PX = 360;

function clampYoutubeRatio(rawRatio: number, viewportWidth: number): number {
  const maxByFloor = viewportWidth > MIN_EDITOR_PX ? (viewportWidth - MIN_EDITOR_PX) / viewportWidth : MAX_YT_RATIO;
  const effectiveMax = Math.max(MIN_YT_RATIO, Math.min(MAX_YT_RATIO, maxByFloor));
  return Math.max(MIN_YT_RATIO, Math.min(effectiveMax, rawRatio));
}

describe('Responsive Split Ratio & 360px Editor Floor Math', () => {
  it('opens at default 55/45 on 1920x1200 @ 100% and 150% zoom with editor >= 360px', () => {
    expect(clampYoutubeRatio(0.55, 1920)).toBeCloseTo(0.55, 4);
    expect(1920 * (1 - clampYoutubeRatio(0.55, 1920))).toBeGreaterThanOrEqual(360);

    // 1920 @ 150% = 1280px CSS width
    expect(clampYoutubeRatio(0.55, 1280)).toBeCloseTo(0.55, 4);
    // Max drag at 1280px must keep editor >= 360px (YT <= 920px = 71.875%)
    const maxAt1280 = clampYoutubeRatio(0.75, 1280);
    expect(1280 * (1 - maxAt1280)).toBeGreaterThanOrEqual(360);
  });

  it('keeps editor >= 360px on 1366x768 @ 100% and 150% zoom (911px CSS)', () => {
    const maxAt1366 = clampYoutubeRatio(0.75, 1366);
    expect(1366 * (1 - maxAt1366)).toBeGreaterThanOrEqual(360);

    const defaultAt911 = clampYoutubeRatio(0.55, 911);
    expect(911 * (1 - defaultAt911)).toBeGreaterThanOrEqual(360);

    const maxAt911 = clampYoutubeRatio(0.75, 911);
    expect(911 * (1 - maxAt911)).toBeGreaterThanOrEqual(360);
  });

  it('enforces 35% minimum YouTube width clamp', () => {
    expect(clampYoutubeRatio(0.1, 1920)).toBeCloseTo(0.35, 4);
    expect(clampYoutubeRatio(0.2, 1366)).toBeCloseTo(0.35, 4);
  });
});
