import type { PanelToParentMessage, ParentToPanelMessage } from '../shared/types';

const DEFAULT_RATIO = 0.55;
const MIN_YT_RATIO = 0.35;
const MAX_YT_RATIO = 0.75;
const MIN_EDITOR_PX = 360;
const STACK_BREAKPOINT_PX = 900;

const RATIO_STORAGE_KEY = 'yapncode:splitRatio';
const OPEN_STORAGE_KEY = 'yapncode:isOpen';

const PANEL_CMD_WINDOW_MS = 250;
const NATIVE_CLICK_WINDOW_MS = 600;

type PlaybackEventSource = 'yapncode-panel-cmd' | 'youtube-native-click' | 'keyboard-or-external';

let splitRatio = DEFAULT_RATIO;
let isOpen = true;
let currentVideoId: string | null = null;
let hostEl: HTMLDivElement | null = null;
let iframeEl: HTMLIFrameElement | null = null;
let resizerEl: HTMLDivElement | null = null;
let dragShieldEl: HTMLDivElement | null = null;
let reopenPillEl: HTMLButtonElement | null = null;
let resizeRaf = 0;
let isDispatchingSyntheticResize = false;
let lastLayoutSignature = '';

let activeVideoEl: HTMLVideoElement | null = null;
let videoListenersAbort: AbortController | null = null;
let lastPanelCmdAt = 0;
let lastPlayerClickAt = 0;

function getExtensionOrigin(): string {
  return new URL(chrome.runtime.getURL('')).origin;
}

function extractVideoId(): string | null {
  if (location.pathname !== '/watch') return null;
  return new URLSearchParams(location.search).get('v');
}

function getVideoTitle(): string {
  const el =
    document.querySelector<HTMLElement>('ytd-watch-metadata h1 yt-formatted-string') ||
    document.querySelector<HTMLElement>('h1.ytd-watch-metadata');
  return el?.textContent?.trim() || document.title.replace(/\s*-\s*YouTube$/, '').trim();
}

export function clampYoutubeRatio(rawRatio: number, viewportWidth: number): number {
  const maxByFloor = viewportWidth > MIN_EDITOR_PX ? (viewportWidth - MIN_EDITOR_PX) / viewportWidth : MAX_YT_RATIO;
  const effectiveMax = Math.max(MIN_YT_RATIO, Math.min(MAX_YT_RATIO, maxByFloor));
  return Math.max(MIN_YT_RATIO, Math.min(effectiveMax, rawRatio));
}

function scheduleYouTubeResize(): void {
  if (resizeRaf) cancelAnimationFrame(resizeRaf);
  resizeRaf = requestAnimationFrame(() => {
    resizeRaf = 0;
    isDispatchingSyntheticResize = true;
    try {
      window.dispatchEvent(new Event('resize'));
    } finally {
      isDispatchingSyntheticResize = false;
    }
  });
}

function postToPanel(msg: ParentToPanelMessage): void {
  if (!iframeEl?.contentWindow) return;
  iframeEl.contentWindow.postMessage(msg, getExtensionOrigin());
}

function pushVideoState(video: HTMLVideoElement | null): void {
  if (!video) return;
  postToPanel({
    source: 'yapncode-host',
    type: 'VIDEO_STATE',
    currentTime: video.currentTime,
    paused: video.paused,
    title: getVideoTitle()
  });
}

function classifyPlaybackSource(now: number): PlaybackEventSource {
  if (now - lastPanelCmdAt <= PANEL_CMD_WINDOW_MS) {
    lastPanelCmdAt = 0;
    return 'yapncode-panel-cmd';
  }
  if (now - lastPlayerClickAt <= NATIVE_CLICK_WINDOW_MS) {
    lastPlayerClickAt = 0;
    return 'youtube-native-click';
  }
  return 'keyboard-or-external';
}

function logPlaybackTransition(eventType: 'play' | 'pause', video: HTMLVideoElement): void {
  const source = classifyPlaybackSource(performance.now());
  console.debug('[YapNCode:video]', {
    event: eventType,
    source,
    paused: video.paused,
    currentTime: Number(video.currentTime.toFixed(2)),
    videoId: currentVideoId
  });
}

