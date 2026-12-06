import { useEffect, useState } from 'react';
import type { HistoryResponse } from '../shared/api';

export const Profile = ({
  onClose,
  onToast,
}: {
  onClose: () => void;
  onToast: (s: string) => void;
}) => {
  const [data, setData] = useState<HistoryResponse | null>(null);
  const [optedIn, setOptedIn] = useState(false);
  const [canNotify, setCanNotify] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch('/api/me/history')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setData(d))
      .catch(() => {});
    fetch('/api/notify/state')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setOptedIn(!!d.optedIn);
        else setCanNotify(false);
      })
      .catch(() => setCanNotify(false));
  }, []);

  const toggleNotify = async () => {
    setBusy(true);
    try {
      const r = await fetch(`/api/notify/${optedIn ? 'opt-out' : 'opt-in'}`, { method: 'POST' });
      const d = await r.json();
      if (d.ok) {
        setOptedIn(!optedIn);
        onToast(optedIn ? 'Daily reminders off' : 'See you tomorrow 🌅');
      } else if (d.message?.includes('not available')) {
        setCanNotify(false);
        onToast('Reminders are not available for this app yet');
      } else {
        onToast(d.message ?? 'Could not change reminders');
      }
    } catch {
      onToast('Could not change reminders');
    }
    setBusy(false);
  };

  return (
    <div className="sheet" onClick={onClose}>
      <div className="sheetInner" onClick={(e) => e.stopPropagation()}>
        <div className="builderHead">
          <h2 className="howTitle" style={{ margin: 0 }}>
            🏖️ Your shoreline
          </h2>
          <button className="iconBtn" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        {!data && <p className="muted">Loading your tides…</p>}
        {data && (
          <>
            <div className="statGrid">
              <Stat label="streak" value={data.streak} />
              <Stat label="best streak" value={data.bestStreak} />
              <Stat label="best score" value={data.best} />
              <Stat label="total ⭐" value={data.totalStars} />
            </div>

            {canNotify && (
              <div className="remindRow">
                <div>
                  <div style={{ fontWeight: 900 }}>Daily tide reminder</div>
                  <div className="muted small">One ping when the new beach lands.</div>
                </div>
                <button className={`btn ${optedIn ? 'primary' : ''}`} disabled={busy} onClick={toggleNotify}>
                  {optedIn ? '🔔 on' : '🔕 off'}
                </button>
              </div>
            )}

            <div className="board">
              <div className="boardHead">
                <span>Your last {data.items.length} tides</span>
              </div>
              {data.items.length === 0 && (
                <div className="muted small">No tides yet — go build your first castle.</div>
              )}
              {data.items.map((it) => (
                <div className="row" key={it.date}>
                  <span className="rank">
                    {'★'.repeat(it.stars)}
                    {'☆'.repeat(3 - it.stars)}
                  </span>
                  <span className="who">
                    {new Date(it.date + 'T00:00:00Z').toLocaleDateString(undefined, {
                      month: 'short',
                      day: 'numeric',
                    })}
                  </span>
                  <span className="muted small">{it.kept} sand</span>
                  <span className="pts">{it.score}</span>
                </div>
              ))}
            </div>
            <p className="muted small center" style={{ marginTop: 12 }}>
              {data.plays} tides played · come back tomorrow to keep the streak alive.
            </p>
          </>
        )}
      </div>
    </div>
  );
};

const Stat = ({ label, value }: { label: string; value: number }) => (
  <div className="stat">
    <div className="statVal">{value}</div>
    <div className="statLabel">{label}</div>
  </div>
);
