import { neverLeft } from "./maybe-sent.ts";
import { PagePublishError, type PagePost, type PagePublisher } from "./page-publisher.ts";

// PuffinRide's Facebook Page and Instagram through Meta's Graph API (spec
// 38; ADR 0058): a few plain `fetch` calls, no SDK. The Page's token goes
// in a POST's form, or in the query of a GET or DELETE, and never into an
// error or a log line. Errors keep Meta's code and type, never its message.

/** The Graph API version, pinned: the newest in Meta's changelog when built (v26.0, July 2026). */
export const graphVersion = "v26.0";

const graph = `https://graph.facebook.com/${graphVersion}`;

export interface MetaPagePublisherOptions {
  readonly pageId: string;
  /** The Page's long-lived token (spec 38, 10); a secret, in Render only. */
  readonly token: string;
  /** The Instagram business account linked to the Page; null when stories are not set up. */
  readonly instagramId: string | null;
  /** How often, and how long at most, to wait for a story's picture to be ready. */
  readonly storyWait?: { readonly everyMs: number; readonly atMostMs: number };
  readonly timeoutMs?: number;
  readonly fetch?: typeof globalThis.fetch;
}

const field = (from: unknown, name: string): unknown =>
  typeof from === "object" && from !== null && name in from
    ? (from as Record<string, unknown>)[name]
    : undefined;

const text = (value: unknown): string | null => (typeof value === "string" ? value : null);

const whole = (value: unknown): number | null =>
  typeof value === "number" && Number.isInteger(value) ? value : null;

/** Meta's code, subcode and type from an error answer; never its message. */
function metaError(answer: unknown): { code: number | null; subcode: number | null; type: string } {
  const error = field(answer, "error");
  const type = text(field(error, "type"));
  return {
    code: whole(field(error, "code")),
    subcode: whole(field(error, "error_subcode")),
    // A type is a word such as OAuthException; anything else is not kept.
    type: type !== null && /^[A-Za-z]{1,60}$/.test(type) ? type : "unknown",
  };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function createMetaPagePublisher(options: MetaPagePublisherOptions): PagePublisher {
  const fetch = options.fetch ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? 30_000;
  const storyWait = options.storyWait ?? { everyMs: 2_000, atMostMs: 60_000 };
  const { pageId, token } = options;

  /**
   * One call to the Graph API. `changes` says whether the call makes or
   * changes something, so a lost answer may mean it was done.
   */
  async function call(
    method: "GET" | "POST" | "DELETE",
    path: string,
    params: Readonly<Record<string, string>>,
    changes: boolean,
  ): Promise<unknown> {
    const what = `${method} ${path.split("?")[0] ?? ""}`;
    let url = `${graph}/${path}`;
    let body: URLSearchParams | undefined;
    if (method === "POST") {
      body = new URLSearchParams({ ...params, access_token: token });
    } else {
      url += `?${new URLSearchParams({ ...params, access_token: token }).toString()}`;
    }
    let response: Response;
    try {
      response = await fetch(url, {
        method,
        ...(body === undefined ? {} : { body }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      const left = !neverLeft(error);
      throw new PagePublishError(
        left ? `Meta did not answer (${what})` : `Meta could not be reached (${what})`,
        { code: null, type: left ? "no_answer" : "unreachable", maybeDone: left && changes },
        { cause: error },
      );
    }
    const answer: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const { code, subcode, type } = metaError(answer);
      throw new PagePublishError(
        `Meta refused ${what} (HTTP ${String(response.status)}, ${code === null ? "-" : String(code)}/${type})`,
        { code, subcode, type, maybeDone: changes && response.status >= 500 },
      );
    }
    return answer;
  }

  /** An ID in an answer, or an error saying the answer was out of shape. */
  function idOf(answer: unknown, changes: boolean): string {
    const id = text(field(answer, "id"));
    if (id === null) {
      throw new PagePublishError("Meta's answer had no ID", {
        code: null,
        type: "odd_answer",
        maybeDone: changes,
      });
    }
    return id;
  }

  function instagram(): string {
    if (options.instagramId === null) {
      throw new PagePublishError("Instagram is not set up", {
        code: null,
        type: "not_set_up",
        maybeDone: false,
      });
    }
    return options.instagramId;
  }

  return {
    async postToPage(message, link) {
      const id = idOf(await call("POST", `${pageId}/feed`, { message, link }, true), true);
      // The post is up; its address is only for showing, so a failure here
      // keeps Facebook's address for the ID.
      const read = await call("GET", id, { fields: "permalink_url" }, false).catch(() => null);
      return { id, link: text(field(read, "permalink_url")) ?? `https://www.facebook.com/${id}` };
    },

    async changePagePost(id, message) {
      await call("POST", id, { message }, true);
    },

    async removePagePost(id) {
      try {
        await call("DELETE", id, {}, true);
      } catch (error) {
        // Already gone: Meta answers that the object does not exist.
        if (error instanceof PagePublishError && error.gone) return;
        throw error;
      }
    },

    async findPagePost(link) {
      const answer = await call(
        "GET",
        `${pageId}/published_posts`,
        { fields: "id,permalink_url,attachments{unshimmed_url,url}", limit: "25" },
        false,
      );
      const posts = field(answer, "data");
      for (const post of Array.isArray(posts) ? (posts as unknown[]) : []) {
        const attachments = field(field(post, "attachments"), "data");
        const links = (Array.isArray(attachments) ? (attachments as unknown[]) : []).flatMap(
          (attachment) => [
            text(field(attachment, "unshimmed_url")),
            text(field(attachment, "url")),
          ],
        );
        const id = text(field(post, "id"));
        if (id !== null && links.includes(link)) {
          return {
            id,
            link: text(field(post, "permalink_url")) ?? `https://www.facebook.com/${id}`,
          } satisfies PagePost;
        }
      }
      return null;
    },

    async postStory(imageUrl) {
      const account = instagram();
      // Making the container publishes nothing; a failure up to publishing
      // leaves no story.
      const container = idOf(
        await call(
          "POST",
          `${account}/media`,
          { media_type: "STORIES", image_url: imageUrl },
          false,
        ),
        false,
      );
      const until = Date.now() + storyWait.atMostMs;
      for (;;) {
        const status = text(
          field(await call("GET", container, { fields: "status_code" }, false), "status_code"),
        );
        if (status === "FINISHED") break;
        if (status === "ERROR" || status === "EXPIRED") {
          throw new PagePublishError(`Instagram could not take the picture (${status})`, {
            code: null,
            type: "story_failed",
            maybeDone: false,
          });
        }
        if (Date.now() >= until) {
          throw new PagePublishError("Instagram's picture was not ready in time", {
            code: null,
            type: "story_not_ready",
            maybeDone: false,
          });
        }
        await sleep(storyWait.everyMs);
      }
      return {
        id: idOf(
          await call("POST", `${account}/media_publish`, { creation_id: container }, true),
          true,
        ),
      };
    },

    async storiesInLastDay() {
      const answer = await call(
        "GET",
        `${instagram()}/content_publishing_limit`,
        { fields: "quota_usage,config" },
        false,
      );
      // Meta answers with a list of one; an object alone is read the same.
      const data = field(answer, "data");
      const used = field(Array.isArray(data) ? (data as unknown[])[0] : data, "quota_usage");
      return typeof used === "number" && used >= 0 ? used : 0;
    },
  };
}
