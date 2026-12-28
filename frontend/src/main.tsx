import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/anton/latin-400.css";
import "./styles.css";
import App from "./App";
import "./premium.css";
import "./cinema.css";

const root = document.getElementById("root");
if (!root) throw new Error("Missing app container.");
createRoot(root).render(
  <StrictMode>
    <App home="Welcome" />
  </StrictMode>,
);
