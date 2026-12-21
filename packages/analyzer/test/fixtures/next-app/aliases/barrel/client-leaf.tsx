"use client";

interface ClientLeafProps {
  onReady?: () => void;
}

export function ClientLeaf({ onReady }: ClientLeafProps) {
  return (
    <button type="button" onClick={() => onReady?.()}>
      leaf
    </button>
  );
}
