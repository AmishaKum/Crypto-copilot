import { Component } from "react";

/** Shows a friendly message instead of a blank screen if a page crashes. Resets when the route changes. */
export default class ErrorBoundary extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidCatch(error, info) {
    console.error("[ui] page crashed:", error, info?.componentStack);
  }
  componentDidUpdate(prev) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="card mx-auto my-10 max-w-lg text-center">
        <p className="font-display text-xl font-bold">Something went wrong on this page</p>
        <p className="mt-2 text-sm text-muted">The rest of Crypto Copilot still works. Reload the page, or open another section from the menu.</p>
        <p className="num mt-3 break-words text-xs text-muted">{String(this.state.error?.message || this.state.error)}</p>
        <button onClick={() => window.location.reload()} className="mt-5 rounded-xl bg-btc px-4 py-2 text-sm font-semibold text-navy-950 hover:bg-btc-soft">Reload page</button>
      </div>
    );
  }
}
