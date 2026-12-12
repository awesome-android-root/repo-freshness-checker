import { render } from "preact";
import { App } from "./App.tsx";
import "./styles.css";

const container = document.getElementById("root");
if (!container) throw new Error("missing #root");

render(<App />, container);

// Offline support runs only in production builds, where the precache matches
// the code. Dev servers change files constantly and must not be cached.
if (import.meta.env.PROD && "serviceWorker" in navigator)
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`);
  });
