"use client";

export function StartEnvLeak() {
  return <span>{process.env.DATABASE_URL}</span>;
}
