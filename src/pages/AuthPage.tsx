import { useEffect, useState, type FormEvent } from 'react';
import { LoginForm, SmokeyBackground, type AuthMode } from '@/components/ui/login-form';
import { api } from '../services/api';
import type { Profile } from '../types';

interface AuthPageProps {
  initialMode?: AuthMode;
  onAuthenticated: (profile: Profile) => Promise<void>;
}

export function AuthPage({ initialMode = 'login', onAuthenticated }: AuthPageProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    setMode(initialMode);
    setError(null);
    setInfo(null);
  }, [initialMode]);

  const handleModeChange = (nextMode: AuthMode) => {
    setMode(nextMode);
    setError(null);
    if (nextMode !== 'login') {
      setInfo(null);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      if (mode === 'admin') {
        const res = await api.adminLogin({
          email: email.trim(),
          password,
        });
        await onAuthenticated(res.profile);
      } else if (mode === 'login') {
        const res = await api.login({
          email: email.trim(),
          password,
        });
        await onAuthenticated(res.profile);
      } else {
        if (password.length < 6) {
          throw new Error('Password must be at least 6 characters.');
        }
        const res = await api.register({
          full_name: fullName.trim(),
          email: email.trim(),
          password,
        });

        if (!res.needs_email_confirmation && res.profile) {
          await onAuthenticated(res.profile);
        } else {
          setInfo(
            res.message ||
              'Account created! Please check your email inbox and click the verification link, then sign in with your password.',
          );
          setMode('login');
          setPassword('');
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-[calc(100vh-4rem)] w-full flex items-center justify-center px-4 py-12 overflow-hidden">
      <SmokeyBackground color={mode === 'admin' ? '#0284C7' : '#0E7490'} backdropBlurAmount="sm" />
      <div className="relative z-10 w-full flex items-center justify-center">
        <LoginForm
          mode={mode}
          onModeChange={handleModeChange}
          fullName={fullName}
          onFullNameChange={setFullName}
          email={email}
          onEmailChange={setEmail}
          password={password}
          onPasswordChange={setPassword}
          loading={loading}
          error={error}
          info={info}
          onSubmit={handleSubmit}
        />
      </div>
    </div>
  );
}
