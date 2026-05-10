import React, { useState, useEffect, useRef } from 'react';

// ════════════════════════════════════════════════════════════════════════════
// SUPABASE 연결 — 본인 프로젝트 값으로 변경
// ────────────────────────────────────────────────────────────────────────────
// anon key는 클라이언트 노출용이라 코드에 박아도 안전합니다 (RLS가 보호).
// ⚠ service_role key는 절대 여기 넣지 말 것.
// ════════════════════════════════════════════════════════════════════════════
const SUPABASE_URL = 'https://guimcafqdphkqhlstruv.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imd1aW1jYWZxZHBoa3FobHN0cnV2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzgzMTI4MjgsImV4cCI6MjA5Mzg4ODgyOH0.VHBS2i7QkrKCbEMbW05ZdF2e42abxuhuim5VzBOGw4k';

// ════════════════════════════════════════════════════════════════════════════
// 디자인 토큰
// ════════════════════════════════════════════════════════════════════════════
const C = {
  bg: '#ffffff',           // 메인 배경 — 순백
  surface: '#f8fafc',      // 카드/섹션 — 거의 흰
  surfaceHi: '#e0f2fe',    // 강조된 표면 — 옅은 하늘
  fg: '#0f172a',           // 메인 텍스트 — 짙은 슬레이트
  fgMuted: '#475569',      // 보조 텍스트
  fgDim: '#94a3b8',        // 약한 텍스트
  accent: '#0ea5e9',       // 시그니처 하늘색 (sky-500)
  accentHi: '#0284c7',     // 호버용 진한 하늘
  cream: '#1e293b',        // 본문 강조 텍스트 (이전 cream 자리 재사용)
  border: '#e2e8f0',       // 보더 — slate-200
  ok: '#10b981',           // 성공
};
const F = {
  display: `'Jua', 'Pretendard', 'Noto Sans KR', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif`,
  sans: `'Pretendard', 'Noto Sans KR', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif`,
  mono: `'Quicksand', 'Pretendard', 'Noto Sans KR', 'Apple SD Gothic Neo', 'Malgun Gothic', monospace`,
};

// ════════════════════════════════════════════════════════════════════════════
// Supabase 클라이언트 (fetch 기반 — 아티팩트 환경에서 라이브러리 못 쓰므로 직접 구현)
// ════════════════════════════════════════════════════════════════════════════
class SB {
  constructor(url, anonKey) {
    this.url = url.replace(/\/$/, '');
    this.anonKey = anonKey;
    this.session = null; // { access_token, refresh_token, user }
  }

  setSession(session) {
    this.session = session;
    if (session) localStorage.setItem('sb_session', JSON.stringify(session));
    else localStorage.removeItem('sb_session');
  }

  loadSession() {
    try {
      const raw = localStorage.getItem('sb_session');
      if (raw) this.session = JSON.parse(raw);
    } catch {}
  }

  _authHeader() {
    return this.session?.access_token
      ? `Bearer ${this.session.access_token}`
      : `Bearer ${this.anonKey}`;
  }

  async _fetch(path, opts = {}) {
    const fullUrl = this.url + path;
    // Content-Type은 body가 있을 때만 (GET에 붙이면 CORS preflight가 트리거되어 일부 환경에서 실패함)
    const headers = {
      'apikey': this.anonKey,
      'Authorization': this._authHeader(),
      ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
      ...(opts.headers || {}),
    };
    let res;
    try {
      res = await fetch(fullUrl, { ...opts, headers });
    } catch (e) {
      console.error('Fetch error:', fullUrl, e);
      throw new Error(`네트워크 실패 — ${e.message}`);
    }
    if (!res.ok) {
      let msg;
      try { msg = (await res.json()).message || (await res.text()); }
      catch { msg = `HTTP ${res.status}`; }
      throw new Error(`${msg} [HTTP ${res.status}]`);
    }
    if (res.status === 204) return null;
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  }

  // ─── Auth ──────────────────────────────────────────
  async signUp(email, password) {
    const r = await this._fetch('/auth/v1/signup', {
      method: 'POST', body: JSON.stringify({ email, password }),
    });
    if (r.access_token) this.setSession(r);
    return r;
  }

  async signIn(email, password) {
    const r = await this._fetch('/auth/v1/token?grant_type=password', {
      method: 'POST', body: JSON.stringify({ email, password }),
    });
    this.setSession(r);
    return r;
  }

  async signOut() {
    try { await this._fetch('/auth/v1/logout', { method: 'POST' }); } catch {}
    this.setSession(null);
  }

  async getUser() {
    if (!this.session) return null;
    try { return await this._fetch('/auth/v1/user'); }
    catch { this.setSession(null); return null; }
  }

  // ─── REST (PostgREST) ──────────────────────────────
  async select(table, query = '') {
    const q = query ? '?' + query : '';
    return this._fetch(`/rest/v1/${table}${q}`);
  }

