import Ionicons from "@react-native-vector-icons/ionicons";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import { Alert, AppState, Linking, Pressable, Share, Switch, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import type { CustomerInfo } from "react-native-purchases";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ads } from "@/src/ads/ads";
import { knownAudience, useAudience } from "@/src/age";
import { nicknameEditable } from "@/src/age-logic";
import { ApiError } from "@/src/api";
import { audio, MUSIC_TRACKS } from "@/src/audio";
import { ChunkyButton } from "@/src/components/ChunkyButton";
import { maxRefreshRate, supportsRate } from "@/src/display";
import { AA_CHOICES, effectiveQuality, FPS_CHOICES, QUALITY_ORDER, type AaPref, type QualityPref } from "@/src/game/quality/profiles";
import { dateTime, upper, useLang, useT } from "@/src/i18n";
import { premiumStatus, type PremiumStatus } from "@/src/premium";
import { APP_VERSION, useProfile } from "@/src/profile";
import { openStorePage } from "@/src/rating";
import { codeKind, formatCode } from "@/src/recovery";
import Purchases, { configureRevenueCat, isPremium, loadMonthlyPackage, premiumExpiry } from "@/src/subscription";
import { makeStyles, useTheme } from "@/src/theme";
import { fonts, radius, spacing } from "@/src/tokens";

type IconName = React.ComponentProps<typeof Ionicons>["name"];
const QUALITY_CHOICES: QualityPref[] = ["auto", ...[...QUALITY_ORDER].reverse()];

