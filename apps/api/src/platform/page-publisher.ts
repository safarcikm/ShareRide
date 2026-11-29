// Posting on PuffinRide's own Facebook Page and Instagram (spec 38; ADR
// 0058): the port the posting job calls. Meta's Graph API in production
// (page-publisher-meta.ts), a fake in tests (page-publisher-fake.ts).

/** A post on the Facebook Page: its ID at Meta and its address. */
export interface PagePost {
  readonly id: string;
  readonly link: string;
}

export interface PagePublisher {
  /** Posts `message` with `link` on the Page. */
  postToPage(message: string, link: string): Promise<PagePost>;
  /** Changes the words of a post the app made. */
  changePagePost(id: string, message: string): Promise<void>;
  /** Removes a post the app made; one already gone counts as removed. */
  removePagePost(id: string): Promise<void>;
  /** The Page's recent post with this link, to adopt one whose answer was lost. */
  findPagePost(link: string): Promise<PagePost | null>;
  /** Publishes the picture at `imageUrl` (a public JPEG) as a story on the Instagram account. */
  postStory(imageUrl: string): Promise<{ readonly id: string }>;
  /** How many posts the app published on the Instagram account in the last 24 hours. */
  storiesInLastDay(): Promise<number>;
}

/**
 * Meta refused or did not answer. It holds Meta's error code and type, never
 * Meta's message, which can repeat what was posted.
 */
export class PagePublishError extends Error {
  override readonly name: string = "PagePublishError";
  /** Meta's error code, such as 190; null when Meta gave none. */
  readonly code: number | null;
  /** Meta's `error_subcode`, such as 33; null when Meta gave none. */
  readonly subcode: number | null;
  /** Meta's error type, such as `OAuthException`, or what went wrong on the way. */
  readonly type: string;
  /** The token no longer works (code 190): all posting stops until it is replaced (3.6). */
  readonly tokenInvalid: boolean;
  /** The request may have done what it asked though its answer was lost (a timeout, a 5xx). */
  readonly maybeDone: boolean;

  constructor(
    message: string,
    details: { code: number | null; subcode?: number | null; type: string; maybeDone: boolean },
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.code = details.code;
    this.subcode = details.subcode ?? null;
    this.type = details.type;
    this.tokenInvalid = details.code === 190;
    this.maybeDone = details.maybeDone;
  }

  /**
   * The post is no longer there: "Object with ID … does not exist" (code
   * 100, subcode 33). Code 100 alone is any invalid parameter.
   */
  get gone(): boolean {
    return this.code === 100 && this.subcode === 33;
  }

  /** `190/OAuthException`: what `page_posts.last_error` keeps. */
  get summary(): string {
    return `${this.code === null ? "-" : String(this.code)}/${this.type}`;
  }
}
