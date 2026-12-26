import { CloudOffIcon, RotateCwIcon } from "lucide-react";
import EmptyState from "@/components/EmptyState";
import { Button } from "@/components/ui/button";

type Props = { title: string; children: string; action: string; onAction: () => void };

/** What takes the place of a page, or of the whole app, that couldn't be loaded: why, and a way to try again. */
export default function Problem({ title, children, action, onAction }: Props) {
  return (
    <div role="alert" className="flex min-h-[60dvh] flex-1 p-4">
      <EmptyState
        icon={CloudOffIcon}
        title={title}
        action={
          <Button onClick={onAction}>
            <RotateCwIcon />
            {action}
          </Button>
        }
      >
        {children}
      </EmptyState>
    </div>
  );
}

/** For a route's `errorElement`: a page whose script is gone after an update, or that failed while being drawn. */
export const PageFailed = () => (
  <Problem title="This page couldn't be loaded" action="Reload" onAction={() => window.location.reload()}>
    The connection may have been lost, or Birdography was updated since you opened it.
  </Problem>
);
