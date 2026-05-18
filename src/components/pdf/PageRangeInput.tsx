import { useEffect, useMemo } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { parsePageRanges, type RangeParseResult } from "@/lib/pdf-utils";

interface Props {
  value: string;
  onChange: (v: string) => void;
  totalPages?: number;
  onParsed?: (result: RangeParseResult) => void;
  label?: string;
  placeholder?: string;
  id?: string;
}

export const PageRangeInput = ({
  value,
  onChange,
  totalPages,
  onParsed,
  label = "Page range",
  placeholder = "e.g. 1-3, 5, 8-10",
  id = "page-range",
}: Props) => {
  const result = useMemo(() => parsePageRanges(value, totalPages), [value, totalPages]);

  useEffect(() => {
    onParsed?.(result);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, totalPages]);

  const showError = value.trim() !== "" && !!result.error;

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-invalid={showError}
      />
      <p
        className={`text-xs ${showError ? "text-destructive" : "text-muted-foreground"}`}
      >
        {showError
          ? result.error
          : totalPages
          ? `Example: 1-3, 5, 8-10 · this PDF has ${totalPages} page${totalPages === 1 ? "" : "s"}.`
          : "Example: 1-3, 5, 8-10"}
      </p>
    </div>
  );
};
