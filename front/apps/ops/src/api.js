import axios from 'axios';

// En développement, /api passe par le proxy Vite. En production, VITE_API_URL doit
// pointer vers l'URL complète du backend déployé (ex : https://wayi-api.onrender.com).
const API_BASE = import.meta.env.VITE_API_URL ? `${import.meta.env.VITE_API_URL}/api` : '/api';

// Instance dédiée au super admin
const adminApi = axios.create({ baseURL: API_BASE, timeout: 10000 });
adminApi.interceptors.request.use((config) => {
  const token = localStorage.getItem('wayi_admin_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  // Tableau de bord Mode : session propre (code d'accès), gardée seulement le temps de l'onglet
  const modeToken = sessionStorage.getItem('wayi_mode_token');
  if (modeToken && String(config.url || '').startsWith('/mode/admin')) config.headers['X-Mode-Token'] = modeToken;
  return config;
});
adminApi.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 423 && err.response?.data?.code === 'MODE_LOCKED') {
      sessionStorage.removeItem('wayi_mode_token');
      window.dispatchEvent(new CustomEvent('wayi:mode_locked'));
    }
    // Un code Mode incorrect ne doit pas déconnecter l'admin
    if (err.response?.status === 401 && !String(err.config?.url || '').startsWith('/mode/admin')) {
      localStorage.removeItem('wayi_admin_token');
      window.dispatchEvent(new CustomEvent('wayi:admin_logout'));
    }
    return Promise.reject(err);
  }
);

export const adminAPI = {
  login: (data) => adminApi.post('/admin/login', data),
  me: () => adminApi.get('/admin/me'),
  dashboard: () => adminApi.get('/admin/dashboard'),
  ambassadors: {
    list: () => adminApi.get('/admin/ambassadors'),
    create: (data) => adminApi.post('/admin/ambassadors', data),
    setActive: (code, active) => adminApi.put(`/admin/ambassadors/${code}`, { active }),
  },
  telemarketing: {
    targets: (params) => adminApi.get('/admin/telemarketing/targets', { params }),
    calls: (targetId) => adminApi.get('/admin/telemarketing/calls', { params: { targetId } }),
    logCall: (data) => adminApi.post('/admin/telemarketing/calls', data),
  },
  restaurants: {
    list: () => adminApi.get('/admin/restaurants'),
    create: (data) => adminApi.post('/admin/restaurants', data),
    update: (id, data) => adminApi.put(`/admin/restaurants/${id}`, data),
    remove: (id) => adminApi.delete(`/admin/restaurants/${id}`),
    approve: (id, data = {}) => adminApi.post(`/admin/restaurants/${id}/approve`, data),
  },
  dishes: {
    list: (params) => adminApi.get('/admin/dishes', { params }),
    create: (data) => adminApi.post('/admin/dishes', data),
    update: (id, data) => adminApi.put(`/admin/dishes/${id}`, data),
    remove: (id) => adminApi.delete(`/admin/dishes/${id}`),
  },
  orders: (params) => adminApi.get('/admin/orders', { params }),
  confirmPayment: (orderId, action) => adminApi.put(`/admin/orders/${orderId}/payment`, { action }),
  checkFedapay: (orderId) => adminApi.post(`/admin/orders/${orderId}/payment/check`),
  assignDriver: (orderId, driverId) => adminApi.put(`/admin/orders/${orderId}/assign-driver`, { driverId }),
  drivers: () => adminApi.get('/admin/drivers'),
  createDriver: (data) => adminApi.post('/admin/drivers', data),
  createClient: (data) => adminApi.post('/admin/clients', data),
  driverPerformance: () => adminApi.get('/admin/drivers/performance'),
  suspendDriver: (id) => adminApi.put(`/admin/drivers/${id}/suspend`),
  settleDriver: (id, note) => adminApi.post(`/admin/drivers/${id}/solder`, { note }),
  driverCompte: (id) => adminApi.get(`/admin/drivers/${id}/compte`),
  reactivateDriver: (id) => adminApi.put(`/admin/drivers/${id}/reactivate`),
  merchants: () => adminApi.get('/admin/merchants'),
  createMerchant: (data) => adminApi.post('/admin/merchants', data),
  aiStatus: () => adminApi.get('/ai/status'),
  // Univers Mode de WAYI Bénin (masqué au public tant qu'il n'est pas ouvert ici)
  mode: {
    overview: () => adminApi.get('/mode/admin/overview'),
    settings: (data) => adminApi.put('/mode/admin/settings', data),
    listings: (params) => adminApi.get('/mode/admin/listings', { params }),
    moderate: (id, status, reason) => adminApi.put(`/mode/admin/listings/${id}`, { status, reason }),
    reports: () => adminApi.get('/mode/admin/reports'),
    resolve: (id, action) => adminApi.put(`/mode/admin/reports/${id}`, { action }),
    orders: () => adminApi.get('/mode/admin/orders'),
    updateOrder: (id, data) => adminApi.put(`/mode/admin/orders/${id}`, data),
    lock: () => adminApi.get('/mode/admin/lock'),
    setupCode: (code) => adminApi.post('/mode/admin/lock/setup', { code }),
    unlock: (code) => adminApi.post('/mode/admin/unlock', { code }),
    changeCode: (current, next) => adminApi.post('/mode/admin/lock/change', { current, next }),
    accessLog: () => adminApi.get('/mode/admin/lock/log'),
    shops: () => adminApi.get('/mode/admin/shops'),
    createShop: (data) => adminApi.post('/mode/admin/shops', data),
    updateShop: (id, data) => adminApi.put(`/mode/admin/shops/${id}`, data),
  },
};

