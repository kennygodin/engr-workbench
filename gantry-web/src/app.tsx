import { createBrowserRouter, RouterProvider } from "react-router";
import { AppProviders } from "@/providers/app-providers";
import { appRoutes } from "@/routes/app-routes";

const router = createBrowserRouter(appRoutes);

export function App() {
  return (
    <AppProviders>
      <RouterProvider router={router} />
    </AppProviders>
  );
}
