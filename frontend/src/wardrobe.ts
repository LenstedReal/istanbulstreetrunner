// Runner presets and clothes bought with coins. Pure data and functions.
import type { StringKey } from "@/src/i18n/tr";

export type ItemKind = "runner" | "cap" | "jacket" | "shoes" | "bag";

export interface RunnerLook {
  skin: number;
  hair: number;
  hairStyle: "short" | "long" | "bun" | "curly";
  jacket: number;
  jacketTrim: number;
  pants: number;
  shoes: number;
  cap: number | null;
  bag: number;
}

export interface Item {
  id: string;
  kind: ItemKind;
  price: number;
  /** Runner presets carry a full look; clothes change one colour. */
  look?: RunnerLook;
  color?: number;
  /** Second colour (trim, sole, stripe). */
  color2?: number;
  label: string;
  section: StringKey;
  /** 3.0.0: added in this version; the shop marks it "NEW" until it is bought. */
  isNew?: boolean;
}

const runner = (id: string, label: string, price: number, look: RunnerLook): Item => ({ id, kind: "runner", price, look, label, section: "shop.runners" });
const cap = (id: string, label: string, price: number, color: number, color2: number): Item => ({ id, kind: "cap", price, color, color2, label, section: "shop.caps" });
const jacket = (id: string, label: string, price: number, color: number, color2: number): Item => ({ id, kind: "jacket", price, color, color2, label, section: "shop.jackets" });
const shoes = (id: string, label: string, price: number, color: number, color2: number): Item => ({ id, kind: "shoes", price, color, color2, label, section: "shop.shoes" });
const bag = (id: string, label: string, price: number, color: number, color2: number): Item => ({ id, kind: "bag", price, color, color2, label, section: "shop.bags" });
const fresh = (it: Item): Item => ({ ...it, isNew: true });

export const CATALOG: Item[] = [
  // Runners. 3.0.0: higher prices; players who bought one keep it.
  runner("deniz", "Deniz", 0, { skin: 0xf1c27d, hair: 0x3a2518, hairStyle: "short", jacket: 0xd62828, jacketTrim: 0x9a1b1b, pants: 0x1f2a44, shoes: 0xfdfbf7, cap: 0x00a8cc, bag: 0x00a8cc }),
  runner("ece", "Ece", 1500, { skin: 0xe8b48c, hair: 0x5a2e1a, hairStyle: "long", jacket: 0x2a7f62, jacketTrim: 0x1d5944, pants: 0x2b2b33, shoes: 0xf4e9dc, cap: null, bag: 0xe9c46a }),
  runner("baris", "Barış", 2200, { skin: 0xa9714b, hair: 0x15100d, hairStyle: "curly", jacket: 0xf4a261, jacketTrim: 0xc6773a, pants: 0x34495e, shoes: 0x222222, cap: null, bag: 0x2d6a9f }),
  runner("lale", "Lale", 3000, { skin: 0xf6d2b4, hair: 0x9a5b2e, hairStyle: "bun", jacket: 0x6c4fa3, jacketTrim: 0x4c3778, pants: 0x1c1c24, shoes: 0xd62828, cap: null, bag: 0xd9a441 }),
  fresh(runner("zeynep", "Zeynep", 3500, { skin: 0xeec19a, hair: 0x2a1a12, hairStyle: "long", jacket: 0xe0a33a, jacketTrim: 0x9c6a1f, pants: 0x2a3a5a, shoes: 0xfdfbf7, cap: null, bag: 0xe2575f })),
  fresh(runner("mert", "Mert", 3800, { skin: 0xd9a27a, hair: 0x1e140e, hairStyle: "curly", jacket: 0x3c9a4a, jacketTrim: 0x2a6b34, pants: 0x2b2b33, shoes: 0xf4772e, cap: null, bag: 0x2b2b33 })),
  fresh(runner("ayla", "Ayla", 4200, { skin: 0xf3cfae, hair: 0xb5652e, hairStyle: "bun", jacket: 0xee7a6a, jacketTrim: 0xb8524a, pants: 0xf1e8d6, shoes: 0xffffff, cap: null, bag: 0x3fa3d6 })),
  fresh(runner("emre", "Emre", 4800, { skin: 0xc68a5e, hair: 0x15100d, hairStyle: "short", jacket: 0x1f2a44, jacketTrim: 0xd9b04a, pants: 0x3a3a44, shoes: 0xd62828, cap: 0xc62828, bag: 0xd9b04a })),
  fresh(runner("kerem", "Kerem", 5400, { skin: 0xe2ac80, hair: 0x5a4632, hairStyle: "short", jacket: 0x2b4a6f, jacketTrim: 0xf1e8d6, pants: 0x3b3b44, shoes: 0x6e4325, cap: 0xd9c49a, bag: 0x8a5a3a })),
  fresh(runner("defne", "Defne", 6000, { skin: 0xf6d6bc, hair: 0x1a1210, hairStyle: "long", jacket: 0x2a8a8a, jacketTrim: 0x1d6262, pants: 0x1c1c24, shoes: 0xf3a5c2, cap: 0xf3a5c2, bag: 0xf4ead6 })),
  // Caps.
  cap("cap-blue", "Boğaz mavisi kasket", 0, 0x00a8cc, 0x007a94),
  cap("cap-red", "Tramvay kırmızısı kasket", 300, 0xc62828, 0x8e1c1c),
  cap("cap-beret", "Bere", 450, 0x2f2f3a, 0x1c1c24),
  cap("cap-fisher", "Balıkçı şapkası", 600, 0xd9c49a, 0xa8925e),
  fresh(cap("cap-ferry", "Vapur lacivert kasket", 900, 0x22304f, 0xf1e8d6)),
  fresh(cap("cap-balat", "Balat sarısı kasket", 1200, 0xf2b33d, 0xb88420)),
  fresh(cap("cap-maiden", "Kız Kulesi beyazı", 1500, 0xf4f1ea, 0xc9c2b4)),
  fresh(cap("cap-fez", "Fes", 1800, 0xb5262e, 0x1f1d1d)),
  // Jackets.
  jacket("jacket-red", "Kırmızı mont", 0, 0xd62828, 0x9a1b1b),
  jacket("jacket-tile", "Çini mavisi", 500, 0x1e5fa8, 0xe8eef5),
  jacket("jacket-simit", "Simit sarısı", 500, 0xe0a33a, 0x9c6a1f),
  jacket("jacket-ferry", "Vapur beyazı", 700, 0xf4f1ea, 0x2a2626),
  fresh(jacket("jacket-stone", "Galata taşı", 1400, 0xd8c6a4, 0x8a7a5e)),
  fresh(jacket("jacket-tulip", "Lale moru", 1600, 0x8a4fb5, 0xe9c46a)),
  fresh(jacket("jacket-balat", "Balat yeşili", 1600, 0x3f8f6a, 0xf2b33d)),
  fresh(jacket("jacket-fisher", "Lacivert balıkçı", 1800, 0x22304f, 0xd9c49a)),
  fresh(jacket("jacket-sunset", "Üsküdar gün batımı", 2000, 0xee7a4c, 0xf3c9a0)),
  // Shoes.
  shoes("shoes-white", "Beyaz", 0, 0xfdfbf7, 0xd9d4ca),
  shoes("shoes-black", "Siyah", 250, 0x222222, 0xdddddd),
  shoes("shoes-orange", "Turuncu", 350, 0xf4772e, 0xffffff),
  fresh(shoes("shoes-red", "Kırmızı", 800, 0xd62828, 0xffffff)),
  fresh(shoes("shoes-blue", "Boğaz mavisi", 800, 0x1e7fc0, 0xffffff)),
  fresh(shoes("shoes-green", "Çimen yeşili", 900, 0x3c9a4a, 0xffffff)),
  fresh(shoes("shoes-gold", "Altın", 3000, 0xd9b04a, 0x6e4325)),
  // Backpacks (3.0.0: new kind).
  fresh(bag("bag-blue", "Boğaz mavisi çanta", 0, 0x00a8cc, 0x007a94)),
  fresh(bag("bag-red", "Tramvay kırmızısı çanta", 600, 0xc62828, 0x8e1c1c)),
  fresh(bag("bag-yellow", "Simit sarısı çanta", 700, 0xe0a33a, 0x9c6a1f)),
  fresh(bag("bag-kilim", "Kilim desenli çanta", 1400, 0x8a2a3a, 0xe2b04a)),
  fresh(bag("bag-green", "Balat yeşili çanta", 900, 0x3f8f6a, 0x2a6b4c)),
  fresh(bag("bag-black", "Gece siyahı çanta", 1100, 0x2a2626, 0x4a4646)),
];