function bindVideoListeners(): void {
  const video = getYouTubeVideo();
  if (!video) return;
  if (activeVideoEl !== video) {
    videoListenersAbort?.abort();
    videoListenersAbort = new AbortController();
    activeVideoEl = video;
    const { signal } = videoListenersAbort;

    video.addEventListener(
      'play',
      () => {
        logPlaybackTransition('play', video);
        pushVideoState(video);
      },
      { signal }
    );
    video.addEventListener(
      'pause',
      () => {
        logPlaybackTransition('pause', video);
        pushVideoState(video);
      },
      { signal }
    );
    video.addEventListener(
      'seeked',
      () => {
        pushVideoState(video);
      },
      { signal }
    );
  }
  pushVideoState(video);
}

let activeDragCancel: (() => void) | null = null;

function clearDragShield(): void {
  activeDragCancel?.();
  resizerEl?.classList.remove('dragging');
  dragShieldEl?.classList.remove('active');
}

function applyLayout(forceResize = false): void {
  const vw = window.innerWidth;
  const isWatch = Boolean(currentVideoId);
  const stacked = vw < STACK_BREAKPOINT_PX;
  const isFullscreen = Boolean(document.fullscreenElement);

  if (isFullscreen) {
    clearDragShield();
  }

  document.documentElement.classList.toggle('yapncode-fullscreen', isFullscreen);
  document.documentElement.classList.toggle('yapncode-stacked', stacked);
  document.documentElement.classList.toggle('yapncode-active', isWatch && isOpen && !isFullscreen);

  if (reopenPillEl) {
    reopenPillEl.classList.toggle('visible', isWatch && !isOpen && !isFullscreen);
  }

  let layoutSignature = `${isWatch}|${isOpen}|${isFullscreen}|${stacked}|${vw}`;

  if (!stacked) {
    const clamped = clampYoutubeRatio(splitRatio, vw);
    const ytPct = (clamped * 100).toFixed(2);
    const panelPct = ((1 - clamped) * 100).toFixed(2);
    layoutSignature += `|${ytPct}`;
    document.documentElement.style.setProperty('--ca-yt-width', `${ytPct}%`);
    document.documentElement.style.setProperty('--ca-panel-width', `${panelPct}%`);
    postToPanel({
      source: 'yapncode-host',
      type: 'LAYOUT_MODE',
      stacked: false,
      panelWidthPx: Math.round(vw * (1 - clamped))
    });
  } else {
    postToPanel({
      source: 'yapncode-host',
      type: 'LAYOUT_MODE',
      stacked: true,
      panelWidthPx: vw
    });
  }

  if (forceResize || layoutSignature !== lastLayoutSignature) {
    lastLayoutSignature = layoutSignature;
    scheduleYouTubeResize();
  }
}

async function persistLayoutState(): Promise<void> {
  try {
    await chrome.storage.local.set({
      [RATIO_STORAGE_KEY]: splitRatio,
      [OPEN_STORAGE_KEY]: isOpen
    });
  } catch {
    // Ignore storage errors if extension reloaded
  }
}

function resetLayout(): void {
  splitRatio = DEFAULT_RATIO;
  applyLayout(true);
  void persistLayoutState();
}

function setPanelOpen(nextOpen: boolean): void {
  isOpen = nextOpen;
  applyLayout(true);
  void persistLayoutState();
}

