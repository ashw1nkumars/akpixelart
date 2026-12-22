// Writes the synthetic accounts in fixtures/. Nothing here comes from a real user.
import { mkdirSync, writeFileSync } from "node:fs";

const FIRST_DAY = Date.UTC(2024, 6, 1);
const DAYS = 365;

function lcg(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function isoDate(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

function calendar(rand, countFor) {
  const days = [];
  for (let i = 0; i < DAYS; i++) {
    const ms = FIRST_DAY + i * 86_400_000;
    const weekend = [0, 6].includes(new Date(ms).getUTCDay());
    days.push({ date: isoDate(ms), contributionCount: countFor(i, weekend, rand) });
  }
  const weeks = [];
  for (let i = 0; i < days.length; i += 7) weeks.push({ contributionDays: days.slice(i, i + 7) });
  return {
    totalContributions: days.reduce((sum, d) => sum + d.contributionCount, 0),
    weeks,
  };
}

function repos(...languageSets) {
  return {
    nodes: languageSets.map((set) => ({
      languages: { edges: set.map(([name, color, size]) => ({ size, node: { name, color } })) },
    })),
  };
}

const accounts = {
  sparse: {
    login: "sparse-sam",
    seed: 11,
    count: (i, weekend, rand) => (i >= DAYS - 12 ? 0 : rand() < 0.04 ? 1 + Math.floor(rand() * 3) : 0),
    repositories: repos([["Python", "#3572A5", 52000]]),
  },
  comet: {
    login: "comet-cass",
    seed: 44,
    count: (i, weekend, rand) => (i >= DAYS - 3 ? 1 + Math.floor(rand() * 2) : rand() < (weekend ? 0.05 : 0.2) ? 1 + Math.floor(rand() * 3) : 0),
    repositories: repos([["Python", "#3572A5", 64000], ["Jupyter Notebook", "#DA5B0B", 30000]], [["Go", "#00ADD8", 21000]]),
  },
  planet: {
    login: "planet-pia",
    seed: 55,
    count: (i, weekend, rand) => (i >= DAYS - 9 ? 1 + Math.floor(rand() * 4) : rand() < (weekend ? 0.15 : 0.5) ? 1 + Math.floor(rand() * 5) : 0),
    repositories: repos([["Ruby", "#701516", 120000], ["HTML", "#e34c26", 40000]], [["Ruby", "#701516", 60000], ["JavaScript", "#f1e05a", 25000]]),
  },
  medium: {
    login: "steady-sky",
    seed: 22,
    count: (i, weekend, rand) => {
      if (i === DAYS - 7) return 0;
      if (i >= DAYS - 6) return 1 + Math.floor(rand() * 5);
      return rand() < (weekend ? 0.25 : 0.75) ? 1 + Math.floor(rand() * (weekend ? 3 : 8)) : 0;
    },
    repositories: repos(
      [["TypeScript", "#3178c6", 180000], ["CSS", "#663399", 24000]],
      [["JavaScript", "#f1e05a", 90000], ["TypeScript", "#3178c6", 40000]],
    ),
  },
  heavy: {
    login: "heavy-hana",
    seed: 33,
    count: (i, weekend, rand) => {
      if (i >= DAYS - 120) return 4 + Math.floor(rand() * 22);
      if (rand() < 0.04) return 0;
      return (weekend ? 1 : 3) + Math.floor(rand() * (rand() < 0.1 ? 60 : 18));
    },
    repositories: repos(
      [["Rust", "#dea584", 420000], ["Shell", "#89e051", 18000]],
      [["Go", "#00ADD8", 260000], ["Rust", "#dea584", 150000]],
      [["Go", "#00ADD8", 90000]],
    ),
  },
};

mkdirSync("fixtures", { recursive: true });
for (const [name, account] of Object.entries(accounts)) {
  const rand = lcg(account.seed);
  const body = {
    data: {
      user: {
        login: account.login,
        contributionsCollection: {
          contributionCalendar: calendar(rand, (i, weekend) => account.count(i, weekend, rand)),
        },
        repositories: account.repositories,
      },
    },
  };
  writeFileSync(`fixtures/${name}.json`, `${JSON.stringify(body)}\n`);
}
