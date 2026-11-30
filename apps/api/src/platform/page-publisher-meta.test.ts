import { describe, expect, it } from "vitest";
import { PagePublishError } from "./page-publisher.ts";
import { createMetaPagePublisher, graphVersion } from "./page-publisher-meta.ts";

const token = "EAAG-page-token-for-tests";
const ids = { pageId: "111", instagramId: "17841400000000000" };
const graph = `https://graph.facebook.com/${graphVersion}`;

interface Call {
  readonly method: string;
  readonly url: string;
  readonly form: Record<string, string>;
}

/** A stand-in for fetch that records each request and gives the answers in order. */
function fakeFetch(...answers: (() => Response | Promise<Response>)[]) {
  const calls: Call[] = [];
  const fetch = async (url: string, init?: RequestInit) => {
    const body = init?.body;
    const form =
      body instanceof URLSearchParams
        ? Object.fromEntries(body.entries())
        : ({} as Record<string, string>);
    calls.push({ method: init?.method ?? "GET", url, form });
    const answer = answers.shift();
    if (answer === undefined) throw new Error(`No answer for ${url}`);
    return answer();
  };
  return { calls, fetch: fetch as typeof globalThis.fetch };
}

const metaError = (status: number, code: number, type: string, subcode?: number) => () =>
  Response.json(
    {
      error: {
        message: "Error validating access token: the Ride from Anna to Vík",
        type,
        code,
        ...(subcode === undefined ? {} : { error_subcode: subcode }),
        fbtrace_id: "AbC123",
      },
    },
    { status },
  );

const publisher = (fetch: typeof globalThis.fetch) =>
  createMetaPagePublisher({ ...ids, token, fetch, storyWait: { everyMs: 0, atMostMs: 50 } });

async function failure(promise: Promise<unknown>): Promise<PagePublishError> {
  const caught = await promise.then(
    () => {
      throw new Error("expected it to fail");
    },
    (error: unknown) => error,
  );
  if (!(caught instanceof PagePublishError)) throw caught;
  return caught;
}

/** The token goes in a POST's form, or the query of a GET or DELETE, and nowhere else. */
function tokenOf(call: Call | undefined): string | null | undefined {
  if (call === undefined) return undefined;
  return call.method === "POST"
    ? call.form["access_token"]
    : new URL(call.url).searchParams.get("access_token");
}

