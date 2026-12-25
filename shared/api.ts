// The shapes the API sends. The server and the web app both import these.

export interface Match {
  id: string;
  name: string;
  /** Every match is simulated, and the app must say so. */
  label: 'Live simulation';
  /** The seq of the newest ball, or 0 before the first ball. */
  lastSeq: number;
}

export interface MatchesResponse {
  matches: Match[];
}

export interface ErrorResponse {
  error: string;
}
