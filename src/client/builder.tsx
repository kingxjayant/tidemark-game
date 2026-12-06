import { useCallback, useMemo, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { BeachBlueprint, BeachSummary, Obstacle } from '../shared/community';
import { BEACH_LIMITS, blankBlueprint, checkBlueprint, configForBeach } from '../shared/community';
import type { BeachListResponse } from '../shared/communityApi';
import { BUILD_SECONDS, COLS, draw, makeGame, makeView, pourStep, callTide, stepParticles, tideStep, TICK_MS, type Game } from './engine';
import { useEffect, useRef } from 'react';

const W = 560;
const H = 240;
const SCALE = 10;
const GROUND = 200;

function BeachPreview({ beach, label }: { beach: BeachBlueprint; label?: string }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const cfg = useMemo(() => configForBeach(beach, 'preview'), [beach]);
  const g = useMemo(() => {
    const game = makeGame(cfg);
    // drop a reference castle so creators can judge scale
    game.pours = [{ c: 10, a: 120 }, { c: 22, a: 160 }, { c: 34, a: 120 }];
    game.sand = (() => {
      const s = new Array<number>(COLS).fill(0);
      for (const p of game.pours) s[p.c]! += p.a;
      return s;
    })();
    return game;
  }, [cfg]);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const v = makeView(W, H);
    v.scale = SCALE;
    v.ox = (W - COLS * SCALE) / 2;
    v.groundY = GROUND;
    let raf = 0;
    const loop = () => {
      stepParticles(g, 0.016);
      draw(ctx, v, g, performance.now() / 1000);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [g]);

  return (
    <div className="previewWrap">
      <canvas ref={ref} width={W} height={H} />
      {label && <div className="previewLabel">{label}</div>}
    </div>
  );
}

export const Builder = ({
  username,
  onClose,
  onToast,
}: {
  username: string;
  onClose: () => void;
  onToast: (s: string) => void;
}) => {
  const [beach, setBeach] = useState<BeachBlueprint>(() => {
    const b = blankBlueprint(username);
    b.name = '';
    return b;
  });
  const [tab, setTab] = useState<'build' | 'vote'>('build');
  const [list, setList] = useState<(BeachSummary & { mine?: boolean })[]>([]);
  const [loading, setLoading] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [step, setStep] = useState<'design' | 'prove'>('design');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch('/api/beach/list');
      if (r.ok) {
        const d = (await r.json()) as BeachListResponse;
        setList(d.beaches);
      }
    } catch {
      /* ignore */
    }
    setLoading(false);
  }, []);

  const openTab = (t: 'build' | 'vote') => {
    setTab(t);
    if (t === 'vote') void load();
  };

  const updateObstacle = (i: number, patch: Partial<Obstacle>) => {
    setBeach((b) => ({
      ...b,
      obstacles: b.obstacles.map((o, idx) => (idx === i ? { ...o, ...patch } : o)),
    }));
  };

  const designCheck = useMemo(() => {
    if (!beach.name.trim()) return 'Name your beach to continue';
    if (beach.obstacles.length === 0) return 'Add at least one rock cluster';
    return null;
  }, [beach]);

  const publish = async (proof: {
    pours: { c: number; a: number }[];
    callAt: number;
    score: number;
    stars: number;
  }) => {
    setPublishing(true);
    const payload: BeachBlueprint = { ...beach, author: username, proof, created: Date.now() };
    const check = checkBlueprint(payload);
    if (!check.ok) {
      onToast(check.reason);
      setPublishing(false);
      setStep('design');
      return;
    }
    try {
      const r = await fetch('/api/beach/publish', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ beach: payload }),
      });
      const d = await r.json();
      if (r.ok && d.ok) {
        onToast('Beach published! 🗳️ Go get votes.');
        setTab('vote');
        setStep('design');
        void load();
      } else {
        onToast(d.message ?? 'Publish failed');
      }
    } catch {
      onToast('Publish failed — try again');
    }
    setPublishing(false);
  };

  if (step === 'prove') {
    return (
      <ProveRun
        beach={beach}
        onCancel={() => setStep('design')}
        onDone={(proof) => void publish(proof)}
        busy={publishing}
      />
    );
  }

  return (
    <div className="sheet">
      <div className="sheetInner builder">
        <div className="builderHead">
          <h2 className="howTitle" style={{ margin: 0 }}>
            🏖️ Beach Builder
          </h2>
          <button className="iconBtn" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <div className="tabs">
          <button className={`tab ${tab === 'build' ? 'on' : ''}`} onClick={() => openTab('build')}>
            Design
          </button>
          <button className={`tab ${tab === 'vote' ? 'on' : ''}`} onClick={() => openTab('vote')}>
            Vote
          </button>
        </div>

        {tab === 'build' && (
          <>
            <p className="muted small">
              Sculpt a beach, set the tide, then beat your own creation. Publish it and the community
              votes — winning beaches become the weekend daily, with your name on the post.
            </p>
            <label className="field">
              <span>Beach name</span>
              <input
                value={beach.name}
                maxLength={BEACH_LIMITS.maxName}
                placeholder="e.g. The Kraken's Teeth"
                onChange={(e) => setBeach((b) => ({ ...b, name: e.target.value }))}
              />
            </label>

            <BeachPreview beach={beach} label={`preview · tide ${beach.tideMax} · ${beach.budget} sand`} />

            <div className="field">
              <span>Rock clusters ({beach.obstacles.length}/{BEACH_LIMITS.maxObstacles})</span>
              {beach.obstacles.map((o, i) => (
                <div className="rockRow" key={i}>
                  <label>
                    pos
                    <input
                      type="range"
                      min={2}
                      max={COLS - 3}
                      value={o.c}
                      onChange={(e) => updateObstacle(i, { c: +e.target.value })}
                    />
                  </label>
                  <label>
                    width
                    <input
                      type="range"
                      min={0}
                      max={3}
                      value={o.w}
                      onChange={(e) => updateObstacle(i, { w: +e.target.value })}
                    />
                  </label>
                  <label>
                    height
                    <input
                      type="range"
                      min={3}
                      max={12}
                      value={o.h}
                      onChange={(e) => updateObstacle(i, { h: +e.target.value })}
                    />
                  </label>
                  <button
                    className="iconBtn"
                    aria-label="Remove rock"
                    onClick={() =>
                      setBeach((b) => ({ ...b, obstacles: b.obstacles.filter((_, x) => x !== i) }))
                    }
                  >
                    🗑
                  </button>
                </div>
              ))}
              {beach.obstacles.length < BEACH_LIMITS.maxObstacles && (
                <button
                  className="btn small"
                  onClick={() =>
                    setBeach((b) => ({
                      ...b,
                      obstacles: [...b.obstacles, { c: 22, w: 1, h: 6 }],
                    }))
                  }
                >
                  + add rock cluster
                </button>
              )}
            </div>

            <label className="field">
              <span>Tide height: {beach.tideMax}</span>
              <input
                type="range"
                min={BEACH_LIMITS.minTide}
                max={BEACH_LIMITS.maxTide}
                value={beach.tideMax}
                onChange={(e) => setBeach((b) => ({ ...b, tideMax: +e.target.value }))}
              />
            </label>
            <label className="field">
              <span>Sand budget: {beach.budget}</span>
              <input
                type="range"
                min={BEACH_LIMITS.minBudget}
                max={BEACH_LIMITS.maxBudget}
                step={10}
                value={beach.budget}
                onChange={(e) => setBeach((b) => ({ ...b, budget: +e.target.value }))}
              />
            </label>
            <div className="field">
              <span>Tide direction</span>
              <div className="btnRow">
                <button
                  className={`btn ${beach.dir === -1 ? 'primary' : ''}`}
                  onClick={() => setBeach((b) => ({ ...b, dir: -1 }))}
                >
                  🌊 ← left
                </button>
                <button
                  className={`btn ${beach.dir === 1 ? 'primary' : ''}`}
                  onClick={() => setBeach((b) => ({ ...b, dir: 1 }))}
                >
                  right → 🌊
                </button>
              </div>
            </div>

            <div className="btnRow">
              <button
                className="btn primary"
                disabled={!!designCheck}
                onClick={() => setStep('prove')}
              >
                {designCheck ?? 'Next: prove it is beatable ▶'}
              </button>
            </div>
          </>
        )}

        {tab === 'vote' && (
          <>
            <p className="muted small">
              Vote for the beach you'd most like to play as a daily. One vote per beach. Top beaches
              become Saturday and Sunday.
            </p>
            {loading && <p className="muted">Loading beaches…</p>}
            {!loading && list.length === 0 && (
              <p className="muted">No beaches yet. Design the first one!</p>
            )}
            <div className="beachList">
              {list.map((b) => (
                <div className="beachCard" key={b.id}>
                  <div className="beachMeta">
                    <div className="beachName">{b.name}</div>
                    <div className="muted small">
                      by u/{b.author} · tide {b.tideMax} {b.dir === -1 ? '←' : '→'} · {b.plays} plays
                    </div>
                  </div>
                  <button
                    className={`btn vote ${b.voted ? 'on' : ''}`}
                    disabled={!!b.mine}
                    onClick={async () => {
                      const r = await fetch('/api/beach/vote', {
                        method: 'POST',
                        headers: { 'content-type': 'application/json' },
                        body: JSON.stringify({ id: b.id }),
                      });
                      const d = await r.json();
                      if (d.ok) {
                        setList((prev) =>
                          prev.map((x) => (x.id === b.id ? { ...x, votes: d.votes, voted: true } : x))
                        );
                        onToast('Vote counted 🗳️');
                      } else onToast(d.reason ?? 'Could not vote');
                    }}
                  >
                    {b.mine ? 'yours' : b.voted ? '✓ voted' : '▲ vote'} <b>{b.votes}</b>
                  </button>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
};

/** A full play-through of your own design — the proof it is beatable. */
const ProveRun = ({
  beach,
  onCancel,
  onDone,
  busy,
}: {
  beach: BeachBlueprint;
  onCancel: () => void;
  onDone: (proof: {
    pours: { c: number; a: number }[];
    callAt: number;
    score: number;
    stars: number;
  }) => void;
  busy: boolean;
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const gameRef = useRef<Game | null>(null);
  const viewRef = useRef(makeView(900, 560));
  const cfg = useMemo(() => configForBeach(beach, 'proof'), [beach]);
  const [left, setLeft] = useState(BUILD_SECONDS);
  const [phase, setPhase] = useState<'build' | 'tide' | 'done'>('build');
  const [stars, setStars] = useState(0);
  const [score, setScore] = useState(0);

  useEffect(() => {
    if (!gameRef.current) gameRef.current = makeGame(cfg);
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const g = gameRef.current!;
      const ctx = canvasRef.current?.getContext('2d');
      if (g && ctx) {
        if (g.phase === 'build') {
          g.timeLeft = Math.max(0, g.timeLeft - dt);
          pourStep(g, dt);
          if (g.timeLeft <= 0) callTide(g);
        } else if (g.phase === 'tide') {
          acc += dt * 1000;
          while (acc >= TICK_MS) {
            acc -= TICK_MS;
            if (tideStep(g)) break;
          }
        }
        stepParticles(g, dt);
        draw(ctx, viewRef.current, g, now / 1000);
        setLeft(g.timeLeft);
        setPhase(g.phase);
        if (g.phase === 'done' && g.result) {
          setStars(g.result.stars);
          setScore(g.result.score);
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [cfg]);

  useEffect(() => {
    const fit = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const parent = canvas.parentElement!;
      canvas.width = parent.clientWidth * 2;
      canvas.height = parent.clientHeight * 2;
      canvas.style.width = parent.clientWidth + 'px';
      canvas.style.height = parent.clientHeight + 'px';
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.setTransform(2, 0, 0, 2, 0, 0);
      viewRef.current = makeView(parent.clientWidth, parent.clientHeight);
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  const pointer = (e: ReactPointerEvent) => {
    const g = gameRef.current;
    if (!g || g.phase !== 'build') return;
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const v = viewRef.current;
    g.pointerCol = Math.max(0, Math.min(COLS - 1, Math.floor((e.clientX - rect.left - v.ox) / v.scale)));
    if (e.type === 'pointerdown') {
      g.held = true;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
  };
  const release = () => {
    if (gameRef.current) gameRef.current.held = false;
  };

  return (
    <div className="sheet">
      <div className="sheetInner">
        <div className="builderHead">
          <h2 className="howTitle" style={{ margin: 0 }}>
            Prove it: “{beach.name || 'your beach'}”
          </h2>
          <button className="iconBtn" onClick={onCancel} aria-label="Back">
            ✕
          </button>
        </div>
        <p className="muted small">
          Beat your own beach with 2 stars or better. This proves to everyone that it is fair — your
          score becomes the par.
        </p>
        <div className="proveStage">
          <canvas
            ref={canvasRef}
            onPointerDown={pointer}
            onPointerMove={pointer}
            onPointerUp={release}
            onPointerCancel={release}
            onPointerLeave={release}
          />
          {phase === 'build' && (
            <div className="proveHud">
              <span>⏱ {Math.ceil(left)}s</span>
              <button
                className="btn tide"
                onClick={() => {
                  if (gameRef.current?.phase === 'build') callTide(gameRef.current);
                }}
              >
                Call the tide ▶
              </button>
            </div>
          )}
        </div>
        {phase === 'done' && (
          <div className="btnRow" style={{ marginTop: 12 }}>
            <div style={{ width: '100%', textAlign: 'center' }}>
              <div style={{ fontSize: 26, fontWeight: 1000 }}>
                {'★'.repeat(stars)}
                {'☆'.repeat(3 - stars)} · {score}
              </div>
              <p className="muted small">
                {stars >= 2 ? 'Fair and beatable. Ready to publish.' : 'Need 2 stars — try a different spot.'}
              </p>
            </div>
            <button
              className="btn"
              onClick={() => {
                gameRef.current = makeGame(cfg);
                setPhase('build');
                setStars(0);
                setScore(0);
              }}
            >
              ↻ Retry
            </button>
            <button
              className="btn primary"
              disabled={stars < 2 || busy}
              onClick={() => {
                const g = gameRef.current!;
                onDone({
                  pours: g.pours,
                  callAt: BUILD_SECONDS - g.timeLeft,
                  score,
                  stars,
                });
              }}
            >
              {busy ? 'Publishing…' : 'Publish beach 🗳️'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
