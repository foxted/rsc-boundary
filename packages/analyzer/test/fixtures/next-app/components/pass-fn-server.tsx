import { OkClient } from "./ok-client";

export function PassFnServer() {
  return <OkClient label="x" onClick={() => console.log("nope")} />;
}
