"use client";

export function EnvLeak() {
  return <span>{process.env.SECRET_TOKEN}</span>;
}
