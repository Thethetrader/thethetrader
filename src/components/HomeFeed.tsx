import React, { useState, useEffect, useRef, useCallback } from 'react';

const API = '/.netlify/functions';

export type PostType = 'achat' | 'suivi_trade' | 'news' | 'info';

const POST_CONFIG: Record<PostType, { label: string; color: string; lightBg: string; emoji: string }> = {
  achat:       { label: 'Signal',          color: '#10b981', lightBg: 'rgba(16,185,129,0.12)', emoji: '📈' },
  suivi_trade: { label: 'Suivi de trade',  color: '#f97316', lightBg: 'rgba(249,115,22,0.12)',  emoji: '📊' },
  news:        { label: 'News',            color: '#3b82f6', lightBg: 'rgba(59,130,246,0.12)',  emoji: '📰' },
  info:        { label: 'Info',            color: '#a78bfa', lightBg: 'rgba(167,139,250,0.12)', emoji: 'ℹ️' },
};

const QUICK_EMOJIS = ['❤️', '🔥', '👍', '🎯'];

interface Reaction { id: string; post_id: string; user_id: string; emoji: string; }
interface Comment  { id: string; post_id: string; user_id: string; author_name: string; content: string; created_at: string; }
interface Post {
  id: string;
  type: PostType;
  content: string;
  image_url: string | null;
  author_name: string;
  created_at: string;
  reactions: Reaction[];
  comments: Comment[];
}

function formatDate(iso: string) {
  const d = new Date(iso);
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
}
function formatTime(iso: string) {
  const d = new Date(iso);
  return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}
function dayKey(iso: string) {
  return new Date(iso).toDateString();
}

export interface ShareChannel { id: string; label: string; }

interface Props {
  isAdmin: boolean;
  userId: string;
  username: string;
  sessionToken?: string;
  shareChannels?: ShareChannel[];
  onShareToChannel?: (channelId: string, content: string) => Promise<void>;
  onPostCreated?: (type: PostType, content: string) => void;
}