export default function SettingsScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const profile = useProfile();
  // Children keep the random nickname the game gave them (nothing a child types is shown to others).
  const canEditNick = nicknameEditable(knownAudience(useAudience()));
  const t = useT();
  const lang = useLang();
  // null = not edited, show the saved nickname (no state syncing in an effect).
  const [draft, setDraft] = useState<string | null>(null);
  const nick = draft ?? profile.nickname;
  const setNick = (v: string) => setDraft(v);
  // Track preview: play the chosen song while this screen is open, stop when leaving.
  useEffect(() => {
    if (profile.music) audio.startMusic();
    return () => audio.pauseMusic();
  }, [profile.music, profile.musicTrack]);

  const close = () => (router.canGoBack() ? router.back() : router.replace("/"));

  const [adBusy, setAdBusy] = useState(false);
  // 3.0.0: fastest refresh rate of this screen (0 = unknown), for the 90 FPS hint.
  const [screenHz, setScreenHz] = useState(0);
  // 3.0.1: does the screen have a 90 Hz mode (null = unknown)?
  const [has90, setHas90] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    void maxRefreshRate().then((hz) => {
      if (alive) setScreenHz(Math.round(hz));
    });
    void supportsRate(90).then((ok) => {
      if (alive) setHas90(ok);
    });
    return () => {
      alive = false;
    };
  }, []);
  const [trackMsg, setTrackMsg] = useState<string | null>(null);
  const changingTrackRef = useRef(false);
  // 3.0.1: tapping the version 7 times shows what the ad SDK last reported (support and store testing).
  const versionTaps = useRef(0);
  const onVersionTap = () => {
    versionTaps.current += 1;
    if (versionTaps.current < 7) return;
    versionTaps.current = 0;
    Alert.alert("Ad status", ads.diagnostics?.() ?? "No ad SDK in this build", [
      { text: "Ad Inspector", onPress: () => void ads.openAdInspector?.().catch((e: Error) => Alert.alert("Ad Inspector", e?.message ?? String(e))) },
      { text: "OK" },
    ]);
  };
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [accountMsg, setAccountMsg] = useState<string | null>(null);
  const [accountBusy, setAccountBusy] = useState(false);
  const [redeemCode, setRedeemCode] = useState("");
  const [confirmRenew, setConfirmRenew] = useState(false);
  const [subscriptionBusy, setSubscriptionBusy] = useState(false);
  const [subscriptionMsg, setSubscriptionMsg] = useState<string | null>(null);
  /** undefined: still loading; null: Google Play has no product for this install; string: the price. */
  const [price, setPrice] = useState<string | null | undefined>(undefined);
  const [privacyOptions, setPrivacyOptions] = useState(() => ads.privacyOptionsRequired());
  /** Renewal or end of the subscription, from the store; null until it is known. */
  const [subStatus, setSubStatus] = useState<PremiumStatus | null>(null);

  // A cancel in Google Play happens outside the game: read the status again when the player comes back.
  useEffect(() => {
    if (!configureRevenueCat()) return;
    let alive = true;
    const update = (info: CustomerInfo) => {
      if (alive) setSubStatus(premiumStatus(info));
    };
    const refresh = async (fresh: boolean) => {
      try {
        if (fresh) await Purchases.invalidateCustomerInfoCache();
        update(await Purchases.getCustomerInfo());
      } catch {
        // Offline or store unavailable: keep the last status.
      }
    };
    try {
      Purchases.addCustomerInfoUpdateListener(update);
    } catch {
      // Status line only: the card still works without it.
    }
    void refresh(false);
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") void refresh(true);
    });
    return () => {
      alive = false;
      sub.remove();
      try {
        Purchases.removeCustomerInfoUpdateListener(update);
      } catch {
        // already gone
      }
    };
  }, []);

  useEffect(() => {
    let alive = true;
    // Without Google Play (a sideloaded APK) or without network the offer may never come: stop waiting after 15 s.
    const timer = setTimeout(() => alive && setPrice((p) => (p === undefined ? null : p)), 15000);
    loadMonthlyPackage()
      .then((pkg) => alive && setPrice(pkg?.product.priceString ?? null))
      .catch(() => alive && setPrice(null));
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, []);

  const errorText = (e: unknown) => (e instanceof ApiError && e.status === 0 ? t("account.needOnline") : e instanceof Error && e.message ? e.message : t("common.error"));

  /** First change is free; later changes need a rewarded ad unless the player is ad-free. */
  const changeTrack = async (id: string) => {
    if (changingTrackRef.current || id === profile.musicTrack) return;
    changingTrackRef.current = true;
    setAdBusy(true);
    try {
      const needsAd = !profile.adFree && profile.songChanges >= 1;
      if (needsAd && ads.available) {
        const earned = await ads.showRewarded();
        if (!earned) {
          setTrackMsg(t("settings.trackAdIncomplete"));
          return;
        }
      }
      setTrackMsg(null);
      await profile.setMusicTrack(id);
      await profile.registerSongChange();
    } catch {
      setTrackMsg(t("settings.trackFailed"));
    } finally {
      changingTrackRef.current = false;
      setAdBusy(false);
    }
  };

  const save = async () => {
    const v = nick.trim();
    if (v.length < 2) {
      setMsg(t("settings.nickTooShort"));
      return;
    }
    setSaving(true);
    try {
      await profile.setNickname(v);
      setDraft(null);
      setMsg(t("settings.saved"));
    } catch (e) {
      // 409: taken by another player; 422: not allowed. Both come as a readable server message.
      setMsg(e instanceof ApiError && e.status === 409 ? t("settings.nickTaken") : e instanceof ApiError && e.status === 422 ? e.message : t("settings.savedLocal"));
    } finally {
      setSaving(false);
    }
  };

  const onSubscriptionPress = async () => {
    if (subscriptionBusy) return;
    setSubscriptionBusy(true);
    setSubscriptionMsg(null);
    try {
      if (profile.adFree) {
        await Linking.openURL("https://play.google.com/store/account/subscriptions");
        return;
      }
      const pkg = await loadMonthlyPackage();
      if (!pkg) throw new Error(t("sub.unavailable"));
      const { customerInfo } = await Purchases.purchasePackage(pkg);
      setSubStatus(premiumStatus(customerInfo));
      if (!isPremium(customerInfo)) throw new Error(t("sub.failed"));
      await profile.setAdFree(true, premiumExpiry(customerInfo));
      setSubscriptionMsg(t("sub.started"));
    } catch (error) {
      const e = error as { userCancelled?: boolean; message?: string };
      if (!e.userCancelled) {
        console.warn("[subscription] purchase failed", error);
        setSubscriptionMsg(e.message === t("sub.unavailable") ? t("sub.unavailable") : t("sub.failed"));
      }
    } finally {
      setSubscriptionBusy(false);
    }
  };

  const restoreSubscription = async () => {
    if (subscriptionBusy) return;
    setSubscriptionBusy(true);
    setSubscriptionMsg(null);
    try {
      if (!configureRevenueCat()) throw new Error("unavailable");
      const info = await Purchases.restorePurchases();
      setSubStatus(premiumStatus(info));
      const active = isPremium(info);
      await profile.setAdFree(active, active ? premiumExpiry(info) : null);
      setSubscriptionMsg(active ? t("sub.restored") : t("sub.noneFound"));
    } catch (error) {
      const e = error as { userCancelled?: boolean };
      if (!e.userCancelled) setSubscriptionMsg(t("sub.unavailable"));
    } finally {
      setSubscriptionBusy(false);
    }
  };

  const redeem = async () => {
    setAccountBusy(true);
    setAccountMsg(null);
    try {
      const out = await profile.redeemCode(redeemCode);
      setRedeemCode("");
      setAccountMsg(out.kind === "recovery" ? t("recovery.restored", { name: out.nickname }) : t("account.transferDone"));
    } catch (e) {
      setAccountMsg(errorText(e));
    } finally {
      setAccountBusy(false);
    }
  };

  const shareRecoveryCode = () => {
    const c = profile.recoveryCode;
    if (c) Share.share({ message: t("recovery.shareText", { code: c }) }).catch(() => undefined);
  };

  /** First tap asks, second tap makes the new code (the old one stops working). */
  const renewRecovery = async () => {
    if (!confirmRenew) {
      setConfirmRenew(true);
      return;
    }
    setAccountBusy(true);
    setAccountMsg(null);
    try {
      await profile.renewRecoveryCode();
      setConfirmRenew(false);
    } catch (e) {
      setAccountMsg(errorText(e));
    } finally {
      setAccountBusy(false);
    }
  };

  const deleteAccount = async () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setAccountBusy(true);
    setAccountMsg(null);
    try {
      await profile.deleteAccount();
      setConfirmDelete(false);
      // The old identity is gone: leave Settings and start over as a new player.
      router.replace("/account-deleted");
      return;
    } catch (e) {
      setAccountMsg(e instanceof ApiError && e.status !== 0 ? t("account.deleteFailedServer", { status: e.status }) : t("account.deleteFailed"));
    }
    setAccountBusy(false);
  };

  const accountLine =
    profile.account === "online"
      ? t("account.online")
      : profile.account === "legacy"
        ? t("account.legacyState")
        : profile.account === "none"
          ? t("account.noneState")
          : profile.account === "loading"
            ? t("common.loading")
            : profile.account === "conflict"
              ? t("account.conflictTitle")
              : t("account.offlineState");
  const online = profile.account === "online";
  const recoveryNoted = profile.playerId !== null && profile.recoveryNag.noted === profile.playerId;
  const g = profile.graphics;
  const qualityName = (q: QualityPref) => (q === "auto" ? t("settings.qualityAuto") : t(`settings.quality.${q}`));
  const aaName = (a: AaPref) => (a === "auto" ? t("settings.qualityAuto") : a === "off" ? t("settings.aaOff") : t("settings.aaOn"));
  const fps90Note =
    screenHz > 0 && screenHz < 85
      ? t("settings.fps90Unsupported", { hz: screenHz })
      : has90 === false
        ? t("settings.fps90NoMode", { hz: screenHz })
        : t("settings.fps90Help");
  const fps90Warn = (screenHz > 0 && screenHz < 85) || has90 === false;
  const priceReady = typeof price === "string";
  const monthlyTitle = priceReady ? t("sub.monthly", { price }) : price === undefined ? t("sub.monthly", { price: t("sub.priceLoading") }) : t("sub.monthlyPlain");
  const subscribeLabel = priceReady ? t("sub.subscribe", { price }) : t("sub.subscribePlain");

  return (
    <View style={styles.root} testID="settings-screen">
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <Text style={styles.title}>{t("settings.title")}</Text>
        <Pressable testID="settings-close-button" accessibilityRole="button" onPress={close} style={styles.close}>
          <Ionicons name="close" size={26} color={colors.onSurface} />
        </Pressable>
      </View>

      <KeyboardAwareScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xl }]} bottomOffset={24} keyboardShouldPersistTaps="handled">
        {/* Nickname */}
        <Text style={styles.section}>{upper(t("settings.nickname"))}</Text>
        <View style={styles.card}>
          {canEditNick ? (
            <TextInput
              testID="settings-nickname-input"
              value={nick}
              onChangeText={(v) => {
                setNick(v);
                setMsg(null);
              }}
              maxLength={16}
              placeholder={t("settings.nicknamePlaceholder")}
              placeholderTextColor={colors.muted}
              style={styles.input}
              returnKeyType="done"
              onSubmitEditing={save}
            />
          ) : (
            <Text testID="settings-nickname-fixed" style={[styles.input, styles.fixedNick]}>
              {profile.nickname}
            </Text>
          )}
          {canEditNick ? (
            <ChunkyButton testID="settings-save-button" label={t("common.save")} icon="checkmark" disabled={saving || nick.trim() === profile.nickname} onPress={save} />
          ) : null}
          {msg ? (
            <Text testID="settings-message" style={styles.msg}>
              {msg}
            </Text>
          ) : null}
          <Text style={styles.help}>
            {t("settings.friendCode")} <Text style={styles.code}>{profile.friendCode ?? t("common.offline")}</Text>
          </Text>
        </View>

        {/* Account */}
        <Text style={styles.section}>{upper(t("settings.account"))}</Text>
        <View style={styles.card} testID="settings-account-card">
          <View style={styles.rowItem}>
            <Ionicons name={online ? "cloud-done" : "cloud-offline-outline"} size={22} color={online ? colors.success : colors.muted} />
            <Text style={[styles.rowTitle, styles.rowText]}>{accountLine}</Text>
            {profile.account === "offline" ? <ChunkyButton testID="settings-retry-connect" label={t("account.retry")} variant="neutral" onPress={() => void profile.retryConnect()} /> : null}
          </View>
          {profile.account === "legacy" ? (
            <Text style={styles.help} testID="settings-account-legacy">
              {t("account.legacyHelp")}
            </Text>
          ) : null}
          <View style={styles.divider} />
          <Text style={styles.rowTitle}>{t("recovery.settingsTitle")}</Text>
          <Text style={styles.help}>{t("recovery.settingsHelp")}</Text>
          {profile.recoveryCode ? (
            <View style={styles.codeCard} testID="settings-recovery-code">
              <Text style={styles.bigCode} selectable>
                {profile.recoveryCode}
              </Text>
              <View style={styles.inlineRow}>
                <ChunkyButton testID="settings-recovery-share" label={t("recovery.share")} icon="share-social" variant="neutral" onPress={shareRecoveryCode} style={styles.flex} />
                <ChunkyButton
                  testID="settings-recovery-noted"
                  label={recoveryNoted ? t("recovery.notedDone") : t("recovery.noted")}
                  icon="checkmark"
                  variant="secondary"
                  disabled={recoveryNoted}
                  onPress={() => void profile.answerRecovery("noted")}
                  style={styles.flex}
                />
              </View>
            </View>
          ) : online && profile.recoveryExists ? (
            <Text style={styles.help} testID="settings-recovery-elsewhere">
              {t("recovery.elsewhere")}
            </Text>
          ) : online ? (
            <ChunkyButton testID="settings-recovery-make" label={t("recovery.make")} icon="shield-checkmark" variant="secondary" disabled={accountBusy} onPress={() => void profile.ensureRecovery()} />
          ) : (
            <Text style={styles.help}>{profile.account === "legacy" ? t("account.needServer") : t("account.needOnline")}</Text>
          )}
          {online && profile.recoveryExists ? (
            <ChunkyButton
              testID="settings-recovery-renew"
              label={confirmRenew ? t("recovery.renewConfirm") : t("recovery.renew")}
              icon="refresh"
              variant="neutral"
              disabled={accountBusy}
              onPress={renewRecovery}
            />
          ) : null}
          {/* One code only (2.0.5): the permanent recovery code above also moves the account to a new phone. */}
          <View style={styles.divider} />
          <Text style={styles.rowTitle}>{t("recovery.restoreTitle")}</Text>
          <Text style={styles.help}>{t("account.enterHelp")}</Text>
          <TextInput
            testID="settings-redeem-input"
            value={redeemCode}
            onChangeText={(v) => setRedeemCode(formatCode(v))}
            placeholder={t("account.codePlaceholder")}
            placeholderTextColor={colors.muted}
            autoCapitalize="characters"
            autoCorrect={false}
            style={styles.input}
          />
          <ChunkyButton testID="settings-redeem-button" label={t("account.enterCode")} icon="arrow-undo" variant="neutral" disabled={accountBusy || !codeKind(redeemCode)} onPress={redeem} />
          {accountMsg ? (
            <Text style={styles.msg} testID="settings-account-message">
              {accountMsg}
            </Text>
          ) : null}
        </View>

        {/* Subscription */}
        <Text style={styles.section}>{upper(t("sub.section"))}</Text>
        <View style={[styles.card, { borderColor: colors.brandTertiary }]} testID="settings-adfree-card">
          <View style={styles.rowItem}>
            <View style={[styles.ctrlIcon, { backgroundColor: colors.brandTertiary }]}>
              <Ionicons name="star" size={20} color={colors.onBrandTertiary} />
            </View>
            <View style={styles.rowText}>
              <Text style={styles.rowTitle}>{profile.adFree ? t("sub.active") : monthlyTitle}</Text>
              {profile.adFree && subStatus?.active && subStatus.until !== null ? (
                <Text style={[styles.help, !subStatus.willRenew && { color: colors.warning }]} testID="settings-subscription-status">
                  {subStatus.willRenew ? t("sub.renews", { date: dateTime(subStatus.until) }) : t("sub.cancelled", { date: dateTime(subStatus.until) })}
                </Text>
              ) : null}
              <Text style={styles.help}>{t("sub.perks")}</Text>
              {!profile.adFree && price === null ? (
                <Text style={styles.help} testID="settings-subscription-unavailable">
                  {t("sub.unavailableHelp")}
                </Text>
              ) : null}
            </View>
          </View>
          <ChunkyButton
            testID="settings-adfree-button"
            label={subscriptionBusy ? t("sub.busy") : profile.adFree ? t("sub.manage") : subscribeLabel}
            icon="card"
            variant="gold"
            disabled={subscriptionBusy || (!profile.adFree && !priceReady)}
            onPress={onSubscriptionPress}
          />
          <ChunkyButton testID="settings-restore-purchases-button" label={subscriptionBusy ? t("sub.busy") : t("sub.restore")} icon="refresh" disabled={subscriptionBusy} onPress={restoreSubscription} />
          <Text style={styles.help}>{t("sub.terms")}</Text>
          {subscriptionMsg ? (
            <Text testID="settings-subscription-message" style={styles.msg}>
              {subscriptionMsg}
            </Text>
          ) : null}
        </View>

        {/* Graphics */}
        <Text style={styles.section}>{upper(t("settings.graphics"))}</Text>
        <View style={styles.card} testID="settings-graphics-card">
          <Text style={styles.rowTitle}>{t("settings.quality")}</Text>
          <View style={styles.chips}>
            {QUALITY_CHOICES.map((q) => (
              <Chip key={q} testID={`settings-quality-${q}`} label={qualityName(q)} active={g.quality === q} onPress={() => profile.setGraphics({ quality: q })} />
            ))}
          </View>
          <Text style={styles.help}>
            {g.quality === "auto" ? t("settings.qualityAutoHelp", { profile: qualityName(effectiveQuality(g)) }) : t("settings.qualityHelp")}
          </Text>
          {g.quality === "ultra" ? <Text style={[styles.help, { color: colors.warning }]}>{t("settings.ultraWarning")}</Text> : null}
          <View style={styles.divider} />
          <Text style={styles.rowTitle}>{t("settings.fps")}</Text>
          <View style={styles.chips}>
            {FPS_CHOICES.map((f) => (
              <Chip key={f} testID={`settings-fps-${f}`} label={t(`settings.fps${f}`)} active={g.fps === f} onPress={() => profile.setGraphics({ fps: f })} />
            ))}
          </View>
          {g.fps === 90 ? (
            <Text style={[styles.help, fps90Warn ? { color: colors.warning } : null]} testID="settings-fps90-help">
              {fps90Note}
            </Text>
          ) : null}
          <View style={styles.divider} />
          <Text style={styles.rowTitle}>{t("settings.aa")}</Text>
          <View style={styles.chips}>
            {AA_CHOICES.map((a) => (
              <Chip
                key={a}
                testID={`settings-aa-${a}`}
                label={aaName(a)}
                active={!g.postUnavailable && g.aa === a}
                disabled={g.postUnavailable}
                onPress={() => profile.setGraphics({ aa: a })}
              />
            ))}
          </View>
          <Text style={[styles.help, g.postUnavailable ? { color: colors.warning } : null]} testID="settings-aa-help">
            {g.postUnavailable ? t("settings.aaUnavailable") : t("settings.aaHelp")}
          </Text>
          <View style={styles.divider} />
          <SwitchRow testID="settings-shadows-switch" title={t("settings.shadows")} help={t("settings.shadowsHelp")} value={g.shadows} onChange={(v) => profile.setGraphics({ shadows: v })} />
          <Text style={styles.help}>{t("settings.graphicsNote")}</Text>
        </View>

        {/* Sound */}
        <Text style={styles.section}>{upper(t("settings.sound"))}</Text>
        <View style={styles.card}>
          <SwitchRow testID="settings-sound-switch" title={t("settings.sfx")} help={t("settings.sfxHelp")} value={profile.sound} onChange={(v) => profile.setSound(v)} />
          <View style={styles.divider} />
          <SwitchRow testID="settings-music-switch" title={t("settings.music")} help={t("settings.musicHelp")} value={profile.music} onChange={(v) => profile.setMusic(v)} />
          <View style={styles.divider} />
          <Text style={styles.rowTitle}>{t("settings.track")}</Text>
          <Text style={styles.help}>{profile.adFree ? t("settings.trackUnlimited") : t("settings.trackAd")}</Text>
          {MUSIC_TRACKS.map((tr) => {
            const active = tr.id === profile.musicTrack;
            return (
              <Pressable
                key={tr.id}
                testID={`settings-track-${tr.id}`}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                disabled={adBusy}
                onPress={() => changeTrack(tr.id)}
                style={[styles.track, { borderColor: active ? colors.info : colors.border, backgroundColor: active ? colors.surfaceTertiary : colors.surfaceSecondary }]}
              >
                <Ionicons name={active ? "radio-button-on" : "radio-button-off"} size={22} color={active ? colors.info : colors.muted} />
                <View style={styles.rowText}>
                  <Text style={styles.rowTitle}>{tr.title[lang]}</Text>
                  <Text style={styles.help}>{tr.artist[lang]}</Text>
                </View>
                {active && profile.music ? (
                  <Ionicons name="musical-notes" size={18} color={colors.info} />
                ) : !active && !profile.adFree && profile.songChanges > 0 ? (
                  <Ionicons name="play-circle-outline" size={18} color={colors.muted} />
                ) : null}
              </Pressable>
            );
          })}
          {trackMsg ? (
            <Text testID="settings-track-message" style={styles.msg}>
              {trackMsg}
            </Text>
          ) : null}
          <Text style={styles.help} testID="settings-music-credits">
            {t("settings.musicCredits")}
          </Text>
        </View>

        {/* Game */}
        <Text style={styles.section}>{upper(t("settings.game"))}</Text>
        <View style={styles.card}>
          <SwitchRow
            testID="settings-haptics-switch"
            title={t("settings.haptics")}
            help={t("settings.hapticsHelp")}
            value={profile.haptics}
            onChange={(v) => {
              profile.setHaptics(v);
              if (v) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
            }}
          />
          <View style={styles.divider} />
          <NavRow testID="settings-haptics-test-button" icon="phone-portrait-outline" title={t("settings.hapticsTest")} help={t("settings.hapticsTestHelp")} onPress={() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined)} />
          <View style={styles.divider} />
          <NavRow testID="settings-reset-tutorial-button" icon="refresh" title={t("settings.resetTutorial")} help={t("settings.resetTutorialHelp")} onPress={() => profile.resetTutorial()} />
          <View style={styles.divider} />
          <NavRow testID="settings-rate" icon="star-outline" title={t("settings.rate")} help={t("settings.rateHelp")} onPress={() => void openStorePage()} chevron />
          <View style={styles.divider} />
          <NavRow
            testID="settings-reset-data-button"
            icon="trash-outline"
            danger
            title={confirmReset ? t("settings.resetLocalConfirm") : t("settings.resetLocal")}
            help={t("settings.resetLocalHelp")}
            onPress={() => {
              if (confirmReset) {
                void profile.resetLocalData();
                setConfirmReset(false);
              } else setConfirmReset(true);
            }}
          />
        </View>

        {/* Language */}
        <Text style={styles.section}>{upper(t("settings.language"))}</Text>
        <View style={styles.card}>
          <View style={styles.chips}>
            <Chip testID="settings-lang-auto" label={t("settings.langAuto")} active={profile.langAuto} onPress={() => profile.setLanguage("auto")} />
            <Chip testID="settings-lang-tr" label={t("settings.langTr")} active={!profile.langAuto && profile.lang === "tr"} onPress={() => profile.setLanguage("tr")} />
            <Chip testID="settings-lang-en" label={t("settings.langEn")} active={!profile.langAuto && profile.lang === "en"} onPress={() => profile.setLanguage("en")} />
          </View>
        </View>

        {/* Privacy */}
        <Text style={styles.section}>{upper(t("settings.privacy"))}</Text>
        <View style={styles.card} testID="settings-privacy-card">
          <NavRow testID="settings-privacy-policy" icon="shield-checkmark-outline" title={t("settings.privacyPolicy")} help={t("settings.privacyHelp")} onPress={() => router.push("/privacy")} chevron />
          <View style={styles.divider} />
          <NavRow testID="settings-terms" icon="document-text-outline" title={t("settings.terms")} help={t("settings.termsHelp")} onPress={() => router.push("/terms")} chevron />
          <View style={styles.divider} />
          <NavRow testID="settings-licenses" icon="ribbon-outline" title={t("settings.licenses")} help={t("settings.licensesHelp")} onPress={() => router.push("/licenses")} chevron />
          {privacyOptions ? (
            <>
              <View style={styles.divider} />
              <NavRow
                testID="settings-ad-privacy"
                icon="options-outline"
                title={t("settings.adPrivacy")}
                help={t("settings.adPrivacyHelp")}
                onPress={async () => {
                  await ads.showPrivacyOptions();
                  setPrivacyOptions(ads.privacyOptionsRequired());
                }}
                chevron
              />
            </>
          ) : null}
          <View style={styles.divider} />
          <SwitchRow testID="settings-online-visible" title={t("settings.onlineVisible")} help={t("settings.onlineVisibleHelp")} value={profile.onlineVisible} onChange={(v) => profile.setOnlineVisible(v)} />
          <View style={styles.divider} />
          <NavRow
            testID="settings-delete-account"
            icon="person-remove-outline"
            danger
            title={confirmDelete ? t("account.deleteConfirm") : t("account.deleteTitle")}
            help={confirmDelete ? t("account.deleteBody") : t("settings.deleteHelp")}
            onPress={deleteAccount}
            disabled={accountBusy || !online}
          />
          {confirmDelete ? <ChunkyButton testID="settings-delete-cancel" label={t("common.cancel")} variant="neutral" onPress={() => setConfirmDelete(false)} /> : null}
          {!online ? (
            <Pressable onPress={() => router.push("/delete-account")}>
              <Text style={styles.help}>{profile.account === "legacy" ? t("account.deleteLegacy") : t("account.deleteOffline")} ›</Text>
            </Pressable>
          ) : null}
        </View>

        {/* Controls */}
        <Text style={styles.section}>{upper(t("settings.controls"))}</Text>
        <View style={styles.card}>
          {(
            [
              ["arrow-back", "settings.ctrlLeft", "settings.ctrlLeftHelp"],
              ["arrow-forward", "settings.ctrlRight", "settings.ctrlRightHelp"],
              ["arrow-up", "settings.ctrlUp", "settings.ctrlUpHelp"],
              ["arrow-down", "settings.ctrlDown", "settings.ctrlDownHelp"],
            ] as const
          ).map(([icon, title, help]) => (
            <View key={title} style={styles.ctrl}>
              <View style={styles.ctrlIcon}>
                <Ionicons name={icon} size={20} color={colors.onBrandPrimary} />
              </View>
              <View style={styles.rowText}>
                <Text style={styles.rowTitle}>{t(title)}</Text>
                <Text style={styles.help}>{t(help)}</Text>
              </View>
            </View>
          ))}
          <Text style={styles.help}>{t("settings.ctrlNote")}</Text>
        </View>

        <Text style={[styles.help, styles.version]} testID="settings-version" onPress={onVersionTap}>
          {t("app.name")} · {t("settings.version", { version: APP_VERSION })}
        </Text>
      </KeyboardAwareScrollView>
    </View>
  );
}

