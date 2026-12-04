import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import Confetti from '../components/Confetti';

const POC_MESSAGE =
  "You can edit your wishes until the draw starts. After it starts, message Leo Patrick or Beverly if you need help.";

export default function JoinPage() {
  const [wishes, setWishes] = useState({ wish1: '', wish2: '', wish3: '' });
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState(null);
  const [profile, setProfile] = useState(null);
  const [hasWishes, setHasWishes] = useState(false);
  const [drawStarted, setDrawStarted] = useState(false);
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);

  useEffect(() => {
    loadProfile();
    loadDrawStatus();
    const drawStatusTimer = setInterval(loadDrawStatus, 10000);
    return () => clearInterval(drawStatusTimer);
  }, []);

  const loadDrawStatus = async () => {
    const { data, error: drawError } = await supabase
      .from('draw_state')
      .select('started')
      .eq('id', 1)
      .single();
    if (!drawError) setDrawStarted(Boolean(data?.started));
  };

  const loadProfile = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const { data: profileData } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .single();

      if (profileData) {
        setProfile(profileData);
      }

      const { data: wishData } = await supabase
        .from('wishes')
        .select('*')
        .eq('user_id', user.id)
        .maybeSingle();

      if (wishData) {
        setWishes({ wish1: wishData.wish1 || '', wish2: wishData.wish2 || '', wish3: wishData.wish3 || '' });
        setHasWishes(true);
        setSubmitted(true);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleChange = (e) => {
    setWishes({ ...wishes, [e.target.name]: e.target.value });
    setError(null);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    setError(null);

    if (!wishes.wish1.trim() || !wishes.wish2.trim() || !wishes.wish3.trim()) {
      setError('All three wish fields are required.');
      return;
    }

    setShowSubmitConfirm(true);
  };

  const confirmSubmit = async () => {
    setShowSubmitConfirm(false);
    setSubmitting(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();

      const { data: drawState, error: drawStateError } = await supabase
        .from('draw_state')
        .select('started')
        .eq('id', 1)
        .single();
      if (drawStateError) throw drawStateError;
      if (drawState?.started) {
        setDrawStarted(true);
        throw new Error('The draw has started. Wishes can no longer be changed.');
      }

      const wishValues = {
        wish1: wishes.wish1.trim(),
        wish2: wishes.wish2.trim(),
        wish3: wishes.wish3.trim(),
      };
      const mutation = hasWishes
        ? supabase.from('wishes').update(wishValues).eq('user_id', user.id)
        : supabase.from('wishes').insert([{ user_id: user.id, ...wishValues }]);
      const { data: savedWish, error: err } = await mutation.select('user_id').maybeSingle();

      if (err) {
        setError(err.message);
      } else if (!savedWish) {
        await loadDrawStatus();
        setError('The draw has started. Wishes can no longer be changed.');
      } else {
        setSubmitted(true);
        setHasWishes(true);
      }
    } catch (err) {
      setError(err.message || 'Failed to submit wishes');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="join-page min-h-screen py-6 px-4">
      <div className="max-w-xl mx-auto">
        <h1 className="mb-6 text-center text-2xl font-bold text-white">Join the Gift Exchange 2026</h1>

        {submitted && drawStarted ? (
          <div className="text-center py-12">
            <Confetti active />
            <div className="bg-festive-green/10 border border-festive-green/20 rounded-2xl p-8 mb-6">
              <h2 className="text-festive-gold text-2xl font-bold mb-2">Wishes Submitted!</h2>
              <p className="text-white/80 mb-3">Wishes are locked because the draw has started.</p>
              <div className="bg-white/5 rounded-lg p-4 border border-white/10 inline-block">
                <span className="text-festive-gold text-sm">ℹ️</span>
                <span className="text-white/70 text-sm ml-2">{POC_MESSAGE}</span>
              </div>
            </div>
            {drawStarted ? (
              <div className="mt-6">
                <p className="text-white/80 mb-4">The organizer started the draw. Your assignment is ready.</p>
                <Link to="/draw" className="btn-primary inline-block">View My Draw</Link>
              </div>
            ) : (
              <p className="text-white/60">Wait for the organizer to start the draw.</p>
            )}
          </div>
        ) : drawStarted ? (
          <div className="card text-center">
            <h2 className="text-xl font-bold mb-3">Wishes are locked</h2>
            <p className="text-white/70">The draw has started, so wish submissions and changes are closed.</p>
          </div>
        ) : (
          <div className="card card-join">
            <h2 className="text-xl font-bold mb-6">Your Wishes</h2>
            <p className="text-white/60 mb-4">Share a few gift ideas to help your exchange partner choose something you'll love.</p>
            <p className="mb-6 rounded-lg border border-festive-gold/40 bg-festive-gold/10 px-4 py-3 text-sm font-semibold text-festive-gold">
              Gift price should be exactly ₱500 (Philippine pesos)
            </p>

            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div className="bg-red/10 border border-red/50 text-red rounded-lg p-3 text-sm">
                  {error}
                </div>
              )}

              <div>
                <label className="label-text">Wish 1</label>
                <input
                  type="text"
                  name="wish1"
                  value={wishes.wish1}
                  onChange={handleChange}
                  placeholder="e.g. Tumbler - AquaFlask, nabibili sa Shopee"
                  className="input-field block w-full min-w-0"
                  disabled={submitting || drawStarted}
                />
              </div>

              <div>
                <label className="label-text">Wish 2</label>
                <input
                  type="text"
                  name="wish2"
                  value={wishes.wish2}
                  onChange={handleChange}
                  placeholder="e.g. Bistay - Kerwin Noha Hardware"
                  className="input-field block w-full min-w-0"
                  disabled={submitting || drawStarted}
                />
              </div>

              <div>
                <label className="label-text">Wish 3</label>
                <input
                  type="text"
                  name="wish3"
                  value={wishes.wish3}
                  onChange={handleChange}
                  placeholder="e.g. Gift - description (color, where to buy, etc.)"
                  className="input-field block w-full min-w-0"
                  disabled={submitting || drawStarted}
                />
              </div>

              <div className="bg-white/5 rounded-lg p-3 border border-white/10 inline-block w-full">
                <span className="text-festive-gold text-sm">ℹ️</span>
                <span className="text-white/70 text-sm ml-2">{POC_MESSAGE}</span>
              </div>

              <button
                type="submit"
                disabled={submitting || drawStarted}
                className={`btn-primary ${submitting || drawStarted ? 'opacity-50 cursor-not-allowed' : ''}`}
              >
                {submitting ? (hasWishes ? 'Saving...' : 'Submitting...') : (hasWishes ? 'Save Changes' : 'Submit Wishes')}
              </button>

              <p className="text-xs text-white/50 mt-4">
                {hasWishes ? 'You can edit these wishes until the draw starts.' : 'Submit once, then edit your wishes until the draw starts.'}
              </p>
            </form>

            {showSubmitConfirm && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
                <div className="w-full max-w-md rounded-2xl border border-white/10 bg-festive-card p-6 shadow-2xl">
                  <h3 className="mb-3 text-lg font-bold text-white">{hasWishes ? 'Save your wish changes?' : 'Are you sure you want to submit?'}</h3>
                  <p className="mb-6 text-sm text-white/70">
                    {hasWishes ? 'Your updated wishes will be saved before the draw starts.' : 'Please confirm your three gift ideas and the ₱500 gift price before continuing.'}
                  </p>
                  <div className="flex gap-3">
                    <button
                      type="button"
                      onClick={() => setShowSubmitConfirm(false)}
                      className="flex-1 rounded-xl border border-white/10 py-3 font-semibold text-white/70 hover:bg-white/5"
                    >
                      Go back
                    </button>
                    <button
                      type="button"
                      onClick={confirmSubmit}
                      disabled={submitting}
                      className="btn-primary flex-1 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {submitting ? (hasWishes ? 'Saving...' : 'Submitting...') : (hasWishes ? 'Save changes' : 'Yes, submit wishes')}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

