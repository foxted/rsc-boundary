import { OkClient } from "./ok-client";

export function PassMapServer() {
  return <OkClient label="x" date={new Map() as unknown as Date} />;
}
