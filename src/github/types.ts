export interface ContributionDay {
  /** Calendar date as YYYY-MM-DD. */
  date: string;
  count: number;
}

export interface Language {
  name: string;
  /** Hex color such as "#3178c6", or null when GitHub has none for the language. */
  color: string | null;
  /** Bytes of code across the account's repositories. */
  size: number;
}

export interface Activity {
  login: string;
  /** Oldest first, one entry per calendar day. */
  days: ContributionDay[];
  /** Contributions over the whole window. */
  total: number;
  /** Largest language first. */
  languages: Language[];
}

export interface Streaks {
  /** Days in a row ending at the latest day, or at the day before it if the latest is still empty. */
  current: number;
  best: number;
  /** Contributions on the latest day. */
  lastDayCount: number;
  activeDays: number;
}
