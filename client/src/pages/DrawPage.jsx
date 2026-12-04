import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import Confetti from '../components/Confetti';

export default function DrawPage() {
  const [drawStarted, setDrawStarted] = useState(false);
  const [globalDrawLocked, setGlobalDrawLocked] = useState(false);
  const [userLocked, setUserLocked] = useState(false);
  const [giftProgressStatus, setGiftProgressStatus] = useState('not_started');
  const [giftForMeStatus, setGiftForMeStatus] = useState('not_started');
  const [giftForMeBought, setGiftForMeBought] = useState(false);
  const [markingGiftBought, setMarkingGiftBought] = useState(false);
  const [cancellingGiftBought, setCancellingGiftBought] = useState(false);
  const [reveal, setReveal] = useState(null);
  const [showConfirm, setShowConfirm] = useState(false);
  const [revealing, setRevealing] = useState(false);
  const [locking, setLocking] = useState(false);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [confettiActive, setConfettiActive] = useState(false);
  const hasAssignedWishes = Boolean(reveal?.wishes?.wish1 || reveal?.wishes?.wish2 || reveal?.wishes?.wish3);
  const giftStatusLabels = {
    not_started: 'Not updated yet',
    shopee: 'Nasa Shopee pa',
    buying: 'Bumibili pa lang',
    purchased: 'Purchased',
  };

  useEffect(() => {
    loadStatus();
  }, []);

  useEffect(() => {
    if (!drawStarted) return undefined;

    const refreshGiftStatus = async () => {
      const { data, error: statusError } = await supabase.rpc('get_my_gift_status');
      if (statusError) return;
      const myStatus = data?.my_gift_status || (data?.my_gift_bought ? 'purchased' : 'not_started');
      const incomingStatus = data?.gift_for_me_status || (data?.gift_for_me_bought ? 'purchased' : 'not_started');
      setGiftProgressStatus(myStatus);
      setGiftForMeStatus(incomingStatus);
    };

    const statusTimer = setInterval(refreshGiftStatus, 15000);
    return () => clearInterval(statusTimer);
  }, [drawStarted]);

  useEffect(() => {
    if (!drawStarted) return undefined;
    let active = true;

    const refreshAssignmentLock = async () => {
      const { data: drawState, error: drawStateError } = await supabase
        .from('draw_state')
        .select('*')
        .eq('id', 1)
        .maybeSingle();
      if (drawStateError || !active) return;
      const globallyLocked = Boolean(drawState?.locked);
      setGlobalDrawLocked(globallyLocked);
      if (globallyLocked) {
        setUserLocked(false);
        setReveal(null);
        return;
      }

      const { data: { user } } = await supabase.auth.getUser();
      if (!user || !active) return;
      const { data: assignment, error: assignmentError } = await supabase
        .from('assignments')
        .select('locked')
        .eq('giver_id', user.id)
        .maybeSingle();
      if (assignmentError || !active) return;
      const locked = Boolean(assignment?.locked);
      setUserLocked(locked);
      if (locked) {
        const { data, error: revealError } = await supabase.rpc('draw_my_person');
        if (!revealError && active) setReveal(data);
      }
    };
    refreshAssignmentLock();
    const timer = setInterval(refreshAssignmentLock, 10000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [drawStarted]);
  const loadStatus = async () => {
    setLoading(true);
    try {
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (!user) return;
const { data: drawState, error: drawStateError } = await supabase
        .from('draw_state')
        .select('*')
        .eq('id', 1)
        .maybeSingle();
      if (drawStateError) throw drawStateError;
      setDrawStarted(drawState?.started || false);
      setGlobalDrawLocked(Boolean(drawState?.locked));
      if (drawState?.locked) {
        setUserLocked(false);
        setReveal(null);
        return;
      }
const { data: assignment, error: assignmentError } = await supabase
        .from('assignments')
        .select('locked, gift_bought')
        .eq('giver_id', user.id)
        .maybeSingle();
      if (assignmentError) throw assignmentError;

      setUserLocked(assignment?.locked || false);

      const { data: giftStatus, error: giftStatusError } = await supabase.rpc('get_my_gift_status');
      if (!giftStatusError) {
        const myStatus = giftStatus?.my_gift_status || (giftStatus?.my_gift_bought ? 'purchased' : 'not_started');
        const incomingStatus = giftStatus?.gift_for_me_status || (giftStatus?.gift_for_me_bought ? 'purchased' : 'not_started');
        setGiftProgressStatus(myStatus);
        setGiftForMeStatus(incomingStatus);
      }
      if (assignment?.locked) {
        const { data: lockedReveal, error: revealError } = await supabase.rpc('draw_my_person');
        if (revealError) throw revealError;
        setReveal(lockedReveal);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };
const drawMyPerson = async () => {
    setError(null);
    setRevealing(true);
    try {
      const { data, error: rpcError } = await supabase.rpc('draw_my_person');
      if (rpcError) throw rpcError;

      setReveal(data);
      setUserLocked(Boolean(data.locked));
      if (!data.locked) {
        setConfettiActive(true);
        setTimeout(() => setConfettiActive(false), 3000);
      }
    } catch (err) {
      setError(err.message || 'Failed to draw your person');
    } finally {
      setRevealing(false);
    }
  };

  const updateGiftProgress = async (status) => {
    setError(null);
    setMarkingGiftBought(true);
    try {
      const { data, error: rpcError } = await supabase.rpc('set_gift_status', { p_status: status });
      if (rpcError) throw rpcError;
      const savedStatus = data?.gift_status || status;
      setGiftProgressStatus(savedStatus);
    } catch (err) {
      setError(err.message || 'Failed to update gift status');
    } finally {
      setMarkingGiftBought(false);
    }
  };

  const markGiftBought = () => updateGiftProgress('purchased');

  const cancelGiftBought = async () => {
    setError(null);
    setCancellingGiftBought(true);
    try {
      const { error: rpcError } = await supabase.rpc('cancel_gift_bought');
      if (rpcError) throw rpcError;
      setGiftProgressStatus('not_started');
    } catch (err) {
      setError(err.message || 'Failed to clear gift status');
    } finally {
      setCancellingGiftBought(false);
    }
  };

  const confirmLock = () => {
    if (!hasAssignedWishes) return;
    setShowConfirm(true);
  };

  const cancelLock = () => {
    setShowConfirm(false);
  };

  const lockDraw = async () => {
    if (!hasAssignedWishes) return;
    setError(null);
    setLocking(true);
    try {
      const { data, error: rpcError } = await supabase.rpc('lock_draw');
      if (rpcError) throw rpcError;
      setUserLocked(Boolean(data?.locked));
      setShowConfirm(false);
    } catch (err) {
      setError(err.message || 'Failed to lock draw');
      setShowConfirm(false);
    } finally {
      setLocking(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen py-6 px-4 flex items-center justify-center">
        <div className="text-center">
          <div className="w-8 h-8 border-4 border-festive-green border-t-transparent rounded-full animate-spin mb-4"></div>
          <p className="text-white/60">Loading...</p>
        </div>
      </div>
    );
  }

  if (drawStarted && globalDrawLocked) {
    return (
      <div className="draw-page min-h-screen py-6 px-4">
        <div className="max-w-xl mx-auto text-center py-12">
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-8 shadow-lg">
            <span className="mb-2 block text-2xl">🔒</span>
            <h2 className="mb-2 text-xl font-bold text-amber-950">Draw temporarily locked</h2>
            <p className="text-amber-900">The admin or organizer has locked the draw. An announcement is coming soon.</p>
          </div>
        </div>
      </div>
    );
  }
  if (userLocked && !reveal) {
    return (
      <div className="draw-page min-h-screen py-6 px-4">
        <div className="max-w-xl mx-auto text-center py-12">
          <div className="bg-festive-card rounded-2xl p-8 shadow-lg border border-white/10 inline-block">
            <span className="text-festive-red text-xl font-bold mb-2 block">🔒</span>
            <h2 className="text-xl font-bold text-white mb-2">Draw Locked</h2>
            <p className="text-white/60">Your assignment is locked. Its status updates automatically.</p>
          </div>
        </div>
      </div>
    );
  }

  if (!drawStarted) {
    return (
      <div className="draw-page min-h-screen py-6 px-4">
        <div className="max-w-xl mx-auto text-center py-12">
          <div className="bg-festive-card rounded-2xl p-8 shadow-lg border border-white/10 inline-block">
            <span className="text-white/50 text-xl font-bold mb-2 block">⏳</span>
            <h2 className="text-xl font-bold text-white mb-2">The draw hasn't started yet.</h2>
            <p className="text-white/60">The admin/organizer has not started the draw. Please contact them for an update.</p>
          </div>
          {error && (
            <div className="bg-red/10 border border-red/50 text-red rounded-lg p-3 mt-4 text-sm">
              {error}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="draw-page min-h-screen py-6 px-4">
      <div className="max-w-xl mx-auto">
        <div className={userLocked ? "mb-5 rounded-lg border border-emerald-300 bg-emerald-100 px-4 py-3 text-sm font-semibold text-emerald-950" : "mb-5 rounded-lg border border-slate-200 bg-white/70 px-4 py-3 text-sm font-semibold text-slate-700"} role="status">
          Your draw is {userLocked ? 'locked' : 'unlocked'}.
        </div>
        {reveal && (
          <div className="mb-6">
            <Confetti active={confettiActive} />
            <div className="relative">
              <div className="card relative z-10">
                <div className="text-center">
                {error && (
                  <div role="alert" className="mb-5 rounded-lg border border-red-400/50 bg-red-500/10 p-3 text-sm text-red-200">
                    {error}
                  </div>
                )}
                <span className="text-festive-gold text-xl font-bold mb-3 block">
                  🎁 Your Person
                </span>
                <h2 className="text-2xl font-bold text-white mb-1">
                  {reveal.receiver.display_name}
                </h2>
                <p className="text-white/60 mb-1">is your gift exchange person</p>
                <p className="mb-6 text-sm italic text-white/60">(Ang iyong nabunot)</p>

                <div className={`mb-5 rounded-xl border px-4 py-3 font-semibold ${giftForMeStatus === 'purchased' ? 'border-emerald-400 bg-emerald-100 text-emerald-950' : giftForMeStatus === 'not_started' ? 'border-amber-400 bg-amber-100 text-amber-950' : 'border-sky-400 bg-sky-100 text-sky-950'}`}>
                  🎁 Incoming gift status: {giftStatusLabels[giftForMeStatus] || 'Not updated yet'}
                </div>

                <div className="bg-white/5 rounded-xl p-5 mb-6 border border-white/10">
                  {reveal.wishes?.wish1 || reveal.wishes?.wish2 || reveal.wishes?.wish3 ? (
                    <>
                      <h3 className="text-xs font-semibold text-white/50 uppercase tracking-wider mb-3">Wish 1</h3>
                      <p className="text-white text-lg mb-3">{reveal.wishes.wish1}</p>
                      <h3 className="text-xs font-semibold text-white/50 uppercase tracking-wider mb-3">Wish 2</h3>
                      <p className="text-white text-lg mb-3">{reveal.wishes.wish2}</p>
                      <h3 className="text-xs font-semibold text-white/50 uppercase tracking-wider mb-3">Wish 3</h3>
                      <p className="text-white text-lg">{reveal.wishes.wish3}</p>
                    </>
                  ) : (
                    <p className="text-white/70">This person has not submitted wishes yet. You can view the assignment, but locking is disabled until their wishes are submitted.</p>
                  )}
                </div>

                {!userLocked ? (
                  <>
                    <button
                      onClick={confirmLock}
                      disabled={locking || !hasAssignedWishes}
                      className={`btn-secondary ${locking || !hasAssignedWishes ? 'opacity-50 cursor-not-allowed' : ''}`}
                    >
                      {locking ? 'Locking...' : 'Done, lock my draw'}
                    </button>
                    <p className="text-xs text-white/50 mt-4">
                      {hasAssignedWishes
                        ? 'Locking keeps this assignment fixed. You can still view it afterward.'
                        : 'You can lock this assignment after this person submits their wishes.'}
                    </p>
                  </>
                ) : (
                  <p className="text-xs text-white/50 mt-4">🔒 Assignment locked — keep these details for your gift.</p>
                )}

                <div className="mt-6 border-t border-white/10 pt-5">
                  {userLocked && (
                    <div className="space-y-4">
                      <h3 className="text-sm font-bold uppercase tracking-wide text-white/70">Click Gift Progress</h3>
                      <div className={`grid gap-3 ${giftProgressStatus === 'not_started' ? 'sm:grid-cols-3' : ''}`}>
                        {(giftProgressStatus === 'not_started' || giftProgressStatus === 'shopee') && (
                          <button
                            type="button"
                            onClick={() => updateGiftProgress('shopee')}
                            disabled={markingGiftBought}
                            aria-pressed={giftProgressStatus === 'shopee'}
                            className={`order-1 w-full rounded-xl border px-3 py-3 text-sm font-bold text-orange-950 shadow-md transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-300 disabled:cursor-not-allowed disabled:opacity-50 ${giftProgressStatus === 'shopee' ? 'border-orange-200 bg-orange-300 ring-2 ring-orange-200' : 'border-orange-300 bg-orange-200 hover:bg-orange-300'}`}
                          >
                            {markingGiftBought ? 'Saving...' : 'Nasa Shopee pa'}
                          </button>
                        )}
                        {(giftProgressStatus === 'not_started' || giftProgressStatus === 'buying') && (
                          <button
                            type="button"
                            onClick={() => updateGiftProgress('buying')}
                            disabled={markingGiftBought}
                            aria-pressed={giftProgressStatus === 'buying'}
                            className={`order-3 w-full rounded-xl border px-3 py-3 text-sm font-bold text-amber-950 shadow-md transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-200 disabled:cursor-not-allowed disabled:opacity-50 ${giftProgressStatus === 'buying' ? 'border-amber-100 bg-amber-300 ring-2 ring-amber-200' : 'border-amber-300 bg-amber-200 hover:bg-amber-300'}`}
                          >
                            {markingGiftBought ? 'Saving...' : 'Bumibili pa lang'}
                          </button>
                        )}
                        {(giftProgressStatus === 'not_started' || giftProgressStatus === 'purchased') && (
                          <button
                            type="button"
                            onClick={markGiftBought}
                            disabled={markingGiftBought}
                            aria-pressed={giftProgressStatus === 'purchased'}
                            className={`order-2 w-full rounded-xl border px-3 py-3 text-sm font-bold text-emerald-950 shadow-md transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-200 disabled:cursor-not-allowed disabled:opacity-50 ${giftProgressStatus === 'purchased' ? 'border-emerald-100 bg-emerald-300 ring-2 ring-emerald-200' : 'border-emerald-300 bg-emerald-200 hover:bg-emerald-300'}`}
                          >
                            {markingGiftBought ? 'Saving...' : 'Mark gift as purchased'}
                          </button>
                        )}
                      </div>
                      <p className="rounded-lg border border-white/20 bg-white/10 px-4 py-3 text-base font-bold text-white">Current status: {giftStatusLabels[giftProgressStatus] || 'Not updated yet'}</p>
                      {giftProgressStatus !== 'not_started' && (
                        <button
                          type="button"
                          onClick={cancelGiftBought}
                          disabled={cancellingGiftBought}
                          className="rounded-lg border border-rose-200 bg-rose-700 px-5 py-3 text-base font-extrabold text-white shadow-md transition-colors hover:bg-rose-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-200 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {cancellingGiftBought ? 'Updating status...' : 'Clear gift status'}
                        </button>
                      )}
                    </div>
                  )}
                </div>
                </div>
              </div>
            </div>
          </div>
          )}

        {!reveal && !userLocked && (
          <div className="text-center py-12">
            <div className="bg-festive-card rounded-2xl p-8 shadow-lg border border-white/10 inline-block">
              <span className="text-festive-gold text-xl font-bold mb-2 block">🎯</span>
              <h2 className="text-xl font-bold text-white mb-2">Draw Your Person</h2>
              <p className="text-white/60 mb-6">Tap below to draw who you&rsquo;re gifting to.</p>

              {error && (
                <div role="alert" className="mb-5 rounded-lg border border-red-400/50 bg-red-500/10 p-3 text-sm text-red-200">
                  {error}
                </div>
              )}

              <button
                onClick={drawMyPerson}
                disabled={revealing}
                className={`btn-primary ${revealing ? 'opacity-50 cursor-not-allowed' : ''}`}
              >
                {revealing ? 'Drawing...' : 'Draw my person'}
              </button>
            </div>
          </div>
        )}

        {showConfirm && !userLocked && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
            <div className="bg-festive-card rounded-2xl p-6 max-w-sm w-full border border-white/10 shadow-2xl">
              <h3 className="text-white font-bold text-lg mb-3">Are you sure?</h3>
              <p className="text-white/70 text-sm mb-6">
                After locking, this assignment stays fixed, and you can still view it.
              </p>
              <div className="flex gap-3">
                <button
                  onClick={cancelLock}
                  className="flex-1 py-3 rounded-xl font-semibold text-white/50 border border-white/10 hover:bg-white/5"
                >
                  Cancel
                </button>
                <button
                  onClick={lockDraw}
                  disabled={locking}
                  className={`flex-1 py-3 rounded-xl font-semibold bg-festive-red hover:bg-red-600 text-white ${
                    locking ? 'opacity-50 cursor-not-allowed' : ''
                  }`}
                >
                  {locking ? 'Locking...' : 'Yes, lock it'}
                </button>
                </div>
              </div>
            </div>
          )}
      </div>
    </div>
  );
}



