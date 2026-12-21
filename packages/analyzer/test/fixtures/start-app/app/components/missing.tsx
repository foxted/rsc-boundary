import { useEffect } from "react";

export function MissingStart() {
  useEffect(() => {
    console.log("client");
  }, []);
  return <p>missing</p>;
}
