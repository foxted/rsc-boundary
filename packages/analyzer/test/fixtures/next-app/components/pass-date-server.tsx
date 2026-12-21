import { OkClient } from "./ok-client";

export function PassDateServer() {
  return <OkClient label="x" date={new Date()} />;
}
