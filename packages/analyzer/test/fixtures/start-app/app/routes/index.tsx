import { OkClient } from "~/components/ok-client";
import { PassActionOk } from "../components/pass-action-ok";

export function HomePage() {
  return (
    <div>
      <OkClient label="home" />
      <PassActionOk />
    </div>
  );
}
