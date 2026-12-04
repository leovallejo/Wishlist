import { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { Routes, Route, Navigate, Link, useLocation, useNavigate } from 'react-router-dom';
import { supabase } from './lib/supabase';
import AuthPage from './pages/AuthPage';
import JoinPage from './pages/JoinPage';
import ParticipantsPage from './pages/ParticipantsPage';
import DrawPage from './pages/DrawPage';
import GiftStatusPage from './pages/GiftStatusPage';

function UpdateBadge({ count, section }) {
  if (!count) return null;
  return (
    <span aria-label={`${count} new ${section} update${count === 1 ? '' : 's'}`} data-count={count} className="nav-update-badge ml-1 inline-flex items-center gap-1 rounded-full border border-amber-300/60 bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-950">
      <span aria-hidden="true" className="nav-update-badge__icon">🔔</span><span className="nav-update-badge__label">{count > 1 ? count : 'Update'}</span>
    </span>
  );
}

const LIGHT_PALETTES = {
  classic: ['#ff4a4a', '#ffb347', '#5be37d', '#5ab0ff', '#ff7ad9'],
  warm: ['#ffd89a', '#ffc46b', '#ffe7bd'],
  icy: ['#bfe8ff', '#7cc6ff', '#e6f6ff', '#a5b4ff'],
};

const hexToRgb = (hex) => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];

function createHangingLightStrands() {
  const width = 1200;
  const height = 104;
  let seed = 11;
  let nextBulb = 0;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  return [-height * 0.03, height * 0.17].map((base, strandIndex) => {
    const span = Math.max(170, width / Math.max(3, Math.round(width / 230)));
    const gap = Math.max(40, Math.min(58, width / 16));
    const anchors = [];
    let x = -10 - (strandIndex % 2) * span * 0.55;
    while (x < width + span) {
      anchors.push({ x, y: base + (random() - 0.5) * height * 0.07 });
      x += span * (0.85 + random() * 0.3);
    }

    let path = `M ${anchors[0].x} ${anchors[0].y}`;
    const bulbs = [];
    for (let segment = 0; segment < anchors.length - 1; segment += 1) {
      const a = anchors[segment];
      const b = anchors[segment + 1];
      const sag = height * (0.12 + random() * 0.09);
      const control = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 + sag * 2 };
      path += ` Q ${control.x} ${control.y} ${b.x} ${b.y}`;
      const count = Math.max(2, Math.round(((b.x - a.x) + sag * 1.4) / gap));

      for (let point = 1; point <= count; point += 1) {
        const t = point / (count + 1);
        const inverse = 1 - t;
        const bx = inverse * inverse * a.x + 2 * inverse * t * control.x + t * t * b.x;
        const by = inverse * inverse * a.y + 2 * inverse * t * control.y + t * t * b.y;
        const dx = 2 * inverse * (control.x - a.x) + 2 * t * (b.x - control.x);
        const dy = 2 * inverse * (control.y - a.y) + 2 * t * (b.y - control.y);
        bulbs.push({ x: bx, y: by, angle: Math.atan2(dy, dx) * 180 / Math.PI, index: nextBulb, phase: random() * 6.28 });
        nextBulb += 1;
      }
    }
    return { path, bulbs };
  });
}

function lightLevel(bulb, time, state) {
  if (!state.on || bulb.off) return 0.07;
  const speed = state.speed / 5;
  switch (state.mode) {
    case 'twinkle': return 0.55 + 0.45 * Math.sin(time * 1.8 * speed + bulb.phase * 3);
    case 'chase': return ((Math.floor(time * 4 * speed) - bulb.index) % 6 + 6) % 6 < 2 ? 1 : 0.14;
    case 'fade': return 0.5 + 0.5 * Math.sin(time * 1.2 * speed - bulb.index * 0.35);
    default: return 1;
  }
}

