import { Spinner } from "@/components/ui/spinner";

/** Branch picker. One place to swap for the shadcn Select in the UI pass. */
export function BranchSelect({
  id,
  value,
  branches,
  loading,
  onChange,
  disabled,
}: {
  id?: string;
  value: string;
  branches: string[] | undefined;
  loading?: boolean;
  onChange: (branch: string) => void;
  disabled?: boolean;
}) {
  if (loading) return <Spinner />;
  const options = branches?.includes(value)
    ? branches
    : [value, ...(branches ?? [])];
  return (
    <select
      id={id}
      className="border-border bg-background h-8 max-w-56 border px-2 font-mono text-xs"
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
    >
      {options.map((name) => (
        <option key={name} value={name}>
          {name}
        </option>
      ))}
    </select>
  );
}
