import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';

const POC_MESSAGE =
  "Locked your wishes by accident, or want to change them? Message one of the POCs: Leo Patrick or Beverly.";

export default function ParticipantsPage() {
  const [participants, setParticipants] = useState([]);
  const [count, setCount] = useState(0);
  const [joinedCount, setJoinedCount] = useState(0);
  const [isOrganizer, setIsOrganizer] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [canOverrideGiftPurchase, setCanOverrideGiftPurchase] = useState(false);
  const [canResetWishes, setCanResetWishes] = useState(false);
  const [drawStarted, setDrawStarted] = useState(false);
  const [globalDrawLocked, setGlobalDrawLocked] = useState(false);
  const [globalLockAvailable, setGlobalLockAvailable] = useState(false);
  const [bulkLockTarget, setBulkLockTarget] = useState(null);
  const [bulkLocking, setBulkLocking] = useState(false);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState(null);

  const [resetTarget, setResetTarget] = useState(null);
  const [resetConfirming, setResetConfirming] = useState(false);
  const [confirmGiftPurchaseReset, setConfirmGiftPurchaseReset] = useState(false);
  const [resetLocking, setResetLocking] = useState(false);
  const [resetDrawTarget, setResetDrawTarget] = useState(null);
  const [resettingDraw, setResettingDraw] = useState(false);

  useEffect(() => {
    loadEverything();
  }, []);

  const loadEverything = async () => {
    setError(null);
    setLoading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const { data: profileData, error: profileError } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .maybeSingle();
      if (profileError) throw profileError;
      setProfile(profileData || null);

      const adminEmail = 'lp.vallejo19@gmail.com';
      const profileEmail = profileData?.email?.trim().toLowerCase();
      const authEmail = user.email?.trim().toLowerCase();
      setCanOverrideGiftPurchase(authEmail === adminEmail);
      setCanResetWishes(authEmail === adminEmail);
      setIsAdmin(authEmail === adminEmail);
      let isOrg =
        Boolean(profileData?.is_organizer) ||
        profileEmail === adminEmail ||
        authEmail === adminEmail;

      if (!isOrg) {
        const { data: firstProfile, error: firstProfileError } = await supabase
          .from('profiles')
          .select('id')
          .order('created_at', { ascending: true })
          .limit(1)
          .maybeSingle();
        if (firstProfileError) throw firstProfileError;
        isOrg = firstProfile?.id === user.id;
      }
      setIsOrganizer(isOrg);

      const { data: drawState, error: drawStateError } = await supabase
        .from('draw_state')
        .select('*')
        .eq('id', 1)
        .maybeSingle();
      if (drawStateError) throw drawStateError;
      const started = Boolean(drawState?.started);
      setDrawStarted(started);
      setGlobalLockAvailable(Object.prototype.hasOwnProperty.call(drawState || {}, 'locked'));
      setGlobalDrawLocked(Boolean(drawState?.locked));
      const { data: profiles, error: participantsError } = await supabase
        .from('profiles')
        .select('*')
        .order('created_at', { ascending: true });
      if (participantsError) throw participantsError;

      const { data: wishUserIds, error: wishesError } = await supabase.rpc('get_wish_submission_user_ids');
      if (wishesError) throw wishesError;

      const wishUsers = new Set(Array.isArray(wishUserIds) ? wishUserIds : []);

      const participantsList = profiles?.map(p => ({
        id: p.id,
        display_name: p.display_name?.includes('@') ? p.display_name.split('@')[0] : (p.display_name || 'Unnamed participant'),
        email: p.email,
        joined: wishUsers.has(p.id),
      })) || [];

      setParticipants(participantsList);
      setCount(participantsList.length);
      setJoinedCount(wishUsers.size);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const startDraw = async () => {
    if (drawStarted) return;
    setError(null);
    try {
      const { error: err } = await supabase.rpc('start_draw');
      if (err) throw err;
      setDrawStarted(true);
      loadEverything();
    } catch (err) {
      setError(err.message || 'Failed to start draw');
    }
  };

  const handleSetAllDrawLocks = async () => {
    if (bulkLockTarget === null || !isOrganizer) return;
    setBulkLocking(true);
    setError(null);
    try {
      const { data, error: rpcError } = await supabase.rpc('set_draw_global_lock', {
        p_locked: bulkLockTarget,
      });
      if (rpcError) throw rpcError;
      setGlobalDrawLocked(Boolean(data?.locked));
      setGlobalLockAvailable(true);
      setBulkLockTarget(null);
    } catch (err) {
      setError(err.message || 'Could not update global draw access.');
    } finally {
      setBulkLocking(false);
    }
  };
  const openResetDialog = (participant) => {
    setConfirmGiftPurchaseReset(false);
    setResetTarget(participant);
    setResetConfirming(true);
  };

  const closeResetDialog = () => {
    setConfirmGiftPurchaseReset(false);
    setResetTarget(null);
    setResetConfirming(false);
  };

  const handleReset = async () => {
    if (!resetTarget) return;
    setResetLocking(true);
    setError(null);
    try {
      const { error: rpcError } = await supabase.rpc('reset_wishes_for_user', {
        target_user_id: resetTarget.id,
        confirm_draw_started: drawStarted,
        confirm_gift_bought: confirmGiftPurchaseReset,
      });
      if (rpcError) throw rpcError;
      closeResetDialog();
      loadEverything();
    } catch (err) {
      if (err.message?.includes('GIFT_PURCHASE_CONFIRMATION_REQUIRED') && canOverrideGiftPurchase) {
        setConfirmGiftPurchaseReset(true);
        return;
      }
      const message = err.message?.includes('GIFT_PURCHASE_CONFIRMATION_REQUIRED')
        ? 'Only lp.vallejo19@gmail.com can confirm a reset after a gift is marked purchased.'
        : err.message || 'Failed to reset wishes';
      setError(message);
    } finally {
      setResetLocking(false);
    }
  };

  const handleResetUserDraw = async () => {
    if (!resetDrawTarget) return;
    setResettingDraw(true);
    setError(null);
    try {
      const { error: rpcError } = await supabase.rpc('reset_user_draw', {
        target_user_id: resetDrawTarget.id,
      });
      if (rpcError) throw rpcError;
      setResetDrawTarget(null);
      await loadEverything();
    } catch (err) {
      setError(err.message || "Failed to reset this participant draw access");
    } finally {
      setResettingDraw(false);
    }
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    window.location.href = '/auth';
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

  const currentUserJoined = participants.find(p => p.id === profile?.id)?.joined || false;

  return (
    <div className="participants-page min-h-screen px-4 pb-6 pt-14">
      <div className="max-w-xl mx-auto">
        <div className="mb-6 flex items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-white">Participants</h1>
            <p className="text-white/60">{joinedCount} of {count} submitted wishes</p>
          </div>
          <div className="flex min-h-20 min-w-20 flex-col items-center justify-center rounded-xl border border-emerald-400 bg-emerald-100 px-4 py-2 text-center" aria-label="Active participants who submitted wishes">
            <span className="text-2xl font-bold leading-none tabular-nums text-emerald-950">{joinedCount}</span>
            <span className="mt-1 text-xs font-bold uppercase tracking-wide text-emerald-950">Active</span>
          </div>
        </div>

        {error && (
          <div className="bg-red/10 border border-red/50 text-red rounded-lg p-3 mb-6 text-sm">
            {error}
          </div>
        )}

        {!drawStarted && joinedCount < count && (
          <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            Starting now will include {count - joinedCount} participant{count - joinedCount === 1 ? '' : 's'} without submitted wishes. Their givers will not have a wish list for them.
          </div>
        )}
        {isOrganizer && drawStarted && (
          <section className="mb-6 rounded-xl border border-white/10 bg-white/5 p-4">
            <h2 className="font-bold text-white">Global draw access</h2>
            <p className="mt-1 text-sm text-white/70" role="status">
              {globalLockAvailable
                ? globalDrawLocked
                  ? 'The draw is locked for everyone.'
                  : 'The draw is open for everyone.'
                : 'Apply the draw lock migration in Supabase to enable these controls.'}
            </p>
            <div className="draw-access-actions mt-3 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => setBulkLockTarget(true)}
                disabled={bulkLocking || !globalLockAvailable || globalDrawLocked}
                className="rounded-lg bg-festive-red px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                Lock draw for everyone
              </button>
              <button
                type="button"
                onClick={() => setBulkLockTarget(false)}
                disabled={bulkLocking || !globalLockAvailable || !globalDrawLocked}
                className="rounded-lg border border-white/20 bg-white/10 px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                Unlock draw for everyone
              </button>
            </div>
          </section>
        )}
        {currentUserJoined && (
          <div className="mb-6 bg-white/5 rounded-2xl p-6 border border-white/10">
            <div className="flex items-start gap-3">
              <span className="text-festive-gold text-xl mt-0.5">ℹ️</span>
              <div>
                <h3 className="text-white font-semibold mb-1">Need to change your wishes?</h3>
                <p className="text-white/70 text-sm">{POC_MESSAGE}</p>
                <div className="flex gap-2 mt-3">
                  <span className="text-xs bg-white/10 px-2 py-1 rounded text-white/80">Leo Patrick</span>
                  <span className="text-xs bg-white/10 px-2 py-1 rounded text-white/80">Beverly</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {isAdmin && (
          <div className="mb-6">
            <button
              onClick={startDraw}
              disabled={drawStarted || count < 2}
              className={`w-full py-4 rounded-xl font-semibold transition-all disabled:opacity-50 ${
                count < 2
                  ? 'bg-gray-600 text-white/50 cursor-not-allowed'
                  : 'bg-festive-red hover:bg-red-600 text-white shadow-lg'
              }`}
            >
              {drawStarted ? 'Draw already started' : count < 2 ? 'Need ' + (2 - count) + ' more to start' : 'Start the Draw'}
            </button>
            <p className="text-xs text-white/50 mt-2">
              Only the admin can start the draw once at least 2 accounts are registered.
            </p>
          </div>
        )}

        {!isAdmin && !drawStarted && (
          <div className="mb-6 bg-white/5 rounded-xl p-4">
            <p className="text-white/70">Only the admin can start the draw once at least 2 accounts are registered.</p>
          </div>
        )}

        <div className="card">
          <h2 className="text-lg font-bold mb-4">All Participants</h2>
          <div className="space-y-3">
            {participants.map((p) => (
              <div key={p.id} className="participant-list-row flex items-center justify-between p-3 bg-white/5 rounded-lg">
                <div className="participant-list-identity flex items-center gap-3">
                  <span className="w-8 h-8 rounded-full bg-festive-green flex items-center justify-center text-xs font-bold">
                    {p.display_name.charAt(0).toUpperCase()}
                  </span>
                  <div>
                    <span className="text-white font-medium block">{p.display_name}</span>
                  </div>
                </div>
                <div className="participant-list-actions flex items-center gap-2">
                  <span className={`text-xs px-2 py-1 rounded font-medium ${p.joined ? 'bg-emerald-100 text-emerald-900' : 'bg-amber-200 text-amber-950'}`}>
                    {p.joined ? 'Wishes submitted' : 'No wishes'}
                  </span>
                  {drawStarted && (
                    <span className="text-xs bg-white/10 text-white px-2 py-1 rounded">
                      Wishes hidden until draw
                    </span>
                  )}
                  {isOrganizer && drawStarted && (
                    <button
                      onClick={() => setResetDrawTarget(p)}
                      disabled={resettingDraw}
                      className="text-xs font-semibold bg-amber-400 hover:bg-amber-300 text-gray-950 px-2 py-1 rounded transition-colors disabled:opacity-50"
                    >
                      Reset draw access
                    </button>
                  )}
                  {canResetWishes && p.joined && (
                    <button
                      onClick={() => openResetDialog(p)}
                      disabled={resetLocking}
                      className="text-xs bg-white/10 hover:bg-white/20 text-white px-2 py-1 rounded transition-colors disabled:opacity-50"
                    >
                      Reset wishes
                    </button>
                  )}
                </div>
              </div>
            ))}
            {participants.length === 0 && (
              <p className="text-white/50 text-center py-4">No participants yet.</p>
            )}
          </div>
        </div>

        {resetDrawTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
            <div className="bg-festive-card rounded-2xl p-6 max-w-sm w-full border border-white/10 shadow-2xl">
              <h3 className="text-white font-bold text-lg mb-3">Reset draw access for {resetDrawTarget.display_name}?</h3>
              <p className="text-white/70 text-sm mb-6">
                This unlocks their existing assignment so they can view it again. It does not change who they drew.
              </p>
              <div className="flex gap-3">
                <button
                  onClick={() => setResetDrawTarget(null)}
                  disabled={resettingDraw}
                  className="flex-1 py-3 rounded-xl font-semibold text-white/50 border border-white/10 hover:bg-white/5 disabled:opacity-50"
                >Cancel</button>
                <button
                  onClick={handleResetUserDraw}
                  disabled={resettingDraw}
                  className="flex-1 py-3 rounded-xl font-semibold bg-festive-red hover:bg-red-600 text-white disabled:opacity-50"
                >{resettingDraw ? 'Resetting...' : 'Reset access'}</button>
              </div>
            </div>
          </div>
        )}

        {bulkLockTarget !== null && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
            <div className="w-full max-w-md rounded-2xl border border-white/10 bg-festive-card p-6 shadow-2xl">
              <h3 className="mb-3 text-lg font-bold text-white">
                {bulkLockTarget ? 'Lock the draw for everyone?' : 'Unlock the draw for everyone?'}
              </h3>
              <p className="mb-6 text-sm text-white/70">
                {bulkLockTarget
                  ? "This pauses the Draw page for all participants and shows the announcement message. It does not change anyone's assignment."
                  : "This reopens the Draw page for everyone. It does not change anyone's assignment."}
              </p>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setBulkLockTarget(null)}
                  disabled={bulkLocking}
                  className="flex-1 rounded-xl border border-white/10 py-3 font-semibold text-white/70 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSetAllDrawLocks}
                  disabled={bulkLocking}
                  className="flex-1 rounded-xl bg-festive-red py-3 font-semibold text-white disabled:opacity-50"
                >
                  {bulkLocking ? 'Updating...' : bulkLockTarget ? 'Confirm lock' : 'Confirm unlock'}
                </button>
              </div>
            </div>
          </div>
        )}
        {resetConfirming && resetTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
            <div className="bg-festive-card rounded-2xl p-6 max-w-sm w-full border border-white/10 shadow-2xl">
              <h3 className="text-white font-bold text-lg mb-3">
                {confirmGiftPurchaseReset ? 'A gift is marked purchased' : `Reset wishes for ${resetTarget.display_name}?`}
              </h3>
              {confirmGiftPurchaseReset ? (
                <div className="bg-amber-100 border border-amber-400 rounded-lg p-3 mb-6 text-sm text-amber-950">
                  ⚠️ Resetting these wishes may change the gift needed. The purchased status will be cleared, and the giver can mark it purchased again. Continue?
                </div>
              ) : (
                <>
                  <p className="text-white/70 text-sm mb-6">They&rsquo;ll need to submit their wishes again.</p>
                  {drawStarted && (
                    <div className="bg-red/10 border border-red/50 rounded-lg p-3 mb-6 text-sm">
                      ⚠️ The draw has already started. The giver may have seen the existing wishes.
                    </div>
                  )}
                </>
              )}
              <div className="flex gap-3">
                <button
                  onClick={closeResetDialog}
                  className="flex-1 py-3 rounded-xl font-semibold text-white/50 border border-white/10 hover:bg-white/5"
                >
                  {confirmGiftPurchaseReset ? 'No, cancel' : 'Cancel'}
                </button>
                <button
                  onClick={handleReset}
                  disabled={resetLocking}
                  className={`flex-1 py-3 rounded-xl font-semibold bg-festive-red hover:bg-red-600 text-white ${
                    resetLocking ? 'opacity-50 cursor-not-allowed' : ''
                  }`}
                >
                  {resetLocking ? 'Resetting...' : confirmGiftPurchaseReset ? 'Yes, reset anyway' : 'Yes, reset wishes'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}





