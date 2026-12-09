export function RouteLoading({label = 'ページを読み込んでいます…'}: {label?: string}) {
  return (
    <main style={{display: 'grid', placeItems: 'center', minHeight: '60vh', padding: '24px', color: '#153b78', fontFamily: 'system-ui, sans-serif'}}>
      <div role="status" aria-live="polite" style={{textAlign: 'center', fontSize: '14px', fontWeight: 700}}>
        {label}
      </div>
    </main>
  );
}