function HolidayLights() {
  const strands = useMemo(createHangingLightStrands, []);
  const [mode, setMode] = useState('twinkle');
  const [palette, setPalette] = useState('classic');
  const [offBulbs, setOffBulbs] = useState(() => new Set());
  const lightNodes = useRef({});
  const colorState = useRef({});
  const modes = ['twinkle', 'chase', 'fade'];
  const paletteNames = Object.keys(LIGHT_PALETTES);

  useEffect(() => {
    const modeTimer = window.setInterval(() => {
      setMode((current) => {
        const choices = modes.filter((candidate) => candidate !== current);
        return choices[Math.floor(Math.random() * choices.length)];
      });
    }, 3000);
    const paletteTimer = window.setInterval(() => {
      setPalette((current) => {
        const choices = paletteNames.filter((candidate) => candidate !== current);
        return choices[Math.floor(Math.random() * choices.length)];
      });
    }, 5000);
    return () => {
      window.clearInterval(modeTimer);
      window.clearInterval(paletteTimer);
    };
  }, []);

  useEffect(() => {
    let frameId;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const paletteColors = LIGHT_PALETTES[palette];
    const frame = (milliseconds) => {
      const time = milliseconds / 1000;
      strands.forEach((strand) => strand.bulbs.forEach((bulb) => {
        const nodes = lightNodes.current[bulb.index];
        if (!nodes?.halo || !nodes.body || !nodes.shine) return;
        const currentBulb = { ...bulb, off: offBulbs.has(bulb.index) };
        const level = Math.max(0.07, Math.min(1, lightLevel(currentBulb, time, { on: true, mode, speed: 5 })));
        // Inline styles win over the stylesheet, so the patterns are actually visible.
        nodes.halo.style.opacity = (level * 0.85).toFixed(3);
        nodes.body.style.fillOpacity = (0.25 + 0.75 * level).toFixed(3);
        nodes.shine.style.fillOpacity = (0.1 + 0.5 * level).toFixed(3);
        if (nodes.group) {
          // Ease each bulb toward its palette color, exactly like the reference HTML.
          const target = hexToRgb(paletteColors[bulb.index % paletteColors.length]);
          let color = colorState.current[bulb.index];
          if (!color) {
            color = { cur: target.slice() };
            colorState.current[bulb.index] = color;
          }
          for (let channel = 0; channel < 3; channel += 1) {
            color.cur[channel] += (target[channel] - color.cur[channel]) * 0.04;
          }
          nodes.group.style.setProperty(
            '--bulb-color',
            `rgb(${Math.round(color.cur[0])}, ${Math.round(color.cur[1])}, ${Math.round(color.cur[2])})`,
          );
          if (!reducedMotion.matches) {
            const angle = bulb.angle * 0.4 + Math.sin(time * 0.8 + bulb.phase) * 3;
            nodes.group.setAttribute('transform', `translate(${bulb.x} ${bulb.y}) rotate(${angle.toFixed(2)})`);
          }
        }
      }));
      frameId = window.requestAnimationFrame(frame);
    };
    frameId = window.requestAnimationFrame(frame);
    return () => window.cancelAnimationFrame(frameId);
  }, [strands, mode, offBulbs, palette]);
  const toggleBulb = (index) => setOffBulbs((current) => {
    const next = new Set(current);
    if (next.has(index)) next.delete(index);
    else next.add(index);
    return next;
  });

  return (
    <div className="holiday-lights">
      <svg className="holiday-light-wire" viewBox="0 0 1200 104" preserveAspectRatio="none" role="img" aria-label="Two strings of colorful hanging Christmas lights">
        <defs>
          <filter id="hanging-bulb-glow" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="7" /></filter>
        </defs>
        {strands.map((strand, strandIndex) => (
          <g key={strandIndex}>
            <path d={strand.path} className="holiday-wire-path" />
            {strand.bulbs.map((bulb) => {
              const off = offBulbs.has(bulb.index);
              const initialColor = LIGHT_PALETTES.classic[bulb.index % LIGHT_PALETTES.classic.length];
              return (
                <g
                  key={bulb.index}
                  transform={`translate(${bulb.x} ${bulb.y}) rotate(${bulb.angle * 0.4})`}
                  ref={(node) => { if (node) lightNodes.current[bulb.index] = { ...lightNodes.current[bulb.index], group: node }; }}
                  className={`hanging-bulb hanging-bulb--${mode}${off ? ' is-off' : ''}`}
                  style={{ '--bulb-color': initialColor }}
                  role="button"
                  tabIndex="0"
                  aria-label={`Bulb ${bulb.index + 1}, ${off ? 'off' : 'on'}, toggle`}
                  aria-pressed={!off}
                  onClick={() => toggleBulb(bulb.index)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      toggleBulb(bulb.index);
                    }
                  }}
                >
                  <line x1="0" y1="0" x2="0" y2="9" className="holiday-bulb-drop" />
                  <rect x="-4" y="8" width="8" height="8" rx="1.5" className="holiday-bulb-socket" />
                  <circle cx="0" cy="28" r="16" ref={(node) => { if (node) lightNodes.current[bulb.index] = { ...lightNodes.current[bulb.index], halo: node }; }} className="holiday-bulb-halo" filter="url(#hanging-bulb-glow)" />
                  <path d="M -6 16 Q -10 30 0 40 Q 10 30 6 16 Z" ref={(node) => { if (node) lightNodes.current[bulb.index] = { ...lightNodes.current[bulb.index], body: node }; }} className="holiday-bulb-body" />
                  <ellipse cx="-2.5" cy="25" rx="1.6" ry="4" ref={(node) => { if (node) lightNodes.current[bulb.index] = { ...lightNodes.current[bulb.index], shine: node }; }} className="holiday-bulb-shine" />
                </g>
              );
            })}
          </g>
        ))}
      </svg>
    </div>
  );
}
export default function App() {
  const [session, setSession] = useState(null);
  const [currentAccount, setCurrentAccount] = useState(null);
  const [unreadUpdates, setUnreadUpdates] = useState({});
  const [loading, setLoading] = useState(true);
  const [globalDrawLocked, setGlobalDrawLocked] = useState(false);
  const [passwordRecovery, setPasswordRecovery] = useState(false);
  const [editingDisplayName, setEditingDisplayName] = useState(false);
  const [displayNameDraft, setDisplayNameDraft] = useState('');
  const [displayNameError, setDisplayNameError] = useState('');
  const [savingDisplayName, setSavingDisplayName] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const notificationSections = [
    { section: 'home', title: 'Home', to: '/join' },
    { section: 'participants', title: 'Participants', to: '/participants' },
    { section: 'draw', title: 'Draw', to: '/draw' },
    { section: 'gift_status', title: 'My Gift Status', to: '/gift-status' },
  ];
  const notificationItems = [
    ...(globalDrawLocked
      ? [{ id: 'draw-locked', section: 'draw', to: '/draw', label: 'Draw locked — an announcement is coming soon.' }]
      : []),
    ...notificationSections
      .filter(({ section }) => Number(unreadUpdates[section]) > 0)
      .map(({ section, title, to }) => {
        const count = Number(unreadUpdates[section]);
        return {
          id: `activity-${section}`,
          section,
          to,
          label: `${title}: ${count} new update${count === 1 ? '' : 's'}`,
        };
      }),
  ];

  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [location.pathname]);

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    navigate('/auth', { replace: true });
  };
  const refreshUnreadUpdates = async () => {
    const { data, error } = await supabase.rpc('get_my_activity_unread_counts');
    if (!error && data && typeof data === 'object') setUnreadUpdates(data);
  };
  const markActivityRead = async (section) => {
    setUnreadUpdates((updates) => ({ ...updates, [section]: 0 }));
    const { error } = await supabase.rpc('mark_my_activity_read', { p_section: section });
    if (!error) refreshUnreadUpdates();
  };
  const openDisplayNameEditor = () => {
    setDisplayNameDraft(currentAccount?.displayName || '');
    setDisplayNameError('');
    setEditingDisplayName(true);
  };

  const saveDisplayName = async (event) => {
    event.preventDefault();
    const displayName = displayNameDraft.trim();
    if (!displayName || displayName.length > 40) {
      setDisplayNameError('Enter a display name between 1 and 40 characters.');
      return;
    }

    setSavingDisplayName(true);
    setDisplayNameError('');
    const { data, error } = await supabase.rpc('update_my_display_name', {
      p_display_name: displayName,
    });
    setSavingDisplayName(false);

    if (error) {
      setDisplayNameError(error.message || 'Could not update your display name.');
      return;
    }

    setCurrentAccount((account) => ({ ...account, displayName: data || displayName }));
    setEditingDisplayName(false);
  };

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      setSession(session);
      if (event === 'PASSWORD_RECOVERY') setPasswordRecovery(true);
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session?.user?.id) {
      setGlobalDrawLocked(false);
      setUnreadUpdates({});
      return;
    }

    let cancelled = false;
    const refreshDrawLock = async () => {
      const { data, error } = await supabase
        .from('draw_state')
        .select('locked')
        .eq('id', 1)
        .maybeSingle();
      if (!cancelled) setGlobalDrawLocked(!error && Boolean(data?.locked));
    };

    refreshDrawLock();
    const intervalId = window.setInterval(refreshDrawLock, 10000);
    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [session?.user?.id]);

  useEffect(() => {
    if (!session?.user?.id) return undefined;
    refreshUnreadUpdates();
    const intervalId = window.setInterval(refreshUnreadUpdates, 10000);
    return () => window.clearInterval(intervalId);
  }, [session?.user?.id]);

  useEffect(() => {
    const sectionByPath = {
      '/join': 'home',
      '/participants': 'participants',
      '/draw': 'draw',
      '/gift-status': 'gift_status',
    };
    const section = sectionByPath[location.pathname];
    if (session?.user?.id && section) markActivityRead(section);
  }, [location.pathname, session?.user?.id]);
  useEffect(() => {
    const user = session?.user;
    if (!user) {
      setCurrentAccount(null);
      return;
    }

    let cancelled = false;
    const loadCurrentAccount = async () => {
      const { data: profile } = await supabase
        .from('profiles')
        .select('display_name')
        .eq('id', user.id)
        .maybeSingle();

      const profileName = profile?.display_name?.trim();
      const metadataName = user.user_metadata?.display_name?.trim();
      const displayName = profileName && !profileName.includes('@')
        ? profileName
        : metadataName || profileName?.split('@')[0] || 'Account';

      if (!cancelled) {
        setCurrentAccount({ displayName, email: user.email || '' });
      }
    };

    loadCurrentAccount();
    return () => { cancelled = true; };
  }, [session?.user?.id, session?.user?.email, session?.user?.user_metadata?.display_name]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-festive-dark">
        <div className="text-center">
          <div className="w-8 h-8 border-4 border-festive-green border-t-transparent rounded-full animate-spin mb-4"></div>
          <p className="text-white/60">Loading...</p>
        </div>
      </div>
    );
  }

  return (
    <>
      {session && location.pathname !== '/auth' && (
        <header className="app-header sticky top-0 z-40 border-b border-white/10 bg-festive-dark px-4 py-3 shadow-lg">


          <nav className="app-nav mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3" aria-label="Main navigation">
            <div className="app-nav__links flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => window.history.length > 1 ? navigate(-1) : navigate('/join')} className="rounded-lg border border-white/10 px-3 py-2 text-sm text-white/70 hover:bg-white/5 hover:text-white">
                ← Back
              </button>
              <Link to="/join" onClick={() => markActivityRead('home')} aria-current={location.pathname === '/join' ? 'page' : undefined} className="rounded-lg px-3 py-2 text-sm font-medium text-white hover:bg-white/5">Home<UpdateBadge count={unreadUpdates.home} section="Home" /></Link>
              <Link to="/participants" onClick={() => markActivityRead('participants')} aria-current={location.pathname === '/participants' ? 'page' : undefined} className="rounded-lg px-3 py-2 text-sm font-medium text-white hover:bg-white/5">Participants<UpdateBadge count={unreadUpdates.participants} section="Participants" /></Link>
              <Link to="/draw" onClick={() => markActivityRead('draw')} aria-current={location.pathname === '/draw' ? 'page' : undefined} className="rounded-lg px-3 py-2 text-sm font-medium text-white hover:bg-white/5">Draw<UpdateBadge count={unreadUpdates.draw} section="Draw" /></Link>
              <Link to="/gift-status" onClick={() => markActivityRead('gift_status')} aria-current={location.pathname === '/gift-status' ? 'page' : undefined} className="rounded-lg px-3 py-2 text-sm font-medium text-white hover:bg-white/5">My Gift Status<UpdateBadge count={unreadUpdates.gift_status} section="My Gift Status" /></Link>
            </div>
            <div className="app-nav__account flex min-w-0 items-center gap-3">
              <div className="app-nav__identity min-w-0 text-right">
                <span className="block truncate text-sm font-semibold text-white">{currentAccount?.displayName || 'Account'}</span>
                <span className="block max-w-[220px] break-all text-xs text-white/60">{currentAccount?.email || session.user?.email}</span>
              </div>
              <button type="button" onClick={openDisplayNameEditor} className="shrink-0 rounded-lg border border-white/10 px-3 py-2 text-sm text-white/70 hover:bg-white/5 hover:text-white">Edit name</button>
              <button type="button" onClick={handleSignOut} className="shrink-0 px-3 py-2 text-sm text-white/60 hover:text-white">Sign out</button>
            </div>
          </nav>
          {notificationItems.length > 0 && (
            <div className="notification-ticker" role="status" aria-live="polite" aria-label="Notifications">
              <span className="notification-ticker__bell" aria-hidden="true">🔔</span>
              <div className="notification-ticker__viewport">
                <div className="notification-ticker__track" style={{ '--ticker-duration': `${Math.max(18, notificationItems.length * 8)}s` }}>
                  {notificationItems.map((item, index) => (
                    <Link key={item.id} to={item.to} onClick={() => markActivityRead(item.section)} className="notification-ticker__item">
                      {index > 0 && <span aria-hidden="true" className="notification-ticker__separator">•</span>}
                      {item.label}
                    </Link>
                  ))}
              
                </div>
              </div>
            </div>
          )}

        </header>
      )}
      <HolidayLights />
      {session && location.pathname !== '/auth' && (
        <div className="snowfall-layer" aria-hidden="true">
          {Array.from({ length: 24 }, (_, index) => (
            <span
              key={index}
              className="snowfall-flake"
              style={{
                left: `${(index * 37) % 100}%`,
                animationDelay: `${-((index * 1.7) % 28)}s`,
                animationDuration: `${24 + (index % 7) * 3}s`,
                fontSize: `${8 + (index % 4) * 3}px`,
              }}
            >
              ❄
            </span>
          ))}
        </div>
      )}
      {editingDisplayName && session && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-violet-950/60 px-4 py-6" onMouseDown={(event) => { if (event.target === event.currentTarget && !savingDisplayName) setEditingDisplayName(false); }}>
          <form role="dialog" aria-modal="true" aria-labelledby="display-name-title" onSubmit={saveDisplayName} className="w-full max-w-md rounded-2xl border border-violet-200 bg-violet-50 p-6 shadow-2xl">
            <h2 id="display-name-title" className="mb-2 text-xl font-bold text-violet-950">Change display name</h2>
            <p className="mb-5 text-sm text-violet-800">Others will see this name.</p>
            <label htmlFor="display-name-input" className="mb-2 block text-sm font-semibold text-violet-950">Display name</label>
            <input id="display-name-input" type="text" value={displayNameDraft} onChange={(event) => setDisplayNameDraft(event.target.value)} maxLength={40} autoFocus className="w-full rounded-lg border-2 border-violet-300 bg-white px-3 py-3 text-base font-semibold text-violet-950 caret-violet-900 outline-none placeholder:text-violet-400 focus:border-violet-500 focus:ring-2 focus:ring-violet-200 selection:bg-violet-200 selection:text-violet-950" />
            {displayNameError && <p role="alert" className="mt-2 text-sm font-medium text-rose-700">{displayNameError}</p>}
            <div className="mt-6 flex justify-end gap-3">
              <button type="button" onClick={() => setEditingDisplayName(false)} disabled={savingDisplayName} className="rounded-lg border border-violet-200 px-4 py-2 text-sm font-medium text-violet-800 hover:bg-violet-100 disabled:opacity-50">Cancel</button>
              <button type="submit" disabled={savingDisplayName} className="rounded-lg bg-violet-700 px-4 py-2 text-sm font-bold hover:bg-violet-600 disabled:opacity-50" style={{ color: '#ffffff' }}>{savingDisplayName ? 'Saving…' : 'Save name'}</button>
            </div>
          </form>
        </div>
      )}
      <Routes>
      <Route path="/" element={session ? <Navigate to="/join" replace /> : <Navigate to="/auth" replace />} />
      <Route path="/auth" element={<AuthPage isPasswordRecovery={passwordRecovery} onRecoveryComplete={() => setPasswordRecovery(false)} />} />
      <Route
        path="/join"
        element={
          session ? (
            <JoinPage />
          ) : (
            <Navigate to="/auth" replace state={{ from: location }} />
          )
        }
      />
      <Route
        path="/participants"
        element={
          session ? (
            <ParticipantsPage />
          ) : (
            <Navigate to="/auth" replace state={{ from: location }} />
          )
        }
      />
      <Route
        path="/gift-status"
        element={
          session ? (
            <GiftStatusPage />
          ) : (
            <Navigate to="/auth" replace state={{ from: location }} />
          )
        }
      />
      <Route
        path="/draw"
        element={
          session ? (
            <DrawPage />
          ) : (
            <Navigate to="/auth" replace state={{ from: location }} />
          )
        }
      />
      </Routes>
    </>
  );
}

