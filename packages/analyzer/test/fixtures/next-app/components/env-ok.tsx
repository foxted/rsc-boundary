"use client";

export function EnvOk() {
  return (
    <span>
      {process.env.NODE_ENV} {process.env.NEXT_PUBLIC_APP_URL}
    </span>
  );
}
