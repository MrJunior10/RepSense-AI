import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { guardSession, privateReview } from "./access";
import "@fontsource/anton/latin-400.css";
import "./styles.css";
import App from "./App";
import "./premium.css";
import "./cinema.css";
import "./signature.css";
import "./density.css";

const root = document.getElementById("root");
if (!root) throw new Error("Missing app container.");
guardSession();
createRoot(root).render(
  <StrictMode>
    {privateReview && (
      <form method="post" action="/logout" className="review-exit">
        <button type="submit">End live review</button>
      </form>
    )}
    <App home="Welcome" />
  </StrictMode>,
);
