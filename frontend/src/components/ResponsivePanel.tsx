import { XIcon } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import FullScreenSheet from "@/components/FullScreenSheet";
import { Button } from "@/components/ui/button";
import { useMediaQuery, WIDE } from "@/hooks/useMediaQuery";

type Props = {
  title: string;
  onClose: () => void;
  /** Buttons in the title bar (the map's "Zoom in"). */
  actions?: ReactNode;
  children: ReactNode;
};

/**
 * The non-modal panel beside the grid or the map on wide screens: the page behind stays usable, so this is a plain
 * region, not a dialog, closed by Escape.
 */
function SidePanel({ title, onClose, actions, children }: Props) {
  useEffect(() => {
    // An Escape that closed something over the panel, such as the full-screen map, comes here already handled.
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && !event.defaultPrevented && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <aside
      aria-label={title}
      className="sticky top-0 flex h-dvh w-[420px] shrink-0 flex-col border-l bg-card text-card-foreground"
    >
      <div className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
        <h2 className="flex-1 truncate font-semibold">{title}</h2>
        {actions}
        <Button variant="ghost" size="icon" aria-label="Close" onClick={onClose} className="text-muted-foreground">
          <XIcon className="size-5" />
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
    </aside>
  );
}

/**
 * Details beside the page on wide screens, a full-screen sheet on phones (plan 0007 §6). The side panel leaves the
 * page usable; the sheet is modal.
 */
export default function ResponsivePanel({ title, onClose, actions, children }: Props) {
  const wide = useMediaQuery(WIDE);
  if (wide) {
    return (
      <SidePanel title={title} onClose={onClose} actions={actions}>
        {children}
      </SidePanel>
    );
  }

  return (
    <FullScreenSheet title={title} onClose={onClose} actions={actions}>
      {children}
    </FullScreenSheet>
  );
}
