import './index.css';

import { context, requestExpandedMode } from '@devvit/web/client';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';

export const Splash = () => {
  const [day, setDay] = useState<number | null>(null);
  const [best, setBest] = useState<number | null>(null);
  const [streak, setStreak] = useState(0);

  useEffect(() => {
    fetch('/api/init')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        setDay(d.day);
        setBest(d.best);
        setStreak(d.streak);
      })
      .catch(() => {});
  }, []);

  return (
    <div className="splash">
      <div className="castle">🏰</div>
      <h1>TIDEMARK</h1>
      <p>
        {day ? `Beach #${day}. ` : ''}Build a sandcastle, then watch the tide take it.
        Same beach for everyone — how much can you save?
      </p>
      <button className="btn primary play" onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}>
        Build today's castle
      </button>
      <div className="mini">
        {context.username ? `u/${context.username}` : '45 seconds to build'}
        {best ? ` · best ${best}` : ''}
        {streak > 0 ? ` · 🔥 ${streak}` : ''}
      </div>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);
