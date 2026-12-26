import React from 'react';
import { MorphIcon } from 'morphicons/react';
import {
  Bookmark as LucideBookmark,
  BookmarkCheck as LucideBookmarkCheck,
  Check as LucideCheck,
  Folder as LucideFolder,
  FolderOpen as LucideFolderOpen,
  Square as LucideSquare,
  X as LucideX
} from 'lucide';

export interface IconProps {
  size?: number;
  className?: string;
  /** Render solid dark ink inside the green Run / Play capsule pills */
  mono?: boolean;
}

/**
 * Clean 24x24 Lucide-style stroke icons (2px grid, rounded caps/joins).
 * All icons inherit `currentColor` so they stay neutral monochrome at rest
 * and receive a single solid accent token only when active.
 */
const strokeSvg = (size: number, className?: string) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  className: className ? `ca-svg-icon ${className}` : 'ca-svg-icon',
  'aria-hidden': true as const
});

export const IconNotebook: React.FC<IconProps> = ({ size = 15, className }) => (
  <svg {...strokeSvg(size, className)}>
    <path d="M5 4.5A2.5 2.5 0 0 1 7.5 2H19v18H7.5A2.5 2.5 0 0 0 5 22V4.5Z" />
    <path d="M5 19.5A2.5 2.5 0 0 1 7.5 17H19" />
    <path d="M9.5 7h5.5M9.5 11h4" />
  </svg>
);

export const IconFolder: React.FC<IconProps> = ({ size = 15, className }) => (
  <svg {...strokeSvg(size, className)}>
    <path d="M3 7a2 2 0 0 1 2-2h4.2a2 2 0 0 1 1.5.7L12 7.2h7a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" />
  </svg>
);

export const IconBookmark: React.FC<IconProps> = ({ size = 14, className }) => (
  <svg {...strokeSvg(size, className)}>
    <path d="M6 4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v17l-6-4-6 4V4Z" />
  </svg>
);

export const IconDryRunFlow: React.FC<IconProps> = ({ size = 14, className }) => (
  <svg {...strokeSvg(size, className)}>
    <circle cx="6" cy="6" r="2.4" />
    <circle cx="18" cy="12" r="2.4" />
    <circle cx="6" cy="18" r="2.4" />
    <path d="M8.4 7.2l7.2 3.6M15.6 13.2l-7.2 3.6" />
  </svg>
);

export const IconRewind5: React.FC<IconProps> = ({ size = 15, className }) => (
  <svg {...strokeSvg(size, className)}>
    <path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 9" />
    <path d="M4.5 4.5V9H9" />
    <path d="M13.6 9.8h-2.6v2.1h1.6a1.4 1.4 0 0 1 0 2.8H11" strokeWidth={1.75} />
  </svg>
);

export const IconPlay: React.FC<IconProps> = ({ size = 14, className }) => (
  <svg {...strokeSvg(size, className)}>
    <path
      d="M7 5.2c0-.9 1-1.4 1.8-.9l10 6.8c.7.5.7 1.5 0 2l-10 6.8c-.8.5-1.8 0-1.8-.9V5.2Z"
      fill="currentColor"
    />
  </svg>
);

export const IconPause: React.FC<IconProps> = ({ size = 14, className }) => (
  <svg {...strokeSvg(size, className)}>
    <rect x="6" y="4.5" width="4" height="15" rx="1.4" fill="currentColor" />
    <rect x="14" y="4.5" width="4" height="15" rx="1.4" fill="currentColor" />
  </svg>
);

export const IconDownload: React.FC<IconProps> = ({ size = 14, className }) => (
  <svg {...strokeSvg(size, className)}>
    <path d="M12 4v11" />
    <path d="M8 11l4 4 4-4" />
    <path d="M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
  </svg>
);

export const IconSettings: React.FC<IconProps> = ({ size = 15, className }) => (
  <svg {...strokeSvg(size, className)}>
    <path d="M10.2 2.4h3.6l.6 2.5c.6.2 1.2.4 1.8.8l2.2-1.3 2.5 2.5-1.3 2.2c.4.6.6 1.2.8 1.8l2.5.6v3.6l-2.5.6c-.2.6-.4 1.2-.8 1.8l1.3 2.2-2.5 2.5-2.2-1.3c-.6.4-1.2.6-1.8.8l-.6 2.5h-3.6l-.6-2.5c-.6-.2-1.2-.4-1.8-.8l-2.2 1.3-2.5-2.5 1.3-2.2c-.4-.6-.6-1.2-.8-1.8l-2.5-.6v-3.6l2.5-.6c.2-.6.4-1.2.8-1.8L3.1 6.9l2.5-2.5 2.2 1.3c.6-.4 1.2-.6 1.8-.8l.6-2.5Z" />
    <circle cx="12" cy="12" r="3" stroke="#38bdf8" />
  </svg>
);

