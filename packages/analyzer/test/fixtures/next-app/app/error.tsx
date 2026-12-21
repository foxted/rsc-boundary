"use client";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error;
  reset: () => void;
}) {
  return (
    <button type="button" onClick={() => reset()}>
      {error.message}
    </button>
  );
}
