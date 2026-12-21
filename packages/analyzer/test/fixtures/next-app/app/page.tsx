import { OkClient } from "../components/ok-client";
import { ClientLeaf } from "../aliases/barrel";
import { fromAlias } from "@/aliased/from-alias";
import { PassOk } from "../components/pass-ok";
import { sharedLabel } from "../lib/shared";

export default function Page() {
  return (
    <div>
      <OkClient label={fromAlias() + sharedLabel()} />
      <ClientLeaf />
      <PassOk />
    </div>
  );
}