export const IconClose: React.FC<IconProps> = ({ size = 12, className }) => (
  <svg {...strokeSvg(size, className)} strokeWidth={2.1}>
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);

export const IconPlus: React.FC<IconProps> = ({ size = 14, className }) => (
  <svg {...strokeSvg(size, className)} strokeWidth={2.1}>
    <path d="M12 5v14M5 12h14" />
  </svg>
);

export const IconWrap: React.FC<IconProps> = ({ size = 13, className }) => (
  <svg {...strokeSvg(size, className)}>
    <path d="M3.5 6.5h17M3.5 12h13.5a3 3 0 0 1 0 6H12" />
    <path d="M14.2 15.6L11.6 18l2.6 2.4M3.5 18h4.2" />
  </svg>
);

export const IconPencil: React.FC<IconProps> = ({ size = 12, className }) => (
  <svg {...strokeSvg(size, className)}>
    <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4L16.5 3.5Z" />
  </svg>
);

export const IconStepBack: React.FC<IconProps> = ({ size = 13, className }) => (
  <svg {...strokeSvg(size, className)} strokeWidth={2.1}>
    <path d="M15 6l-6 6 6 6" />
  </svg>
);

export const IconStepNext: React.FC<IconProps> = ({ size = 13, className }) => (
  <svg {...strokeSvg(size, className)} strokeWidth={2.1}>
    <path d="M9 6l6 6-6 6" />
  </svg>
);

export const IconFirst: React.FC<IconProps> = ({ size = 13, className }) => (
  <svg {...strokeSvg(size, className)} strokeWidth={2.1}>
    <path d="M6.5 6v12" />
    <path d="M17.5 6l-6.5 6 6.5 6" />
  </svg>
);

export const IconLast: React.FC<IconProps> = ({ size = 13, className }) => (
  <svg {...strokeSvg(size, className)} strokeWidth={2.1}>
    <path d="M17.5 6v12" />
    <path d="M6.5 6l6.5 6-6.5 6" />
  </svg>
);

export const IconCheck: React.FC<IconProps> = ({ size = 13, className }) => (
  <svg {...strokeSvg(size, className)} strokeWidth={2.2}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);

export const IconRefresh: React.FC<IconProps> = ({ size = 13, className }) => (
  <svg {...strokeSvg(size, className)}>
    <path d="M4.5 11.5A7.5 7.5 0 0 1 17.8 7l1.7 1.8" />
    <path d="M19.5 4.5v4.3h-4.3" />
    <path d="M19.5 12.5A7.5 7.5 0 0 1 6.2 17L4.5 15.2" />
    <path d="M4.5 19.5v-4.3h4.3" />
  </svg>
);

export const IconExternal: React.FC<IconProps> = ({ size = 13, className }) => (
  <svg {...strokeSvg(size, className)}>
    <path d="M14 4h6v6" />
    <path d="M10 14L20 4" />
    <path d="M19 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h5" />
  </svg>
);

export const IconStudyBook = IconNotebook;
export const IconFolderSync = IconFolder;
export const IconDownloadZip = IconDownload;

const MORPH_SPRING = { stiffness: 360, damping: 27 } as const;

export type RunMorphState = 'idle' | 'running' | 'success' | 'error';

/** Exact v2.8.0 rounded solid Play triangle & Pause bars geometry (24x24 grid) */
const V28_PLAY_D =
  'M7 5.2c0-.9 1-1.4 1.8-.9l10 6.8c.7.5.7 1.5 0 2l-10 6.8c-.8.5-1.8 0-1.8-.9V5.2Z';
const V28_PAUSE_NODE: [string, Record<string, string | number>][] = [
  ['rect', { x: 6, y: 4.5, width: 4, height: 15, rx: 1.5 }],
  ['rect', { x: 14, y: 4.5, width: 4, height: 15, rx: 1.5 }]
];

/** Interruptible morph: v2.8.0 solid Play -> Stop (Square) -> Check / X */
export const MorphRunIcon: React.FC<{ state: RunMorphState; size?: number; className?: string }> = ({
  state,
  size = 13,
  className
}) => {
  const icon =
    state === 'running'
      ? LucideSquare
      : state === 'success'
        ? LucideCheck
        : state === 'error'
          ? LucideX
          : V28_PLAY_D;
  const filled = state === 'idle' || state === 'running';
  return (
    <MorphIcon
      icon={icon}
      size={size}
      fill={filled ? 'currentColor' : 'none'}
      strokeWidth={filled ? 1.9 : 2.2}
      spring={MORPH_SPRING}
      reducedMotion="user"
      className={className ? `ca-svg-icon ca-morph-icon ${className}` : 'ca-svg-icon ca-morph-icon'}
    />
  );
};