describe("the Meta client (spec 38, 3.3 and 3.4; ADR 0058)", () => {
  it("is pinned to one Graph API version", () => {
    expect(graphVersion).toMatch(/^v\d+\.0$/);
  });

  it("posts on the Page with the message and the link, and reads the post's address", async () => {
    const { calls, fetch } = fakeFetch(
      () => Response.json({ id: "111_222" }),
      () =>
        Response.json({ id: "111_222", permalink_url: "https://www.facebook.com/111/posts/222" }),
    );

    const post = await publisher(fetch).postToPage("Far í boði", "https://puffinride.is/trips/abc");

    expect(post).toEqual({ id: "111_222", link: "https://www.facebook.com/111/posts/222" });
    expect(calls[0]).toEqual({
      method: "POST",
      url: `${graph}/111/feed`,
      form: { message: "Far í boði", link: "https://puffinride.is/trips/abc", access_token: token },
    });
    expect(calls[1]?.method).toBe("GET");
    expect(calls[1]?.url.startsWith(`${graph}/111_222?`)).toBe(true);
    expect(new URL(calls[1]?.url ?? "").searchParams.get("fields")).toBe("permalink_url");
    expect(tokenOf(calls[1])).toBe(token);
  });

  it("keeps the post when its address cannot be read, with Facebook's address for its ID", async () => {
    const { fetch } = fakeFetch(
      () => Response.json({ id: "111_222" }),
      metaError(500, 2, "OAuthException"),
    );
    expect(
      await publisher(fetch).postToPage("Far í boði", "https://puffinride.is/trips/abc"),
    ).toEqual({
      id: "111_222",
      link: "https://www.facebook.com/111_222",
    });
  });

  it("changes and removes a post", async () => {
    const { calls, fetch } = fakeFetch(
      () => Response.json({ success: true }),
      () => Response.json({ success: true }),
    );
    const meta = publisher(fetch);

    await meta.changePagePost("111_222", "Nýr tími");
    await meta.removePagePost("111_222");

    expect(calls[0]).toEqual({
      method: "POST",
      url: `${graph}/111_222`,
      form: { message: "Nýr tími", access_token: token },
    });
    expect(calls[1]?.method).toBe("DELETE");
    expect(calls[1]?.url.startsWith(`${graph}/111_222?`)).toBe(true);
    expect(tokenOf(calls[1])).toBe(token);
  });

  it("counts a post already gone as removed", async () => {
    // Meta: "Object with ID '111_222' does not exist" (100, subcode 33).
    const { fetch } = fakeFetch(metaError(400, 100, "GraphMethodException", 33));
    await expect(publisher(fetch).removePagePost("111_222")).resolves.toBeUndefined();
  });

  it("reads only code 100 with subcode 33 as a post gone, not any code 100", async () => {
    const other = fakeFetch(
      metaError(400, 100, "OAuthException"),
      metaError(400, 100, "OAuthException"),
    );
    const refused = await failure(publisher(other.fetch).changePagePost("111_222", "Ný orð"));
    expect(refused.gone).toBe(false);
    await expect(publisher(other.fetch).removePagePost("111_222")).rejects.toThrow(
      PagePublishError,
    );

    const missing = fakeFetch(metaError(400, 100, "GraphMethodException", 33));
    const gone = await failure(publisher(missing.fetch).changePagePost("111_222", "Ný orð"));
    expect(gone.gone).toBe(true);
    expect(gone.summary).toBe("100/GraphMethodException");
  });

  it("finds the Page's post with a link among its recent posts", async () => {
    const link = "https://puffinride.is/trips/abc";
    const { calls, fetch } = fakeFetch(
      () =>
        Response.json({
          data: [
            {
              id: "111_1",
              permalink_url: "https://www.facebook.com/111/posts/1",
              attachments: { data: [{ unshimmed_url: "https://puffinride.is/trips/other" }] },
            },
            {
              id: "111_2",
              permalink_url: "https://www.facebook.com/111/posts/2",
              attachments: { data: [{ unshimmed_url: link }] },
            },
          ],
        }),
      () => Response.json({ data: [] }),
    );
    const meta = publisher(fetch);

    expect(await meta.findPagePost(link)).toEqual({
      id: "111_2",
      link: "https://www.facebook.com/111/posts/2",
    });
    expect(calls[0]?.url.startsWith(`${graph}/111/published_posts?`)).toBe(true);
    expect(await meta.findPagePost(link)).toBeNull();
  });

  it("makes a story container, waits until it is ready, then publishes it", async () => {
    const image = "https://api.puffinride.is/v1/trips/abc/story.jpg?lang=is";
    const { calls, fetch } = fakeFetch(
      () => Response.json({ id: "container-1" }),
      () => Response.json({ status_code: "IN_PROGRESS", id: "container-1" }),
      () => Response.json({ status_code: "FINISHED", id: "container-1" }),
      () => Response.json({ id: "media-9" }),
    );

    expect(await publisher(fetch).postStory(image)).toEqual({ id: "media-9" });

    expect(calls[0]).toEqual({
      method: "POST",
      url: `${graph}/17841400000000000/media`,
      form: { media_type: "STORIES", image_url: image, access_token: token },
    });
    expect(calls[1]?.url.startsWith(`${graph}/container-1?`)).toBe(true);
    expect(new URL(calls[1]?.url ?? "").searchParams.get("fields")).toBe("status_code");
    expect(calls[3]).toEqual({
      method: "POST",
      url: `${graph}/17841400000000000/media_publish`,
      form: { creation_id: "container-1", access_token: token },
    });
  });

  it("gives up on a story container that fails or is never ready, nothing published", async () => {
    const failed = fakeFetch(
      () => Response.json({ id: "container-1" }),
      () => Response.json({ status_code: "ERROR", id: "container-1" }),
    );
    const error = await failure(publisher(failed.fetch).postStory("https://x.test/a.jpg"));
    expect(error.maybeDone).toBe(false);
    expect(failed.calls).toHaveLength(2);

    const slow = fakeFetch(
      () => Response.json({ id: "container-1" }),
      () => Response.json({ status_code: "IN_PROGRESS" }),
    );
    const impatient = createMetaPagePublisher({
      ...ids,
      token,
      fetch: slow.fetch,
      storyWait: { everyMs: 0, atMostMs: 0 },
    });
    expect((await failure(impatient.postStory("https://x.test/a.jpg"))).type).toBe(
      "story_not_ready",
    );
    expect(slow.calls.some((call) => call.url.includes("media_publish"))).toBe(false);
  });

  it("counts the posts published in the last 24 hours", async () => {
    const { calls, fetch } = fakeFetch(() =>
      Response.json({ data: [{ quota_usage: 7, config: { quota_total: 50 } }] }),
    );
    expect(await publisher(fetch).storiesInLastDay()).toBe(7);
    expect(calls[0]?.url.startsWith(`${graph}/17841400000000000/content_publishing_limit?`)).toBe(
      true,
    );
  });

  it("says the token no longer works on error 190, without Meta's words or the token", async () => {
    const { fetch } = fakeFetch(metaError(400, 190, "OAuthException"));
    const error = await failure(publisher(fetch).postToPage("Far í boði", "https://x.test"));
    expect(error).toMatchObject({ code: 190, type: "OAuthException", tokenInvalid: true });
    expect(error.summary).toBe("190/OAuthException");
    expect(error.message).not.toContain("Anna");
    expect(error.message).not.toContain("validating");
    expect(error.message).not.toContain(token);
  });

  it("says a post may have gone up when Meta fails after taking it, or does not answer", async () => {
    const failing = fakeFetch(metaError(500, 1, "OAuthException"));
    expect(
      (await failure(publisher(failing.fetch).postToPage("Far í boði", "https://x.test")))
        .maybeDone,
    ).toBe(true);

    const silent = fakeFetch(() => {
      throw new DOMException("The operation timed out.", "TimeoutError");
    });
    expect(
      (await failure(publisher(silent.fetch).postToPage("Far í boði", "https://x.test"))).maybeDone,
    ).toBe(true);

    const refused = fakeFetch(metaError(400, 368, "OAuthException"));
    expect(
      (await failure(publisher(refused.fetch).postToPage("Far í boði", "https://x.test")))
        .maybeDone,
    ).toBe(false);

    const unreachable = fakeFetch(() => {
      throw new TypeError("fetch failed", { cause: { code: "ECONNREFUSED" } });
    });
    expect(
      (await failure(publisher(unreachable.fetch).postToPage("Far í boði", "https://x.test")))
        .maybeDone,
    ).toBe(false);
  });
});
