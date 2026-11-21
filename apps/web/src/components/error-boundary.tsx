import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button, ErrorState } from "@renote/ui";

interface State {
  error: Error | null;
}

export class AppErrorBoundary extends Component<{ children: ReactNode }, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Renote UI error", error.name, info.componentStack);
  }

  override render() {
    if (!this.state.error) return this.props.children;
    return (
      <main className="mx-auto max-w-xl p-8">
        <ErrorState title="Renote hit a problem" message="The page failed to render. Your notes were not changed by this screen error." />
        <Button className="mt-4" type="button" onClick={() => this.setState({ error: null })}>
          Try this view again
        </Button>
      </main>
    );
  }
}
