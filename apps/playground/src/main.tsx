import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";

// The hosted rehearsal must work without contacting a font service.
if (import.meta.env.MODE !== "practice") void import("./fonts.css");

const root = document.getElementById("root");

if (root === null) {
  throw new Error("Parlor playground root is missing.");
}

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
