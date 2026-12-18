import assert from "node:assert/strict";
import { test } from "node:test";

import {
  antialiasOn,
  DEFAULT_GRAPHICS,
  effectiveQuality,
  internalSize,
  parseGraphics,
  pickAutoQuality,
  PROFILES,
  QUALITY_ORDER,
  resolveProfile,
  SAFE_CAPS,
  targetFps,
} from "@/src/game/quality/profiles";
import { evenFps, FramePacer } from "@/src/game/timestep";
import { FpsMeter, initialScale, updateScale } from "@/src/game/quality/scale";

test("profiles get lighter from ultra to verylow", () => {
  const ids = [...QUALITY_ORDER];
  for (let i = 1; i < ids.length; i++) {
    const lo = PROFILES[ids[i - 1]];
    const hi = PROFILES[ids[i]];
    assert.ok(lo.shortSide <= hi.shortSide, `${lo.id} <= ${hi.id}`);
    assert.ok(lo.viewDistance <= hi.viewDistance);
    assert.ok(lo.shadowMap <= hi.shadowMap);
  }
  // 3.0.1: FXAA from medium up; light profiles skip it, smaller textures and no bump maps.
  assert.equal(PROFILES.ultra.fxaa, true);
  assert.equal(PROFILES.high.fxaa, true);
  assert.equal(PROFILES.medium.fxaa, true);
  assert.equal(PROFILES.low.fxaa, false);
  assert.equal(PROFILES.verylow.fxaa, false);
  assert.equal(PROFILES.low.textureSize, 256);
  assert.equal(PROFILES.medium.bump, false);
  assert.equal(PROFILES.high.bump, true);
  // No profile may ask for multisampled render targets any more.
  for (const id of QUALITY_ORDER) assert.equal("msaa" in PROFILES[id], false);
});

test("settings parse safely and old shadow preference survives", () => {
  assert.deepEqual(parseGraphics(null), DEFAULT_GRAPHICS);
  assert.deepEqual(parseGraphics("{bad"), DEFAULT_GRAPHICS);
  const g = parseGraphics(JSON.stringify({ quality: "ultra", fps: 30, shadows: false, unsafe: ["ultra", "x"] }));
  assert.equal(g.quality, "ultra");
  assert.equal(g.fps, 30);
  assert.equal(g.shadows, false);
  assert.deepEqual(g.unsafe, ["ultra"]);
  assert.equal(effectiveQuality(g), "high");
});

test("auto quality: benchmark result, medium before it", () => {
  assert.equal(effectiveQuality(DEFAULT_GRAPHICS), "medium");
  assert.equal(pickAutoQuality(60), "high");
  assert.equal(pickAutoQuality(50), "medium");
  assert.equal(pickAutoQuality(40), "low");
  assert.equal(pickAutoQuality(20), "verylow");
  assert.equal(effectiveQuality({ ...DEFAULT_GRAPHICS, autoResolved: "low" }), "low");
});

test("device limits switch off features the GPU cannot do", () => {
  const noRt = resolveProfile({ ...DEFAULT_GRAPHICS, quality: "ultra" }, SAFE_CAPS);
  assert.equal(noRt.post, "none");
  assert.equal(noRt.shadowMap, 0);
  const noHalf = resolveProfile({ ...DEFAULT_GRAPHICS, quality: "high" }, { ...SAFE_CAPS, renderTarget: true });
  assert.equal(noHalf.bloomScale, 0);
  assert.equal(noHalf.post, "grade");
  const full = resolveProfile({ ...DEFAULT_GRAPHICS, quality: "ultra" }, { renderTarget: true, halfFloat: true, maxSamples: 2, maxTextureSize: 4096, maxAnisotropy: 4 });
  assert.equal(full.fxaa, true);
  assert.equal(full.anisotropy, 4);
  const off = resolveProfile({ ...DEFAULT_GRAPHICS, quality: "high", shadows: false }, { ...SAFE_CAPS, renderTarget: true, halfFloat: true });
  assert.equal(off.shadowMap, 0);
});

