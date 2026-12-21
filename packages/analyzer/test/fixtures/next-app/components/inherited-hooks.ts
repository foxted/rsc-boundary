import { useRef } from "react";

/** Imported only from a client entry, so it does not need its own 'use client'. */
export function inheritedCount() {
  const ref = useRef(1);
  return ref.current;
}
