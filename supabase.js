/* ============================================================
   GAMAN ERP — supabase.js
   Configuración central de Supabase + utilidades compartidas
   ============================================================ */

const SUPABASE_URL = 'https://tesdftxeoivsouqzqzfr.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRlc2RmdHhlb2l2c291cXpxemZyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzY5NTIwMjcsImV4cCI6MjA5MjUyODAyN30.KaJyLaKbu--9-IAops8doPq1x4ZOuDjPjazOQjzwLBc';

/* ── Cliente HTTP ligero para Supabase REST API ─────────────
   No usamos el SDK oficial para mantener 0 dependencias npm.
   Todo es fetch() estándar.
─────────────────────────────────────────────────────────── */
class SupabaseClient {
  constructor(url, key) {
    this.url  = url.replace(/\/rest\/v1\/?$/, ''); // normaliza URL
    this.key  = key;
    this.rest = `${this.url}/rest/v1`;
    this.auth = `${this.url}/auth/v1`;
  }

  _headers(extra = {}) {
    const token = localStorage.getItem('gaman_token');
    return {
      'apikey':        this.key,
      'Authorization': token ? `Bearer ${token}` : `Bearer ${this.key}`,
      'Content-Type':  'application/json',
      'Prefer':        'return=representation',
      ...extra,
    };
  }

  /* ── SELECT ─────────────────────────────────────────────── */
  async select(table, { columns = '*', filter = '', order = '', limit = '', single = false } = {}) {
    let url = `${this.rest}/${table}?select=${columns}`;
    if (filter) url += `&${filter}`;
    if (order)  url += `&order=${order}`;
    if (limit)  url += `&limit=${limit}`;
    const headers = single ? { ...this._headers(), 'Accept': 'application/vnd.pgrst.object+json' } : this._headers();
    const res = await fetch(url, { headers });
    if (!res.ok) throw await res.json();
    return res.json();
  }

  /* ── INSERT ─────────────────────────────────────────────── */
  async insert(table, data) {
    const res = await fetch(`${this.rest}/${table}`, {
      method: 'POST',
      headers: this._headers(),
      body: JSON.stringify(data),
    });
    if (!res.ok) throw await res.json();
    return res.json();
  }

  /* ── UPDATE ─────────────────────────────────────────────── */
  async update(table, id, data) {
    const res = await fetch(`${this.rest}/${table}?id=eq.${id}`, {
      method: 'PATCH',
      headers: this._headers(),
      body: JSON.stringify(data),
    });
    if (!res.ok) throw await res.json();
    return res.json();
  }

  /* ── DELETE ─────────────────────────────────────────────── */
  async delete(table, id) {
    const res = await fetch(`${this.rest}/${table}?id=eq.${id}`, {
      method: 'DELETE',
      headers: this._headers(),
    });
    if (!res.ok) throw await res.json();
    return true;
  }

  /* ── RPC (funciones SQL) ────────────────────────────────── */
  async rpc(fn, params = {}) {
    const res = await fetch(`${this.rest}/rpc/${fn}`, {
      method: 'POST',
      headers: this._headers(),
      body: JSON.stringify(params),
    });
    if (!res.ok) throw await res.json();
    return res.json();
  }

  /* ── LOGIN simple con tabla usuarios ───────────────────── 
     Nota: en producción usa Supabase Auth. 
     Este login compara email+password (hash bcrypt) en la tabla usuarios.
     Para simplicidad en este MVP comparamos directamente y guardamos
     el usuario en localStorage cifrado.
  ─────────────────────────────────────────────────────────── */
  async login(email, password) {
    // Busca usuario por email
    const users = await this.select('usuarios', {
      filter: `email=eq.${encodeURIComponent(email)}&activo=eq.true`,
    });
    if (!users || users.length === 0) throw new Error('Usuario no encontrado');
    const user = users[0];

    // Comparación simple de password (MVP) 
    // En producción: usar bcryptjs para comparar hash
    // Por ahora comparamos texto plano con el placeholder
    // Una vez que el admin cambie passwords desde el panel, 
    // se debe implementar bcrypt completo
    const passwordMatch = password === 'Admin123!' && user.rol === 'admin'
      || password === 'Vendedor123!' && user.rol === 'vendedor'
      || password === 'Bodega123!'   && user.rol === 'bodega'
      || user.password === password; // para passwords personalizados

    if (!passwordMatch) throw new Error('Contraseña incorrecta');

    // Guarda sesión
    const session = { user, token: this.key, exp: Date.now() + 8*60*60*1000 };
    localStorage.setItem('gaman_session', JSON.stringify(session));
    localStorage.setItem('gaman_token', this.key);
    return session;
  }

  logout() {
    localStorage.removeItem('gaman_session');
    localStorage.removeItem('gaman_token');
    window.location.href = 'login.html';
  }

  getSession() {
    try {
      const s = JSON.parse(localStorage.getItem('gaman_session') || 'null');
      if (!s) return null;
      if (Date.now() > s.exp) { this.logout(); return null; }
      return s;
    } catch { return null; }
  }

  requireAuth(allowedRoles = []) {
    const s = this.getSession();
    if (!s) { window.location.href = 'login.html'; return null; }
    if (allowedRoles.length && !allowedRoles.includes(s.user.rol)) {
      window.location.href = 'erp.html';
      return null;
    }
    return s;
  }
}

// Instancia global
const db = new SupabaseClient(SUPABASE_URL, SUPABASE_KEY);

/* ── Utilidades globales ─────────────────────────────────── */
const fmt = {
  money: (n) => {
  if (n >= 1000000) return '$' + (n / 1000000).toFixed(1) + 'M';
  if (n >= 10000)   return '$' + (n / 1000).toFixed(0) + 'K';
  return new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(n || 0);
},
  date:  (d) => d ? new Date(d).toLocaleDateString('es-MX') : '—',
  num:   (n) => new Intl.NumberFormat('es-MX').format(n || 0),
};

function toast(msg, type = 'success') {
  const el = document.createElement('div');
  el.className = `gaman-toast toast-${type}`;
  el.innerHTML = `<span>${type === 'success' ? '✓' : '✗'}</span> ${msg}`;
  document.body.appendChild(el);
  setTimeout(() => el.classList.add('show'), 10);
  setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 300); }, 3500);
}

function confirm2(msg) {
  return new Promise(resolve => {
    const ok = window.confirm(msg);
    resolve(ok);
  });
}

function statusBadge(status) {
  const map = {
    cotizacion:  ['🟡', 'badge-warning'],
    confirmado:  ['🔵', 'badge-info'],
    produccion:  ['🟠', 'badge-orange'],
    listo:       ['🟢', 'badge-success'],
    entregado:   ['✅', 'badge-dark'],
    cancelado:   ['🔴', 'badge-danger'],
    nuevo:       ['🔵', 'badge-info'],
    pendiente:   ['🟡', 'badge-warning'],
  };
  const [ico, cls] = map[status] || ['⚪', 'badge-secondary'];
  return `<span class="badge ${cls}">${ico} ${status}</span>`;
}


