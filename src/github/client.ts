import { ACTIVITY_QUERY, ActivityError, parseActivity } from "./query.js";
import type { Activity } from "./types.js";

const ENDPOINT = "https://api.github.com/graphql";
const LOGIN = /^[a-z\d](?:[a-z\d-]{0,38})$/i;

export interface FetchOptions {
  token: string | undefined;
  /** Injected in tests. */
  fetchImpl?: typeof fetch;
  endpoint?: string;
}

/** Reads a user's last year of contributions and top languages from the GitHub GraphQL API. */
export async function fetchActivity(login: string, options: FetchOptions): Promise<Activity> {
  if (!LOGIN.test(login)) throw new ActivityError(`not a valid GitHub login: ${login}`);
  if (!options.token) throw new ActivityError("GITHUB_TOKEN is not set");
  const doFetch = options.fetchImpl ?? fetch;

  const response = await doFetch(options.endpoint ?? ENDPOINT, {
    method: "POST",
    headers: {
      authorization: `Bearer ${options.token}`,
      "content-type": "application/json",
      "user-agent": "akpixelart",
    },
    body: JSON.stringify({ query: ACTIVITY_QUERY, variables: { login } }),
  });
  if (!response.ok) throw new ActivityError(`GitHub API request failed with status ${response.status}`);
  return parseActivity(await response.json());
}
