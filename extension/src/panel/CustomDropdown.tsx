import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { IconCheck } from './HandDrawnIcons';
import { soundEngine } from './soundEngine';

export interface DropdownOption<T extends string = string> {
  value: T;
  label: string;
  description?: string;
  iconUrl?: string;
  isDefault?: boolean;
}

interface CustomDropdownProps<T extends string = string> {
  value: T;
  options: Array<DropdownOption<T>>;
  onChange: (value: T) => void;
  ariaLabel: string;
  ariaLabelledBy?: string;
  title?: string;
  disabled?: boolean;
  variant?: 'header' | 'settings';
  triggerClassName?: string;
  showDescriptionFooter?: boolean;
  testId?: string;
}

interface MenuPosition {
  top: number;
  left: number;
  width: number;
  flippedUp: boolean;
  ready: boolean;
}

export function CustomDropdown<T extends string = string>({
  value,
  options,
  onChange,
  ariaLabel,
  ariaLabelledBy,
  title,
  disabled = false,
  variant = 'settings',
  triggerClassName = '',
  showDescriptionFooter = false,
  testId
}: CustomDropdownProps<T>): React.ReactElement {
  const baseId = useId();
  const listboxId = `${baseId}-listbox`;
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const [open, setOpen] = useState(false);
  const selectedIdx = Math.max(
    0,
    options.findIndex((o) => o.value === value)
  );
  const [highlightedIdx, setHighlightedIdx] = useState<number>(selectedIdx);
  const [highlightRect, setHighlightRect] = useState<{ top: number; height: number; visible: boolean }>({
    top: 0,
    height: 32,
    visible: false
  });
  const [menuPos, setMenuPos] = useState<MenuPosition>({
    top: 0,
    left: 0,
    width: 180,
    flippedUp: false,
    ready: false
  });

  const activeOption = options[selectedIdx] ?? options[0];
  const highlightedOption = options[highlightedIdx] ?? activeOption;

  // Close menu if component becomes disabled
  useEffect(() => {
    if (disabled && open) {
      setOpen(false);
    }
  }, [disabled, open]);

  const updateMenuPosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 8;
    const gap = 6;
    const minW = variant === 'header' ? 176 : rect.width;
    const maxW = Math.max(140, vw - margin * 2);
    const width = Math.min(Math.max(rect.width, minW), maxW);

    const measuredHeight = menuRef.current?.offsetHeight ?? Math.min(300, options.length * 36 + (showDescriptionFooter ? 68 : 16));
    const spaceBelow = vh - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    const flippedUp = spaceBelow < measuredHeight + gap && spaceAbove > spaceBelow;

    let top = flippedUp ? rect.top - measuredHeight - gap : rect.bottom + gap;
    top = Math.max(margin, Math.min(top, vh - measuredHeight - margin));

    let left = rect.left;
    if (left + width > vw - margin) {
      left = Math.max(margin, vw - width - margin);
    }
    left = Math.max(margin, left);

    setMenuPos({ top, left, width, flippedUp, ready: true });
  }, [options.length, showDescriptionFooter, variant]);

  useLayoutEffect(() => {
    if (!open) return;
    setHighlightedIdx(selectedIdx);
    updateMenuPosition();
    const raf = window.requestAnimationFrame(updateMenuPosition);
    return () => window.cancelAnimationFrame(raf);
  }, [open, selectedIdx, updateMenuPosition]);

  // Update sliding highlight pill geometry whenever highlightedIdx or open changes
  useLayoutEffect(() => {
    if (!open) {
      setHighlightRect((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }
    const btn = optionRefs.current[highlightedIdx];
    const list = listRef.current;
    if (!btn || !list) return;
    setHighlightRect({
      top: btn.offsetTop,
      height: btn.offsetHeight,
      visible: true
    });
  }, [open, highlightedIdx, menuPos.width]);

  // Reposition on scroll/resize and close on outside click or Escape (capturing before Settings modal!)
  useEffect(() => {
    if (!open) return;

    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };

    const onKeyDownCapture = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        setHighlightedIdx((prev) => (prev + 1) % options.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        setHighlightedIdx((prev) => (prev - 1 + options.length) % options.length);
      } else if (e.key === 'Home') {
        e.preventDefault();
        e.stopPropagation();
        setHighlightedIdx(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        e.stopPropagation();
        setHighlightedIdx(options.length - 1);
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        const opt = options[highlightedIdx];
        if (opt) {
          soundEngine.playTick();
          onChange(opt.value);
          setOpen(false);
          triggerRef.current?.focus();
        }
      } else if (e.key === 'Tab') {
        setOpen(false);
      }
    };

    const onViewportChange = () => updateMenuPosition();

    window.addEventListener('mousedown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDownCapture, true);
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, true);
    return () => {
      window.removeEventListener('mousedown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDownCapture, true);
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
    };
  }, [open, options, highlightedIdx, onChange, updateMenuPosition]);

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
      if (!open) {
        e.preventDefault();
        soundEngine.playTick();
        setOpen(true);
      }
    }
  };

  const activeDescId = open ? `${baseId}-opt-${highlightedIdx}` : undefined;
  const triggerBaseClass =
    variant === 'header' ? 'ca-pill ca-lang-trigger' : 'ca-pill ca-settings-trigger ca-btn-accent-indigo';

  const menuPortal = open
    ? createPortal(
        <div
          ref={menuRef}
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel}
          className={`ca-lang-menu ca-dropdown-portal ${variant === 'settings' ? 'ca-settings-menu' : ''} ${
            menuPos.flippedUp ? 'ca-dropdown-flipped' : ''
          }`}
          style={{
            position: 'fixed',
            top: `${menuPos.top}px`,
            left: `${menuPos.left}px`,
            width: `${menuPos.width}px`,
            visibility: menuPos.ready ? 'visible' : 'hidden'
          }}
          data-testid={testId ? `${testId}-menu` : undefined}
        >
          <div className="ca-dropdown-list" ref={listRef}>
            {highlightRect.visible && (
              <span
                className="ca-dropdown-highlight"
                aria-hidden="true"
                style={{
                  transform: `translateY(${highlightRect.top}px)`,
                  height: `${highlightRect.height}px`
                }}
              />
            )}
            {options.map((opt, idx) => {
              const selected = opt.value === value;
              const highlighted = idx === highlightedIdx;
              return (
                <button
                  key={opt.value}
                  ref={(el) => {
                    optionRefs.current[idx] = el;
                  }}
                  id={`${baseId}-opt-${idx}`}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  tabIndex={-1}
                  className={`ca-lang-option ${variant === 'settings' && !showDescriptionFooter && opt.description ? 'ca-settings-option' : ''} ${
                    selected ? 'active' : ''
                  } ${highlighted ? 'highlighted' : ''}`}
                  onMouseEnter={() => setHighlightedIdx(idx)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                  }}
                  onClick={() => {
                    soundEngine.playTick();
                    onChange(opt.value);
                    setOpen(false);
                    triggerRef.current?.focus();
                  }}
                >
                  <span className="ca-lang-option-left">
                    {opt.iconUrl && <img src={opt.iconUrl} alt="" className="ca-file-icon" />}
                    {!showDescriptionFooter && opt.description ? (
                      <span className="ca-settings-opt-text">
                        <span>{opt.label}</span>
                        <span className="ca-settings-opt-desc">{opt.description}</span>
                      </span>
                    ) : (
                      <span>{opt.label}</span>
                    )}
                  </span>
                  <span className="ca-dropdown-opt-right">
                    {opt.isDefault && <span className="ca-dropdown-default-tag">default</span>}
                    {selected && (
                      <span className="ca-lang-check">
                        <IconCheck size={13} />
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
          {showDescriptionFooter && highlightedOption?.description && (
            <div className="ca-dropdown-desc-footer" aria-live="polite">
              {highlightedOption.description}
            </div>
          )}
        </div>,
        document.body
      )
    : null;

  return (
    <div className={variant === 'header' ? 'ca-lang-dropdown' : 'ca-settings-dropdown'}>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-activedescendant={activeDescId}
        aria-label={ariaLabelledBy ? undefined : ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-disabled={disabled || undefined}
        disabled={disabled}
        title={title}
        data-testid={testId}
        className={`${triggerBaseClass} ${triggerClassName}`.trim()}
        onKeyDown={handleTriggerKeyDown}
        onClick={() => {
          if (disabled) return;
          soundEngine.playTick();
          setOpen((v) => !v);
        }}
      >
        <span className="ca-dropdown-trigger-value">
          {activeOption?.iconUrl && <img src={activeOption.iconUrl} alt="" className="ca-file-icon" />}
          <span className="ca-dropdown-trigger-label">{activeOption?.label ?? ''}</span>
        </span>
        <svg className="ca-chevron" viewBox="0 0 12 12" fill="none" aria-hidden="true">
          <path
            d="M2.5 4.5L6 8L9.5 4.5"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      {menuPortal}
    </div>
  );
}
