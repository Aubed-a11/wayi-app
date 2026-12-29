import { useState, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { Spinner } from '../components/UI';
import { Mail, Lock, Store, User, Phone, MapPin, Bell, Bike, TrendingUp } from 'lucide-react';
import { AuthLayout, AuthField, AuthError } from '../components/AuthLayout';
import { merchantAPI } from '../api';

export default function MerchantLoginScreen() {
  const { dispatch, navigate } = useApp();
  const [mode, setMode] = useState('login'); // 'login' | 'register' | 'verify'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [form, setForm] = useState({ restaurantName: '', contactName: '', email: '', phone: '', zone: '', lat: '', lng: '', password: '', confirmPassword: '' });
  const [code, setCode] = useState(['', '', '', '', '', '']);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [emailSimulated, setEmailSimulated] = useState(false);
  const [devCode, setDevCode] = useState('');
  const codeInputs = useRef([]);

  const set = (k, v) => { setForm(f => ({ ...f, [k]: v })); setError(''); };

  const doLogin = async (e, pw) => {
    setLoading(true);
    setError('');
    try {
      const { data } = await merchantAPI.login({ email: e, password: pw });
      dispatch({ type: 'MERCHANT_LOGIN', payload: { merchant: data.merchant, token: data.token } });
      navigate('merchant');
    } catch (err) {
      setError(err.response?.data?.error || 'Connexion impossible');
    } finally {
      setLoading(false);
    }
  };

  const submitRegister = async () => {
    if (!form.restaurantName || !form.contactName || !form.email || !form.password) { setError('Tous les champs sont requis'); return; }
    if (form.password !== form.confirmPassword) { setError('Les mots de passe ne correspondent pas'); return; }
    if (form.password.length < 6) { setError('Le mot de passe doit faire au moins 6 caractères'); return; }
    setLoading(true);
    setError('');
    try {
      const { data } = await merchantAPI.registerStart(form);
      setEmailSimulated(!!data.emailSimulated);
      if (data.devCode) { setDevCode(data.devCode); setCode(data.devCode.split('')); } else { setDevCode(''); }
      setMode('verify');
      setTimeout(() => codeInputs.current[0]?.focus(), 100);
    } catch (err) {
      setError(err.response?.data?.error || "Erreur lors de l'inscription");
    } finally {
      setLoading(false);
    }
  };

  const handleCodeChange = (i, val) => {
    if (!/^\d?$/.test(val)) return;
    const next = [...code];
    next[i] = val;
    setCode(next);
    setError('');
    if (val && i < 5) codeInputs.current[i + 1]?.focus();
  };
  const handleCodeKeyDown = (i, e) => {
    if (e.key === 'Backspace' && !code[i] && i > 0) codeInputs.current[i - 1]?.focus();
  };

  const verifyCode = async () => {
    const full = code.join('');
    if (full.length !== 6) { setError('Entre le code à 6 chiffres'); return; }
    setLoading(true);
    setError('');
    try {
      const { data } = await merchantAPI.registerVerify(form.email, full);
      dispatch({ type: 'MERCHANT_LOGIN', payload: { merchant: data.merchant, token: data.token } });
      navigate('merchant');
    } catch (err) {
      setError(err.response?.data?.error || 'Code invalide');
    } finally {
      setLoading(false);
    }
  };

  const resendCode = async () => {
    setError('');
    try {
      const { data } = await merchantAPI.registerResend(form.email);
      setEmailSimulated(!!data.emailSimulated);
      if (data.devCode) { setDevCode(data.devCode); setCode(data.devCode.split('')); } else { setDevCode(''); }
    } catch (err) {
      setError(err.response?.data?.error || 'Erreur');
    }
  };

  // ── Vérification du code e-mail ──────────────────────────────
  if (mode === 'verify') {
    return (
      <AuthLayout title="Vérifie ton e-mail" subtitle={`Entre le code à 6 chiffres envoyé à ${form.email}.`}>
        {emailSimulated && (
          <div className="au-info">{devCode
            ? "L'envoi d'e-mail n'est pas disponible pour le moment (phase de test). Ton code est déjà rempli ci-dessous : vérifie-le puis valide."
            : "Aucun service d'e-mail n'est configuré sur ce serveur : le code n'a pas pu partir. Contacte l'équipe WAYI."}</div>
        )}
        <div className="au-code">
          {code.map((c, i) => (
            <input key={i} ref={el => codeInputs.current[i] = el} value={c} onChange={e => handleCodeChange(i, e.target.value)} onKeyDown={e => handleCodeKeyDown(i, e)} inputMode="numeric" maxLength={1} aria-label={`Chiffre ${i + 1}`} />
          ))}
        </div>
        <AuthError>{error}</AuthError>
        <button className="au-btn" onClick={verifyCode} disabled={loading}>{loading ? <Spinner size={20} color="#fff" /> : 'Vérifier et créer mon compte'}</button>
        <button className="au-link brand" onClick={resendCode}>Renvoyer le code</button>
        <button className="au-link" onClick={() => { setMode('register'); setCode(['', '', '', '', '', '']); setError(''); }}>Modifier mes informations</button>
      </AuthLayout>
    );
  }

  // ── Mot de passe oublie : code par e-mail puis nouveau mot de passe ──
  if (mode === 'forgot' || mode === 'reset') {
    const sendCode = async () => {
      const e = email.trim().toLowerCase();
      if (!e.includes('@')) { setError('Entre ton adresse e-mail'); return; }
      setLoading(true); setError('');
      try { await merchantAPI.forgotPassword(e); setMode('reset'); setCode(['', '', '', '', '', '']); }
      catch (err) { setError(err.response?.data?.error || 'Envoi impossible, réessaie.'); }
      setLoading(false);
    };
    const saveNew = async () => {
      const c = code.join('');
      if (c.length !== 6) { setError('Entre le code à 6 chiffres reçu par e-mail'); return; }
      if (form.password.trim().length < 6) { setError('Le mot de passe doit faire au moins 6 caractères'); return; }
      if (form.password.trim() !== form.confirmPassword.trim()) { setError('Les mots de passe ne correspondent pas'); return; }
      setLoading(true); setError('');
      try {
        await merchantAPI.resetPassword(email.trim().toLowerCase(), c, form.password.trim());
        await doLogin(email.trim().toLowerCase(), form.password.trim());
      } catch (err) { setError(err.response?.data?.error || 'Changement impossible, réessaie.'); setLoading(false); }
    };
    return (
      <AuthLayout title="Mot de passe oublié" subtitle={mode === 'forgot' ? 'Entre ton e-mail : on t\'envoie un code pour choisir un nouveau mot de passe.' : `Entre le code reçu à ${email.trim().toLowerCase()} (pense aux courriers indésirables), puis ton nouveau mot de passe.`}>
        {mode === 'forgot' ? (
          <form onSubmit={e => { e.preventDefault(); sendCode(); }} style={{ display: 'contents' }}>
            <AuthField label="E-mail" icon={Mail} type="email" autoComplete="username" placeholder="restaurant@exemple.com" value={email} onChange={e => { setEmail(e.target.value); setError(''); }} />
            <AuthError>{error}</AuthError>
            <button className="au-btn" type="submit" disabled={loading}>{loading ? <Spinner size={20} color="#fff" /> : 'Recevoir le code'}</button>
          </form>
        ) : (
          <form onSubmit={e => { e.preventDefault(); saveNew(); }} style={{ display: 'contents' }}>
            <div className="au-code">
              {code.map((c, i) => (
                <input key={i} ref={el => codeInputs.current[i] = el} value={c} onChange={e => handleCodeChange(i, e.target.value)} onKeyDown={e => handleCodeKeyDown(i, e)} inputMode="numeric" maxLength={1} aria-label={`Chiffre ${i + 1}`} />
              ))}
            </div>
            <AuthField label="Nouveau mot de passe" icon={Lock} type="password" autoComplete="new-password" placeholder="6 caractères minimum" value={form.password} onChange={e => set('password', e.target.value)} />
            <AuthField label="Confirme le mot de passe" icon={Lock} type="password" autoComplete="new-password" placeholder="Le même mot de passe" value={form.confirmPassword} onChange={e => set('confirmPassword', e.target.value)} />
            <AuthError>{error}</AuthError>
            <button className="au-btn" type="submit" disabled={loading}>{loading ? <Spinner size={20} color="#fff" /> : 'Changer et me connecter'}</button>
            <button type="button" className="au-link brand" onClick={sendCode}>Renvoyer le code</button>
          </form>
        )}
        <button className="au-link" onClick={() => { setMode('login'); setError(''); }}>Retour à la connexion</button>
      </AuthLayout>
    );
  }

  // ── Connexion ou inscription ────────────────────────────────
  return (
    <AuthLayout
      title={mode === 'login' ? 'Espace restaurant' : 'Rejoins WAYI'}
      subtitle={mode === 'login' ? 'Reçois tes commandes en direct et gère ton menu.' : 'Crée ton compte restaurant : WAYI te présente aux clients et s\'occupe des livraisons.'}
      points={mode === 'login' ? [
        { Icon: Bell, text: 'Les commandes arrivent avec une alerte' },
        { Icon: Bike, text: 'Un livreur trouvé pendant la cuisson' },
        { Icon: TrendingUp, text: 'Tes chiffres du jour en direct' },
      ] : null}
    >
      <div className="au-tabs">
        {[['login', 'Connexion'], ['register', 'Créer un compte']].map(([m, label]) => (
          <button key={m} className={mode === m ? 'on' : ''} onClick={() => { setMode(m); setError(''); }}>{label}</button>
        ))}
      </div>

      {mode === 'login' ? (
        <form onSubmit={e => { e.preventDefault(); if (!email || !password) { setError('E-mail et mot de passe requis'); return; } doLogin(email.trim().toLowerCase(), password.trim()); }} style={{ display: 'contents' }}>
          <AuthField label="E-mail" icon={Mail} type="email" autoComplete="username" placeholder="restaurant@exemple.com" value={email} onChange={e => { setEmail(e.target.value); setError(''); }} />
          <AuthField label="Mot de passe" icon={Lock} type="password" autoComplete="current-password" placeholder="Ton mot de passe" value={password} onChange={e => { setPassword(e.target.value); setError(''); }} />
          <AuthError>{error}</AuthError>
          <button className="au-btn" type="submit" disabled={loading}>{loading ? <Spinner size={20} color="#fff" /> : 'Se connecter'}</button>
          <button type="button" className="au-link brand" onClick={() => { setMode('forgot'); setError(''); }}>Mot de passe oublié ?</button>
        </form>
      ) : (
        <form onSubmit={e => { e.preventDefault(); submitRegister(); }} style={{ display: 'contents' }}>
          <AuthField label="Nom du restaurant" icon={Store} placeholder="Ex : Chez Mama" value={form.restaurantName} onChange={e => set('restaurantName', e.target.value)} />
          <AuthField label="Ton nom" icon={User} placeholder="Nom du gérant" value={form.contactName} onChange={e => set('contactName', e.target.value)} />
          <AuthField label="E-mail" icon={Mail} type="email" autoComplete="username" placeholder="restaurant@exemple.com" hint="Tu recevras un code pour vérifier ton e-mail." value={form.email} onChange={e => set('email', e.target.value)} />
          <div className="au-two">
            <AuthField label="Téléphone" icon={Phone} type="tel" placeholder="01 97 00 00 00" value={form.phone} onChange={e => set('phone', e.target.value)} />
            <AuthField label="Quartier" icon={MapPin} placeholder="Ex : Cadjèhoun" value={form.zone} onChange={e => set('zone', e.target.value)} />
          </div>
          <AuthField label="Mot de passe" icon={Lock} type="password" autoComplete="new-password" placeholder="6 caractères minimum" value={form.password} onChange={e => set('password', e.target.value)} />
          <AuthField label="Confirme le mot de passe" icon={Lock} type="password" autoComplete="new-password" placeholder="Le même mot de passe" value={form.confirmPassword} onChange={e => set('confirmPassword', e.target.value)} />
          <AuthError>{error}</AuthError>
          <button className="au-btn" type="submit" disabled={loading}>{loading ? <Spinner size={20} color="#fff" /> : 'Continuer'}</button>
        </form>
      )}
      <button className="au-link" onClick={() => navigate('ops_login')}>Changer d'espace</button>
    </AuthLayout>
  );
}
