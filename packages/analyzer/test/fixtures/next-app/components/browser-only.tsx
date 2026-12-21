"use client";

export function BrowserOnly() {
  return <span>{window.innerWidth}</span>;
}
