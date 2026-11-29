import { pageNetworks, pagePostStatuses } from "@shareride/domain";
import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { at, id, oneOf, timestamps } from "./columns.ts";
import { trips } from "./trips.ts";

/**
 * A ride's post on PuffinRide's Facebook Page or its story on PuffinRide's
 * Instagram (spec 38, 3.3 to 3.5; ADR 0058): one row a ride and network,
 * made at publishing for each network its driver chose. The job posts it
 * when due, changes the Facebook post when the ride changes and removes it
 * when the ride goes. A removal still owed once the trip is deleted or made
 * anonymous keeps its row, with no trip: only the network, Meta's ID and
 * its tries.
 */
export const pagePosts = pgTable(
  "page_posts",
  {
    id: id(),
    tripId: uuid().references(() => trips.id, { onDelete: "set null" }),
    network: text().notNull(),
    status: text().notNull().default("due"),
    /** 15 minutes after publishing, or 1 minute after it was turned on later (R38.3). */
    dueAt: at().notNull(),
    /** The Page post's or the story's ID at Meta, once posted. */
    metaId: text(),
    /** The Facebook post's address, for Share this ride and the operator. */
    metaLink: text(),
    postedAt: at(),
    removedAt: at(),
    /** Failed tries of the step under way (posting, or removing). */
    attempts: integer().notNull().default(0),
    /** When to try again after a failure; null to act when due. */
    nextTryAt: at(),
    /** The first of the failures in a row, for the operator's email after 24 hours. */
    failingSince: at(),
    /** Meta's error code and type, such as `190/OAuthException`; never a message. */
    lastError: text(),
    /** A hash of the Facebook post's words as posted, to tell when the ride changed. */
    wordsHash: text(),
    /** When the operator was emailed to remove it by hand. */
    handedOverAt: at(),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("page_posts_trip_network_unique").on(table.tripId, table.network),
    // The job takes what is due, or due to be tried again.
    index("page_posts_waiting_index").on(table.status, table.nextTryAt),
    check("page_posts_network_check", oneOf(table.network, pageNetworks)),
    check("page_posts_status_check", oneOf(table.status, pagePostStatuses)),
    check("page_posts_attempts_check", sql`${table.attempts} >= 0`),
  ],
);

/**
 * How posting stands, one row (spec 38, 3.6): stopped by Meta's error 190
 * for the token whose fingerprint it keeps, and what the console shows
 * under the switches. Not about anyone.
 */
export const pagePostingState = pgTable(
  "page_posting_state",
  {
    id: integer().primaryKey().default(1),
    /** A hash of the token Meta refused; posting resumes once the token is another. */
    stoppedTokenFingerprint: text(),
    stoppedAt: at(),
    lastPostedFacebookAt: at(),
    lastPostedInstagramAt: at(),
    /** Meta's error code and type with the network, such as `instagram 9007/OAuthException`. */
    lastProblem: text(),
    lastProblemAt: at(),
    ...timestamps,
  },
  (table) => [check("page_posting_state_one_row_check", sql`${table.id} = 1`)],
);
