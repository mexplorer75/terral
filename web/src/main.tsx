import "@fontsource-variable/archivo/wdth.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Crash } from "./ui/Crash";
import { Shell } from "./ui/Shell";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("Falta #root en index.html");
createRoot(root).render(
  <StrictMode>
    <Crash>
      <Shell />
    </Crash>
  </StrictMode>,
);
