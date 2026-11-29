"use client";

import { ConfirmDialog } from "@/components/ConfirmDialog";
import { formatLongDate } from "@/lib/dates";
import { formatLitres } from "@/lib/format";
import type { MilkRecord } from "@/types/animal";

interface MilkDuplicateDialogProps {
  existingRecord: MilkRecord | null;
  newLitres: number;
  busy?: boolean;
  onReplace: () => void;
  onCancel: () => void;
}

export function MilkDuplicateDialog({
  existingRecord,
  newLitres,
  busy,
  onReplace,
  onCancel,
}: MilkDuplicateDialogProps) {
  return (
    <ConfirmDialog
      open={Boolean(existingRecord)}
      title="Replace daily milk total?"
      description={
        existingRecord
          ? `${existingRecord.animalName ?? "This animal"} already has ${formatLitres(existingRecord.quantityLitres)} L recorded for ${formatLongDate(existingRecord.recordDate)}. Replacing will update that day's combined yield to ${formatLitres(newLitres)} L.`
          : ""
      }
      confirmLabel={`Update to ${formatLitres(newLitres)} L`}
      cancelLabel="Keep existing"
      busy={busy}
      onConfirm={onReplace}
      onCancel={onCancel}
    />
  );
}
