"use client";

export function StartEnvOk() {
  return <span>{process.env.VITE_PUBLIC_URL}</span>;
}