test("internal resolution caps the short side and respects the floor", () => {
  const s = internalSize(1080, 2400, PROFILES.medium, 1);
  assert.equal(s.w, 720);
  assert.equal(s.h, 1600);
  const small = internalSize(1080, 2400, PROFILES.medium, 0.1);
  assert.equal(small.w, Math.round(720 * PROFILES.medium.minScale));
  const tiny = internalSize(480, 800, PROFILES.ultra, 1);
  assert.equal(tiny.w, 480);
});

test("adaptive scale drops on slow frames and recovers on fast ones", () => {
  let s = initialScale();
  for (let i = 0; i < 200; i++) s = updateScale(s, 33, 60, 0.6);
  assert.ok(s.scale < 1 && s.scale >= 0.6, String(s.scale));
  const low = s.scale;
  for (let i = 0; i < 2000; i++) s = updateScale(s, 12, 60, 0.6);
  assert.ok(s.scale > low);
  assert.ok(s.scale <= 1);
  const m = new FpsMeter();
  for (let i = 0; i < 60; i++) m.add(1 / 60);
  assert.ok(Math.abs(m.fps - 60) < 0.01);
  m.add(5);
  assert.ok(Math.abs(m.fps - 60) < 0.01);
});

test("3.0.0: 90 FPS and anti-aliasing settings parse safely", () => {
  assert.equal(DEFAULT_GRAPHICS.fps, 60);
  assert.equal(DEFAULT_GRAPHICS.aa, "auto");
  assert.equal(parseGraphics(JSON.stringify({ fps: 90 })).fps, 90);
  assert.equal(parseGraphics(JSON.stringify({ fps: 120 })).fps, 60);
  // 3.0.0 saves stored MSAA sample counts: 0 = off, 2 and 4 = on.
  assert.equal(parseGraphics(JSON.stringify({ aa: 4 })).aa, "on");
  assert.equal(parseGraphics(JSON.stringify({ aa: 2 })).aa, "on");
  assert.equal(parseGraphics(JSON.stringify({ aa: 0 })).aa, "off");
  assert.equal(parseGraphics(JSON.stringify({ aa: "on" })).aa, "on");
  assert.equal(parseGraphics(JSON.stringify({ aa: 8 })).aa, "auto");
  // The 3.0.0 MSAA failure flag is dropped: FXAA gets a fresh try.
  assert.equal(parseGraphics(JSON.stringify({ aa: 4, msaaUnsafe: true })).postUnavailable, false);
  assert.equal(parseGraphics(JSON.stringify({ postUnavailable: true })).postUnavailable, true);
  // 2.x saves have neither field.
  const old = parseGraphics(JSON.stringify({ quality: "high", fps: 60, shadows: true, autoResolved: null, unsafe: [] }));
  assert.equal(old.aa, "auto");
  assert.equal(old.postUnavailable, false);
});

test("3.0.1: anti-aliasing choice, device limits and a failed pipeline", () => {
  const caps = { renderTarget: true, halfFloat: true, maxSamples: 4, maxTextureSize: 4096, maxAnisotropy: 8 };
  assert.equal(resolveProfile({ ...DEFAULT_GRAPHICS, quality: "high" }, caps).fxaa, true);
  assert.equal(resolveProfile({ ...DEFAULT_GRAPHICS, quality: "low", aa: "on" }, caps).fxaa, true);
  assert.equal(resolveProfile({ ...DEFAULT_GRAPHICS, quality: "ultra", aa: "off" }, caps).fxaa, false);
  // No render targets, or the pipeline failed earlier: plain drawing, no anti-aliasing.
  assert.equal(resolveProfile({ ...DEFAULT_GRAPHICS, quality: "ultra", aa: "on" }, SAFE_CAPS).fxaa, false);
  const failed = resolveProfile({ ...DEFAULT_GRAPHICS, quality: "ultra", aa: "on", postUnavailable: true }, caps);
  assert.equal(failed.fxaa, false);
  assert.equal(failed.post, "none");
  assert.equal(antialiasOn({ ...DEFAULT_GRAPHICS, quality: "medium" }), true);
  assert.equal(antialiasOn({ ...DEFAULT_GRAPHICS, quality: "medium", postUnavailable: true }), false);
});

