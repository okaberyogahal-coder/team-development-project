export type RouteLoadingVariant =
  | 'default'
  | 'account'
  | 'materials'
  | 'material-detail'
  | 'friends'
  | 'avatar'
  | 'navi'
  | 'plaza'
  | 'form'
  | 'auth';

function HeaderSkeleton() {
  return (
    <div className="sk-header" aria-hidden="true">
      <span className="sk-bone is-pill" style={{width: 124, height: 30}} />
      <span className="sk-bone is-pill" style={{width: 168, height: 14}} />
      <span className="sk-header-spacer" />
      <div className="sk-header-actions">
        <span className="sk-bone is-pill" style={{width: 92, height: 34}} />
        <span className="sk-bone is-pill" style={{width: 108, height: 34}} />
      </div>
    </div>
  );
}

function AccountSkeleton() {
  return (
    <div className="sk-body" aria-hidden="true">
      <div className="sk-row-between">
        <div className="sk-col" style={{gap: 8}}>
          <div className="sk-row">
            <span className="sk-bone is-pill is-accent" style={{width: 82, height: 22}} />
            <span className="sk-bone is-pill" style={{width: 170, height: 20}} />
          </div>
          <span className="sk-bone" style={{width: 240, height: 30}} />
        </div>
        <div className="sk-row">
          <span className="sk-bone" style={{width: 112, height: 42}} />
          <span className="sk-bone" style={{width: 96, height: 42}} />
          <span className="sk-bone is-accent" style={{width: 118, height: 42}} />
        </div>
      </div>

      <div className="sk-card" style={{padding: '10px 14px'}}>
        <div className="sk-row">
          <span className="sk-bone is-pill" style={{width: 84, height: 22}} />
          <span className="sk-bone is-pill" style={{width: 108, height: 28}} />
          <span className="sk-bone is-pill" style={{width: 96, height: 28}} />
          <span className="sk-bone is-pill" style={{width: 132, height: 28}} />
          <span className="sk-header-spacer" />
          <span className="sk-bone is-pill is-accent" style={{width: 148, height: 28}} />
        </div>
      </div>

      <div className="sk-account-grid">
        <div className="sk-avatar-card">
          <div className="sk-row-between">
            <span className="sk-bone is-pill" style={{width: 78, height: 14}} />
            <span className="sk-bone is-circle" style={{width: 10, height: 10}} />
          </div>
          <div className="sk-avatar-stage-box">
            <span className="sk-bone sk-silhouette-head" />
            <span className="sk-bone sk-silhouette-body" />
            <span className="sk-bone sk-silhouette-pedestal" />
          </div>
          <div className="sk-row-between">
            <span className="sk-bone" style={{width: 92, height: 24}} />
            <span className="sk-bone is-pill" style={{width: 64, height: 22}} />
          </div>
          <span className="sk-bone is-accent" style={{width: '100%', height: 40}} />
        </div>

        <div className="sk-profile-stack">
          <div className="sk-card">
            <div className="sk-row">
              <span className="sk-bone is-circle" style={{width: 28, height: 28}} />
              <span className="sk-bone" style={{width: 116, height: 20}} />
            </div>
            <div className="sk-profile-cols">
              <div className="sk-col"><span className="sk-bone" style={{width: 80, height: 12}} /><span className="sk-bone" style={{width: 140, height: 18}} /></div>
              <div className="sk-col"><span className="sk-bone" style={{width: 56, height: 12}} /><span className="sk-bone" style={{width: 72, height: 18}} /></div>
              <div className="sk-col"><span className="sk-bone" style={{width: 72, height: 12}} /><span className="sk-bone" style={{width: 84, height: 18}} /></div>
            </div>
          </div>

          <div className="sk-card">
            <div className="sk-row">
              <span className="sk-bone is-circle" style={{width: 28, height: 28}} />
              <span className="sk-bone" style={{width: 164, height: 20}} />
            </div>
            <div className="sk-profile-cols">
              {[0, 1, 2].map(col => (
                <div key={col} className="sk-col">
                  <span className="sk-bone" style={{width: 92, height: 12}} />
                  <div className="sk-chips">
                    <span className="sk-bone is-pill" style={{width: 64, height: 28}} />
                    <span className="sk-bone is-pill" style={{width: 82, height: 28}} />
                    <span className="sk-bone is-pill" style={{width: 70, height: 28}} />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="sk-card">
            <div className="sk-row">
              <span className="sk-bone is-circle" style={{width: 28, height: 28}} />
              <span className="sk-bone" style={{width: 180, height: 20}} />
            </div>
            <div className="sk-row">
              <span className="sk-bone" style={{width: '45%', height: 18}} />
              <span className="sk-bone" style={{width: '45%', height: 18}} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function MaterialsSkeleton() {
  return (
    <div className="sk-body" aria-hidden="true">
      <div className="sk-row-between">
        <div className="sk-col" style={{gap: 8}}>
          <span className="sk-bone is-pill" style={{width: 112, height: 14}} />
          <span className="sk-bone" style={{width: 196, height: 32}} />
          <span className="sk-bone" style={{width: 'min(420px, 86%)', height: 16}} />
        </div>
        <span className="sk-bone is-accent" style={{width: 148, height: 42}} />
      </div>
      <div className="sk-chips">
        {[72, 76, 114, 72, 92].map((w, idx) => (
          <span key={idx} className="sk-bone is-pill" style={{width: w, height: 36}} />
        ))}
      </div>
      <div className="sk-materials-grid">
        {[0, 1, 2, 3, 4, 5].map(idx => (
          <div key={idx} className="sk-material-card">
            <div className="sk-material-cover">
              <span className="sk-bone is-pill" style={{width: 84, height: 20}} />
              <span className="sk-bone is-pill" style={{width: 58, height: 22}} />
            </div>
            <div className="sk-material-body">
              <span className="sk-bone" style={{width: '86%', height: 22}} />
              <span className="sk-bone" style={{width: '100%', height: 14}} />
              <span className="sk-bone" style={{width: '74%', height: 14}} />
              <div className="sk-row-between" style={{marginTop: 8}}>
                <span className="sk-bone is-pill" style={{width: 88, height: 16}} />
                <span className="sk-bone is-pill" style={{width: 64, height: 16}} />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function MaterialDetailSkeleton() {
  return (
    <div className="sk-body" aria-hidden="true">
      <div className="sk-detail-wrap">
        <span className="sk-bone is-pill" style={{width: 136, height: 18}} />
        <div className="sk-card">
          <div className="sk-chips">
            <span className="sk-bone is-pill" style={{width: 78, height: 24}} />
            <span className="sk-bone is-pill" style={{width: 68, height: 24}} />
          </div>
          <span className="sk-bone" style={{width: '76%', height: 32}} />
          <span className="sk-bone" style={{width: '94%', height: 16}} />
          <span className="sk-bone sk-media-stage" />
        </div>
        <div className="sk-card">
          <span className="sk-bone" style={{width: 164, height: 22}} />
          <span className="sk-bone" style={{width: '100%', height: 15}} />
          <span className="sk-bone" style={{width: '92%', height: 15}} />
          <span className="sk-bone" style={{width: '68%', height: 15}} />
        </div>
      </div>
    </div>
  );
}

function FriendsSkeleton() {
  return (
    <div className="sk-body" aria-hidden="true">
      <div className="sk-col" style={{gap: 8}}>
        <span className="sk-bone is-pill" style={{width: 96, height: 16}} />
        <span className="sk-bone" style={{width: 220, height: 32}} />
      </div>
      <div className="sk-card">
        <div className="sk-row">
          <span className="sk-bone" style={{flex: 1, height: 44}} />
          <span className="sk-bone is-accent" style={{width: 108, height: 44}} />
        </div>
      </div>
      <div className="sk-friends-grid">
        {[0, 1, 2].map(col => (
          <div key={col} className="sk-card">
            <div className="sk-row">
              <span className="sk-bone is-circle" style={{width: 30, height: 30}} />
              <div className="sk-col" style={{gap: 6}}>
                <span className="sk-bone" style={{width: 120, height: 18}} />
                <span className="sk-bone" style={{width: 168, height: 12}} />
              </div>
            </div>
            <div className="sk-inline-list">
              {[0, 1].map(row => (
                <div key={row} className="sk-inline-person">
                  <span className="sk-bone is-circle" style={{width: 34, height: 34}} />
                  <span className="sk-bone" style={{flex: 1, height: 16}} />
                  <span className="sk-bone is-pill" style={{width: 60, height: 28}} />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function NaviSkeleton() {
  return (
    <div className="sk-body" aria-hidden="true">
      <div className="sk-row-between">
        <div className="sk-col" style={{gap: 8}}>
          <span className="sk-bone is-pill is-accent" style={{width: 94, height: 18}} />
          <span className="sk-bone" style={{width: 260, height: 32}} />
          <span className="sk-bone" style={{width: 'min(440px, 85%)', height: 16}} />
        </div>
      </div>
      <div className="sk-navi-grid">
        <div className="sk-card">
          <span className="sk-bone" style={{width: 132, height: 22}} />
          <span className="sk-bone" style={{width: '100%', height: 52}} />
          <span className="sk-bone" style={{width: '100%', height: 52}} />
          <span className="sk-bone" style={{width: '100%', height: 52}} />
          <span className="sk-bone is-accent" style={{width: '100%', height: 48, marginTop: 6}} />
        </div>
        <div className="sk-col" style={{gap: 16}}>
          <div className="sk-card" style={{minHeight: 196, justifyContent: 'center', alignItems: 'center'}}>
            <span className="sk-bone is-circle" style={{width: 64, height: 64}} />
            <span className="sk-bone is-pill" style={{width: 200, height: 14}} />
          </div>
          <div className="sk-card">
            <span className="sk-bone" style={{width: 210, height: 24}} />
            <span className="sk-bone" style={{width: '96%', height: 15}} />
            <span className="sk-bone" style={{width: '82%', height: 15}} />
          </div>
        </div>
      </div>
    </div>
  );
}

function AvatarStudioSkeleton() {
  return (
    <div className="sk-body" aria-hidden="true">
      <div className="sk-avatar-studio-grid">
        <div className="sk-avatar-card" style={{minHeight: 520}}>
          <div className="sk-avatar-stage-box">
            <span className="sk-bone sk-silhouette-head" style={{width: 72, height: 72}} />
            <span className="sk-bone sk-silhouette-body" style={{width: 128, height: 148}} />
            <span className="sk-bone sk-silhouette-pedestal" style={{width: 184, height: 22}} />
          </div>
          <span className="sk-bone is-pill" style={{width: 180, height: 14, alignSelf: 'center'}} />
        </div>
        <div className="sk-card">
          <span className="sk-bone" style={{width: 220, height: 28}} />
          <span className="sk-bone" style={{width: 280, height: 14}} />
          <div className="sk-chips">
            {[74, 74, 68, 68, 62].map((w, idx) => (
              <span key={idx} className="sk-bone is-pill" style={{width: w, height: 34}} />
            ))}
          </div>
          <div className="sk-parts-grid">
            {[0, 1, 2, 3, 4, 5].map(idx => (
              <div key={idx} className="sk-part-tile">
                <span className="sk-bone is-square" style={{width: '100%', flex: 1}} />
                <span className="sk-bone" style={{width: '72%', height: 14, marginTop: 8, alignSelf: 'center'}} />
              </div>
            ))}
          </div>
          <span className="sk-bone is-accent" style={{width: '100%', height: 48, marginTop: 'auto'}} />
        </div>
      </div>
    </div>
  );
}

function PlazaSkeleton() {
  return (
    <div className="sk-plaza-shell" aria-hidden="true">
      <div className="sk-plaza-toolbar">
        <span className="sk-bone is-pill" style={{width: 112, height: 28}} />
        <span className="sk-bone is-pill" style={{width: 138, height: 24}} />
        <span className="sk-header-spacer" />
        {[64, 64, 82, 86, 86].map((w, idx) => (
          <span key={idx} className={`sk-bone is-pill${idx === 4 ? ' is-accent' : ''}`} style={{width: w, height: 34}} />
        ))}
      </div>
      <div className="sk-plaza-stage">
        <div className="sk-plaza-status">
          <span className="sk-bone is-pill" style={{width: 96, height: 16}} />
          <span className="sk-bone is-pill" style={{width: 152, height: 14}} />
        </div>
        <div className="sk-plaza-sky">
          {[38, 38, 38, 38].map((w, idx) => (
            <span key={idx} className={`sk-bone is-pill${idx === 1 ? ' is-accent' : ''}`} style={{width: w, height: 26}} />
          ))}
        </div>
        <div className="sk-plaza-people">
          <span className="sk-bone is-pill" style={{width: 102, height: 18}} />
        </div>
        <div className="sk-plaza-center">
          <div className="sk-plaza-center-card">
            <span className="sk-bone is-pill is-accent" style={{width: 108, height: 20}} />
            <span className="sk-bone" style={{width: 186, height: 24}} />
            <span className="sk-bone is-pill" style={{width: '100%', height: 12}} />
            <span className="sk-bone" style={{width: '82%', height: 14}} />
          </div>
        </div>
        <div className="sk-plaza-tools">
          {[56, 62, 48].map((w, idx) => (
            <div key={idx} className="sk-plaza-tool-pill">
              <span className="sk-bone is-pill" style={{width: w, height: 14}} />
            </div>
          ))}
        </div>
        <div className="sk-plaza-dock">
          {[72, 72, 82, 82, 92, 72].map((w, idx) => (
            <span key={idx} className="sk-bone is-pill" style={{width: w, height: 28}} />
          ))}
        </div>
        <div className="sk-plaza-navi">
          <div className="sk-plaza-navi-orb">
            <span className="sk-bone is-circle" style={{width: 36, height: 36}} />
          </div>
          <div className="sk-plaza-navi-pill">
            <span className="sk-bone is-pill" style={{width: 46, height: 10}} />
          </div>
        </div>
      </div>
    </div>
  );
}

function FormSkeleton() {
  return (
    <div className="sk-body" aria-hidden="true">
      <div className="sk-detail-wrap" style={{maxWidth: 720}}>
        <div className="sk-card">
          <span className="sk-bone" style={{width: 200, height: 28}} />
          <span className="sk-bone" style={{width: '74%', height: 15}} />
          {[0, 1, 2].map(idx => (
            <div key={idx} className="sk-col" style={{gap: 6}}>
              <span className="sk-bone" style={{width: 112, height: 14}} />
              <span className="sk-bone" style={{width: '100%', height: 46}} />
            </div>
          ))}
          <div className="sk-row" style={{marginTop: 8}}>
            <span className="sk-bone" style={{width: 108, height: 44}} />
            <span className="sk-bone is-accent" style={{flex: 1, height: 44}} />
          </div>
        </div>
      </div>
    </div>
  );
}

function AuthSkeleton() {
  return (
    <div className="sk-body" aria-hidden="true">
      <div className="sk-auth-grid">
        <div className="sk-col" style={{gap: 16}}>
          <span className="sk-bone is-pill is-accent" style={{width: 168, height: 28}} />
          <span className="sk-bone" style={{width: '82%', height: 40}} />
          <span className="sk-bone" style={{width: '68%', height: 40}} />
          <span className="sk-bone is-square" style={{width: '100%', aspectRatio: '4 / 3', maxHeight: 280}} />
        </div>
        <div className="sk-card" style={{padding: '28px 32px', gap: 18}}>
          <span className="sk-bone is-pill is-accent" style={{width: 112, height: 28}} />
          <span className="sk-bone" style={{width: 210, height: 34}} />
          <span className="sk-bone" style={{width: '100%', height: 48}} />
          <span className="sk-bone" style={{width: '100%', height: 48}} />
          <span className="sk-bone is-accent" style={{width: '100%', height: 50}} />
          <span className="sk-bone" style={{width: '100%', height: 46}} />
        </div>
      </div>
    </div>
  );
}

export function RouteLoading({
  label = 'ページを読み込んでいます…',
  variant = 'default',
  embedded = false,
}: {
  label?: string;
  variant?: RouteLoadingVariant;
  embedded?: boolean;
}) {
  if (variant === 'plaza') {
    return (
      <div role="status" aria-live="polite" aria-busy="true">
        <span className="sr-only">{label}</span>
        <PlazaSkeleton />
      </div>
    );
  }

  const content = (() => {
    switch (variant) {
      case 'account':
        return <AccountSkeleton />;
      case 'materials':
        return <MaterialsSkeleton />;
      case 'material-detail':
        return <MaterialDetailSkeleton />;
      case 'friends':
        return <FriendsSkeleton />;
      case 'avatar':
        return <AvatarStudioSkeleton />;
      case 'navi':
        return <NaviSkeleton />;
      case 'form':
        return <FormSkeleton />;
      case 'auth':
        return <AuthSkeleton />;
      default:
        return <FormSkeleton />;
    }
  })();

  if (embedded) {
    return (
      <div className="sk-page is-embedded" role="status" aria-live="polite" aria-busy="true">
        <span className="sr-only">{label}</span>
        {content}
      </div>
    );
  }

  return (
    <main className="sk-page" role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">{label}</span>
      <HeaderSkeleton />
      {content}
    </main>
  );
}
