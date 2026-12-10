export function RouteLoading({label = 'ページを読み込んでいます…'}: {label?: string}) {
  return (
    <main className="route-loading">
      <div className="route-loading-card" role="status" aria-live="polite">
        <span className="route-loading-spinner" aria-hidden="true" />
        <p className="route-loading-label">{label}</p>
      </div>
    </main>
  );
}