// Instance dédiée au restaurant partenaire (session indépendante de l'admin)
const merchantApi = axios.create({ baseURL: API_BASE, timeout: 10000 });
merchantApi.interceptors.request.use((config) => {
  const token = localStorage.getItem('wayi_merchant_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});
merchantApi.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401) {
      localStorage.removeItem('wayi_merchant_token');
      window.dispatchEvent(new CustomEvent('wayi:merchant_logout'));
    }
    return Promise.reject(err);
  }
);

export const merchantAPI = {
  login: (data) => merchantApi.post('/merchants/login', data),
  forgotPassword: (email) => merchantApi.post('/auth/forgot-password', { email }),
  resetPassword: (email, code, password) => merchantApi.post('/auth/reset-password', { email, code, password }),
  registerStart: (data) => merchantApi.post('/merchants/register/start', data),
  registerResend: (email) => merchantApi.post('/merchants/register/resend', { email }),
  registerVerify: (email, code) => merchantApi.post('/merchants/register/verify', { email, code }),
  changePassword: (currentPassword, newPassword) => merchantApi.put('/merchants/me/password', { currentPassword, newPassword }),
  dashboard: () => merchantApi.get('/merchants/dashboard'),
  setOpen: (open) => merchantApi.put('/merchants/open', { open }),
  orders: (params) => merchantApi.get('/merchants/orders', { params }),
  payout: () => merchantApi.get('/merchants/payout'),
  savePayout: (data) => merchantApi.put('/merchants/payout', data),
  decidePayment: (id, action) => merchantApi.put(`/merchants/orders/${id}/payment`, { action }),
  updateOrderStatus: (id, status) => merchantApi.put(`/merchants/orders/${id}/status`, { status }),
  availableDrivers: (orderId) => merchantApi.get(`/merchants/orders/${orderId}/available-drivers`),
  tracking: (orderId) => merchantApi.get(`/merchants/orders/${orderId}/tracking`),
  assignDriver: (orderId, driverId) => merchantApi.put(`/merchants/orders/${orderId}/assign-driver`, { driverId }),
  dishes: () => merchantApi.get('/merchants/dishes'),
  createDish: (data) => merchantApi.post('/merchants/dishes', data),
  updateDish: (id, data) => merchantApi.put(`/merchants/dishes/${id}`, data),
  removeDish: (id) => merchantApi.delete(`/merchants/dishes/${id}`),
  plans: () => merchantApi.get('/merchants/subscription/plans'),
  analytics: () => merchantApi.get('/merchants/analytics'),
  dishPhoto: (data, ext) => merchantApi.post('/merchants/dishes/photo', { data, ext }, { timeout: 60000 }),
  logo: (data, ext) => merchantApi.post('/merchants/logo', { data, ext }, { timeout: 60000 }),
};

// Instance dédiée aux boutiques partenaires de l'univers Mode
const shopApi = axios.create({ baseURL: API_BASE, timeout: 15000 });
shopApi.interceptors.request.use((config) => {
  const token = localStorage.getItem('wayi_shop_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});
shopApi.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401) {
      localStorage.removeItem('wayi_shop_token');
      window.dispatchEvent(new CustomEvent('wayi:shop_logout'));
    }
    return Promise.reject(err);
  }
);

export const shopAPI = {
  login: (data) => shopApi.post('/mode/shop/login', data),
  me: () => shopApi.get('/mode/shop/me'),
  password: (current, next) => shopApi.put('/mode/shop/password', { current, next }),
  listings: () => shopApi.get('/mode/mine'),
  create: (data) => shopApi.post('/mode/listings', data),
  update: (id, data) => shopApi.put(`/mode/listings/${id}`, data),
  remove: (id) => shopApi.delete(`/mode/listings/${id}`),
  photo: (data, ext) => shopApi.post('/mode/photos', { data, ext }, { timeout: 60000 }),
  orders: () => shopApi.get('/mode/orders'),
  orderStatus: (id, status) => shopApi.put(`/mode/orders/${id}/status`, { status }),
  conversations: () => shopApi.get('/mode/conversations'),
  conversation: (id) => shopApi.get(`/mode/conversations/${id}`),
  send: (id, text) => shopApi.post(`/mode/conversations/${id}/messages`, { text }),
};
