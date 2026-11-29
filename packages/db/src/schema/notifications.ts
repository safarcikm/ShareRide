import { channels, deliveryStatuses, notificationKinds, outboxEventTypes } from "@shareride/domain";
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { sessions } from "./auth.ts";
import { bookings } from "./bookings.ts";
import { messages } from "./chat.ts";
import { announcements, feedback } from "./beta.ts";
import { privacyRequests } from "./privacy.ts";
import { at, id, oneOf, timestamps } from "./columns.ts";
import { meetingPoints } from "./meeting-points.ts";
import { pagePosts } from "./pages.ts";
import { moderationActions, reports } from "./safety.ts";
import { tripChanges, trips } from "./trips.ts";
import { users } from "./users.ts";

/**
 * What happened, written in the same transaction as the change (ADR 0004's
 * queue in PostgreSQL), for the worker to turn into notifications. The
 * payload holds IDs only, never message text (R7.9). Processed events go
 * after 7 days.
 */
export const outboxEvents = pgTable(
  "outbox_events",
  {
    id: id(),
    kind: text().notNull(),
    /** Such as `{ "bookingId": "…" }`, or `{ "messageId": "…" }`. */
    payload: jsonb().$type<Readonly<Record<string, string>>>().notNull(),
    processedAt: at(),
    /** Failed tries; after `eventAttempts` it is given up: processed, with `failed_at`. */
    attempts: integer().notNull().default(0),
    failedAt: at(),
    ...timestamps,
  },
  (table) => [
    check("outbox_events_kind_check", oneOf(table.kind, outboxEventTypes)),
    // The worker takes the oldest unprocessed events.
    index("outbox_events_waiting_index")
      .on(table.createdAt)
      .where(sql`${table.processedAt} is null`),
  ],
);

/**
 * One notification to one person (spec 7, 3.3): its kind picks the text,
 * which is put into words in the person's language when it is sent. The
 * unique key, made from what caused it and the person, lets a second run
 * of the worker add nothing. Kept 90 days with its deliveries (privacy
 * register: notification log).
 */
export const notifications = pgTable(
  "notifications",
  {
    id: id(),
    recipientId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text().notNull(),
    bookingId: uuid().references(() => bookings.id, { onDelete: "cascade" }),
    /** For a driver's trip reminder, about the trip rather than one booking. */
    tripId: uuid().references(() => trips.id, { onDelete: "cascade" }),
    /** For a new message: the message, whose text the push shows (R7.9). */
    messageId: uuid().references(() => messages.id, { onDelete: "cascade" }),
    /** For a moved departure: the change, for the times before and after (spec 6, 3.2). */
    tripChangeId: uuid().references(() => tripChanges.id, { onDelete: "cascade" }),
    /**
     * For an operator's alert, the new report, never shown in it (spec 9,
     * R9.9); for the reporter, its outcome (3.1.6).
     */
    reportId: uuid().references(() => reports.id, { onDelete: "cascade" }),
    /** For a notice: the operator's action it tells of (spec 9, R9.5). */
    moderationActionId: uuid().references(() => moderationActions.id, { onDelete: "cascade" }),
    /** For an answer to "Ask about my data": the request, whose answer the email gives (spec 11, 3.6). */
    privacyRequestId: uuid().references(() => privacyRequests.id, { onDelete: "cascade" }),
    /** For a reply to feedback: the feedback, whose reply the email gives (spec 12, 3.3.4). */
    feedbackId: uuid().references(() => feedback.id, { onDelete: "cascade" }),
    /** For an announcement: the one whose texts are sent (spec 10, 3.5). */
    announcementId: uuid().references(() => announcements.id, { onDelete: "cascade" }),
    /**
     * For a paused meeting point: the point, which the text names with its
     * reason (spec 2, 3.6.4). Points are never deleted (R2.2).
     */
    meetingPointId: uuid().references(() => meetingPoints.id),
    /** For the operator: a post on PuffinRide's pages to remove by hand (spec 38, 3.6). */
    pagePostId: uuid().references(() => pagePosts.id, { onDelete: "cascade" }),
    uniqueKey: text().notNull(),
    ...timestamps,
  },
  (table) => [
    unique("notifications_key_unique").on(table.uniqueKey),
    check("notifications_kind_check", oneOf(table.kind, notificationKinds)),
    index("notifications_recipient_index").on(table.recipientId, table.createdAt),
    index("notifications_booking_index").on(table.bookingId),
    index("notifications_trip_index").on(table.tripId),
    index("notifications_message_index").on(table.messageId),
    index("notifications_trip_change_index").on(table.tripChangeId),
    index("notifications_report_index").on(table.reportId),
    index("notifications_moderation_action_index").on(table.moderationActionId),
    index("notifications_privacy_request_index").on(table.privacyRequestId),
    index("notifications_feedback_index").on(table.feedbackId),
    index("notifications_page_post_index").on(table.pagePostId),
    // The announcements sent to a person, and an announcement's deliveries.
    index("notifications_announcement_index").on(table.announcementId, table.recipientId),
    // The clean-up finds old ones.
    index("notifications_created_index").on(table.createdAt),
  ],
);