  async insert(table, data, returnRepresentation = true) {
    const headers = returnRepresentation
      ? { 'Prefer': 'return=representation' }
      : {};
    const r = await this._fetch(`/rest/v1/${table}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(data),
    });
    return Array.isArray(r) ? r[0] : r;
  }

  async update(table, query, data) {
    return this._fetch(`/rest/v1/${table}?${query}`, {
      method: 'PATCH',
      headers: { 'Prefer': 'return=representation' },
      body: JSON.stringify(data),
    });
  }

  async delete(table, query) {
    return this._fetch(`/rest/v1/${table}?${query}`, { method: 'DELETE' });
  }

  // ─── Storage ───────────────────────────────────────
  async uploadFile(bucket, path, file) {
    const res = await fetch(`${this.url}/storage/v1/object/${bucket}/${path}`, {
      method: 'POST',
      headers: {
        'apikey': this.anonKey,
        'Authorization': this._authHeader(),
        'Content-Type': file.type || 'application/octet-stream',
        'x-upsert': 'true',
      },
      body: file,
    });
    if (!res.ok) throw new Error(await res.text());
    return `${this.url}/storage/v1/object/public/${bucket}/${path}`;
  }
}

// ════════════════════════════════════════════════════════════════════════════
// 작은 UI 헬퍼들
// ════════════════════════════════════════════════════════════════════════════
const inputStyle = {
  background: '#fbfdff', border: `1.5px solid ${C.border}`, color: C.fg,
  padding: '10px 12px', fontFamily: F.sans, fontSize: '14px',
  outline: 'none', width: '100%', boxSizing: 'border-box',
  borderRadius: '4px',
};
const btnPrimary = {
  background: C.accent, color: 'white', border: 'none', padding: '12px 20px',
  fontFamily: F.mono, fontSize: '11px', letterSpacing: '0.2em',
  cursor: 'pointer', fontWeight: 600,
  boxShadow: '0 4px 14px rgba(14,165,233,0.3)',
};
const btnGhost = {
  background: 'none', border: `1px solid ${C.border}`, color: C.fgMuted,
  padding: '10px 16px', fontFamily: F.mono, fontSize: '11px',
  letterSpacing: '0.15em', cursor: 'pointer',
};
const btnAccent = { ...btnPrimary, background: C.accent, color: 'white' };

const Label = ({ children }) => (
  <div style={{
    fontFamily: F.mono, fontSize: '10px', color: C.fgMuted,
    letterSpacing: '0.2em', marginBottom: '6px', marginTop: '12px',
  }}>{String(children).toUpperCase()}</div>
);

function Field({ label, value, onChange, type = 'text', placeholder, multiline }) {
  const [local, setLocal] = useState(value || '');
  const composingRef = useRef(false);
  const timeoutRef = useRef(null);

  // 외부에서 value가 바뀌면 동기화 (조합 중이 아닐 때만)
  useEffect(() => {
    if (!composingRef.current) {
      setLocal(value || '');
    }
  }, [value]);

  // 언마운트 시 타이머 정리
  useEffect(() => () => clearTimeout(timeoutRef.current), []);

  const scheduleSave = (newVal) => {
    clearTimeout(timeoutRef.current);
    timeoutRef.current = setTimeout(() => {
      if (newVal !== (value || '')) onChange(newVal);
    }, 400);
  };

  const handleChange = (newVal) => {
    setLocal(newVal);
    // 한글 조합 중엔 저장 예약 안 함 (IME 충돌 방지)
    if (!composingRef.current) scheduleSave(newVal);
  };

  const handleBlur = () => {
    clearTimeout(timeoutRef.current);
    if (local !== (value || '')) onChange(local);
  };

  const commonProps = {
    value: local,
    placeholder,
    onChange: (e) => handleChange(e.target.value),
    onBlur: handleBlur,
    onCompositionStart: () => { composingRef.current = true; },
    onCompositionEnd: (e) => {
      composingRef.current = false;
      // 조합 끝난 최종값으로 저장 예약
      handleChange(e.target.value);
    },
  };

  return (
    <div style={{ marginBottom: '12px' }}>
      <Label>{label}</Label>
      {multiline ? (
        <textarea {...commonProps} rows={3}
          style={{ ...inputStyle, resize: 'vertical', fontFamily: F.sans }} />
      ) : (
        <input type={type} {...commonProps}
          style={inputStyle} />
      )}
    </div>
  );
}

function IconBtn({ onClick, children, danger }) {
  return (
    <button onClick={onClick} style={{
      width: '24px', height: '24px', background: 'transparent',
      border: `1px solid ${C.border}`, color: danger ? C.accent : C.fgMuted,
      fontFamily: F.mono, fontSize: '11px', cursor: 'pointer', padding: 0,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
    }}>{children}</button>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// 1. CONFIG 화면 (Supabase URL / 키 입력)
// ════════════════════════════════════════════════════════════════════════════
function ConfigScreen({ onSave }) {
  const [url, setUrl] = useState('');
  const [key, setKey] = useState('');
  const [err, setErr] = useState('');

  const submit = () => {
    if (!url.startsWith('https://') || !key.length) {
      setErr('올바른 URL과 anon key를 입력해주세요.');
      return;
    }
    onSave({ url: url.trim(), key: key.trim() });
  };

  return (
    <div style={{ background: C.bg, color: C.fg, minHeight: '100vh',
      display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '40px' }}>
      <div style={{ maxWidth: '520px', width: '100%' }}>
        <div style={{ fontFamily: F.mono, fontSize: '11px', color: C.accent,
          letterSpacing: '0.2em', marginBottom: '12px' }}>
          INITIAL SETUP
        </div>
        <h1 style={{ fontFamily: F.display, 
          fontSize: '48px', margin: '0 0 32px', lineHeight: 1 }}>
          Supabase 연결
        </h1>
        <p style={{ fontFamily: F.sans, fontSize: '14px', lineHeight: 1.7,
          color: C.cream, marginBottom: '32px' }}>
          Supabase 프로젝트 → Project Settings → API 메뉴에서 <strong>Project URL</strong>과 <strong>anon public</strong> 키를 복사해서 붙여넣으세요. 한 번만 하면 브라우저에 저장됩니다.
        </p>
        <Field label="Supabase URL" value={url} onChange={setUrl}
          placeholder="https://xxxxxxxx.supabase.co" />
        <Field label="anon public key" value={key} onChange={setKey}
          placeholder="eyJhbGc..." />
        {err && <div style={{ color: C.accent, fontFamily: F.mono, fontSize: '11px',
          letterSpacing: '0.1em', marginBottom: '12px' }}>{err}</div>}
        <div style={{ marginTop: '20px' }}>
          <button onClick={submit} style={{ ...btnPrimary, width: '100%' }}>
            CONNECT
          </button>
        </div>
        <div style={{ marginTop: '24px', padding: '16px', background: C.surface,
          fontFamily: F.mono, fontSize: '11px', color: C.fgMuted,
          letterSpacing: '0.05em', lineHeight: 1.7 }}>
          ⚠ SQL 스키마(<code>webtoon_schema.sql</code>)를 먼저 SQL Editor에 실행하세요.
        </div>
      </div>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// 2. AUTH 모달 (로그인 / 가입)
// ════════════════════════════════════════════════════════════════════════════
function AuthModal({ sb, onClose, onSuccess }) {
  const [mode, setMode] = useState('signin'); // signin | signup
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);
  const [info, setInfo] = useState('');

  const submit = async () => {
    setErr(''); setInfo(''); setLoading(true);
    try {
      if (mode === 'signup') {
        const r = await sb.signUp(email, pw);
        if (!r.access_token) {
          setInfo('가입 완료. 이메일 인증이 필요할 수 있어요. 메일함을 확인하세요.');
        } else {
          await onSuccess();
        }
      } else {
        await sb.signIn(email, pw);
        await onSuccess();
      }
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.4)',
      backdropFilter: 'blur(8px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 }}>
      <div style={{ background: '#ffffff', border: `1px solid ${C.border}`,
        padding: '40px', maxWidth: '400px', width: '90%',
        boxShadow: '0 30px 80px rgba(15,23,42,0.18), 0 10px 30px rgba(14,165,233,0.1)' }}>
        <div style={{ fontFamily: F.mono, fontSize: '11px', color: C.accent,
          letterSpacing: '0.2em', marginBottom: '12px' }}>
          {mode === 'signin' ? 'SIGN IN' : 'SIGN UP'}
        </div>
        <h2 style={{ fontFamily: F.display, 
          fontSize: '32px', margin: '0 0 28px' }}>
          {mode === 'signin' ? '로그인' : '가입하기'}
        </h2>
        <Field label="이메일" value={email} onChange={setEmail} type="email" />
        <Field label="비밀번호" value={pw} onChange={setPw} type="password" />
        {err && <div style={{ color: C.accent, fontFamily: F.mono, fontSize: '11px',
          marginTop: '12px', letterSpacing: '0.1em' }}>{err}</div>}
        {info && <div style={{ color: C.ok, fontFamily: F.sans, fontSize: '13px',
          marginTop: '12px', lineHeight: 1.6 }}>{info}</div>}
        <div style={{ display: 'flex', gap: '8px', marginTop: '20px' }}>
          <button onClick={onClose} style={{ ...btnGhost, flex: 1 }}>CANCEL</button>
          <button onClick={submit} disabled={loading}
            style={{ ...btnPrimary, flex: 1, opacity: loading ? 0.5 : 1 }}>
            {loading ? '...' : (mode === 'signin' ? 'SIGN IN' : 'SIGN UP')}
          </button>
        </div>
        <button
          onClick={() => { setMode(mode === 'signin' ? 'signup' : 'signin'); setErr(''); setInfo(''); }}
          style={{ background: 'none', border: 'none', color: C.fgMuted,
            fontFamily: F.mono, fontSize: '11px', letterSpacing: '0.15em',
            cursor: 'pointer', marginTop: '20px', width: '100%', padding: 0 }}>
          {mode === 'signin' ? '계정이 없나요? 가입하기' : '이미 계정이 있나요? 로그인'}
        </button>
      </div>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// 작가 신청 폼 (모든 방문자용)
// ════════════════════════════════════════════════════════════════════════════
function ApplicationForm({ sb, onClose }) {
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [portfolio, setPortfolio] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState('');

  const submit = async () => {
    if (!name.trim() || !contact.trim()) {
      setErr('이름과 연락 방법은 필수입니다.');
      return;
    }
    setErr(''); setSubmitting(true);
    try {
      await sb.insert('applications', {
        name: name.trim(),
        contact: contact.trim(),
        portfolio_url: portfolio.trim() || null,
        message: message.trim() || null,
      }, false);  // ← representation 안 받음 (SELECT 권한 없으니까)
      setDone(true);
    } catch (e) {
      setErr('제출 실패: ' + e.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.4)',
      backdropFilter: 'blur(8px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      zIndex: 100, padding: '20px', overflow: 'auto' }}>
      <div style={{ background: '#ffffff', border: `1px solid ${C.border}`,
        padding: '40px', maxWidth: '520px', width: '100%',
        boxShadow: '0 30px 80px rgba(15,23,42,0.18), 0 10px 30px rgba(14,165,233,0.1)',
        margin: 'auto' }}>
        {done ? (
          <>
            <div style={{ fontFamily: F.mono, fontSize: '11px', color: C.accent,
              letterSpacing: '0.2em', marginBottom: '12px' }}>SUBMITTED</div>
            <h2 style={{ fontFamily: F.display, fontSize: '32px',
              margin: '0 0 16px', fontWeight: 700 }}>신청 접수 완료</h2>
            <p style={{ fontFamily: F.sans, fontSize: '15px', lineHeight: 1.7,
              color: C.fgMuted, margin: '0 0 24px' }}>
              검토 후 입력하신 연락처로 답변 드리겠습니다.<br />
              보통 1주일 이내에 회신해요.
            </p>
            <button onClick={onClose} style={{ ...btnPrimary, width: '100%' }}>
              확인
            </button>
          </>
        ) : (
          <>
            <div style={{ fontFamily: F.mono, fontSize: '11px', color: C.accent,
              letterSpacing: '0.2em', marginBottom: '12px' }}>BECOME AN AUTHOR</div>
            <h2 style={{ fontFamily: F.display, fontSize: '32px',
              margin: '0 0 8px', fontWeight: 700 }}>작가 신청</h2>
            <p style={{ fontFamily: F.sans, fontSize: '14px', lineHeight: 1.6,
              color: C.fgMuted, margin: '0 0 28px' }}>
              VISTOON에서 본인의 웹툰을 연재하고 싶다면 아래 양식을 작성해 주세요. 
              검토 후 직접 연락드립니다.
            </p>
            <Field label="이름 / 필명 *" value={name} onChange={setName} />
            <Field label="연락 방법 *" value={contact} onChange={setContact}
              placeholder="이메일, 카톡 ID, 인스타그램 등" />
            <Field label="포트폴리오 URL (선택)" value={portfolio} onChange={setPortfolio}
              placeholder="https://..." />
            <Field label="자기소개 / 작품 소개 (선택)" value={message}
              onChange={setMessage} multiline
              placeholder="어떤 웹툰을 연재하고 싶은가요?" />
            {err && <div style={{ color: '#dc2626', fontFamily: F.mono,
              fontSize: '11px', marginTop: '12px', letterSpacing: '0.05em' }}>{err}</div>}
            <div style={{ display: 'flex', gap: '8px', marginTop: '20px' }}>
              <button onClick={onClose} style={{ ...btnGhost, flex: 1 }}>CANCEL</button>
              <button onClick={submit} disabled={submitting}
                style={{ ...btnPrimary, flex: 2, opacity: submitting ? 0.5 : 1 }}>
                {submitting ? '제출 중...' : 'SUBMIT'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// 3. HOME (작품 그리드)
// ════════════════════════════════════════════════════════════════════════════
function Home({ series, user, isAdmin, onSelect, onLogin, onLogout, onAdmin, onApply }) {
  const featured = series[0];
  const rest = series.slice(1);

  return (
    <div style={{ background: C.bg, color: C.fg, minHeight: '100vh' }}>
      <header style={{ borderBottom: `1px solid ${C.border}`, padding: '20px 40px',
        display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: '16px' }}>
          <h1 style={{ fontFamily: F.display, 
            fontSize: '24px', margin: 0, letterSpacing: '-0.02em',
            fontWeight: 700, color: C.accent }}>VISTOON.</h1>
          <span style={{ fontFamily: F.mono, fontSize: '11px', color: C.fgDim }}>EST. 2026</span>
        </div>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          {!isAdmin && (
            <button onClick={onApply} style={{
              ...btnGhost, borderColor: C.accent, color: C.accent,
            }}>작가 신청</button>
          )}
          {user ? (
            <>
              <span style={{ fontFamily: F.mono, fontSize: '11px', color: C.fgMuted,
                letterSpacing: '0.1em', marginRight: '8px' }}>
                {user.email} {isAdmin && <span style={{ color: C.accent }}>· ADMIN</span>}
              </span>
              {isAdmin && <button onClick={onAdmin} style={{
                ...btnGhost,
                borderColor: C.accent, color: C.accent,
              }}>ADMIN</button>}
              <button onClick={onLogout} style={btnGhost}>LOGOUT</button>
            </>
          ) : (
            <button onClick={onLogin} style={btnGhost}>SIGN IN</button>
          )}
        </div>
      </header>

      {series.length === 0 ? (
        <div style={{ padding: '120px 40px', textAlign: 'center' }}>
          <div style={{ fontFamily: F.display, 
            fontSize: '32px', color: C.fgMuted, marginBottom: '12px' }}>
            아직 등록된 작품이 없습니다
          </div>
          <div style={{ fontFamily: F.mono, fontSize: '11px',
            color: C.fgDim, letterSpacing: '0.15em' }}>
            {isAdmin ? 'ADMIN 버튼으로 작품을 추가하세요' : '곧 새 작품이 등록됩니다'}
          </div>
        </div>
      ) : (
        <>
          {featured && (
            <section onClick={() => onSelect(featured)}
              style={{ padding: '80px 40px 60px', cursor: 'pointer' }}>
              <div className="hero-grid" style={{ display: 'grid',
                gridTemplateColumns: '1fr 1fr', gap: '60px', alignItems: 'center',
                maxWidth: '1400px', margin: '0 auto' }}>
                <div>
                  <div style={{ fontFamily: F.mono, fontSize: '11px', color: C.accent,
                    letterSpacing: '0.2em', marginBottom: '20px' }}>FEATURED — 신작</div>
                  <h2 style={{ fontFamily: F.display, 
                    fontSize: 'clamp(48px, 7vw, 96px)', lineHeight: 0.95,
                    margin: '0 0 24px', letterSpacing: '-0.03em',
                    fontWeight: 700, color: C.fg }}>{featured.title}</h2>
                  <div style={{ fontFamily: F.sans, fontSize: '12px', color: C.fgMuted,
                    letterSpacing: '0.15em', textTransform: 'uppercase', marginBottom: '28px' }}>
                    {featured.genre} · {featured.author} · {featured.episodes?.length || 0}화
                  </div>
                  <p style={{ fontFamily: F.sans, fontSize: '17px', lineHeight: 1.7,
                    color: C.cream, maxWidth: '500px', margin: '0 0 36px' }}>
                    {featured.description}
                  </p>
                  <span style={{ fontFamily: F.mono, fontSize: '12px',
                    letterSpacing: '0.2em', borderBottom: `1px solid ${C.fg}`, paddingBottom: '4px' }}>
                    READ →
                  </span>
                </div>
                <div style={{ aspectRatio: '2/3', maxHeight: '70vh',
                  background: featured.cover_url ? `url(${featured.cover_url})` : C.surfaceHi,
                  backgroundSize: 'cover', backgroundPosition: 'center',
                  boxShadow: '0 20px 60px rgba(14,165,233,0.18), 0 8px 20px rgba(15,23,42,0.06)' }} />
              </div>
            </section>
          )}

          {rest.length > 0 && (
            <section style={{ padding: '60px 40px 100px', maxWidth: '1400px', margin: '0 auto' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between',
                alignItems: 'baseline', marginBottom: '40px', paddingBottom: '20px',
                borderBottom: `1px solid ${C.border}` }}>
                <h3 style={{ fontFamily: F.mono, fontSize: '12px', margin: 0,
                  letterSpacing: '0.2em', color: C.fgMuted }}>ALL WORKS</h3>
                <span style={{ fontFamily: F.mono, fontSize: '12px', color: C.fgDim }}>
                  {series.length} TITLES
                </span>
              </div>
              <div style={{ display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '40px 32px' }}>
                {rest.map((s, i) => (
                  <div key={s.id} onClick={() => onSelect(s)}
                    style={{ cursor: 'pointer', transition: 'transform 0.3s' }}
                    onMouseEnter={(e) => (e.currentTarget.style.transform = 'translateY(-4px)')}
                    onMouseLeave={(e) => (e.currentTarget.style.transform = 'translateY(0)')}>
                    <div style={{ aspectRatio: '2/3',
                      background: s.cover_url ? `url(${s.cover_url})` : C.surfaceHi,
                      backgroundSize: 'cover', backgroundPosition: 'center',
                      marginBottom: '16px', position: 'relative' }}>
                      <span style={{ position: 'absolute', top: '16px', left: '16px',
                        fontFamily: F.mono, fontSize: '11px', color: 'white',
                        background: C.accent, padding: '4px 10px',
                        boxShadow: '0 2px 8px rgba(14,165,233,0.4)' }}>
                        {String(i + 2).padStart(2, '0')}
                      </span>
                    </div>
                    <div style={{ fontFamily: F.mono, fontSize: '10px', color: C.fgDim,
                      letterSpacing: '0.15em', marginBottom: '6px' }}>
                      {s.genre.toUpperCase()}
                    </div>
                    <h4 style={{ fontFamily: F.display, 
                      fontSize: '24px', margin: '0 0 6px', fontWeight: 600 }}>{s.title}</h4>
                    <div style={{ fontFamily: F.sans, fontSize: '12px', color: C.fgMuted }}>
                      {s.author} · {s.episodes?.length || 0}화
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}

      <footer style={{ borderTop: `1px solid ${C.border}`, padding: '40px',
        textAlign: 'center', fontFamily: F.mono, fontSize: '11px',
        color: C.fgDim, letterSpacing: '0.15em' }}>
        © VISTOON. — 모두의 웹툰 플랫폼
      </footer>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// 4. SERIES VIEW (회차 리스트)
// ════════════════════════════════════════════════════════════════════════════
function SeriesView({ series, onBack, onSelectEpisode }) {
  return (
    <div style={{ background: C.bg, color: C.fg, minHeight: '100vh' }}>
      <header style={{ borderBottom: `1px solid ${C.border}`,
        padding: '20px 40px', display: 'flex', alignItems: 'center', gap: '20px' }}>
        <button onClick={onBack} style={{ background: 'none', border: 'none',
          color: C.fgMuted, cursor: 'pointer', fontFamily: F.mono,
          fontSize: '12px', letterSpacing: '0.15em', padding: 0 }}>← BACK</button>
      </header>
      <div className="series-grid" style={{ maxWidth: '1100px', margin: '0 auto',
        padding: '60px 40px', display: 'grid', gridTemplateColumns: '380px 1fr',
        gap: '60px', alignItems: 'start' }}>
        <div style={{ aspectRatio: '2/3',
          background: series.cover_url ? `url(${series.cover_url})` : C.surfaceHi,
          backgroundSize: 'cover', backgroundPosition: 'center',
          boxShadow: '0 20px 50px rgba(14,165,233,0.18), 0 6px 16px rgba(15,23,42,0.06)' }} />
        <div>
          <div style={{ fontFamily: F.mono, fontSize: '11px', color: C.accent,
            letterSpacing: '0.2em', marginBottom: '16px' }}>{series.genre.toUpperCase()}</div>
          <h1 style={{ fontFamily: F.display, 
            fontSize: 'clamp(40px, 6vw, 72px)', lineHeight: 0.95,
            margin: '0 0 16px', letterSpacing: '-0.03em',
            fontWeight: 700 }}>{series.title}</h1>
          <div style={{ fontFamily: F.sans, fontSize: '13px', color: C.fgMuted,
            letterSpacing: '0.1em', marginBottom: '32px' }}>
            BY {series.author.toUpperCase()}
          </div>
          <p style={{ fontFamily: F.sans, fontSize: '17px', lineHeight: 1.8,
            color: C.cream, margin: '0 0 48px' }}>{series.description}</p>
          <div style={{ borderTop: `1px solid ${C.border}`, paddingTop: '24px' }}>
            <div style={{ fontFamily: F.mono, fontSize: '11px', color: C.fgMuted,
              letterSpacing: '0.2em', marginBottom: '20px' }}>
              EPISODES — {series.episodes?.length || 0}화
            </div>
            {(!series.episodes || series.episodes.length === 0) ? (
              <div style={{ fontFamily: F.sans, fontSize: '14px', color: C.fgDim,
                 padding: '40px 0', textAlign: 'center' }}>
                아직 등록된 회차가 없습니다.
              </div>
            ) : (
              series.episodes.map((ep) => (
                <div key={ep.id} onClick={() => onSelectEpisode(ep)}
                  style={{ borderBottom: `1px solid ${C.border}`, padding: '20px 0',
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                    cursor: 'pointer', transition: 'padding 0.2s' }}
                  onMouseEnter={(e) => (e.currentTarget.style.paddingLeft = '8px')}
                  onMouseLeave={(e) => (e.currentTarget.style.paddingLeft = '0')}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontFamily: F.display, 
                      fontSize: '20px', marginBottom: '4px' }}>{ep.title}</div>
                    <div style={{ fontFamily: F.mono, fontSize: '11px',
                      color: C.fgDim, letterSpacing: '0.1em' }}>
                      {ep.published_at} · {ep.panels?.length || 0} PANELS
                    </div>
                  </div>
                  <span style={{ fontFamily: F.mono, fontSize: '12px',
                    color: C.fgMuted, letterSpacing: '0.2em' }}>READ →</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// 댓글 시스템
// ════════════════════════════════════════════════════════════════════════════
function Comments({ sb, user, profile, isAdmin, episodeId, onLogin }) {
  const [comments, setComments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editText, setEditText] = useState('');

  const cleanName = (name) => (name || '').split('@')[0] || '익명';

  const reload = async () => {
    setLoading(true);
    try {
      const data = await sb.select('comments',
        `episode_id=eq.${episodeId}&order=created_at.desc`);
      setComments(data || []);
    } catch (e) {
      console.error('댓글 로드 실패:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { reload(); }, [episodeId]);

  const submit = async () => {
    if (!text.trim() || !user) return;
    setSubmitting(true);
    try {
      const displayName = cleanName(profile?.display_name || user.email);
      await sb.insert('comments', {
        episode_id: episodeId,
        user_id: user.id,
        display_name: displayName,
        content: text.trim(),
      }, false);  // representation 안 받음
      setText('');
      await reload();
    } catch (e) {
      alert('댓글 작성 실패: ' + e.message);
    } finally {
      setSubmitting(false);
    }
  };

  const startEdit = (c) => {
    setEditingId(c.id);
    setEditText(c.content);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditText('');
  };

  const saveEdit = async (id) => {
    if (!editText.trim()) return;
    try {
      await sb.update('comments', `id=eq.${id}`, {
        content: editText.trim(),
        updated_at: new Date().toISOString(),
      });
      setEditingId(null);
      setEditText('');
      await reload();
    } catch (e) {
      alert('수정 실패: ' + e.message);
    }
  };

  const remove = async (id) => {
    if (!confirm('이 댓글을 삭제할까요?')) return;
    try {
      await sb.delete('comments', `id=eq.${id}`);
      await reload();
    } catch (e) {
      alert('삭제 실패: ' + e.message);
    }
  };

  const timeAgo = (iso) => {
    const diff = (Date.now() - new Date(iso).getTime()) / 1000;
    if (diff < 60) return '방금 전';
    if (diff < 3600) return `${Math.floor(diff / 60)}분 전`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}시간 전`;
    if (diff < 604800) return `${Math.floor(diff / 86400)}일 전`;
    return new Date(iso).toLocaleDateString('ko-KR');
  };

  return (
    <div style={{ background: C.surface, padding: '60px 20px',
      borderTop: `1px solid ${C.border}` }}>
      <div style={{ maxWidth: '720px', margin: '0 auto' }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: '12px',
          marginBottom: '24px', paddingBottom: '12px',
          borderBottom: `1px solid ${C.border}` }}>
          <h3 style={{ fontFamily: F.display, fontSize: '20px',
            margin: 0, fontWeight: 700, color: C.fg }}>댓글</h3>
          <span style={{ fontFamily: F.mono, fontSize: '11px',
            color: C.fgDim, letterSpacing: '0.15em' }}>
            {comments.length}
          </span>
        </div>

        {/* 작성 폼 */}
        {user ? (
          <div style={{ marginBottom: '32px' }}>
            <div style={{ fontFamily: F.mono, fontSize: '10px',
              color: C.fgMuted, letterSpacing: '0.2em',
              marginBottom: '6px' }}>
              {cleanName(profile?.display_name || user.email).toUpperCase()}
              {isAdmin && <span style={{ color: C.accent }}> · ADMIN</span>}
            </div>
            <CommentEditor
              value={text}
              onChange={setText}
              placeholder="댓글을 남겨주세요"
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end',
              marginTop: '8px' }}>
              <button onClick={submit} disabled={submitting || !text.trim()}
                style={{ ...btnPrimary, opacity: (submitting || !text.trim()) ? 0.4 : 1 }}>
                {submitting ? '작성 중...' : '작성'}
              </button>
            </div>
          </div>
        ) : (
          <div style={{ padding: '20px', background: '#ffffff',
            border: `1px dashed ${C.border}`, borderRadius: '6px',
            textAlign: 'center', marginBottom: '32px' }}>
            <p style={{ fontFamily: F.sans, fontSize: '14px',
              color: C.fgMuted, margin: '0 0 12px' }}>
              댓글을 남기려면 로그인이 필요해요
            </p>
            <button onClick={onLogin} style={btnPrimary}>SIGN IN</button>
          </div>
        )}

        {/* 댓글 리스트 */}
        {loading ? (
          <div style={{ padding: '40px 0', textAlign: 'center',
            fontFamily: F.mono, fontSize: '11px',
            color: C.fgDim, letterSpacing: '0.2em' }}>LOADING…</div>
        ) : comments.length === 0 ? (
          <div style={{ padding: '40px 0', textAlign: 'center',
            fontFamily: F.sans, fontSize: '14px', color: C.fgDim }}>
            첫 댓글을 남겨주세요.
          </div>
        ) : (
          comments.map((c) => {
            const isOwn = user && c.user_id === user.id;
            const canDelete = isOwn || isAdmin;
            const isEditing = editingId === c.id;
            return (
              <div key={c.id} style={{ background: '#ffffff',
                border: `1px solid ${C.border}`, padding: '16px',
                borderRadius: '6px', marginBottom: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between',
                  alignItems: 'baseline', marginBottom: '8px', gap: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px' }}>
                    <span style={{ fontFamily: F.sans, fontSize: '13px',
                      fontWeight: 600, color: C.fg }}>
                      {c.display_name}
                    </span>
                    <span style={{ fontFamily: F.mono, fontSize: '10px',
                      color: C.fgDim, letterSpacing: '0.1em' }}>
                      {timeAgo(c.created_at)}
                      {c.updated_at && c.updated_at !== c.created_at && ' (수정됨)'}
                    </span>
                  </div>
                  {!isEditing && (isOwn || canDelete) && (
                    <div style={{ display: 'flex', gap: '4px' }}>
                      {isOwn && (
                        <button onClick={() => startEdit(c)} style={{
                          background: 'none', border: 'none',
                          color: C.fgMuted, fontFamily: F.mono,
                          fontSize: '10px', letterSpacing: '0.15em',
                          cursor: 'pointer', padding: '2px 6px' }}>수정</button>
                      )}
                      {canDelete && (
                        <button onClick={() => remove(c.id)} style={{
                          background: 'none', border: 'none',
                          color: '#dc2626', fontFamily: F.mono,
                          fontSize: '10px', letterSpacing: '0.15em',
                          cursor: 'pointer', padding: '2px 6px' }}>삭제</button>
                      )}
                    </div>
                  )}
                </div>

                {isEditing ? (
                  <>
                    <CommentEditor
                      value={editText}
                      onChange={setEditText}
                      placeholder="수정 내용"
                    />
                    <div style={{ display: 'flex', gap: '6px',
                      justifyContent: 'flex-end', marginTop: '8px' }}>
                      <button onClick={cancelEdit} style={{
                        ...btnGhost, fontSize: '10px' }}>취소</button>
                      <button onClick={() => saveEdit(c.id)}
                        disabled={!editText.trim()}
                        style={{ ...btnPrimary, fontSize: '10px',
                          opacity: !editText.trim() ? 0.4 : 1 }}>저장</button>
                    </div>
                  </>
                ) : (
                  <div style={{ fontFamily: F.sans, fontSize: '14px',
                    lineHeight: 1.6, color: C.fg,
                    whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                    {c.content}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

// 댓글 입력용 textarea — IME 안전
function CommentEditor({ value, onChange, placeholder }) {
  const composingRef = useRef(false);
  const [local, setLocal] = useState(value);

  useEffect(() => {
    if (!composingRef.current) setLocal(value);
  }, [value]);

  const handleChange = (v) => {
    setLocal(v);
    if (!composingRef.current) onChange(v);
  };

  return (
    <textarea
      value={local}
      placeholder={placeholder}
      rows={3}
      onChange={(e) => handleChange(e.target.value)}
      onCompositionStart={() => { composingRef.current = true; }}
      onCompositionEnd={(e) => {
        composingRef.current = false;
        handleChange(e.target.value);
      }}
      style={{
        ...inputStyle,
        resize: 'vertical',
        fontFamily: F.sans,
        minHeight: '70px',
      }}
    />
  );
}

// ════════════════════════════════════════════════════════════════════════════
// 5. READER (세로 스크롤)
// ════════════════════════════════════════════════════════════════════════════
function Reader({ series, episode, sb, user, profile, isAdmin, onBack, onPrev, onNext, onLogin }) {
  const epIdx = series.episodes.findIndex((e) => e.id === episode.id);
  const hasPrev = epIdx > 0;
  const hasNext = epIdx < series.episodes.length - 1;

  return (
    <div style={{ background: C.bg, color: C.fg, minHeight: '100vh' }}>
      <header style={{ position: 'sticky', top: 0, zIndex: 10,
        background: 'rgba(255,255,255,0.92)', backdropFilter: 'blur(12px)',
        borderBottom: `1px solid ${C.border}`, padding: '16px 24px',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <button onClick={onBack} style={{ background: 'none', border: 'none',
          color: C.fgMuted, cursor: 'pointer', fontFamily: F.mono,
          fontSize: '11px', letterSpacing: '0.15em', padding: 0 }}>
          ← {series.title}
        </button>
        <div style={{ fontFamily: F.mono, fontSize: '11px',
          color: C.fgMuted, letterSpacing: '0.15em' }}>{episode.title}</div>
      </header>
      <div style={{ maxWidth: '720px', margin: '0 auto', padding: '40px 0' }}>
        {(episode.panels || []).map((src, i) => (
          <img key={i} src={src} alt={`패널 ${i + 1}`}
            style={{ display: 'block', width: '100%', height: 'auto' }} />
        ))}
        <div style={{ padding: '60px 40px', textAlign: 'center',
          borderTop: `1px solid ${C.border}`, marginTop: '60px' }}>
          <div style={{ fontFamily: F.display, 
            fontSize: '32px', marginBottom: '32px', color: C.cream }}>— fin —</div>
          <div style={{ display: 'flex', gap: '12px', justifyContent: 'center', flexWrap: 'wrap' }}>
            {hasPrev && <button onClick={onPrev} style={btnGhost}>← 이전 화</button>}
            <button onClick={onBack} style={btnGhost}>목록</button>
            {hasNext && <button onClick={onNext} style={btnAccent}>다음 화 →</button>}
          </div>
        </div>
      </div>

      {/* 댓글 섹션 */}
      <Comments
        sb={sb}
        user={user}
        profile={profile}
        isAdmin={isAdmin}
        episodeId={episode.id}
        onLogin={onLogin}
      />
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// 6. ADMIN PANEL (작품/회차/패널 관리)
// ════════════════════════════════════════════════════════════════════════════
function AdminPanel({ sb, onClose, onRefresh }) {
  const [tab, setTab] = useState('works'); // 'works' | 'applications'
  const [allSeries, setAllSeries] = useState([]);
  const [activeS, setActiveS] = useState(null);  // 선택된 series id
  const [activeE, setActiveE] = useState(null);  // 선택된 episode id
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState('');

  const reload = async () => {
    setBusy(true);
    try {
      const s = await sb.select('series', 'order=display_order.asc,created_at.asc');
      const e = await sb.select('episodes', 'order=series_id.asc,display_order.asc');
      const merged = s.map((row) => ({
        ...row, episodes: e.filter((ep) => ep.series_id === row.id),
      }));
      setAllSeries(merged);
    } catch (err) {
      alert('로드 실패: ' + err.message);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => { reload(); }, []);

  const flashOk = (msg = 'SAVED') => {
    setFlash(msg);
    setTimeout(() => setFlash(''), 1500);
  };

  // ── 작품 ────────────────────────────────────────
  const addSeries = async () => {
    const order = allSeries.length;
    try {
      const created = await sb.insert('series', {
        title: '제목 없음', author: '지함', genre: '드라마',
        description: '설명을 입력하세요.', display_order: order,
      });
      await reload(); setActiveS(created.id); flashOk();
    } catch (e) { alert('생성 실패: ' + e.message); }
  };

  const updSeries = async (id, patch) => {
    try {
      await sb.update('series', `id=eq.${id}`, patch);
      setAllSeries((arr) => arr.map((s) => s.id === id ? { ...s, ...patch } : s));
      flashOk();
    } catch (e) { alert('수정 실패: ' + e.message); }
  };

  const delSeries = async (id) => {
    if (!confirm('정말 삭제할까요? 회차도 함께 삭제됩니다.')) return;
    try {
      await sb.delete('series', `id=eq.${id}`);
      if (activeS === id) setActiveS(null);
      await reload();
    } catch (e) { alert('삭제 실패: ' + e.message); }
  };

  // ── 회차 ────────────────────────────────────────
  const addEpisode = async (seriesId) => {
    const series = allSeries.find((s) => s.id === seriesId);
    const epNum = (series.episodes?.length || 0) + 1;
    try {
      const created = await sb.insert('episodes', {
        series_id: seriesId,
        title: `${String(epNum).padStart(2, '0')}화 — 새 회차`,
        panels: [], display_order: epNum,
      });
      await reload(); setActiveE(created.id); flashOk();
    } catch (e) { alert('생성 실패: ' + e.message); }
  };

  const updEpisode = async (id, patch) => {
    try {
      await sb.update('episodes', `id=eq.${id}`, patch);
      setAllSeries((arr) => arr.map((s) => ({
        ...s, episodes: (s.episodes || []).map((e) => e.id === id ? { ...e, ...patch } : e),
      })));
      flashOk();
    } catch (e) { alert('수정 실패: ' + e.message); }
  };

  const delEpisode = async (id) => {
    if (!confirm('이 회차를 삭제할까요?')) return;
    try {
      await sb.delete('episodes', `id=eq.${id}`);
      if (activeE === id) setActiveE(null);
      await reload();
    } catch (e) { alert('삭제 실패: ' + e.message); }
  };

  // ── 패널 (Storage 업로드) ─────────────────────────
  const uploadCover = async (seriesId, file) => {
    setBusy(true);
    try {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const path = `covers/${seriesId}_${Date.now()}_${safeName}`;
      const url = await sb.uploadFile('webtoons', path, file);
      await updSeries(seriesId, { cover_url: url });
    } catch (e) { alert('업로드 실패: ' + e.message); }
    finally { setBusy(false); }
  };

  const uploadPanels = async (episode, files) => {
    setBusy(true);
    try {
      const urls = [];
      for (const file of files) {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const path = `panels/${episode.id}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}_${safeName}`;
        const url = await sb.uploadFile('webtoons', path, file);
        urls.push(url);
      }
      const newPanels = [...(episode.panels || []), ...urls];
      await updEpisode(episode.id, { panels: newPanels });
    } catch (e) { alert('업로드 실패: ' + e.message); }
    finally { setBusy(false); }
  };

  const removePanel = async (episode, idx) => {
    const newPanels = episode.panels.filter((_, i) => i !== idx);
    await updEpisode(episode.id, { panels: newPanels });
  };

  const movePanel = async (episode, idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= episode.panels.length) return;
    const arr = [...episode.panels];
    [arr[idx], arr[target]] = [arr[target], arr[idx]];
    await updEpisode(episode.id, { panels: arr });
  };

  const activeSeries = allSeries.find((s) => s.id === activeS);
  const activeEpisode = activeSeries?.episodes?.find((e) => e.id === activeE);

  return (
    <div style={{ position: 'fixed', inset: 0, background: C.bg, zIndex: 50, overflow: 'auto' }}>
      <header style={{ position: 'sticky', top: 0, zIndex: 10, background: C.bg,
        borderBottom: `1px solid ${C.border}`, padding: '16px 32px',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        flexWrap: 'wrap', gap: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: '20px' }}>
          <h1 style={{ fontFamily: F.display, 
            fontSize: '22px', margin: 0, fontWeight: 700 }}>관리자 콘솔</h1>
          <span style={{ fontFamily: F.mono, fontSize: '11px',
            color: flash ? C.ok : (busy ? C.accent : C.fgDim),
            letterSpacing: '0.15em', transition: 'color 0.3s' }}>
            {flash || (busy ? 'SYNCING…' : 'READY')}
          </span>
        </div>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <button onClick={() => setTab('works')} style={{
            ...btnGhost,
            ...(tab === 'works' ? { borderColor: C.accent, color: C.accent } : {}),
          }}>작품 관리</button>
          <button onClick={() => setTab('applications')} style={{
            ...btnGhost,
            ...(tab === 'applications' ? { borderColor: C.accent, color: C.accent } : {}),
          }}>작가 신청서</button>
          <button onClick={() => { onRefresh(); onClose(); }} style={btnGhost}>✕ CLOSE</button>
        </div>
      </header>

      {tab === 'applications' ? (
        <ApplicationsTab sb={sb} flashOk={flashOk} setBusy={setBusy} />
      ) : (
      <div className="admin-grid" style={{ display: 'grid',
        gridTemplateColumns: '320px 320px 1fr', minHeight: 'calc(100vh - 65px)' }}>
        {/* 작품 목록 */}
        <aside style={{ borderRight: `1px solid ${C.border}`,
          padding: '24px 20px', background: C.surface }}>
          <div style={{ display: 'flex', justifyContent: 'space-between',
            alignItems: 'center', marginBottom: '16px', paddingBottom: '8px',
            borderBottom: `1px solid ${C.border}` }}>
            <h3 style={{ fontFamily: F.mono, fontSize: '11px', color: C.fgMuted,
              letterSpacing: '0.2em', margin: 0 }}>작품</h3>
            <button onClick={addSeries} style={{ background: 'none', border: 'none',
              color: C.accent, fontFamily: F.mono, fontSize: '11px',
              letterSpacing: '0.15em', cursor: 'pointer', padding: 0 }}>+ 새 작품</button>
          </div>
          {allSeries.map((s, i) => (
            <div key={s.id} onClick={() => { setActiveS(s.id); setActiveE(null); }}
              style={{ padding: '12px 14px', marginBottom: '6px',
                background: activeS === s.id ? C.surfaceHi : 'transparent',
                border: `1px solid ${activeS === s.id ? C.accent : 'transparent'}`,
                cursor: 'pointer' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontFamily: F.mono, fontSize: '10px',
                    color: C.fgDim, letterSpacing: '0.15em', marginBottom: '4px' }}>
                    {String(i + 1).padStart(2, '0')}
                  </div>
                  <div style={{ fontFamily: F.display, 
                    fontSize: '15px', overflow: 'hidden', textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap' }}>{s.title}</div>
                  <div style={{ fontFamily: F.mono, fontSize: '10px',
                    color: C.fgDim, letterSpacing: '0.1em', marginTop: '2px' }}>
                    {s.episodes?.length || 0}화 · {s.genre}
                  </div>
                </div>
                <div onClick={(e) => e.stopPropagation()}>
                  <IconBtn onClick={() => delSeries(s.id)} danger>✕</IconBtn>
                </div>
              </div>
            </div>
          ))}
        </aside>

        {/* 작품 정보 + 회차 목록 */}
        <aside style={{ borderRight: `1px solid ${C.border}`,
          padding: '24px 20px', background: C.surface }}>
          {!activeSeries ? (
            <div style={{ padding: '40px 0', textAlign: 'center', fontFamily: F.sans,
              fontSize: '13px', color: C.fgDim }}>
              좌측에서 작품을 선택하세요
            </div>
          ) : (
            <>
              <h3 style={{ fontFamily: F.mono, fontSize: '11px', color: C.fgMuted,
                letterSpacing: '0.2em', margin: '0 0 16px',
                paddingBottom: '8px', borderBottom: `1px solid ${C.border}` }}>작품 정보</h3>
              <Field label="제목" value={activeSeries.title}
                onChange={(v) => updSeries(activeSeries.id, { title: v })} />
              <Field label="작가" value={activeSeries.author}
                onChange={(v) => updSeries(activeSeries.id, { author: v })} />
              <Field label="장르" value={activeSeries.genre}
                onChange={(v) => updSeries(activeSeries.id, { genre: v })} />
              <Field label="설명" value={activeSeries.description || ''} multiline
                onChange={(v) => updSeries(activeSeries.id, { description: v })} />
              <Label>표지</Label>
              {activeSeries.cover_url && (
                <div style={{ aspectRatio: '2/3',
                  background: `url(${activeSeries.cover_url})`,
                  backgroundSize: 'cover', backgroundPosition: 'center',
                  marginBottom: '8px', maxWidth: '180px',
                  border: `1px solid ${C.border}` }} />
              )}
              <FileUpload accept="image/*" label="표지 이미지 업로드"
                onFiles={(files) => files[0] && uploadCover(activeSeries.id, files[0])} />

              <div style={{ height: '32px' }} />

              <div style={{ display: 'flex', justifyContent: 'space-between',
                alignItems: 'center', marginBottom: '16px', paddingBottom: '8px',
                borderBottom: `1px solid ${C.border}` }}>
                <h3 style={{ fontFamily: F.mono, fontSize: '11px', color: C.fgMuted,
                  letterSpacing: '0.2em', margin: 0 }}>회차</h3>
                <button onClick={() => addEpisode(activeSeries.id)}
                  style={{ background: 'none', border: 'none', color: C.accent,
                    fontFamily: F.mono, fontSize: '11px', letterSpacing: '0.15em',
                    cursor: 'pointer', padding: 0 }}>+ 새 회차</button>
              </div>
              {(activeSeries.episodes || []).map((ep, i) => (
                <div key={ep.id} onClick={() => setActiveE(ep.id)}
                  style={{ padding: '12px 14px', marginBottom: '6px',
                    background: activeE === ep.id ? C.surfaceHi : 'transparent',
                    border: `1px solid ${activeE === ep.id ? C.accent : 'transparent'}`,
                    cursor: 'pointer' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontFamily: F.mono, fontSize: '10px',
                        color: C.fgDim, letterSpacing: '0.15em', marginBottom: '4px' }}>
                        {String(i + 1).padStart(2, '0')}
                      </div>
                      <div style={{ fontFamily: F.display, 
                        fontSize: '15px', overflow: 'hidden', textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap' }}>{ep.title}</div>
                      <div style={{ fontFamily: F.mono, fontSize: '10px',
                        color: C.fgDim, letterSpacing: '0.1em', marginTop: '2px' }}>
                        {ep.panels?.length || 0} 패널
                      </div>
                    </div>
                    <div onClick={(e) => e.stopPropagation()}>
                      <IconBtn onClick={() => delEpisode(ep.id)} danger>✕</IconBtn>
                    </div>
                  </div>
                </div>
              ))}
            </>
          )}
        </aside>

        {/* 회차 편집 */}
        <main style={{ padding: '32px', background: C.bg }}>
          {!activeEpisode ? (
            <div style={{ padding: '120px 0', textAlign: 'center', fontFamily: F.sans,
              fontSize: '13px', color: C.fgDim }}>
              {activeSeries ? '회차를 선택하세요' : ''}
            </div>
          ) : (
            <div style={{ maxWidth: '720px' }}>
              <h3 style={{ fontFamily: F.mono, fontSize: '11px', color: C.fgMuted,
                letterSpacing: '0.2em', margin: '0 0 16px',
                paddingBottom: '8px', borderBottom: `1px solid ${C.border}` }}>회차 편집</h3>
              <Field label="회차 제목" value={activeEpisode.title}
                onChange={(v) => updEpisode(activeEpisode.id, { title: v })} />
              <Field label="발행일" type="date" value={activeEpisode.published_at}
                onChange={(v) => updEpisode(activeEpisode.id, { published_at: v })} />

              <div style={{ height: '20px' }} />
              <h3 style={{ fontFamily: F.mono, fontSize: '11px', color: C.fgMuted,
                letterSpacing: '0.2em', margin: '0 0 12px' }}>
                패널 ({activeEpisode.panels?.length || 0})
              </h3>

              <div style={{ background: C.surface, border: `1px solid ${C.border}`,
                padding: '16px', marginBottom: '20px' }}>
                <FileUpload accept="image/*" multiple
                  label="패널 이미지 업로드 (여러 장 선택 가능)"
                  onFiles={(files) => uploadPanels(activeEpisode, files)} />
                <div style={{ fontFamily: F.mono, fontSize: '10px', color: C.fgDim,
                  marginTop: '8px', letterSpacing: '0.1em' }}>
                  Supabase Storage에 업로드됩니다.
                </div>
              </div>

              {(activeEpisode.panels || []).length === 0 ? (
                <div style={{ padding: '40px 0', textAlign: 'center',
                  fontFamily: F.sans, fontSize: '13px', color: C.fgDim,
                  }}>아직 패널이 없습니다.</div>
              ) : (
                activeEpisode.panels.map((src, i) => (
                  <div key={i} style={{ border: `1px solid ${C.border}`,
                    marginBottom: '12px', background: C.surface }}>
                    <div style={{ padding: '8px 12px',
                      borderBottom: `1px solid ${C.border}`, display: 'flex',
                      justifyContent: 'space-between', alignItems: 'center',
                      fontFamily: F.mono, fontSize: '11px', color: C.fgMuted,
                      letterSpacing: '0.15em' }}>
                      <span>PANEL {String(i + 1).padStart(2, '0')}</span>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <IconBtn onClick={() => movePanel(activeEpisode, i, -1)}>↑</IconBtn>
                        <IconBtn onClick={() => movePanel(activeEpisode, i, 1)}>↓</IconBtn>
                        <IconBtn onClick={() => removePanel(activeEpisode, i)} danger>✕</IconBtn>
                      </div>
                    </div>
                    <img src={src} alt={`패널 ${i + 1}`}
                      style={{ display: 'block', width: '100%' }} />
                  </div>
                ))
              )}
            </div>
          )}
        </main>
      </div>
      )}
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// 신청서 탭
// ════════════════════════════════════════════════════════════════════════════
function ApplicationsTab({ sb, flashOk, setBusy }) {
  const [apps, setApps] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');

  const reload = async () => {
    setLoading(true);
    try {
      const data = await sb.select('applications', 'order=created_at.desc');
      setApps(data || []);
    } catch (e) {
      alert('로드 실패: ' + e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { reload(); }, []);

  const updateStatus = async (id, status) => {
    setBusy(true);
    try {
      await sb.update('applications', `id=eq.${id}`, { status });
      setApps((arr) => arr.map((a) => a.id === id ? { ...a, status } : a));
      flashOk('UPDATED');
    } catch (e) { alert('수정 실패: ' + e.message); }
    finally { setBusy(false); }
  };

  const updateNote = async (id, note) => {
    try {
      await sb.update('applications', `id=eq.${id}`, { admin_note: note });
      setApps((arr) => arr.map((a) => a.id === id ? { ...a, admin_note: note } : a));
    } catch (e) { alert('메모 저장 실패: ' + e.message); }
  };

  const deleteApp = async (id) => {
    if (!confirm('이 신청서를 삭제할까요? 복구 불가.')) return;
    setBusy(true);
    try {
      await sb.delete('applications', `id=eq.${id}`);
      setApps((arr) => arr.filter((a) => a.id !== id));
      flashOk('DELETED');
    } catch (e) { alert('삭제 실패: ' + e.message); }
    finally { setBusy(false); }
  };

  const filtered = filter === 'all' ? apps : apps.filter((a) => a.status === filter);
  const counts = {
    all: apps.length,
    pending: apps.filter((a) => a.status === 'pending').length,
    reviewing: apps.filter((a) => a.status === 'reviewing').length,
    approved: apps.filter((a) => a.status === 'approved').length,
    rejected: apps.filter((a) => a.status === 'rejected').length,
  };

  const STATUS_LABELS = {
    pending: { ko: '대기', color: '#f59e0b' },
    reviewing: { ko: '검토중', color: C.accent },
    approved: { ko: '승인', color: C.ok },
    rejected: { ko: '거절', color: '#dc2626' },
  };

  const FILTERS = [
    { key: 'all', label: '전체' },
    { key: 'pending', label: '대기' },
    { key: 'reviewing', label: '검토중' },
    { key: 'approved', label: '승인' },
    { key: 'rejected', label: '거절' },
  ];

  return (
    <div style={{ padding: '32px', maxWidth: '1000px', margin: '0 auto' }}>
      {/* 필터 */}
      <div style={{ display: 'flex', gap: '8px', marginBottom: '24px', flexWrap: 'wrap' }}>
        {FILTERS.map((f) => (
          <button key={f.key} onClick={() => setFilter(f.key)} style={{
            ...btnGhost,
            ...(filter === f.key ? { borderColor: C.accent, color: C.accent } : {}),
          }}>
            {f.label} ({counts[f.key]})
          </button>
        ))}
        <div style={{ flex: 1 }} />
        <button onClick={reload} style={btnGhost}>↻ 새로고침</button>
      </div>

      {loading ? (
        <div style={{ padding: '60px 0', textAlign: 'center', fontFamily: F.mono,
          fontSize: '11px', color: C.fgMuted, letterSpacing: '0.2em' }}>
          LOADING…
        </div>
      ) : filtered.length === 0 ? (
        <div style={{ padding: '60px 0', textAlign: 'center',
          fontFamily: F.sans, fontSize: '14px', color: C.fgDim }}>
          {filter === 'all' ? '아직 작가 신청이 없습니다.' : '해당하는 신청서가 없습니다.'}
        </div>
      ) : (
        filtered.map((app) => {
          const sLabel = STATUS_LABELS[app.status] || STATUS_LABELS.pending;
          return (
            <div key={app.id} style={{ background: C.surface,
              border: `1px solid ${C.border}`, padding: '24px',
              marginBottom: '16px', borderRadius: '6px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between',
                alignItems: 'flex-start', marginBottom: '16px', gap: '16px',
                flexWrap: 'wrap' }}>
                <div>
                  <h3 style={{ fontFamily: F.display, fontSize: '22px',
                    margin: '0 0 4px', fontWeight: 700 }}>{app.name}</h3>
                  <div style={{ fontFamily: F.mono, fontSize: '11px',
                    color: C.fgDim, letterSpacing: '0.1em' }}>
                    {new Date(app.created_at).toLocaleString('ko-KR')}
                  </div>
                </div>
                <span style={{
                  fontFamily: F.mono, fontSize: '11px', letterSpacing: '0.15em',
                  padding: '6px 14px', borderRadius: '20px',
                  background: sLabel.color + '20', color: sLabel.color,
                  border: `1px solid ${sLabel.color}40`,
                }}>
                  {sLabel.ko.toUpperCase()}
                </span>
              </div>

              <div style={{ fontFamily: F.sans, fontSize: '14px', lineHeight: 1.7,
                color: C.fg, marginBottom: '8px' }}>
                <strong style={{ color: C.fgMuted }}>연락처:</strong>{' '}
                <span style={{ userSelect: 'all' }}>{app.contact}</span>
              </div>

              {app.portfolio_url && (
                <div style={{ fontFamily: F.sans, fontSize: '14px',
                  color: C.fg, marginBottom: '8px' }}>
                  <strong style={{ color: C.fgMuted }}>포트폴리오:</strong>{' '}
                  <a href={app.portfolio_url} target="_blank" rel="noreferrer"
                    style={{ color: C.accent, wordBreak: 'break-all' }}>
                    {app.portfolio_url}
                  </a>
                </div>
              )}

              {app.message && (
                <div style={{ marginTop: '16px', padding: '14px',
                  background: '#ffffff', borderRadius: '4px',
                  border: `1px solid ${C.border}` }}>
                  <div style={{ fontFamily: F.mono, fontSize: '10px',
                    color: C.fgMuted, letterSpacing: '0.2em',
                    marginBottom: '8px' }}>MESSAGE</div>
                  <p style={{ fontFamily: F.sans, fontSize: '14px',
                    lineHeight: 1.7, margin: 0, whiteSpace: 'pre-wrap' }}>
                    {app.message}
                  </p>
                </div>
              )}

              <div style={{ marginTop: '16px' }}>
                <Field label="관리자 메모"
                  value={app.admin_note || ''}
                  onChange={(v) => updateNote(app.id, v)}
                  multiline placeholder="검토 메모, 연락 내역 등" />
              </div>

              <div style={{ display: 'flex', gap: '8px', marginTop: '12px',
                flexWrap: 'wrap' }}>
                <button onClick={() => updateStatus(app.id, 'pending')}
                  style={{ ...btnGhost, fontSize: '10px' }}>대기로</button>
                <button onClick={() => updateStatus(app.id, 'reviewing')}
                  style={{ ...btnGhost, fontSize: '10px' }}>검토중</button>
                <button onClick={() => updateStatus(app.id, 'approved')}
                  style={{ ...btnGhost, fontSize: '10px',
                    borderColor: C.ok, color: C.ok }}>승인</button>
                <button onClick={() => updateStatus(app.id, 'rejected')}
                  style={{ ...btnGhost, fontSize: '10px',
                    borderColor: '#dc2626', color: '#dc2626' }}>거절</button>
                <div style={{ flex: 1 }} />
                <button onClick={() => deleteApp(app.id)}
                  style={{ ...btnGhost, fontSize: '10px',
                    borderColor: '#dc2626', color: '#dc2626' }}>삭제</button>
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}

function FileUpload({ label, accept, multiple, onFiles }) {
  const ref = useRef(null);
  return (
    <>
      <input ref={ref} type="file" accept={accept} multiple={multiple}
        onChange={(e) => {
          if (e.target.files?.length) {
            onFiles(Array.from(e.target.files));
            e.target.value = '';
          }
        }} style={{ display: 'none' }} />
      <button onClick={() => ref.current?.click()}
        style={{ background: 'transparent', border: `1px dashed ${C.border}`,
          color: C.fgMuted, padding: '12px 16px', fontFamily: F.mono,
          fontSize: '11px', letterSpacing: '0.15em', cursor: 'pointer',
          width: '100%' }}>
        ⬆ {label.toUpperCase()}
      </button>
    </>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// MAIN APP
// ════════════════════════════════════════════════════════════════════════════
export default function App() {
  const [config, setConfig] = useState(null);
  const [sb, setSb] = useState(null);
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [series, setSeries] = useState([]);
  const [view, setView] = useState('home');
  const [selS, setSelS] = useState(null);
  const [selE, setSelE] = useState(null);
  const [showAuth, setShowAuth] = useState(false);
  const [showAdmin, setShowAdmin] = useState(false);
  const [showApply, setShowApply] = useState(false);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  // 1) 설정 로드 — 코드에 박힌 값을 우선 사용
  useEffect(() => {
    if (SUPABASE_URL && SUPABASE_ANON_KEY) {
      setConfig({ url: SUPABASE_URL, key: SUPABASE_ANON_KEY });
    } else {
      // 폴백: localStorage (코드에 값이 없을 때만)
      try {
        const raw = localStorage.getItem('sb_config');
        if (raw) setConfig(JSON.parse(raw));
      } catch {}
    }
    setLoading(false);
  }, []);

  // 2) 클라이언트 생성 + 세션 복원
  useEffect(() => {
    if (!config) return;
    const client = new SB(config.url, config.key);
    client.loadSession();
    setSb(client);
    (async () => {
      if (client.session) {
        const u = await client.getUser();
        if (u) {
          setUser(u);
          await loadProfile(client, u.id);
        }
      }
      await loadSeries(client);
    })();
  }, [config]);

  const loadProfile = async (client, userId) => {
    try {
      const p = await client.select('profiles', `id=eq.${userId}&select=*`);
      setProfile(p?.[0] || null);
    } catch (e) {
      console.error('Profile load error:', e);
      setProfile(null);
    }
  };

  const loadSeries = async (client = sb) => {
    if (!client) return;
    try {
      const s = await client.select('series', 'order=display_order.asc,created_at.asc');
      const e = await client.select('episodes', 'order=series_id.asc,display_order.asc');
      const merged = (s || []).map((row) => ({
        ...row, episodes: (e || []).filter((ep) => ep.series_id === row.id),
      }));
      setSeries(merged);
      setErr('');
    } catch (e) {
      setErr('데이터 로드 실패: ' + e.message);
    }
  };

  const saveConfig = (cfg) => {
    localStorage.setItem('sb_config', JSON.stringify(cfg));
    setConfig(cfg);
  };

  const handleAuthSuccess = async () => {
    setShowAuth(false);
    if (!sb) return;
    const u = await sb.getUser();
    if (u) {
      setUser(u);
      await loadProfile(sb, u.id);
    }
    await loadSeries();
  };

  const handleLogout = async () => {
    if (!sb) return;
    await sb.signOut();
    setUser(null); setProfile(null);
    await loadSeries();
  };

  const isAdmin = profile?.role === 'admin';

  // 항상 최신 series 데이터 사용
  const currentSeries = selS ? series.find((s) => s.id === selS.id) : null;
  const currentEpisode = currentSeries && selE
    ? currentSeries.episodes.find((e) => e.id === selE.id) : null;

  if (loading) {
    return <div style={{ background: C.bg, color: C.fgMuted, minHeight: '100vh',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontFamily: F.mono, fontSize: '11px', letterSpacing: '0.2em' }}>LOADING…</div>;
  }

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Quicksand:wght@400;500;600;700&family=Jua&family=Noto+Sans+KR:wght@400;500;700&display=swap');
        @import url('https://cdn.jsdelivr.net/gh/orioncactus/pretendard/dist/web/static/pretendard.css');
        * { box-sizing: border-box; }
        body { margin: 0; background: ${C.bg}; }
        @media (max-width: 768px) {
          .hero-grid, .series-grid { grid-template-columns: 1fr !important; gap: 32px !important; }
          .admin-grid { grid-template-columns: 1fr !important; }
        }
        ::-webkit-scrollbar { width: 10px; height: 10px; }
        ::-webkit-scrollbar-track { background: ${C.bg}; }
        ::-webkit-scrollbar-thumb { background: ${C.border}; }
        ::-webkit-scrollbar-thumb:hover { background: ${C.fgDim}; }
      `}</style>

      {!config ? (
        <ConfigScreen onSave={saveConfig} />
      ) : (
        <>
          {err && (
            <div style={{ background: C.accent, color: 'white', padding: '12px 24px',
              fontFamily: F.mono, fontSize: '12px', letterSpacing: '0.1em' }}>
              {err}
              <button onClick={() => { localStorage.removeItem('sb_config'); location.reload(); }}
                style={{ marginLeft: '16px', background: 'transparent',
                  border: '1px solid white', color: 'white', padding: '4px 10px',
                  fontFamily: F.mono, fontSize: '11px', cursor: 'pointer' }}>
                설정 다시하기
              </button>
            </div>
          )}

          {view === 'home' && (
            <Home series={series} user={user} isAdmin={isAdmin}
              onSelect={(s) => { setSelS(s); setView('series'); }}
              onLogin={() => setShowAuth(true)}
              onLogout={handleLogout}
              onAdmin={() => setShowAdmin(true)}
              onApply={() => setShowApply(true)} />
          )}
          {view === 'series' && currentSeries && (
            <SeriesView series={currentSeries}
              onBack={() => { setView('home'); setSelS(null); }}
              onSelectEpisode={(ep) => { setSelE(ep); setView('reader'); }} />
          )}
          {view === 'reader' && currentSeries && currentEpisode && (
            <Reader series={currentSeries} episode={currentEpisode}
              sb={sb} user={user} profile={profile} isAdmin={isAdmin}
              onBack={() => { setView('series'); setSelE(null); }}
              onLogin={() => setShowAuth(true)}
              onPrev={() => {
                const i = currentSeries.episodes.findIndex((e) => e.id === currentEpisode.id);
                if (i > 0) setSelE(currentSeries.episodes[i - 1]);
                window.scrollTo(0, 0);
              }}
              onNext={() => {
                const i = currentSeries.episodes.findIndex((e) => e.id === currentEpisode.id);
                if (i < currentSeries.episodes.length - 1) setSelE(currentSeries.episodes[i + 1]);
                window.scrollTo(0, 0);
              }} />
          )}

          {showAuth && sb && (
            <AuthModal sb={sb} onClose={() => setShowAuth(false)} onSuccess={handleAuthSuccess} />
          )}
          {showApply && sb && (
            <ApplicationForm sb={sb} onClose={() => setShowApply(false)} />
          )}
          {showAdmin && sb && isAdmin && (
            <AdminPanel sb={sb} onClose={() => setShowAdmin(false)}
              onRefresh={() => loadSeries()} />
          )}
        </>
      )}
    </>
  );
}