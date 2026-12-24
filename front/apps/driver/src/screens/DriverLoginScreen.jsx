import { useState } from 'react';
import { Mail, Lock, Bike, Bell, Wallet, KeyRound } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Spinner } from '../components/UI';
import { AuthLayout, AuthField, AuthError } from '../components/AuthLayout';
import { driversAPI, authAPI } from '../api';

export default function DriverLoginScreen() {
  const { dispatch, navigate } = useApp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  // Mot de passe oublie : 'login' -> 'code' (code recu par e-mail + nouveau mot de passe)
  const [mode, setMode] = useState('login');
  const [code, setCode] = useState('');
  const [newPw, setNewPw] = useState('');
  const [info, setInfo] = useState('');

  const askCode = async () => {
    if (!email.trim()) { setError('Entre ton e-mail pour recevoir un code'); return; }
    setLoading(true); setError(''); setInfo('');
    try { await authAPI.forgot(email.trim()); setMode('code'); setInfo('Si ce compte existe, un code à 6 chiffres vient de t\'être envoyé par e-mail.'); }
    catch (err) { setError(err.response?.data?.error || "Impossible d'envoyer le code"); }
    finally { setLoading(false); }
  };
  const resetPw = async (e) => {
    e?.preventDefault();
    if (!code || newPw.length < 6) { setError('Code et nouveau mot de passe (6 caractères minimum) requis'); return; }
    setLoading(true); setError('');
    try { await authAPI.reset(email.trim(), code.trim(), newPw); setMode('login'); setPassword(''); setInfo('Mot de passe changé. Connecte-toi avec le nouveau.'); }
    catch (err) { setError(err.response?.data?.error || 'Code invalide'); }
    finally { setLoading(false); }
  };

  const handleLogin = async (e) => {
    e?.preventDefault();
    if (!email || !password) { setError('E-mail et mot de passe requis'); return; }
    setLoading(true);
    setError('');
    try {
      const { data } = await driversAPI.login({ email: email.trim(), password });
      dispatch({ type: 'DRIVER_LOGIN', payload: { driver: data.driver, token: data.token } });
      navigate('driver');
    } catch (err) {
      setError(err.response?.data?.error || 'Connexion impossible');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Espace livreur"
      subtitle="Connecte-toi pour recevoir les courses des restaurants proches de toi."
      points={[
        { Icon: Bell, text: 'Les courses arrivent avec une alerte' },
        { Icon: Bike, text: "L'heure de départ calée sur la cuisine" },
        { Icon: Wallet, text: 'Tes gains du jour en direct' },
      ]}
    >
      {mode === 'code' ? (
        <form onSubmit={resetPw} style={{ display: 'contents' }}>
          <h2>Nouveau mot de passe</h2>
          {info && <p className="au-hint">{info}</p>}
          <AuthField label="Code reçu par e-mail" icon={KeyRound} inputMode="numeric" placeholder="6 chiffres" value={code} onChange={e => { setCode(e.target.value); setError(''); }} />
          <AuthField label="Nouveau mot de passe" icon={Lock} type="password" autoComplete="new-password" placeholder="6 caractères minimum" value={newPw} onChange={e => { setNewPw(e.target.value); setError(''); }} />
          <AuthError>{error}</AuthError>
          <button className="au-btn" type="submit" disabled={loading}>{loading ? <Spinner size={20} color="#fff" /> : 'Changer mon mot de passe'}</button>
          <button type="button" className="au-link" onClick={() => { setMode('login'); setError(''); }}>Retour à la connexion</button>
        </form>
      ) : (
      <form onSubmit={handleLogin} style={{ display: 'contents' }}>
        <h2>Connexion</h2>
        <AuthField label="E-mail" icon={Mail} type="email" autoComplete="username" placeholder="toi@exemple.com" value={email} onChange={e => { setEmail(e.target.value); setError(''); }} />
        <AuthField label="Mot de passe" icon={Lock} type="password" autoComplete="current-password" placeholder="Ton mot de passe" value={password} onChange={e => { setPassword(e.target.value); setError(''); }} />
        <AuthError>{error}</AuthError>
        <button className="au-btn" type="submit" disabled={loading}>{loading ? <Spinner size={20} color="#fff" /> : 'Se connecter'}</button>
        {info && <p className="au-hint" style={{ textAlign: 'center' }}>{info}</p>}
        <button type="button" className="au-link" onClick={askCode} disabled={loading}>Mot de passe oublié ?</button>
        <p className="au-hint" style={{ textAlign: 'center', margin: '4px 0 0' }}>Pas encore de compte ? Ton compte livreur est créé par l'équipe WAYI.</p>
      </form>
      )}
    </AuthLayout>
  );
}
