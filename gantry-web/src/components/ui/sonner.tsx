import { Toaster as Sonner, type ToasterProps } from "sonner";
import { useThemeMode } from "@/theme/theme-mode";

function Toaster(props: ToasterProps) {
  const { mode } = useThemeMode();
  return (
    <Sonner
      theme={mode}
      className="toaster group"
      toastOptions={{ classNames: { toast: "rounded-none! text-xs" } }}
      {...props}
    />
  );
}

export { Toaster };
