import { QueryClientProvider } from "@tanstack/react-query";
import { ToastProvider, TooltipProvider } from "@renote/ui";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router-dom";
import "@renote/ui/styles.css";
import "./styles.css";
import { router } from "./app/router";
import { AppErrorBoundary } from "./components/error-boundary";
import { createQueryClient } from "./lib/api/query-client";
import { mocksEnabled } from "./lib/config";
import { installMockControls } from "./lib/mocks/handler";
import { SessionProvider } from "./lib/session";
import { ThemeProvider } from "./lib/theme";

if (mocksEnabled) installMockControls();

const queryClient = createQueryClient();
const root = document.getElementById("root");
if (!root) throw new Error("Missing application root.");

createRoot(root).render(
  <StrictMode>
    <AppErrorBoundary>
      <ThemeProvider>
        <QueryClientProvider client={queryClient}>
          <TooltipProvider>
            <ToastProvider>
              <SessionProvider>
                <RouterProvider router={router} />
              </SessionProvider>
            </ToastProvider>
          </TooltipProvider>
        </QueryClientProvider>
      </ThemeProvider>
    </AppErrorBoundary>
  </StrictMode>,
);