function ensureDomInjected(): void {
  if (hostEl) return;

  hostEl = document.createElement('div');
  hostEl.id = 'yapncode-host';

  resizerEl = document.createElement('div');
  resizerEl.id = 'yapncode-resizer';
  resizerEl.title = 'Drag to resize (double-click to reset 55/45)';
  resizerEl.setAttribute('role', 'separator');
  resizerEl.setAttribute('aria-label', 'Resize YouTube and YapNCode panels');

  iframeEl = document.createElement('iframe');
  iframeEl.id = 'yapncode-iframe';
  iframeEl.src = chrome.runtime.getURL('panel.html');
  iframeEl.allow = 'clipboard-write';
  iframeEl.title = 'YapNCode Editor';

  dragShieldEl = document.createElement('div');
  dragShieldEl.id = 'yapncode-drag-shield';

  reopenPillEl = document.createElement('button');
  reopenPillEl.id = 'yapncode-reopen-pill';
  reopenPillEl.type = 'button';
  reopenPillEl.innerHTML = '<span class="ca-dot"></span><span>YapNCode</span>';
  reopenPillEl.title = 'Open YapNCode (Alt+Shift+C)';
  reopenPillEl.addEventListener('click', () => setPanelOpen(true));

  hostEl.appendChild(resizerEl);
  hostEl.appendChild(iframeEl);
  document.documentElement.appendChild(hostEl);
  document.documentElement.appendChild(dragShieldEl);
  document.documentElement.appendChild(reopenPillEl);

  // Pointer-capture drag logic (works cleanly across cross-origin iframe)
  let dragging = false;
  activeDragCancel = () => {
    dragging = false;
  };

  resizerEl.addEventListener('pointerdown', (e: PointerEvent) => {
    if (e.button !== 0) return;
    dragging = true;
    resizerEl?.classList.add('dragging');
    dragShieldEl?.classList.add('active');
    resizerEl?.setPointerCapture(e.pointerId);
    e.preventDefault();
  });

  resizerEl.addEventListener('pointermove', (e: PointerEvent) => {
    if (!dragging) return;
    if (window.innerWidth < STACK_BREAKPOINT_PX) {
      const vh = window.innerHeight;
      const ytVh = Math.max(30, Math.min(72, (e.clientY / vh) * 100));
      document.documentElement.style.setProperty('--ca-stack-yt-height', `${ytVh.toFixed(1)}vh`);
      document.documentElement.style.setProperty('--ca-stack-panel-height', `${(100 - ytVh).toFixed(1)}vh`);
      scheduleYouTubeResize();
      return;
    }
    const raw = e.clientX / window.innerWidth;
    splitRatio = clampYoutubeRatio(raw, window.innerWidth);
    applyLayout();
  });

  const endDrag = (pointerId?: number) => {
    if (!dragging) {
      clearDragShield();
      return;
    }
    dragging = false;
    clearDragShield();
    if (typeof pointerId === 'number' && resizerEl?.hasPointerCapture(pointerId)) {
      resizerEl.releasePointerCapture(pointerId);
    }
    void persistLayoutState();
    scheduleYouTubeResize();
  };

  resizerEl.addEventListener('pointerup', (e: PointerEvent) => endDrag(e.pointerId));
  resizerEl.addEventListener('pointercancel', (e: PointerEvent) => endDrag(e.pointerId));
  resizerEl.addEventListener('dblclick', () => resetLayout());

  // Fail-safe drag-shield release so #yapncode-drag-shield can never remain stuck over the video
  window.addEventListener('pointerup', () => endDrag());
  window.addEventListener('blur', () => endDrag());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) endDrag();
  });

  // Stop any host-level keystrokes inside YapNCode chrome from triggering YouTube shortcuts
  document.addEventListener(
    'keydown',
    (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dragging) {
        endDrag();
      }
      if (e.altKey && e.shiftKey && e.code === 'KeyC') {
        e.preventDefault();
        e.stopPropagation();
        setPanelOpen(!isOpen);
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target && target.closest('#yapncode-host')) {
        e.stopPropagation();
      }
    },
    true
  );
}

function getYouTubeVideo(): HTMLVideoElement | null {
  return (
    document.querySelector<HTMLVideoElement>('video.html5-main-video') ||
    document.querySelector<HTMLVideoElement>('video')
  );
}

