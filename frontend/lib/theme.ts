export const themePresets: Record<string, number[]> = {
  Kasumi: [218, 15, 10, 208, 62], Yoru: [235, 26, 8, 225, 65],
  Kuro: [220, 3, 3, 210, 55], Ash: [0, 0, 12, 210, 12],
  Ember: [15, 13, 10, 20, 75], Sakura: [300, 14, 10, 325, 62],
  Matcha: [145, 13, 9, 130, 35], Amethyst: [265, 23, 10, 270, 60],
  Kōhī: [35, 21, 10, 32, 45],
};
export type SiteTheme = { version: 2; name: string; values: number[] | null; mode?: "light" | "dark"; contrast?: number };
export const defaultTheme: SiteTheme = { version: 2, name: "Daylight", values: null };
export const themeStorageKey = "chikari-theme-v2";
export const siteContrast = { min: 90, max: 150, step: 5, normal: 100 };

const contrastTokens = new Set([
  "--foreground", "--muted-foreground", "--border", "--control-border",
  "--primary", "--primary-hover", "--focus-ring",
]);

function paletteProperty(key: string) {
  return contrastTokens.has(key) ? `--theme-${key.slice(2)}` : key;
}

function validValues(value: unknown): value is number[] {
  return Array.isArray(value) && value.length === 5 &&
    value.every(n => typeof n === "number" && Number.isFinite(n)) &&
    value[0] >= 0 && value[0] <= 360 && value[1] >= 0 && value[1] <= 40 &&
    value[2] >= 2 && value[2] <= 24 && value[3] >= 0 && value[3] <= 360 &&
    value[4] >= 0 && value[4] <= 100;
}

export function readTheme(): SiteTheme {
  try {
    const current = localStorage.getItem(themeStorageKey);
    const value: unknown = JSON.parse(current ?? localStorage.getItem("chikari-theme") ?? "null");
    if (!value || typeof value !== "object") return defaultTheme;
    const theme = value as Record<string, unknown>;
    if (current && theme.version !== 2) return defaultTheme;
    const mode = theme.mode === "dark" ? "dark" : "light";
    const contrast = typeof theme.contrast === "number" &&
      theme.contrast >= siteContrast.min && theme.contrast <= siteContrast.max &&
      (theme.contrast - siteContrast.min) % siteContrast.step === 0
      ? theme.contrast : siteContrast.normal;
    if (theme.name === "Daylight" && theme.values === null) return { ...defaultTheme, mode, contrast };
    if (typeof theme.name === "string" && (theme.name === "Custom" || Object.hasOwn(themePresets, theme.name)) && validValues(theme.values)) {
      return { version: 2, name: theme.name, values: theme.values, mode, contrast };
    }
  } catch { /* Preserve unreadable records and use the house palette. */ }
  return defaultTheme;
}

export function darkPalette(values: number[]): Record<string, string> {
  const [hue, tint, depth, accent, intensity] = values;
  return {
    "--background": `hsl(${hue} ${tint}% ${depth}%)`,
    "--foreground": `hsl(${hue} 20% 94%)`,
    "--card": `hsl(${hue} ${tint}% ${Math.min(depth + 3, 27)}%)`,
    "--muted": `hsl(${hue} ${tint}% ${Math.min(depth + 7, 31)}%)`,
    "--muted-foreground": `hsl(${hue} 20% 75%)`,
    "--border": `hsl(${hue} ${tint}% ${Math.min(depth + 22, 46)}%)`,
    "--control-border": `hsl(${hue} 15% 55%)`,
    "--primary": `hsl(${accent} ${Math.max(45, intensity)}% 72%)`,
    "--primary-hover": `hsl(${accent} ${Math.max(45, intensity)}% 82%)`,
    "--primary-foreground": `hsl(${hue} ${tint}% 10%)`,
    "--accent": `hsl(${accent} 30% 23%)`,
    "--focus-ring": `hsl(${accent} ${Math.max(45, intensity)}% 72%)`,
    "--overlay": "#0009",
  };
}

