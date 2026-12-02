export type ReaderSettings = {
  font: string;
  fontSize: number;
  volume: number;
  lineHeight: number;
  spacing: number;
  textWidth: number;
  stripWidth: number;
  stripGap: number;
  background: string;
  textColor: string;
  autoTextColor: boolean;
  natural: boolean;
  progress: boolean;
  chapterIndicator: boolean;
  progressBar: boolean;
  progressPosition: string;
  continuous: boolean;
  autoScroll: string;
};

export const defaults: ReaderSettings = {
  font: "Default",
  fontSize: 18,
  volume: 100,
  lineHeight: 1.75,
  spacing: 1.5,
  textWidth: 70,
  stripWidth: 50,
  stripGap: 0,
  background: "#fffdf8",
  textColor: "#252a31",
  autoTextColor: true,
  natural: false,
  progress: true,
  chapterIndicator: false,
  progressBar: false,
  progressPosition: "bottom-center",
  continuous: false,
  autoScroll: "Off",
};

export function parseSettings(raw: string, base = defaults): ReaderSettings {
  const value: unknown = JSON.parse(raw);
  if (!value || typeof value !== "object") return base;
  const d = value as Record<string, unknown>,
    out = { ...base };
  for (const [key, min, max] of [
    ["fontSize", 12, 32],
    ["volume", 0, 100],
    ["lineHeight", 1.2, 2.4],
    ["spacing", 0, 3],
    ["textWidth", 20, 100],
    ["stripWidth", 10, 100],
    ["stripGap", 0, 100],
  ] as const)
    if (typeof d[key] === "number" && Number.isFinite(d[key]))
      out[key] = Math.max(min, Math.min(max, d[key] as number));
  for (const key of [
    "autoTextColor",
    "natural",
    "progress",
    "continuous",
    "chapterIndicator",
    "progressBar",
  ] as const)
    if (typeof d[key] === "boolean") out[key] = d[key] as boolean;
  for (const key of ["background", "textColor"] as const)
    if (typeof d[key] === "string" && /^#[\da-f]{6}$/i.test(d[key] as string))
      out[key] = d[key] as string;
  if (
    typeof d.font === "string" &&
    ["Default", "Georgia", "Lora", "Dyslexic"].includes(d.font)
  )
    out.font = d.font;
  if (
    typeof d.autoScroll === "string" &&
    ["Off", "Creep", "Jump"].includes(d.autoScroll)
  )
    out.autoScroll = d.autoScroll;
  if (
    typeof d.progressPosition === "string" &&
    /^(top|bottom)-(left|center|right)$/.test(d.progressPosition)
  )
    out.progressPosition = d.progressPosition;
  if (out.autoTextColor) out.textColor = readableTextColor(out.background, out.textColor);
  return out;
}

export function contrastRatio(background: string, text: string): number {
  const luminance = (hex: string) => {
    const channels = hex.slice(1).match(/.{2}/g)!.map(channel => {
      const value = parseInt(channel, 16) / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  };
  const a = luminance(background), b = luminance(text);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

export function readableTextColor(background: string, current: string): string {
  if (contrastRatio(background, current) >= 4.5) return current;
  const choices = ["#252a31", "#f4f7fb"].sort((a, b) => contrastRatio(background, b) - contrastRatio(background, a));
  if (contrastRatio(background, choices[0]) >= 4.5) return choices[0];
  return contrastRatio(background, "#000000") >= contrastRatio(background, "#ffffff") ? "#000000" : "#ffffff";
}
