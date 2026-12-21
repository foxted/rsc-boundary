import { OkClient } from "./ok-client";

async function save() {
  "use server";
  return { ok: true };
}

export function PassActionOk() {
  return <OkClient label="save" onClick={save} />;
}
