import React from "react";
import ReactDOM from "react-dom/client";
import { ClerkProvider } from "@clerk/react";
import { SpeedInsights } from "@vercel/speed-insights/react";
import App from "./App";
import "./styles.css";

const publishableKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string | undefined;
const root = document.getElementById("root");

if (!root) throw new Error("Missing root element.");

ReactDOM.createRoot(root).render(
  <React.StrictMode>
    {publishableKey ? (
      <ClerkProvider publishableKey={publishableKey}>
        <App />
        <SpeedInsights />
      </ClerkProvider>
    ) : (
      <>
        <App />
        <SpeedInsights />
      </>
    )}
  </React.StrictMode>,
);
