import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { AuthProvider } from "@three-acts/sdk/auth/react";
import { App } from "./app";
import { resolveCmsBackend } from "./cms/resolve-backend";
import "./styles.css";

const root = createRoot(document.getElementById("root") as HTMLElement);

const cms = resolveCmsBackend();

root.render(
  <StrictMode>
    <AuthProvider client={cms.authClient}>
      <App cms={cms} />
    </AuthProvider>
  </StrictMode>
);
