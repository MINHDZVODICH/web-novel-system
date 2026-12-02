"use client";
import { useId } from "react";
import { Check, ListFilter } from "lucide-react";

export function DiscussionSort({ value, onChange, label }: { value: string; onChange: (value: string) => void; label: string }) {
    const id = "discussion-sort-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
    const anchor = "--" + id;
    return <>
      <button type="button" className="discussion-sort-trigger" aria-label={`${label}: ${value}`} aria-haspopup="menu" popoverTarget={id} style={{anchorName: anchor}}>{value}<ListFilter size={16}/></button>
      <div id={id} popover="auto" role="menu" aria-label={label} className="discussion-sort-menu" style={{positionAnchor: anchor}} onKeyDown={event => {
        if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button"));
        const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
        const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : (index + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length;
        buttons[next]?.focus();
      }}>{["Top", "Worst", "New", "Old"].map(option => <button type="button" role="menuitemradio" aria-checked={value === option} autoFocus={value === option} key={option} onClick={event => { event.currentTarget.closest<HTMLElement>("[popover]")?.hidePopover(); onChange(option); }}>{option}{value === option && <Check size={15}/>}</button>)}</div>
    </>;
}
