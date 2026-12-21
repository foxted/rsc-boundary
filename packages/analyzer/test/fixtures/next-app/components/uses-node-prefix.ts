"use client";

import { join } from "node:path";

export function joinPublic(name: string) {
  return join("/public", name);
}
