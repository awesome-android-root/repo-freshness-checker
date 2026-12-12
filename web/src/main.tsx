import { render } from "preact";
import { App } from "./App.tsx";
import "./styles.css";

const container = document.getElementById("root");
if (!container) throw new Error("missing #root");

render(<App />, container);
