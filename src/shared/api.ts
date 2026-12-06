export type InitResponse = {
  type: 'init';
  postId: string;
  username: string;
  date: string;
  day: number;
  budget: number;
  tideMax: number;
  dir: -1 | 1;
  rocks: number[];
  par: number;
  twoStar: number;
  oneStar: number;
  best: number | null;
  bestStars: number;
  streak: number;
  plays: number;
  rank: number | null;
  top: { member: string; score: number }[];
  community: string | null;
  /** Set when today's beach is a community design. */
  featured: { id: string; name: string; author: string } | null;
};

export type SubmitRequest = {
  pours: { c: number; a: number }[];
  callAt: number;
};

export type SubmitResponse = {
  type: 'submit';
  score: number;
  kept: number;
  peak: number;
  width: number;
  towers: number;
  battlements: number;
  timeBonus: number;
  stars: number;
  rank: number | null;
  isNewBest: boolean;
  streak: number;
  top: { member: string; score: number }[];
};

export type LeaderboardResponse = {
  date: string;
  top: { member: string; score: number }[];
  plays: number;
  you: { score: number; rank: number } | null;
};

export type ShareRequest = { text: string };
export type ShareResponse = { ok: boolean; url?: string };

export type HistoryResponse = {
  items: { date: string; score: number; stars: number; kept: number }[];
  streak: number;
  bestStreak: number;
  best: number;
  plays: number;
  totalStars: number;
};
