import type { ExportSection, PersonalDataCategory } from "@shareride/domain";

/**
 * What each table holds about a person, which part of "Download my data" it
 * feeds, which columns point at a person, and what account deletion does to
 * its rows (spec 11, 3.5; privacy self-service plan, 4.2 and 4.6). The kind
 * of data sums it up (`deletionEffects` in the domain); this says it column
 * by column. A test fails until every table, every column pointing at a
 * person and every text column of a kept row is listed here, so a new table
 * or column never escapes export or erasure. Keep it in step with the record
 * of processing in docs/compliance/privacy-gdpr.md.
 */
export interface TablePrivacy {
  /** The kind of personal data, or null when the table holds nothing linked to a person. */
  readonly category: PersonalDataCategory | null;
  /** The export section the table feeds, or why it is left out. */
  readonly export: { readonly section: ExportSection } | { readonly leftOut: string };
  /** Columns that hold a person's ID, by their names in the schema, with or without a foreign key. */
  readonly personColumns: readonly string[];
  /**
   * What erasing an account does to the person's rows: `erase` deletes them;
   * `keep` keeps them for the other people, linked to the shared former
   * member, with the `emptied` columns cleared and the `kept` ones as they
   * are; `leave` leaves them exactly as they are, the erased ID pointing at
   * nothing. Null when the table holds nothing linked to a person. The
   * erasure (apps/api/src/modules/privacy/erasure.ts) follows this.
   */
  readonly onDeletion: Deletion | null;
  /**
   * UUID columns that point nowhere: not a foreign key to a person, such as
   * a retry key, or the person's own public reference stored on their row.
   * A row moved to the former member gets new ones, so keys unique per
   * person never collide there.
   */
  readonly otherIds?: readonly string[];
}

export type Deletion =
  | { readonly rows: "erase"; readonly note?: string }
  | { readonly rows: "leave"; readonly note: string }
  | {
      readonly rows: "keep";
      readonly emptied: readonly string[];
      readonly kept: readonly string[];
      readonly note?: string;
    };

const notAboutAPerson = (leftOut: string): TablePrivacy => ({
  category: null,
  export: { leftOut },
  personColumns: [],
  onDeletion: null,
});

const erase = { rows: "erase" } as const;
const keep = (kept: readonly string[], emptied: readonly string[] = [], note?: string) =>
  ({ rows: "keep", kept, emptied, ...(note === undefined ? {} : { note }) }) as const;