/** Interruptible morph: v2.8.0 solid rounded Play <-> Pause */
export const MorphPlayPauseIcon: React.FC<{ playing: boolean; size?: number; className?: string }> = ({
  playing,
  size = 13,
  className
}) => (
  <MorphIcon
    icon={playing ? V28_PAUSE_NODE : V28_PLAY_D}
    size={size}
    fill="currentColor"
    strokeWidth={1.9}
    spring={MORPH_SPRING}
    reducedMotion="user"
    className={className ? `ca-svg-icon ca-morph-icon ${className}` : 'ca-svg-icon ca-morph-icon'}
  />
);

/** Interruptible Lucide morph: Folder <-> FolderOpen */
export const MorphFolderIcon: React.FC<{ open: boolean; size?: number; className?: string }> = ({
  open,
  size = 14,
  className
}) => (
  <MorphIcon
    icon={open ? LucideFolderOpen : LucideFolder}
    size={size}
    strokeWidth={2}
    spring={MORPH_SPRING}
    reducedMotion="user"
    className={className ? `ca-svg-icon ca-morph-icon ${className}` : 'ca-svg-icon ca-morph-icon'}
  />
);

/** Bookmark <-> Bookmarked with center-out clip-path radial fill & inner cutout settle */
export const MorphBookmarkIcon: React.FC<{ bookmarked: boolean; size?: number; className?: string }> = ({
  bookmarked,
  size = 14,
  className
}) => (
  <span
    className={`ca-fill-icon ${bookmarked ? 'is-filled' : ''} ${className ?? ''}`.trim()}
    style={{ width: size, height: size }}
    aria-hidden="true"
  >
    <span className="ca-fill-plate" />
    <MorphIcon
      icon={bookmarked ? LucideBookmarkCheck : LucideBookmark}
      size={size}
      strokeWidth={2}
      spring={MORPH_SPRING}
      reducedMotion="user"
      className="ca-svg-icon ca-morph-icon ca-fill-cutout"
    />
  </span>
);

/** Colorful SVG toggle icon for Dry Run layout: Vertical (stacked) vs Horizontal (side-by-side) */
export const IconDryRunLayout: React.FC<{ mode: 'vertical' | 'horizontal'; size?: number }> = ({
  mode,
  size = 14
}) =>
  mode === 'vertical' ? (
    <svg
      width={size}
      height={size}
      viewBox="0 0 18 18"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="ca-svg-icon ca-layout-svg"
      aria-hidden="true"
    >
      <rect x="1.75" y="1.75" width="14.5" height="14.5" rx="3.2" stroke="rgba(255,255,255,0.52)" strokeWidth="1.3" />
      <rect x="3.4" y="3.4" width="11.2" height="4.8" rx="1.6" fill="#0A84FF" />
      <line x1="5.2" y1="5.8" x2="9.6" y2="5.8" stroke="#E0F2FE" strokeWidth="1.2" strokeLinecap="round" />
      <rect x="3.4" y="9.8" width="11.2" height="4.8" rx="1.6" fill="#34D399" />
      <line x1="5.2" y1="12.2" x2="11.8" y2="12.2" stroke="#ECFDF5" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  ) : (
    <svg
      width={size}
      height={size}
      viewBox="0 0 18 18"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="ca-svg-icon ca-layout-svg"
      aria-hidden="true"
    >
      <rect x="1.75" y="1.75" width="14.5" height="14.5" rx="3.2" stroke="rgba(255,255,255,0.52)" strokeWidth="1.3" />
      <rect x="3.4" y="3.4" width="4.8" height="11.2" rx="1.6" fill="#A855F7" />
      <line x1="4.7" y1="6.4" x2="6.9" y2="6.4" stroke="#F3E8FF" strokeWidth="1.2" strokeLinecap="round" />
      <line x1="4.7" y1="9.6" x2="6.6" y2="9.6" stroke="#D8B4FE" strokeWidth="1.2" strokeLinecap="round" />
      <rect x="9.8" y="3.4" width="4.8" height="11.2" rx="1.6" fill="#38BDF8" />
      <line x1="11.1" y1="6.4" x2="13.3" y2="6.4" stroke="#E0F2FE" strokeWidth="1.2" strokeLinecap="round" />
      <line x1="11.1" y1="9.6" x2="13.0" y2="9.6" stroke="#BAE6FD" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
