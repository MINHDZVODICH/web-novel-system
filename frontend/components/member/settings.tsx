"use client";
import Link from "next/link";
import { ArrowUpRight, Check, Moon, Sun, Type, CircleUserRound, ContactRound } from "lucide-react";
import { useEffect, useState } from "react";
import { applySiteTheme, darkPalette, defaultTheme, lightPalette, readTheme, siteContrast, themePresets, themeStorageKey, type SiteTheme } from "@/lib/theme";
import { customButtonStyle, nameFontFamily, personNameStyle } from "@/lib/profile-style";
import { useLocalAccount } from "@/lib/local-account";
import { ApiError, apiRequest } from "@/shared/api/client";
import type { components } from "@/shared/api/generated";
import { Avatar } from "../public/common";
import { initialMember, useMember, type MemberState } from "./member-provider";

export function ThemeLoader() {
  useEffect(() => {
    const load = () => applySiteTheme(readTheme());
    load();
    const sync = (event: StorageEvent) => { if (!event.key || event.key === themeStorageKey || event.key === "chikari-theme") load(); };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  return null;
}
export function ThemeSettings() {
  const [theme, setTheme] = useState<SiteTheme>(defaultTheme);
  const [custom, setCustom] = useState(false), [feedback, setFeedback] = useState("");
  useEffect(() => { setTheme(readTheme()); }, []);
  const values = theme.values ?? themePresets.Kasumi;
  function select(next: SiteTheme, label = "Theme") {
    setTheme(next);
    applySiteTheme(next);
    try { localStorage.setItem(themeStorageKey, JSON.stringify(next)); setFeedback(`${label} applied to this browser.`); }
    catch { setFeedback(`${label} applied for this session. Allow browser storage to save it.`); }
  }
  const mode = theme.mode || "light";
  const contrast = theme.contrast ?? siteContrast.normal;
  const preview = (preset: number[]) => mode === "dark" ? darkPalette(preset) : lightPalette(preset);
  return <div className="custom-section" id="theme"><div className="custom-section-heading"><div><h2>Theme</h2><p className="muted">Choose dark or light appearance with your favorite accent color palette.</p></div></div>
    <div className="theme-mode" aria-label="Appearance">
      <button type="button" aria-pressed={mode === "dark"} onClick={() => select({ ...theme, mode: "dark" })}><Moon size={16} aria-hidden="true"/>Dark</button>
      <button type="button" aria-pressed={mode === "light"} onClick={() => select({ ...theme, mode: "light" })}><Sun size={16} aria-hidden="true"/>Light</button>
    </div>
    <div className="theme-contrast">
      <div><label htmlFor="site-contrast">Contrast</label><span aria-hidden="true">{contrast}%</span></div>
      <input
        id="site-contrast"
        type="range"
        min={siteContrast.min}
        max={siteContrast.max}
        step={siteContrast.step}
        value={contrast}
        aria-valuetext={`${contrast}%`}
        aria-describedby="site-contrast-description"
        onChange={event => select({ ...theme, contrast: Number(event.target.value) }, "Contrast")}
      />
      <p id="site-contrast-description" className="muted">Chapter pages use their own reading settings.</p>
    </div>
    <div className="member-theme-grid">
      {[['Daylight', themePresets.Kasumi] as const, ...Object.entries(themePresets)].map(([name, preset]) => <button className="member-theme-card" aria-label={name} aria-pressed={theme.name === name} key={name} onClick={() => select({ ...theme, name, values: name === "Daylight" ? null : preset, mode })}><span className="theme-preview" style={{ background: preview(preset)["--background"], borderColor: preview(preset)["--border"] }}><i style={{ background: preview(preset)["--primary"] }}/>{theme.name === name && <Check size={15} aria-hidden="true"/>}</span><strong>{name}</strong><small>{name === "Daylight" ? "Deep blue" : mode === "dark" ? "Dark theme" : "Light theme"}</small></button>)}
      <button className="member-theme-card" aria-label="Custom" aria-pressed={theme.name === "Custom"} aria-expanded={custom} onClick={() => setCustom(!custom)}>Custom<small>Make it yours</small></button>
    </div>
    {custom && <div className="member-panel">{["Base hue", "Tint", "Surface depth", "Accent hue", "Accent intensity"].map((label, i) => <label className="member-toggle" key={label}>{label}<input aria-label={label} type="range" min={i === 2 ? 2 : 0} max={i === 0 || i === 3 ? 360 : i === 1 ? 40 : i === 2 ? 24 : 100} value={values[i]} onChange={event => { const next = [...values]; next[i] = Number(event.target.value); select({ ...theme, name: "Custom", values: next, mode }); }}/></label>)}</div>}
    <button className="button secondary" onClick={() => { select(defaultTheme); setCustom(false); }}>Reset theme</button><p role="status">{feedback}</p>
  </div>;
}
const fonts = [["Default", "", 0], ["Serif (Lora)", "Lora", 200], ["Monospace (JetBrains)", "JetBrains Mono", 400], ["Grotesk (Space)", "Space Grotesk", 600], ["Rounded (Baloo)", "Baloo 2", 800], ["Slab (Zilla)", "Zilla Slab", 1200], ["Display (Bebas)", "Bebas Neue", 2000], ["Luxe (Cinzel)", "Cinzel", 2500], ["Futuristic (Orbitron)", "Orbitron", 4500], ["Signature (Dancing)", "Dancing Script", 6000], ["Brush (Pacifico)", "Pacifico", 7500], ["Marker (Permanent)", "Permanent Marker", 9000], ["Script (Caveat)", "Caveat", 11000], ["Comic (Bangers)", "Bangers", 13000], ["Gothic (Fraktur)", "UnifrakturCook", 16000], ["Pixel (Press Start)", "Press Start 2P", 25000]] as const;
const colours = ["#f87171", "#fb923c", "#f59e0b", "#facc15", "#4ade80", "#2dd4bf", "#38bdf8", "#60a5fa", "#a855f7", "#e879f9", "#ec4899", "#f5f5f5", "#94a3b8", "#0f172a"];
const shapes = [["Circle", 0], ["Rounded", 450], ["Square", 1500], ["Squircle", 2500], ["Hexagon", 4500], ["Diamond", 15000], ["Flower", 20000]] as const;

type ProfileStyle = MemberState["customization"];
type UserSettings = components["schemas"]["UserSettings"];
const defaultProfileStyle = initialMember().customization;
const styleFields = Object.keys(defaultProfileStyle) as (keyof ProfileStyle)[];
const sameStyle = (left: ProfileStyle, right: ProfileStyle) =>
  styleFields.every(field => left[field] === right[field]);

export function Customization() {
  const member = useMember();
  const { user } = useLocalAccount();
  const ownerId = user?.id;
  const [tab, setTab] = useState("Name"), [feedback, setFeedback] = useState("");
  const [draft, setValue] = useState<ProfileStyle | null>(null);
  const [loaded, setLoaded] = useState<{ ownerId: string; settings: UserSettings }>();
  const [saving, setSaving] = useState(false);
  const settings = loaded?.ownerId === ownerId ? loaded?.settings : undefined;
  const saved = settings?.appearance.profile;
  const value = draft ?? (
    settings?.version === 1 && saved && sameStyle(saved, defaultProfileStyle)
      ? member.data.customization
      : saved ?? member.data.customization
  );
  const dirty = Boolean(saved && !sameStyle(value, saved));
  const rep = member.person.reputation;
  const displayName = user?.displayName?.trim() || member.person.username;
  const profileHref = `/u/${encodeURIComponent(user?.username ?? member.person.username)}`;

  useEffect(() => {
    if (!ownerId) return;
    const controller = new AbortController();
    setValue(null);
    setFeedback("");
    void apiRequest<UserSettings>("/me/settings", { signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) setLoaded({ ownerId, settings: data });
      })
      .catch(() => {
        if (!controller.signal.aborted) setFeedback("Could not load profile settings.");
      });
    return () => controller.abort();
  }, [ownerId]);

  async function saveStyle() {
    if (!ownerId || !settings || !dirty || saving) return;
    setSaving(true);
    setValue(value);
    setFeedback("");
    try {
      const { data } = await apiRequest<UserSettings>("/me/settings", {
        method: "PATCH",
        body: {
          expectedVersion: settings.version,
          appearance: { ...settings.appearance, profile: value },
        },
      });
      setLoaded({ ownerId, settings: data });
      setValue(null);
      member.update(current => ({ ...current, customization: data.appearance.profile }));
      setFeedback("Customization saved.");
    } catch (error) {
      if (error instanceof ApiError && error.code === "VERSION_409") {
        try {
          const { data } = await apiRequest<UserSettings>("/me/settings");
          setLoaded({ ownerId, settings: data });
          setFeedback("Settings changed in another session. Review your choices and save again.");
        } catch {
          setFeedback("Could not refresh profile settings.");
        }
      } else {
        setFeedback(error instanceof Error ? error.message : "Could not save profile style.");
      }
    } finally {
      setSaving(false);
    }
  }

  // Preview through the same helpers as the live site so unsaved choices match.
  const previewPerson = { ...member.person, avatar: user ? user.avatarUrl ?? "" : member.person.avatar, color: value.color, font: value.font, shape: value.shape, ring: value.ring, nameStyle: value.colorStyle, colors: [] };
  const nameStyle = personNameStyle(previewPerson);
  const palette = (field: "color" | "buttonFill" | "buttonOutline" = "color") => <div className="style-palette" aria-label={field === "color" ? "Name colors" : field === "buttonFill" ? "Button fill colors" : "Button outline colors"}>
    <button aria-label={field === "color" ? "Theme default" : field === "buttonFill" ? "Default fill" : "Default outline"} aria-pressed={value[field] === (field === "color" ? "#d5deeb" : "")} className="style-swatch style-default" onClick={() => setValue({ ...value, [field]: field === "color" ? "#d5deeb" : "" })}>×</button>
    {colours.map(color => <button key={color} aria-label={field === "color" ? color : (field === "buttonFill" ? "Fill " : "Outline ") + color} aria-pressed={value[field] === color} className="style-swatch" style={{ background: color }} onClick={() => setValue({ ...value, [field]: color })}/>)}
    <label className="style-picker" title="Custom colour"><input type="color" aria-label={field === "color" ? "Custom colour" : field === "buttonFill" ? "Custom fill colour" : "Custom outline colour"} value={value[field] || "#60a5fa"} onChange={e => setValue({ ...value, [field]: e.target.value })}/></label>
  </div>;
  return <section className="customization-page">
    <header className="custom-header"><div><h1>Customization</h1><p>Make your profile and reading experience your own.</p></div><Link href={profileHref} className="button secondary" style={customButtonStyle(value.buttonFill, value.buttonOutline)}>View profile <ArrowUpRight size={15} aria-hidden="true"/></Link></header>
    <nav className="custom-jump" aria-label="Customization sections"><a href="#profile-style">Profile style</a><a href="#theme">Theme</a></nav>
    <section className="custom-section custom-profile" id="profile-style">
      <div className="custom-section-heading"><div><h2>Profile style</h2><p className="muted">How your name and avatar look everywhere on the site.</p></div></div>
      <div className="style-layout">
        <div className="style-controls" inert={saving}>
          <div className="custom-tabs" aria-label="Profile style options">{([["Name", Type], ["Avatar", CircleUserRound], ["Card", ContactRound]] as const).map(([t, Icon]) => <button aria-pressed={tab === t} key={t} onClick={() => setTab(t)}><Icon size={15} aria-hidden="true"/>{t}</button>)}</div>
          {tab === "Name" ? <>
            <div className="style-panel"><h3>Colour style</h3><div className="style-choices">{["Solid color", "Gradient", "Animated gradient"].map(name => <button key={name} aria-pressed={value.colorStyle === name} onClick={() => setValue({ ...value, colorStyle: name })}>{name}</button>)}</div>{palette()}</div>
            <div className="style-panel"><h3>Font</h3><div className="custom-font-grid">{fonts.map(([name, font]) => <button key={name} className="custom-font" aria-label={name} aria-pressed={value.font === font} onClick={() => setValue({ ...value, font })}><span style={{ fontFamily: nameFontFamily(font) }}>{displayName}</span><small><span>{name}</span></small></button>)}</div></div>
          </> : tab === "Avatar" ? <>
            <div className="style-panel"><h3>Shape</h3><div className="style-shapes">{shapes.map(([shape]) => <button key={shape} aria-label={shape} aria-pressed={value.shape === shape} onClick={() => setValue({ ...value, shape })}><span className="style-avatar" data-shape={shape}><CircleUserRound size={20} aria-hidden="true"/></span><span>{shape}</span></button>)}</div></div>
            <div className="style-panel"><div className="style-ring"><h3>Ring</h3><input type="checkbox" role="switch" aria-label="Avatar ring" checked={value.ring} onChange={e => setValue({ ...value, ring: e.target.checked })}/></div><p>A thin coloured outline around your avatar, everywhere it appears.</p></div>
          </> : <>
            <div className="style-panel"><h3>Card background</h3><div className="style-choices">{["Default", "Solid card", "Gradient card"].map(card => <button key={card} aria-pressed={value.card === card} onClick={() => setValue({ ...value, card })}>{card}</button>)}</div><p>Your profile card keeps the site theme.</p></div>
            <div className="style-panel"><h3>“View profile” button</h3><p>Fill</p>{palette("buttonFill")}<p>Outline</p>{palette("buttonOutline")}</div>
          </>}
        </div>
        <aside className="style-preview" aria-label="Profile previews">
          <div className="style-panel"><h3>In comments</h3><div className="style-comment"><Avatar person={previewPerson} size={36}/><div><strong style={nameStyle} data-animated={value.colorStyle === "Animated gradient" || undefined}>{displayName}</strong> <small>{rep}</small> <span>· 2h</span><p>This is how your comments look like.</p></div></div></div>
          <div className="style-panel"><h3>On the leaderboard</h3><div className="style-leader"><b>3</b><Avatar person={previewPerson} size={36}/><strong style={nameStyle} data-animated={value.colorStyle === "Animated gradient" || undefined}>{displayName}</strong><b>{rep}</b></div></div>
          <div className="style-panel"><div className="style-preview-title"><h3>Your profile card</h3></div><div className="style-card" data-card={value.card}><div className="style-card-banner"/><div className="style-card-name"><Avatar person={previewPerson} size={48}/><strong style={nameStyle} data-animated={value.colorStyle === "Animated gradient" || undefined}>{displayName}</strong></div><div className="style-card-stats"><span><b>{member.person.followers ?? 0}</b>Followers</span><span><b>84</b>Comments</span><span><b>37</b>Works Read</span></div><Link className="style-card-link" style={customButtonStyle(value.buttonFill, value.buttonOutline)} href={profileHref}>View profile</Link></div></div>
          <div className="custom-actions"><button className="button primary" disabled={!dirty || saving} onClick={() => void saveStyle()}>{saving ? "Saving…" : "Save changes"}</button>{dirty && <button className="button secondary" disabled={saving} onClick={() => { setValue(saved ?? null); setFeedback(""); }}>Revert</button>}<p role="status">{feedback}</p></div>
        </aside>
      </div>
    </section>
    <ThemeSettings/>
  </section>;
}
