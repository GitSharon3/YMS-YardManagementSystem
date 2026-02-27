
import { type FormEvent, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import * as passwordResetApi from '../../api/passwordReset';
import './ForgotPassword.css';

type Step = 'email' | 'otp' | 'reset' | 'done';

function FieldIconMail() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path
        d="M4 6h16v12H4V6Z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="m4 7 8 6 8-6"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function FieldIconKey() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path
        d="M7.5 14a4.5 4.5 0 1 1 4.22-6.06L22 8v4h-3v3h-3v3h-4.28A4.5 4.5 0 0 1 7.5 14Z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function FieldIconLock() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path
        d="M17 11V8a5 5 0 0 0-10 0v3"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M7 11h10a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2Z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function isValidEmail(email: string): boolean {
  const trimmed = email.trim();
  if (!trimmed) return false;
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(trimmed);
}

function normalizeOtp(input: string): string {
  return input.replace(/\D/g, '').slice(0, 6);
}

export default function ForgotPassword() {
  const navigate = useNavigate();

  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const canRequestOtp = useMemo(() => isValidEmail(email) && !loading, [email, loading]);
  const canVerifyOtp = useMemo(() => otp.trim().length === 6 && !loading, [otp, loading]);
  const canReset = useMemo(() => {
    if (loading) return false;
    if (otp.trim().length !== 6) return false;
    if (!newPassword || newPassword.length < 6) return false;
    if (newPassword !== confirmPassword) return false;
    return true;
  }, [otp, newPassword, confirmPassword, loading]);

  async function onRequestOtp(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);

    if (!isValidEmail(email)) {
      setError('Please enter a valid email address.');
      return;
    }

    setLoading(true);
    try {
      const res = await passwordResetApi.requestOtp({ email: email.trim() });
      setMessage(res.message || 'OTP sent.');
      setStep('otp');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to request OTP.');
    } finally {
      setLoading(false);
    }
  }

  async function onResendOtp() {
    setError(null);
    setMessage(null);

    if (!isValidEmail(email)) {
      setError('Please enter a valid email address.');
      return;
    }

    setLoading(true);
    try {
      const res = await passwordResetApi.requestOtp({ email: email.trim() });
      setMessage(res.message || 'OTP sent.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to resend OTP.');
    } finally {
      setLoading(false);
    }
  }

  async function onVerifyOtp(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);

    if (otp.trim().length !== 6) {
      setError('OTP must be a 6-digit code.');
      return;
    }

    setLoading(true);
    try {
      const res = await passwordResetApi.verifyOtp({ email: email.trim(), otp: otp.trim() });
      setMessage(res.message || 'OTP verified.');
      setStep('reset');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to verify OTP.');
    } finally {
      setLoading(false);
    }
  }

  async function onResetPassword(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);

    if (newPassword !== confirmPassword) {
      setError('Confirm password does not match.');
      return;
    }

    setLoading(true);
    try {
      const res = await passwordResetApi.resetPassword({
        email: email.trim(),
        otp: otp.trim(),
        newPassword,
        confirmPassword,
      });

      setMessage(res.message || 'Password updated.');
      setStep('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset password.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="forgotShell">
      <div className="forgotCard" role="region" aria-label="Forgot password">
        <div className="forgotHeader">
          <div className="forgotTitle">Forgot Password</div>
          <div className="forgotSub">
            {step === 'email' && 'Enter your email to receive a 6-digit OTP.'}
            {step === 'otp' && 'Check your email and enter the OTP to continue.'}
            {step === 'reset' && 'Set a new password for your account.'}
            {step === 'done' && 'Password updated. You can login now.'}
          </div>
        </div>

        {error && <div className="errorBanner" role="alert">{error}</div>}
        {message && <div className="successBanner" role="status">{message}</div>}

        {step === 'email' && (
          <form className="forgotForm" onSubmit={onRequestOtp}>
            <div>
              <div className="fieldLabel">Email</div>
              <div className="fieldBar">
                <div className="fieldIcon" aria-hidden>
                  <FieldIconMail />
                </div>
                <input
                  className="fieldInput"
                  inputMode="email"
                  autoComplete="email"
                  placeholder="Enter your Email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
            </div>

            <button className="primaryBtn" type="submit" disabled={!canRequestOtp} aria-busy={loading}>
              {loading ? 'Sending…' : 'Send OTP'}
            </button>

            <div className="linkRow">
              <a className="link" href="#" onClick={(e) => { e.preventDefault(); navigate('/login'); }}>
                Back to Login
              </a>
            </div>
          </form>
        )}

        {step === 'otp' && (
          <form className="forgotForm" onSubmit={onVerifyOtp}>
            <div>
              <div className="fieldLabel">Email</div>
              <div className="fieldBar">
                <div className="fieldIcon" aria-hidden>
                  <FieldIconMail />
                </div>
                <input className="fieldInput" value={email} readOnly />
              </div>
            </div>

            <div>
              <div className="fieldLabel">OTP</div>
              <div className="fieldBar">
                <div className="fieldIcon" aria-hidden>
                  <FieldIconKey />
                </div>
                <input
                  className="fieldInput"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="6-digit OTP"
                  value={otp}
                  onChange={(e) => setOtp(normalizeOtp(e.target.value))}
                />
              </div>
            </div>

            <button className="primaryBtn" type="submit" disabled={!canVerifyOtp} aria-busy={loading}>
              {loading ? 'Verifying…' : 'Verify OTP'}
            </button>

            <button
              className="primaryBtn"
              type="button"
              disabled={!isValidEmail(email) || loading}
              onClick={() => {
                setError(null);
                setMessage(null);
                void onResendOtp();
              }}
            >
              Resend OTP
            </button>

            <div className="linkRow">
              <a
                className="link"
                href="#"
                onClick={(e) => {
                  e.preventDefault();
                  setStep('email');
                  setOtp('');
                  setError(null);
                  setMessage(null);
                }}
              >
                Change email
              </a>
            </div>
          </form>
        )}

        {step === 'reset' && (
          <form className="forgotForm" onSubmit={onResetPassword}>
            <div>
              <div className="fieldLabel">New Password</div>
              <div className="fieldBar">
                <div className="fieldIcon" aria-hidden>
                  <FieldIconLock />
                </div>
                <input
                  className="fieldInput"
                  type="password"
                  autoComplete="new-password"
                  placeholder="New password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </div>
            </div>

            <div>
              <div className="fieldLabel">Confirm Password</div>
              <div className="fieldBar">
                <div className="fieldIcon" aria-hidden>
                  <FieldIconLock />
                </div>
                <input
                  className="fieldInput"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Confirm password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
              </div>
            </div>

            <button className="primaryBtn" type="submit" disabled={!canReset} aria-busy={loading}>
              {loading ? 'Updating…' : 'Update Password'}
            </button>

            <div className="linkRow">
              <a className="link" href="#" onClick={(e) => { e.preventDefault(); navigate('/login'); }}>
                Back to Login
              </a>
            </div>
          </form>
        )}

        {step === 'done' && (
          <div className="forgotForm">
            <button className="primaryBtn" type="button" onClick={() => navigate('/login')}>
              Go to Login
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
