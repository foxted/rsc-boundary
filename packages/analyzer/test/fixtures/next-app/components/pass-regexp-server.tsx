import { OkClient } from "./ok-client";

export function PassRegexpServer() {
  return <OkClient label={/abc/ as unknown as string} />;
}
