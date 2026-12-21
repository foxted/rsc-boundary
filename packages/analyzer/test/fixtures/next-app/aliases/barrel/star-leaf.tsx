"use client";

import { useRef } from "react";

export function StarLeaf() {
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <button type="button" ref={ref}>
      star
    </button>
  );
}
