"use client";
import { useEffect, useRef, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
export function FilterPicker({ label, options, value, onChange, wide = false }: {
    label: string;
    options: {
        value: string;
        label: string;
    }[];
    value: string[];
    onChange: (values: string[]) => void;
    wide?: boolean;
}) {
    const [open, setOpen] = useState(false), [query, setQuery] = useState("");
    const ref = useRef<HTMLDivElement>(null);
    useEffect(() => {
        function close(e: PointerEvent) { if (!ref.current?.contains(e.target as Node))
            setOpen(false); }
        function key(e: KeyboardEvent) { if (e.key === "Escape" && open) {
            setOpen(false);
            ref.current?.querySelector<HTMLButtonElement>("button")?.focus();
        } }
        document.addEventListener("pointerdown", close);
        document.addEventListener("keydown", key);
        return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", key); };
    }, [open]);
    return <div ref={ref} className={`facet-picker ${wide ? "facet-wide" : ""}`}><button type="button" aria-expanded={open} className="facet-trigger" onClick={() => setOpen(!open)}><span>{label}{value.length > 0 && ` · ${value.length}`}</span><ChevronDown size={15}/></button>{open && <div className="facet-options" role="group" aria-label={label}>{options.length > 10 && <label className="facet-search"><Search size={14}/><input aria-label={`Find ${label.toLowerCase()}`} placeholder="Search…" value={query} onChange={e => setQuery(e.target.value)}/></label>}<div className="facet-items">{options.filter(o => o.label.toLowerCase().includes(query.toLowerCase())).map(option => <label key={option.value}><input type="checkbox" checked={value.includes(option.value)} onChange={() => onChange(value.includes(option.value) ? value.filter(v => v !== option.value) : [...value, option.value])}/>{option.label}</label>)}</div><div className="facet-footer"><button type="button" onClick={() => onChange([])}>Clear</button><button type="button" onClick={() => setOpen(false)}>Done</button></div></div>}</div>;
}