export default function HomeFeed({ isAdmin, userId, username, sessionToken, shareChannels, onShareToChannel, onPostCreated }: Props) {
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [expandedComments, setExpandedComments] = useState<Set<string>>(new Set());
  const [commentInput, setCommentInput] = useState<Record<string, string>>({});

  // Create post form state
  const [newType, setNewType] = useState<PostType>('achat');
  const [newContent, setNewContent] = useState('');
  const [newImage, setNewImage] = useState<{ data: string; mime: string; preview: string } | null>(null);
  const [posting, setPosting] = useState(false);
  const [filterType, setFilterType] = useState<PostType | null>(null);
  const [shareToSalon, setShareToSalon] = useState(false);
  const [selectedShareChannel, setSelectedShareChannel] = useState<string>('');
  const imageInputRef = useRef<HTMLInputElement>(null);

  const bottomRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = useCallback(() => {
    setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 80);
  }, []);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${API}/get-home-posts`);
      const json = await res.json();
      if (json.posts) {
        setPosts(json.posts);
        scrollToBottom();
      }
    } catch {}
    setLoading(false);
  }, [scrollToBottom]);

  useEffect(() => {
    load();
    const interval = setInterval(load, 30000);
    return () => clearInterval(interval);
  }, [load]);

  const handleImagePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const result = ev.target?.result as string;
      const base64 = result.split(',')[1];
      setNewImage({ data: base64, mime: file.type, preview: result });
    };
    reader.readAsDataURL(file);
  };

  const handlePost = async () => {
    if (!newContent.trim() || posting) return;
    setPosting(true);
    try {
      const [res] = await Promise.all([
        fetch(`${API}/create-home-post`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionToken}` },
          body: JSON.stringify({ type: newType, content: newContent, image_data: newImage?.data, image_mime: newImage?.mime }),
        }),
        shareToSalon && selectedShareChannel && onShareToChannel
          ? onShareToChannel(selectedShareChannel, newContent)
          : Promise.resolve(),
      ]);
      const json = await res.json();
      if (json.post) {
        setPosts(prev => [...prev, json.post]);
        onPostCreated?.(newType, newContent);
        setNewContent('');
        setNewImage(null);
        setShareToSalon(false);
        setShowCreate(false);
        scrollToBottom();
      }
    } catch {}
    setPosting(false);
  };

  const toggleReaction = async (postId: string, emoji: string) => {
    const uid = userId || 'anon';
    // Optimistic update
    setPosts(prev => prev.map(p => {
      if (p.id !== postId) return p;
      const has = p.reactions.some(r => r.user_id === uid && r.emoji === emoji);
      const reactions = has
        ? p.reactions.filter(r => !(r.user_id === uid && r.emoji === emoji))
        : [...p.reactions, { id: Date.now().toString(), post_id: postId, user_id: uid, emoji }];
      return { ...p, reactions };
    }));
    try {
      await fetch(`${API}/add-home-reaction`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ post_id: postId, emoji, user_id: uid }),
      });
    } catch {}
  };

  const submitComment = async (postId: string) => {
    const content = commentInput[postId]?.trim();
    if (!content) return;
    const uid = userId || 'anon';
    const tempComment: Comment = { id: Date.now().toString(), post_id: postId, user_id: uid, author_name: username || 'Membre', content, created_at: new Date().toISOString() };
    setPosts(prev => prev.map(p => p.id === postId ? { ...p, comments: [...p.comments, tempComment] } : p));
    setCommentInput(prev => ({ ...prev, [postId]: '' }));
    try {
      await fetch(`${API}/add-home-comment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ post_id: postId, user_id: uid, author_name: username || 'Membre', content }),
      });
    } catch {}
  };

  const toggleComments = (id: string) => {
    setExpandedComments(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  // Group posts by day
  const grouped: { key: string; label: string; posts: Post[] }[] = [];
  posts.forEach(post => {
    const key = dayKey(post.created_at);
    const group = grouped.find(g => g.key === key);
    if (group) group.posts.push(post);
    else grouped.push({ key, label: formatDate(post.created_at), posts: [post] });
  });

  const visiblePosts = filterType ? posts.filter(p => p.type === filterType) : posts;
  const grouped2: { key: string; label: string; posts: Post[] }[] = [];
  visiblePosts.forEach(post => {
    const key = dayKey(post.created_at);
    const group = grouped2.find(g => g.key === key);
    if (group) group.posts.push(post);
    else grouped2.push({ key, label: formatDate(post.created_at), posts: [post] });
  });

  return (
    <div style={{ background: 'var(--bg-primary)', minHeight: '100%', color: 'var(--text-primary)' }}>
      {/* Header */}
      <div style={{ padding: '20px 20px 0', display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 700, color: 'var(--text-primary)', margin: 0, letterSpacing: '-0.3px' }}>Fil d'actualité</h1>
          <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>Publications de la communauté TPLN</p>
        </div>
        {isAdmin && (
          <button
            onClick={() => setShowCreate(true)}
            style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '7px 14px', borderRadius: 8, background: '#10b981', border: 'none', color: '#fff', fontSize: 13, fontWeight: 600, cursor: 'pointer', flexShrink: 0 }}
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
            Publier
          </button>
        )}
      </div>

      {/* Filter tabs */}
      <div style={{ display: 'flex', gap: 6, padding: '14px 20px 0', overflowX: 'auto' }}>
        <button
          onClick={() => setFilterType(null)}
          style={{ flexShrink: 0, padding: '5px 14px', borderRadius: 999, border: `1.5px solid ${filterType === null ? 'var(--text-primary)' : 'var(--border-color)'}`, background: filterType === null ? 'var(--text-primary)' : 'transparent', color: filterType === null ? 'var(--bg-primary)' : 'var(--text-secondary)', fontSize: 12, fontWeight: 600, cursor: 'pointer', transition: 'all 0.15s' }}
        >Tout</button>
        {(Object.entries(POST_CONFIG) as [PostType, typeof POST_CONFIG[PostType]][]).map(([type, cfg]) => (
          <button
            key={type}
            onClick={() => setFilterType(filterType === type ? null : type)}
            style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 5, padding: '5px 12px', borderRadius: 999, border: `1.5px solid ${filterType === type ? cfg.color : 'var(--border-color)'}`, background: filterType === type ? cfg.lightBg : 'transparent', color: filterType === type ? cfg.color : 'var(--text-secondary)', fontSize: 12, fontWeight: 600, cursor: 'pointer', transition: 'all 0.15s' }}
          >
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: cfg.color, flexShrink: 0 }} />
            {cfg.label}
          </button>
        ))}
      </div>

      {/* Feed */}
      {loading ? (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '60px 20px', gap: 12 }}>
          <div style={{ width: 36, height: 36, borderRadius: '50%', border: '3px solid var(--border-color)', borderTopColor: '#10b981', animation: 'spin 0.8s linear infinite' }} />
          <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>Chargement…</span>
        </div>
      ) : visiblePosts.length === 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '64px 20px', gap: 14 }}>
          <div style={{ width: 56, height: 56, borderRadius: 16, background: 'var(--bg-secondary)', border: '1px solid var(--border-color)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 22h16a2 2 0 002-2V4a2 2 0 00-2-2H8a2 2 0 00-2 2v2"/><path d="M2 10h6"/><path d="M2 14h6"/><path d="M2 18h6"/>
            </svg>
          </div>
          <div style={{ textAlign: 'center' }}>
            <p style={{ margin: 0, fontSize: 14, fontWeight: 600, color: 'var(--text-primary)' }}>Aucune publication</p>
            <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>{filterType ? 'Aucun post dans cette catégorie' : 'Les publications apparaîtront ici'}</p>
          </div>
        </div>
      ) : (
        <div style={{ padding: '0 0 calc(20px + env(safe-area-inset-bottom, 0px))' }}>
          {grouped2.map(group => (
            <div key={group.key}>
              <div style={{ padding: '20px 20px 8px', fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>{group.label}</div>
              {group.posts.map(post => {
                const cfg = POST_CONFIG[post.type] || POST_CONFIG.info;
                const uid = userId || 'anon';
                const expanded = expandedComments.has(post.id);
                return (
                  <div key={post.id} style={{ margin: '0 16px 10px', borderRadius: 12, background: 'var(--bg-secondary)', overflow: 'hidden', border: '1px solid var(--border-color)', borderLeft: `3px solid ${cfg.color}` }}>
                    {/* Post header */}
                    <div style={{ padding: '12px 14px 8px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', padding: '2px 8px', borderRadius: 999, background: cfg.lightBg, fontSize: 11, fontWeight: 700, color: cfg.color, letterSpacing: '0.04em' }}>{cfg.label}</span>
                      </div>
                      <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{formatTime(post.created_at)}</span>
                    </div>

                    {/* Content */}
                    <div style={{ padding: '0 14px 10px', fontSize: 14, color: 'var(--text-primary)', lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>{post.content}</div>

                    {/* Image */}
                    {post.image_url && (
                      <img src={post.image_url} alt="" style={{ width: '100%', maxHeight: 260, objectFit: 'cover' }} />
                    )}

                    {/* Reactions */}
                    <div style={{ padding: '8px 14px', display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                      {QUICK_EMOJIS.map(emoji => {
                        const count = post.reactions.filter(r => r.emoji === emoji).length;
                        const mine = post.reactions.some(r => r.user_id === uid && r.emoji === emoji);
                        return (
                          <button
                            key={emoji}
                            onClick={() => toggleReaction(post.id, emoji)}
                            style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '4px 10px', borderRadius: 20, border: mine ? `1.5px solid ${cfg.color}` : '1.5px solid var(--border-color)', background: mine ? cfg.lightBg : 'transparent', cursor: 'pointer', fontSize: 13, color: 'var(--text-primary)', transition: 'all 0.15s' }}
                          >
                            <span>{emoji}</span>
                            {count > 0 && <span style={{ fontSize: 12, color: mine ? cfg.color : 'var(--text-secondary)', fontWeight: 600 }}>{count}</span>}
                          </button>
                        );
                      })}
                      {/* Comment toggle */}
                      <button
                        onClick={() => toggleComments(post.id)}
                        style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 5, padding: '4px 10px', borderRadius: 20, border: '1.5px solid var(--border-color)', background: 'transparent', cursor: 'pointer', color: 'var(--text-secondary)', fontSize: 13 }}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
                        </svg>
                        <span>{post.comments.length || ''}</span>
                      </button>
                    </div>

                    {/* Comments */}
                    {expanded && (
                      <div style={{ borderTop: '1px solid var(--border-color)' }}>
                        {post.comments.map(c => (
                          <div key={c.id} style={{ padding: '8px 14px', borderBottom: '1px solid var(--border-subtle)' }}>
                            <div style={{ display: 'flex', gap: 6, alignItems: 'baseline' }}>
                              <span style={{ fontSize: 12, fontWeight: 600, color: cfg.color }}>{c.author_name}</span>
                              <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>{formatTime(c.created_at)}</span>
                            </div>
                            <p style={{ margin: '2px 0 0', fontSize: 13, color: 'var(--text-primary)', lineHeight: 1.4 }}>{c.content}</p>
                          </div>
                        ))}
                        {/* Comment input */}
                        <div style={{ display: 'flex', gap: 8, padding: '8px 14px' }}>
                          <input
                            value={commentInput[post.id] || ''}
                            onChange={e => setCommentInput(prev => ({ ...prev, [post.id]: e.target.value }))}
                            onKeyDown={e => e.key === 'Enter' && submitComment(post.id)}
                            placeholder="Commenter…"
                            style={{ flex: 1, background: 'var(--bg-tertiary)', border: 'none', borderRadius: 20, padding: '6px 12px', color: 'var(--text-primary)', fontSize: 13, outline: 'none' }}
                          />
                          <button
                            onClick={() => submitComment(post.id)}
                            style={{ width: 32, height: 32, borderRadius: '50%', background: cfg.color, border: 'none', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
                          >
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        <div ref={bottomRef} style={{ height: 'calc(78px + env(safe-area-inset-bottom, 0px))' }} />
        </div>
      )}

      {/* Create post modal */}
      {showCreate && (
        <div className="modal-backdrop" style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.45)', backdropFilter: 'blur(6px)', zIndex: 200, display: 'flex', alignItems: 'flex-end' }}>
          <div className="modal-sheet" style={{ width: '100%', background: 'var(--bg-secondary)', borderRadius: '20px 20px 0 0', padding: '20px 16px', paddingBottom: 'calc(90px + env(safe-area-inset-bottom, 0px))', maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>Nouvelle publication</h2>
                <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>Visible par tous les membres</p>
              </div>
              <button onClick={() => setShowCreate(false)} style={{ width: 32, height: 32, borderRadius: 8, background: 'var(--bg-hover)', border: '1px solid var(--border-color)', color: 'var(--text-muted)', fontSize: 16, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
            </div>

            {/* Type selector */}
            <p style={{ margin: '0 0 8px', fontSize: 11, color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Catégorie</p>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 18 }}>
              {(Object.entries(POST_CONFIG) as [PostType, typeof POST_CONFIG[PostType]][]).map(([type, cfg]) => {
                const active = newType === type;
                return (
                  <button
                    key={type}
                    onClick={() => setNewType(type)}
                    style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '8px 16px', borderRadius: 999, border: `1.5px solid ${active ? cfg.color : 'var(--border-color)'}`, background: active ? cfg.color : 'var(--bg-primary)', color: active ? '#fff' : 'var(--text-secondary)', fontSize: 13, fontWeight: 600, cursor: 'pointer', transition: 'all 0.18s', boxShadow: active ? `0 2px 10px ${cfg.color}40` : 'none' }}
                  >
                    <span style={{ width: 7, height: 7, borderRadius: '50%', background: active ? 'rgba(255,255,255,0.7)' : cfg.color, flexShrink: 0 }} />
                    {cfg.label}
                  </button>
                );
              })}
            </div>

            {/* Content */}
            <p style={{ margin: '0 0 6px', fontSize: 12, color: 'var(--text-secondary)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: 1 }}>Contenu</p>
            <textarea
              value={newContent}
              onChange={e => setNewContent(e.target.value)}
              placeholder="Écris ta publication…"
              rows={4}
              style={{ width: '100%', background: 'var(--bg-primary)', border: `1.5px solid ${POST_CONFIG[newType].color}40`, borderRadius: 10, padding: '10px 12px', color: 'var(--text-primary)', fontSize: 14, resize: 'vertical', outline: 'none', boxSizing: 'border-box', lineHeight: 1.5 }}
            />

            {/* Image */}
            <div style={{ marginTop: 10 }}>
              <input ref={imageInputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={handleImagePick} />
              {newImage ? (
                <div style={{ position: 'relative', marginBottom: 4 }}>
                  <img src={newImage.preview} alt="" style={{ width: '100%', borderRadius: 10, maxHeight: 180, objectFit: 'cover' }} />
                  <button onClick={() => setNewImage(null)} style={{ position: 'absolute', top: 6, right: 6, background: 'rgba(0,0,0,0.6)', border: 'none', color: '#fff', borderRadius: '50%', width: 26, height: 26, cursor: 'pointer', fontSize: 14 }}>✕</button>
                </div>
              ) : (
                <button
                  onClick={() => imageInputRef.current?.click()}
                  style={{ width: '100%', padding: '10px', borderRadius: 10, border: '1.5px dashed var(--border-color)', background: 'transparent', color: 'var(--text-muted)', fontSize: 13, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
                  Ajouter une photo
                </button>
              )}
            </div>

            {/* Share to salon — only for Signal type */}
            {newType === 'achat' && shareChannels && shareChannels.length > 0 && onShareToChannel && (
              <div style={{ marginTop: 14, padding: '12px 14px', borderRadius: 10, background: 'var(--bg-primary)', border: '1.5px solid var(--border-color)' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }}>
                  <div
                    onClick={() => setShareToSalon(v => !v)}
                    style={{ width: 20, height: 20, borderRadius: 5, border: `2px solid ${shareToSalon ? '#10b981' : '#4b5563'}`, background: shareToSalon ? '#10b981' : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, transition: 'all 0.15s', cursor: 'pointer' }}
                  >
                    {shareToSalon && <svg width="11" height="11" viewBox="0 0 12 12" fill="none"><polyline points="2 6 5 9 10 3" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>}
                  </div>
                  <span style={{ fontSize: 13, color: 'var(--text-primary)', fontWeight: 600 }}>Partager aussi dans un salon</span>
                </label>
                {shareToSalon && (
                  <select
                    value={selectedShareChannel}
                    onChange={e => setSelectedShareChannel(e.target.value)}
                    style={{ marginTop: 10, width: '100%', background: 'var(--bg-secondary)', border: '1.5px solid var(--border-color)', borderRadius: 8, padding: '8px 10px', color: 'var(--text-primary)', fontSize: 13, outline: 'none', cursor: 'pointer' }}
                  >
                    <option value="">— Choisir un salon —</option>
                    {shareChannels.map(ch => (
                      <option key={ch.id} value={ch.id}>{ch.label}</option>
                    ))}
                  </select>
                )}
              </div>
            )}

            <button
              onClick={handlePost}
              disabled={!newContent.trim() || posting || (shareToSalon && !selectedShareChannel)}
              style={{ marginTop: 14, width: '100%', padding: '14px', borderRadius: 12, background: (!newContent.trim() || posting || (shareToSalon && !selectedShareChannel)) ? 'var(--bg-hover)' : POST_CONFIG[newType].color, border: `1.5px solid ${(!newContent.trim() || posting || (shareToSalon && !selectedShareChannel)) ? 'var(--border-color)' : 'transparent'}`, color: (!newContent.trim() || posting || (shareToSalon && !selectedShareChannel)) ? 'var(--text-muted)' : '#fff', fontSize: 15, fontWeight: 700, cursor: (!newContent.trim() || posting) ? 'not-allowed' : 'pointer', transition: 'all 0.2s', boxShadow: (!newContent.trim() || posting) ? 'none' : `0 4px 14px ${POST_CONFIG[newType].color}50` }}
            >
              {posting ? 'Publication en cours…' : 'Publier'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
