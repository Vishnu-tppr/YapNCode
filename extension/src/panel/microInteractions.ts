/**
 * Localized button micro-interactions for YapNCode toolbars:
 * - Press: icon scales to 0.88, parent toolbar (header/footer) tilts 1–2 deg toward button, springs back
 * - Strictly honors prefers-reduced-motion; zero halftone splash/burst, zero ripple overlay.
 */

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.(REDUCED_MOTION_QUERY).matches === true;
}

export function attachToolbarMicroInteractions(): () => void {
  const activeBars = new Set<HTMLElement>();
  let pressedBtn: HTMLElement | null = null;

  const releaseAll = () => {
    if (pressedBtn) {
      pressedBtn.classList.remove('ca-is-pressed');
      pressedBtn = null;
    }
    for (const bar of activeBars) {
      bar.style.setProperty('--ca-bar-tilt', '0deg');
      bar.classList.remove('ca-bar-tilting');
    }
    activeBars.clear();
  };

  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0 || prefersReducedMotion()) return;
    const target = e.target as HTMLElement | null;
    const btn = target?.closest<HTMLElement>('button.ca-pill, button.ca-icon-btn, button.ca-mini-icon, button.ca-seg-btn');
    if (!btn || (btn as HTMLButtonElement).disabled) return;

    pressedBtn = btn;
    btn.classList.add('ca-is-pressed');

    const bar = btn.classList.contains('ca-pill-icon') ? null : btn.closest<HTMLElement>('.ca-header, .ca-footer');
    if (bar) {
      const barRect = bar.getBoundingClientRect();
      const btnRect = btn.getBoundingClientRect();
      const rel = ((btnRect.left + btnRect.width / 2 - (barRect.left + barRect.width / 2)) / Math.max(1, barRect.width / 2));
      const clampedTilt = Math.max(-1.8, Math.min(1.8, rel * 1.8));
      bar.style.setProperty('--ca-bar-tilt', `${clampedTilt.toFixed(2)}deg`);
      bar.classList.add('ca-bar-tilting');
      activeBars.add(bar);
    }
  };

  document.addEventListener('pointerdown', onPointerDown, true);
  document.addEventListener('pointerup', releaseAll, true);
  document.addEventListener('pointercancel', releaseAll, true);
  window.addEventListener('blur', releaseAll);

  return () => {
    releaseAll();
    document.removeEventListener('pointerdown', onPointerDown, true);
    document.removeEventListener('pointerup', releaseAll, true);
    document.removeEventListener('pointercancel', releaseAll, true);
    window.removeEventListener('blur', releaseAll);
  };
}
