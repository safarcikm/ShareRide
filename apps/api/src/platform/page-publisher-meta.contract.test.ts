// Checks the Meta client against the real Graph API without showing
// anything to anyone: an unpublished Page post is made, changed and
// removed (twice, to see Meta's answer for one already gone), the Page's
// posts and the Instagram quota are read, and a story container is made
// and left unpublished (Meta drops it after 24 hours). `pnpm --filter
// @shareride/api test:contract` with META_PAGE_ID, META_PAGE_TOKEN and
// META_INSTAGRAM_ID set, and META_TEST_IMAGE_URL, a public JPEG, for the
// story. Not part of the CI run; the token stays in Render and the shell.
import { describe, expect, it } from "vitest";
import { createMetaPagePublisher, graphVersion } from "./page-publisher-meta.ts";

const pageId = process.env["META_PAGE_ID"];
const token = process.env["META_PAGE_TOKEN"];
const instagramId = process.env["META_INSTAGRAM_ID"];
const imageUrl = process.env["META_TEST_IMAGE_URL"];

const graph = `https://graph.facebook.com/${graphVersion}`;

/** A call the client does not make (it never makes unpublished posts or leaves a container). */
async function raw(path: string, params: Record<string, string>, method = "POST") {
  const query = new URLSearchParams({ ...params, access_token: token ?? "" });
  const response =
    method === "POST"
      ? await fetch(`${graph}/${path}`, { method, body: query })
      : await fetch(`${graph}/${path}?${query.toString()}`);
  const answer = (await response.json()) as Record<string, unknown>;
  // Only Meta's code: its message can hold what was posted.
  const error = answer["error"] as { code?: number } | undefined;
  expect(response.ok, `Meta refused ${path} (${String(error?.code)})`).toBe(true);
  return answer;
}

describe.skipIf(pageId === undefined || token === undefined || instagramId === undefined)(
  "Meta contract (Graph API, nothing shown)",
  () => {
    const meta = () =>
      createMetaPagePublisher({
        pageId: pageId ?? "",
        token: token ?? "",
        instagramId: instagramId ?? null,
      });

    it("changes and removes a Page post, and counts one already gone as removed", async () => {
      const made = await raw(`${pageId ?? ""}/feed`, {
        message: "PuffinRide contract test: unpublished, never shown.",
        published: "false",
      });
      const id = String(made["id"]);

      await meta().changePagePost(id, "PuffinRide contract test: changed, never shown.");
      await meta().removePagePost(id);
      await expect(meta().removePagePost(id)).resolves.toBeUndefined();
    });

    it("reads the Page's recent posts and the Instagram account's quota", async () => {
      await expect(meta().findPagePost("https://puffinride.is/contract-test")).resolves.toBeNull();
      await expect(meta().storiesInLastDay()).resolves.toEqual(expect.any(Number));
    });

    it.skipIf(imageUrl === undefined)(
      "makes a story container that Instagram readies, left unpublished",
      async () => {
        const container = await raw(`${instagramId ?? ""}/media`, {
          media_type: "STORIES",
          image_url: imageUrl ?? "",
        });
        let status: unknown = "IN_PROGRESS";
        for (let tries = 0; tries < 30 && status === "IN_PROGRESS"; tries += 1) {
          await new Promise((resolve) => setTimeout(resolve, 2_000));
          status = (await raw(String(container["id"]), { fields: "status_code" }, "GET"))[
            "status_code"
          ];
        }
        expect(status).toBe("FINISHED");
      },
      70_000,
    );
  },
);
