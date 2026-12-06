import './index.css';

import { navigateTo, requestExpandedMode } from '@devvit/web/client';
import {
  StrictMode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { createRoot } from 'react-dom/client';
import type {
  InitResponse,
  LeaderboardResponse,
  ShareResponse,
  SubmitResponse,
} from '../shared/api';
import {
  BUILD_SECONDS,
  TICK_MS,
  callTide,
  colFromX,
  draw,
  makeGame,
  makeResultCard,
  makeView,
  pourStep,
  stepParticles,
  tideCurve,
  tideStep,
  type Game,
} from './engine';
import { sfx } from './sound';
import { Builder } from './builder';
import { Profile } from './profile';

const STAR = '★';

function useInit() {
  const [init, setInit] = useState<InitResponse | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    fetch('/api/init')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
      .then((d: InitResponse) => alive && setInit(d))
      .catch((e) => alive && setErr(String(e)) || console.error('init failed', e));
    return () => {
      alive = false;
    };
  }, []);
  return { init, err };
}

const Stars = ({ n, size = 20 }: { n: number; size?: number }) => (
  <span style={{ fontSize: size, letterSpacing: 2, lineHeight: 1 }}>
    {[0, 1, 2].map((i) => (
      <span key={i} style={{ color: i < n ? '#f6b73c' : 'rgba(120,90,40,0.22)' }}>
        {STAR}
      </span>
    ))}
  </span>
);

