import { pagesTripRoute, type MyTrip, type TripPages } from "@shareride/contracts";
import type { PageNetwork } from "@shareride/domain";
import { formatClock, type Translate } from "@shareride/i18n";
import { useRef, useState } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import { errorText } from "@/auth/errors";
import { useSession } from "@/auth/session";
import { Notice } from "@/components/notice";
import { ShareNotice } from "@/components/share-notice";
import { Switch } from "@/components/switch";
import { TextLink } from "@/components/text-link";
import { useLanguage } from "@/i18n/language";
import type { Shared } from "@/lib/share";
import { spacing, typography } from "@/theme/tokens";
import { usePalette } from "@/theme/use-palette";

const networkTexts = {
  facebook: "pages.networks.facebook",
  instagram: "pages.networks.instagram",
  "facebook instagram": "pages.networks.both",
} as const;

/**
 * "On PuffinRide's pages" on Share this ride (spec 38, 3.2, items 4 and
 * 5): where the ride stands on PuffinRide's own Facebook Page and
 * Instagram, naming only the networks it applies to, in Iceland's time,
 * with a switch while it can still be turned on or off. Taken off after
 * posting, it says what becomes of each post there was, and has no switch:
 * a ride is posted once. Left out when the API says `none`.
 */
export function PagesPart({ trip }: { readonly trip: MyTrip }) {
  const { t } = useLanguage();
  const palette = usePalette();
  const session = useSession();
  const [pages, setPages] = useState<TripPages>(trip.pages);
  const [busy, setBusy] = useState(false);
  const calling = useRef(false);
  const [failure, setFailure] = useState<string | null>(null);
  // The posts there were, as the driver has just taken the ride off.
  const [removed, setRemoved] = useState<readonly PageNetwork[]>([]);
  const [openFailed, setOpenFailed] = useState<Shared | null>(null);
  if (pages.state === "none") return null;

  const named = networksText(t, pages.networks);
  const heading = t("pages.heading");
  const muted = [typography.small, { color: palette.textMuted }];

  if (pages.state === "taken_off") {
    const after = [
      ...(removed.includes("facebook") ? [t("pages.removingPost")] : []),
      ...(removed.includes("instagram") ? [t("pages.storyEnds")] : []),
    ];
    return (
      <View testID="pages-part" style={styles.part}>
        <Text style={[typography.body, { color: palette.text }]}>{heading}</Text>
        <Text style={muted}>{t("pages.takenOff")}</Text>
        {after.length === 0 ? null : <Text style={muted}>{after.join(" ")}</Text>}
      </View>
    );
  }

  const on = pages.state !== "off";
  const line =
    pages.state === "off"
      ? t("pages.off", { networks: named })
      : t(pages.state === "due" ? "pages.due" : "pages.posted", {
          networks: named,
          time: pages.at === null ? "" : formatClock(new Date(pages.at)),
        });

  const turn = async () => {
    // A press while the last one is out does nothing.
    if (calling.current) return;
    calling.current = true;
    setBusy(true);
    setFailure(null);
    const before = pages;
    const result = await session.call(pagesTripRoute, {
      params: { id: trip.id },
      body: { post: !on },
    });
    calling.current = false;
    setBusy(false);
    if (!result.ok) {
      setFailure(errorText(t, result));
      return;
    }
    if (before.state === "posted" && result.data.pages.state === "taken_off") {
      setRemoved(before.networks);
    }
    setPages(result.data.pages);
  };

  const { facebookLink } = pages;
  return (
    <View testID="pages-part" style={styles.part} aria-busy={busy}>
      <Switch
        label={heading}
        spokenLabel={`${heading}. ${line}`}
        value={on}
        onChange={() => {
          void turn();
        }}
        below={<Text style={muted}>{line}</Text>}
      />
      {pages.state === "posted" && facebookLink !== null ? (
        <>
          <TextLink
            align="start"
            label={t("pages.see")}
            onPress={() => {
              setOpenFailed(null);
              // Should Facebook not open, the post's address is there to copy.
              Linking.openURL(facebookLink).catch(() => {
                setOpenFailed({ outcome: "failed", url: facebookLink });
              });
            }}
          />
          <ShareNotice shared={openFailed} />
        </>
      ) : null}
      {failure === null ? null : <Notice message={failure} />}
    </View>
  );
}

/** "Facebook and Instagram", "Facebook" or "Instagram", in that order. */
function networksText(t: Translate, networks: readonly PageNetwork[]): string {
  const named = (["facebook", "instagram"] as const).filter((network) =>
    networks.includes(network),
  );
  return t(networkTexts[(named.join(" ") || "facebook instagram") as keyof typeof networkTexts]);
}

const styles = StyleSheet.create({
  part: { gap: spacing.xs },
});
