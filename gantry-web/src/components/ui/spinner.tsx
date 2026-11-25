import { RiLoaderLine } from "@remixicon/react";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

// CIS: props taken from the icon itself; the generated `ComponentProps<"svg">` doesn't fit Remixicon's types.
function Spinner({ className, ...props }: ComponentProps<typeof RiLoaderLine>) {
  return (
    <RiLoaderLine
      data-slot="spinner"
      role="status"
      aria-label="Loading"
      className={cn(
        "size-4 animate-spin motion-reduce:animate-none",
        className,
      )}
      {...props}
    />
  );
}

export { Spinner };
