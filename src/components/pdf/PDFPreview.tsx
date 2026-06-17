import { useEffect, useState } from "react";
import {
  DndContext,
  closestCenter,
  PointerSensor,
  TouchSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  useSortable,
  sortableKeyboardCoordinates,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { X, GripVertical } from "lucide-react";
import { renderThumbnails } from "@/lib/pdf-utils";
import { Button } from "@/components/ui/button";

export interface PreviewPage {
  // unique id, e.g. `${originalPageNumber}-${nonce}`
  id: string;
  page: number; // 1-indexed original page number
  thumb: string;
}

interface Props {
  file: File;
  pages: PreviewPage[];
  setPages: (p: PreviewPage[]) => void;
  allowReorder?: boolean;
  allowDelete?: boolean;
}

export const PDFPreview = ({
  file,
  pages,
  setPages,
  allowReorder = true,
  allowDelete = true,
}: Props) => {
  const [loading, setLoading] = useState(true);
  const [progress, setProgress] = useState({ done: 0, total: 0 });

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    renderThumbnails(file, 140, (d, t) => {
      if (!cancelled) setProgress({ done: d, total: t });
    })
      .then((thumbs) => {
        if (cancelled) return;
        setPages(
          thumbs.map((thumb, i) => ({ id: `p-${i + 1}`, page: i + 1, thumb }))
        );
        setLoading(false);
      })
      .catch(() => setLoading(false));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const onDragEnd = (e: DragEndEvent) => {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const oldIdx = pages.findIndex((p) => p.id === active.id);
    const newIdx = pages.findIndex((p) => p.id === over.id);
    setPages(arrayMove(pages, oldIdx, newIdx));
  };

  if (loading) {
    return (
      <div className="rounded-xl border bg-card/60 p-6 text-sm text-muted-foreground">
        Generating page previews{progress.total ? ` (${progress.done}/${progress.total})` : "…"}
      </div>
    );
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={pages.map((p) => p.id)} strategy={rectSortingStrategy}>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
          {pages.map((p, idx) => (
            <SortableThumb
              key={p.id}
              page={p}
              index={idx}
              allowReorder={allowReorder}
              allowDelete={allowDelete}
              onDelete={() => setPages(pages.filter((x) => x.id !== p.id))}
            />
          ))}
        </div>
      </SortableContext>
    </DndContext>
  );
};

interface ThumbProps {
  page: PreviewPage;
  index: number;
  allowReorder: boolean;
  allowDelete: boolean;
  onDelete: () => void;
}

const SortableThumb = ({ page, index, allowReorder, allowDelete, onDelete }: ThumbProps) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: page.id,
    disabled: !allowReorder,
  });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 10 : undefined,
    opacity: isDragging ? 0.8 : 1,
  };
  return (
    <div
      ref={setNodeRef}
      style={style}
      className="group relative rounded-xl border bg-card overflow-hidden shadow-sm"
    >
      <div className="aspect-[3/4] bg-muted flex items-center justify-center">
        <img src={page.thumb} alt={`Page ${page.page}`} className="w-full h-full object-contain" />
      </div>
      <div className="flex items-center justify-between p-2 text-xs bg-card border-t">
        <span className="font-medium">
          #{index + 1} <span className="text-muted-foreground">· orig p.{page.page}</span>
        </span>
        <div className="flex items-center gap-1">
          {allowReorder && (
            <button
              type="button"
              {...attributes}
              {...listeners}
              style={{ touchAction: "none" }}
              className="p-1.5 -m-1 rounded text-muted-foreground hover:text-foreground cursor-grab active:cursor-grabbing touch-none"
              aria-label="Drag to reorder"
            >
              <GripVertical className="w-4 h-4" />
            </button>
          )}
          {allowDelete && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-6 w-6 text-muted-foreground hover:text-destructive"
              onClick={onDelete}
              aria-label="Delete page"
            >
              <X className="w-3.5 h-3.5" />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};
