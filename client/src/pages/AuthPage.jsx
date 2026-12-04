import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';

export default function AuthPage({ isPasswordRecovery: recoveryEvent = false, onRecoveryComplete = () => {} }) {
  const [tab, setTab] = useState('signin'); // 'signin' | 'signup'
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [resetSuccess, setResetSuccess] = useState(null);
  const [confirmationPending, setConfirmationPending] = useState(false);
  const [confirmationEmail, setConfirmationEmail] = useState('');
  const [resendCountdown, setResendCountdown] = useState(0);
  const [emailConfirmationRequired, setEmailConfirmationRequired] = useState(false);
  const [isResetMode, setIsResetMode] = useState(false);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    const pendingEmail = localStorage.getItem('wishlist-pending-confirmation-email');
    if (pendingEmail) {
      setConfirmationEmail(pendingEmail);
      setSignUpEmail(pendingEmail);
      setConfirmationPending(true);
      setTab('signup');
    }
  }, []);

  useEffect(() => {
    if ((!confirmationPending && !emailConfirmationRequired) || !confirmationEmail) return undefined;
    const cooldownKey = `wishlist-confirmation-cooldown:${confirmationEmail.trim().toLowerCase()}`;
    const updateCountdown = () => {
      const availableAt = Number(localStorage.getItem(cooldownKey) || 0);
      setResendCountdown(Math.max(0, Math.ceil((availableAt - Date.now()) / 1000)));
    };
    updateCountdown();
    const timer = setInterval(updateCountdown, 1000);
    return () => clearInterval(timer);
  }, [confirmationPending, emailConfirmationRequired, confirmationEmail]);

  useEffect(() => {
    if (recoveryEvent) {
      setIsPasswordRecovery(true);
      setIsResetMode(false);
    }
  }, [recoveryEvent]);

  useEffect(() => {
    const linkParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const errorCode = linkParams.get('error_code');

    if (errorCode) {
      setIsResetMode(true);
      setError(
        errorCode === 'otp_expired'
          ? 'This password reset link has expired or was already used. Request a new one below.'
          : linkParams.get('error_description') || 'This password reset link is invalid. Request a new one below.'
      );
      window.history.replaceState({}, document.title, window.location.pathname + window.location.search);
    }

    if (linkParams.get('type') === 'recovery') {
      setIsPasswordRecovery(true);
    }
  }, []);
  // Sign in form state
  const [signInEmail, setSignInEmail] = useState('');
  const [signInPassword, setSignInPassword] = useState('');

  // Sign up form state
  const [signUpName, setSignUpName] = useState('');
  const [signUpEmail, setSignUpEmail] = useState('');
  const [signUpPassword, setSignUpPassword] = useState('');
  const [signUpConfirm, setSignUpConfirm] = useState('');
  const [showSignUpPassword, setShowSignUpPassword] = useState(false);
  const [showSignUpConfirm, setShowSignUpConfirm] = useState(false);

  const validateEmail = (email) => {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  };

  const handleSignIn = async (e) => {
    e.preventDefault();
    setError(null);
    setEmailConfirmationRequired(false);
    setLoading(true);

    try {
      const { error: err } = await supabase.auth.signInWithPassword({
        email: signInEmail,
        password: signInPassword,
      });

      if (err) {
        const isEmailUnconfirmed = err.code === 'email_not_confirmed' || /email not confirmed/i.test(err.message || '');
        if (isEmailUnconfirmed) {
          setConfirmationEmail(signInEmail.trim());
          setEmailConfirmationRequired(true);
          setError('Email not confirmed. Request a confirmation email below, then check your Spam/Junk folder.');
        } else {
          let msg = err.message;
          if (err.message.includes('Invalid login')) {
            msg = 'Email or password is wrong. Try again.';
          }
          setError(msg);
        }
      } else {
        setEmailConfirmationRequired(false);
        const pendingEmail = localStorage.getItem('wishlist-pending-confirmation-email');
        if (pendingEmail) {
          localStorage.removeItem(`wishlist-confirmation-cooldown:${pendingEmail.trim().toLowerCase()}`);
          localStorage.removeItem('wishlist-pending-confirmation-email');
        }
        navigate('/join');
      }
    } catch (err) {
      setError(err.message || 'Sign in failed');
    } finally {
      setLoading(false);
    }
  };

  const handleSignUp = async (e) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    if (!signUpName.trim()) {
      setError('Display name is required.');
      setLoading(false);
      return;
    }
    if (!validateEmail(signUpEmail)) {
      setError('Please enter a valid email address.');
      setLoading(false);
      return;
    }
    if (signUpPassword.length < 6) {
      setError('Password must be at least 6 characters.');
      setLoading(false);
      return;
    }
    if (signUpPassword !== signUpConfirm) {
      setError('Passwords do not match.');
      setLoading(false);
      return;
    }

    const pendingEmail = localStorage.getItem('wishlist-pending-confirmation-email');
    if (pendingEmail && pendingEmail.trim().toLowerCase() === signUpEmail.trim().toLowerCase()) {
      setConfirmationEmail(pendingEmail);
      setConfirmationPending(true);
      setTab('signup');
      setResetSuccess('This account was already created. Use the resend button after the countdown to request another confirmation email.');
      setLoading(false);
      return;
    }

    try {
      const { error: err, data } = await supabase.auth.signUp({
        email: signUpEmail,
        password: signUpPassword,
        options: {
          data: {
            display_name: signUpName.trim(),
          },
        },
      });

      if (err) {
        let msg = err.message;
        if (err.message.includes('already registered') || err.message.includes('already exists')) {
          msg = "That email's already registered. Sign in instead.";
        }
        setError(msg);
      } else {
        if (data.user && !data.session) {
          setError(null);
          const email = signUpEmail.trim();
          const cooldownKey = `wishlist-confirmation-cooldown:${email.toLowerCase()}`;
          localStorage.setItem('wishlist-pending-confirmation-email', email);
          localStorage.setItem(cooldownKey, String(Date.now() + 120_000));
          setConfirmationEmail(email);
          setConfirmationPending(true);
          setResetSuccess('Account created! Check your Spam/Junk folder for the confirmation email from LEO BOT <noreplyteam@leopatrickpogi.site>. This is the only email you need to confirm your account.');
        } else {
          navigate('/join');
        }
      }
    } catch (err) {
      setError(err.message || 'Sign up failed');
    } finally {
      setLoading(false);
    }
  };

  const resendConfirmationEmail = async () => {
    if (!confirmationEmail || loading) return;
    const cooldownKey = `wishlist-confirmation-cooldown:${confirmationEmail.trim().toLowerCase()}`;
    const availableAt = Number(localStorage.getItem(cooldownKey) || 0);
    if (availableAt > Date.now()) {
      setResendCountdown(Math.ceil((availableAt - Date.now()) / 1000));
      return;
    }
    setError(null);
    setResetSuccess(null);
    setLoading(true);
    localStorage.setItem(cooldownKey, String(Date.now() + 120_000));
    try {
      const { error: resendError } = await supabase.auth.resend({ type: 'signup', email: confirmationEmail });
      if (resendError) throw resendError;
      setResetSuccess('A new confirmation email was sent. Check your Spam/Junk folder for LEO BOT <noreplyteam@leopatrickpogi.site>.');
    } catch (err) {
      setError(err.message || 'Could not resend the confirmation email.');
    } finally {
      setLoading(false);
    }
  };

  const returnToSignInFromConfirmation = () => {
    setConfirmationPending(false);
    setTab('signin');
    setError(null);
    setResetSuccess(null);
  };

  const openResetForm = () => {
    setIsResetMode(true);
    setError(null);
    setResetSuccess(null);
  };

  const returnToSignIn = () => {
    setIsResetMode(false);
    setError(null);
    setResetSuccess(null);
  };

  const handleForgotPassword = async (e) => {
    e.preventDefault();
    setError(null);
    setResetSuccess(null);
    if (!validateEmail(signInEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    setResetSuccess(null);
    setLoading(true);

    try {
      const { error: err } = await supabase.auth.resetPasswordForEmail(signInEmail, {
        redirectTo: `${window.location.origin}/auth`,
      });

      if (err) {
        setError(err.message);
        setResetSuccess(null);
      } else {
        setError(null);
        setResetSuccess('Password reset email sent. Check your inbox.');
      }
    } catch (err) {
      setError(err.message || 'Failed to send reset email');
      setResetSuccess(null);
    } finally {
      setLoading(false);
    }
  };

  const handleSetNewPassword = async (e) => {
    e.preventDefault();
    setError(null);
    setResetSuccess(null);

    if (newPassword.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
      if (updateError) throw updateError;

      await supabase.auth.signOut();
      onRecoveryComplete();
      setIsPasswordRecovery(false);
      setIsResetMode(false);
      setSignInPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setResetSuccess('Password updated. Sign in with your new password.');
    } catch (err) {
      setError(err.message || 'Failed to update password');
    } finally {
      setLoading(false);
    }
  };
  return (
    <div className="auth-page min-h-screen flex flex-col items-center justify-center px-4 sm:px-6 lg:px-8">
      <div className="relative flex w-full max-w-[1400px] justify-center">
        <div className="card-peek relative z-10 w-full max-w-sm rounded-2xl border border-white/70 bg-white/90 p-6 shadow-xl backdrop-blur-sm">
        {/* Header */}
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-white mb-2 tracking-tight">
            Gift Exchange 2026
          </h1>
          <p className="text-white/60">A joyful gift exchange for Team Jen</p>
        </div>

        {/* Error message */}
        {error && (
          <div className="bg-red/10 border border-red/50 text-red rounded-lg p-3 mb-6 text-sm">
            {error}
          </div>
        )}

        {emailConfirmationRequired && !confirmationPending && (
          <div className="mb-6 rounded-xl border border-amber-300/50 bg-amber-100/10 p-4">
            <p className="mb-3 text-base font-bold leading-relaxed text-white">
              Resend a confirmation link to <span className="break-all rounded bg-black/20 px-1 text-amber-200">{confirmationEmail}</span>.
            </p>
            <button
              type="button"
              onClick={resendConfirmationEmail}
              disabled={loading || resendCountdown > 0}
              className="w-full rounded-lg bg-amber-300 px-4 py-3 text-sm font-extrabold text-amber-950 shadow-md transition-colors hover:bg-amber-200 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading
                ? 'Sending confirmation email...'
                : resendCountdown > 0
                  ? `Resend available in ${resendCountdown}s`
                  : 'Resend confirmation email'}
            </button>
          </div>
        )}

        {/* Reset success message */}
        {resetSuccess && (
          <div className="bg-festive-green/10 border border-festive-green/20 text-festive-green rounded-lg p-3 mb-6 text-sm">
            {resetSuccess}
          </div>
        )}

        {/* Tabs */}
        {!isResetMode && !isPasswordRecovery && !confirmationPending && <div className="flex mb-6 bg-white/5 rounded-xl p-1">
          <button
            onClick={() => setTab('signin')}
            className={`flex-1 py-2 rounded-lg font-medium transition-colors ${
              tab === 'signin'
                ? 'bg-white text-black shadow-sm'
                : 'text-white/70 hover:text-white'
            }`}
          >
            Sign in
          </button>
          <button
            onClick={() => setTab('signup')}
            className={`flex-1 py-2 rounded-lg font-medium transition-colors ${
              tab === 'signup'
                ? 'bg-white text-black shadow-sm'
                : 'text-white/70 hover:text-white'
            }`}
          >
            Create account
          </button>
        </div>}

        {isPasswordRecovery ? (
          <form onSubmit={handleSetNewPassword} className="space-y-4">
            <div>
              <label className="label-text">New password</label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="At least 6 characters"
                className="input-field"
                autoComplete="new-password"
                minLength={6}
                required
                disabled={loading}
              />
            </div>
            <div>
              <label className="label-text">Confirm new password</label>
              <input
                type="password"
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                placeholder="Re-enter your new password"
                className="input-field"
                autoComplete="new-password"
                minLength={6}
                required
                disabled={loading}
              />
            </div>
            <button type="submit" disabled={loading} className="btn-primary">
              {loading ? 'Updating password...' : 'Update password'}
            </button>
          </form>
        ) : confirmationPending ? (
          <div className="card space-y-5 text-center">
            <h2 className="text-xl font-bold text-white">Confirm your email</h2>
            <p className="text-white/70">
              We sent a confirmation link to <span className="font-semibold text-white">{confirmationEmail}</span> from LEO BOT &lt;noreplyteam@leopatrickpogi.site&gt;. Check your Spam/Junk folder.
            </p>
            <button
              type="button"
              onClick={resendConfirmationEmail}
              disabled={loading || resendCountdown > 0}
              className="btn-primary w-full disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading
                ? 'Sending confirmation email...'
                : resendCountdown > 0
                  ? `Resend available in ${resendCountdown}s`
                  : 'Resend confirmation email'}
            </button>
            <button
              type="button"
              onClick={returnToSignInFromConfirmation}
              className="w-full py-2 text-sm font-semibold text-white/70 hover:text-white"
            >
              Back to sign in
            </button>
          </div>
        ) : tab === 'signin' ? (
          <form onSubmit={isResetMode ? handleForgotPassword : handleSignIn} className="space-y-4">
            <div>
              <label className="label-text">Email</label>
              <input
                type="email"
                value={signInEmail}
                onChange={(e) => { setSignInEmail(e.target.value); setEmailConfirmationRequired(false); }}
                placeholder="you@example.com"
                className="input-field"
                disabled={loading}
              />
            </div>

            {!isResetMode && <div>
              <label className="label-text">Password</label>
              <input
                type="password"
                value={signInPassword}
                onChange={(e) => setSignInPassword(e.target.value)}
                placeholder="••••••••"
                className="input-field"
                disabled={loading}
              />
            </div>}

            {!isResetMode && <div className="text-right">
              <button
                type="button"
                onClick={openResetForm}
                disabled={loading}
                className="text-xs text-festive-gold hover:text-amber-400 underline"
              >
                Forgot password
              </button>
            </div>}

            <button
              type="submit"
              disabled={loading}
              className={`btn-primary ${loading ? 'opacity-50 cursor-not-allowed' : ''}`}
            >
              {loading ? (isResetMode ? 'Sending email...' : 'Signing in...') : (isResetMode ? 'Send reset email' : 'Sign in')}
            </button>
            {isResetMode && <button type="button" onClick={returnToSignIn} className="w-full py-2 text-sm text-white/70 hover:text-white">Back to sign in</button>}
          </form>
        ) : (
          <form onSubmit={handleSignUp} className="space-y-4">
            <div>
              <label className="label-text">Display name</label>
              <input
                type="text"
                value={signUpName}
                onChange={(e) => setSignUpName(e.target.value)}
                placeholder="Your name"
                className="input-field"
                disabled={loading}
              />
            </div>

            <div>
              <label className="label-text">Email</label>
              <input
                type="email"
                value={signUpEmail}
                onChange={(e) => setSignUpEmail(e.target.value)}
                placeholder="you@example.com"
                className="input-field"
                disabled={loading}
              />
            </div>

            <div>
              <label className="label-text">Password</label>
              <div className="relative">
                <input
                  type={showSignUpPassword ? 'text' : 'password'}
                  value={signUpPassword}
                  onChange={(e) => setSignUpPassword(e.target.value)}
                  placeholder="••••••••"
                  className="input-field pr-20"
                  disabled={loading}
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  onClick={() => setShowSignUpPassword(!showSignUpPassword)}
                  aria-label={showSignUpPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showSignUpPassword}
                  className="absolute inset-y-0 right-3 my-auto h-8 rounded-md px-2 text-sm font-bold text-festive-gold hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-festive-gold"
                >
                  {showSignUpPassword ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>

            <div>
              <label className="label-text">Confirm password</label>
              <div className="relative">
                <input
                  type={showSignUpConfirm ? 'text' : 'password'}
                  value={signUpConfirm}
                  onChange={(e) => setSignUpConfirm(e.target.value)}
                  placeholder="••••••••"
                  className="input-field pr-20"
                  disabled={loading}
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  onClick={() => setShowSignUpConfirm(!showSignUpConfirm)}
                  aria-label={showSignUpConfirm ? 'Hide confirm password' : 'Show confirm password'}
                  aria-pressed={showSignUpConfirm}
                  className="absolute inset-y-0 right-3 my-auto h-8 rounded-md px-2 text-sm font-bold text-festive-gold hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-festive-gold"
                >
                  {showSignUpConfirm ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className={`btn-primary ${loading ? 'opacity-50 cursor-not-allowed' : ''}`}
            >
              {loading ? 'Creating account...' : 'Create account'}
            </button>
          </form>
        )}
        </div>
      </div>
    </div>
  );
}



