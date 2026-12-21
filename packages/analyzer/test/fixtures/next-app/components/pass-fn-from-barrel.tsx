import { ClientLeaf } from "../aliases/barrel";

export function PassFnFromBarrel() {
  return <ClientLeaf onReady={() => undefined} />;
}
