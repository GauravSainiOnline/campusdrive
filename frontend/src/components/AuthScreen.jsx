import { useState } from 'react';
import { apiRequest } from '../api';

export default function AuthScreen({ onAuthenticated }) {
  const [mode, setMode] = useState('login'); // 'login' | 'register' | 'join'
  const [tenantName, setTenantName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      let data;
      if (mode === 'login') {
        data = await apiRequest('/api/auth/login', {
          method: 'POST',
          body: { email, password },
        });
      } else if (mode === 'register') {
        data = await apiRequest('/api/auth/register-tenant', {
          method: 'POST',
          body: { tenantName, name, email, password },
        });
      } else {
        data = await apiRequest('/api/auth/join-tenant', {
          method: 'POST',
          body: { inviteCode, name, email, password },
        });
      }
      onAuthenticated(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-layout">
      <div className="auth-card">
        <div className="auth-header">
          <span className="pill">CampusDrive · Multi-Tenant SaaS Vault</span>
          <h1>Shared Club &amp; Department Storage</h1>
          <p className="muted">
            Private workspace per ABES club or department · 15 MB quota · Cloud object storage
          </p>
        </div>

        <div className="tablist" role="tablist" aria-label="Authentication options">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className="tab-btn"
            onClick={() => {
              setMode('login');
              setError('');
            }}
          >
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            className="tab-btn"
            onClick={() => {
              setMode('register');
              setError('');
            }}
          >
            Create Tenant
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'join'}
            className="tab-btn"
            onClick={() => {
              setMode('join');
              setError('');
            }}
          >
            Join via Code
          </button>
        </div>

        {error && (
          <div className="alert error" role="alert">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="auth-form">
          {mode === 'register' && (
            <div className="field">
              <label htmlFor="tenant-name">Club / Department Name *</label>
              <input
                id="tenant-name"
                name="tenantName"
                type="text"
                required
                placeholder="e.g. ABES Robotics Club"
                value={tenantName}
                onChange={(e) => setTenantName(e.target.value)}
              />
            </div>
          )}

          {mode === 'join' && (
            <div className="field">
              <label htmlFor="invite-code">Tenant Invite Code *</label>
              <input
                id="invite-code"
                name="inviteCode"
                type="text"
                required
                autoCorrect="off"
                autoCapitalize="characters"
                spellCheck={false}
                placeholder="e.g. A1B2C3D4"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
              />
            </div>
          )}

          {mode !== 'login' && (
            <div className="field">
              <label htmlFor="full-name">Your Full Name *</label>
              <input
                id="full-name"
                name="name"
                type="text"
                autoComplete="name"
                required
                placeholder="e.g. Gaurav Saini"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
          )}

          <div className="field">
            <label htmlFor="email">Email Address *</label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              required
              placeholder="name@abes.ac.in"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div className="field">
            <div className="label-row">
              <label htmlFor="password">Password *</label>
              <button
                type="button"
                className="link-btn"
                aria-pressed={showPassword}
                onClick={() => setShowPassword((prev) => !prev)}
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
            <input
              id="password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              minLength={6}
              required
              placeholder="Minimum 6 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          <button type="submit" className="btn primary full" disabled={loading}>
            {loading
              ? 'Please wait...'
              : mode === 'login'
                ? 'Sign In to Workspace'
                : mode === 'register'
                  ? 'Create Tenant & Owner Account'
                  : 'Join Tenant as Member'}
          </button>
        </form>
      </div>
    </div>
  );
}
