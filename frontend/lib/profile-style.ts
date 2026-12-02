import type { CSSProperties } from "react";
import { isDarkColor } from "./theme";

export type NameStyleSource = {
  color?: string;
  colors?: string[];
  angle?: number;
  font?: string;
  nameStyle?: string;
};

const hex = /^#[\da-f]{3,8}$/i;
const solid = /^#[\da-f]{6}$/i;

// A bare family containing a digit (Baloo 2, Press Start 2P) is not a valid
// unquoted CSS identifier, so the browser drops the whole declaration.
export function nameFontFamily(font?: string) {
  if (!font) return undefined;
  return /[,'"]/.test(font) ? font : `"${font}"`;
}

function readable(color: string) {
  return `color-mix(in srgb, ${color} 30%, var(--foreground))`;
}

export function personNameStyle(person?: NameStyleSource | null): CSSProperties {
  const gradient = (person?.colors || []).filter(color => hex.test(color)).map(readable);
  const style: CSSProperties = {
    color: person?.color && hex.test(person.color) ? readable(person.color) : undefined,
    fontFamily: nameFontFamily(person?.font),
  };
  if (person?.nameStyle && person.nameStyle !== "Solid color") gradient.push(readable(person.color || "#60a5fa"), "var(--primary)");
  if (gradient.length > 1) {
    style.backgroundImage = `linear-gradient(${Number.isFinite(person?.angle) ? person?.angle : 90}deg, ${gradient.join(", ")})`;
    style.backgroundClip = "text";
    style.WebkitBackgroundClip = "text";
    style.color = "transparent";
  }
  return style;
}

export function customButtonStyle(fill?: string, outline?: string): CSSProperties {
  const style: CSSProperties = {};
  if (fill && solid.test(fill)) {
    style.background = fill;
    style.color = isDarkColor(fill) ? "#ffffff" : "#111827";
  }
  if (outline && solid.test(outline)) style.border = `2px solid ${outline}`;
  return style;
}
