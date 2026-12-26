import React, { useMemo, useState } from 'react';
import { formatClock, type FocusTimerController } from './FocusTimer';
import {
  DSA_68_CATEGORIES,
  DSA_68_PROBLEMS,
  buildJavaStarterForProblem,
  type Dsa68Problem
} from '../data/dsa68';
import { NEETCODE_150, NEETCODE_CATEGORIES, type NeetCodeProblem } from '../data/neetcode150';
import { PLACEMENT_PLAN_MODULES, PY_TO_JAVA_CHEATSHEET } from '../data/placementNotebook';
import type { StudyDeskState } from '../shared/types';
import { IconClose, IconExternal } from './HandDrawnIcons';
import { soundEngine } from './soundEngine';

type DeskTab = 'dsa68' | 'neetcode' | 'py2java' | 'plan' | 'todo';

interface StudyDeskDrawerProps {
  state: StudyDeskState;
  timer: FocusTimerController;
  onChange: (next: StudyDeskState) => void;
  onLoadStarter: (fileName: string, code: string) => void;
  onInsertSnippet: (javaSnippet: string) => void;
  onClose: () => void;
}

function buildJavaStarterForNeetCode(p: NeetCodeProblem): string {
  return `import java.util.*;

public class Main {
  // NeetCode #${p.id}: ${p.title} (${p.category} · ${p.difficulty})
  // https://leetcode.com/problems/${p.slug}/
  public static void main(String[] args) {
    Scanner sc = new Scanner(System.in);
    if (!sc.hasNext()) {
      System.out.println("Ready for NeetCode #${p.id}: ${p.title}");
      return;
    }
    String first = sc.nextLine();
    System.out.println("Input: " + first);
  }
}
`;
}