export const App = () => {
  const { init, err } = useInit();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const gameRef = useRef<Game | null>(null);
  const viewRef = useRef(makeView(800, 600));
  const [hud, setHud] = useState({ left: BUILD_SECONDS, sand: 0, phase: 'build' as Game['phase'] });
  const [result, setResult] = useState<SubmitResponse | null>(null);
  const [board, setBoard] = useState<{ member: string; score: number }[]>([]);
  const [streak, setStreak] = useState(0);
  const [busy, setBusy] = useState(false);
  const [shared, setShared] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [showHow, setShowHow] = useState(false);
  const [showBuilder, setShowBuilder] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const finishedRef = useRef(false);
  const sharedRef = useRef(false);
  const submitRef = useRef<() => void>(() => {});

  const cfg = useMemo(
    () =>
      init
        ? {
            date: init.date,
            day: init.day,
            budget: init.budget,
            rocks: init.rocks,
            tide: tideCurve(init.tideMax),
            tideMax: init.tideMax,
            dir: init.dir,
            par: init.par,
            twoStar: init.twoStar,
            oneStar: init.oneStar,
          }
        : null,
    [init]
  );

  // boot the simulation once init arrives
  useEffect(() => {
    if (!init || gameRef.current) return;
    const full = buildFullDay(init);
    gameRef.current = makeGame(full);
    // One-time boot from the init payload. Setting initial state here is
    // intentional: it mirrors server data into the client store exactly once.
    setStreak(init.streak);
    setBoard(init.top);
    if (!localStorage.getItem('tidemark:seen')) {
      // defer so the first paint is the game, not a modal
      setTimeout(() => setShowHow(true), 350);
    }
  }, [init]);

  // main loop
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    let hudTimer = 0;
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const g = gameRef.current;
      const canvas = canvasRef.current;
      if (g && canvas && cfg) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          if (g.phase === 'build') {
            g.timeLeft = Math.max(0, g.timeLeft - dt);
            pourStep(g, dt);
            if (g.timeLeft <= 0) {
              callTide(g);
              sfx.tide();
            }
          } else if (g.phase === 'tide') {
            acc += dt * 1000;
            while (acc >= TICK_MS) {
              acc -= TICK_MS;
              if (tideStep(g)) break;
            }
            if ((g.phase as Game['phase']) === 'done' && !finishedRef.current) {
              finishedRef.current = true;
              void submitRef.current();
            }
          }
          stepParticles(g, dt);
          draw(ctx, viewRef.current, g, now / 1000);
          hudTimer += dt;
          if (hudTimer > 0.08) {
            hudTimer = 0;
            setHud({ left: g.timeLeft, sand: g.poured, phase: g.phase });
          }
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [cfg]);

  // resize
  useEffect(() => {
    const fit = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const parent = canvas.parentElement!;
      const w = parent.clientWidth;
      const h = parent.clientHeight;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = w + 'px';
      canvas.style.height = h + 'px';
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      viewRef.current = makeView(w, h);
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [init]);

  const share = useCallback(async () => {
    const g = gameRef.current;
    if (!g || !g.result || !cfg || sharedRef.current) return;
    sharedRef.current = true;
    setShared(true);
    const text = makeResultCard(cfg, g.result, init?.username ?? 'you', streak);
    try {
      const res = await fetch('/api/share', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text }),
      });
      const data = (await res.json()) as ShareResponse;
      setToast(data.ok ? 'Posted to the comments 🏖️' : 'Could not post — copied instead');
      if (!data.ok) await navigator.clipboard?.writeText(text);
    } catch {
      await navigator.clipboard?.writeText(text).catch(() => {});
      setToast('Result copied — paste it in the comments!');
    }
    setTimeout(() => setToast(null), 3200);
  }, [cfg, streak, init]);

  const replay = () => {
    if (!cfg) return;
    gameRef.current = makeGame(buildFullDay(init!));
    finishedRef.current = false;
    sharedRef.current = false;
    setShared(false);
    setResult(null);
    setHud({ left: BUILD_SECONDS, sand: 0, phase: 'build' });
    setBusy(false);
  };

  const pointer = (e: ReactPointerEvent) => {
    const g = gameRef.current;
    if (!g || g.phase !== 'build') return;
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    g.pointerCol = colFromX(viewRef.current, e.clientX - rect.left);
    if (e.type === 'pointerdown') {
      g.held = true;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      sfx.plop();
    }
  };
  const release = () => {
    const g = gameRef.current;
    if (g) g.held = false;
  };

  const refreshBoard = useCallback(async () => {
    try {
      const r = await fetch('/api/leaderboard');
      if (!r.ok) return;
      const d = (await r.json()) as LeaderboardResponse;
      setBoard(d.top);
    } catch {
      /* ignore */
    }
  }, []);

  const submit = useCallback(async () => {
    const g = gameRef.current;
    if (!g || busy) return;
    setBusy(true);
    try {
      const res = await fetch('/api/submit', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ pours: g.pours, callAt: BUILD_SECONDS - g.timeLeft }),
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = (await res.json()) as SubmitResponse;
      setResult(data);
      setBoard(data.top);
      setStreak(data.streak);
      if (data.stars === 3) sfx.win();
      else for (let i = 0; i < data.stars; i++) sfx.star(i);
    } catch (e) {
      console.error('submit failed', e);
      // offline / local fallback: score it locally so the game never dead-ends
      const local = g.result;
      if (local && cfg) {
        setResult({
          type: 'submit',
          ...local,
          rank: null,
          isNewBest: false,
          streak,
          top: board,
        });
      }
    } finally {
      setBusy(false);
    }
  }, [busy, cfg, streak, board]);

  // Keep the loop's ref pointed at the latest submit closure.
  useEffect(() => {
    submitRef.current = () => void submit();
  }, [submit]);

  if (err) {
    return (
      <div className="center">
        <div className="card">
          <h1>TIDEMARK</h1>
          <p>Couldn't reach the beach. Pull to refresh?</p>
          <button className="btn" onClick={() => location.reload()}>
            Retry
          </button>
        </div>
      </div>
    );
  }
  if (!init || !cfg) {
    return (
      <div className="center">
        <div className="loader">🏖️</div>
        <p className="muted">Reading today's tide…</p>
      </div>
    );
  }

  const sandLeft = Math.max(0, cfg.budget - hud.sand);
  const pct = Math.round((hud.left / BUILD_SECONDS) * 100);
  const showResult = hud.phase === 'done' && !!result;

  return (
    <div className="game">
      <header className="hud">
        <div className="brand">
          <span className="logo">🏰</span>
          <div>
            <div className="title">TIDEMARK</div>
            <div className="sub">
              {init.featured
                ? `🏖️ ${init.featured.name} · by u/${init.featured.author}`
                : `#${cfg.day} · ${cfg.dir === -1 ? '🌊 tide from the left' : 'tide from the right 🌊'}`}
            </div>
          </div>
        </div>
        <div className="hudRight">
          {streak > 0 && <span className="pill">🔥 {streak}</span>}
          <button className="iconBtn" aria-label="Build a beach" onClick={() => setShowBuilder(true)}>
            🛠️
          </button>
          <button className="iconBtn" aria-label="Your shoreline" onClick={() => setShowProfile(true)}>
            👤
          </button>
          <button
            className="iconBtn"
            aria-label="How to play"
            onClick={() => {
              sfx.click();
              setShowHow(true);
            }}
          >
            ?
          </button>
          <button
            className="iconBtn"
            aria-label="Toggle sound"
            onClick={() => {
              const m = !muted;
              setMuted(m);
              sfx.setMuted(m);
            }}
          >
            {muted ? '🔇' : '🔊'}
          </button>
        </div>
      </header>

      <div className="stage">
        <canvas
          ref={canvasRef}
          onPointerDown={pointer}
          onPointerMove={pointer}
          onPointerUp={release}
          onPointerCancel={release}
          onPointerLeave={release}
        />
        {hud.phase === 'tide' && <div className="tideBanner">🌊 THE TIDE IS IN 🌊</div>}
      </div>

      {hud.phase === 'build' && (
        <div className="buildHud">
          <div className="meter">
            <div className="meterFill" style={{ width: pct + '%' }} />
            <span className="meterText">{Math.ceil(hud.left)}s</span>
          </div>
          <div className="sandRow">
            <span className="sandLabel">🪣 {sandLeft}</span>
            <button
              className="btn tide"
              onClick={() => {
                const g = gameRef.current;
                if (g && g.phase === 'build') {
                  callTide(g);
                  sfx.tide();
                }
              }}
            >
              Call the tide ▶
            </button>
          </div>
        </div>
      )}
      {hud.phase === 'tide' && <div className="tideFoot">🌊 Hold tight — the sea decides.</div>}
      {hud.phase === 'done' && <div className="tideFoot">🏖️ The tide has turned.</div>}

      {showResult && result && (
        <div className="sheet">
          <div className="sheetInner">
            <div className="resultTop">
              <Stars n={result.stars} size={34} />
              <div className="scoreBig">{result.score}</div>
              <div className="muted">
                {result.isNewBest ? '✨ new personal best' : init.best ? `your best ${init.best}` : 'first tide'}
                {result.rank ? ` · #${result.rank} today` : ''}
              </div>
            </div>
            <div className="statGrid">
              <Stat label="sand saved" value={result.kept} />
              <Stat label="peak" value={result.peak} />
              <Stat label="towers" value={result.towers} />
              <Stat label="battlements" value={result.battlements} />
            </div>
            <div className="btnRow">
              <button className="btn primary" onClick={share} disabled={shared}>
                {shared ? '✓ Posted in comments' : '📣 Brag in the comments'}
              </button>
              <button className="btn" onClick={replay}>
                ↻ Rebuild
              </button>
            </div>
            <div className="board">
              <div className="boardHead">
                <span>Today's best castles</span>
                <button className="linkBtn" onClick={() => void refreshBoard()}>
                  refresh
                </button>
              </div>
              {board.length === 0 && <div className="muted small">Be the first to leave a mark.</div>}
              {board.slice(0, 8).map((b, i) => (
                <div className={`row ${b.member === init.username ? 'me' : ''}`} key={b.member + i}>
                  <span className="rank">{i + 1}</span>
                  <span className="who">u/{b.member}</span>
                  <span className="pts">{b.score}</span>
                </div>
              ))}
            </div>
            <button className="linkBtn center" onClick={() => setShowBuilder(true)}>
              🛠️ Design your own beach for everyone →
            </button>
            <button
              className="linkBtn center"
              onClick={() => navigateTo(`https://www.reddit.com/r/${init.community ?? 'tidemark'}/`)}
            >
              More daily beaches in the community →
            </button>
          </div>
        </div>
      )}

      {showProfile && (
        <Profile
          onClose={() => setShowProfile(false)}
          onToast={(msg) => {
            setToast(msg);
            setTimeout(() => setToast(null), 3200);
          }}
        />
      )}

      {showBuilder && (
        <Builder
          username={init.username}
          onClose={() => setShowBuilder(false)}
          onToast={(msg) => {
            setToast(msg);
            setTimeout(() => setToast(null), 3200);
          }}
        />
      )}

      {showHow && (
        <div className="sheet" onClick={() => setShowHow(false)}>
          <div className="sheetInner" onClick={(e) => e.stopPropagation()}>
            <h2 className="howTitle">Build. Brace. Brag.</h2>
            <ol className="how">
              <li>
                <b>Hold anywhere on the beach</b> to pour sand. Let go to move. Sand slumps if you
                build too steep.
              </li>
              <li>
                <b>Read the water.</b> The blue shimmer is calm water — rock shadows shelter it.
                Build in the lee.
              </li>
              <li>
                <b>Beat the tide.</b> When the water turns, whatever's standing scores. Tall peaks,
                wide walls, towers and battlements all pay.
              </li>
              <li>
                <b>Call the tide early</b> for a time bonus, then share your castle and come back
                tomorrow for a new beach.
              </li>
            </ol>
            <div className="btnRow">
              <button
                className="btn primary"
                onClick={() => {
                  localStorage.setItem('tidemark:seen', '1');
                  setShowHow(false);
                  sfx.click();
                }}
              >
                Let's build 🏖️
              </button>
            </div>
            <p className="muted small center">
              Everyone gets the same beach and tide today. One ranked run per day — rebuilds are
              practice.
            </p>
          </div>
        </div>
      )}

      {toast && <div className="toast">{toast}</div>}
      {busy && <div className="toast">Measuring the damage…</div>}
    </div>
  );
};

const Stat = ({ label, value }: { label: string; value: number }) => (
  <div className="stat">
    <div className="statVal">{value}</div>
    <div className="statLabel">{label}</div>
  </div>
);

// Rebuild the full day config (including the tide curve) from the init payload.
function buildFullDay(init: InitResponse) {
  return {
    date: init.date,
    day: init.day,
    budget: init.budget,
    rocks: init.rocks,
    tideMax: init.tideMax,
    dir: init.dir,
    tide: tideCurve(init.tideMax),
    par: init.par,
    twoStar: init.twoStar,
    oneStar: init.oneStar,
  };
}

void requestExpandedMode;
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
