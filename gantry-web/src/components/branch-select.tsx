import { OptionSelect, plainOptions } from "@/components/common/option-select";
import { Spinner } from "@/components/ui/spinner";

/** Branch picker. */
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
  const names = branches?.includes(value)
    ? branches
    : [value, ...(branches ?? [])];
  return (
    <OptionSelect
      id={id}
      value={value}
      options={plainOptions(names)}
      onChange={onChange}
      disabled={disabled}
      className="max-w-56 font-mono"
    />
  );
}