test("3.0.1: frames are paced at a whole fraction of the refresh rate", () => {
  assert.equal(evenFps(90, 90), 90);
  assert.equal(evenFps(90, 89.9), 90);
  assert.equal(evenFps(90, 120), 60); // 120 Hz without a 90 Hz mode: even 60, not 2-1-1 frames
  assert.equal(evenFps(60, 120), 60);
  assert.equal(evenFps(60, 119.88), 60);
  assert.equal(evenFps(30, 60), 30);
  assert.equal(evenFps(60, 90), 60); // 45 would look worse: keep the cap
  assert.equal(evenFps(90, 144), 72);
  assert.equal(evenFps(60, 0), 60);
});

test("3.0.0: adaptive resolution never aims above the real screen rate", () => {
  assert.equal(targetFps(90, 60), 60);
  assert.equal(targetFps(90, 59.94), 60);
  assert.equal(targetFps(90, 120), 90);
  assert.equal(targetFps(90, 90.2), 90);
  assert.equal(targetFps(60, 120), 60);
  assert.equal(targetFps(30, 60), 30);
  assert.equal(targetFps(90, 0), 90);
});

function pace(fps: number, hz: number, seconds: number) {
  const p = new FramePacer();
  const vsync = 1000 / hz;
  let drawn = 0;
  const n = Math.round(seconds * hz);
  for (let i = 1; i <= n; i++) if (p.tick(i * vsync + (i % 3) * 0.3, fps)) drawn++;
  return { rate: drawn / seconds, hz: p.displayHz };
}

test("3.0.0: frame pacer hits the cap on 60, 90, 120 and 144 Hz screens", () => {
  const near = (a: number, b: number, tol: number) => assert.ok(Math.abs(a - b) <= tol, `${a} ~ ${b}`);
  near(pace(90, 120, 10).rate, 90, 2); // the old pacing gave 60 here
  near(pace(90, 90, 10).rate, 90, 1);
  near(pace(90, 144, 10).rate, 90, 2);
  near(pace(90, 60, 10).rate, 60, 1);
  near(pace(60, 60, 10).rate, 60, 1);
  near(pace(60, 120, 10).rate, 60, 1);
  near(pace(60, 90, 10).rate, 60, 2);
  near(pace(30, 60, 10).rate, 30, 1);
  near(pace(30, 90, 10).rate, 30, 1);
  near(pace(90, 120, 3).hz, 120, 2);
  near(pace(90, 60, 3).hz, 60, 1);
});

test("3.0.0: a GPU-bound game does not make a 60 Hz screen look slower", () => {
  const p = new FramePacer();
  let t = 0;
  for (let i = 0; i < 600; i++) {
    t += 33.4; // every callback late: the game only manages 30 FPS
    p.tick(t, 60);
  }
  assert.ok(p.displayHz >= 58.9, String(p.displayHz));
});

test("3.0.0: the refresh estimate follows a display mode change both ways", () => {
  const p = new FramePacer();
  let t = 0;
  for (let i = 0; i < 300; i++) p.tick((t += 1000 / 60), 90);
  assert.ok(Math.abs(p.displayHz - 60) < 1.5, String(p.displayHz));
  for (let i = 0; i < 300; i++) p.tick((t += 1000 / 90), 90);
  assert.ok(Math.abs(p.displayHz - 90) < 2, String(p.displayHz));
  for (let i = 0; i < 1500; i++) p.tick((t += 1000 / 60), 90);
  assert.ok(Math.abs(p.displayHz - 60) < 1.5, String(p.displayHz));
});
