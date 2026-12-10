import { useState, type FormEvent } from 'react';
import { LoginForm, SmokeyBackground } from '@/components/ui/login-form';
import { api } from '../services/api';
import type { Profile } from '../types';

interface AuthPageProps {
  onAuthenticated: (profile: Profile) => Promise<void>;
}

export function AuthPage({ onAuthenticated }: AuthPageProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [campusId, setCampusId] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const handleModeChange = (nextMode: 'login' | 'register') => {
    setMode(nextMode);
    setError(null);
    if (nextMode === 'register') {
      setInfo(null);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const cleanCampusId = campusId.trim();
      if (mode === 'login') {
        const res = await api.login({
          email: email.trim(),
          password,
          campus_id: cleanCampusId || undefined,
        });
        await onAuthenticated(res.profile);
      } else {
        if (password.length < 6) {
          throw new Error('Password must be at least 6 characters.');
        }
        if (!cleanCampusId) {
          throw new Error('Please enter your Campus ID.');
        }
        const res = await api.register({
          full_name: fullName.trim(),
          campus_id: cleanCampusId,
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
      <SmokeyBackground color="#0E7490" backdropBlurAmount="sm" />
      <div className="relative z-10 w-full flex items-center justify-center">
        <LoginForm
          mode={mode}
          onModeChange={handleModeChange}
          fullName={fullName}
          onFullNameChange={setFullName}
          campusId={campusId}
          onCampusIdChange={setCampusId}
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
