"use client";

import { useState, useEffect } from "react";

export function RelativeTime({ value }: { value: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const elapsed = Math.max(
    0,
    ((now ?? Date.parse(value)) - Date.parse(value)) / 1000,
  );
  const [amount, label] = elapsed < 3600 ? [Math.floor(elapsed / 60), "minute"]
    : elapsed < 86400 ? [Math.floor(elapsed / 3600), "hour"]
    : elapsed < 2592000 ? [Math.floor(elapsed / 86400), "day"]
    : elapsed < 31536000 ? [Math.floor(elapsed / 2592000), "month"]
    : [Math.floor(elapsed / 31536000), "year"];
  const unit = elapsed < 60 ? "just now" : `${amount} ${label}${amount === 1 ? "" : "s"} ago`;
  return (
    <time dateTime={value} title={new Date(value).toISOString()}>
      {now === null ? "—" : unit}
    </time>
  );
}
