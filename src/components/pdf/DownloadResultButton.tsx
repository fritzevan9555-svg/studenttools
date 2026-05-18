import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { downloadBlob, formatBytes } from "@/lib/pdf-utils";

interface Props {
  blob: Blob;
  filename: string;
  label?: string;
}

export const DownloadResultButton = ({ blob, filename, label = "Download" }: Props) => {
  return (
    <Button
      type="button"
      size="lg"
      onClick={() => downloadBlob(blob, filename)}
      className="w-full sm:w-auto"
    >
      <Download className="w-4 h-4" />
      {label} <span className="opacity-70 ml-1">({formatBytes(blob.size)})</span>
    </Button>
  );
};
