import { PagePublishError, type PagePost, type PagePublisher } from "./page-publisher.ts";

// A stand-in for Meta in the posting job's tests (spec 38): it keeps the
// Page's posts and the stories in memory, and fails a call when told to,
// before or after doing it (a lost answer).

type Method = keyof PagePublisher;

export interface FakePagePublisher extends PagePublisher {
  /** The posts on the Page now, by ID. */
  readonly pagePosts: Map<string, { message: string; link: string }>;
  /** The stories published, in order. */
  readonly stories: { readonly id: string; readonly imageUrl: string }[];
  /** Every call, by method, in order. */
  readonly calls: Method[];
  /** Stories the account published in the last 24 hours before these tests. */
  earlierStories: number;
  /** How long each call takes, so that two runs can overlap. */
  delayMs: number;
  /** Runs `action` during the next call of `method`, before it does its work. */
  duringNext(method: Method, action: () => Promise<unknown>): void;
  /**
   * The next call of `method` fails with `error`. With `afterDoing`, it
   * does what it was asked first, as when Meta's answer is lost.
   */
  failNext(method: Method, error: PagePublishError, options?: { afterDoing?: boolean }): void;
}

/** An error such as Meta gives: code 190 is a token that no longer works. */
export function metaRefusal(code: number, options: { maybeDone?: boolean } = {}): PagePublishError {
  return new PagePublishError(`Meta refused (${String(code)}/OAuthException)`, {
    code,
    type: "OAuthException",
    maybeDone: options.maybeDone ?? false,
  });
}

export function createFakePagePublisher(): FakePagePublisher {
  const pagePosts = new Map<string, { message: string; link: string }>();
  const stories: { id: string; imageUrl: string }[] = [];
  const calls: Method[] = [];
  const failures = new Map<Method, { error: PagePublishError; afterDoing: boolean }[]>();
  const actions = new Map<Method, () => Promise<unknown>>();
  let next = 1;

  /** Records the call, and does it unless a failure is due first. */
  async function run<T>(method: Method, work: () => T): Promise<T> {
    calls.push(method);
    await new Promise((resolve) => setTimeout(resolve, fake.delayMs));
    const action = actions.get(method);
    actions.delete(method);
    await action?.();
    const failure = failures.get(method)?.shift();
    if (failure === undefined) return work();
    if (failure.afterDoing) work();
    throw failure.error;
  }

  const fake: FakePagePublisher = {
    pagePosts,
    stories,
    calls,
    earlierStories: 0,
    delayMs: 0,
    duringNext(method, action) {
      actions.set(method, action);
    },
    failNext(method, error, options = {}) {
      failures.set(method, [
        ...(failures.get(method) ?? []),
        { error, afterDoing: options.afterDoing ?? false },
      ]);
    },
    postToPage: (message, link) =>
      run("postToPage", (): PagePost => {
        const id = `111_${String(next++)}`;
        pagePosts.set(id, { message, link });
        return { id, link: `https://www.facebook.com/111/posts/${id.slice(4)}` };
      }),
    changePagePost: (id, message) =>
      run("changePagePost", () => {
        const post = pagePosts.get(id);
        if (post === undefined) {
          throw new PagePublishError("Meta refused (100/GraphMethodException)", {
            code: 100,
            subcode: 33,
            type: "GraphMethodException",
            maybeDone: false,
          });
        }
        post.message = message;
      }),
    removePagePost: (id) =>
      run("removePagePost", () => {
        pagePosts.delete(id);
      }),
    findPagePost: (link) =>
      run("findPagePost", (): PagePost | null => {
        for (const [id, post] of pagePosts) {
          if (post.link === link) {
            return { id, link: `https://www.facebook.com/111/posts/${id.slice(4)}` };
          }
        }
        return null;
      }),
    postStory: (imageUrl) =>
      run("postStory", () => {
        const id = `media-${String(next++)}`;
        stories.push({ id, imageUrl });
        return { id };
      }),
    storiesInLastDay: () => run("storiesInLastDay", () => fake.earlierStories + stories.length),
  };
  return fake;
}
