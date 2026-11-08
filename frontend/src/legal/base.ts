/** Public pages (GitHub Pages of the repository's docs/ folder). Kept apart from the legal
 *  texts so modules that only need the address (the contest card) stay free of the JSON import. */
export const LEGAL_BASE_URL = (process.env.EXPO_PUBLIC_LEGAL_BASE_URL?.trim() || "https://lenstedreal.github.io/istanbulstreetrunner").replace(/\/$/, "");