export interface Wardrobe {
  owned: string[];
  runner: string;
  cap: string | null;
  jacket: string | null;
  shoes: string | null;
  /** 3.0.0; missing in older saves (read as null: the runner's own bag colour). */
  bag: string | null;
}

export const DEFAULT_WARDROBE: Wardrobe = { owned: ["deniz", "cap-blue", "jacket-red", "shoes-white", "bag-blue"], runner: "deniz", cap: null, jacket: null, shoes: null, bag: null };

export function item(id: string | null | undefined): Item | undefined {
  return id ? CATALOG.find((i) => i.id === id) : undefined;
}

export function parseWardrobe(raw: string | null | undefined): Wardrobe {
  if (!raw) return { ...DEFAULT_WARDROBE, owned: [...DEFAULT_WARDROBE.owned] };
  try {
    const v = JSON.parse(raw) as Partial<Wardrobe>;
    const owned = Array.from(new Set([...DEFAULT_WARDROBE.owned, ...(Array.isArray(v.owned) ? v.owned.filter((id) => !!item(id)) : [])]));
    const pick = (id: unknown, kind: ItemKind) => (typeof id === "string" && owned.includes(id) && item(id)?.kind === kind ? id : null);
    return { owned, runner: pick(v.runner, "runner") ?? "deniz", cap: pick(v.cap, "cap"), jacket: pick(v.jacket, "jacket"), shoes: pick(v.shoes, "shoes"), bag: pick(v.bag, "bag") };
  } catch {
    return { ...DEFAULT_WARDROBE, owned: [...DEFAULT_WARDROBE.owned] };
  }
}

/** The runner's final colours: preset look plus equipped clothes. */
export function lookOf(w: Wardrobe): RunnerLook {
  const base = item(w.runner)?.look ?? CATALOG[0].look!;
  const look = { ...base };
  const c = item(w.cap);
  if (c?.color !== undefined) look.cap = c.color;
  const j = item(w.jacket);
  if (j?.color !== undefined) {
    look.jacket = j.color;
    look.jacketTrim = j.color2 ?? j.color;
  }
  const s = item(w.shoes);
  if (s?.color !== undefined) look.shoes = s.color;
  const b = item(w.bag);
  if (b?.color !== undefined) look.bag = b.color;
  return look;
}

export function buy(w: Wardrobe, id: string, balance: number): { wardrobe: Wardrobe; cost: number } | null {
  const it = item(id);
  if (!it || w.owned.includes(id) || balance < it.price) return null;
  return { wardrobe: equip({ ...w, owned: [...w.owned, id] }, id), cost: it.price };
}

export function equip(w: Wardrobe, id: string): Wardrobe {
  const it = item(id);
  if (!it || !w.owned.includes(id)) return w;
  return { ...w, [it.kind]: id } as Wardrobe;
}