async function copyTextWithFallback(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below when iframe blocks navigator.clipboard
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    ta.style.pointerEvents = 'none';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export const StudyDeskDrawer: React.FC<StudyDeskDrawerProps> = ({
  state,
  timer,
  onChange,
  onLoadStarter,
  onInsertSnippet,
  onClose
}) => {
  const [tab, setTab] = useState<DeskTab>('dsa68');
  const [search, setSearch] = useState('');
  const [dsaCategory, setDsaCategory] = useState<string>('All');
  const [ncCategory, setNcCategory] = useState<string>('All');
  const [planTrack, setPlanTrack] = useState<string>('All');
  const [todoInput, setTodoInput] = useState('');
  const [mistakeTopic, setMistakeTopic] = useState('Java Syntax');
  const [mistakeNote, setMistakeNote] = useState('');
  const [copiedLog, setCopiedLog] = useState(false);
  const [insertedIdx, setInsertedIdx] = useState<number | null>(null);



  const dsa68Set = useMemo(() => new Set(state.dsa68Done), [state.dsa68Done]);
  const ncSet = useMemo(() => new Set(state.neetcodeDone), [state.neetcodeDone]);
  const planSet = useMemo(() => new Set(state.planDone), [state.planDone]);

  const toggleDsa68 = (id: number) => {
    soundEngine.playTick();
    const next = dsa68Set.has(id)
      ? state.dsa68Done.filter((x) => x !== id)
      : [...state.dsa68Done, id];
    if (!dsa68Set.has(id)) soundEngine.playSuccessChime();
    onChange({ ...state, dsa68Done: next });
  };

  const toggleNeetCode = (id: number) => {
    soundEngine.playTick();
    const next = ncSet.has(id)
      ? state.neetcodeDone.filter((x) => x !== id)
      : [...state.neetcodeDone, id];
    if (!ncSet.has(id)) soundEngine.playSuccessChime();
    onChange({ ...state, neetcodeDone: next });
  };

  const togglePlan = (id: string) => {
    soundEngine.playTick();
    const next = planSet.has(id)
      ? state.planDone.filter((x) => x !== id)
      : [...state.planDone, id];
    if (!planSet.has(id)) soundEngine.playSuccessChime();
    onChange({ ...state, planDone: next });
  };

  const addTodo = () => {
    const trimmed = todoInput.trim();
    if (!trimmed) return;
    soundEngine.playBookmarkSnap();
    onChange({
      ...state,
      todos: [
        { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, text: trimmed, done: false, createdAt: new Date().toISOString() },
        ...state.todos
      ]
    });
    setTodoInput('');
  };

  const addMistake = () => {
    const trimmed = mistakeNote.trim();
    if (!trimmed) return;
    soundEngine.playTick();
    onChange({
      ...state,
      mistakes: [
        { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, topic: mistakeTopic.trim() || 'General', note: trimmed, createdAt: new Date().toISOString() },
        ...state.mistakes
      ]
    });
    setMistakeNote('');
  };

  const copyEndSessionLog = () => {
    soundEngine.playSuccessChime();
    const summary = [
      `=== YapNCode Placement Session Log (${new Date().toLocaleDateString()}) ===`,
      `68 Fresher DSA: ${state.dsa68Done.length} / 68 done`,
      `NeetCode 150: ${state.neetcodeDone.length} / 150 done`,
      `Placement Plan Modules: ${state.planDone.length} / ${PLACEMENT_PLAN_MODULES.length} done`,
      `Mistake Log (${state.mistakes.length}):`,
      ...state.mistakes.slice(0, 10).map((m) => `  - [${m.topic}] ${m.note}`),
      `Open To-Dos:`,
      ...state.todos.filter((t) => !t.done).map((t) => `  - [ ] ${t.text}`)
    ].join('\n');
    void (async () => {
      const ok = await copyTextWithFallback(summary);
      if (ok) {
        setCopiedLog(true);
        window.setTimeout(() => setCopiedLog(false), 1800);
      }
    })();
  };

  const q = search.trim().toLowerCase();
  const qNum = q.replace(/^#/, '');

  const filtered68 = useMemo(
    () =>
      DSA_68_PROBLEMS.filter((p) => {
        const catMatch = dsaCategory === 'All' || p.category === dsaCategory;
        if (!catMatch) return false;
        return (
          !q ||
          p.title.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          p.patternCue.toLowerCase().includes(q) ||
          String(p.id) === qNum
        );
      }),
    [dsaCategory, q, qNum]
  );

  const filteredNC = useMemo(
    () =>
      NEETCODE_150.filter(
        (p) =>
          (ncCategory === 'All' || p.category === ncCategory) &&
          (!q ||
            p.title.toLowerCase().includes(q) ||
            p.category.toLowerCase().includes(q) ||
            p.difficulty.toLowerCase() === q ||
            String(p.id) === qNum)
      ),
    [ncCategory, q, qNum]
  );

  const filteredCheat = useMemo(
    () =>
      PY_TO_JAVA_CHEATSHEET.filter(
        (r) =>
          !q ||
          r.topic.toLowerCase().includes(q) ||
          r.python.toLowerCase().includes(q) ||
          r.java.toLowerCase().includes(q) ||
          r.section.toLowerCase().includes(q)
      ),
    [q]
  );

  const filteredPlan = useMemo(
    () =>
      PLACEMENT_PLAN_MODULES.filter(
        (m) =>
          (planTrack === 'All' || m.track === planTrack) &&
          (!q || m.title.toLowerCase().includes(q) || m.topics.toLowerCase().includes(q) || m.day.toLowerCase().includes(q))
      ),
    [planTrack, q]
  );

  const handleLoad68 = (p: Dsa68Problem) => {
    soundEngine.playBookmarkSnap();
    onLoadStarter('Main.java', buildJavaStarterForProblem(p));
    onClose();
  };

  const handleLoadNeetCode = (p: NeetCodeProblem) => {
    soundEngine.playBookmarkSnap();
    onLoadStarter('Main.java', buildJavaStarterForNeetCode(p));
    onClose();
  };

  const timerDisplay = formatClock(timer.mode === 'timer' ? timer.timerSec : timer.stopwatchSec);

  return (
    <div className="ca-drawer-backdrop" role="dialog" aria-modal="true" aria-label="Study Desk" onClick={onClose}>
      <div className="ca-drawer" onClick={(e) => e.stopPropagation()}>
        <div className="ca-drawer-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <h2 style={{ margin: 0, fontSize: 15 }}>Study Desk · Placement Java</h2>
            <span className="ca-mini-badge" title="68 DSA completed">{state.dsa68Done.length}/68</span>
            <span className="ca-mini-badge" title="NeetCode 150 completed">{state.neetcodeDone.length}/150</span>
            <span className="ca-mini-badge" title="Placement Plan modules completed">
              {state.planDone.length}/{PLACEMENT_PLAN_MODULES.length}
            </span>
          </div>
          <button
            type="button"
            className="ca-pill ca-pill-icon"
            onClick={onClose}
            aria-label="Close Study Desk"
            title="Close Study Desk"
          >
            <IconClose size={12} />
          </button>
        </div>

        {/* 5-Tab Segmented Nav */}
        <div className="ca-desk-tabs" role="tablist">
          {([
            ['dsa68', '68 DSA'],
            ['neetcode', 'NeetCode 150'],
            ['py2java', 'Py → Java'],
            ['plan', 'Placement Plan'],
            ['todo', 'To-Do & Log']
          ] as Array<[DeskTab, string]>).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className={`ca-pill ca-desk-tab ${tab === id ? 'active' : ''}`}
              onClick={() => {
                soundEngine.playTick();
                setTab(id);
                setSearch('');
              }}
            >
              {label}
            </button>
          ))}
        </div>

        {tab !== 'todo' && (
          <div className="ca-desk-search" style={{ position: 'relative' }}>
            <input
              className="ca-input"
              style={{ width: '100%', paddingRight: search ? 30 : undefined }}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                tab === 'dsa68'
                  ? 'Search 68 problems by title, category, or #number...'
                  : tab === 'neetcode'
                    ? 'Search NeetCode 150 by title, #number, or difficulty...'
                    : tab === 'py2java'
                      ? 'Search Python syntax (e.g., Counter, slice, heap, split)...'
                      : 'Search TERV / SYASAN topics or Day...'
              }
            />
            {search && (
              <button
                type="button"
                className="ca-tab-close"
                aria-label="Clear search"
                onClick={() => setSearch('')}
                style={{ position: 'absolute', right: 20, top: '50%', transform: 'translateY(-35%)' }}
              >
                <IconClose size={11} />
              </button>
            )}
          </div>
        )}

        <div className="ca-desk-body">
          {/* TAB 1: 68 FRESHER DSA PROBLEMS (Strictly ordered #1 -> #68) */}
          {tab === 'dsa68' && (
            <>
              <div className="ca-chip-row">
                <button
                  type="button"
                  className={`ca-cat-filter ${dsaCategory === 'All' ? 'active' : ''}`}
                  onClick={() => {
                    soundEngine.playTick();
                    setDsaCategory('All');
                  }}
                >
                  All (68)
                </button>
                {DSA_68_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    className={`ca-cat-filter ${dsaCategory === cat ? 'active' : ''}`}
                    onClick={() => {
                      soundEngine.playTick();
                      setDsaCategory(cat);
                    }}
                  >
                    {cat}
                  </button>
                ))}
              </div>
              <div className="ca-desk-list">
                {filtered68.length === 0 ? (
                  <div className="ca-desk-card">
                    <p className="ca-cue-text" style={{ margin: 0 }}>
                      No matching 68 DSA problems found. Try clearing your search or category filter.
                    </p>
                  </div>
                ) : (
                  filtered68.map((p) => {
                    const done = dsa68Set.has(p.id);
                    return (
                      <div key={p.id} className={`ca-desk-card ${done ? 'done' : ''}`}>
                        <div className="ca-desk-card-top">
                          <label className="ca-check-label">
                            <input type="checkbox" checked={done} onChange={() => toggleDsa68(p.id)} />
                            <span>
                              <strong>#{p.id}</strong> {p.title}
                            </span>
                          </label>
                          <span className="ca-cat-chip">{p.category}</span>
                        </div>
                        <div className="ca-desk-card-body">
                          <p className="ca-cue-text">{p.patternCue}</p>
                          <button
                            type="button"
                            className="ca-pill ca-mini-btn ca-starter-btn"
                            onClick={() => handleLoad68(p)}
                          >
                            Load Java
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </>
          )}

          {/* TAB 2: NEETCODE 150 */}
          {tab === 'neetcode' && (
            <>
              <div className="ca-chip-row">
                <button
                  type="button"
                  className={`ca-cat-filter ${ncCategory === 'All' ? 'active' : ''}`}
                  onClick={() => {
                    soundEngine.playTick();
                    setNcCategory('All');
                  }}
                >
                  All (150)
                </button>
                {NEETCODE_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    className={`ca-cat-filter ${ncCategory === cat ? 'active' : ''}`}
                    onClick={() => {
                      soundEngine.playTick();
                      setNcCategory(cat);
                    }}
                  >
                    {cat}
                  </button>
                ))}
              </div>
              <div className="ca-desk-list">
                {filteredNC.length === 0 ? (
                  <div className="ca-desk-card">
                    <p className="ca-cue-text" style={{ margin: 0 }}>
                      No matching NeetCode 150 problems found.
                    </p>
                  </div>
                ) : (
                  filteredNC.map((p) => {
                    const done = ncSet.has(p.id);
                    return (
                      <div key={p.id} className={`ca-desk-card compact ${done ? 'done' : ''}`}>
                        <label className="ca-check-label" style={{ flex: 1 }}>
                          <input type="checkbox" checked={done} onChange={() => toggleNeetCode(p.id)} />
                          <span>
                            <strong>#{p.id}</strong> {p.title}
                          </span>
                        </label>
                        <span className={`ca-diff ${p.difficulty.toLowerCase()}`}>{p.difficulty}</span>
                        <button
                          type="button"
                          className="ca-pill ca-mini-btn"
                          onClick={() => handleLoadNeetCode(p)}
                          title={`Load Java starter for ${p.title}`}
                        >
                          Starter
                        </button>
                        <a
                          className="ca-pill ca-mini-btn"
                          href={`https://leetcode.com/problems/${p.slug}/`}
                          target="_blank"
                          rel="noreferrer"
                          title={`Open ${p.title} on LeetCode`}
                        >
                          <span>LC</span><IconExternal size={11} />
                        </a>
                      </div>
                    );
                  })
                )}
              </div>
            </>
          )}

          {/* TAB 3: PYTHON -> JAVA CHEATSHEET (from Placement Java Notebook) */}
          {tab === 'py2java' && (
            <div className="ca-desk-list">
              {filteredCheat.length === 0 ? (
                <div className="ca-desk-card">
                  <p className="ca-cue-text" style={{ margin: 0 }}>
                    No matching Python → Java syntax rows found.
                  </p>
                </div>
              ) : (
                filteredCheat.map((row, idx) => (
                  <div key={`${row.section}-${row.topic}`} className="ca-desk-card">
                    <div className="ca-desk-card-top">
                      <strong>{row.topic}</strong>
                      <span className="ca-cat-chip">{row.section}</span>
                    </div>
                    <div className="ca-cheat-grid">
                      <div>
                        <div className="ca-cheat-label">Python</div>
                        <pre className="ca-cheat-code">{row.python}</pre>
                      </div>
                      <div>
                        <div className="ca-cheat-label">Java</div>
                        <pre className="ca-cheat-code java">{row.java}</pre>
                      </div>
                    </div>
                    <div className="ca-desk-card-actions">
                      <span className="ca-cue-text" style={{ margin: 0 }}>{row.whenToUse}</span>
                      <button
                        type="button"
                        className={`ca-pill ca-mini-btn ${insertedIdx === idx ? 'ca-btn-accent-mint active' : 'ca-btn-accent-mint'}`}
                        onClick={() => {
                          soundEngine.playBookmarkSnap();
                          onInsertSnippet(row.java);
                          setInsertedIdx(idx);
                          window.setTimeout(() => {
                            setInsertedIdx((cur) => (cur === idx ? null : cur));
                          }, 1500);
                        }}
                      >
                        {insertedIdx === idx ? '✓ Inserted' : '+ Insert'}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 4: PLACEMENT PLAN (TERV PRO + SYASAN + 60s MCQ / 25m Focus Timer) */}
          {tab === 'plan' && (
            <>
              <div className="ca-timer-bar">
                <div>
                  <div style={{ fontSize: 11, color: 'var(--ca-text-2)', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span>{timer.mode === 'timer' ? 'MCQ / Focus Timer' : 'Focus Stopwatch'}</span>
                    {timer.running && <span className="ca-timer-sync-pill">Live in top bar</span>}
                  </div>
                  <div className="ca-timer-clock">{timerDisplay}</div>
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className={`ca-pill ca-mini-btn ${timer.mode === 'timer' && timer.timerPresetSec === 60 ? 'active' : ''}`}
                    onClick={() => timer.selectPreset(60)}
                  >
                    60s MCQ
                  </button>
                  <button
                    type="button"
                    className={`ca-pill ca-mini-btn ${timer.mode === 'timer' && timer.timerPresetSec === 25 * 60 ? 'active' : ''}`}
                    onClick={() => timer.selectPreset(25 * 60)}
                  >
                    25m Focus
                  </button>
                  <button
                    type="button"
                    className={`ca-pill ca-mini-btn ${timer.mode === 'stopwatch' ? 'active' : ''}`}
                    onClick={() => timer.setMode('stopwatch')}
                  >
                    Stopwatch
                  </button>
                  <button
                    type="button"
                    className="ca-pill ca-mini-btn"
                    onClick={timer.reset}
                  >
                    Reset
                  </button>
                  <button
                    type="button"
                    className="ca-pill ca-pill-run ca-mini-btn"
                    data-testid="prep-timer-start-pause"
                    onClick={timer.toggleRunning}
                  >
                    {timer.running ? 'Pause' : 'Start'}
                  </button>
                </div>
              </div>

              <div className="ca-chip-row">
                {['All', 'TERV Tech (12d)', 'SYASAN Aptitude (12d)', 'TERV Non-Tech (12d)'].map((tr) => (
                  <button
                    key={tr}
                    type="button"
                    className={`ca-cat-filter ${planTrack === tr ? 'active' : ''}`}
                    onClick={() => {
                      soundEngine.playTick();
                      setPlanTrack(tr);
                    }}
                  >
                    {tr}
                  </button>
                ))}
              </div>

              <div className="ca-desk-list">
                {filteredPlan.length === 0 ? (
                  <div className="ca-desk-card">
                    <p className="ca-cue-text" style={{ margin: 0 }}>
                      No matching Placement Plan modules found.
                    </p>
                  </div>
                ) : (
                  filteredPlan.map((m) => {
                    const done = planSet.has(m.id);
                    return (
                      <div key={m.id} className={`ca-desk-card ${done ? 'done' : ''}`}>
                        <div className="ca-desk-card-top">
                          <label className="ca-check-label">
                            <input type="checkbox" checked={done} onChange={() => togglePlan(m.id)} />
                            <span>
                              <strong>{m.day}</strong> · {m.title}
                            </span>
                          </label>
                          {m.weakFocus && <span className="ca-focus-chip">Weak Focus</span>}
                        </div>
                        <p className="ca-cue-text">{m.topics}</p>
                      </div>
                    );
                  })
                )}
              </div>
            </>
          )}

          {/* TAB 5: MOCHI TO-DO + MISTAKE LOG + END SESSION EXPORT */}
          {tab === 'todo' && (
            <div className="ca-desk-list">
              <div className="ca-desk-card">
                <div className="ca-desk-card-top">
                  <strong>Study To-Dos</strong>
                  <button
                    type="button"
                    className={`ca-pill ca-mini-btn ${copiedLog ? 'ca-btn-accent-mint active' : 'ca-btn-accent-cyan'}`}
                    onClick={copyEndSessionLog}
                  >
                    {copiedLog ? '✓ Copied END Log' : 'Copy END Log'}
                  </button>
                </div>
                <div style={{ display: 'flex', gap: 6, margin: '8px 0' }}>
                  <input
                    className="ca-input"
                    style={{ flex: 1 }}
                    value={todoInput}
                    onChange={(e) => setTodoInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && addTodo()}
                    placeholder="Add a study task (e.g., #17 Rotate by k in Java)..."
                  />
                  <button type="button" className="ca-pill ca-pill-run" onClick={addTodo}>
                    Add
                  </button>
                </div>
                {state.todos.length === 0 ? (
                  <p className="ca-cue-text" style={{ margin: '4px 0 0' }}>No open tasks — add a study goal above.</p>
                ) : (
                  state.todos.map((t) => (
                    <div key={t.id} className="ca-todo-row">
                      <label className="ca-check-label" style={{ flex: 1 }}>
                        <input
                          type="checkbox"
                          checked={t.done}
                          onChange={() => {
                            soundEngine.playTick();
                            onChange({
                              ...state,
                              todos: state.todos.map((x) => (x.id === t.id ? { ...x, done: !x.done } : x))
                            });
                          }}
                        />
                        <span style={{ textDecoration: t.done ? 'line-through' : 'none', opacity: t.done ? 0.55 : 1 }}>
                          {t.text}
                        </span>
                      </label>
                      <button
                        type="button"
                        className="ca-tab-close"
                        aria-label="Delete task"
                        onClick={() =>
                          onChange({ ...state, todos: state.todos.filter((x) => x.id !== t.id) })
                        }
                      >
                        <IconClose size={11} />
                      </button>
                    </div>
                  ))
                )}
              </div>

              <div className="ca-desk-card">
                <strong>Java & Aptitude Mistake Log</strong>
                <div style={{ display: 'flex', gap: 6, margin: '8px 0' }}>
                  <input
                    className="ca-input"
                    style={{ width: 115 }}
                    value={mistakeTopic}
                    onChange={(e) => setMistakeTopic(e.target.value)}
                    placeholder="Topic"
                  />
                  <input
                    className="ca-input"
                    style={{ flex: 1 }}
                    value={mistakeNote}
                    onChange={(e) => setMistakeNote(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && addMistake()}
                    placeholder="e.g., Used == instead of .equals() on String"
                  />
                  <button type="button" className="ca-pill" onClick={addMistake}>
                    Log
                  </button>
                </div>
                {state.mistakes.length === 0 ? (
                  <p className="ca-cue-text">Log syntax slips or Quant traps here to review before SkillRack tests.</p>
                ) : (
                  state.mistakes.map((m) => (
                    <div key={m.id} className="ca-todo-row">
                      <span style={{ flex: 1, fontSize: 12 }}>
                        <strong style={{ color: '#ffb340' }}>[{m.topic}]</strong> {m.note}
                      </span>
                      <button
                        type="button"
                        className="ca-tab-close"
                        aria-label="Delete mistake"
                        onClick={() =>
                          onChange({ ...state, mistakes: state.mistakes.filter((x) => x.id !== m.id) })
                        }
                      >
                        <IconClose size={11} />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