export function lightPalette(values: number[]): Record<string, string> {
  const [hue, tint, depth, accent, intensity] = values;
  const primary = `hsl(${accent} ${Math.min(65, intensity)}% 28%)`;
  return {
    "--background": `hsl(${hue} ${tint}% ${98 - depth * .12}%)`,
    "--card": "#ffffff",
    "--muted": `hsl(${hue} ${tint}% ${97 - depth * .15}%)`,
    "--border": `hsl(${hue} ${tint}% 85%)`,
    "--accent": `hsl(${accent} ${Math.min(65, intensity)}% 94%)`,
    "--primary": primary,
    "--primary-hover": `hsl(${accent} ${Math.min(65, intensity)}% 23%)`,
    "--focus-ring": primary,
  };
}

export function applySiteTheme(theme: SiteTheme) {
  const root = document.documentElement;
  for (const key of Object.keys(darkPalette(themePresets.Kasumi))) root.style.removeProperty(paletteProperty(key));
  root.style.removeProperty("--member-background");
  root.style.removeProperty("--member-card");
  const dark = theme.mode === "dark";
  root.dataset.theme = dark ? "dark" : "light";
  root.style.colorScheme = dark ? "dark" : "light";
  const values = theme.values ?? themePresets.Kasumi;
  if (dark || theme.values) for (const [key, value] of Object.entries(dark ? darkPalette(values) : lightPalette(values))) root.style.setProperty(paletteProperty(key), value);

  const offset = (theme.contrast ?? siteContrast.normal) - siteContrast.normal;
  if (offset) {
    root.dataset.siteContrast = offset < 0 ? "reduced" : "increased";
    root.style.setProperty("--site-contrast-weight", `${offset < 0 ? -offset / 2 : offset}%`);
  } else {
    delete root.dataset.siteContrast;
    root.style.removeProperty("--site-contrast-weight");
  }
}

export function isDarkColor(hex: string) {
  const [r, g, b] = hex.slice(1).match(/.{2}/g)!.map(value => parseInt(value, 16) / 255);
  return .2126 * r + .7152 * g + .0722 * b < .5;
}

// Paint the stored appearance before hydration; ThemeLoader then applies the exact preset.
export const themeBootstrap = `(function () {
  try {
    var raw = localStorage.getItem('${themeStorageKey}') || localStorage.getItem('chikari-theme');
    var value = raw ? JSON.parse(raw) : null;
    var dark = value && value.mode === 'dark';
    var root = document.documentElement;
    root.dataset.theme = dark ? 'dark' : 'light';
    root.style.colorScheme = dark ? 'dark' : 'light';

    var contrast = value && value.contrast;
    if (typeof contrast !== 'number' || contrast < ${siteContrast.min} ||
        contrast > ${siteContrast.max} || (contrast - ${siteContrast.min}) % ${siteContrast.step} !== 0) return;
    var offset = contrast - ${siteContrast.normal};
    if (offset) {
      root.dataset.siteContrast = offset < 0 ? 'reduced' : 'increased';
      root.style.setProperty('--site-contrast-weight', (offset < 0 ? -offset / 2 : offset) + '%');
    }
  } catch (e) {}
})();`;

// Only validated hex values enter CSS; existing reader choices are never rewritten.
export const readerBootstrap = `(function(){try{var v=JSON.parse(localStorage.getItem('chikari-reader-settings')||'null');if(v&&/^#[\\da-f]{6}$/i.test(v.background)&&/^#[\\da-f]{6}$/i.test(v.textColor)){var r=document.documentElement;r.style.setProperty('--initial-reader-background',v.background);r.style.setProperty('--initial-reader-foreground',v.textColor);var c=v.background.slice(1).match(/.{2}/g).map(function(x){return parseInt(x,16)/255});r.dataset.initialReaderDark=String(.2126*c[0]+.7152*c[1]+.0722*c[2]<.5)}}catch(e){}})();`;
