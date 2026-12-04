import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

export default function GiftStatusPage() {
  const [status, setStatus] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadStatus = async (showLoading = false) => {
    if (showLoading) setLoading(true);
    setError(null);
    try {
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (!user) throw new Error('Please sign in to view your gift status.');

      const { data: drawState, error: drawError } = await supabase
        .from('draw_state')
        .select('started')
        .eq('id', 1)
        .single();
      if (drawError) throw drawError;
      if (!drawState?.started) {
        setStatus({ drawStarted: false, hasAssignment: false });
        return;
      }

      const { data: assignment, error: assignmentError } = await supabase
        .from('assignments')
        .select('giver_id')
        .eq('giver_id', user.id)
        .maybeSingle();
      if (assignmentError) throw assignmentError;
      if (!assignment) {
        setStatus({ drawStarted: true, hasAssignment: false });
        return;
      }

      const { data: giftStatus, error: statusError } = await supabase.rpc('get_my_gift_status');
      if (statusError) throw statusError;
      setStatus({
        drawStarted: true,
        hasAssignment: true,
        myGiftStatus: giftStatus?.my_gift_status || (giftStatus?.my_gift_bought ? 'purchased' : 'not_started'),
        giftForMeStatus: giftStatus?.gift_for_me_status || (giftStatus?.gift_for_me_bought ? 'purchased' : 'not_started'),
      });
    } catch (err) {
      setError(err.message || 'Could not load gift status.');
    } finally {
      if (showLoading) setLoading(false);
    }
  };

  useEffect(() => {
    loadStatus(true);
    const timer = setInterval(() => loadStatus(false), 15000);
    return () => clearInterval(timer);
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen py-6 px-4 flex items-center justify-center">
        <p className="text-white/60">Loading gift status...</p>
      </div>
    );
  }

  const statusBadge = (value) => {
    const labels = {
      not_started: 'Not updated yet',
      shopee: 'Nasa Shopee pa',
      buying: 'Bumibili pa lang',
      purchased: 'Purchased',
    };
    const status = value || 'not_started';
    const colors = status === 'purchased'
      ? 'bg-emerald-100 text-emerald-950'
      : status === 'not_started'
        ? 'bg-amber-100 text-amber-950'
        : 'bg-sky-100 text-sky-950';

    return (
      <span className={`inline-flex rounded-lg px-3 py-1.5 text-sm font-bold ${colors}`}>
        {labels[status] || labels.not_started}
      </span>
    );
  };

  return (
    <main className="gift-status-page min-h-screen px-4 pt-2 pb-8">
      <div className="mx-auto max-w-[824px]">
        <div className="mb-8 text-center">
          <h1 className="text-3xl font-bold text-[#17324b]">My Gift Status</h1>
          <p className="mt-2 text-[#647b8e]">Track the gift you&rsquo;re giving and the gift coming to you.</p>
        </div>

        {error && (
          <div role="alert" className="mb-6 rounded-xl border border-red-400 bg-red-100 p-4 text-sm text-red-950">
            {error}
          </div>
        )}

        {!status?.drawStarted ? (
          <section className="card text-center">
            <h2 className="text-xl font-semibold text-white">The draw hasn&rsquo;t started</h2>
            <p className="mt-2 text-white/60">Your gift statuses will appear here after the organizer starts the draw.</p>
          </section>
        ) : !status?.hasAssignment ? (
          <section className="card text-center">
            <h2 className="text-xl font-semibold text-white">No draw assignment found</h2>
            <p className="mt-2 text-white/60">Ask the organizer to check the draw setup.</p>
          </section>
        ) : (
          <div className="gift-status-cards-wrap">
            <div className="grid gap-5 md:grid-cols-2">
              <section className="card gift-status-card">
                <img className="gift-status-portrait portrait-left" src="/gift-status-portrait-cutout.png" alt="" aria-hidden="true" />
                <p className="text-sm font-semibold uppercase tracking-wide text-[#718596]">Gift I&rsquo;m giving</p>
                <h2 className="mt-2 text-xl font-bold text-[#101820]">My purchase status</h2>
                <div className="mt-5">{statusBadge(status.myGiftStatus)}</div>
                <p className="mt-3 text-sm text-[#647b8e]">Update this status from the Draw page as you shop and purchase the gift.</p>
              </section>
              <section className="card gift-status-card">
                <img className="gift-status-portrait portrait-right" src="/gift-status-portrait-cutout.png" alt="" aria-hidden="true" />
                <p className="text-sm font-semibold uppercase tracking-wide text-[#718596]">Gift coming to me</p>
                <h2 className="mt-2 text-xl font-bold text-[#101820]">Incoming gift status</h2>
                <div className="mt-5">{statusBadge(status.giftForMeStatus)}</div>
                <p className="mt-3 text-sm text-[#647b8e]">The gift giver&rsquo;s name stays private.</p>
              </section>
            </div>
          </div>
        )}

        <p className="mx-auto mt-6 block w-fit rounded-full bg-white/80 px-3 py-2 text-xs text-[#647b8e] shadow-sm backdrop-blur-sm">Statuses refresh automatically every 15 seconds.</p>
      </div>
    </main>
  );
}
