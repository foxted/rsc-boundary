"use client";

import { useState } from "react";
import { sharedLabel } from "../lib/shared";
import { inheritedCount } from "./inherited-hooks";

interface OkClientProps {
  label: string;
  onClick?: () => void;
  date?: Date;
}

export function OkClient({ label }: OkClientProps) {
  const [n, setN] = useState(0);
  return (
    <button type="button" onClick={() => setN((v) => v + inheritedCount())}>
      {sharedLabel()} {label} {n}
    </button>
  );
}
