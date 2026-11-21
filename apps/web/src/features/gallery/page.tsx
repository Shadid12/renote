import { Avatar, Badge, Button, Checkbox, ConflictNotice, EmptyState, ErrorState, Input, Skeleton } from "@renote/ui";

export function ComponentGallery() {
  return (
    <main className="mx-auto max-w-3xl space-y-6 p-8">
      <h1 className="font-serif text-4xl">Component gallery</h1>
      <p className="text-sm text-ink-muted">Development-only inspection for overflow, contrast, and pending states.</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary">Primary action</Button>
        <Button pending>Saving</Button>
        <Button variant="danger">Destructive</Button>
        <Badge>Viewer</Badge>
        <Avatar name="Ada Lovelace" />
      </div>
      <Input aria-label="Long value" defaultValue="A very long label that should stay inside the control without widening the page" />
      <Checkbox aria-label="Example checkbox" />
      <Skeleton className="h-8 w-48" />
      <EmptyState title="Nothing here" description="Empty states explain the next useful action." />
      <ErrorState message="Dependencies can fail without losing typed input." />
      <ConflictNotice message="A newer revision exists." />
    </main>
  );
}
