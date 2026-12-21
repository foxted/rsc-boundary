"use client";

import { readFileSync } from "fs";

export function readConfig() {
  return readFileSync("/tmp/config.json", "utf8");
}