function handlePanelMessage(event: MessageEvent): void {
  if (event.origin !== getExtensionOrigin()) return;
  if (iframeEl?.contentWindow && event.source !== iframeEl.contentWindow) return;
  const data = event.data as PanelToParentMessage | undefined;
  if (!data || data.source !== 'yapncode-panel') return;

  if (data.type === 'PANEL_READY') {
    if (currentVideoId) {
      postToPanel({
        source: 'yapncode-host',
        type: 'VIDEO_CHANGED',
        videoId: currentVideoId,
        title: getVideoTitle()
      });
    }
    applyLayout();
    bindVideoListeners();
    return;
  }

  if (data.type === 'RESET_LAYOUT') {
    resetLayout();
    return;
  }

  if (data.type === 'HIDE_PANEL') {
    setPanelOpen(false);
    return;
  }

  const video = getYouTubeVideo();
  if (!video) return;
  bindVideoListeners();

  if (data.type === 'VIDEO_CMD') {
    if (data.action === 'togglePlay') {
      lastPanelCmdAt = performance.now();
      if (video.paused) {
        void video.play().catch(() => {});
      } else {
        video.pause();
      }
    } else if (data.action === 'seekBy' && typeof data.value === 'number') {
      video.currentTime = Math.max(0, Math.min(video.duration || Infinity, video.currentTime + data.value));
    } else if (data.action === 'seekTo' && typeof data.value === 'number') {
      video.currentTime = Math.max(0, data.value);
      if (video.paused) {
        lastPanelCmdAt = performance.now();
        void video.play().catch(() => {});
      }
    }
    pushVideoState(video);
    return;
  }

  if (data.type === 'GET_VIDEO_STATE') {
    pushVideoState(video);
  }
}

let bindVideoTimer: number | null = null;

function handleNavigation(): void {
  const nextVideoId = extractVideoId();
  const changed = nextVideoId !== currentVideoId;
  currentVideoId = nextVideoId;

  if (bindVideoTimer !== null) {
    window.clearTimeout(bindVideoTimer);
    bindVideoTimer = null;
  }

  if (currentVideoId) {
    ensureDomInjected();
    if (changed) {
      postToPanel({
        source: 'yapncode-host',
        type: 'VIDEO_CHANGED',
        videoId: currentVideoId,
        title: getVideoTitle()
      });
    }
    bindVideoTimer = window.setTimeout(() => {
      bindVideoTimer = null;
      if (currentVideoId) bindVideoListeners();
    }, 400);
  } else {
    videoListenersAbort?.abort();
    videoListenersAbort = null;
    activeVideoEl = null;
  }
  applyLayout();
}

async function init(): Promise<void> {
  try {
    const saved = await chrome.storage.local.get([RATIO_STORAGE_KEY, OPEN_STORAGE_KEY]);
    if (typeof saved[RATIO_STORAGE_KEY] === 'number') {
      splitRatio = saved[RATIO_STORAGE_KEY];
    }
    if (typeof saved[OPEN_STORAGE_KEY] === 'boolean') {
      isOpen = saved[OPEN_STORAGE_KEY];
    }
  } catch {
    // defaults apply
  }

  window.addEventListener('message', handlePanelMessage);

  // Passive click telemetry only: YouTube's native #movie_player click handler is the
  // sole owner of play/pause toggling (including its native 200ms dblclick debounce).
  document.addEventListener(
    'click',
    (e: MouseEvent) => {
      if (!currentVideoId || e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (!target || target.closest('#yapncode-host')) return;
      if (target.closest('#movie_player')) {
        lastPlayerClickAt = performance.now();
        bindVideoListeners();
      }
    },
    { capture: true, passive: true }
  );

  window.addEventListener('resize', () => {
    if (isDispatchingSyntheticResize) return;
    applyLayout();
  });
  document.addEventListener('fullscreenchange', () => applyLayout());
  document.addEventListener('yt-navigate-finish', () => handleNavigation());
  document.addEventListener('yt-page-data-updated', () => handleNavigation());
  window.addEventListener('popstate', () => handleNavigation());

  chrome.runtime.onMessage.addListener((msg: { type?: string }) => {
    if (msg?.type === 'YAPNCODE_TOGGLE') {
      if (extractVideoId()) {
        ensureDomInjected();
        setPanelOpen(!isOpen);
      }
    }
  });

  handleNavigation();
}

void init();
