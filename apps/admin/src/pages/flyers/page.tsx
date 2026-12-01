import {
  adminFlyersRoute,
  adminSetFlyerPlaceRoute,
  type AdminFlyer,
  type AdminFlyers,
} from "@shareride/contracts";
import {
  flyerLabel,
  flyerNumberOf,
  flyerNumbers,
  flyerPlaceMaxLength,
  flyerPlaceOf,
  flyerPlacingHours,
  flyerScannedOf,
  flyerScannedQueryName,
} from "@shareride/domain";
import { formatCount, formatDate } from "@shareride/i18n";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useConsole } from "../../console.tsx";
import { placingFlyers, setPlacingFlyers } from "./placing.ts";

type Loaded =
  | { readonly state: "loading" }
  | { readonly state: "failed" }
  | {
      readonly state: "ready";
      readonly overview: AdminFlyers;
      /** Loading it again failed: the list shown is the one from before. */
      readonly stale: boolean;
    };

/** What the form starts with: empty, or a row's flyer after its Edit. */
interface Draft {
  readonly number: string;
  readonly place: string;
  /** Changes on every Edit and save, so the form starts again with these values. */
  readonly key: number;
  /** The field to put the cursor in as the form starts: the note after an Edit, the number after a save. */
  readonly focus: "number" | "place" | null;
}

/**
 * Flyers (spec 39, 3.5): how often each numbered flyer's code was opened,
 * in all and in the last 7 days, the most scanned first, and a form for the
 * note of where each one is. A row's Edit fills the form, and so does a
 * flyer scanned while putting flyers up (3.6): `?number=037`.
 */