export const personalData: Readonly<Record<string, TablePrivacy>> = {
  users: {
    category: "account",
    export: { section: "account" },
    personColumns: [],
    onDeletion: { rows: "erase", note: "the row itself; what is kept moves to the former member" },
    // The person's public reference for their profile (`/people/{profileId}`):
    // random, never their ID, and erased with the row.
    otherIds: ["profileId"],
  },
  photo_files_to_delete: notAboutAPerson(
    "random keys of photo files waiting to be deleted from storage, gone within minutes",
  ),
  verification_codes: notAboutAPerson(
    "keyed hashes of a number or an email and a code, not linked to an account and gone within minutes",
  ),
  email_sign_ins: {
    category: "account",
    export: {
      leftOut:
        "an email sign-in waiting for its phone step: not yet linked to an account, gone within 30 minutes, then deleted by the hourly clean-up",
    },
    personColumns: [],
    onDeletion: {
      rows: "leave",
      note: "not linked to an account: gone within 30 minutes of the code, then deleted by the hourly clean-up",
    },
  },
  rate_limit_events: notAboutAPerson(
    "keyed hashes of numbers and network addresses, not linked to an account, kept 24 hours",
  ),
  sessions: {
    category: "devices",
    export: { section: "devices" },
    personColumns: ["userId"],
    onDeletion: erase,
  },
  session_tokens: {
    category: "devices",
    export: { leftOut: "token hashes only; the devices come from sessions" },
    personColumns: [],
    onDeletion: erase,
  },
  email_verifications: {
    category: "account",
    export: { section: "email_waiting" },
    personColumns: ["userId"],
    onDeletion: erase,
  },
  member_passwords: {
    category: "account",
    export: { section: "sign_in_methods" },
    personColumns: ["userId"],
    onDeletion: erase,
  },
  member_passkeys: {
    category: "devices",
    export: { section: "sign_in_methods" },
    personColumns: ["userId"],
    onDeletion: erase,
  },
  member_passkey_challenges: {
    category: "devices",
    export: { leftOut: "random challenges for a passkey to sign, good for 5 minutes" },
    personColumns: ["userId"],
    onDeletion: erase,
  },
  identities: {
    category: "account",
    export: { section: "sign_in_methods" },
    personColumns: ["userId"],
    onDeletion: erase,
  },
  provider_sign_ins: {
    category: "account",
    export: {
      leftOut:
        "a Google or Apple sign-in on its way: gone within 30 minutes, then deleted by the hourly clean-up",
    },
    personColumns: ["linkUserId"],
    onDeletion: erase,
  },
  apple_tokens_to_revoke: notAboutAPerson(
    "Apple's refresh tokens of links that ended, with no account ID, sent to Apple to revoke within minutes and dropped after 7 days",
  ),
  legal_documents: notAboutAPerson("the documents themselves, the same for everyone"),
  legal_acceptances: {
    category: "consents",
    export: { section: "legal_acceptances" },
    personColumns: ["userId"],
    onDeletion: erase,
  },
  notification_preferences: {
    category: "consents",
    export: { section: "settings" },
    personColumns: ["userId"],
    onDeletion: erase,
  },
  push_tokens: {
    category: "devices",
    export: { section: "devices" },
    personColumns: ["userId"],
    onDeletion: erase,
  },
  push_tickets: {
    category: "devices",
    export: { leftOut: "the push service's receipt for one push, kept at most 24 hours" },
    personColumns: [],
    onDeletion: erase,
  },
  vehicles: {
    category: "vehicles",
    export: { section: "vehicles" },
    personColumns: ["ownerId"],
    onDeletion: keep(
      ["make", "model", "colour"],
      ["registration"],
      "only cars a published trip used are kept, for that trip; the rest are deleted",
    ),
  },
  meeting_points: notAboutAPerson("public places chosen by the operator"),
  meeting_point_photos: notAboutAPerson(
    "photos of public places, faces and number plates blurred by the operator",
  ),
  meeting_point_issues: {
    category: "moderation",
    // While open, the problems the person reported; resolving removes the link (spec 2, section 7).
    export: { section: "meeting_point_reports" },
    personColumns: ["reporterId", "resolvedById"],
    onDeletion: keep(
      ["reason", "note", "status", "resolutionNote"],
      [],
      "a problem with a public place, kept for the operator's queue and deleted 12 months after it is resolved (spec 2, section 7)",
    ),
  },
  places: notAboutAPerson("public place names"),
  legs: notAboutAPerson("driving distances between meeting points"),
  trips: {
    category: "trips_and_bookings",
    export: { section: "trips_posted" },
    personColumns: ["driverId"],
    onDeletion: keep(
      [
        "status",
        "bookingMode",
        "luggage",
        "pets",
        "smoking",
        "chat",
        "cancelledBy",
        "cancelReason",
        // The networks it was to be posted on (spec 38): no more than a choice.
        "postOnPages",
      ],
      // The operator's note on whether its cancellation counts was theirs only.
      ["note", "cancelNote", "overruleNote"],
      "drafts are deleted, and trips not yet departed are cancelled first",
    ),
  },
  // A ride's post on PuffinRide's Facebook Page or Instagram (spec 38, 7):
  // the trip's ID and Meta's IDs, no person. An erasure cancels the trips
  // first, so their Facebook posts are removed; a removal still owed stays,
  // and 3 years after the trip it no longer names the trip.
  page_posts: {
    category: "trips_and_bookings",
    export: {
      leftOut:
        "IDs of the posts on PuffinRide's pages; the trip's route and times are in its own part",
    },
    personColumns: [],
    onDeletion: {
      rows: "leave",
      note: "the trips are cancelled first, which removes their Facebook posts; stories end within 24 hours",
    },
  },
  page_posting_state: notAboutAPerson("whether posting on PuffinRide's pages is stopped, one row"),
  trip_stops: {
    category: "trips_and_bookings",
    export: { section: "trips_posted" },
    personColumns: [],
    onDeletion: keep([]),
  },
  segments: {
    category: "trips_and_bookings",
    export: { section: "trips_posted" },
    personColumns: [],
    onDeletion: keep(["currency"]),
  },
  trip_changes: {
    category: "trips_and_bookings",
    export: { section: "trips_posted" },
    personColumns: [],
    // The values hold times, seats, prices, a car's make, model and colour,
    // and stops; for the note, only whether it changed (privacy register).
    onDeletion: keep(["kind", "before", "after"]),
  },
  bookings: {
    category: "trips_and_bookings",
    export: { section: "bookings" },
    personColumns: ["passengerId"],
    onDeletion: keep(
      ["status", "currency", "declineReason", "cancelledBy", "cancelReason", "paymentMethod"],
      ["message", "cancelNote", "overruleNote"],
    ),
    otherIds: ["attemptKey"],
  },
  check_ins: {
    category: "trips_and_bookings",
    export: { section: "bookings" },
    personColumns: ["userId"],
    // "I'm here" times, a time only, matter to the other side if they disagree
    // (spec 8, 3.5). A driver's own are exported with their trip's stops.
    onDeletion: keep([]),
  },
  disputes: {
    category: "trips_and_bookings",
    export: { section: "bookings" },
    personColumns: [],
    // What was reported and how it ended decide a refund and reliability
    // for the other side too (spec 8, 3.5). The notes were for the
    // operator, and go. Each side's export has its own note only: a
    // passenger's with their booking, a driver's with the trip's passengers.
    onDeletion: keep(
      ["kind", "answer", "outcome", "decidedBy"],
      ["note", "answerNote", "decisionNote"],
    ),
  },
  reviews: {
    category: "reviews_written",
    export: { section: "bookings" },
    personColumns: ["authorId", "subjectId"],
    // The reviews a person wrote stay for the people they are about, by "A
    // former member" (spec 8, 3.7.5). Those about them go (reviews_received):
    // the erasure deletes them by subject before it moves the rest. 3 years
    // after the trip they move to the former member too, on no booking, and
    // Download my data lists those about the person apart (A51).
    onDeletion: keep(
      ["authorRole", "comment"],
      [],
      "reviews about the person are erased first; those they wrote move to the former member",
    ),
  },
  booking_segment_prices: {
    category: "trips_and_bookings",
    export: { section: "bookings" },
    personColumns: [],
    onDeletion: keep([]),
  },
  // What the person's rides saved on trips made anonymous 3 years after,
  // kept so their totals stay (spec 34, 3.11): only theirs, gone with them.
  co2_carried: {
    category: "account",
    export: { section: "co2_saved" },
    personColumns: ["userId"],
    onDeletion: erase,
  },
  payments: {
    category: "payments",
    export: { section: "payments" },
    personColumns: [],
    onDeletion: keep(["provider", "providerRef", "currency", "status"]),
  },
  conversations: {
    category: "messages",
    export: { section: "conversations" },
    personColumns: [],
    onDeletion: keep([]),
  },
  messages: {
    category: "messages",
    export: { section: "conversations" },
    personColumns: ["senderId"],
    // The other person sees "Message deleted". In a conversation a report
    // covers, the emptied columns stay for the operator until the report's
    // time is over, with whether the driver or the passenger sent it
    // (erasure.ts, spec 9 section 7).
    onDeletion: keep(["kind", "sentAs"], ["body", "key", "params"]),
    otherIds: ["clientId"],
  },
  erased_accounts: notAboutAPerson(
    "the former IDs of erased accounts, kept 30 days to erase them again after a restore",
  ),
  blocked_numbers: notAboutAPerson(
    "keyed hashes of the numbers of erased suspended accounts, linked to no account",
  ),
  privacy_requests: {
    category: "privacy_requests",
    export: { section: "privacy_requests" },
    personColumns: ["userId"],
    onDeletion: keep(
      ["kind", "text", "answer"],
      [],
      "kept 3 years after the answer, to show it was answered (legal obligation)",
    ),
  },
  retention_runs: notAboutAPerson("how many records each clean-up rule erased, never which"),
  holds: {
    category: "audit",
    export: {
      leftOut:
        "the operator's records of what is kept for a dispute or claim; asked about through Ask about my data",
    },
    personColumns: ["subjectId", "setBy"],
    onDeletion: {
      rows: "leave",
      note: "an account is not erased while a hold covers it; an ended hold keeps the IDs, and goes 3 years after its end",
    },
  },
  data_exports: {
    category: "exports",
    export: { leftOut: "the exports themselves, kept 7 days" },
    personColumns: ["userId"],
    onDeletion: erase,
  },
  outbox_events: notAboutAPerson("IDs of what happened, kept 7 days once processed"),
  notifications: {
    category: "notification_log",
    export: { section: "notifications" },
    personColumns: ["recipientId"],
    onDeletion: erase,
  },
  notification_deliveries: {
    category: "notification_log",
    export: { section: "notifications" },
    personColumns: [],
    onDeletion: erase,
  },
  scheduled_notifications: {
    category: "notification_log",
    export: { leftOut: "reminders not yet sent, IDs and times only" },
    personColumns: [],
    onDeletion: {
      rows: "erase",
      note: "reminders of the person's trips and bookings, all cancelled or over by then",
    },
  },
  operator_sessions: {
    category: "devices",
    export: { leftOut: "the operator's own console sign-ins, deleted 30 days after they end" },
    personColumns: ["userId"],
    onDeletion: erase,
  },
  operator_passkeys: {
    category: "devices",
    export: { leftOut: "the operator's own passkeys: public keys and names, no secret" },
    personColumns: ["userId"],
    onDeletion: erase,
  },
  operator_setup_links: {
    category: "devices",
    export: { leftOut: "a hash of a link that worked once, for 30 minutes" },
    personColumns: ["userId"],
    onDeletion: erase,
  },
  operator_challenges: {
    category: "devices",
    export: { leftOut: "random challenges for a passkey to sign, good for 5 minutes" },
    personColumns: ["userId"],
    onDeletion: erase,
  },
  audit_log: {
    category: "audit",
    export: { leftOut: "operator actions, kept 3 years for accountability (spec 9, 3.8)" },
    personColumns: ["operatorUserId"],
    onDeletion: {
      rows: "leave",
      note: "kept as they are: the database refuses changes, and deletes before 3 years",
    },
    otherIds: ["operatorSessionId"],
  },
  setting_changes: {
    category: "audit",
    export: {
      leftOut: "the operator's changes of settings, kept as the rules' history (spec 10, 3.2.5)",
    },
    personColumns: ["changedBy"],
    onDeletion: {
      rows: "leave",
      note: "kept as they are: the database refuses changes and deletes (R10.2)",
    },
  },
  feedback: {
    category: "feedback",
    export: { section: "feedback" },
    personColumns: ["userId"],
    onDeletion: erase,
  },
  feedback_screenshots: {
    category: "feedback",
    // The pictures are files in the export's ZIP (spec 12, section 7).
    export: { section: "feedback" },
    personColumns: [],
    onDeletion: { rows: "erase", note: "with the feedback they came with" },
  },
  invite_codes: {
    category: "audit",
    export: {
      leftOut:
        "the operator's invite codes of the closed beta; a member's own account says nothing of the code beyond its ID (spec 12, section 7)",
    },
    personColumns: ["createdBy"],
    onDeletion: {
      rows: "leave",
      note: "kept, so the count of a code's uses stays true; the erased account's own row, with the code it joined with, goes",
    },
  },
  search_log: {
    ...notAboutAPerson(
      "what was searched for, never by whom: no person, session, device or address, and the time cut to the hour (spec 10, 3.4.5; R10.6)",
    ),
    // A place or a meeting point, never a person.
    otherIds: ["fromId", "toId"],
  },
  corridors: notAboutAPerson("the operator's corridors: names and places (spec 10, 3.4.1)"),
  flyer_scans: notAboutAPerson(
    "how often each numbered flyer's code was opened, by day: no person, time of day, address or browser (spec 39, 3.4; R39.3)",
  ),
  flyers: notAboutAPerson(
    "the operator's notes of where each numbered flyer is: places, never people (spec 39, 3.5)",
  ),
  weekly_metrics: notAboutAPerson(
    "weekly counts and sums per corridor, about nobody in particular (spec 10, 3.4.2 and section 7)",
  ),
  announcements: {
    category: "audit",
    export: {
      leftOut:
        "the operator's news about the beta, the same for everyone it went to; which ones reached a person is in their notifications (spec 10, 3.5)",
    },
    personColumns: ["createdBy"],
    onDeletion: {
      rows: "leave",
      note: "kept, so the list of what was sent stays whole; the operator's ID then points at nothing",
    },
  },
  reports: {
    category: "moderation",
    // Only the reports the person filed, with their outcomes: never who reported them (3.1.6).
    export: { section: "reports" },
    personColumns: ["reporterId", "subjectUserId", "closedById"],
    onDeletion: keep(
      ["subject", "category", "description", "status", "outcome"],
      [],
      "kept 3 years after closure for safety, the person's side emptied (spec 9, section 7)",
    ),
  },
  moderation_actions: {
    category: "moderation",
    // The person's notices: what ShareRide did and why, and their appeal (R9.5); never which operator.
    export: { section: "notices" },
    personColumns: ["userId", "operatorId", "appealAnsweredById"],
    onDeletion: keep(
      ["kind", "rule", "reason", "contentKind", "appealText", "appealAnswer", "appealOutcome"],
      [],
      "kept 3 years for safety, as reports, so a suspension cannot be undone by deleting (spec 9, section 7)",
    ),
    otherIds: ["contentId"],
  },
  operator_notes: {
    category: "moderation",
    // The notes about the person, never who wrote them (spec 9, 3.5.3; A49).
    export: { section: "notes" },
    personColumns: ["userId", "byId"],
    // Notes about the person go with them: the erasure deletes them by
    // person before it moves the rest. Those an operator wrote about others
    // stay for the console, by the former member.
    onDeletion: keep(
      ["text"],
      [],
      "notes about the person are erased first; those an operator wrote about others move to the former member",
    ),
  },
  blocks: {
    category: "blocks",
    // Only the blocks the person made: who blocked them is never shown (R9.4).
    export: { section: "blocks" },
    personColumns: ["blockerId", "blockedId"],
    onDeletion: { rows: "erase", note: "blocks made by the person and blocks of them" },
  },
};
