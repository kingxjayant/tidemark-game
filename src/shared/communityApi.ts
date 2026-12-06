import type { BeachBlueprint, BeachSummary } from './community';

export type BeachListItem = BeachSummary & { mine?: boolean };

export type BeachListResponse = {
  beaches: BeachListItem[];
};

export type BeachPublishRequest = {
  beach: BeachBlueprint;
};

export type BeachVoteResponse = {
  ok: boolean;
  votes: number;
  reason?: string;
};
