import type { RealismSettings } from "./localHandwritingRenderer";

export type PresetId = "clean" | "natural" | "very" | "photo" | "custom";

export const PRESETS: Record<Exclude<PresetId, "custom">, Omit<RealismSettings, "seed">> = {
  clean: {
    humanVariation: 20,
    baselineDrift: 10,
    letterSpacingRand: 15,
    inkPressure: 20,
    inkBleed: 5,
    naturalMistakes: false,
    paperTexture: 10,
    pageLighting: 10,
    cameraRealism: false,
  },
  natural: {
    humanVariation: 55,
    baselineDrift: 35,
    letterSpacingRand: 40,
    inkPressure: 45,
    inkBleed: 25,
    naturalMistakes: false,
    paperTexture: 30,
    pageLighting: 35,
    cameraRealism: false,
  },
  very: {
    humanVariation: 75,
    baselineDrift: 55,
    letterSpacingRand: 60,
    inkPressure: 65,
    inkBleed: 45,
    naturalMistakes: true,
    paperTexture: 55,
    pageLighting: 45,
    cameraRealism: false,
  },
  photo: {
    humanVariation: 65,
    baselineDrift: 45,
    letterSpacingRand: 50,
    inkPressure: 55,
    inkBleed: 35,
    naturalMistakes: true,
    paperTexture: 50,
    pageLighting: 70,
    cameraRealism: true,
  },
};

export function settingsMatchPreset(s: RealismSettings, id: Exclude<PresetId, "custom">) {
  const p = PRESETS[id];
  return (
    s.humanVariation === p.humanVariation &&
    s.baselineDrift === p.baselineDrift &&
    s.letterSpacingRand === p.letterSpacingRand &&
    s.inkPressure === p.inkPressure &&
    s.inkBleed === p.inkBleed &&
    s.naturalMistakes === p.naturalMistakes &&
    s.paperTexture === p.paperTexture &&
    s.pageLighting === p.pageLighting &&
    s.cameraRealism === p.cameraRealism
  );
}
