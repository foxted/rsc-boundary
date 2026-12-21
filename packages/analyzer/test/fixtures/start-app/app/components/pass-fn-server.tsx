import { OkClient } from "./ok-client";

export function PassFnStart() {
  return <OkClient label="x" onSave={() => undefined} />;
}