/**
 * A notification on one channel (spec 7, 3.7): queued, being sent, sent,
 * failed, or skipped with the reason, so "nobody told me" can be checked.
 * No text is stored: it is made again from the notification when sent.
 */
export const notificationDeliveries = pgTable(
  "notification_deliveries",
  {
    id: id(),
    notificationId: uuid()
      .notNull()
      .references(() => notifications.id, { onDelete: "cascade" }),
    channel: text().notNull(),
    status: text().notNull(),
    attempts: integer().notNull().default(0),
    /** Queued: when to send. Sending: when the worker's lease runs out. */
    nextAttemptAt: at(),
    /** The provider's reference, such as Expo's push ticket ID. */
    providerRef: text(),
    /** Why it was skipped or failed, such as `no_device` or `interrupted`. */
    reason: text(),
    sentAt: at(),
    ...timestamps,
  },
  (table) => [
    unique("notification_deliveries_channel_unique").on(table.notificationId, table.channel),
    check("notification_deliveries_channel_check", oneOf(table.channel, channels)),
    check("notification_deliveries_status_check", oneOf(table.status, deliveryStatuses)),
    check(
      "notification_deliveries_next_check",
      sql`(${table.status} in ('queued', 'sending')) = (${table.nextAttemptAt} is not null)`,
    ),
    // The worker takes those due.
    index("notification_deliveries_due_index")
      .on(table.nextAttemptAt)
      .where(sql`${table.status} in ('queued', 'sending')`),
  ],
);

/**
 * A notification that waits for a moment (spec 7, 3.3): the halfway and
 * pay reminders, the email about unread messages, and the trip reminders
 * (3.5), a passenger's by booking and a driver's by trip. At `run_at` the
 * worker checks it still applies, then sends it or drops it, and sets
 * `done_at`. The key makes scheduling the same thing twice a no-op, and
 * only one unread messages email waits per booking and reader, even when
 * two workers schedule one at once.
 */
export const scheduledNotifications = pgTable(
  "scheduled_notifications",
  {
    id: id(),
    key: text().notNull(),
    kind: text().notNull(),
    bookingId: uuid().references(() => bookings.id, { onDelete: "cascade" }),
    /** For a driver's trip reminder: the trip. */
    tripId: uuid().references(() => trips.id, { onDelete: "cascade" }),
    /**
     * Whom it is for when that is not given by its kind: the driver or the
     * passenger of the booking, for the unread messages email.
     */
    recipient: text(),
    runAt: at().notNull(),
    doneAt: at(),
    ...timestamps,
  },
  (table) => [
    unique("scheduled_notifications_key_unique").on(table.key),
    check("scheduled_notifications_kind_check", oneOf(table.kind, notificationKinds)),
    check(
      "scheduled_notifications_recipient_check",
      oneOf(table.recipient, ["driver", "passenger"]),
    ),
    index("scheduled_notifications_due_index")
      .on(table.runAt)
      .where(sql`${table.doneAt} is null`),
    uniqueIndex("scheduled_notifications_unread_waiting_unique")
      .on(table.bookingId, table.recipient)
      .where(sql`${table.kind} = 'unread_messages' and ${table.doneAt} is null`),
  ],
);

/**
 * The Expo push token of a signed-in device (spec 7, section 6): one per
 * session, gone when the session ends or the token is reported invalid. A
 * token belongs to one session only: registered again, it moves to the
 * newest, so a device never gets two people's news.
 */
export const pushTokens = pgTable(
  "push_tokens",
  {
    id: id(),
    sessionId: uuid()
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    platform: text().notNull(),
    token: text().notNull(),
    ...timestamps,
  },
  (table) => [
    unique("push_tokens_session_unique").on(table.sessionId),
    unique("push_tokens_token_unique").on(table.token),
    check("push_tokens_platform_check", sql`${table.platform} in ('ios', 'android', 'web')`),
    index("push_tokens_user_index").on(table.userId),
  ],
);

/**
 * A push the push service took, to ask 15 minutes later whether the phone's
 * own push service did: a token it reports as no longer registered is
 * removed. Gone once asked about, or with its token.
 */
export const pushTickets = pgTable(
  "push_tickets",
  {
    /** The push service's ticket ID. */
    id: text().primaryKey(),
    pushTokenId: uuid()
      .notNull()
      .references(() => pushTokens.id, { onDelete: "cascade" }),
    checkAt: at().notNull(),
    ...timestamps,
  },
  (table) => [index("push_tickets_check_index").on(table.checkAt)],
);

/**
 * What a person turned off (spec 7, 3.6, item 1; R7.8): trip reminders, and
 * later beta news (spec 10). No row means both on, and for an operator no
 * email about new members (spec 25).
 */
export const notificationPreferences = pgTable("notification_preferences", {
  userId: uuid()
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  reminders: boolean().notNull().default(true),
  betaNews: boolean().notNull().default(true),
  /**
   * An operator's email about new members (spec 25, R25.1): when they turned
   * it on, which is where its first count starts; empty for off.
   */
  newMembersSince: at(),
  ...timestamps,
});
