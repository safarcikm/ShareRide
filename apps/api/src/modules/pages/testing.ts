import {
  addVehicleRoute,
  createTripRoute,
  declareLicenceRoute,
  publishTripRoute,
} from "@shareride/contracts";
import { schema } from "@shareride/db";
import { sampleId } from "@shareride/db/seed";
import { operatorRole, type PageNetwork } from "@shareride/domain";
import { eq } from "drizzle-orm";
import type { TestApi } from "../../testing.ts";
import { givePhoto } from "../account/testing.ts";

// Rides and operators for the tests of posting on PuffinRide's pages.

const id = (key: string) => sampleId(`point:${key}`);

/** BSÍ, Borgarnes, Hof in Akureyri: the sample meeting points must be seeded. */
export const pagesRoute = [id("bsi"), id("borgarnes"), id("akureyri")];

/**
 * A published trip of a new driver's, Anna, tomorrow at 09:00 UTC, with
 * the box on Check and publish naming `postOnPages`.
 */
export async function publishedRide(
  api: TestApi,
  postOnPages: PageNetwork[] = ["facebook", "instagram"],
) {
  const signedIn = await api.signIn(api.newPhoneNumber());
  const { accessToken, userId } = signedIn;
  const { db } = api.connection;
  await db
    .update(schema.users)
    .set({ firstName: "Anna", ageConfirmedAt: api.now() })
    .where(eq(schema.users.id, userId));
  const documents = await db.select().from(schema.legalDocuments);
  await db.insert(schema.legalAcceptances).values(
    documents.map((document) => ({
      userId,
      documentId: document.id,
      version: document.version,
      locale: "en",
      acceptedAt: api.now(),
    })),
  );
  const car = await api.client.call(addVehicleRoute, {
    accessToken,
    body: { make: "Toyota", model: "Yaris", colour: "white", registration: null },
  });
  if (!car.ok) throw new Error(car.error.code);
  await api.client.call(declareLicenceRoute, { accessToken, body: { declared: true } });
  await givePhoto(api, userId);
  const day = new Date(api.now().getTime() + 24 * 3600 * 1000).toISOString().slice(0, 10);
  const created = await api.client.call(createTripRoute, {
    accessToken,
    body: { stops: pagesRoute, departure: `${day}T09:00:00.000Z` },
  });
  if (!created.ok) throw new Error(created.error.code);
  const done = await api.client.call(publishTripRoute, {
    accessToken,
    params: { id: created.data.id },
    body: { postOnPages },
  });
  if (!done.ok) throw new Error(done.error.code);
  return { tripId: done.data.id, userId };
}

/** A new member with the console role and a confirmed address, `<id>@example.com`. */
export async function operatorWithEmail(api: TestApi, locale: "is" | "en" = "en") {
  const { userId } = await api.signIn(api.newPhoneNumber());
  await api.connection.db
    .update(schema.users)
    .set({
      firstName: "Olga",
      ageConfirmedAt: api.now(),
      roles: [operatorRole],
      email: `${userId}@example.com`,
      emailVerifiedAt: api.now(),
      locale,
    })
    .where(eq(schema.users.id, userId));
  return { userId, email: `${userId}@example.com` };
}