function Chip({ label, active, onPress, testID, disabled = false }: { label: string; active: boolean; onPress: () => void; testID: string; disabled?: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="radio"
      accessibilityState={{ selected: active, disabled }}
      onPress={disabled ? undefined : onPress}
      disabled={disabled}
      style={[
        styles.chip,
        { backgroundColor: active ? colors.info : colors.surfaceTertiary, borderColor: active ? colors.infoShade : colors.border },
        disabled ? { opacity: 0.45 } : null,
      ]}
    >
      <Text style={[styles.chipText, { color: active ? colors.onInfo : colors.onSurfaceTertiary }]}>{label}</Text>
    </Pressable>
  );
}

function SwitchRow({ title, help, value, onChange, testID }: { title: string; help: string; value: boolean; onChange: (v: boolean) => void; testID: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.rowItem}>
      <View style={styles.rowText}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.help}>{help}</Text>
      </View>
      <Switch testID={testID} value={value} onValueChange={onChange} trackColor={{ true: colors.info, false: colors.border }} thumbColor={colors.surfaceSecondary} />
    </View>
  );
}

function NavRow(props: { icon: IconName; title: string; help: string; onPress: () => void; testID: string; danger?: boolean; chevron?: boolean; disabled?: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const color = props.danger ? colors.error : colors.info;
  return (
    <Pressable testID={props.testID} accessibilityRole="button" onPress={props.onPress} disabled={props.disabled} style={[styles.rowItem, props.disabled && styles.disabled]}>
      <Ionicons name={props.icon} size={22} color={color} />
      <View style={styles.rowText}>
        <Text style={[styles.rowTitle, props.danger && { color: colors.error }]}>{props.title}</Text>
        <Text style={styles.help}>{props.help}</Text>
      </View>
      {props.chevron ? <Ionicons name="chevron-forward" size={20} color={colors.muted} /> : null}
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.surface },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  title: { fontFamily: fonts.display, fontSize: 26, color: colors.onSurface },
  close: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  content: { padding: spacing.lg, gap: spacing.sm },
  section: { fontFamily: fonts.textHeavy, fontSize: 12, letterSpacing: 1.5, color: colors.muted, marginTop: spacing.md },
  card: { backgroundColor: colors.surfaceSecondary, borderWidth: 2, borderColor: colors.border, borderRadius: radius.lg, padding: spacing.lg, gap: spacing.md },
  input: {
    height: 52,
    borderRadius: radius.md,
    borderWidth: 2,
    borderColor: colors.border,
    backgroundColor: colors.surfaceTertiary,
    paddingHorizontal: spacing.md,
    fontFamily: fonts.textBold,
    fontSize: 16,
    color: colors.onSurfaceTertiary,
  },
  fixedNick: { lineHeight: 48 },
  inlineRow: { flexDirection: "row", gap: spacing.sm, alignItems: "center" },
  flex: { flex: 1 },
  msg: { fontFamily: fonts.textBold, fontSize: 13, color: colors.info },
  help: { fontFamily: fonts.text, fontSize: 13, color: colors.muted },
  code: { fontFamily: fonts.display, color: colors.info, letterSpacing: 1.5 },
  codeCard: { alignItems: "center", gap: spacing.xs, backgroundColor: colors.surfaceTertiary, borderRadius: radius.md, padding: spacing.md },
  bigCode: { fontFamily: fonts.display, fontSize: 24, letterSpacing: 2, color: colors.info },
  rowItem: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 48 },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { fontFamily: fonts.textHeavy, fontSize: 15, color: colors.onSurfaceSecondary },
  divider: { height: 1, backgroundColor: colors.divider },
  track: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 56, paddingHorizontal: spacing.md, borderRadius: radius.md, borderWidth: 2 },
  ctrl: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  ctrlIcon: { width: 36, height: 36, borderRadius: radius.pill, backgroundColor: colors.brandPrimary, alignItems: "center", justifyContent: "center" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  chip: { minHeight: 36, paddingHorizontal: spacing.md, borderRadius: radius.pill, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  chipText: { fontFamily: fonts.textHeavy, fontSize: 13 },
  disabled: { opacity: 0.5 },
  version: { textAlign: "center", marginTop: spacing.lg },
}));
