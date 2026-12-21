import { OkClient } from "./ok-client";
import { saveNote } from "../server/fn";

export function PassActionOk() {
  return <OkClient label="save" onSave={saveNote} />;
}
