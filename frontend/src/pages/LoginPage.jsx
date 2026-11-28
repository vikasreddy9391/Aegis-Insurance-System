import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { loginUser } from '../api';

export default function LoginPage({ onLoginSuccess }) {
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const navigate = useNavigate();

  const handleLogin = async (e) => {
    e.preventDefault();
    const trimmedId = loginId.trim();

    if (!trimmedId || !password) {
      setErrorMessage('Please enter both your Login ID and Password.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage('');

    try {
      const authData = await loginUser(trimmedId, password);
      const user = {
        id: authData.id,
        loginId: authData.loginId,
        name: authData.name,
        email: authData.email,
        role: authData.role,
        token: authData.token,
      };
      if (onLoginSuccess) onLoginSuccess(user);

      if (authData.role === 'ADMIN') {
        navigate('/admin');
      } else {
        navigate('/customer');
      }
    } catch (err) {
      setErrorMessage(err.message || 'Invalid Login ID or password.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleQuickFill = (id, pwd) => {
    setLoginId(id);
    setPassword(pwd);
    setErrorMessage('');
  };

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-header">
          <div className="login-icon-badge">🛡️</div>
          <h2>Aegis Assurance Portal</h2>
          <p>Sign in with your authorized Login ID and Password</p>
        </div>

        {errorMessage && (
          <div className="error-banner" style={{ marginBottom: '20px' }}>
            <span>⚠️</span>
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleLogin} className="login-form">
          <div className="form-group">
            <label htmlFor="login-id-input">Login ID</label>
            <input
              id="login-id-input"
              type="text"
              className="input-field"
              placeholder="Enter your Login ID"
              value={loginId}
              onChange={(e) => {
                setLoginId(e.target.value);
                if (errorMessage) setErrorMessage('');
              }}
              autoFocus
            />
          </div>

          <div className="form-group">
            <label htmlFor="login-password-input">Password</label>
            <input
              id="login-password-input"
              type="password"
              className="input-field"
              placeholder="Enter your password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (errorMessage) setErrorMessage('');
              }}
            />
          </div>

          <button
            id="submit-login-btn"
            type="submit"
            className="btn btn-primary"
            style={{ padding: '12px' }}
            disabled={isSubmitting}
          >
            {isSubmitting ? 'Signing In...' : 'Sign In to Portal →'}
          </button>
        </form>

        <div className="test-credentials-box">
          <h4>Demo Test Credentials (Click to fill)</h4>
          <div className="cred-pills">
            <div className="cred-pill" onClick={() => handleQuickFill('123', 'password123')}>
              <span>Vikas Reddy (Customer)</span>
              <code>123</code>
            </div>
            <div className="cred-pill" onClick={() => handleQuickFill('456', 'password123')}>
              <span>Harshith (Customer)</span>
              <code>456</code>
            </div>
            <div className="cred-pill" onClick={() => handleQuickFill('2400030001', 'admin123')}>
              <span>Abhiram (Admin)</span>
              <code>2400030001</code>
            </div>
          </div>
        </div>

        <div style={{ textAlign: 'center', marginTop: '24px' }}>
          <button
            onClick={() => navigate('/')}
            className="btn btn-secondary btn-sm"
          >
            ← Return to Home Page
          </button>
        </div>
      </div>
    </div>
  );
}
