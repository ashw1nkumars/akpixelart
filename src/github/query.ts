import type { Activity, ContributionDay, Language } from "./types.js";

export const ACTIVITY_QUERY = `
query Activity($login: String!) {
  user(login: $login) {
    login
    contributionsCollection {
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionCount } }
      }
    }
    repositories(first: 50, ownerAffiliations: OWNER, isFork: false, orderBy: { field: PUSHED_AT, direction: DESC }) {
      nodes {
        languages(first: 6, orderBy: { field: SIZE, direction: DESC }) {
          edges { size node { name color } }
        }
      }
    }
  }
}`;

const MAX_LANGUAGES = 3;

export class ActivityError extends Error {}

function record(value: unknown, what: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ActivityError(`unexpected response: ${what} is not an object`);
  }
  return value as Record<string, unknown>;
}

function list(value: unknown, what: string): unknown[] {
  if (!Array.isArray(value)) throw new ActivityError(`unexpected response: ${what} is not a list`);
  return value;
}

function parseDays(calendar: Record<string, unknown>): ContributionDay[] {
  const days: ContributionDay[] = [];
  for (const week of list(calendar.weeks, "weeks")) {
    for (const raw of list(record(week, "week").contributionDays, "contributionDays")) {
      const day = record(raw, "contribution day");
      const { date, contributionCount } = day;
      if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new ActivityError("unexpected response: bad date");
      if (typeof contributionCount !== "number" || contributionCount < 0) throw new ActivityError("unexpected response: bad count");
      days.push({ date, count: contributionCount });
    }
  }
  return days.sort((a, b) => a.date.localeCompare(b.date));
}

function parseLanguages(repositories: Record<string, unknown>): Language[] {
  const totals = new Map<string, Language>();
  for (const repo of list(repositories.nodes, "repositories")) {
    const languages = record(repo, "repository").languages;
    if (languages === null || languages === undefined) continue;
    for (const raw of list(record(languages, "languages").edges, "language edges")) {
      const edge = record(raw, "language edge");
      const node = record(edge.node, "language");
      const size = edge.size;
      if (typeof node.name !== "string" || typeof size !== "number") throw new ActivityError("unexpected response: bad language");
      const color = typeof node.color === "string" ? node.color : null;
      const seen = totals.get(node.name);
      if (seen) seen.size += size;
      else totals.set(node.name, { name: node.name, color, size });
    }
  }
  return [...totals.values()].sort((a, b) => b.size - a.size || a.name.localeCompare(b.name));
}

/** Turns a GraphQL response body, or a saved fixture of one, into the activity model. */
export function parseActivity(body: unknown): Activity {
  const root = record(body, "response");
  if (Array.isArray(root.errors) && root.errors.length > 0) {
    const first = record(root.errors[0], "error");
    throw new ActivityError(`GitHub returned an error: ${String(first.message ?? "unknown")}`);
  }
  const data = record(root.data, "data");
  if (data.user === null || data.user === undefined) throw new ActivityError("user not found");
  const user = record(data.user, "user");
  const calendar = record(record(user.contributionsCollection, "contributions").contributionCalendar, "calendar");
  const days = parseDays(calendar);
  const total = days.reduce((sum, d) => sum + d.count, 0);
  if (typeof user.login !== "string") throw new ActivityError("unexpected response: missing login");
  return {
    login: user.login,
    days,
    total,
    languages: parseLanguages(record(user.repositories, "repositories")),
  };
}

export function topLanguages(activity: Activity, limit = MAX_LANGUAGES): Language[] {
  return activity.languages.slice(0, limit);
}
