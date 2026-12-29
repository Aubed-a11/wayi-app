// Mise en page commune des pages de connexion des espaces pro WAYI
import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import './auth.css';

export function AuthLayout({ title, subtitle, children, footer, tone = 'brand', points }) {
  return (
    <div className={`au au-${tone}`}>
      <div className="au-inner">
        <header className="au-head">
          <img src="/icon-192.png" alt="WAYI" className="au-logo" />
          <h1>{title}</h1>
          {subtitle && <p>{subtitle}</p>}
          {points && (
            <ul className="au-points">
              {points.map(({ Icon, text }) => <li key={text}><span><Icon size={15} aria-hidden="true" /></span>{text}</li>)}
            </ul>
          )}
        </header>
        <main className="au-card">{children}</main>
        <footer className="au-foot">{footer || 'WAYI Bénin · connexion sécurisée'}</footer>
      </div>
    </div>
  );
}

export function AuthField({ label, icon: Icon, type = 'text', hint, ...props }) {
  const [show, setShow] = useState(false);
  const isPw = type === 'password';
  return (
    <label className="au-field">
      <span className="au-label">{label}</span>
      <span className="au-input">
        {Icon && <Icon size={18} aria-hidden="true" />}
        <input type={isPw && show ? 'text' : type} {...((isPw || type === 'email') ? { autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false } : {})} {...props} />
        {isPw && (
          <button type="button" className="au-eye" onClick={() => setShow(s => !s)} aria-label={show ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}>
            {show ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
          </button>
        )}
      </span>
      {hint && <span className="au-hint">{hint}</span>}
    </label>
  );
}

export function AuthError({ children }) {
  return children ? <div className="au-error" role="alert">{children}</div> : null;
}
