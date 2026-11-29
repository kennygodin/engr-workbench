import { useNavigate } from "react-router";
import { toast } from "sonner";
import type { Run } from "@/lib/types";

/** After a generation run is queued, say so and open its live log. */
export function useGenerationRedirect() {
  const navigate = useNavigate();
  return (kind: "requirements" | "documentation", run: Run) => {
    toast.success(
      kind === "requirements"
        ? "Generation queued — watch the live log"
        : "Documentation generation queued",
    );
    navigate(`/runs/${run.id}`);
  };
}
