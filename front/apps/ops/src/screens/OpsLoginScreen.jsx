import { Store, Shirt, ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AuthLayout } from '../components/AuthLayout';

export default function OpsLoginScreen() {
  const { navigate } = useApp();
  const spaces = [
    { to: 'merchant_login', Icon: Store, tone: 'orange', title: 'Restaurant partenaire', text: 'Recevoir les commandes, gérer mon menu et mes chiffres' },
    { to: 'shop_login', Icon: Shirt, tone: 'violet', title: 'Boutique partenaire', text: 'Publier mes articles, suivre mon stock et mes ventes' },
    { to: 'admin_login', Icon: ShieldCheck, tone: 'dark', title: 'Administration WAYI', text: 'Back office de la plateforme' },
  ];
  return (
    <AuthLayout title="WAYI Pro" subtitle="L'espace des partenaires de WAYI Bénin. Choisis ton espace pour te connecter.">
      <h2>Je suis</h2>
      {spaces.map(({ to, Icon, tone, title, text }) => (
        <button key={to} className="au-choice" onClick={() => navigate(to)}>
          <span className={`au-choice-ico ${tone}`}><Icon size={22} aria-hidden="true" /></span>
          <span><b>{title}</b><small>{text}</small></span>
        </button>
      ))}
    </AuthLayout>
  );
}