export function FlyersPage() {
  const { t, locale, call } = useConsole();
  const [loaded, setLoaded] = useState<Loaded>({ state: "loading" });
  const [draft, setDraft] = useState<Draft>({ number: "", place: "", key: 0, focus: null });
  const [notice, setNotice] = useState<string | null>(null);
  // The flyer scanned to open this page, read once; the address then loses
  // it, so loading the page again does not fill the form again.
  const [scanned] = useState(() => flyerScannedOf(window.location.search));
  const [scannedShown, setScannedShown] = useState<number | null>(null);
  const scannedFilled = useRef(false);
  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    if (!query.has(flyerScannedQueryName)) return;
    query.delete(flyerScannedQueryName);
    const rest = query.toString();
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${rest === "" ? "" : `?${rest}`}`,
    );
  }, []);

  const load = useCallback(async () => {
    const result = await call(adminFlyersRoute, {});
    if (result.ok && scanned !== null && !scannedFilled.current) {
      scannedFilled.current = true;
      const place = result.data.flyers.find((flyer) => flyer.number === scanned)?.place ?? "";
      setDraft((last) => ({
        number: flyerLabel(scanned),
        place,
        key: last.key + 1,
        focus: "place",
      }));
      setScannedShown(scanned);
    }
    setLoaded((last) =>
      result.ok
        ? { state: "ready", overview: result.data, stale: false }
        : last.state === "ready"
          ? { ...last, stale: true }
          : { state: "failed" },
    );
  }, [call, scanned]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <section className="stack">
      <h1 className="type-title">{t("admin.flyers.title")}</h1>
      <p className="type-body muted">{t("admin.flyers.intro")}</p>
      {loaded.state === "loading" ? (
        <p className="type-body" role="status">
          {t("common.loading")}
        </p>
      ) : loaded.state === "failed" ? (
        <div className="stack">
          <p className="problem type-body" role="alert">
            {t("admin.flyers.loadFailed")}
          </p>
          <button
            type="button"
            className="button-secondary type-label"
            onClick={() => {
              setLoaded({ state: "loading" });
              void load();
            }}
          >
            {t("admin.retry")}
          </button>
          {/* Placing mode can still be stopped. */}
          <PlacingBox />
        </div>
      ) : (
        <>
          <p className="notice type-body">
            {t("admin.flyers.totals", {
              scans: formatCount(loaded.overview.scans, locale),
              recent: formatCount(loaded.overview.recentScans, locale),
            })}
          </p>
          {notice === null && scannedShown === null ? null : (
            <p className="notice type-body" role="status">
              {notice ?? t("admin.flyers.scanned", { number: flyerLabel(scannedShown ?? 0) })}
            </p>
          )}
          {loaded.stale ? (
            <div className="stack">
              <p className="problem type-body" role="alert">
                {t("admin.flyers.loadFailed")}
              </p>
              <button
                type="button"
                className="button-secondary type-label"
                onClick={() => void load()}
              >
                {t("admin.retry")}
              </button>
            </div>
          ) : null}
          <PlaceForm
            key={draft.key}
            draft={draft}
            onSaved={(flyer, formKey) => {
              const number = flyerLabel(flyer.number);
              setScannedShown(null);
              setNotice(
                flyer.place === null
                  ? t("admin.flyers.removed", { number })
                  : t("admin.flyers.saved", { number, place: flyer.place }),
              );
              // A row's Edit pressed while this was saving keeps its own form.
              // While placing flyers the next one comes from the camera, so no
              // keyboard pops up for a number.
              const focus = placingFlyers() ? null : "number";
              setDraft((last) =>
                last.key === formKey ? { number: "", place: "", key: last.key + 1, focus } : last,
              );
              void load();
            }}
          />
          {/* After the form, so on a phone a scanned flyer's form is at the top. */}
          <PlacingBox />
          <h2 className="type-heading">{t("admin.flyers.listTitle")}</h2>
          {loaded.overview.flyers.length === 0 ? (
            <p className="type-body muted">{t("admin.flyers.none")}</p>
          ) : (
            <FlyerTable
              flyers={loaded.overview.flyers}
              onEdit={(flyer) => {
                setNotice(null);
                setScannedShown(null);
                setDraft((last) => ({
                  number: flyerLabel(flyer.number),
                  place: flyer.place ?? "",
                  key: last.key + 1,
                  focus: "place",
                }));
              }}
            />
          )}
        </>
      )}
    </section>
  );
}

/**
 * Putting flyers up (spec 39, 3.6): placing mode in this browser, on and
 * off. Read from the cookie on each showing, and again when the page comes
 * back into view, so it says "off" once the cookie has run out.
 */
function PlacingBox() {
  const { t } = useConsole();
  const [, showAgain] = useState(0);
  const on = placingFlyers();
  const title = useId();
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") showAgain((count) => count + 1);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  return (
    <section className="card stack" aria-labelledby={title}>
      <h2 id={title} className="type-heading">
        {t("admin.flyers.placingTitle")}
      </h2>
      <p className="type-body muted">
        {on
          ? t("admin.flyers.placingOn", { hours: flyerPlacingHours })
          : t("admin.flyers.placingOff")}
      </p>
      <div className="actions">
        <button
          type="button"
          className={on ? "button-secondary type-label" : "button-primary type-button"}
          onClick={() => {
            setPlacingFlyers(!on);
            showAgain((count) => count + 1);
          }}
        >
          {on ? t("admin.flyers.placingStop") : t("admin.flyers.placingStart")}
        </button>
      </div>
    </section>
  );
}

function FlyerTable({
  flyers,
  onEdit,
}: {
  readonly flyers: readonly AdminFlyer[];
  readonly onEdit: (flyer: AdminFlyer) => void;
}) {
  const { t, locale } = useConsole();
  const caption = useId();
  return (
    <div className="table-scroll">
      <table className="changes flyers type-small" aria-labelledby={caption}>
        <caption id={caption} className="type-label">
          {t("admin.flyers.tableCaption")}
        </caption>
        <thead>
          <tr>
            <th scope="col">{t("admin.flyers.numberColumn")}</th>
            <th scope="col">{t("admin.flyers.placeColumn")}</th>
            <th scope="col">{t("admin.flyers.scansColumn")}</th>
            <th scope="col">{t("admin.flyers.recentColumn")}</th>
            <th scope="col">{t("admin.flyers.lastColumn")}</th>
            <td />
          </tr>
        </thead>
        <tbody>
          {flyers.map((flyer) => {
            const number = flyerLabel(flyer.number);
            return (
              <tr key={flyer.number}>
                <th scope="row">{number}</th>
                <td className={flyer.place === null ? "muted" : undefined}>
                  {flyer.place ?? t("admin.flyers.noPlace")}
                </td>
                <td>{formatCount(flyer.scans, locale)}</td>
                <td>{formatCount(flyer.recentScans, locale)}</td>
                <td>
                  {flyer.lastScanOn === null
                    ? t("admin.flyers.never")
                    : formatDate(flyer.lastScanOn, locale)}
                </td>
                <td>
                  <button
                    type="button"
                    className="button-quiet type-label"
                    aria-label={t("admin.flyers.editNumbered", { number })}
                    onClick={() => {
                      onEdit(flyer);
                    }}
                  >
                    {t("admin.flyers.edit")}
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function PlaceForm({
  draft,
  onSaved,
}: {
  readonly draft: Draft;
  readonly onSaved: (flyer: AdminFlyer, formKey: number) => void;
}) {
  const { t, call } = useConsole();
  const [number, setNumber] = useState(draft.number);
  const [place, setPlace] = useState(draft.place);
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const numberInput = useRef<HTMLInputElement>(null);
  const placeInput = useRef<HTMLInputElement>(null);
  const ids = {
    title: useId(),
    intro: useId(),
    number: useId(),
    numberError: useId(),
    place: useId(),
    placeError: useId(),
  };

  // After a row's Edit, the note is what is changed next; after a save, the next flyer.
  useEffect(() => {
    if (draft.focus === "place") placeInput.current?.focus();
    else if (draft.focus === "number") numberInput.current?.focus();
  }, [draft.focus]);

  const flyer = flyerNumberOf(number.trim());
  const note = flyerPlaceOf(place);

  async function save() {
    setChecked(true);
    setFailed(false);
    if (flyer === null) {
      numberInput.current?.focus();
      return;
    }
    if (!note.ok) {
      placeInput.current?.focus();
      return;
    }
    setSaving(true);
    const result = await call(adminSetFlyerPlaceRoute, {
      params: { number: String(flyer) },
      body: { place: note.value ?? "" },
    });
    setSaving(false);
    if (!result.ok) {
      setFailed(true);
      return;
    }
    onSaved(result.data, draft.key);
  }

  return (
    <form
      className="card stack"
      noValidate
      aria-labelledby={ids.title}
      aria-describedby={ids.intro}
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <h2 id={ids.title} className="type-heading">
        {t("admin.flyers.formTitle")}
      </h2>
      <p id={ids.intro} className="type-body muted">
        {t("admin.flyers.formIntro")}
      </p>
      <div className="field">
        <label htmlFor={ids.number} className="type-label">
          {t("admin.flyers.number")}
        </label>
        <input
          ref={numberInput}
          id={ids.number}
          className="input type-body"
          inputMode="numeric"
          autoComplete="off"
          value={number}
          aria-invalid={checked && flyer === null}
          aria-describedby={checked && flyer === null ? ids.numberError : undefined}
          onChange={(event) => {
            setNumber(event.target.value);
          }}
        />
        {checked && flyer === null ? (
          <p id={ids.numberError} className="field-error type-small">
            {t("admin.flyers.numberWrong", { min: flyerNumbers.min, max: flyerNumbers.max })}
          </p>
        ) : null}
      </div>
      <div className="field">
        <label htmlFor={ids.place} className="type-label">
          {t("admin.flyers.place")}
        </label>
        <input
          ref={placeInput}
          id={ids.place}
          className="input type-body"
          autoComplete="off"
          value={place}
          aria-invalid={checked && !note.ok}
          aria-describedby={checked && !note.ok ? ids.placeError : undefined}
          onChange={(event) => {
            setPlace(event.target.value);
          }}
        />
        {checked && !note.ok ? (
          <p id={ids.placeError} className="field-error type-small">
            {t("admin.flyers.placeTooLong", { max: flyerPlaceMaxLength })}
          </p>
        ) : null}
      </div>
      {failed ? (
        <p className="problem type-body" role="alert">
          {t("admin.flyers.saveFailed")}
        </p>
      ) : null}
      <div className="actions">
        <button type="submit" className="button-primary type-button" disabled={saving}>
          {t("admin.flyers.save")}
        </button>
      </div>
    </form>
  );
}
