import type { Translation } from "./use-reader-translation";
import { languages } from "@/lib/reader-translation";
import { providerAuthError } from "@/lib/opencode-translation";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  MessageSquare,
  Pin,
  PinOff,
  RotateCcw,
  X,
} from "lucide-react";
import { Dialog } from "../dialog";
import type { ReaderChapter } from "@/lib/public-data";
import {
  defaults,
  type ReaderSettings,
} from "./reader-types";
import { Range, Switch } from "./reader-controls";

export function ReaderSettingsDialog({
  translation,
  open,
  onClose,
  chapter,
  settings,
  settingsPinned,
  setSettingsPinned,
  openComments,
  onPrevChapter,
  onNextChapter,
  onOpenChapters,
  update,
  isNovel,
  previewOnly = false,
}: {
  translation?: Translation;
  open: boolean;
  onClose: () => void;
  chapter: ReaderChapter;
  settings: ReaderSettings;
  settingsPinned: boolean;
  setSettingsPinned: (pinned: boolean) => void;
  openComments: () => void;
  onPrevChapter: () => void;
  onNextChapter: () => void;
  onOpenChapters: () => void;
  update: (next: Partial<ReaderSettings>) => void;
  isNovel: boolean;
  previewOnly?: boolean;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Reader settings"
      modal={!chapter.referenceLayout || !settingsPinned}
      className={`reader-settings ${chapter.referenceLayout ? "reference-reader-settings" : ""}`}
    >
      <header className="reader-settings-title">
        <strong>{chapter.seriesTitle}</strong>
        <span>Chapter {chapter.number}</span>
        {chapter.referenceLayout && (
          <button
            className="icon-button"
            aria-label="Pin settings"
            aria-pressed={settingsPinned}
            onClick={() => setSettingsPinned(!settingsPinned)}
          >
            {settingsPinned ? <Pin size={18} /> : <PinOff size={18} />}
          </button>
        )}
        <button
          className="icon-button"
          aria-label="Close settings"
          onClick={onClose}
        >
          <X size={18} />
        </button>
      </header>
      <div className="reader-settings-body">
        <div className="reader-settings-chapter">
          <button
            disabled={chapter.prev == null}
            aria-label="Previous chapter"
            onClick={onPrevChapter}
          >
            <ChevronLeft size={19} />
          </button>
          <button onClick={onOpenChapters}>
            <span>Chapter {chapter.number}</span>
            <ChevronDown size={16} />
          </button>
          <button
            disabled={chapter.next == null}
            aria-label="Next chapter"
            onClick={onNextChapter}
          >
            <ChevronRight size={19} />
          </button>
        </div>
        {!previewOnly && (
          <button className="reader-switch" onClick={openComments}>
            Comments
            <MessageSquare size={18} />
          </button>
        )}
        <div className="reader-option-group">
          <label>Reading theme</label>
          <div className="reader-options">
            {[
              { name: "Paper", background: "#fffdf8", textColor: "#252a31" },
              { name: "Sepia", background: "#f4ecd8", textColor: "#43372b" },
              { name: "Night", background: "#15181d", textColor: "#f4f7fb" },
            ].map((preset) => (
              <button
                key={preset.name}
                aria-pressed={
                  settings.background === preset.background &&
                  settings.textColor === preset.textColor
                }
                className={
                  settings.background === preset.background &&
                  settings.textColor === preset.textColor
                    ? "active"
                    : ""
                }
                onClick={() =>
                  update({
                    background: preset.background,
                    textColor: preset.textColor,
                    autoTextColor: true,
                  })
                }
              >
                {preset.name}
              </button>
            ))}
          </div>
        </div>
        {isNovel ? (
          <>
            <Switch
              label="Continuous scroll"
              checked={settings.continuous}
              onChange={() => update({ continuous: !settings.continuous })}
            />
            <div className="reader-option-group">
              <label>Font</label>
              <div className="reader-options">
                {["Default", "Georgia", "Lora", "Dyslexic"].map((font) => (
                  <button
                    className={settings.font === font ? "active" : ""}
                    key={font}
                    onClick={() => update({ font })}
                  >
                    {font}
                  </button>
                ))}
              </div>
            </div>
            {chapter.referenceLayout && (
              <button
                disabled
                role="switch"
                aria-checked="true"
                className="reader-switch"
              >
                <span>Dictionary (temporarily unavailable)</span>
                <i />
              </button>
            )}
            {!previewOnly && translation && (
              <div className="reader-option-group reader-translation">
                <label htmlFor="reader-translation-language">Language</label>
                <select id="reader-translation-language" value={translation.language} onChange={e => translation.selectLanguage(e.target.value)}>
                  <option value="" disabled>Select language</option>
                  <option value="">Original</option>
                  {languages.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                </select>
                <p role="status" aria-live="polite">
                  {translation.error === providerAuthError ? providerAuthError
                    : translation.error ? "Unable to translate this chapter. Please try again later."
                    : translation.status.startsWith("Translating") ? "Translating chapter…" : ""}
                </p>
                <div className="reader-translation-actions">
                {translation.language && <button className="button secondary" type="button" onClick={translation.cancel}>{translation.status.startsWith("Translating") ? "Cancel" : "Show original"}</button>}
                {translation.error && <button className="button secondary" type="button" onClick={translation.retry}>Retry</button>}
                </div>

              </div>
            )}
            <Range
              label="Volume"
              min={0}
              max={100}
              step={5}
              unit="%"
              value={settings.volume}
              onChange={(volume) => update({ volume })}
            />
            <Range
              label="Font size"
              min={12}
              max={32}
              value={settings.fontSize}
              onChange={(fontSize) => update({ fontSize })}
            />
            <Range
              label="Line spacing"
              min={1.2}
              max={2.4}
              step={0.1}
              value={settings.lineHeight}
              onChange={(lineHeight) => update({ lineHeight })}
            />
            <Range
              label="Paragraph spacing"
              min={0}
              max={3}
              step={0.1}
              value={settings.spacing}
              onChange={(spacing) => update({ spacing })}
            />
            <Range
              label="Text width"
              unit={chapter.referenceLayout ? "%" : ""}
              min={20}
              max={100}
              value={settings.textWidth}
              onChange={(textWidth) => update({ textWidth })}
            />
            <div className="reader-option-group">
              <div className="reader-color">
                <span>Background color</span>
                <input
                  aria-label="Background color"
                  type="color"
                  value={settings.background}
                  onChange={(e) => update({ background: e.target.value })}
                />
              </div>
            </div>
            <Switch
              label="Auto text color"
              checked={settings.autoTextColor}
              onChange={() => update({ autoTextColor: !settings.autoTextColor })}
            />
            <div className="reader-option-group">
              <div className="reader-color">
                <span>Text color</span>
                <input
                  aria-label="Text color"
                  type="color"
                  value={settings.textColor}
                  onChange={(e) => update({ textColor: e.target.value, autoTextColor: false })}
                />
              </div>
            </div>
          </>
        ) : (
          <>
            <Range
              label="Strip width"
              min={10}
              max={100}
              value={settings.stripWidth}
              onChange={(stripWidth) => update({ stripWidth })}
            />
            <div className="reader-option-group">
              <label>Strip sizing</label>
              <div className="reader-options">
                {["Clamp", "Natural"].map((s, i) => (
                  <button
                    key={s}
                    className={settings.natural === !!i ? "active" : ""}
                    onClick={() => update({ natural: !!i })}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
            <Range
              label="Strip gap"
              min={0}
              max={100}
              value={settings.stripGap}
              onChange={(stripGap) => update({ stripGap })}
            />
            <Switch
              label="Continuous scroll"
              checked={settings.continuous}
              onChange={() => update({ continuous: !settings.continuous })}
            />
          </>
        )}
        {!chapter.referenceLayout && (
          <div className="reader-option-group">
            <label>Auto scroll</label>
            <div className="reader-options">
              {["Off", "Creep", "Jump"].map((autoScroll) => (
                <button
                  key={autoScroll}
                  className={settings.autoScroll === autoScroll ? "active" : ""}
                  onClick={() => update({ autoScroll })}
                >
                  {autoScroll}
                </button>
              ))}
            </div>
          </div>
        )}
        <button
          className="button secondary full-width"
          onClick={() => {
            update(
              chapter.referenceLayout
                ? { ...defaults, progress: false }
                : defaults,
            );
            translation?.cancel();
          }}
        >
          <RotateCcw size={15} />
          Reset settings
        </button>
      </div>
    </Dialog>
  );
}
