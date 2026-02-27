import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import './LoginPage.css';

interface ValidationError {
  field: 'email' | 'password' | 'twoFactorCode';
  message: string;
}

function FieldIconUser() {
  return (
    <svg className="fieldIconSvg" width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <g className="iconGroup">
        <path
          className="iconPath"
          d="M20 21a8 8 0 0 0-16 0"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle
          className="iconCircle"
          cx="12"
          cy="8"
          r="4"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
}

function FieldIconLock() {
  return (
    <svg className="fieldIconSvg" width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <g className="iconGroup">
        <path
          className="iconLockBody"
          d="M7 11h10a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2Z"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          className="iconLockShackle"
          d="M17 11V8a5 5 0 0 0-10 0v3"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle
          className="iconLockKeyhole"
          cx="12"
          cy="16"
          r="1.5"
          fill="currentColor"
        />
      </g>
    </svg>
  );
}

export default function LoginPage() {
  const navigate = useNavigate();
  const { login, verifyTwoFactor } = useAuth();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  
  // 2FA state
  const [requiresTwoFactor, setRequiresTwoFactor] = useState(false);
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [userId, setUserId] = useState<string>('');

  const [submitting, setSubmitting] = useState(false);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<ValidationError[]>([]);

  const validateEmail = (email: string): string | null => {
    if (!email.trim()) return 'Email or username is required.';
    if (email.length > 254) return 'Email or username cannot exceed 254 characters.';
    if (email.includes('@')) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email)) return 'Please enter a valid email address.';
    }
    return null;
  };

  const validatePassword = (password: string): string | null => {
    if (!password.trim()) return 'Password is required.';
    if (password.length < 6) return 'Password must be at least 6 characters long.';
    if (password.length > 200) return 'Password cannot exceed 200 characters.';
    return null;
  };

  const validateForm = (): boolean => {
    const errors: ValidationError[] = [];
    
    const emailError = validateEmail(identifier);
    if (emailError) errors.push({ field: 'email', message: emailError });
    
    const passwordError = validatePassword(password);
    if (passwordError) errors.push({ field: 'password', message: passwordError });
    
    setFieldErrors(errors);
    return errors.length === 0;
  };

  const getFieldError = (field: 'email' | 'password' | 'twoFactorCode'): string | null => {
    const error = fieldErrors.find(e => e.field === field);
    return error?.message || null;
  };

  const handleIdentifierChange = (value: string) => {
    setIdentifier(value);
    setFieldErrors(prev => prev.filter(e => e.field !== 'email'));
    setGeneralError(null);
  };

  const handlePasswordChange = (value: string) => {
    setPassword(value);
    setFieldErrors(prev => prev.filter(e => e.field !== 'password'));
    setGeneralError(null);
  };

  const handleTwoFactorChange = (value: string) => {
    setTwoFactorCode(value.replace(/\D/g, '').slice(0, 6));
    setFieldErrors(prev => prev.filter(e => e.field !== 'twoFactorCode'));
    setGeneralError(null);
  };

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    
    if (requiresTwoFactor) {
      // Handle 2FA verification
      if (twoFactorCode.length !== 6) {
        setFieldErrors([{ field: 'twoFactorCode', message: 'Please enter the 6-digit verification code' }]);
        return;
      }
      
      setSubmitting(true);
      setGeneralError(null);
      
      try {
        await verifyTwoFactor(userId, twoFactorCode, remember);
        navigate('/app', { replace: true });
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : 'Invalid verification code';
        setFieldErrors([{ field: 'twoFactorCode', message: errorMessage }]);
      } finally {
        setSubmitting(false);
      }
      return;
    }
    
    if (!validateForm()) {
      return;
    }
    
    setSubmitting(true);
    setGeneralError(null);

    try {
      await login(identifier, password, remember);
      navigate('/app', { replace: true });
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'An unexpected error occurred.';
      
      // Check if 2FA is required
      if (errorMessage === '2FA_REQUIRED') {
        // Get stored 2FA pending data
        const pendingData = sessionStorage.getItem('2fa_pending');
        if (pendingData) {
          const { userId: storedUserId } = JSON.parse(pendingData);
          setUserId(storedUserId);
          setRequiresTwoFactor(true);
          setTwoFactorCode('');
          setGeneralError(null);
        } else {
          setGeneralError('Two-factor authentication required but session expired. Please try again.');
        }
      } else if (errorMessage.toLowerCase().includes('email') || errorMessage.toLowerCase().includes('username')) {
        setFieldErrors([{ field: 'email', message: errorMessage }]);
      } else if (errorMessage.toLowerCase().includes('password')) {
        setFieldErrors([{ field: 'password', message: errorMessage }]);
      } else {
        setGeneralError(errorMessage);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="login-page">
      <div className="login-container">
        <div className="login-card">
          <div className="login-header">
            <div className="login-logo">
              <div className="login-logo-icon">
                <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <path d="M12 2L2 7L12 12L22 7L12 2Z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                  <path d="M2 17L12 22L22 17" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                  <path d="M2 12L12 17L22 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </div>
              <div className="login-logo-text">YMS</div>
            </div>
            <div className="login-title">Yard Management System</div>
            <div className="login-subtitle">
              {requiresTwoFactor ? 'Enter verification code' : 'Sign in to your account'}
            </div>
          </div>

          <form className="login-form" onSubmit={onSubmit}>
            {!requiresTwoFactor && (
              <>
                <div className="input-group">
                  <label className="input-label">Email or Username</label>
                  <div className={`input-wrapper ${getFieldError('email') ? 'error' : ''}`}>
                    <div className="input-icon" aria-hidden>
                      <FieldIconUser />
                    </div>
                    <input
                      className="input-field"
                      inputMode="email"
                      autoComplete="username"
                      placeholder="Email ID or Username"
                      value={identifier}
                      onChange={(e) => handleIdentifierChange(e.target.value)}
                      aria-invalid={!!getFieldError('email')}
                      aria-describedby={getFieldError('email') ? 'email-error' : undefined}
                    />
                  </div>
                  {getFieldError('email') && (
                    <div id="email-error" className="input-error" role="alert">
                      {getFieldError('email')}
                    </div>
                  )}
                </div>

                <div className="input-group">
                  <label className="input-label">Password</label>
                  <div className={`input-wrapper ${getFieldError('password') ? 'error' : ''}`}>
                    <div className="input-icon" aria-hidden>
                      <FieldIconLock />
                    </div>
                    <input
                      className="input-field"
                      type="password"
                      autoComplete="current-password"
                      placeholder="Password"
                      value={password}
                      onChange={(e) => handlePasswordChange(e.target.value)}
                      aria-invalid={!!getFieldError('password')}
                      aria-describedby={getFieldError('password') ? 'password-error' : undefined}
                    />
                  </div>
                  {getFieldError('password') && (
                    <div id="password-error" className="input-error" role="alert">
                      {getFieldError('password')}
                    </div>
                  )}
                </div>

                <div className="login-options">
                  <label className="remember-me">
                    <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
                    <span>Remember me</span>
                  </label>

                  <a className="forgot-link" href="#" onClick={(e) => { e.preventDefault(); navigate('/forgot-password'); }}>
                    Forgot Password?
                  </a>
                </div>
              </>
            )}

            {requiresTwoFactor && (
              <>
                <div className="info-banner">
                  A 6-digit verification code has been sent to your email. Please enter it below.
                </div>

                <div className="input-group">
                  <label className="input-label">Verification Code</label>
                  <div className={`input-wrapper ${getFieldError('twoFactorCode') ? 'error' : ''}`}>
                    <input
                      className="input-field two-factor-input"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      placeholder="000000"
                      value={twoFactorCode}
                      onChange={(e) => handleTwoFactorChange(e.target.value)}
                      maxLength={6}
                      autoFocus
                      aria-invalid={!!getFieldError('twoFactorCode')}
                      aria-describedby={getFieldError('twoFactorCode') ? '2fa-error' : undefined}
                    />
                  </div>
                  {getFieldError('twoFactorCode') && (
                    <div id="2fa-error" className="input-error" role="alert">
                      {getFieldError('twoFactorCode')}
                    </div>
                  )}
                </div>
              </>
            )}

            {generalError && <div className="error-banner" role="alert">{generalError}</div>}

            <div className="login-button-wrap">
              <button
                className={`login-button ${submitting ? 'loading' : ''}`}
                type="submit"
                disabled={submitting || (!requiresTwoFactor && (!identifier.trim() || !password)) || (requiresTwoFactor && twoFactorCode.length !== 6)}
              >
                {submitting ? 'Signing In…' : requiresTwoFactor ? 'Verify' : 'Login'}
              </button>
              
              {requiresTwoFactor && (
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => {
                    setRequiresTwoFactor(false);
                    setTwoFactorCode('');
                    setUserId('');
                    setGeneralError(null);
                    setFieldErrors([]);
                    sessionStorage.removeItem('2fa_pending');
                  }}
                  disabled={submitting}
                >
                  Back to login
                </button>
              )}
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}