import { useState } from 'react';
import { useApp } from '../context/AppContext';
import { Spinner } from '../components/UI';
import { Mail, Lock } from 'lucide-react';
import { AuthLayout, AuthField, AuthError } from '../components/AuthLayout';
import { adminAPI } from '../api';

export default function AdminLoginScreen() {
  const { dispatch, navigate } = useApp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const doLogin = async (em, pw) => {
    setLoading(true);
    setError('');
    try {
      const { data } = await adminAPI.login({ email: em, password: pw });
      dispatch({ type: 'ADMIN_LOGIN', payload: { admin: data.admin, token: data.token } });
      navigate('admin');
    } catch (err) {
      setError(err.response?.data?.error || 'Connexion impossible');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout tone="dark" title="Administration" subtitle="Accès réservé à l'équipe WAYI." footer="WAYI Bénin · accès protégé">
      <form onSubmit={e => { e.preventDefault(); if (!email || !password) { setError('E-mail et mot de passe requis'); return; } doLogin(email.trim(), password); }} style={{ display: 'contents' }}>
        <h2>Connexion</h2>
        <AuthField label="E-mail" icon={Mail} type="email" autoComplete="username" placeholder="admin@wayibenin.com" value={email} onChange={e => { setEmail(e.target.value); setError(''); }} />
        <AuthField label="Mot de passe" icon={Lock} type="password" autoComplete="current-password" placeholder="Ton mot de passe" value={password} onChange={e => { setPassword(e.target.value); setError(''); }} />
        <AuthError>{error}</AuthError>
        <button className="au-btn" type="submit" disabled={loading}>{loading ? <Spinner size={20} color="#fff" /> : 'Se connecter'}</button>
        <button type="button" className="au-link" onClick={() => navigate('ops_login')}>Changer d'espace</button>
      </form>
    </AuthLayout>
  );
}
