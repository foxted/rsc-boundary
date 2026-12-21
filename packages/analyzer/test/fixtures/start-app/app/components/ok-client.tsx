"use client";

import { useState } from "react";

interface OkClientProps {
  label: string;
  onSave?: () => void;
}

export function OkClient({ label, onSave }: OkClientProps) {
  const [n, setN] = useState(0);
  return (
    <button
      type="button"
      onClick={() => {
        setN((v) => v + 1);
        onSave?.();
      }}
    >
      {label} {n}
    </button>
  );
}
