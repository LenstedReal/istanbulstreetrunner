// Subscription status for the ad-free card (2.0.5): when the subscription renews or, once it was
// cancelled in Google Play, when it ends. Pure (no store SDK) so the unit tests can run it.

export const PREMIUM_ENTITLEMENT = "premium";

/** The CustomerInfo fields read here; RevenueCat's CustomerInfo matches this shape. */
export interface EntitlementsLike {
  entitlements: { active: Record<string, { willRenew: boolean; expirationDate: string | null } | undefined> };
}

export interface PremiumStatus {
  active: boolean;
  /** False after the player cancelled: the subscription still runs until `until`, then stops. */
  willRenew: boolean;
  /** Next renewal or end, in ms; null when the store gave no date. */
  until: number | null;
}

export function premiumStatus(info: EntitlementsLike): PremiumStatus {
  const ent = info.entitlements.active[PREMIUM_ENTITLEMENT];
  if (!ent) return { active: false, willRenew: false, until: null };
  const ms = ent.expirationDate ? Date.parse(ent.expirationDate) : NaN;
  return { active: true, willRenew: ent.willRenew !== false, until: Number.isFinite(ms) ? ms : null };
}
