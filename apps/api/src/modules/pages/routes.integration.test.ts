import { schema } from "@shareride/db";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startTestApi, type TestApi } from "../../testing.ts";

// The lines under the console's switches (spec 38, 3.6, items 1 and 3):
// which networks are set up, the last post on each, the last problem, and
// whether Meta refused the token.

let api: TestApi;

const { pagePostingState } = schema;

beforeAll(async () => {
  // Facebook's token is here; Instagram's account is not.
  api = await startTestApi({ pagesConfigured: { facebook: true, instagram: false } });
});

beforeEach(async () => {
  await api.connection.db.delete(pagePostingState);
});

afterAll(async () => {
  await api.close();
});

async function read(cookie?: string) {
  const response = await api.request("/admin/v1/pages", {
    ...(cookie === undefined ? {} : { headers: { cookie } }),
  });
  return { status: response.status, body: (await response.json()) as unknown };
}

describe("how posting on PuffinRide's pages stands, in the console (spec 38, 3.6)", () => {
  it("needs a console session", async () => {
    expect((await read()).status).toBe(401);
  });

  it("names the networks set up, before anything was posted", async () => {
    const { cookie } = await api.signInOperator();
    expect(await read(cookie)).toEqual({
      status: 200,
      body: {
        networks: [
          { network: "facebook", configured: true, lastPostAt: null },
          { network: "instagram", configured: false, lastPostAt: null },
        ],
        lastProblem: null,
        stoppedAt: null,
      },
    });
  });

  it("gives the last posts, the last problem and the stop", async () => {
    const { cookie } = await api.signInOperator();
    const at = new Date("2026-11-29T14:20:00.000Z");
    await api.connection.db.insert(pagePostingState).values({
      id: 1,
      lastPostedFacebookAt: at,
      lastPostedInstagramAt: at,
      lastProblem: "facebook 190/OAuthException",
      lastProblemAt: at,
      stoppedTokenFingerprint: "a-hash-of-the-token",
      stoppedAt: at,
    });
    expect((await read(cookie)).body).toEqual({
      networks: [
        { network: "facebook", configured: true, lastPostAt: at.toISOString() },
        { network: "instagram", configured: false, lastPostAt: at.toISOString() },
      ],
      lastProblem: { text: "facebook 190/OAuthException", at: at.toISOString() },
      stoppedAt: at.toISOString(),
    });
  });
});
