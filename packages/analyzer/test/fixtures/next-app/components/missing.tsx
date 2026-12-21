import { useState } from "react";

export function Missing() {
  const [open, setOpen] = useState(false);
  return (
    <button type="button" onClick={() => setOpen((v) => !v)}>
      {open ? "open" : "closed"}
    </button>
  );
}
