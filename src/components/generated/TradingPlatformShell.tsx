import React, { useState, useEffect, useRef, useMemo } from 'react';
import { getMessages, getSignals, subscribeToMessages, addMessage, uploadImage, addSignal, subscribeToSignals, updateMessageReactions, getMessageReactions, subscribeToMessageReactions, Signal, syncUserId, database } from '../../utils/firebase-setup';
import { ref, onValue, push } from 'firebase/database';
import { addPersonalTrade, getPersonalTrades, getPersonalTradesRange, getPersonalTradeById, deletePersonalTrade, updatePersonalTrade, PersonalTrade, listenToPersonalTrades, type PersonalTradesUpdate, getUserAccounts, addUserAccount, deleteUserAccount, updateUserAccount, UserAccount, getUserSubscription, getFinSessionStatsFromSupabase, upsertFinSessionStatToSupabase, deleteFinSessionStatFromSupabase, getFinSessionCacheKey, type FinSessionData } from '../../lib/supabase';
import ProfitLoss from '../ProfitLoss';
import { createClient } from '@supabase/supabase-js';
import { initializeNotifications, notifyNewSignal, notifySignalClosed, areNotificationsAvailable, requestNotificationPermission, sendLocalNotification } from '../../utils/push-notifications';
import { LOSS_REASONS, getLossReasonLabel } from '../../config/loss-reasons';
import { hasChannelAccess, type PlanType } from '../../config/subscription-plans';

import { syncProfileImage, getProfileImage, initializeProfile } from '../../utils/profile-manager';
import { updateUserProfile, getUserProfile, getUserProfileByType } from '../../lib/supabase';
import { useStatsSync } from '../../hooks/useStatsSync';
import RumbleTalk from '../RumbleTalk';
import DailyPnLChart from '../DailyPnLChart';
import CheckTradeChecklist from '../CheckTradeChecklist';
import SupportChat from '../SupportChat';
import SupportPoller from '../SupportPoller';
import MonCompteModal from '../MonCompteModal';
import LiveStreamViewer from '../LiveStreamViewer';
import HomeFeed, { ShareChannel } from '../HomeFeed';
import ThemeToggle from '../ThemeToggle';
import { useTheme } from '../../contexts/ThemeContext';

// Configuration Supabase
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';
const supabase = createClient(supabaseUrl, supabaseAnonKey);

// Composant jauge circulaire pour Profit Factor
function ProfitFactorGauge({ totalWins, totalLosses }: { totalWins: number; totalLosses: number }) {
  const total = totalWins + totalLosses;
  if (total === 0) {
    return (
      <div className="flex-shrink-0 w-24 h-24 relative">
        <svg viewBox="0 0 100 100" className="w-full h-full">
          <circle
            cx="50"
            cy="50"
            r="40"
            fill="none"
            stroke="#4b5563"
            strokeWidth="8"
          />
        </svg>
      </div>
    );
  }

  const winPercentage = (totalWins / total) * 100;
  const lossPercentage = (totalLosses / total) * 100;
  
  // Calcul des angles pour le cercle complet (de -90° à 270°)
  const lossAngle = (lossPercentage / 100) * 360;
  const winAngle = (winPercentage / 100) * 360;
  
  // Point de départ: -90° (haut) - pertes en haut, gains en bas
  const startAngle = -90;
  const lossEndAngle = startAngle + lossAngle;
  const winEndAngle = lossEndAngle + winAngle;
  
  // Conversion angles en radians
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  
  // Calcul des coordonnées pour les arcs SVG
  const radius = 40;
  const centerX = 50;
  const centerY = 50;
  
  const getArcPath = (start: number, end: number) => {
    const startRad = toRad(start);
    const endRad = toRad(end);
    const x1 = centerX + radius * Math.cos(startRad);
    const y1 = centerY + radius * Math.sin(startRad);
    const x2 = centerX + radius * Math.cos(endRad);
    const y2 = centerY + radius * Math.sin(endRad);
    const largeArc = Math.abs(end - start) > 180 ? 1 : 0;
    // Créer un arc (anneau) au lieu d'un secteur rempli
    return `M ${x1} ${y1} A ${radius} ${radius} 0 ${largeArc} 1 ${x2} ${y2}`;
  };
  
  const profitFactor = totalLosses > 0 ? (totalWins / totalLosses).toFixed(2) : totalWins > 0 ? '∞' : '0.00';

  // Formater les montants
  const formatAmount = (amount: number) => {
    return amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  return (
    <div className="flex-shrink-0 relative">
      <svg viewBox="0 0 100 100" className="w-24 h-24">
        {/* Arc de pertes (rouge) - en haut */}
        {totalLosses > 0 && (
          <path
            d={getArcPath(startAngle, lossEndAngle)}
            fill="none"
            stroke="var(--loss-color)"
            strokeWidth="12"
            strokeLinecap="round"
            opacity="0.8"
          />
        )}
        
        {/* Arc de wins (vert) - en bas */}
        {totalWins > 0 && (
          <path
            d={getArcPath(lossEndAngle, winEndAngle)}
            fill="none"
            stroke="#16a34a"
            strokeWidth="12"
            strokeLinecap="round"
            opacity="0.8"
          />
        )}
      </svg>
      
      {/* Labels avec rectangles arrondis - positionnés à l'extérieur */}
      {/* Label pertes (rouge) - en haut à droite */}
      {totalLosses > 0 && (
        <div className="absolute -top-2 -right-2 bg-black text-loss text-xs font-bold px-2 py-1 rounded pointer-events-none">
          ${formatAmount(totalLosses)}
        </div>
      )}
      
      {/* Label gains (vert) - en bas à gauche */}
      {totalWins > 0 && (
        <div className="absolute -bottom-2 -left-2 bg-black text-green-100 text-xs font-bold px-2 py-1 rounded pointer-events-none">
          ${formatAmount(totalWins)}
        </div>
      )}
    </div>
  );
}

// Composant jauge semi-circulaire pour Win Rate
function WinRateGauge({ wins, losses }: { wins: number; losses: number }) {
  const total = wins + losses;
  if (total === 0) {
    return (
      <div className="flex-shrink-0 w-24 h-24 relative">
        <svg viewBox="0 0 120 60" className="w-full h-full">
          <path
            d="M 10 50 A 40 40 0 0 1 90 50"
            fill="none"
            stroke="#4b5563"
            strokeWidth="8"
            strokeLinecap="round"
          />
        </svg>
      </div>
    );
  }

  const winPercentage = (wins / total) * 100;
  const lossPercentage = (losses / total) * 100;
  
  // Calcul des angles pour le demi-cercle (de -180° à 0°)
  const winAngle = (winPercentage / 100) * 180;
  const lossAngle = (lossPercentage / 100) * 180;
  
  // Point de départ: -180° (gauche)
  const startAngle = -180;
  const lossEndAngle = startAngle + lossAngle;
  const winEndAngle = lossEndAngle + winAngle;
  
  // Conversion angles en radians
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  
  // Calcul des coordonnées pour les arcs SVG
  const radius = 40;
  const centerX = 50;
  const centerY = 50;
  
  const getArcPath = (start: number, end: number) => {
    const startRad = toRad(start);
    const endRad = toRad(end);
    const x1 = centerX + radius * Math.cos(startRad);
    const y1 = centerY + radius * Math.sin(startRad);
    const x2 = centerX + radius * Math.cos(endRad);
    const y2 = centerY + radius * Math.sin(endRad);
    const largeArc = Math.abs(end - start) > 180 ? 1 : 0;
    return `M ${x1} ${y1} A ${radius} ${radius} 0 ${largeArc} 1 ${x2} ${y2}`;
  };
  
  // Positions des labels
  const lossLabelAngle = startAngle + lossAngle / 2;
  const winLabelAngle = lossEndAngle + winAngle / 2;
  
  const getLabelPos = (angle: number, offset: number) => {
    const rad = toRad(angle);
    return {
      x: centerX + (radius + offset) * Math.cos(rad),
      y: centerY + (radius + offset) * Math.sin(rad)
    };
  };
  
  const lossLabelPos = getLabelPos(lossLabelAngle, 15);
  const winLabelPos = getLabelPos(winLabelAngle, 22);

  return (
    <div className="flex-shrink-0 w-24 h-24 relative">
      <svg viewBox="0 0 120 60" className="w-full h-full">
        {/* Arc de pertes (rouge) - gauche */}
        {losses > 0 && (
          <>
            <path
              d={getArcPath(startAngle, lossEndAngle)}
              fill="none"
              stroke="var(--loss-color)"
              strokeWidth="8"
              strokeLinecap="round"
            />
            <circle
              cx={lossLabelPos.x}
              cy={lossLabelPos.y}
              r="8"
              fill="#1f2937"
            />
            <text
              x={lossLabelPos.x}
              y={lossLabelPos.y + 2}
              textAnchor="middle"
              fill="white"
              fontSize="10"
              fontWeight="bold"
            >
              {losses}
            </text>
          </>
        )}
        
        {/* Arc de wins (vert) - droite */}
        {wins > 0 && (
          <>
            <path
              d={getArcPath(lossEndAngle, winEndAngle)}
              fill="none"
              stroke="#22c55e"
              strokeWidth="8"
              strokeLinecap="round"
            />
            <circle
              cx={winLabelPos.x}
              cy={winLabelPos.y}
              r="8"
              fill="#1f2937"
            />
            <text
              x={winLabelPos.x}
              y={winLabelPos.y + 2}
              textAnchor="middle"
              fill="white"
              fontSize="10"
              fontWeight="bold"
            >
              {wins}
            </text>
          </>
        )}
      </svg>
    </div>
  );
}

export default function TradingPlatformShell() {
  console.log('🚀 TradingPlatformShell chargé !');
  
  // Hook pour les stats en temps réel synchronisées avec l'admin
  const { stats, allSignalsForStats: realTimeSignals, getWeeklyBreakdown: getCalendarWeeklyBreakdown, getTodaySignals: getCalendarTodaySignals, getThisMonthSignals: getCalendarThisMonthSignals } = useStatsSync();
  
  // États pour l'abonnement
  const [userPlan, setUserPlan] = useState<PlanType | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [showSupportPaywall, setShowSupportPaywall] = useState(false);
  
  // État pour l'utilisateur connecté
  const [user, setUser] = useState<{id: string, email: string} | null>(null);
  
  // Définition des channels
  const allChannels = [
    { id: 'fondamentaux', name: 'fondamentaux', emoji: '📚', fullName: 'Fondamentaux' },
    { id: 'general-chat-2', name: 'general-chat-2', emoji: '📈', fullName: 'Indices' },
    { id: 'general-chat-3', name: 'general-chat-3', emoji: '₿', fullName: 'Crypto' },
    { id: 'general-chat-4', name: 'general-chat-4', emoji: '💵', fullName: 'Forex' },
    { id: 'video', name: 'video', emoji: '📺', fullName: 'Livestream' },
    { id: 'livestream-premium', name: 'livestream-premium', emoji: '⭐', fullName: 'Livestream Premium' },
    { id: 'journal', name: 'journal', emoji: '📓', fullName: 'Journal Perso' },
    { id: 'trading-journal', name: 'trading-journal', emoji: '📓', fullName: 'Journal Perso' },
    { id: 'tpln-model', name: 'tpln-model', emoji: '📋', fullName: 'TPLN model' },
    { id: 'calendrier', name: 'calendrier', emoji: '📅', fullName: 'Journal Signaux' },
    { id: 'check-trade', name: 'check-trade', emoji: '✅', fullName: 'Check Trade' },

  ];

  const feedShareChannels: ShareChannel[] = [
    { id: 'general-chat-2', label: '📈 Indices' },
    { id: 'general-chat-3', label: '₿ Crypto' },
    { id: 'general-chat-4', label: '💵 Forex' },
    { id: 'fondamentaux',   label: '📚 Fondamentaux' },
  ];

  const handleShareToChannel = async (channelId: string, content: string) => {
    await addMessage({ channel_id: channelId, content, author: 'Admin', author_type: 'admin' as const });
  };

  // Filtrer les canaux selon le plan de l'utilisateur
  // Note: Pour le plan "journal", on garde tous les canaux visibles mais on bloque l'accès au clic
  const channels = useMemo(() => {
    console.log('🔍 Filtrage canaux - userPlan:', userPlan, 'isAdmin:', isAdmin);
    if (isAdmin) {
      console.log('✅ Admin - accès à tous les canaux');
      return allChannels; // Admin a accès à tout
    }
    if (!userPlan) {
      console.log('⚠️ Pas de plan - accès à tous les canaux (temporaire)');
      return allChannels; // Pas d'abonnement = accès à tout (pour l'instant)
    }
    // Pour le plan "journal", on garde tous les canaux visibles (mais l'accès sera bloqué au clic)
    if (userPlan === 'journal') {
      console.log('📋 Plan journal - tous les canaux visibles mais accès restreint');
      return allChannels;
    }
    // Pour les autres plans (basic/premium), on filtre normalement
    const filtered = allChannels.filter(channel => {
      const hasAccess = hasChannelAccess(userPlan, channel.id);
      console.log(`  ${hasAccess ? '✅' : '❌'} ${channel.id}: ${hasAccess}`);
      return hasAccess;
    });
    console.log('📋 Canaux filtrés:', filtered.map(c => c.id));
    return filtered;
  }, [userPlan, isAdmin]);
  
  // Charger les réactions depuis localStorage au montage du composant
  useEffect(() => {
    const savedReactions = localStorage.getItem('messageReactions');
    if (savedReactions) {
      try {
        setMessageReactions(JSON.parse(savedReactions));
      } catch (error) {
        console.error('Erreur lors du chargement des réactions:', error);
      }
    }
  }, []);
  
  // Vérifier session Supabase au chargement
  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) {
        setUser({
          id: session.user.id,
          email: session.user.email || ''
        });
        setSessionToken(session.access_token);
            // Notifications désactivées sur PWA
            console.log('🔇 Notifications désactivées sur PWA');
      }
    });

    // Écouter les changements d'auth
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (session?.user) {
        // Nettoyer les anciennes données si c'est un nouvel utilisateur
        if (event === 'SIGNED_IN') {
          console.log('🔄 Nouvel utilisateur connecté, nettoyage des données...');
          setCurrentUsername('');
          setSupabaseProfile(null);
          setMessages({});
          setMessageReactions({});
          
        // Notifications désactivées sur PWA
        console.log('🔇 Notifications désactivées sur PWA après connexion');
          
          // Nettoyer les anciennes clés localStorage des autres utilisateurs
          Object.keys(localStorage).forEach(key => {
            if (key.startsWith('userUsername_') && !key.endsWith(`_${session.user.id}`)) {
              localStorage.removeItem(key);
              console.log('🧹 Ancienne clé localStorage supprimée:', key);
            }
          });
        }
        
        setUser({ 
          id: session.user.id, 
          email: session.user.email || '' 
        });
      } else {
        setUser(null);
        // Nettoyer les états quand l'utilisateur se déconnecte
        setCurrentUsername('');
        setSupabaseProfile(null);
        setMessages({});
        setMessageReactions({});
        console.log('🧹 États utilisateur nettoyés après déconnexion');
      }
    });

    return () => subscription.unsubscribe();
  }, []);
  
  // Charger l'abonnement de l'utilisateur
  useEffect(() => {
    const loadSubscription = async () => {
      const isPWA = window.matchMedia('(display-mode: standalone)').matches;
      console.log('📱 PWA Mode:', isPWA);
      
      // Vérifier si admin
      const adminAuth = localStorage.getItem('adminAuthenticated');
      if (adminAuth === 'true') {
        console.log('👑 Admin détecté - accès à tout');
        setIsAdmin(true);
        setUserPlan(null); // Admin a accès à tout
        return;
      }

      if (user) {
        console.log('🔍 Récupération abonnement pour user:', user.id, 'PWA:', isPWA);
        try {
          const subscription = await getUserSubscription();
          console.log('📦 Abonnement récupéré:', subscription, 'PWA:', isPWA);
          if (subscription?.plan_type) {
            setUserPlan(subscription.plan_type);
            console.log('✅ Plan utilisateur défini:', subscription.plan_type, 'Status:', subscription.status, 'PWA:', isPWA);
          } else {
            setUserPlan(null);
            console.log('ℹ️ Aucun abonnement actif trouvé - PWA:', isPWA);
          }
        } catch (error) {
          console.error('❌ Erreur récupération abonnement PWA:', error);
          setUserPlan(null);
        }
      } else {
        setUserPlan(null);
        console.log('ℹ️ Utilisateur non connecté - PWA:', isPWA);
      }
    };

    // Attendre un peu en PWA pour s'assurer que tout est chargé
    const isPWA = window.matchMedia('(display-mode: standalone)').matches;
    if (isPWA) {
      setTimeout(() => {
        loadSubscription();
      }, 500);
    } else {
      loadSubscription();
    }
  }, [user]);
  
  // État pour éviter les envois multiples
  const [isSendingMessage, setIsSendingMessage] = useState(false);
  
  // État pour éviter les clics multiples sur le calendrier
  const [isCalendarClicking, setIsCalendarClicking] = useState(false);
  
  // État pour les réactions aux messages (côté utilisateur)
  const [messageReactions, setMessageReactions] = useState<{[messageId: string]: {fire: number, users: string[]}}>({});
  
  // Système de notifications pour les messages non lus
  const [lastReadTimes, setLastReadTimes] = useState({});

  // État pour les messages non lus par salon
  const [unreadCounts, setUnreadCounts] = useState<{[channelId: string]: number}>({});
  const [supportUnread, setSupportUnread] = useState(false);
  const [showMonCompte, setShowMonCompte] = useState(false);

  // Fonction callback pour recevoir les changements de messages non lus
  const handleUnreadCountChange = (channelId: string, count: number) => {
    console.log('📊 TradingPlatformShell: Received unread count for', channelId, ':', count);
    setUnreadCounts(prev => ({
      ...prev,
      [channelId]: count
    }));
  };

  const [selectedChannel, setSelectedChannel] = useState({ id: 'general-chat', name: 'general-chat' });
  const [activeJournalButton, setActiveJournalButton] = useState<'trading-journal' | 'tpln' | null>(null);

  const [view, setView] = useState<'signals' | 'calendar'>('signals');
  const [mobileView, setMobileView] = useState<'channels' | 'content'>('channels');
  const [showFeed, setShowFeed] = useState(false);
  const [sessionToken, setSessionToken] = useState<string | undefined>(undefined);
  const [contentReady, setContentReady] = useState(true);
  const contentReadyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [message, setMessage] = useState('');
  const [messages, setMessages] = useState<{[channelId: string]: Array<{id: string, text: string, user: string, timestamp: string, file?: File}>}>({});
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showGifPicker, setShowGifPicker] = useState(false);
  const [showFileUpload, setShowFileUpload] = useState(false);


  // Charger les comptes depuis localStorage
  // Charger les comptes depuis Supabase au démarrage
  useEffect(() => {
    loadAccounts();
  }, []);

  // Sauvegarder les comptes dans localStorage
  // Charger les comptes depuis Supabase
  const loadAccounts = async () => {
    try {
      const accounts = await getUserAccounts();
      if (accounts.length > 0) {
        setTradingAccounts(accounts);
        // Sélectionner le compte par défaut ou le premier
        const defaultAccount = accounts.find(acc => acc.is_default) || accounts[0];
        setSelectedAccount(defaultAccount.account_name);
      } else {
        // Créer le compte principal par défaut
        const defaultAccount = await addUserAccount('Compte Principal');
        if (defaultAccount) {
          setTradingAccounts([defaultAccount]);
          setSelectedAccount('Compte Principal');
        }
      }
    } catch (error) {
      console.error('❌ Erreur chargement comptes:', error);
      // Fallback vers localStorage
      const savedAccounts = localStorage.getItem('tradingAccounts');
      if (savedAccounts) {
        const accounts = JSON.parse(savedAccounts);
        setTradingAccounts(accounts.map((name: string) => ({ 
          id: `local-${name}`, 
          user_id: 'local', 
          account_name: name, 
          is_default: name === 'Compte Principal',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        })));
        setSelectedAccount('Compte Principal');
      }
    }
  };

  // Sauvegarder les comptes dans Supabase
  const saveAccounts = async (accounts: UserAccount[]) => {
    setTradingAccounts(accounts);
    // Sauvegarder aussi en localStorage comme backup
    localStorage.setItem('tradingAccounts', JSON.stringify(accounts.map(acc => acc.account_name)));
    // Sauvegarder les balances initiales et minimums
    const balances = accounts.reduce((acc, account) => {
      if (account.initial_balance !== undefined) {
        acc[account.account_name] = account.initial_balance;
      }
      return acc;
    }, {} as Record<string, number>);
    localStorage.setItem('accountBalances', JSON.stringify(balances));
    
    const minimums = accounts.reduce((acc, account) => {
      if (account.minimum_balance !== undefined) {
        acc[account.account_name] = account.minimum_balance;
      }
      return acc;
    }, {} as Record<string, number>);
    localStorage.setItem('accountMinimums', JSON.stringify(minimums));
  };

  // Ajouter un nouveau compte
  const handleAddAccount = async () => {
    console.log('🔍 [DEBUG] handleAddAccount appelé');
    console.log('🔍 [DEBUG] newAccountName:', newAccountName);
    console.log('🔍 [DEBUG] newAccountBalance:', newAccountBalance);
    
    if (!newAccountName.trim()) {
      alert('Veuillez entrer un nom de compte');
      return;
    }
    
    if (tradingAccounts.some(acc => acc.account_name === newAccountName.trim())) {
      alert('Ce nom de compte existe déjà');
      return;
    }

    // Vérifier la limite de comptes selon le plan
    if (!isAdmin && userPlan) {
      const { getMaxJournalAccounts } = await import('../../config/subscription-plans');
      const maxAccounts = getMaxJournalAccounts(userPlan);
      if (tradingAccounts.length >= maxAccounts) {
        alert(`Votre formule ${userPlan.toUpperCase()} est limitée à ${maxAccounts} compte${maxAccounts > 1 ? 's' : ''}. Passez à une formule supérieure pour en ajouter davantage.`);
        return;
      }
    }

    try {
      const initialBalance = parseFloat(newAccountBalance) || 0;
      const minimumBalance = parseFloat(newAccountMinimum) || 0;
      const currentBalance = newAccountCurrentBalance ? parseFloat(newAccountCurrentBalance) : undefined;
      console.log('🔍 [DEBUG] Appel addUserAccount avec:', newAccountName.trim(), initialBalance, minimumBalance, currentBalance);
      
      const newAccount = await addUserAccount(newAccountName.trim(), initialBalance, minimumBalance, currentBalance);
      console.log('🔍 [DEBUG] Réponse addUserAccount:', newAccount);
      
      if (newAccount) {
        const updatedAccounts = [...tradingAccounts, newAccount];
        await saveAccounts(updatedAccounts);
        setSelectedAccount(newAccountName.trim());
        setNewAccountName('');
        setNewAccountBalance('');
        setNewAccountCurrentBalance('');
        setNewAccountMinimum('');
        setShowAddAccountModal(false);
        console.log('✅ [DEBUG] Compte ajouté avec succès');
      } else {
        console.error('❌ [DEBUG] addUserAccount a retourné null');
        alert('Erreur lors de l\'ajout du compte');
      }
    } catch (error) {
      console.error('❌ [DEBUG] Erreur ajout compte:', error);
      alert('Erreur lors de l\'ajout du compte: ' + error);
    }
  };

  // Changer de compte
  const handleAccountChange = (account: string) => {
    setSelectedAccount(account);
  };

  // Supprimer un compte
  const handleDeleteAccount = async (accountToDelete: string) => {
    try {
      console.log(`🗑️ Début suppression du compte "${accountToDelete}"`);
      
      // D'abord supprimer tous les trades associés à ce compte
      const tradesToDelete = personalTrades.filter(trade => 
        (trade.account || 'Compte Principal') === accountToDelete
      );
      
      console.log(`🗑️ Suppression de ${tradesToDelete.length} trades pour le compte "${accountToDelete}"`);
      
      for (const trade of tradesToDelete) {
        const success = await deletePersonalTrade(trade.id);
        console.log(`🗑️ Trade ${trade.id} supprimé:`, success);
      }
      
      // Mettre à jour l'état local des trades
      setPersonalTrades(prev => prev.filter(trade => 
        (trade.account || 'Compte Principal') !== accountToDelete
      ));
      
      // Ensuite supprimer le compte
      const account = tradingAccounts.find(acc => acc.account_name === accountToDelete);
      console.log(`🗑️ Compte trouvé:`, account);
      
      if (account && account.id.startsWith('local-')) {
        // Compte local, supprimer de localStorage
        const updatedAccounts = tradingAccounts.filter(acc => acc.account_name !== accountToDelete);
        await saveAccounts(updatedAccounts);
        console.log(`✅ Compte local supprimé`);
      } else if (account) {
        // Compte Supabase, supprimer de la base
        console.log(`🗑️ Suppression du compte Supabase ID: ${account.id}`);
        const success = await deleteUserAccount(account.id);
        console.log(`🗑️ Résultat suppression Supabase:`, success);
        
        if (success) {
          // Mettre à jour l'état local des comptes
          const updatedAccounts = tradingAccounts.filter(acc => acc.id !== account.id);
          setTradingAccounts(updatedAccounts);
          console.log(`✅ État local mis à jour, comptes restants:`, updatedAccounts.length);
        } else {
          console.error('❌ Échec suppression Supabase, mais on continue avec la suppression locale');
          // Même si Supabase échoue, supprimer localement
          const updatedAccounts = tradingAccounts.filter(acc => acc.id !== account.id);
          setTradingAccounts(updatedAccounts);
          console.log(`✅ État local mis à jour (fallback), comptes restants:`, updatedAccounts.length);
        }
      }
      
      // Changer le compte sélectionné si nécessaire
      if (selectedAccount === accountToDelete) {
        const remainingAccounts = tradingAccounts.filter(acc => acc.account_name !== accountToDelete);
        if (remainingAccounts.length > 0) {
          setSelectedAccount(remainingAccounts[0].account_name);
          console.log(`✅ Compte sélectionné changé vers "${remainingAccounts[0].account_name}"`);
        } else {
          setSelectedAccount('');
          console.log(`✅ Plus de comptes, selectedAccount vide`);
        }
      }
      
      console.log(`✅ Compte "${accountToDelete}" supprimé avec succès`);
    } catch (error) {
      console.error('❌ Erreur suppression compte:', error);
      alert('Erreur lors de la suppression du compte');
    }
  };

  // Options du compte
  const handleAccountOptions = async (accountName: string) => {
    const choice = prompt(
      `Options pour "${accountName}":\n\n` +
      `1 - Renommer le compte\n` +
      `2 - Modifier balance et stop-loss\n` +
      `3 - Supprimer le compte\n` +
      `\nEntrez votre choix:`,
      '1'
    );

    if (choice === '1') {
      await handleRenameAccount(accountName);
    } else if (choice === '2') {
      await handleEditAccountSettings(accountName);
    } else if (choice === '3') {
      if (confirm(`Supprimer le compte "${accountName}" et tous ses trades ?`)) {
        await handleDeleteAccount(accountName);
      }
    }
  };
  const handleEditAccountSettings = async (accountName: string) => {
    console.log('🔧 handleEditAccountSettings appelé pour:', accountName);
    const account = tradingAccounts.find(acc => acc.account_name === accountName);
    console.log('📋 Compte trouvé:', account);
    
    if (!account) {
      console.error('❌ Compte non trouvé');
      return;
    }

    const currentBalance = account.initial_balance || 0;
    const currentMinimum = account.minimum_balance || 0;

    console.log('💰 Valeurs actuelles - Balance:', currentBalance, 'Minimum:', currentMinimum);

    const newBalance = prompt(`Balance initiale pour "${accountName}":`, currentBalance.toString());
    if (newBalance === null) return; // Annulé

    const newMinimum = prompt(`Stop-loss (minimum) pour "${accountName}":`, currentMinimum.toString());
    if (newMinimum === null) return; // Annulé

    const balanceValue = parseFloat(newBalance) || 0;
    const minimumValue = parseFloat(newMinimum) || 0;

    console.log('💸 Nouvelles valeurs - Balance:', balanceValue, 'Minimum:', minimumValue);

    try {
      // Mettre à jour dans Supabase uniquement
      console.log('🚀 Appel updateUserAccount avec ID:', account.id);
      const updatedAccount = await updateUserAccount(account.id, {
        initial_balance: balanceValue,
        minimum_balance: minimumValue
      });

      console.log('📝 Résultat updateUserAccount:', updatedAccount);

      if (updatedAccount) {
        // Mettre à jour l'état local
        const updatedAccounts = tradingAccounts.map(acc =>
          acc.id === account.id
            ? { ...acc, initial_balance: balanceValue, minimum_balance: minimumValue }
            : acc
        );
        setTradingAccounts(updatedAccounts);
        console.log('✅ Paramètres du compte mis à jour');
        alert('Paramètres mis à jour avec succès !');
      } else {
        console.error('❌ updateUserAccount a retourné null');
        alert('Erreur: Impossible de mettre à jour les paramètres');
      }
    } catch (error) {
      console.error('❌ Erreur mise à jour paramètres:', error);
      alert('Erreur lors de la mise à jour des paramètres: ' + error);
    }
  };

  const handleRenameAccount = async (oldName: string) => {
    const newName = prompt(`Renommer "${oldName}" en:`, oldName);
    if (!newName || newName.trim() === '' || newName === oldName) return;
    
    try {
      const account = tradingAccounts.find(acc => acc.account_name === oldName);
      if (!account) {
        alert('Compte non trouvé');
        return;
      }
      
      console.log('🔄 Renommage compte dans Supabase:', oldName, '→', newName.trim());
      
      // Mettre à jour dans Supabase
      const updated = await updateUserAccount(account.id, {
        account_name: newName.trim()
      });
      
      if (updated) {
        console.log('✅ Compte renommé dans Supabase');
        
        // Mettre à jour l'état local
        setTradingAccounts(prev => prev.map(acc => 
          acc.id === account.id 
            ? { ...acc, account_name: newName.trim() }
            : acc
        ));
        
        // Mettre à jour le compte sélectionné si c'est celui qu'on renomme
        if (selectedAccount === oldName) {
          setSelectedAccount(newName.trim());
        }
        
        // Mettre à jour les trades qui utilisent ce compte
        setPersonalTrades(prev => prev.map(trade => 
          (trade.account || 'Compte Principal') === oldName 
            ? { ...trade, account: newName.trim() }
            : trade
        ));
        
        alert(`Compte renommé: ${oldName} → ${newName.trim()}`);
      } else {
        console.error('❌ Échec renommage dans Supabase');
        alert('Erreur lors du renommage du compte');
      }
    } catch (error) {
      console.error('❌ Erreur renommage compte:', error);
      alert('Erreur: ' + (error as any).message);
    }
  };
  const [showTradesModal, setShowTradesModal] = useState(false);
  const [showSignalsModal, setShowSignalsModal] = useState(false);
  const [selectedTradesDate, setSelectedTradesDate] = useState<Date | null>(null);
  const [modalFullTrades, setModalFullTrades] = useState<PersonalTrade[]>([]);
  const [selectedSignalsDate, setSelectedSignalsDate] = useState<Date | null>(null);
  const [pasteArea, setPasteArea] = useState('');
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [showWinsLossModal, setShowWinsLossModal] = useState(false);
  const [winsLossFilter, setWinsLossFilter] = useState<'WIN' | 'LOSS' | 'BE' | null>(null);
  const [showPerformanceTableModal, setShowPerformanceTableModal] = useState(false);
  const [winsLossTradeIndex, setWinsLossTradeIndex] = useState(0);
  const [winsLossCurrentFull, setWinsLossCurrentFull] = useState<PersonalTrade | null>(null);
  const winsLossImageCache = useRef<Map<string, PersonalTrade>>(new Map());
  const [imageZoom, setImageZoom] = useState(1);
  const [imagePosition, setImagePosition] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  
  // Fonctions pour le zoom et drag des images
  const handleImageZoom = (delta: number) => {
    setImageZoom(prev => Math.max(0.5, Math.min(5, prev + delta)));
  };

  const handleImageDragStart = (e: React.MouseEvent) => {
    if (imageZoom > 1) {
      setIsDragging(true);
      setDragStart({ x: e.clientX - imagePosition.x * imageZoom, y: e.clientY - imagePosition.y * imageZoom });
    }
  };

  const handleImageDrag = (e: React.MouseEvent) => {
    if (isDragging && imageZoom > 1) {
      const newX = e.clientX - dragStart.x;
      const newY = e.clientY - dragStart.y;
      setImagePosition({
        x: newX / imageZoom,
        y: newY / imageZoom
      });
    }
  };

  const handleImageDragEnd = () => {
    setIsDragging(false);
  };

  const resetImageView = () => {
    setImageZoom(1);
    setImagePosition({ x: 0, y: 0 });
  };

  const handleImageClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (imageZoom === 1) {
      handleImageZoom(0.5);
    }
  };

  // Support tactile pour mobile
  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      // Pinch to zoom
      const touch1 = e.touches[0];
      const touch2 = e.touches[1];
      const distance = Math.sqrt(
        Math.pow(touch2.clientX - touch1.clientX, 2) +
        Math.pow(touch2.clientY - touch1.clientY, 2)
      );
      (e.target as any).initialDistance = distance;
      (e.target as any).initialZoom = imageZoom;
    } else if (imageZoom > 1) {
      // Drag
      const touch = e.touches[0];
      setIsDragging(true);
      setDragStart({ x: touch.clientX - imagePosition.x * imageZoom, y: touch.clientY - imagePosition.y * imageZoom });
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    // Ne bloquer le scroll QUE si on est en train de zoomer/dragger une image
    if (e.touches.length === 2 || (isDragging && imageZoom > 1)) {
      e.preventDefault();
    }
    
    if (e.touches.length === 2) {
      // Pinch to zoom
      const touch1 = e.touches[0];
      const touch2 = e.touches[1];
      const distance = Math.sqrt(
        Math.pow(touch2.clientX - touch1.clientX, 2) +
        Math.pow(touch2.clientY - touch1.clientY, 2)
      );
      const initialDistance = (e.target as any).initialDistance;
      const initialZoom = (e.target as any).initialZoom;
      if (initialDistance) {
        const scale = distance / initialDistance;
        const newZoom = initialZoom * scale;
        setImageZoom(Math.max(0.5, Math.min(5, newZoom)));
      }
    } else if (isDragging && imageZoom > 1) {
      // Drag
      const touch = e.touches[0];
      const newX = touch.clientX - dragStart.x;
      const newY = touch.clientY - dragStart.y;
      setImagePosition({
        x: newX / imageZoom,
        y: newY / imageZoom
      });
    }
  };

  const handleTouchEnd = () => {
    setIsDragging(false);
  };
  
  // État pour TOUS les signaux (calendrier)
  const [allSignalsForStats, setAllSignalsForStats] = useState<Array<any>>([]);
  
  // Charger TOUS les signaux pour le calendrier
  useEffect(() => {
    const loadAllSignalsForCalendar = async () => {
      try {
        console.log('📊 [USER] Chargement de TOUS les signaux pour calendrier...');
        
        const channels = ['fondamentaux', 'general-chat-2', 'general-chat-3', 'general-chat-4'];
        let allSignals: any[] = [];
        
        for (const channelId of channels) {
          try {
            const signals = await getSignals(channelId, 999); // Charger beaucoup de signaux
            allSignals = [...allSignals, ...signals];
          } catch (error) {
            console.error(`❌ [USER] Erreur chargement ${channelId}:`, error);
          }
        }
        
        if (allSignals.length > 0) {
          const formattedSignals = allSignals.map(signal => ({
            id: signal.id || '',
            type: signal.type,
            symbol: signal.symbol,
            timeframe: signal.timeframe,
            entry: signal.entry?.toString() || 'N/A',
            takeProfit: signal.takeProfit?.toString() || 'N/A',
            stopLoss: signal.stopLoss?.toString() || 'N/A',
            description: signal.description || '',
            image: signal.image || signal.attachment_data,
            attachment_data: signal.attachment_data || signal.image,
            attachment_type: signal.attachment_type,
            attachment_name: signal.attachment_name,
            closure_image: signal.closure_image,
            closure_image_type: signal.closure_image_type,
            closure_image_name: signal.closure_image_name,
            timestamp: new Date(signal.timestamp || Date.now()).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
            originalTimestamp: signal.timestamp || Date.now(),
            status: signal.status || 'ACTIVE' as const,
            channel_id: signal.channel_id,
            reactions: signal.reactions || [],
            pnl: signal.pnl,
            closeMessage: signal.closeMessage,
            loss_reason: signal.loss_reason
          }));
          
          setAllSignalsForStats(formattedSignals);
          console.log(`✅ [USER] ${formattedSignals.length} signaux chargés pour calendrier`);
        }
      } catch (error) {
        console.error('❌ [USER] Erreur chargement signaux calendrier:', error);
      }
    };
    
    loadAllSignalsForCalendar();
  }, [selectedChannel.id]);
  const [showWeekSignalsModal, setShowWeekSignalsModal] = useState(false);
  const [selectedWeek, setSelectedWeek] = useState<number>(0);
  const [unreadMessages, setUnreadMessages] = useState<{[channelId: string]: number}>({});
  const [lastChannelOpenTime, setLastChannelOpenTime] = useState<{[channelId: string]: number}>({});
  const [signals, setSignals] = useState<Array<{
    id: string;
    type: string;
    symbol: string;
    timeframe: string;
    entry: string;
    takeProfit: string;
    stopLoss: string;
    description: string;
    image: string | null;
    timestamp: string;
    status: 'ACTIVE' | 'WIN' | 'LOSS' | 'BE';
    channel_id: string;
    reactions?: string[];
    pnl?: string;
    closeMessage?: string;
  }>>([]);


  // Fonction pour charger les messages depuis Firebase
  const loadMessages = async (channelId: string, keepPosition: boolean = false) => {
    try {
      console.log(`🔄 Chargement messages pour ${channelId}...`);
      // Charger TOUS les messages (999999 = illimité)
      const messages = await getMessages(channelId, 999999);
      const isChatChannel = ['general-chat', 'general-chat-2', 'general-chat-3', 'general-chat-4', 'profit-loss', 'video', 'livestream-premium'].includes(channelId);
      
      // Afficher TOUS les messages directement sans limite
      const limitedMessages = isChatChannel ? messages : messages.reverse();
      
      const formattedMessages = limitedMessages.map(msg => {
        const originalTimestamp = msg.timestamp || Date.now();
        return {
          id: msg.id || '',
          text: msg.content,
          timestamp: new Date(originalTimestamp).toLocaleString('fr-FR', { 
            day: '2-digit', 
            month: '2-digit', 
            hour: '2-digit', 
            minute: '2-digit' 
          }),
          originalTimestamp: typeof originalTimestamp === 'number' ? originalTimestamp : new Date(originalTimestamp).getTime(),
          author: msg.author,
          author_avatar: msg.author_avatar,
          attachment: undefined,
          attachment_data: msg.attachment_data
        };
      });
      
      setMessages(prev => {
        // Pour les canaux de chat, remplacer complètement pour éviter les doublons
        // mais préserver les nouveaux messages arrivés entre temps
        const existingMessages = prev[channelId] || [];
        const existingIds = new Set(existingMessages.map(m => m.id));
        
        // Si on recharge, on remplace mais on garde les nouveaux messages qui ne sont pas dans le chargement
        const loadedIds = new Set(formattedMessages.map(m => m.id));
        const newMessagesNotInLoad = existingMessages.filter(m => !loadedIds.has(m.id));
        
        // Combiner les messages chargés avec les nouveaux messages
        const allMessages = [...formattedMessages, ...newMessagesNotInLoad];
        
        // Trier par timestamp original pour garder l'ordre chronologique
        const sortedMessages = allMessages.sort((a, b) => {
          const timeA = (a as any).originalTimestamp || new Date(a.timestamp).getTime();
          const timeB = (b as any).originalTimestamp || new Date(b.timestamp).getTime();
          return timeA - timeB;
        });
        
        return {
          ...prev,
          [channelId]: sortedMessages.map(msg => ({
            id: msg.id,
            text: msg.text,
            user: msg.author,
            author: msg.author,
            author_avatar: msg.author_avatar,
            timestamp: msg.timestamp,
            attachment_data: msg.attachment_data,
            originalTimestamp: (msg as any).originalTimestamp
          }))
        };
      });
      
      console.log(`✅ Messages chargés pour ${channelId}:`, formattedMessages.length, '/', messages.length);
      
      // Scroll vers le bas après chargement des messages (sauf si on garde la position)
      if (!keepPosition && !['calendrier', 'trading-journal', 'tpln-model', 'forex-signaux', 'crypto-signaux', 'futures-signaux', 'fondamentaux'].includes(channelId)) {
        setTimeout(() => {
          scrollToBottom();
        }, 100);
      }
    } catch (error) {
      console.error('❌ Erreur chargement messages:', error);
    }
  };

  // Charger les réactions des messages depuis Firebase et s'abonner aux changements
  useEffect(() => {
    const loadAndSubscribeToReactions = async () => {
      try {
        // Charger les réactions existantes pour tous les messages
        const allMessages = Object.values(messages).flat();
        const reactionsPromises = allMessages.map(async (message) => {
          const reactions = await getMessageReactions(message.id);
          if (reactions) {
            return { messageId: message.id, reactions };
          }
          return null;
        });
        
        const reactionsResults = await Promise.all(reactionsPromises);
        const newReactions: {[messageId: string]: {fire: number, users: string[]}} = {};
        
        reactionsResults.forEach((result) => {
          if (result) {
            newReactions[result.messageId] = result.reactions;
          }
        });
        
        setMessageReactions(newReactions);
        console.log('✅ Réactions messages chargées depuis Firebase:', Object.keys(newReactions).length);
        
        // S'abonner aux changements de réactions pour tous les messages
        const subscriptions = allMessages.map((message) => {
          return subscribeToMessageReactions(message.id, (reactions) => {
            if (reactions) {
              setMessageReactions(prev => ({
                ...prev,
                [message.id]: reactions
              }));
            }
          });
        });
        
        // Nettoyer les abonnements
        return () => {
          subscriptions.forEach(subscription => {
            if (subscription && typeof subscription === 'function') {
              subscription();
            }
          });
        };
        
      } catch (error) {
        console.error('❌ Erreur chargement réactions messages Firebase:', error);
      }
    };
    
    if (Object.keys(messages).length > 0) {
      loadAndSubscribeToReactions();
    }
  }, [messages]);

  // Fonction pour charger les signaux depuis Firebase (optimisé - max 3)
  const loadSignals = async (channelId: string) => {
    try {
      const signals = await getSignals(channelId, 3); // Limite à 3 signaux
      const formattedSignals = signals.map(signal => ({
        id: signal.id || '',
        type: signal.type,
        symbol: signal.symbol,
        timeframe: signal.timeframe,
        entry: signal.entry?.toString() || 'N/A',
        takeProfit: signal.takeProfit?.toString() || 'N/A',
        stopLoss: signal.stopLoss?.toString() || 'N/A',
        description: signal.description || '',
        image: signal.image || signal.attachment_data,
        attachment_data: signal.attachment_data || signal.image,
        attachment_type: signal.attachment_type,
        attachment_name: signal.attachment_name,
        closure_image: signal.closure_image,
        closure_image_type: signal.closure_image_type,
        closure_image_name: signal.closure_image_name,
        timestamp: new Date(signal.timestamp || Date.now()).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
        status: signal.status || 'ACTIVE' as const,
        channel_id: signal.channel_id,
        reactions: [],
        pnl: signal.pnl,
        closeMessage: signal.closeMessage
      }));
      
      // Remplacer seulement les signaux du canal actuel
      setSignals(prev => {
        const otherChannelSignals = prev.filter(signal => signal.channel_id !== channelId);
        return [...otherChannelSignals, ...formattedSignals.reverse()];
      });
      
      // Ne pas envoyer de notifications lors du chargement initial
      // Les notifications seront envoyées seulement pour les nouveaux signaux en temps réel
      
      // Scroll automatique après chargement des signaux (sauf pour calendrier, journal perso et éducation)
      if (!['calendrier', 'trading-journal', 'tpln-model', 'forex-signaux', 'crypto-signaux', 'futures-signaux', 'fondamentaux'].includes(channelId)) {
        setTimeout(() => {
          scrollToBottom();
        }, 100);
      }
    } catch (error) {
      console.error('❌ Erreur chargement signaux:', error);
    }
  };

  // Initialiser l'app avec Firebase
  useEffect(() => {
    const initApp = async () => {
      await loadMessages(selectedChannel.id);
      await loadSignals(selectedChannel.id);
      
      // Initialiser les notifications push
      await initializeNotifications({ userId: user?.id });
    };
    initApp();
  }, []);

  // Écouter les notifications admin
  useEffect(() => {
    const notificationsRef = ref(database, 'messages/admin_broadcast');
    
    const unsubscribe = onValue(notificationsRef, (snapshot) => {
      const messages = snapshot.val();
      if (messages) {
        // Prendre le dernier message
        const messageKeys = Object.keys(messages);
        const latestMessage = messages[messageKeys[messageKeys.length - 1]];
        
        if (latestMessage && latestMessage.message_type === 'admin_notification') {
          // Afficher la notification
          sendLocalNotification('📢 Message Admin', latestMessage.text);
        }
      }
    });

    return () => unsubscribe();
  }, []);

  // Subscription globale pour tous les canaux (ne se recrée pas à chaque changement de canal)
  useEffect(() => {
    const channels = ['fondamentaux', 'general-chat', 'general-chat-2', 'general-chat-3', 'general-chat-4', 'profit-loss'];
    
    const subscriptions = channels.map(channelId => {
      return subscribeToMessages(channelId, (newMessage) => {
        console.log(`🔄 Nouveau message reçu dans ${channelId}:`, newMessage);
        
        // Mettre à jour les messages dans l'état
        setMessages(prev => {
          const channelMessages = prev[channelId] || [];
          // Vérifier si le message existe déjà
          const messageExists = channelMessages.some(msg => msg.id === newMessage.id);
          if (!messageExists) {
            const formattedMessage = {
              id: newMessage.id || '',
              text: newMessage.content || newMessage.text || '',
              user: newMessage.author || 'Admin',
              author: newMessage.author || 'Admin',
              author_avatar: newMessage.author_avatar,
              timestamp: new Date(newMessage.timestamp || Date.now()).toLocaleString('fr-FR', { 
                day: '2-digit', 
                month: '2-digit', 
                hour: '2-digit', 
                minute: '2-digit' 
              }),
              attachment_data: newMessage.attachment_data
            };
            return {
              ...prev,
              [channelId]: [...channelMessages, formattedMessage]
            };
          }
          return prev;
        });
        
        // Compter les nouveaux messages seulement si on n'est pas dans ce canal
        if (selectedChannel.id !== channelId) {
          console.log(`📊 Incrementing unread count for ${channelId}`);
          setUnreadMessages(prev => ({
            ...prev,
            [channelId]: (prev[channelId] || 0) + 1
          }));
        } else {
          // Si on est dans le canal, scroller vers le bas
          setTimeout(() => {
            scrollToBottom();
          }, 100);
        }
      });
    });

    return () => {
      subscriptions.forEach(sub => sub.unsubscribe());
    };
  }, [selectedChannel.id]); // Ajouter selectedChannel.id pour accéder à la valeur actuelle

  // Charger les données quand on change de canal
  useEffect(() => {
    console.log('🔄 Changement de canal utilisateur:', selectedChannel.id);
    
    // Ne pas charger messages/signaux pour les canaux spéciaux
    const isSpecialChannel = ['calendrier', 'trading-journal', 'journal', 'video', 'livestream-premium', 'trading-hub', 'support'].includes(selectedChannel.id);
    
    if (!isSpecialChannel) {
      loadMessages(selectedChannel.id);
      loadSignals(selectedChannel.id);
    }
    
    // Subscription aux signaux temps réel pour les réactions et notifications
    const signalSubscription = subscribeToSignals(selectedChannel.id, (updatedSignal) => {
      console.log('🔄 Signal mis à jour reçu:', updatedSignal);
      
      // Mettre à jour les signaux avec les nouvelles réactions
      setSignals(prev => prev.map(signal => 
        signal.id === updatedSignal.id ? { ...signal, reactions: updatedSignal.reactions || [] } : signal
      ));
      
      // Envoyer une notification pour les signaux fermés (WIN/LOSS/BE) seulement si c'est un vrai changement
      if (updatedSignal.status !== 'ACTIVE' && (updatedSignal as any).closeMessage) {
        // Vérifier si c'est un changement récent (moins de 5 secondes) pour éviter les notifications en batch
        const now = Date.now();
        const signalTime = new Date(updatedSignal.timestamp).getTime();
        if (now - signalTime < 5000) {
        notifySignalClosed(updatedSignal);
        }
      }
    });

    // Subscription aux nouveaux signaux temps réel
    const newSignalSubscription = subscribeToSignals(selectedChannel.id, (signal) => {
      console.log('🆕 Nouveau signal reçu utilisateur:', signal);
      
      const formattedSignal = {
        id: signal.id || '',
        type: signal.type,
        symbol: signal.symbol,
        timeframe: signal.timeframe,
        entry: signal.entry?.toString() || 'N/A',
        takeProfit: signal.takeProfit?.toString() || 'N/A',
        stopLoss: signal.stopLoss?.toString() || 'N/A',
        description: signal.description || '',
        image: signal.image || signal.attachment_data,
        attachment_data: signal.attachment_data || signal.image,
        attachment_type: signal.attachment_type,
        attachment_name: signal.attachment_name,
        closure_image: signal.closure_image,
        closure_image_type: signal.closure_image_type,
        closure_image_name: signal.closure_image_name,
        timestamp: new Date(signal.timestamp || Date.now()).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
        status: signal.status || 'ACTIVE' as const,
        channel_id: signal.channel_id,
        reactions: [],
        pnl: signal.pnl,
        closeMessage: signal.closeMessage
      };
      
      // Ajouter le nouveau signal à la fin (même logique que les messages)
      setSignals(prev => {
        const currentChannelSignals = prev.filter(signal => signal.channel_id === selectedChannel.id);
        const otherChannelSignals = prev.filter(signal => signal.channel_id !== selectedChannel.id);
        
        return [
          ...otherChannelSignals,
          ...currentChannelSignals,
          formattedSignal
        ];
      });
      
      // Notifier le nouveau signal seulement s'il est vraiment récent (moins de 10 secondes)
      const now = Date.now();
      const signalTime = new Date(signal.timestamp).getTime();
      if (now - signalTime < 10000) {
      notifyNewSignal(formattedSignal);
      }
      
      // Scroll automatique (sauf pour calendrier, journal perso et éducation)
      if (!['calendrier', 'trading-journal', 'tpln-model', 'forex-signaux', 'crypto-signaux', 'futures-signaux', 'fondamentaux'].includes(selectedChannel.id)) {
        setTimeout(() => {
          scrollToBottom();
        }, 100);
      }
    });
    
    // Les messages temps réel sont gérés par les subscriptions globales

    return () => {
      signalSubscription.unsubscribe();
      newSignalSubscription.unsubscribe();
    };
  }, [selectedChannel.id]);

  // Auto-scroll to bottom when entering a signal channel (indices/crypto/forex)
  const signalChannelScrolled = useRef<string | null>(null);
  useEffect(() => {
    const signalChannels = ['general-chat-2', 'general-chat-3', 'general-chat-4'];
    if (!signalChannels.includes(selectedChannel.id)) return;
    signalChannelScrolled.current = null; // reset on channel change
    const timer = setTimeout(() => {
      if (signalChannelScrolled.current === selectedChannel.id) return;
      signalChannelScrolled.current = selectedChannel.id;
      if (messagesContainerRef.current) {
        messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
      }
      messagesEndRef.current?.scrollIntoView({ behavior: 'instant' });
    }, 400);
    return () => clearTimeout(timer);
  }, [selectedChannel.id]);

  // Recharger les messages/signaux quand l'app revient au premier plan (PWA)
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        const isSpecialChannel = ['calendrier', 'trading-journal', 'journal', 'video', 'livestream-premium', 'trading-hub', 'support'].includes(selectedChannel.id);
        if (!isSpecialChannel) {
          loadMessages(selectedChannel.id);
          loadSignals(selectedChannel.id);
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [selectedChannel.id]);

  const [chatMessage, setChatMessage] = useState('');
  const [profileImage, setProfileImage] = useState<string | null>(null);
  
  // États pour l'édition du nom d'utilisateur
  const [isEditingUsername, setIsEditingUsername] = useState(false);
  const [usernameInput, setUsernameInput] = useState('');
  const [currentUsername, setCurrentUsername] = useState<string | null>(null);
  const [supabaseProfile, setSupabaseProfile] = useState<any>(null);
  
  // État pour le toggle des notifications
  const [notificationsEnabled, setNotificationsEnabled] = useState<boolean>(() => {
    return localStorage.getItem('notificationsDisabled') !== 'true';
  });
  // Fonction pour toggle les notifications
  const handleToggleNotifications = async () => {
    if (!notificationsEnabled) {
      // Activer les notifications
      console.log('🔔 Activation des notifications...');
      localStorage.removeItem('notificationsDisabled');
      
      try {
        await initializeNotifications({ userId: user?.id });
        setNotificationsEnabled(true);
        console.log('✅ Notifications activées');
      } catch (error) {
        console.error('❌ Erreur activation notifications:', error);
        alert('Impossible d\'activer les notifications. Vérifiez les permissions de votre navigateur.');
      }
    } else {
      // Désactiver les notifications
      console.log('🔕 Désactivation des notifications...');
      
      try {
        // Supprimer tous les tokens FCM
        const { getMessaging, deleteToken } = await import('firebase/messaging');
        const { database } = await import('../../utils/firebase-setup');
        const { ref, remove, get } = await import('firebase/database');
        
        // Récupérer le token FCM actuel du navigateur
        try {
          const messaging = getMessaging();
          const currentToken = await (messaging as any).getToken();
          
          if (currentToken) {
            console.log('🗑️ Suppression token FCM...');
            
            // Supprimer de Firebase Database
            const tokenKey = currentToken.replace(/[.#$[\]]/g, '_');
            const tokenRef = ref(database, `fcm_tokens/${tokenKey}`);
            await remove(tokenRef);
            
            // Supprimer du navigateur
            await deleteToken(messaging);
            console.log('✅ Token FCM supprimé');
          }
        } catch (error) {
          console.log('⚠️ Erreur suppression token:', error);
        }
        
        localStorage.setItem('notificationsDisabled', 'true');
        setNotificationsEnabled(false);
        console.log('✅ Notifications désactivées');
      } catch (error) {
        console.error('❌ Erreur désactivation notifications:', error);
      }
    }
  };

  // Fonctions pour l'édition du nom d'utilisateur
  const handleUsernameEdit = async () => {
    if (usernameInput.trim()) {
      try {
        // Vérifier si l'utilisateur est connecté
        if (!user) {
          console.error('❌ Utilisateur non connecté');
          // Mode dégradé : sauvegarder en localStorage avec ID générique
          localStorage.setItem('userUsername', usernameInput.trim());
          setCurrentUsername(usernameInput.trim());
          console.log('✅ Username sauvegardé en localStorage:', usernameInput.trim());
        } else {
          const { data, error } = await updateUserProfile(usernameInput.trim(), undefined, 'user');
        if (!error && data) {
          setCurrentUsername(usernameInput.trim());
          setSupabaseProfile(prev => prev ? { ...prev, name: usernameInput.trim() } : prev);
          console.log('✅ Username updated successfully in Supabase:', usernameInput.trim());
        } else {
          console.error('❌ Error updating username in Supabase:', error);
            // Mode dégradé : sauvegarder en localStorage avec ID utilisateur
            localStorage.setItem(`userUsername_${user.id}`, usernameInput.trim());
            setCurrentUsername(usernameInput.trim());
            console.log('✅ Username sauvegardé en localStorage (fallback):', usernameInput.trim());
          }
        }
      } catch (error) {
        console.error('❌ Error updating username:', error);
        // Mode dégradé : sauvegarder en localStorage avec ID utilisateur si disponible
        if (user) {
          localStorage.setItem(`userUsername_${user.id}`, usernameInput.trim());
        } else {
          localStorage.setItem('userUsername', usernameInput.trim());
        }
        setCurrentUsername(usernameInput.trim());
        console.log('✅ Username sauvegardé en localStorage (fallback):', usernameInput.trim());
      }
      setIsEditingUsername(false);
      setUsernameInput('');
    }
  };

  const handleUsernameCancel = () => {
    setIsEditingUsername(false);
    setUsernameInput('');
  };

  // Charger le profil utilisateur une seule fois au démarrage
  useEffect(() => {
    const initializeSupabaseUser = async () => {
      try {
        const userSess = supabase.auth.getUser();
        const session = await supabase.auth.getSession();
        
        if (session.data.session?.user) {
          console.log('✅ Session utilisateur trouvée:', session.data.session.user.email);
        }
      } catch (error) {
        console.error('❌ Pas de session Supabase:', error);
      }
    };

    initializeSupabaseUser();
  }, []);

  // Initialiser le profil utilisateur au chargement
  useEffect(() => {
    const initProfile = async () => {
      console.log('🔄 Initialisation profil utilisateur...');
      console.log('📱 PWA Mode:', window.matchMedia('(display-mode: standalone)').matches);
      console.log('🌐 User Agent:', navigator.userAgent.includes('Mobile') ? 'MOBILE' : 'DESKTOP');
      
      const image = await initializeProfile('user');
      if (image) {
        setProfileImage(image);
        console.log('✅ Photo de profil utilisateur chargée');
      } else {
        console.log('❌ Aucune photo de profil utilisateur trouvée');
      }

      // Charger le nom d'utilisateur (Supabase d'abord, puis localStorage)
      if (user) {
        console.log('👤 Utilisateur connecté:', user.id, user.email);
        try {
          const { data: profile } = await getUserProfileByType('user');
          console.log('📦 Profil récupéré de Supabase:', profile);
          if (profile?.name) {
            setSupabaseProfile(profile);
            setCurrentUsername(profile.name);
            // Charger aussi l'avatar depuis le profil Supabase (priorité sur localStorage)
            if (profile.avatar_url) {
              setProfileImage(profile.avatar_url);
              localStorage.setItem('userProfileImage', profile.avatar_url);
              console.log('✅ Avatar chargé depuis profil Supabase');
            }
            console.log('✅ Profil utilisateur chargé depuis Supabase:', profile);
          } else {
            // Profil n'existe pas, créer un profil par défaut avec l'email
            console.log('⚠️ Pas de profil trouvé, création du profil par défaut...');
            const defaultName = user.email?.split('@')[0] || 'Anonyme';
            
            // Créer le profil dans Supabase
            const { data: newProfile } = await updateUserProfile(defaultName, undefined, 'user');
            
            if (newProfile) {
              setSupabaseProfile(newProfile);
              setCurrentUsername(defaultName);
              console.log('✅ Nouveau profil créé dans Supabase:', newProfile);
            } else {
              // Fallback localStorage avec ID utilisateur
              const localUsername = localStorage.getItem(`userUsername_${user.id}`);
              if (localUsername) {
                setCurrentUsername(localUsername);
                console.log('✅ Username chargé depuis localStorage:', localUsername);
              } else {
                setCurrentUsername(defaultName);
                console.log('✅ Username défini depuis email:', defaultName);
              }
            }
          }
        } catch (error) {
          console.error('❌ Erreur lors du chargement du profil Supabase:', error);
          // Mode dégradé : localStorage avec ID utilisateur
          const localUsername = localStorage.getItem(`userUsername_${user.id}`);
          if (localUsername) {
            setCurrentUsername(localUsername);
            console.log('✅ Username chargé depuis localStorage (fallback):', localUsername);
          } else {
            const emailName = user.email?.split('@')[0] || 'Anonyme';
            setCurrentUsername(emailName);
            console.log('✅ Username défini depuis email (fallback):', emailName);
          }
        }
      } else {
        // Pas connecté : utiliser localStorage
        const localUsername = localStorage.getItem('userUsername');
        if (localUsername) {
          setCurrentUsername(localUsername);
          console.log('✅ Username chargé depuis localStorage (pas connecté):', localUsername);
        } else {
          setCurrentUsername('Anonyme');
          console.log('✅ Username par défaut (pas connecté)');
        }
      }
    };
    
    initProfile();
  }, [user]);

  // Subscription globale pour compter les messages non lus
  useEffect(() => {
    const allChannels = ['fondamentaux', 'general-chat', 'general-chat-2', 'general-chat-3', 'general-chat-4', 'profit-loss', 'trading-journal'];
    
    const subscriptions = allChannels.map(channelId => {
      return subscribeToMessages(channelId, (newMessage) => {
        // Vérifier si le message est plus récent que la dernière ouverture du salon
        const lastOpenTime = lastChannelOpenTime[channelId] || 0;
        const messageTime = typeof newMessage.timestamp === 'number' ? newMessage.timestamp : Date.now();
        
        // Si le salon n'a jamais été ouvert, compter tous les messages
        // Sinon, compter seulement les messages plus récents que la dernière ouverture
        if (lastOpenTime === 0 || messageTime > lastOpenTime) {
          // Ne pas compter si on est actuellement dans ce salon
          if (selectedChannel.id !== channelId) {
            setUnreadMessages(prev => ({
              ...prev,
              [channelId]: (prev[channelId] || 0) + 1
            }));
            console.log(`📊 Unread message added to ${channelId}: ${newMessage.content}`);
          }
        }
      });
    });

    return () => {
      subscriptions.forEach(subscription => subscription.unsubscribe());
    };
  }, [selectedChannel.id, lastChannelOpenTime]);
  const [isLiveStreaming, setIsLiveStreaming] = useState(false);
  const [streamTitle, setStreamTitle] = useState('');
  const [streamDescription, setStreamDescription] = useState('');
  const [viewerCount, setViewerCount] = useState(0);

  // États pour le journal de trading personnalisé
  const [showTradeModal, setShowTradeModal] = useState(false);
  const [showFinSessionModal, setShowFinSessionModal] = useState(false);
  const [finSessionCache, setFinSessionCache] = useState<Record<string, FinSessionData>>({});
  const [finSessionSelectedSession, setFinSessionSelectedSession] = useState<string>('18h');
  const [finSessionRespectPlan, setFinSessionRespectPlan] = useState<'Oui' | 'Non' | 'Partiel' | ''>('');
  const [finSessionQualiteDecisions, setFinSessionQualiteDecisions] = useState<'Lecture' | 'Mixte' | 'Émotion' | ''>('');
  const [finSessionGestionErreur, setFinSessionGestionErreur] = useState<'Oui' | 'Non' | ''>('');
  const [finSessionPression, setFinSessionPression] = useState<number | ''>('');
  const [finSessionMaxDrawdown, setFinSessionMaxDrawdown] = useState<string>('');
  const [finSessionSelectedAccounts, setFinSessionSelectedAccounts] = useState<string[]>(['Compte Principal']);
  const [showLossReasonsModal, setShowLossReasonsModal] = useState(false);
  const [customLossReasons, setCustomLossReasons] = useState(() => {
    const saved = localStorage.getItem('customLossReasons');
    if (saved) {
      const parsed = JSON.parse(saved);
      // Vérifier si ce sont les anciennes raisons (détection par une ancienne raison)
      const hasOldReasons = parsed.some((r: any) => r.value === 'mauvais_entree' || r.value === 'news_impact' || r.value === 'analyse_technique');
      if (hasOldReasons) {
        // Remplacer par les nouvelles raisons
        localStorage.setItem('customLossReasons', JSON.stringify(LOSS_REASONS));
        return LOSS_REASONS;
      }
      return parsed;
    }
    return LOSS_REASONS;
  });
  const [newReason, setNewReason] = useState({ value: '', emoji: '', label: '' });
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [calendarRefreshKey, setCalendarRefreshKey] = useState(0);
  const [lossAnalysisState, setLossAnalysisState] = useState(() => ({ totalLosses: 0, totalLossPnl: 0, reasons: [] }));
  const [lossAnalysisStateForSignals, setLossAnalysisStateForSignals] = useState(() => ({ totalLosses: 0, totalLossPnl: 0, reasons: [] }));
  const [selectedDate, setSelectedDate] = useState<Date | null>(() => {
    // Récupérer selectedDate depuis localStorage
    const saved = localStorage.getItem('selectedDate');
    return saved ? new Date(saved) : null;
  });
  
  // Sauvegarder selectedDate dans localStorage
  useEffect(() => {
    if (selectedDate) {
      localStorage.setItem('selectedDate', selectedDate.toISOString());
    } else {
      localStorage.removeItem('selectedDate');
    }
  }, [selectedDate]);

  // Initialiser les dernières heures de lecture depuis localStorage
  useEffect(() => {
    const channels = ['crypto', 'forex', 'indices', 'fondamentaux'];
    const lastReads = {};
    
    channels.forEach(channelId => {
      const lastRead = localStorage.getItem(`lastRead_${channelId}`);
      if (lastRead) {
        lastReads[channelId] = lastRead;
      }
    });
    
    setLastReadTimes(lastReads);
  }, []);

  
  // Fonction pour mettre à jour les heures de dernière lecture
  const updateLastReadTime = (channelId: string) => {
    const now = new Date().toISOString();
    setLastReadTimes(prev => ({
      ...prev,
      [channelId]: now
    }));
    // Sauvegarder dans localStorage
    localStorage.setItem(`lastRead_${channelId}`, now);
  };


  // Fonction pour changer de canal et réinitialiser selectedDate si nécessaire
  const handleChannelChange = async (channelId: string, channelName: string) => {
    if (navigator.vibrate) navigator.vibrate(12);
    setShowFeed(false);
    // Masquer le contenu pendant la transition slide (évite le flash du salon précédent)
    if (window.innerWidth < 768) {
      setContentReady(false);
      if (contentReadyTimer.current) clearTimeout(contentReadyTimer.current);
      contentReadyTimer.current = setTimeout(() => setContentReady(true), 320);
    }
    const isPWA = window.matchMedia('(display-mode: standalone)').matches;
    console.log('🔄 handleChannelChange appelé:', { channelId, channelName, userPlan, isPWA, isAdmin, user: user?.id });
    
    // TOUJOURS vérifier le plan en PWA (même si userPlan est défini, au cas où)
    let currentPlan = userPlan;
    if (isPWA && !isAdmin && user) {
      console.log('🔄 Vérification du plan en PWA (toujours)...');
      try {
        const subscription = await getUserSubscription();
        console.log('📦 Abonnement récupéré dans handleChannelChange:', subscription);
        if (subscription?.plan_type) {
          currentPlan = subscription.plan_type;
          if (currentPlan !== userPlan) {
            setUserPlan(currentPlan);
            console.log('✅ Plan mis à jour en PWA:', currentPlan);
          }
        } else {
          currentPlan = null;
          console.log('ℹ️ Aucun plan trouvé en PWA');
        }
      } catch (error) {
        console.error('❌ Erreur récupération plan en PWA:', error);
      }
    }
    
    console.log('🔍 Vérification accès - currentPlan:', currentPlan, 'channelId:', channelId, 'isAdmin:', isAdmin);
    
    // Vérifier l'accès pour les abonnés "journal" (sauf admin)
    if (!isAdmin && currentPlan === 'journal') {
      // Les abonnés journal ont accès UNIQUEMENT à journal + support
      const allowedChannels = ['journal', 'support'];
      if (!allowedChannels.includes(channelId)) {
        console.log('❌❌❌ ACCÈS REFUSÉ pour plan journal:', channelId, 'PWA:', isPWA, 'userPlan:', currentPlan);
        setShowAccessRestrictedPopup(true);
        return; // IMPORTANT: return ici pour empêcher le changement de canal
      }
      console.log('✅ Accès autorisé pour plan journal:', channelId, 'PWA:', isPWA);
    } else if (isAdmin) {
      console.log('👑 Admin - accès libre à tous les canaux');
    } else {
      console.log('ℹ️ Plan non-journal, accès libre:', currentPlan, 'PWA:', isPWA);
    }
    
    // Réinitialiser le flag de scroll pour permettre un nouveau scroll
    setIsScrolling(false);
    
    // Marquer le canal comme lu quand l'utilisateur l'ouvre
    updateLastReadTime(channelId);
    
    // Réinitialiser selectedDate si on quitte le Trading Journal
    if (selectedChannel.id === 'trading-journal' && channelId !== 'trading-journal') {
      setSelectedDate(null);
    }
    
    setSelectedChannel({id: channelId, name: channelName});
    setView('signals');
    
    console.log('✅ selectedChannel mis à jour:', { id: channelId, name: channelName });
    
    // Enregistrer le timestamp d'ouverture du salon
    setLastChannelOpenTime(prev => ({
      ...prev,
      [channelId]: Date.now()
    }));
    
    // Réinitialiser les messages non lus pour ce canal
    setUnreadMessages(prev => ({
      ...prev,
      [channelId]: 0
    }));
    
    console.log(`📊 Channel opened: ${channelId} at ${new Date().toLocaleTimeString()}`);
    
    // Scroll automatique désactivé lors du changement de canal pour éviter le scroll lors de la connexion
    // setTimeout(() => {
    //   if (['general-chat', 'general-chat-2', 'general-chat-3', 'general-chat-4', 'profit-loss', 'video'].includes(channelId)) {
    //     scrollToBottom();
    //   } else if (!['calendrier', 'trading-journal', 'forex-signaux', 'crypto-signaux', 'futures-signaux'].includes(channelId)) {
    //     scrollToTop();
    //   }
    //   // Pas de scroll pour signaux, calendrier et trading journal
    // }, 200);
  };
  const [personalTrades, setPersonalTrades] = useState<PersonalTrade[]>([]);
  // IDs des trades qu'on vient d'ajouter : ne pas laisser le listener temps réel écraser la liste
  const justAddedTradeIdsRef = useRef<string[]>([]);
  // Cache des mois déjà chargés depuis Supabase
  const loadedMonthsRef = useRef<Set<string>>(new Set());

  // État pour les comptes multiples
  const [tradingAccounts, setTradingAccounts] = useState<UserAccount[]>([]);
  const [selectedAccount, setSelectedAccount] = useState<string>('Compte Principal');
  const [showAddAccountModal, setShowAddAccountModal] = useState(false);
  const [showPremiumPopup, setShowPremiumPopup] = useState(false);
  const [showAccessRestrictedPopup, setShowAccessRestrictedPopup] = useState(false);
  const [newAccountName, setNewAccountName] = useState('');
  const [newAccountBalance, setNewAccountBalance] = useState('');
  const [newAccountCurrentBalance, setNewAccountCurrentBalance] = useState('');
  const [newAccountMinimum, setNewAccountMinimum] = useState('');

  const [tradeData, setTradeData] = useState({
    symbol: '',
    type: 'BUY' as 'BUY' | 'SELL',
    entry: '',
    exit: '',
    stopLoss: '',
    pnl: '',
    status: 'WIN' as 'WIN' | 'LOSS' | 'BE',
    lossReason: '',
    lossReasons: [] as string[],
    notes: '',
    image1: null as File | null,
    image2: null as File | null,
    session: '' as string
  });
  const [editingTrade, setEditingTrade] = useState<PersonalTrade | null>(null);
  const [tradeAddAccount, setTradeAddAccount] = useState<string>('Compte Principal');
  const [selectedAccounts, setSelectedAccounts] = useState<string[]>([]);
  const [currentPdfPage, setCurrentPdfPage] = useState(1);
  const totalPdfPages = 16;
  
  // Synchroniser l'ID utilisateur au démarrage de l'application
  useEffect(() => {
    const syncUser = async () => {
      const userId = await syncUserId();
      console.log('🔄 ID utilisateur synchronisé au démarrage PWA:', userId);
    };
    syncUser();
  }, []); // Une seule fois au démarrage

  // Synchronisation temps réel des trades personnels
  useEffect(() => {
    console.log('👂 Démarrage synchronisation temps réel trades [PWA]...');
    
    // Démarrer l'écoute temps réel
    const unsubscribe = listenToPersonalTrades(
      (tradesOrUpdater: PersonalTradesUpdate) => {
        setPersonalTrades(prevTrades => {
          if (typeof tradesOrUpdater === 'function') {
            return tradesOrUpdater(prevTrades);
          }
          return prevTrades;
        });
      },
      (error) => {
        console.error('❌ Erreur synchronisation temps réel [PWA]:', error);
      },
      { skipInitialLoad: true }
    );
    
    // Nettoyer l'écoute au démontage du composant
    return () => {
      console.log('🛑 Arrêt synchronisation temps réel [PWA]');
      unsubscribe();
    };
  }, []); // Une seule fois au démarrage


  // Debug: Afficher les trades au chargement
  useEffect(() => {
    console.log('🔥 DEBUG TRADES:', personalTrades);
    console.log('🔥 Nombre de trades:', personalTrades.length);
    console.log('🔥 Channel actuel:', selectedChannel.id);
    console.log('🔥 View actuel:', view);
  }, [personalTrades, selectedChannel.id, view]);

  // Debug: Afficher les messages non lus
  useEffect(() => {
    console.log('📊 Unread messages state:', unreadMessages);
  }, [unreadMessages]);

  const [signalData, setSignalData] = useState({
    type: 'BUY',
    symbol: '',
    timeframe: '',
    entry: '',
    takeProfit: '',
    stopLoss: '',
    description: '',
    image: null as File | null
  });
  
  // États pour le copier-coller TradingView
  const [debugMode, setDebugMode] = useState(false);
  const [pasteDebug, setPasteDebug] = useState('');
  const [isPasteActive, setIsPasteActive] = useState(false);
  const [error, setError] = useState('');
  const [currentDate, setCurrentDate] = useState(new Date());

  // Chargement par mois à la demande (cache pour éviter les re-fetches)
  useEffect(() => {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    const monthKey = `${year}-${String(month + 1).padStart(2, '0')}`;
    if (loadedMonthsRef.current.has(monthKey)) return;
    loadedMonthsRef.current.add(monthKey);
    const startDate = `${year}-${String(month + 1).padStart(2, '0')}-01`;
    const lastDay = new Date(year, month + 1, 0).getDate();
    const endDate = `${year}-${String(month + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    getPersonalTradesRange({ startDate, endDate, limit: 200 }).then(monthTrades => {
      setPersonalTrades(prev => {
        const others = prev.filter(t => {
          const d = new Date(t.date);
          return !(d.getFullYear() === year && d.getMonth() === month);
        });
        return [...others, ...monthTrades];
      });
    });
  }, [currentDate]);

  // Lazy-load image pour le trade courant dans le modal WIN/LOSS/BE
  useEffect(() => {
    if (!showWinsLossModal || !winsLossFilter || selectedChannel.id === 'calendrier') return;
    const filteredTrades = getTradesForSelectedAccount.filter((t: PersonalTrade) => t.status === winsLossFilter);
    const current = filteredTrades[winsLossTradeIndex];
    if (!current) { setWinsLossCurrentFull(null); return; }
    if (winsLossImageCache.current.has(current.id)) {
      setWinsLossCurrentFull(winsLossImageCache.current.get(current.id)!);
      return;
    }
    getPersonalTradeById(current.id).then(full => {
      if (full) {
        winsLossImageCache.current.set(full.id, full);
        setWinsLossCurrentFull(full);
      }
    });
  }, [showWinsLossModal, winsLossFilter, winsLossTradeIndex]);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);

  // Fonction utilitaire pour créer une note d'ajout
  const createNoteAddition = (extracted: Record<string, any>) => {
    const parts = [];
    if (extracted.symbol) parts.push(`Symbol: ${extracted.symbol}`);
    if (extracted.tradeType) parts.push(`Type: ${extracted.tradeType.toUpperCase()}`);
    if (extracted.entryPrice) parts.push(`Entry: ${extracted.entryPrice}`);
    if (extracted.exitPrice) parts.push(`Exit: ${extracted.exitPrice}`);
    if (extracted.stopLoss) parts.push(`SL: ${extracted.stopLoss}`);
    if (extracted.rr) parts.push(`R:R: ${extracted.rr}`);
    if (extracted.session) parts.push(`Session: ${extracted.session}`);
    if (extracted.tradeDuration) parts.push(`Duration: ${extracted.tradeDuration}`);
    
    return `[Auto-extracted] ${parts.join(' | ')}`;
  };

  // Fonction utilitaire pour mettre à jour les données du formulaire
  const updateFormData = (updates: Partial<typeof signalData>) => {
    setSignalData(prev => ({ ...prev, ...updates }));
  };
  // FIXED: Completely rewritten TradingView paste handler to match Google Apps Script logic
  const handleTradingViewPaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const pastedHtml = e.clipboardData.getData('text/html') || '';
    const pastedText = e.clipboardData.getData('text') || '';
    
    // Debug info
    if (debugMode) {
      setPasteDebug(`HTML: ${pastedHtml.slice(0, 300)}...\nText: ${pastedText.slice(0, 300)}...`);
    }
    
    // Store extracted data
    const extracted: Record<string, any> = {};
    let found = false;
    
    // Check if we have TradingView data
    if (pastedHtml.includes('data-tradingview-clip')) {
      try {
        // Extract the TradingView JSON data
        const regex = /data-tradingview-clip="([^"]+)"/;
        const match = pastedHtml.match(regex);
        
        if (match && match[1]) {
          // Replace HTML entities in the JSON string
          const jsonString = match[1].replace(/&(?:quot|#34);/g, '"');
          const data = JSON.parse(jsonString);
          
          if (debugMode) {
            setPasteDebug(JSON.stringify(data, null, 2));
          }
          
          // Extract source and points - similar to Google Apps Script
          const source = data.sources?.[0]?.source;
          const points = source?.points;
          const state = source?.state;
          const stopLevel = state?.stopLevel;
          const profitLevel = state?.profitLevel;
          
          if (points && points.length >= 2) {
            found = true;
            
            // Get ticker symbol and clean it
            let symbolFull = state?.symbol || "";
            let ticker = symbolFull.split(":")[1] || symbolFull;
            // Clean common futures symbols
            if (ticker.startsWith("NQ1")) ticker = "NQ";
            else if (ticker.startsWith("ES1")) ticker = "ES";
            else if (ticker.startsWith("MNQ")) ticker = "MNQ";
            
            extracted.symbol = ticker;
            
            // Determine trade type from the tool
            const type = source?.type;
            if (type === "LineToolRiskRewardLong" || /long/i.test(type)) {
              extracted.tradeType = 'buy';
              extracted.outcome = 'WIN'; // Default to WIN
            } else if (type === "LineToolRiskRewardShort" || /short/i.test(type)) {
              extracted.tradeType = 'sell';
              extracted.outcome = 'WIN'; // Default to WIN
            }
            
            // Extract price information
            const entryPrice = points[0]?.price;
            if (entryPrice !== undefined) {
              extracted.entryPrice = entryPrice.toString();
            }
            
            // For exit price, use the last point
            if (points.length > 1) {
              const exitPrice = points[points.length - 1]?.price;
              if (exitPrice !== undefined) {
                extracted.exitPrice = exitPrice.toString();
              }
            }
            
            // Calculate Risk:Reward ratio if available
            if (stopLevel !== undefined && profitLevel !== undefined) {
              const rrRatio = Math.round((profitLevel / stopLevel) * 100) / 100;
              extracted.rr = rrRatio.toString();
              
              // Calculate Stop Loss based on entry price and stopLevel
              if (entryPrice !== undefined) {
                let slPrice;
                if (extracted.tradeType === 'buy') {
                  // For Long trades
                  const stopDistance = stopLevel / 4; // Similar to Google Script
                  slPrice = entryPrice - stopDistance;
                } else {
                  // For Short trades
                  const stopDistance = stopLevel / 4;
                  slPrice = entryPrice + stopDistance;
                }
                extracted.stopLoss = slPrice.toString();
              }
            }
            
            // Extract timestamps for entry/exit if available
            if (points[0]?.time_t) {
              const entryTimestamp = points[0].time_t;
              const entryDate = new Date(entryTimestamp * 1000);
              
              // Format entry time for the form
              const entryTimeStr = entryDate.toTimeString().split(' ')[0].slice(0, 5);
              extracted.entryTime = entryTimeStr;
              
              // If we have exit timestamp
              if (points.length > 1 && points[1]?.time_t) {
                const exitTimestamp = points[1].time_t;
                const exitDate = new Date(exitTimestamp * 1000);
                const exitTimeStr = exitDate.toTimeString().split(' ')[0].slice(0, 5);
                extracted.exitTime = exitTimeStr;
                
                // Calculate trade duration
                const durationMs = (exitTimestamp - entryTimestamp) * 1000;
                const durationMin = Math.round(durationMs / 60000);
                
                if (durationMin < 60) {
                  extracted.tradeDuration = `${durationMin}m`;
                } else {
                  const hours = Math.floor(durationMin / 60);
                  const mins = durationMin % 60;
                  extracted.tradeDuration = `${hours}h ${mins}m`;
                }
              }
            }
            
            // Try to determine session based on entry time
            if (points[0]?.time_t) {
              const entryDate = new Date(points[0].time_t * 1000);
              let entryHour = entryDate.getUTCHours() - 4; // EST offset
              if (entryHour < 0) entryHour += 24;
              
              let session = "";
              if (entryHour >= 0 && entryHour < 3) session = "Asian Session";
              else if (entryHour >= 3 && entryHour < 8) session = "London";
              else if (entryHour >= 8 && entryHour < 12) session = "London/NY Overlap";
              else if (entryHour >= 12 && entryHour < 17) session = "New York PM";
              
              if (session) {
                extracted.session = session;
              }
            }
          }
        }
      } catch (err) {
        console.error("Error parsing TradingView data:", err);
        if (debugMode) {
          setPasteDebug(`Error parsing: ${err instanceof Error 
            ? err.message 
            : (typeof err === 'symbol' ? err.toString() : String(err))}`);
        }
      }
    }
    
    // Fallback to plain-text parsing if we didn't find structured data
    if (!found) {
      if (/long/i.test(pastedText)) {
        extracted.tradeType = 'buy';
        extracted.outcome = 'WIN';
        found = true;
      } else if (/short/i.test(pastedText)) {
        extracted.tradeType = 'sell';
        extracted.outcome = 'WIN';
        found = true;
      }
      
      // Try to extract symbol
      const sym = pastedText.match(/\b([A-Z]{1,6}\d*(?:USD|BTC|ETH|EUR)?)\b/);
      if (sym) {
        extracted.symbol = sym[1];
        found = true;
      }
      
      // Try to extract numbers as prices
      const nums = pastedText.match(/\b\d+(\.\d+)?\b/g) || [];
      if (nums.length >= 2) {
        extracted.entryPrice = nums[0];
        extracted.exitPrice = nums[1];
        if (nums.length >= 3) {
          extracted.rr = nums[2];
        }
        found = true;
      }
    }
    
    // Apply extracted data to the form
    if (found) {
      // First update the basic fields
      updateFormData({
        type: extracted.tradeType === 'buy' ? 'BUY' : 'SELL',
        symbol: extracted.symbol || signalData.symbol,
        entry: extracted.entryPrice || signalData.entry,
        takeProfit: extracted.exitPrice || signalData.takeProfit,
        stopLoss: extracted.stopLoss || signalData.stopLoss,
      });
      
      // Add extracted info to description
      if (Object.keys(extracted).length > 0) {
        const noteAddition = createNoteAddition(extracted);
        updateFormData({
          description: signalData.description ? `${signalData.description}\n\n${noteAddition}` : noteAddition
        });
      }
      
      setError('');
    } else {
      // If nothing parsed, just dump the raw text into description
      updateFormData({
        description: `Pasted text:\n${pastedText}\n\n${signalData.description || ''}`
      });
      setError('Could not extract structured trade data; added raw text to description.');
    }
    
    setIsPasteActive(false);
  };

  // Fonctions pour la navigation du calendrier
  const goToPreviousMonth = () => {
    setCurrentDate(prev => {
      const newDate = new Date(prev);
      newDate.setMonth(prev.getMonth() - 1);
      return newDate;
    });
  };

  const goToNextMonth = () => {
    setCurrentDate(prev => {
      const newDate = new Date(prev);
      newDate.setMonth(prev.getMonth() + 1);
      return newDate;
    });
  };

  const getMonthName = (date: Date) => {
    const months = [
      'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
      'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'
    ];
    return months[date.getMonth()];
  };

  // Fonctions pour calculer les statistiques réelles
  const parsePnL = (pnlString: string): number => {
    if (!pnlString) return 0;
    const cleanStr = pnlString.replace(/[^\d.-]/g, '');
    return parseFloat(cleanStr) || 0;
  };

  const formatDateKey = (date: Date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const dailySignalPnLData = useMemo(() => {
    const dailyTotals = new Map<string, number>();

    realTimeSignals.forEach((signal) => {
      if (!signal || !signal.pnl) {
        return;
      }
      const rawDate = new Date(signal.originalTimestamp || signal.timestamp);
      if (Number.isNaN(rawDate.getTime())) {
        return;
      }
      const key = formatDateKey(rawDate);
      dailyTotals.set(key, (dailyTotals.get(key) || 0) + parsePnL(signal.pnl));
    });

    const sortedDates = Array.from(dailyTotals.keys()).sort(
      (a, b) => new Date(a).getTime() - new Date(b).getTime()
    );

    let runningTotal = 0;
    const cumulativeAll = sortedDates.map((date) => {
      runningTotal += dailyTotals.get(date) || 0;
      return { date, balance: runningTotal };
    });

    const month = currentDate.getMonth();
    const year = currentDate.getFullYear();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const monthStart = new Date(year, month, 1);

    let index = 0;
    let currentBalance = 0;

    while (index < cumulativeAll.length && new Date(cumulativeAll[index].date) < monthStart) {
      currentBalance = cumulativeAll[index].balance;
      index++;
    }

    const results: { date: string; balance: number }[] = [];

    for (let day = 1; day <= daysInMonth; day++) {
      const dayDate = new Date(year, month, day);
      const key = formatDateKey(dayDate);

      while (index < cumulativeAll.length && new Date(cumulativeAll[index].date) <= dayDate) {
        currentBalance = cumulativeAll[index].balance;
        index++;
      }

      results.push({ date: key, balance: currentBalance });
    }

    return results;
  }, [realTimeSignals, currentDate]);

  const dailyTradePnLData = useMemo(() => {
    const dailyTotals = new Map<string, number>();

    const account = tradingAccounts.find(acc => acc.account_name === selectedAccount);
    let initialBalance = account?.initial_balance || 0;
    if (!initialBalance && selectedAccount !== 'Tous les comptes') {
      const savedBalances = localStorage.getItem('accountBalances');
      if (savedBalances) {
        const balances = JSON.parse(savedBalances);
        initialBalance = balances[selectedAccount] || 0;
      }
    }

    personalTrades.forEach((trade) => {
      if (!trade || !trade.pnl) {
        return;
      }
      const tradeAccount = trade.account || 'Compte Principal';
      if (selectedAccount !== 'Tous les comptes' && tradeAccount !== selectedAccount) {
        return;
      }
      const tradeDate = new Date(trade.date);
      if (Number.isNaN(tradeDate.getTime())) {
        return;
      }
      const key = formatDateKey(tradeDate);
      dailyTotals.set(key, (dailyTotals.get(key) || 0) + parsePnL(trade.pnl));
    });

    const sortedDates = Array.from(dailyTotals.keys()).sort(
      (a, b) => new Date(a).getTime() - new Date(b).getTime()
    );

    let runningTotal = initialBalance;
    const cumulativeAll = sortedDates.map((date) => {
      runningTotal += dailyTotals.get(date) || 0;
      return { date, balance: runningTotal };
    });

    const month = currentDate.getMonth();
    const year = currentDate.getFullYear();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const monthStart = new Date(year, month, 1);

    let index = 0;
    let currentBalance = initialBalance;

    while (index < cumulativeAll.length && new Date(cumulativeAll[index].date) < monthStart) {
      currentBalance = cumulativeAll[index].balance;
      index++;
    }

    const results: { date: string; balance: number }[] = [];

    for (let day = 1; day <= daysInMonth; day++) {
      const dayDate = new Date(year, month, day);
      const key = formatDateKey(dayDate);

      while (index < cumulativeAll.length && new Date(cumulativeAll[index].date) <= dayDate) {
        currentBalance = cumulativeAll[index].balance;
        index++;
      }

      results.push({ date: key, balance: currentBalance });
    }

    return results;
  }, [personalTrades, selectedAccount, currentDate, tradingAccounts]);

  const isJournalChannel = selectedChannel.id === 'trading-journal' || selectedChannel.id === 'journal';

  const dailyPnLChartData = useMemo(
    () => (isJournalChannel ? dailyTradePnLData : dailySignalPnLData),
    [isJournalChannel, dailyTradePnLData, dailySignalPnLData]
  );

  // Charger TOUS les signaux pour les statistiques et le calendrier
  useEffect(() => {
    const loadAllSignalsForStats = async () => {
      try {
        console.log('📊 Chargement de TOUS les signaux pour statistiques et calendrier...');
        
        // Charger les signaux de tous les canaux individuellement
                  const channels = ['fondamentaux'];
        let allSignals: any[] = [];
        
        for (const channelId of channels) {
          try {
            console.log(`🔍 Chargement signaux pour ${channelId}...`);
            const channelSignals = await getSignals(channelId, 100); // 100 signaux par canal
            if (channelSignals && channelSignals.length > 0) {
              allSignals = [...allSignals, ...channelSignals];
              console.log(`✅ ${channelSignals.length} signaux chargés pour ${channelId}`);
            }
          } catch (error) {
            console.error(`❌ Erreur chargement signaux pour ${channelId}:`, error);
          }
        }
        
        if (allSignals.length > 0) {
          // Formater les signaux pour correspondre au type attendu
          const formattedSignals = allSignals.map(signal => ({
            id: signal.id || '',
            type: signal.type,
            symbol: signal.symbol,
            timeframe: signal.timeframe,
            entry: signal.entry?.toString() || 'N/A',
            takeProfit: signal.takeProfit?.toString() || 'N/A',
            stopLoss: signal.stopLoss?.toString() || 'N/A',
            description: signal.description || '',
            image: signal.image || signal.attachment_data,
        attachment_data: signal.attachment_data || signal.image,
        attachment_type: signal.attachment_type,
        attachment_name: signal.attachment_name,
        closure_image: signal.closure_image,
        closure_image_type: signal.closure_image_type,
        closure_image_name: signal.closure_image_name,
            timestamp: new Date(signal.timestamp || Date.now()).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
            originalTimestamp: signal.timestamp || Date.now(),
            status: signal.status || 'ACTIVE' as const,
            channel_id: signal.channel_id,
            reactions: signal.reactions || [],
            pnl: signal.pnl,
            closeMessage: signal.closeMessage,
            loss_reason: signal.loss_reason
          }));
          
          setAllSignalsForStats(formattedSignals);
          console.log(`✅ ${formattedSignals.length} signaux formatés chargés pour statistiques au total`);
          console.log('📊 Signaux par canal:', channels.map(ch => ({
            channel: ch,
            count: formattedSignals.filter(s => s.channel_id === ch).length
          })));
        } else {
          console.log('⚠️ Aucun signal trouvé pour les statistiques');
        }
      } catch (error) {
        console.error('❌ Erreur chargement signaux pour statistiques:', error);
      }
    };

    loadAllSignalsForStats();
  }, []);

  // Fonctions pour calculer les statistiques du jour et mois courant (utilisant realTimeSignals de Firebase)
  const getTodaySignalsForMonth = (): number => {
    const todaySignals = realTimeSignals.filter(signal => {
      const signalDate = new Date(signal.originalTimestamp || signal.timestamp);
      const today = new Date(currentDate);
      return signalDate.getDate() === today.getDate() && 
             signalDate.getMonth() === today.getMonth() && 
             signalDate.getFullYear() === today.getFullYear();
    });
    return todaySignals.length;
  };

  const getThisMonthSignalsForMonth = (): number => {
    const monthSignals = realTimeSignals.filter(signal => {
      const signalDate = new Date(signal.originalTimestamp || signal.timestamp);
      return signalDate.getMonth() === currentDate.getMonth() && 
             signalDate.getFullYear() === currentDate.getFullYear();
    });
    return monthSignals.length;
  };

  // Fonctions pour calculer les statistiques du mois courant (utilisant realTimeSignals de Firebase)
  const calculateTotalPnLForMonth = (): number => {
    const monthSignals = realTimeSignals.filter(signal => {
      const signalDate = new Date(signal.originalTimestamp || signal.timestamp);
      return signalDate.getMonth() === currentDate.getMonth() && 
             signalDate.getFullYear() === currentDate.getFullYear();
    });
    
    return monthSignals.reduce((total, signal) => {
      if (signal.pnl) {
        return total + parsePnL(signal.pnl);
      }
      return total;
    }, 0);
  };

  const calculateWinRateForMonth = (): number => {
    const monthSignals = realTimeSignals.filter(signal => {
      const signalDate = new Date(signal.originalTimestamp || signal.timestamp);
      return signalDate.getMonth() === currentDate.getMonth() && 
             signalDate.getFullYear() === currentDate.getFullYear();
    });
    
    if (monthSignals.length === 0) return 0;
    const wins = monthSignals.filter(s => s.status === 'WIN').length;
    return Math.round((wins / monthSignals.length) * 100);
  };

  const getWinsAndLossesForMonth = () => {
    const monthSignals = realTimeSignals.filter(signal => {
      const signalDate = new Date(signal.originalTimestamp || signal.timestamp);
      return signalDate.getMonth() === currentDate.getMonth() && 
             signalDate.getFullYear() === currentDate.getFullYear();
    });
    
    const wins = monthSignals.filter(s => s.status === 'WIN').length;
    const losses = monthSignals.filter(s => s.status === 'LOSS').length;
    return { wins, losses };
  };

  const getWinsAndLossesTradesForMonth = () => {
    const monthTrades = getTradesForMonth(currentDate);
    const wins = monthTrades.filter(t => t.status === 'WIN').length;
    const losses = monthTrades.filter(t => t.status === 'LOSS').length;
    return { wins, losses };
  };

  const getProfitFactorDataForMonth = () => {
    const monthSignals = realTimeSignals.filter(signal => {
      const signalDate = new Date(signal.originalTimestamp || signal.timestamp);
      return signalDate.getMonth() === currentDate.getMonth() && 
             signalDate.getFullYear() === currentDate.getFullYear();
    });
    
    const totalWins = monthSignals
      .filter(s => s.status === 'WIN' && s.pnl)
      .reduce((total, signal) => total + parsePnL(signal.pnl), 0);
    
    const totalLosses = monthSignals
      .filter(s => s.status === 'LOSS' && s.pnl)
      .reduce((total, signal) => total + Math.abs(parsePnL(signal.pnl)), 0);
    
    return { totalWins, totalLosses };
  };

  const getProfitFactorDataTradesForMonth = () => {
    const monthTrades = getTradesForMonth(currentDate);
    
    const totalWins = monthTrades
      .filter(t => t.status === 'WIN' && t.pnl)
      .reduce((total, trade) => total + parsePnL(trade.pnl), 0);
    
    const totalLosses = monthTrades
      .filter(t => t.status === 'LOSS' && t.pnl)
      .reduce((total, trade) => total + Math.abs(parsePnL(trade.pnl)), 0);
    
    return { totalWins, totalLosses };
  };

  const calculateBestDayPercentageForMonth = (): number => {
    const monthSignals = realTimeSignals.filter(signal => {
      const signalDate = new Date(signal.originalTimestamp || signal.timestamp);
      return signalDate.getMonth() === currentDate.getMonth() && 
             signalDate.getFullYear() === currentDate.getFullYear();
    });
    
    // Grouper par jour
    const dailyPnL: { [key: string]: number } = {};
    monthSignals.forEach(signal => {
      if (signal.pnl) {
        const signalDate = new Date(signal.originalTimestamp || signal.timestamp);
        const dayKey = `${signalDate.getDate()}/${signalDate.getMonth() + 1}`;
        dailyPnL[dayKey] = (dailyPnL[dayKey] || 0) + parsePnL(signal.pnl);
      }
    });
    
    const totalPnL = calculateTotalPnLForMonth();
    if (totalPnL === 0 || Object.keys(dailyPnL).length === 0) return 0;
    
    const bestDayPnL = Math.max(...Object.values(dailyPnL));
    return Math.round((bestDayPnL / totalPnL) * 100 * 100) / 100; // 2 décimales
  };

  const calculateBestDayPercentageTradesForMonth = (): number => {
    const monthTrades = getTradesForMonth(currentDate);
    
    // Grouper par jour
    const dailyPnL: { [key: string]: number } = {};
    monthTrades.forEach(trade => {
      if (trade.pnl) {
        const tradeDate = new Date(trade.date);
        const dayKey = `${tradeDate.getDate()}/${tradeDate.getMonth() + 1}`;
        dailyPnL[dayKey] = (dailyPnL[dayKey] || 0) + parsePnL(trade.pnl);
      }
    });
    
    const totalPnL = calculateTotalPnLTradesForMonth();
    if (totalPnL === 0 || Object.keys(dailyPnL).length === 0) return 0;
    
    const bestDayPnL = Math.max(...Object.values(dailyPnL));
    return Math.round((bestDayPnL / totalPnL) * 100 * 100) / 100; // 2 décimales
  };

  const calculateAvgWinForMonth = (): number => {
    const monthSignals = realTimeSignals.filter(signal => {
      const signalDate = new Date(signal.originalTimestamp || signal.timestamp);
      return signalDate.getMonth() === currentDate.getMonth() && 
             signalDate.getFullYear() === currentDate.getFullYear();
    });
    
    const winSignals = monthSignals.filter(s => s.status === 'WIN');
    if (winSignals.length === 0) return 0;
    const totalWinPnL = winSignals.reduce((total, signal) => {
      if (signal.pnl) {
        return total + parsePnL(signal.pnl);
      }
      return total;
    }, 0);
    return Math.round(totalWinPnL / winSignals.length);
  };

  const calculateAvgLossForMonth = (): number => {
    const monthSignals = realTimeSignals.filter(signal => {
      const signalDate = new Date(signal.originalTimestamp || signal.timestamp);
      return signalDate.getMonth() === currentDate.getMonth() && 
             signalDate.getFullYear() === currentDate.getFullYear();
    });
    
    const lossSignals = monthSignals.filter(s => s.status === 'LOSS');
    if (lossSignals.length === 0) return 0;
    const totalLossPnL = lossSignals.reduce((total, signal) => {
      if (signal.pnl) {
        return total + Math.abs(parsePnL(signal.pnl));
      }
      return total;
    }, 0);
    return Math.round(totalLossPnL / lossSignals.length);
  };

  // Fonction pour calculer le Weekly Breakdown dynamique (même pattern que Avg Win)
  const getWeeklyBreakdownForMonth = () => {
    // Utiliser EXACTEMENT la même logique que AdminInterface pour être cohérent
    const currentMonth = currentDate.getMonth();
    const currentYear = currentDate.getFullYear();

    const firstDayOfMonth = new Date(currentYear, currentMonth, 1);
    const lastDayOfMonth = new Date(currentYear, currentMonth + 1, 0);
    const daysInMonth = lastDayOfMonth.getDate();
    const firstDayWeekday = firstDayOfMonth.getDay(); // 0 = dimanche, 1 = lundi, etc.
    
    // Ajuster pour que lundi soit 0 (même logique que le calendrier)
    const adjustedFirstDay = firstDayWeekday === 0 ? 6 : firstDayWeekday - 1;
    
    // Calculer le nombre de lignes/semaines nécessaires (même logique que le calendrier)
    const totalCells = Math.ceil((adjustedFirstDay + daysInMonth) / 7);
    
    const today = new Date();

    // Créer les semaines en fonction des lignes du calendrier (MÊME LOGIQUE que AdminInterface)
    const weeks = [];

    for (let weekNum = 1; weekNum <= totalCells; weekNum++) {
      // Calculer les jours de la semaine en fonction de la ligne du calendrier
      const weekStartIndex = (weekNum - 1) * 7;
      const weekEndIndex = weekNum * 7 - 1;
      
      // Les jours de cette semaine dans le calendrier
      const weekDays: number[] = [];
      for (let i = weekStartIndex; i <= weekEndIndex; i++) {
        const dayNumber = i - adjustedFirstDay + 1;
        // Inclure seulement les jours valides du mois (entre 1 et daysInMonth)
        if (dayNumber >= 1 && dayNumber <= daysInMonth) {
          weekDays.push(dayNumber);
        }
      }
      
      if (weekDays.length === 0) {
        weeks.push({
          week: `Week ${weekNum}`,
          weekNum,
          trades: 0,
          pnl: 0,
          wins: 0,
          losses: 0,
          isCurrentWeek: false
        });
        continue;
      }

      // Filtrer les signaux pour cette semaine (même logique que AdminInterface)
      const weekSignals = realTimeSignals.filter(signal => {
        if (!signal) return false;
        
        // Utiliser le timestamp original pour déterminer la vraie date
        const signalDate = new Date(signal.originalTimestamp || signal.timestamp);
        
        // Si la date est invalide, ignorer ce signal
        if (isNaN(signalDate.getTime())) {
          return false;
        }
        
        // Vérifier si le signal est dans cette semaine (même mois et année)
        const signalDay = signalDate.getDate();
        const isInWeek = signalDate.getMonth() === currentMonth &&
               signalDate.getFullYear() === currentYear &&
               weekDays.includes(signalDay);
        
        return isInWeek;
      });

      // Compter seulement les signaux clôturés (WIN/LOSS/BE)
      const closedSignals = weekSignals.filter(s => s.status !== 'ACTIVE');
      const weekPnL = closedSignals.reduce((total, signal) => total + parsePnL(signal.pnl || '0'), 0);
      const wins = closedSignals.filter(s => s.status === 'WIN').length;
      const losses = closedSignals.filter(s => s.status === 'LOSS').length;

      // Vérifier si c'est la semaine actuelle (même logique que AdminInterface)
      const todayDay = today.getDate();
      const isCurrentWeek = today.getMonth() === currentMonth &&
                           today.getFullYear() === currentYear &&
                           weekDays.includes(todayDay);

      weeks.push({
        week: `Week ${weekNum}`,
        weekNum,
        trades: closedSignals.length, // Afficher seulement les trades clôturés
        wins,
        losses,
        pnl: Math.round(weekPnL),
        isCurrentWeek
      });
    }

    console.log(`📊 [WEEKLY] Breakdown calculé:`, weeks);
    return weeks;
  };

  // Stats synchronisées en temps réel avec l'admin (plus besoin de calculer)
  const calculateTotalPnL = (): number => stats.totalPnL;
  const calculateWinRate = (): number => stats.winRate;
  const calculateAvgWin = (): number => stats.avgWin;
  const calculateAvgLoss = (): number => stats.avgLoss;

  const getTodaySignals = () => {
    const today = new Date();
    return signals.filter(s => {
      const signalDate = new Date(s.timestamp);
      return signalDate.getDate() === today.getDate() &&
             signalDate.getMonth() === today.getMonth() &&
             signalDate.getFullYear() === today.getFullYear();
    });
  };

  const getThisMonthSignals = () => {
    const today = new Date();
    return signals.filter(s => {
      const signalDate = new Date(s.timestamp);
      return signalDate.getMonth() === today.getMonth() &&
             signalDate.getFullYear() === today.getFullYear();
    });
  };

  // États pour forcer la mise à jour des stats
  const [statsUpdateTrigger, setStatsUpdateTrigger] = useState(0);
  const [statsPeriod, setStatsPeriod] = useState<'mois' | 'jour'>('mois');

  // Forcer la mise à jour des stats quand le compte ou les trades changent
  useEffect(() => {
    console.log('🔄 Trigger stats update - Account:', selectedAccount, 'Trades:', personalTrades.length);
    setStatsUpdateTrigger(prev => prev + 1);
  }, [selectedAccount, personalTrades]);

  // Fonctions pour les statistiques des trades personnels (optimisé avec useMemo)
  const getTradesForSelectedAccount = useMemo(() => {
    // Sur TPLN model, afficher les trades du compte TPLN ou TPLN model (compatibilité)
    if (selectedChannel.id === 'tpln-model') {
      const seen = new Set<string>();
      return personalTrades.filter(trade => {
        const acc = trade.account || 'Compte Principal';
        if (acc !== 'TPLN' && acc !== 'TPLN model') return false;
        const key = `${trade.date}|${trade.symbol}|${trade.entry}|${trade.exit}|${trade.pnl}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    }
    // Si "Tous les comptes" est sélectionné, retourner tous les trades sauf TPLN (évite doublons)
    if (selectedAccount === 'Tous les comptes') {
      return personalTrades.filter(trade => (trade.account || 'Compte Principal') !== 'TPLN');
    }
    
    return personalTrades.filter(trade => 
      (trade.account || 'Compte Principal') === selectedAccount
    );
  }, [personalTrades, selectedAccount, selectedChannel.id]);

  // Calculer le solde total du compte (balance initiale + P&L des trades)
  const calculateAccountBalance = (): number => {
    const account = tradingAccounts.find(acc => acc.account_name === selectedAccount);
    let initialBalance = account?.initial_balance || 0;
    
    // Fallback vers localStorage si pas dans le compte
    if (!initialBalance) {
      const savedBalances = localStorage.getItem('accountBalances');
      if (savedBalances) {
        const balances = JSON.parse(savedBalances);
        initialBalance = balances[selectedAccount] || 0;
      }
    }
    
    const pnl = calculateTotalPnLTrades();
    return initialBalance + pnl;
  };

  // Calculer le stop-loss trailing
  const calculateTrailingStopLoss = () => {
    const account = tradingAccounts.find(acc => acc.account_name === selectedAccount);
    const currentBalance = calculateAccountBalance();
    const initialBalance = account?.initial_balance || 0;
    const initialStopLoss = account?.minimum_balance || 0;
    
    if (initialStopLoss === 0) {
      return { currentStopLoss: null, remaining: null, percentage: null, isAtRisk: false };
    }
    
    // Calculer le P&L total
    const pnl = calculateTotalPnLTrades();
    
    // Stop-loss trailing : il monte avec les gains mais ne descend jamais
    const trailingStopLoss = Math.max(initialStopLoss, initialStopLoss + Math.max(0, pnl));
    
    const remaining = currentBalance - trailingStopLoss;
    const percentage = trailingStopLoss > 0 ? ((currentBalance / trailingStopLoss) - 1) * 100 : 0;
    const isAtRisk = remaining < (currentBalance * 0.1); // Alerte si moins de 10% de marge
    
    return { 
      currentStopLoss: trailingStopLoss, 
      remaining, 
      percentage, 
      isAtRisk,
      pnl 
    };
  };

  const calculateTotalPnLTrades = (): number => {
    return getTradesForSelectedAccount.reduce((total, trade) => total + parsePnL(trade.pnl), 0);
  };

  const calculateWinRateTrades = (): number => {
    const accountTrades = getTradesForSelectedAccount;
    if (accountTrades.length === 0) return 0;
    const wins = accountTrades.filter(t => t.status === 'WIN').length;
    return Math.round((wins / accountTrades.length) * 100);
  };
  const calculateAvgWinTrades = (): number => {
    const accountTrades = getTradesForSelectedAccount;
    const winTrades = accountTrades.filter(t => t.status === 'WIN');
    if (winTrades.length === 0) return 0;
    const totalWinPnL = winTrades.reduce((total, trade) => total + parsePnL(trade.pnl), 0);
    return Math.round(totalWinPnL / winTrades.length);
  };

  const calculateAvgLossTrades = (): number => {
    const accountTrades = getTradesForSelectedAccount;
    const lossTrades = accountTrades.filter(t => t.status === 'LOSS');
    if (lossTrades.length === 0) return 0;
    const totalLossPnL = lossTrades.reduce((total, trade) => total + Math.abs(parsePnL(trade.pnl)), 0);
    return Math.round(totalLossPnL / lossTrades.length);
  };

  const getTodayTrades = () => {
    // Date du jour en local (après 00h = nouveau jour)
    const t = new Date();
    const todayStr = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
    return getTradesForSelectedAccount.filter(tr => tr.date === todayStr);
  };

  const getThisMonthTrades = () => {
    const today = new Date();
    return getTradesForSelectedAccount.filter(t => {
      const tradeDate = new Date(t.date);
      return tradeDate.getMonth() === today.getMonth() &&
             tradeDate.getFullYear() === today.getFullYear();
    });
  };

  // Fonctions pour calculer les stats du mois affiché dans le calendrier (trades personnels)
  const getTradesForMonth = (date: Date) => {
    return getTradesForSelectedAccount.filter(t => {
      const tradeDate = new Date(t.date);
      return tradeDate.getMonth() === date.getMonth() &&
             tradeDate.getFullYear() === date.getFullYear();
    });
  };

  const calculateTotalPnLTradesForMonth = (): number => {
    const monthTrades = getTradesForMonth(currentDate);
    return monthTrades.reduce((total, trade) => total + parsePnL(trade.pnl), 0);
  };

  const calculateWinRateTradesForMonth = (): number => {
    const monthTrades = getTradesForMonth(currentDate);
    if (monthTrades.length === 0) return 0;
    const wins = monthTrades.filter(t => t.status === 'WIN').length;
    return Math.round((wins / monthTrades.length) * 100);
  };

  const calculateAvgWinTradesForMonth = (): number => {
    const monthTrades = getTradesForMonth(currentDate);
    const winTrades = monthTrades.filter(t => t.status === 'WIN');
    
    if (winTrades.length === 0) return 0;
    const totalWinPnL = winTrades.reduce((total, trade) => total + parsePnL(trade.pnl), 0);
    const avgWin = Math.round(totalWinPnL / winTrades.length);
    
    return avgWin;
  };

  const calculateAvgLossTradesForMonth = (): number => {
    const monthTrades = getTradesForMonth(currentDate);
    const lossTrades = monthTrades.filter(t => t.status === 'LOSS');
    if (lossTrades.length === 0) return 0;
    const totalLossPnL = lossTrades.reduce((total, trade) => total + Math.abs(parsePnL(trade.pnl)), 0);
    return Math.round(totalLossPnL / lossTrades.length);
  };

  // Taux de réussite (win rate %) par session, mois en cours
  const getWinRateForSession = (sessions: string[]): number | null => {
    const monthTrades = getTradesForMonth(currentDate).filter(t => t.session && sessions.includes(t.session));
    if (monthTrades.length === 0) return null;
    const wins = monthTrades.filter(t => t.status === 'WIN').length;
    return Math.round((wins / monthTrades.length) * 100);
  };

  // Trades utilisés pour l’affichage des stats (mois ou jour selon statsPeriod)
  const getTradesForStatsDisplay = () => statsPeriod === 'jour' ? getTodayTrades() : getTradesForMonth(currentDate);
  const calculateTotalPnLTradesForDisplay = (): number => getTradesForStatsDisplay().reduce((total, t) => total + parsePnL(t.pnl), 0);
  const calculateWinRateTradesForDisplay = (): number => {
    const trades = getTradesForStatsDisplay();
    if (trades.length === 0) return 0;
    return Math.round((trades.filter(t => t.status === 'WIN').length / trades.length) * 100);
  };
  const getWinsAndLossesTradesForDisplay = () => {
    const trades = getTradesForStatsDisplay();
    return { wins: trades.filter(t => t.status === 'WIN').length, losses: trades.filter(t => t.status === 'LOSS').length };
  };
  const getProfitFactorDataTradesForDisplay = () => {
    const trades = getTradesForStatsDisplay();
    const totalWins = trades.filter(t => t.status === 'WIN' && t.pnl).reduce((s, t) => s + parsePnL(t.pnl), 0);
    const totalLosses = trades.filter(t => t.status === 'LOSS' && t.pnl).reduce((s, t) => s + Math.abs(parsePnL(t.pnl)), 0);
    return { totalWins, totalLosses };
  };
  const calculateAvgWinTradesForDisplay = (): number => {
    const winTrades = getTradesForStatsDisplay().filter(t => t.status === 'WIN');
    if (winTrades.length === 0) return 0;
    return Math.round(winTrades.reduce((s, t) => s + parsePnL(t.pnl), 0) / winTrades.length);
  };
  const calculateAvgLossTradesForDisplay = (): number => {
    const lossTrades = getTradesForStatsDisplay().filter(t => t.status === 'LOSS');
    if (lossTrades.length === 0) return 0;
    return Math.round(lossTrades.reduce((s, t) => s + Math.abs(parsePnL(t.pnl)), 0) / lossTrades.length);
  };
  const getWinRateForSessionDisplay = (sessions: string[]): number | null => {
    const trades = getTradesForStatsDisplay().filter(t => t.session && sessions.includes(t.session));
    if (trades.length === 0) return null;
    return Math.round((trades.filter(t => t.status === 'WIN').length / trades.length) * 100);
  };

  const MONTH_LABELS = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sept', 'Oct', 'Nov', 'Déc'];
  type MonthlyPerfRow = { monthKey: string; monthLabel: string; trades: number; pnl: number; wr: number; pf: number; maxDdPnl: number | null };
  const monthlyPerformanceData = useMemo((): MonthlyPerfRow[] => {
    const isSignals = selectedChannel.id === 'calendrier';
    const items = isSignals
      ? signals.filter(s => s.channel_id === 'calendrier' && s.status !== 'ACTIVE' && s.pnl != null)
      : getTradesForSelectedAccount;
    if (items.length === 0) return [];
    const byMonth = new Map<string, { pnl: number; wins: number; losses: number; totalWinPnL: number; totalLossPnL: number; entries: { date: string; pnl: number }[] }>();
    const getMonthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    if (isSignals) {
      (items as typeof signals).forEach((s: { timestamp: number | string; pnl?: string; status: string }) => {
        const d = new Date(s.timestamp);
        if (Number.isNaN(d.getTime())) return;
        const key = getMonthKey(d);
        const pnl = parsePnL(s.pnl || '0');
        if (!byMonth.has(key)) byMonth.set(key, { pnl: 0, wins: 0, losses: 0, totalWinPnL: 0, totalLossPnL: 0, entries: [] });
        const row = byMonth.get(key)!;
        row.pnl += pnl;
        row.entries.push({ date: d.toISOString().slice(0, 10), pnl });
        if (s.status === 'WIN') { row.wins++; row.totalWinPnL += pnl; } else if (s.status === 'LOSS') { row.losses++; row.totalLossPnL += Math.abs(pnl); }
      });
    } else {
      (items as { date: string; pnl?: string; status: string }[]).forEach(t => {
        const key = t.date.slice(0, 7);
        const pnl = parsePnL(t.pnl || '0');
        if (!byMonth.has(key)) byMonth.set(key, { pnl: 0, wins: 0, losses: 0, totalWinPnL: 0, totalLossPnL: 0, entries: [] });
        const row = byMonth.get(key)!;
        row.pnl += pnl;
        row.entries.push({ date: t.date, pnl });
        if (t.status === 'WIN') { row.wins++; row.totalWinPnL += pnl; } else if (t.status === 'LOSS') { row.losses++; row.totalLossPnL += Math.abs(pnl); }
      });
    }
    const monthKeys = Array.from(byMonth.keys()).sort();
    let startBalance = 0;
    if (!isSignals && monthKeys.length > 0) {
      const acc = tradingAccounts.find(a => a.account_name === selectedAccount);
      startBalance = acc?.initial_balance ?? 0;
      if (selectedAccount === 'Tous les comptes') {
        startBalance = tradingAccounts.filter(a => a.account_name !== 'TPLN').reduce((s, a) => s + (a.initial_balance || 0), 0);
      }
    }
    const rows: MonthlyPerfRow[] = monthKeys.map(key => {
      const r = byMonth.get(key)!;
      const total = r.wins + r.losses;
      const wr = total > 0 ? Math.round((r.wins / total) * 100) : 0;
      const pf = r.totalLossPnL > 0 ? r.totalWinPnL / r.totalLossPnL : (r.totalWinPnL > 0 ? Infinity : 0);
      const [y, m] = key.split('-').map(Number);
      const monthLabel = `${MONTH_LABELS[m - 1]} ${y}`;
      let maxDdPnl: number | null = null;
      if (!isSignals && startBalance !== undefined && r.entries.length > 0) {
        r.entries.sort((a, b) => a.date.localeCompare(b.date));
        let peak = startBalance;
        let running = startBalance;
        let maxDd = 0;
        r.entries.forEach(e => {
          running += e.pnl;
          peak = Math.max(peak, running);
          if (peak > running) maxDd = Math.max(maxDd, peak - running);
        });
        if (maxDd > 0) maxDdPnl = -maxDd;
      }
      if (!isSignals) {
        const monthPrefix = key + '-';
        const sessionDds = Object.keys(finSessionCache)
          .filter(k => k.startsWith(monthPrefix))
          .map(k => (finSessionCache[k] as FinSessionData)?.maxDrawdown)
          .filter((v): v is number => v != null && !Number.isNaN(v) && v < 0);
        if (sessionDds.length > 0) {
          const worstSessionDd = Math.min(...sessionDds);
          maxDdPnl = maxDdPnl != null ? Math.min(maxDdPnl, worstSessionDd) : worstSessionDd;
        }
      }
      startBalance += r.pnl;
      return { monthKey: key, monthLabel, trades: total, pnl: r.pnl, wr, pf, maxDdPnl };
    });
    return rows.reverse();
  }, [selectedChannel.id, selectedAccount, personalTrades, signals, tradingAccounts, finSessionCache]);

  // Fonctions pour analyser les pertes par raison
  const getLossAnalysis = () => {
    // Utiliser la même logique que le calendrier
    const accountTrades = getTradesForSelectedAccount;
    
    // Filtrer par mois sélectionné (utiliser currentDate du calendrier)
    const selectedMonth = currentDate.getMonth();
    const selectedYear = currentDate.getFullYear();
    
    const monthlyTrades = accountTrades.filter(trade => {
      const tradeDate = new Date(trade.date);
      // Vérifier que la date est valide
      if (isNaN(tradeDate.getTime())) {
        console.warn('⚠️ Date invalide pour trade:', trade.date, trade);
        return false;
      }
      const matchesMonth = tradeDate.getMonth() === selectedMonth && 
             tradeDate.getFullYear() === selectedYear;
      return matchesMonth;
    });
    
    console.log('🔍 [LOSS ANALYSIS] Filtrage:', {
      selectedMonth: selectedMonth + 1,
      selectedYear,
      totalAccountTrades: accountTrades.length,
      monthlyTrades: monthlyTrades.length,
      tradesDates: accountTrades.map(t => ({ date: t.date, parsed: new Date(t.date).toISOString() }))
    });
    
    const lossTrades = monthlyTrades.filter(t => t.status === 'LOSS');
    
    const lossByReason: { [key: string]: { count: number, totalPnl: number, trades: any[] } } = {};
    
    lossTrades.forEach(trade => {
      // Gérer les multiples raisons (lossReasons) ou la raison unique (lossReason)
      const reasons = trade.lossReasons && trade.lossReasons.length > 0 
        ? trade.lossReasons 
        : (trade.lossReason ? [trade.lossReason] : ['non_specifiee']);
      
      reasons.forEach(reason => {
        if (!lossByReason[reason]) {
          lossByReason[reason] = { count: 0, totalPnl: 0, trades: [] };
        }
        lossByReason[reason].count++;
        lossByReason[reason].totalPnl += parsePnL(trade.pnl);
        lossByReason[reason].trades.push(trade);
      });
    });
    
    const sortedReasons = Object.entries(lossByReason)
      .filter(([reason]) => reason !== 'non_specifiee')
      .map(([reason, data]) => ({
        reason,
        count: data.count,
        totalPnl: data.totalPnl,
        avgPnl: Math.round(data.totalPnl / data.count),
        percentage: Math.round((data.count / lossTrades.length) * 100)
      }))
      .sort((a, b) => b.count - a.count);
    
    return {
      totalLosses: lossTrades.length,
      totalLossPnl: lossTrades.reduce((total, trade) => total + parsePnL(trade.pnl), 0),
      reasons: sortedReasons
    };
  };

  // Met à jour l'analyse des pertes quand personalTrades, selectedAccount ou currentDate change
  useEffect(() => {
    console.log('🔄 [LOSS ANALYSIS] useEffect déclenché - Date:', currentDate.toLocaleDateString(), 'Compte:', selectedAccount);
    const analysis = getLossAnalysis();
    console.log('🔄 [LOSS ANALYSIS] Résultat:', analysis);
    setLossAnalysisState(analysis);
    setRefreshKey(prev => prev + 1);
  }, [personalTrades, selectedAccount, currentDate]);

  // Force le re-render du calendrier quand personalTrades change
  useEffect(() => {
    setStatsUpdateTrigger(prev => prev + 1);
    setCalendarRefreshKey(prev => prev + 1);
  }, [personalTrades.length]);

  // Fonction pour analyser les pertes par raison pour les signaux
  const getLossAnalysisForSignals = () => {
    const monthSignals = realTimeSignals.filter(signal => {
      const signalDate = new Date(signal.originalTimestamp || signal.timestamp);
      return signalDate.getMonth() === currentDate.getMonth() && 
             signalDate.getFullYear() === currentDate.getFullYear();
    });
    
    const lossSignals = monthSignals.filter(s => s.status === 'LOSS');
    
    console.log('🔍 [LOSS ANALYSIS] Signaux LOSS ce mois:', lossSignals.length);
    console.log('🔍 [LOSS ANALYSIS] Signaux avec loss_reason:', lossSignals.filter(s => (s as any).loss_reason).map(s => ({ id: s.id, loss_reason: (s as any).loss_reason })));
    
    const lossByReason: { [key: string]: { count: number, totalPnl: number, signals: any[] } } = {};
    
    lossSignals.forEach(signal => {
      const rawReason = (signal as any).loss_reason;
      console.log('🔍 [LOSS ANALYSIS] Signal loss_reason brut:', { id: signal.id, rawReason, type: typeof rawReason });
      const reason = rawReason || 'non_specifiee';
      if (!lossByReason[reason]) {
        lossByReason[reason] = { count: 0, totalPnl: 0, signals: [] };
      }
      lossByReason[reason].count++;
      if (signal.pnl) {
        lossByReason[reason].totalPnl += Math.abs(parsePnL(signal.pnl));
      }
      lossByReason[reason].signals.push(signal);
    });
    
    const sortedReasons = Object.entries(lossByReason)
      .filter(([reason]) => reason !== 'non_specifiee')
      .map(([reason, data]) => ({
        reason,
        count: data.count,
        totalPnl: data.totalPnl,
        avgPnl: Math.round(data.totalPnl / data.count),
        percentage: Math.round((data.count / lossSignals.length) * 100)
      }))
      .sort((a, b) => b.count - a.count);
    
    const analysis = {
      totalLosses: lossSignals.length,
      totalLossPnl: lossSignals.reduce((total, signal) => {
        if (signal.pnl) {
          return total + Math.abs(parsePnL(signal.pnl));
        }
        return total;
      }, 0),
      reasons: sortedReasons
    };
    
    console.log('🔍 [LOSS ANALYSIS] Analyse complète:', analysis);
    
    return analysis;
  };

  // Met à jour l'analyse des pertes pour les signaux
  useEffect(() => {
    console.log('🔍 [LOSS ANALYSIS] useEffect déclenché - selectedChannel.id:', selectedChannel.id);
    if (selectedChannel.id === 'calendrier') {
      const analysis = getLossAnalysisForSignals();
      console.log('🔍 [LOSS ANALYSIS] Analyse mise à jour:', analysis);
      setLossAnalysisStateForSignals(analysis);
    }
  }, [realTimeSignals, currentDate, selectedChannel.id]);

  // Fonction pour obtenir le label d'une raison (utilise les raisons personnalisées)
  const getCustomLossReasonLabel = (reasonValue: string): string => {
    const reason = customLossReasons.find(r => r.value === reasonValue);
    if (reason) {
      return `${reason.emoji} ${reason.label}`;
    }
    // Fallback sur les raisons par défaut
    return getLossReasonLabel(reasonValue);
  };

  const getTodayTradesForMonth = () => {
    const today = new Date();
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const monthTrades = getTradesForMonth(currentDate);
    if (currentDate.getMonth() === today.getMonth() && currentDate.getFullYear() === today.getFullYear()) {
      return monthTrades.filter(t => t.date === todayStr);
    }
    return [];
  };

  const getThisMonthTradesForMonth = () => {
    return getTradesForMonth(currentDate);
  };

  const getWeeklyBreakdownTradesForMonth = () => {
    // Utiliser EXACTEMENT la même logique que AdminInterface pour être cohérent
    const currentMonth = currentDate.getMonth();
    const currentYear = currentDate.getFullYear();
    
    const firstDayOfMonth = new Date(currentYear, currentMonth, 1);
    const lastDayOfMonth = new Date(currentYear, currentMonth + 1, 0);
    const daysInMonth = lastDayOfMonth.getDate();
    const firstDayWeekday = firstDayOfMonth.getDay(); // 0 = dimanche, 1 = lundi, etc.
    
    // Ajuster pour que lundi soit 0 (même logique que le calendrier)
    const adjustedFirstDay = firstDayWeekday === 0 ? 6 : firstDayWeekday - 1;
    
    // Calculer le nombre de lignes/semaines nécessaires (même logique que le calendrier)
    const totalCells = Math.ceil((adjustedFirstDay + daysInMonth) / 7);
    
    // Créer les semaines en fonction des lignes du calendrier (MÊME LOGIQUE que AdminInterface)
    const weeks = [];
    for (let weekNum = 1; weekNum <= totalCells; weekNum++) {
      // Calculer les jours de la semaine en fonction de la ligne du calendrier
      // Chaque ligne commence à l'index (weekNum - 1) * 7 dans le tableau totalCells
      const weekStartIndex = (weekNum - 1) * 7;
      const weekEndIndex = weekNum * 7 - 1;
      
      // Les jours de cette semaine dans le calendrier
      const weekDays: number[] = [];
      for (let i = weekStartIndex; i <= weekEndIndex; i++) {
        const dayNumber = i - adjustedFirstDay + 1;
        // Inclure seulement les jours valides du mois (entre 1 et daysInMonth)
        if (dayNumber >= 1 && dayNumber <= daysInMonth) {
          weekDays.push(dayNumber);
        }
      }
      
      if (weekDays.length === 0) {
        weeks.push({
          week: `Week ${weekNum}`,
          weekNum: weekNum,
          trades: 0,
          pnl: 0,
          wins: 0,
          losses: 0,
          isCurrentWeek: false
        });
        continue;
      }
      
      // Construire les dates YYYY-MM-DD de la semaine (comme le calendrier)
      const weekDateStrs = new Set<string>();
      weekDays.forEach(dayNum => {
        weekDateStrs.add(`${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`);
      });
      
      // Utiliser getTradesForSelectedAccount comme le calendrier
      const weekTrades = getTradesForSelectedAccount.filter(t => {
        if (!t || !t.date) return false;
        return weekDateStrs.has(t.date);
      });
      
      const weekPnL = weekTrades.reduce((total, trade) => total + parsePnL(trade.pnl), 0);
      const wins = weekTrades.filter(t => t.status === 'WIN').length;
      const losses = weekTrades.filter(t => t.status === 'LOSS').length;
      
      // Vérifier si c'est la semaine actuelle (même logique que AdminInterface)
      const today = new Date();
      const todayDay = today.getDate();
      const isCurrentWeek = today.getMonth() === currentMonth &&
                           today.getFullYear() === currentYear &&
                           weekDays.includes(todayDay);
      
      weeks.push({
        week: `Week ${weekNum}`,
        weekNum: weekNum,
        trades: weekTrades.length,
        pnl: weekPnL,
        wins,
        losses,
        isCurrentWeek
      });
    }
    
    return weeks;
  };

  const calculateRiskReward = (entry: string, takeProfit: string, stopLoss: string): string => {
    const entryNum = parseFloat(entry);
    const tpNum = parseFloat(takeProfit);
    const slNum = parseFloat(stopLoss);
    
    if (isNaN(entryNum) || isNaN(tpNum) || isNaN(slNum)) return 'N/A';
    
    const risk = Math.abs(entryNum - slNum);
    const reward = Math.abs(tpNum - entryNum);
    
    if (risk === 0) return 'N/A';
    
    return (reward / risk).toFixed(2);
  };

  const getWeeklyBreakdown = () => {
    const today = new Date();
    const currentMonth = today.getMonth();
    const currentYear = today.getFullYear();
    
    // Créer 5 semaines du mois en cours
    const weeks = [];
    for (let weekNum = 1; weekNum <= 5; weekNum++) {
      const weekStart = new Date(currentYear, currentMonth, (weekNum - 1) * 7 + 1);
      const weekEnd = new Date(currentYear, currentMonth, weekNum * 7);
      
      const weekSignals = signals.filter(s => {
        const signalDate = new Date(s.timestamp);
        return signalDate >= weekStart && 
               signalDate <= weekEnd &&
               signalDate.getMonth() === currentMonth &&
               signalDate.getFullYear() === currentYear;
      });
      
      const closedSignals = weekSignals.filter(s => s.status !== 'ACTIVE');
      const weekPnL = closedSignals.reduce((total, signal) => total + parsePnL(signal.pnl || '0'), 0);
      const wins = closedSignals.filter(s => s.status === 'WIN').length;
      const losses = closedSignals.filter(s => s.status === 'LOSS').length;
      
      // Vérifier si c'est la semaine actuelle
      const todayWeek = Math.ceil(today.getDate() / 7);
      const isCurrentWeek = weekNum === todayWeek;
      
      weeks.push({
        week: `Week ${weekNum}`,
        trades: weekSignals.length,
        pnl: weekPnL,
        wins,
        losses,
        isCurrentWeek
      });
    }
    
    return weeks;
  };

  const getWeeklyBreakdownTrades = () => {
    const today = new Date();
    const currentMonth = today.getMonth();
    const currentYear = today.getFullYear();
    
    const firstDayOfMonth = new Date(currentYear, currentMonth, 1);
    const lastDayOfMonth = new Date(currentYear, currentMonth + 1, 0);
    const firstDayWeekday = firstDayOfMonth.getDay(); // 0 = dimanche, 1 = lundi, etc.
    
    // Ajuster pour que lundi soit 0
    const adjustedFirstDay = firstDayWeekday === 0 ? 6 : firstDayWeekday - 1;
    
    // Calculer le nombre de semaines nécessaires pour ce mois
    const totalCells = Math.ceil((adjustedFirstDay + lastDayOfMonth.getDate()) / 7);
    
    // Créer les semaines nécessaires pour ce mois
    const weeks = [];
    for (let weekNum = 1; weekNum <= totalCells; weekNum++) {
      // Calculer les jours de la semaine
      const weekStartDay = (weekNum - 1) * 7 - adjustedFirstDay + 1;
      const weekEndDay = Math.min(weekNum * 7 - adjustedFirstDay, lastDayOfMonth.getDate());
      
      const weekStart = new Date(currentYear, currentMonth, weekStartDay);
      const weekEnd = new Date(currentYear, currentMonth, weekEndDay);
      
      const weekTrades = personalTrades.filter(t => {
        const tradeDate = new Date(t.date);
        return tradeDate >= weekStart && 
               tradeDate <= weekEnd &&
               tradeDate.getMonth() === currentMonth &&
               tradeDate.getFullYear() === currentYear;
      });
      
      const weekPnL = weekTrades.reduce((total, trade) => total + parsePnL(trade.pnl), 0);
      const wins = weekTrades.filter(t => t.status === 'WIN').length;
      const losses = weekTrades.filter(t => t.status === 'LOSS').length;
      
      // Vérifier si c'est la semaine actuelle
      const todayWeek = Math.ceil(today.getDate() / 7);
      const isCurrentWeek = weekNum === todayWeek;
      
      weeks.push({
        week: `Week ${weekNum}`,
        weekNum: weekNum,
        trades: weekTrades.length,
        pnl: weekPnL,
        wins,
        losses,
        isCurrentWeek
      });
    }
    
    return weeks;
  };

  // Fonction pour formater les messages de signal
  const formatSignalMessage = (text: string) => {
    // Détecter si c'est un signal (contient SIGNAL_ID ou format de signal)
    const signalIdMatch = text.match(/\[SIGNAL_ID[:\s]+([^\]]+)\]/);
    if (!signalIdMatch) return null;

    // Parser les informations du signal
    const lines = text.split('\n');
    let signalType = '';
    let symbol = '';
    let entry = '';
    let tp = '';
    let sl = '';
    let timeframe = '';
    let rr = '';
    let status = '';
    let pnl = '';
    let closeMessage = '';

    lines.forEach(line => {
      if (line.includes('🚀') || line.includes('**')) {
        const match = line.match(/\*\*([A-Z]+)\s+([A-Z0-9]+)\**/);
        if (match) {
          signalType = match[1];
          symbol = match[2];
        }
      }
      if (line.includes('Entry:')) {
        entry = line.split('Entry:')[1]?.split('TP:')[0]?.trim() || '';
      }
      if (line.includes('TP:')) {
        tp = line.split('TP:')[1]?.split('SL:')[0]?.trim() || '';
        if (line.includes('SL:')) sl = line.split('SL:')[1]?.trim() || '';
      }
      if (line.includes('SL:') && !line.includes('TP:')) {
        sl = line.split('SL:')[1]?.trim() || '';
      }
      if (line.includes('⏰')) {
        timeframe = line.split('⏰')[1]?.trim() || '';
      }
      if (line.includes('R:R')) {
        rr = line.split('R:R')[1]?.trim() || '';
      }
      if (line.includes('SIGNAL FERMÉ') || line.includes('fermé Résultat:')) {
        status = 'CLOSED';
      }
      if (line.includes('GAGNANT')) {
        status = 'WIN';
      }
      if (line.includes('PERDANT')) {
        status = 'LOSS';
      }
      if (line.includes('P&L:')) {
        pnl = line.split('P&L:')[1]?.trim() || '';
      }
      if (line.includes(' R:') && line.includes('fermée')) {
        pnl = line.split(' R:')[1]?.trim() || '';
      }
      if (line.includes('fermé Résultat:') && !closeMessage) {
        closeMessage = line;
      }
    });

    return {
      signalId: signalIdMatch[1],
      type: signalType,
      symbol,
      entry,
      tp,
      sl,
      timeframe,
      rr,
      status,
      pnl,
      closeMessage
    };
  };

  // Fonction pour ajouter une réaction flamme à un message (côté utilisateur)
  const handleAddReaction = async (messageId: string) => {
    try {
      console.log('🔥 handleAddReaction called:', { messageId });
      
      // Vérifier que messageId est valide
      if (!messageId) {
        console.error('❌ messageId invalide:', messageId);
        return;
      }
      
      const currentUser = user?.email || 'Anonymous';
      console.log('👤 Utilisateur actuel:', currentUser);
      
      // Mettre à jour localement d'abord
      setMessageReactions(prev => {
        if (!prev || typeof prev !== 'object') {
          console.error('❌ messageReactions n\'est pas un objet:', prev);
          return prev;
        }
        
        const current = prev[messageId] || { fire: 0, users: [] };
        const userIndex = Array.isArray(current.users) ? current.users.indexOf(currentUser) : -1;
        
        if (userIndex === -1) {
          // Ajouter la réaction
          console.log('➕ Ajouter réaction pour:', messageId);
          return {
            ...prev,
            [messageId]: {
              fire: (current.fire || 0) + 1,
              users: [...(current.users || []), currentUser]
            }
          };
        } else {
          // Retirer la réaction
          console.log('➖ Retirer réaction pour:', messageId);
          return {
            ...prev,
            [messageId]: {
              fire: Math.max(0, (current.fire || 0) - 1),
              users: (current.users || []).filter((_, index) => index !== userIndex)
            }
          };
        }
      });
      
      // Sauvegarder dans Firebase
      const current = messageReactions[messageId] || { fire: 0, users: [] };
      const userIndex = Array.isArray(current.users) ? current.users.indexOf(currentUser) : -1;
      
      let newReactions;
      if (userIndex === -1) {
        newReactions = {
          fire: (current.fire || 0) + 1,
          users: [...(current.users || []), currentUser]
        };
      } else {
        newReactions = {
          fire: Math.max(0, (current.fire || 0) - 1),
          users: (current.users || []).filter((_, index) => index !== userIndex)
        };
      }
      
      console.log('💾 Sauvegarde Firebase:', { messageId, newReactions, currentUser });
      await updateMessageReactions(messageId, newReactions);
      console.log('✅ Réaction message synchronisée:', messageId, newReactions, 'par utilisateur:', currentUser);
      
    } catch (error) {
      console.error('❌ Erreur réaction message:', error);
              console.error('Erreur lors de l\'ajout de la réaction');
    }
  };

  // Fonction handleReaction supprimée - les réactions sont désactivées côté utilisateur

  const scrollToTop = () => {
    // Pour les salons de chat, scroller dans le conteneur de messages
          if (messagesContainerRef.current && ['fondamentaux', 'general-chat-2', 'general-chat-3', 'general-chat-4', 'profit-loss', 'video', 'livestream-premium'].includes(selectedChannel.id)) {
      messagesContainerRef.current.scrollTop = 0;
    } else {
      // Pour les autres vues, scroller la page
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  // État pour éviter les scrolls multiples
  const [isScrolling, setIsScrolling] = useState(false);

  const scrollToBottom = () => {
    // Éviter les scrolls multiples
    if (isScrolling) {
      console.log('⏸️ Scroll déjà en cours, ignoré');
      return;
    }
    
    setIsScrolling(true);
    
    // Scroller vers le bas pour voir les messages les plus récents
    console.log('🔄 Scrolling to bottom user...', {
      hasRef: !!messagesContainerRef.current,
      channelId: selectedChannel.id
    });
    
    // Méthode 1: Avec la référence
    if (messagesContainerRef.current) {
      messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
    }
    
    // Méthode 2: Avec sélecteur CSS comme backup
    const scrollContainer = document.querySelector('.overflow-y-auto.overflow-x-hidden.p-4.space-y-4.pb-32');
    if (scrollContainer) {
      scrollContainer.scrollTop = scrollContainer.scrollHeight;
      console.log('✅ Scroll with CSS selector worked');
    }
    
    // Méthode 3: Forcer avec tous les conteneurs possibles
    const allContainers = document.querySelectorAll('[class*="overflow-y-auto"]');
    allContainers.forEach((container, index) => {
      container.scrollTop = container.scrollHeight;
      console.log(`📜 Scrolled container ${index}`);
    });
    
    // Réinitialiser le flag après un délai
    setTimeout(() => {
      setIsScrolling(false);
      console.log('✅ Scroll to bottom user completed');
    }, 300);
  };
  const handleLogout = async () => {
    console.log('🚪 Déconnexion utilisateur en cours...');
    
    try {
      // SOLUTION RADICALE: Supprimer TOUS les tokens FCM
      try {
        console.log('🔔 🔴 SUPPRESSION COMPLÈTE DE TOUS LES TOKENS FCM...');
        const { getMessaging, deleteToken } = await import('firebase/messaging');
        const { ref, remove, get } = await import('firebase/database');
        const { database } = await import('../../utils/firebase-setup');
        
        // 0. DÉSACTIVER DÉFINITIVEMENT LES NOTIFICATIONS POUR CET UTILISATEUR
        localStorage.setItem('notificationsDisabled', 'true');
        console.log('🔴 FLAG notificationsDisabled activé - empêche réinitialisation automatique');
        
        // 1. Supprimer le token du localStorage
        const storedToken = localStorage.getItem('fcmToken');
        if (storedToken) {
          console.log('🗑️ Token FCM trouvé dans localStorage:', storedToken.substring(0, 20) + '...');
          localStorage.removeItem('fcmToken');
          console.log('✅ Token FCM supprimé de localStorage');
        }
        
        // 2. Récupérer et supprimer le token FCM actuel du navigateur
        try {
          const messaging = getMessaging();
          const currentToken = await (messaging as any).getToken();
          
          if (currentToken) {
            console.log('🗑️ Token FCM actuel du navigateur:', currentToken.substring(0, 20) + '...');
            
            // Supprimer de Firebase Database
            const tokenKey = currentToken.replace(/[.#$[\]]/g, '_');
            const tokenRef = ref(database, `fcm_tokens/${tokenKey}`);
            await remove(tokenRef);
            console.log('✅ Token supprimé de Firebase Database');
            
            // Supprimer du navigateur
            await deleteToken(messaging);
            console.log('✅ Token supprimé du navigateur');
          }
        } catch (error) {
          console.log('⚠️ Erreur récupération token actuel (normal si déjà supprimé):', error.message);
        }
        
        // 3. SUPPRIMER TOUS LES TOKENS DE FIREBASE DATABASE (approche radicale)
        try {
          console.log('🔔 🔴 SUPPRESSION DE TOUS LES TOKENS DANS FIREBASE...');
          const fcmTokensRef = ref(database, 'fcm_tokens');
          const snapshot = await get(fcmTokensRef);
          
          if (snapshot.exists()) {
            const tokensData = snapshot.val();
            console.log('📊 Nombre total de tokens trouvés:', Object.keys(tokensData).length);
            
            // Supprimer TOUS les tokens (solution radicale pour mobile)
            for (const tokenKey of Object.keys(tokensData)) {
              console.log('🗑️ Suppression token:', tokenKey.substring(0, 20) + '...');
              await remove(ref(database, `fcm_tokens/${tokenKey}`));
            }
            console.log('✅ ✅ ✅ TOUS LES TOKENS SUPPRIMÉS DE FIREBASE');
          } else {
            console.log('⚠️ Aucun token trouvé dans Firebase Database');
          }
        } catch (error) {
          console.error('❌ Erreur suppression totale des tokens:', error);
        }
        
        // 4. Désinscrire TOUS les service workers
        try {
          if ('serviceWorker' in navigator) {
            const registrations = await navigator.serviceWorker.getRegistrations();
            console.log('📊 Nombre de service workers trouvés:', registrations.length);
            
            for (const registration of registrations) {
              console.log('🗑️ Désinscription service worker:', registration.scope);
              await registration.unregister();
            }
            console.log('✅ Tous les service workers désinscrits');
          }
        } catch (error) {
          console.error('❌ Erreur désinscription service workers:', error);
        }
        
        console.log('✅ ✅ ✅ NETTOYAGE COMPLET DES NOTIFICATIONS TERMINÉ');
        
      } catch (error) {
        console.error('❌ Erreur suppression notifications:', error);
      }
      
      // Déconnexion Supabase
      const { error } = await supabase.auth.signOut();
      if (error) {
        console.error('❌ Erreur déconnexion Supabase:', error);
      } else {
        console.log('✅ Déconnexion Supabase réussie');
      }
      
      // Nettoyage complet du localStorage (sauf les photos de profil)
      const keysToRemove = [
        'signals', 'chat_messages', 'trading_stats', 'user_session',
        'userUsername', 'adminUsername', 'messageReactions', 'lastReadTimes',
        'userProfiles', 'supabaseProfile'
      ];
      
      keysToRemove.forEach(key => {
        localStorage.removeItem(key);
        console.log(`🧹 Supprimé: ${key}`);
      });
      
      // Nettoyer les clés localStorage spécifiques à l'utilisateur actuel
      if (user) {
        const userSpecificKey = `userUsername_${user.id}`;
        localStorage.removeItem(userSpecificKey);
        console.log(`🧹 Supprimé clé utilisateur spécifique: ${userSpecificKey}`);
      }
      
      console.log('🧹 Nettoyage localStorage terminé');
      
      // Forcer un rechargement complet de la page (hard reload)
      console.log('🔄 Rechargement complet de la page...');
      window.location.replace('/');
      setTimeout(() => {
        window.location.reload();
      }, 100);
    } catch (error) {
      console.error('❌ Erreur lors de la déconnexion:', error);
      // En cas d'erreur, forcer quand même le rechargement
      window.location.replace('/');
      setTimeout(() => {
        window.location.reload();
      }, 100);
    }
  };

  const handleProfileImageChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    console.log('📁 USER File selected:', file ? file.name : 'NO FILE');
    if (file && file.type.startsWith('image/')) {
      console.log('🖼️ USER Processing image...');
      const reader = new FileReader();
      reader.onload = async (e) => {
        const base64Image = e.target?.result as string;
        console.log('💾 USER Syncing to localStorage AND Supabase...');
        
        // Mettre à jour l'état immédiatement
        setProfileImage(base64Image);
        
        // Synchroniser avec localStorage et Supabase
        const result = await syncProfileImage('user', base64Image);
        if (result.success) {
          console.log('✅ USER Profile image synchronized across all devices!');
        } else {
          console.error('❌ USER Sync failed:', result.error);
        }
        
        // Aussi sauvegarder dans le profil utilisateur
        await updateUserProfile(currentUsername || undefined, base64Image, 'user');
        console.log('✅ Avatar sauvegardé dans le profil utilisateur');
      };
      reader.readAsDataURL(file);
    }
  };

  const handleStartStream = () => {
    if (!streamTitle.trim()) {
      console.warn('Veuillez entrer un titre pour votre stream');
      return;
    }
    setIsLiveStreaming(true);
    setViewerCount(Math.floor(Math.random() * 50) + 10); // Simuler des viewers
  };

  const handleStopStream = () => {
    setIsLiveStreaming(false);
    setViewerCount(0);
  };

  const handleShareScreen = () => {
    if (navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) {
      navigator.mediaDevices.getDisplayMedia({ video: true })
        .then(stream => {
          console.log('Stream obtenu:', stream);
          
          // Créer un élément vidéo simple
          const video = document.createElement('video');
          video.className = 'w-full h-full object-contain';
          video.autoplay = true;
          video.muted = true;
          video.playsInline = true;
          video.srcObject = stream;
          
          // Trouver spécifiquement les conteneurs de 
          const Containers = document.querySelectorAll('.bg-gray-900 .bg-black.flex.items-center.justify-center');
          console.log('Conteneurs  trouvés:', Containers.length);
          
          if (Containers.length === 0) {
            // Fallback: chercher tous les conteneurs noirs
            const allContainers = document.querySelectorAll('.bg-black.flex.items-center.justify-center');
            console.log('Tous les conteneurs trouvés:', allContainers.length);
            
            allContainers.forEach((container, index) => {
              console.log(`Remplacer conteneur ${index}`);
              container.innerHTML = '';
              const videoClone = video.cloneNode(true) as HTMLVideoElement;
              container.appendChild(videoClone);
              
              // Lancer la lecture pour chaque clone
              videoClone.play().then(() => {
                console.log(`Vidéo ${index} en cours de lecture`);
              }).catch(err => {
                console.error(`Erreur lecture vidéo ${index}:`, err);
              });
            });
          } else {
            // Utiliser les conteneurs de  spécifiques
            Containers.forEach((container, index) => {
              console.log(`Remplacer conteneur  ${index}`);
              container.innerHTML = '';
              const videoClone = video.cloneNode(true) as HTMLVideoElement;
              container.appendChild(videoClone);
              
              // Lancer la lecture pour chaque clone
              videoClone.play().then(() => {
                console.log(`Vidéo  ${index} en cours de lecture`);
              }).catch(err => {
                console.error(`Erreur lecture vidéo  ${index}:`, err);
              });
            });
          }
          
          // Mettre à jour l'état
          setIsLiveStreaming(true);
          setViewerCount(15);
        })
        .catch(err => {
          console.error('Erreur partage d\'écran:', err);
          console.error('Erreur lors du partage d\'écran:', err.message);
        });
    } else {
      console.error('Partage d\'écran non supporté sur ce navigateur');
    }
  };

  // Fonction handleSignalStatus supprimée - seul admin peut changer le statut des signaux

  // Scroll automatique vers le bas quand de nouveaux messages arrivent ou quand on change de canal
  useEffect(() => {
    if (['calendrier', 'trading-journal', 'tpln-model', 'check-trade', 'indicateur'].includes(selectedChannel.id)) return;
    const el = messagesContainerRef.current;
    if (!el) return;
    // Scroll immédiat + après rendu
    el.scrollTop = el.scrollHeight;
    const t1 = setTimeout(() => { el.scrollTop = el.scrollHeight; }, 150);
    const t2 = setTimeout(() => { el.scrollTop = el.scrollHeight; }, 400);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [messages, selectedChannel.id]);

  // Fonction supprimée - seul admin peut créer des signaux

  // Helpers stats fin de session (Supabase + cache, par compte)
  const getDateKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const getEffectiveAccountForFinSession = () => (selectedChannel.id === 'tpln-model' ? 'TPLN' : (selectedAccount || 'Compte Principal'));
  const getFinSessionForDate = (d: Date, account?: string): FinSessionData | null => {
    const acc = account ?? getEffectiveAccountForFinSession();
    const key = getFinSessionCacheKey(getDateKey(d), acc);
    return finSessionCache[key] ?? null;
  };
  const saveFinSessionForDate = async (d: Date, data: FinSessionData) => {
    const dateStr = getDateKey(d);
    const acc = data.account || 'Compte Principal';
    const result = await upsertFinSessionStatToSupabase(dateStr, { ...data, account: acc });
    if (result.ok) setFinSessionCache(prev => ({ ...prev, [getFinSessionCacheKey(dateStr, acc)]: { ...data, account: acc } }));
    return result;
  };
  /** Note moyenne 1-5 à partir des 4 stats psy (pour affichage calendrier). */
  const getNoteMoyenneForDate = (d: Date): number | null => {
    const fs = getFinSessionForDate(d);
    if (!fs || !fs.respectPlan || !fs.qualiteDecisions || !fs.gestionErreur || fs.pression == null) return null;
    const r = fs.respectPlan === 'Oui' ? 5 : fs.respectPlan === 'Partiel' ? 3 : 1;
    const q = fs.qualiteDecisions === 'Lecture' ? 5 : fs.qualiteDecisions === 'Mixte' ? 3 : 1;
    const g = fs.gestionErreur === 'Oui' ? 5 : 1;
    const p = 6 - fs.pression; // 1 calme -> 5, 5 tendu -> 1
    return Math.round(((r + q + g + p) / 4) * 10) / 10;
  };
  /** Code couleur étoile discipline (score /5) : 4-5 PRO (vert), 2.5-4 OK/fragile (jaune), <2.5 rouge. */
  const getDisciplineColorForScore = (score: number): 'green' | 'yellow' | 'red' => {
    if (score >= 4) return 'green';
    if (score >= 2.5) return 'yellow';
    return 'red';
  };
  const getDisciplineLabelForScore = (score: number): string => {
    if (score >= 4) return 'Journée PRO';
    if (score >= 2.5) return 'Journée OK / fragile';
    return 'À améliorer';
  };
  // Charger le cache des stats fin de session depuis Supabase (journal/tpln)
  useEffect(() => {
    if (selectedChannel.id === 'trading-journal' || selectedChannel.id === 'journal' || selectedChannel.id === 'tpln-model') {
      getFinSessionStatsFromSupabase().then(setFinSessionCache);
    }
  }, [selectedChannel.id]);

  useEffect(() => {
    if (showFinSessionModal) {
      const defaultAcc = selectedChannel.id === 'tpln-model' ? 'TPLN' : (selectedAccount && selectedAccount !== 'Tous les comptes' ? selectedAccount : 'Compte Principal');
      setFinSessionSelectedAccounts([defaultAcc]);
      const today = getFinSessionForDate(new Date());
      if (today) {
        setFinSessionRespectPlan(today.respectPlan as 'Oui' | 'Non' | 'Partiel');
        setFinSessionQualiteDecisions(today.qualiteDecisions as 'Lecture' | 'Mixte' | 'Émotion');
        setFinSessionGestionErreur(today.gestionErreur as 'Oui' | 'Non');
        setFinSessionPression(today.pression);
        setFinSessionMaxDrawdown(today.maxDrawdown != null ? String(today.maxDrawdown) : '');
      } else {
        setFinSessionRespectPlan('');
        setFinSessionQualiteDecisions('');
        setFinSessionGestionErreur('');
        setFinSessionPression('');
        setFinSessionMaxDrawdown('');
      }
    }
  }, [showFinSessionModal, finSessionCache, selectedChannel.id, selectedAccount]);

  // Fonctions pour le journal de trading personnalisé
  const handleAddTrade = () => {
    const defaultAccount = selectedChannel.id === 'tpln-model'
      ? 'TPLN'
      : (selectedAccount === 'Tous les comptes' ? (tradingAccounts[0]?.account_name || 'Compte Principal') : selectedAccount);
    setTradeAddAccount(defaultAccount);
    setSelectedAccounts([defaultAccount]);
    setEditingTrade(null);
    setShowTradeModal(true);
  };

  const handleEditTrade = async (trade: PersonalTrade) => {
    const full = await getPersonalTradeById(trade.id);
    if (!full) return;
    const [y, m, d] = (full.date || '').split('-').map(Number);
    if (y && m) setSelectedDate(new Date(y, m - 1, d || 1));
    setTradeData({
      symbol: full.symbol || '',
      type: full.type || 'BUY',
      entry: full.entry || '',
      exit: full.exit || '',
      stopLoss: full.stopLoss || '',
      pnl: full.pnl || '',
      status: full.status || 'WIN',
      lossReason: full.lossReason || '',
      lossReasons: Array.isArray(full.lossReasons) ? full.lossReasons : [],
      notes: full.notes || '',
      image1: full.image1 ?? null,
      image2: full.image2 ?? null,
      session: full.session || ''
    });
    setSelectedAccounts([full.account || 'Compte Principal']);
    setEditingTrade(full);
    setShowTradeModal(true);
  };

  const handleTradeSubmit = async () => {
    if (!tradeData.symbol || !tradeData.entry || !tradeData.exit || !tradeData.pnl) {
      alert('Veuillez remplir les champs obligatoires (Symbol, Entry, Exit, PnL)');
      return;
    }

    const getDateString = (date: Date) => {
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const day = String(date.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    };

    try {
      if (editingTrade) {
        const updated = await updatePersonalTrade(editingTrade.id, {
          symbol: tradeData.symbol,
          type: tradeData.type,
          entry: tradeData.entry,
          exit: tradeData.exit,
          stopLoss: tradeData.stopLoss,
          pnl: tradeData.pnl,
          status: tradeData.status,
          lossReason: tradeData.lossReason,
          lossReasons: tradeData.lossReasons,
          notes: tradeData.notes,
          image1: tradeData.image1,
          image2: tradeData.image2,
          session: tradeData.session || undefined
        });
        if (updated) {
          setPersonalTrades(prev => prev.map(t => t.id === editingTrade.id ? { ...updated, date: editingTrade.date, account: editingTrade.account } : t));
          setEditingTrade(null);
          setTradeData({ symbol: '', type: 'BUY', entry: '', exit: '', stopLoss: '', pnl: '', status: 'WIN', lossReason: '', lossReasons: [], notes: '', image1: null, image2: null, session: '' });
          setSelectedAccounts([]);
          setShowTradeModal(false);
        } else {
          alert('Erreur lors de la mise à jour du trade');
        }
        return;
      }

      const accountsToAdd = selectedAccounts.length > 0 ? selectedAccounts : [tradeAddAccount];
      let successCount = 0;
      const savedTrades: PersonalTrade[] = [];
      for (const accountName of accountsToAdd) {
        const newTrade = {
          date: selectedDate ? getDateString(selectedDate) : getDateString(new Date()),
          symbol: tradeData.symbol,
          type: tradeData.type,
          entry: tradeData.entry,
          exit: tradeData.exit,
          stopLoss: tradeData.stopLoss,
          pnl: tradeData.pnl,
          status: tradeData.status,
          lossReason: tradeData.lossReason,
          lossReasons: tradeData.lossReasons,
          notes: tradeData.notes,
          image1: tradeData.image1,
          image2: tradeData.image2,
          timestamp: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
          account: accountName,
          session: tradeData.session || undefined
        };
        const savedTrade = await addPersonalTrade(newTrade as any);
        if (savedTrade) {
          successCount++;
          savedTrades.push(savedTrade);
          console.log('✅ Trade sauvegardé:', savedTrade.id, savedTrade.date);
        } else {
          console.error('❌ Échec sauvegarde trade pour compte:', accountName);
        }
      }

      if (successCount > 0) {
        // Marquer les IDs qu'on vient d'ajouter (évite que le listener temps réel écrase la liste)
        const newIds = savedTrades.map(t => t.id).filter((id): id is string => !!id);
        if (newIds.length) justAddedTradeIdsRef.current = newIds;
        // Effacer après 3s pour ne pas bloquer les prochaines mises à jour
        setTimeout(() => { justAddedTradeIdsRef.current = []; }, 3000);
        // Afficher tout de suite les nouveaux trades (évite liste vide si le refetch tarde)
        setPersonalTrades(prev => [...savedTrades, ...prev]);
        // Fermer le modal d'abord
        setTradeData({
          symbol: '', type: 'BUY', entry: '', exit: '', stopLoss: '', pnl: '', status: 'WIN',
          lossReason: '', lossReasons: [], notes: '', image1: null, image2: null, session: ''
        });
        setSelectedAccounts([]);
        setShowTradeModal(false);
        
        // Recharger les trades avec plusieurs tentatives pour s'assurer qu'ils sont bien chargés
        const reloadTrades = async (attempt = 1) => {
          try {
            console.log(`🔄 Tentative ${attempt} de rechargement des trades...`);
            const trades = await getPersonalTrades(200);
            console.log(`📊 Trades récupérés: ${trades.length}`);
            console.log('📊 Détails des trades:', trades.map(t => ({ id: t.id, date: t.date, symbol: t.symbol })));
            
            // Ne jamais vider la liste si on avait des trades (évite bug "plus rien" après ajout)
            setPersonalTrades(prevTrades => {
              console.log(`📊 Trades précédents: ${prevTrades.length}, nouveaux: ${trades.length}`);
              if (trades.length > 0) {
                console.log('✅ Mise à jour avec nouveaux trades');
                return trades;
              }
              if (prevTrades.length > 0) {
                console.log('⚠️ Refetch vide, on garde la liste existante');
                return prevTrades;
              }
              return trades;
            });
            
            // Si on a des trades, c'est bon
            if (trades.length > 0) {
              console.log('✅ Trades rechargés avec succès:', trades.length);
              return;
            }
            
            // Si vide et qu'on n'a pas fait toutes les tentatives, réessayer
            if (attempt < 5) {
              const delay = attempt * 1000; // Délai progressif : 1000ms, 2000ms, 3000ms, 4000ms
              console.log(`⏳ Aucun trade trouvé, réessai dans ${delay}ms...`);
              setTimeout(() => reloadTrades(attempt + 1), delay);
            } else {
              console.warn('⚠️ Aucun trade trouvé après 5 tentatives');
            }
          } catch (error) {
            console.error('❌ Erreur rechargement trades:', error);
            if (attempt < 5) {
              const delay = attempt * 1000;
              setTimeout(() => reloadTrades(attempt + 1), delay);
            }
          }
        };
        
        // Première tentative après 500ms pour laisser Supabase traiter, puis retry si nécessaire
        setTimeout(() => reloadTrades(1), 500);
      } else {
        alert('Erreur lors de la sauvegarde du trade');
      }
      if (successCount > 0 && successCount < accountsToAdd.length) {
        alert(`Trade ajouté à ${successCount}/${accountsToAdd.length} comptes. Vérifiez les erreurs en console.`);
      }
    } catch (error) {
      console.error('❌ Erreur lors de la sauvegarde du trade:', error);
      alert('Erreur lors de la sauvegarde: ' + (error as any).message);
    }
  };

  // FIXED: Completely rewritten TradingView paste handler to match Google Apps Script logic
  const handleTradingViewPasteTrade = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const pastedHtml = e.clipboardData.getData('text/html') || '';
    const pastedText = e.clipboardData.getData('text') || '';
    
    console.log('📋 Paste detected - HTML:', pastedHtml.slice(0, 300));
    console.log('📋 Paste detected - Text:', pastedText.slice(0, 300));
    
    // Store extracted data
    const extracted: Record<string, any> = {};
    let found = false;
    
    // Check if we have TradingView data
    if (pastedHtml.includes('data-tradingview-clip')) {
      try {
        // Extract the TradingView JSON data
        const regex = /data-tradingview-clip="([^"]+)"/;
        const match = pastedHtml.match(regex);
        
        if (match && match[1]) {
          // Replace HTML entities in the JSON string
          const jsonString = match[1].replace(/&(?:quot|#34);/g, '"');
          const data = JSON.parse(jsonString);
          
          console.log('📊 TradingView data parsed:', data);
          
          // Extract source and points - similar to Google Apps Script
          const source = data.sources?.[0]?.source;
          const points = source?.points;
          const state = source?.state;
          const stopLevel = state?.stopLevel;
          const profitLevel = state?.profitLevel;
          
          if (points && points.length >= 2) {
            found = true;
            
            // Get ticker symbol and clean it
            let symbolFull = state?.symbol || "";
            let ticker = symbolFull.split(":")[1] || symbolFull;
            // Clean common futures symbols
            if (ticker.startsWith("NQ1")) ticker = "NQ";
            else if (ticker.startsWith("ES1")) ticker = "ES";
            else if (ticker.startsWith("MNQ")) ticker = "MNQ";
            
            extracted.symbol = ticker;
            
            // Determine trade type from the tool
            const type = source?.type;
            if (type === "LineToolRiskRewardLong" || /long/i.test(type)) {
              extracted.tradeType = 'BUY';
              extracted.outcome = 'WIN'; // Default to WIN
            } else if (type === "LineToolRiskRewardShort" || /short/i.test(type)) {
              extracted.tradeType = 'SELL';
              extracted.outcome = 'WIN'; // Default to WIN
            }
            
            // Extract price information
            const entryPrice = points[0]?.price;
            if (entryPrice !== undefined) {
              extracted.entryPrice = entryPrice.toString();
            }
            
            // For exit price, use the last point
            if (points.length > 1) {
              const exitPrice = points[points.length - 1]?.price;
              if (exitPrice !== undefined) {
                extracted.exitPrice = exitPrice.toString();
              }
            }
            
            // Calculate Risk:Reward ratio if available
            if (stopLevel !== undefined && profitLevel !== undefined) {
              const rrRatio = Math.round((profitLevel / stopLevel) * 100) / 100;
              extracted.rr = rrRatio.toString();
              
              // Calculate Stop Loss based on entry price and stopLevel
              if (entryPrice !== undefined) {
                let slPrice;
                if (extracted.tradeType === 'BUY') {
                  // For Long trades
                  const stopDistance = stopLevel / 4; // Similar to Google Script
                  slPrice = entryPrice - stopDistance;
                } else {
                  // For Short trades
                  const stopDistance = stopLevel / 4;
                  slPrice = entryPrice + stopDistance;
                }
                extracted.stopLoss = slPrice.toString();
              }
            }
            
            // Extract timestamps for entry/exit if available
            if (points[0]?.time_t) {
              const entryTimestamp = points[0].time_t;
              const entryDate = new Date(entryTimestamp * 1000);
              
              // Format entry time for the form
              const entryTimeStr = entryDate.toTimeString().split(' ')[0].slice(0, 5);
              extracted.entryTime = entryTimeStr;
              
              // If we have exit timestamp
              if (points.length > 1 && points[1]?.time_t) {
                const exitTimestamp = points[1].time_t;
                const exitDate = new Date(exitTimestamp * 1000);
                const exitTimeStr = exitDate.toTimeString().split(' ')[0].slice(0, 5);
                extracted.exitTime = exitTimeStr;
                
                // Calculate trade duration
                const durationMs = (exitTimestamp - entryTimestamp) * 1000;
                const durationMin = Math.round(durationMs / 60000);
                
                if (durationMin < 60) {
                  extracted.tradeDuration = `${durationMin}m`;
                } else {
                  const hours = Math.floor(durationMin / 60);
                  const mins = durationMin % 60;
                  extracted.tradeDuration = `${hours}h ${mins}m`;
                }
              }
            }
            
            // Try to determine session based on entry time
            if (points[0]?.time_t) {
              const entryDate = new Date(points[0].time_t * 1000);
              let entryHour = entryDate.getUTCHours() - 4; // EST offset
              if (entryHour < 0) entryHour += 24;
              
              let session = "";
              if (entryHour >= 0 && entryHour < 3) session = "Asian Session";
              else if (entryHour >= 3 && entryHour < 8) session = "London";
              else if (entryHour >= 8 && entryHour < 12) session = "London/NY Overlap";
              else if (entryHour >= 12 && entryHour < 17) session = "New York PM";
              
              if (session) {
                extracted.session = session;
              }
            }
            
            // Calculate PNL if we have entry and exit
            if (extracted.entryPrice && extracted.exitPrice) {
              const entry = parseFloat(extracted.entryPrice);
              const exit = parseFloat(extracted.exitPrice);
              let pnl = 0;
              
              if (extracted.tradeType === 'BUY') {
                pnl = exit - entry;
              } else {
                pnl = entry - exit;
              }
              
              extracted.pnl = pnl.toString();
            }
          }
        }
      } catch (err) {
        console.error("❌ Error parsing TradingView data:", err);
      }
    }
    
    // Fallback to plain-text parsing if we didn't find structured data
    if (!found) {
      if (/long/i.test(pastedText)) {
        extracted.tradeType = 'BUY';
        extracted.outcome = 'WIN';
        found = true;
      } else if (/short/i.test(pastedText)) {
        extracted.tradeType = 'SELL';
        extracted.outcome = 'WIN';
        found = true;
      }
      
      // Try to extract symbol
      const sym = pastedText.match(/\b([A-Z]{1,6}\d*(?:USD|BTC|ETH|EUR)?)\b/);
      if (sym) {
        extracted.symbol = sym[1];
        found = true;
      }
      
      // Try to extract numbers as prices
      const nums = pastedText.match(/\b\d+(\.\d+)?\b/g) || [];
      if (nums.length >= 2) {
        extracted.entryPrice = nums[0];
        extracted.exitPrice = nums[1];
        if (nums.length >= 3) {
          extracted.stopLoss = nums[2];
        }
        found = true;
      }
    }
    
    // Apply extracted data to the form
    if (found) {
      console.log('✅ Données extraites:', extracted);
      
      // Update form data with extracted values
    if (extracted.symbol) setTradeData(prev => ({ ...prev, symbol: extracted.symbol }));
      if (extracted.tradeType) setTradeData(prev => ({ ...prev, type: extracted.tradeType }));
      if (extracted.outcome) setTradeData(prev => ({ ...prev, status: extracted.outcome }));
    if (extracted.entryPrice) setTradeData(prev => ({ ...prev, entry: extracted.entryPrice }));
    if (extracted.exitPrice) setTradeData(prev => ({ ...prev, exit: extracted.exitPrice }));
    if (extracted.stopLoss) setTradeData(prev => ({ ...prev, stopLoss: extracted.stopLoss }));
      if (extracted.pnl) setTradeData(prev => ({ ...prev, pnl: extracted.pnl }));
      
      // Add extracted info to notes
      if (Object.keys(extracted).length > 0) {
        const noteAddition = `Importé depuis TradingView:\n${JSON.stringify(extracted, null, 2)}`;
        setTradeData(prev => ({ 
          ...prev, 
          notes: prev.notes ? `${prev.notes}\n\n${noteAddition}` : noteAddition 
        }));
      }
    } else {
      // If nothing parsed, just dump the raw text into notes
      setTradeData(prev => ({ 
        ...prev, 
        notes: `Pasted text:\n${pastedText}\n\n${prev.notes || ''}` 
      }));
      console.warn('⚠️ Could not extract structured trade data; added raw text to notes.');
    }
  };

  const [clipboardTradeStatus, setClipboardTradeStatus] = useState<'idle'|'loading'|'ok'|'err'>('idle');

  const handleClipboardButtonTrade = async () => {
    if (!navigator.clipboard?.readText) { setClipboardTradeStatus('err'); setTimeout(() => setClipboardTradeStatus('idle'), 2000); return; }
    setClipboardTradeStatus('loading');
    try {
      const text = await navigator.clipboard.readText();
      if (!text) { setClipboardTradeStatus('err'); setTimeout(() => setClipboardTradeStatus('idle'), 2000); return; }
      const extracted: Record<string, any> = {};
      let found = false;
      if (/buy|long/i.test(text)) { extracted.tradeType = 'BUY'; extracted.outcome = 'WIN'; found = true; }
      else if (/sell|short/i.test(text)) { extracted.tradeType = 'SELL'; extracted.outcome = 'WIN'; found = true; }
      const sym = text.match(/\b([A-Z]{1,6}\d*(?:USD|BTC|ETH|EUR)?)\b/);
      if (sym) { extracted.symbol = sym[1]; found = true; }
      const nums = text.match(/\b\d+(\.\d+)?\b/g) || [];
      if (nums.length >= 2) {
        extracted.entryPrice = nums[0]; extracted.exitPrice = nums[1];
        if (nums.length >= 3) extracted.stopLoss = nums[2];
        found = true;
      }
      if (found) {
        if (extracted.symbol) setTradeData(prev => ({ ...prev, symbol: extracted.symbol }));
        if (extracted.tradeType) setTradeData(prev => ({ ...prev, type: extracted.tradeType }));
        if (extracted.outcome) setTradeData(prev => ({ ...prev, status: extracted.outcome }));
        if (extracted.entryPrice) setTradeData(prev => ({ ...prev, entry: extracted.entryPrice }));
        if (extracted.exitPrice) setTradeData(prev => ({ ...prev, exit: extracted.exitPrice }));
        if (extracted.stopLoss) setTradeData(prev => ({ ...prev, stopLoss: extracted.stopLoss }));
        setClipboardTradeStatus('ok');
      } else {
        setTradeData(prev => ({ ...prev, notes: `${text}\n\n${prev.notes || ''}` }));
        setClipboardTradeStatus('err');
      }
    } catch {
      setClipboardTradeStatus('err');
    }
    setTimeout(() => setClipboardTradeStatus('idle'), 2500);
  };

  const getTradesForDate = (date: Date) => {
    try {
      // Utiliser la date locale au lieu de UTC pour éviter le décalage
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const day = String(date.getDate()).padStart(2, '0');
      const dateStr = `${year}-${month}-${day}`;
      console.log('Recherche trades pour date:', dateStr, 'Compte:', selectedAccount);
      
      // Utiliser les trades du compte sélectionné au lieu de tous les trades
      const accountTrades = getTradesForSelectedAccount;
      console.log('Trades du compte:', accountTrades);
      
      if (!Array.isArray(accountTrades)) {
        console.error('accountTrades n\'est pas un tableau:', accountTrades);
        return [];
      }
      
      const filteredTrades = accountTrades.filter(trade => {
        if (!trade || !trade.date) {
          console.log('Trade invalide:', trade);
          return false;
        }
        return trade.date === dateStr;
      });
      console.log('Trades filtrés:', filteredTrades);
      return filteredTrades;
    } catch (error) {
      console.error('Erreur dans getTradesForDate:', error);
      return [];
    }
  };

  const getTradesForWeek = (weekNum: number) => {
    try {
      // Utiliser getTradesForSelectedAccount comme le calendrier pour être cohérent
      const accountTrades = getTradesForSelectedAccount;
      if (!Array.isArray(accountTrades)) {
        return [];
      }

      // Utiliser EXACTEMENT la même logique que getWeeklyBreakdownTradesForMonth (lignes du calendrier)
      const currentMonth = currentDate.getMonth();
      const currentYear = currentDate.getFullYear();

      const firstDayOfMonth = new Date(currentYear, currentMonth, 1);
      const lastDayOfMonth = new Date(currentYear, currentMonth + 1, 0);
      const daysInMonth = lastDayOfMonth.getDate();
      const firstDayWeekday = firstDayOfMonth.getDay();
      const adjustedFirstDay = firstDayWeekday === 0 ? 6 : firstDayWeekday - 1;

      // Calculer les jours de la semaine en fonction de la ligne du calendrier
      const weekStartIndex = (weekNum - 1) * 7;
      const weekEndIndex = weekNum * 7 - 1;
      
      const weekDays: number[] = [];
      for (let i = weekStartIndex; i <= weekEndIndex; i++) {
        const dayNumber = i - adjustedFirstDay + 1;
        if (dayNumber >= 1 && dayNumber <= daysInMonth) {
          weekDays.push(dayNumber);
        }
      }

      // Construire les dates YYYY-MM-DD de la semaine (comme le calendrier)
      const weekDateStrs = new Set<string>();
      weekDays.forEach(dayNum => {
        weekDateStrs.add(`${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`);
      });

      // Filtrer uniquement par date (le compte est déjà filtré dans getTradesForSelectedAccount)
      const filteredTrades = accountTrades.filter(trade => {
        if (!trade || !trade.date) return false;
        return weekDateStrs.has(trade.date);
      });

      return filteredTrades;
    } catch (error) {
      console.error('❌ Erreur dans getTradesForWeek:', error);
      return [];
    }
  };
  const getSignalsForDate = (date: Date) => {
    // Utiliser allSignalsForStats (comme admin)
    return allSignalsForStats.filter(signal => {
      const signalDate = new Date(signal.originalTimestamp || signal.timestamp);
      
      if (isNaN(signalDate.getTime())) {
        return false;
      }
      
      return signalDate.getDate() === date.getDate() && 
             signalDate.getMonth() === date.getMonth() && 
             signalDate.getFullYear() === date.getFullYear();
    });
  };

  // Fonction pour récupérer les signaux d'une semaine spécifique
  const getSignalsForWeek = (weekNum: number): any[] => {
    // Utiliser EXACTEMENT la même logique que getWeeklyBreakdownForMonth (lignes du calendrier)
    const currentMonth = currentDate.getMonth();
    const currentYear = currentDate.getFullYear();

    const firstDayOfMonth = new Date(currentYear, currentMonth, 1);
    const lastDayOfMonth = new Date(currentYear, currentMonth + 1, 0);
    const daysInMonth = lastDayOfMonth.getDate();
    const firstDayWeekday = firstDayOfMonth.getDay();
    const adjustedFirstDay = firstDayWeekday === 0 ? 6 : firstDayWeekday - 1;

    // Calculer les jours de la semaine en fonction de la ligne du calendrier
    const weekStartIndex = (weekNum - 1) * 7;
    const weekEndIndex = weekNum * 7 - 1;
    
    const weekDays: number[] = [];
    for (let i = weekStartIndex; i <= weekEndIndex; i++) {
      const dayNumber = i - adjustedFirstDay + 1;
      if (dayNumber >= 1 && dayNumber <= daysInMonth) {
        weekDays.push(dayNumber);
      }
    }

    // Filtrer les signaux pour cette semaine (même logique que getWeeklyBreakdownForMonth)
    return realTimeSignals.filter(signal => {
      if (!signal) return false;
      
      // Utiliser le timestamp original pour déterminer la vraie date
      const signalDate = new Date(signal.originalTimestamp || signal.timestamp);
      
      // Si la date est invalide, ignorer ce signal
      if (isNaN(signalDate.getTime())) {
        return false;
      }
      
      // Vérifier si le signal est dans cette semaine (même mois et année)
      const signalDay = signalDate.getDate();
      const isInWeek = signalDate.getMonth() === currentMonth &&
             signalDate.getFullYear() === currentYear &&
             weekDays.includes(signalDay);
      
      return isInWeek;
    });
  };

  const handleSignalSubmit = async () => {
    // Validation minimale - juste besoin d'au moins un champ rempli
    if (!signalData.symbol && !signalData.entry && !signalData.takeProfit && !signalData.stopLoss && !signalData.description) {
      console.warn('Veuillez remplir au moins un champ pour créer le signal');
      return;
    }

    try {
      // Upload image vers Firebase Storage si présente
      let attachmentData = null;
      let attachmentType = null;
      let attachmentName = null;
      console.log('📸 signalData.image existe?', !!signalData.image);
      if (signalData.image) {
        console.log('📸 Upload image vers Firebase Storage...');
        attachmentData = await uploadImage(signalData.image);
        attachmentType = signalData.image.type;
        attachmentName = signalData.image.name;
        console.log('✅ Image uploadée, URL:', attachmentData);
      }
      
      // Préparer les données pour Firebase
      const signalForFirebase = {
        channel_id: selectedChannel.id,
        type: signalData.type as 'BUY' | 'SELL',
        symbol: signalData.symbol || 'N/A',
        timeframe: signalData.timeframe || '1 min',
        entry: signalData.entry || '0',
        takeProfit: signalData.takeProfit || '0',
        stopLoss: signalData.stopLoss || '0',
        description: signalData.description || '',
        author: 'TheTheTrader',
        attachment_data: attachmentData,
        attachment_type: attachmentType,
        attachment_name: attachmentName,
        status: 'ACTIVE' as const
      };
      
      console.log('📤 Envoi à Firebase avec attachment:', !!signalForFirebase.attachment_data);

      // Sauvegarder en Firebase
      const savedSignal = await addSignal(signalForFirebase);
      console.log('💾 Signal sauvegardé:', savedSignal);
      
      if (savedSignal) {
        console.log('✅ Signal sauvé en Firebase:', savedSignal);
        console.log('Signal créé et sauvé en base ! ✅');
      } else {
        console.error('❌ Erreur sauvegarde signal');
        console.error('Erreur lors de la sauvegarde du signal');
        return;
      }
    } catch (error) {
      console.error('❌ Erreur création signal:', error);
      console.error('Erreur lors de la création du signal');
      return;
    }
    
    // Reset form et fermer modal
    setSignalData({
      type: 'BUY',
      symbol: '',
      timeframe: '',
      entry: '',
      takeProfit: '',
      stopLoss: '',
      description: '',
      image: null
    });
    // Modal supprimée
  };

  const handleSendMessage = async () => {
    // Protection contre les envois multiples
    if (isSendingMessage) {
      console.log('⚠️ Message déjà en cours d\'envoi, ignoré');
      return;
    }
    
    if (chatMessage.trim()) {
      setIsSendingMessage(true); // Bloquer les envois multiples
      console.log('🚀 Début envoi message côté:', window.matchMedia('(display-mode: standalone)').matches ? 'PWA' : 'Desktop');
      console.log('📝 Message à envoyer:', chatMessage);
      console.log('📺 Canal sélectionné:', selectedChannel.id);
      console.log('📊 Messages actuels avant envoi:', messages[selectedChannel.id]?.length || 0);
      
      try {
        // Créer le message local pour référence
        const localMessage = {
          id: `local-${Date.now()}`,
          text: chatMessage,
          user: currentUsername || 'Anonyme',
          author: currentUsername || 'Anonyme',
          author_avatar: profileImage || undefined,
          timestamp: new Date().toLocaleString('fr-FR', { 
            day: '2-digit', 
            month: '2-digit', 
            hour: '2-digit', 
            minute: '2-digit' 
          }),
          attachment_data: undefined
        };

        console.log('📱 Message local créé (pas encore affiché):', localMessage);

        // Envoyer vers Firebase avec avatar utilisateur
        const messageData = {
          channel_id: selectedChannel.id,
          content: chatMessage,
          author: currentUsername || 'Anonyme',
          author_type: 'user' as const,
          author_avatar: profileImage || undefined // Photo de profil utilisateur
        };

        console.log('📤 Envoi vers Firebase:', messageData);
        const savedMessage = await addMessage(messageData);

        if (savedMessage) {
          console.log('✅ Message envoyé à Firebase:', savedMessage);
          // Le message sera automatiquement ajouté via la subscription Firebase
          // Pas besoin de manipulation manuelle des messages
          

        } else {
          console.error('❌ Erreur envoi message Firebase');
          // En cas d'erreur, on peut ajouter le message local
          setMessages(prev => {
            const currentChannelMessages = prev[selectedChannel.id] || [];
            return {
              ...prev,
              [selectedChannel.id]: [...currentChannelMessages, localMessage]
            };
          });
        }
      } catch (error) {
        console.error('💥 ERREUR envoi message:', error);
        // En cas d'erreur, garder le message local
        console.log('💾 Message local conservé en cas d\'erreur');
      }

      // Ne pas vider le champ de message immédiatement
      // setChatMessage('');
      
      // Scroll automatique après envoi
      setTimeout(() => {
        scrollToBottom();
      }, 50);
      
      // Vider le champ de message
      setChatMessage('');
    }
    
    // Réactiver l'envoi (même en cas d'erreur)
    setIsSendingMessage(false);
  };

                                    const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
                  const file = event.target.files?.[0];
                  if (file) {
                      // Upload image vers Firebase Storage
                      const imageURL = await uploadImage(file);
                      
                      try {
                        // Envoyer à Firebase avec l'URL de l'image
                        const messageData = {
                          channel_id: selectedChannel.id,
                          content: '',
                      author: currentUsername || 'Anonyme',
                          author_type: 'user' as const,
                          author_avatar: profileImage || undefined,
                          attachment_data: imageURL,
                          attachment_type: file.type,
                          attachment_name: file.name
                        };
                          
                          console.log('📤 Message data envoyé utilisateur:', messageData);
                          const savedMessage = await addMessage(messageData);
                          console.log('✅ Message sauvegardé utilisateur:', savedMessage);
                          
                                                  if (savedMessage) {
                          console.log('✅ Image envoyée utilisateur à Firebase:', savedMessage);
                          // La subscription temps réel ajoutera le message automatiquement
                        } else {
                          console.error('❌ Erreur envoi image utilisateur Firebase');
                        }
                      } catch (error) {
                        console.error('💥 ERREUR upload image utilisateur:', error);
                      }
                      
                    // Reset the input
                    event.target.value = '';
                      
                      // Scroll automatique après upload
                      setTimeout(() => {
                        scrollToBottom();
                      }, 50);
                  }
                };

  const parseSignalData = (text: string) => {
    // Chercher tous les nombres
    const numbers = text.match(/\d+(?:\.\d+)?/g);
    
    // Chercher le symbole - patterns plus spécifiques
    let symbol = '';
    
    // Pattern 1: Symboles avec ! (NQ1!, ES!, etc.)
    const futuresMatch = text.match(/([A-Z]{1,3}\d*!)/);
    if (futuresMatch) {
      symbol = futuresMatch[1];
    } else {
      // Pattern 2: Symboles crypto/forex (BTCUSD, EURUSD, etc.)
      const forexMatch = text.match(/([A-Z]{6,8})/);
      if (forexMatch) {
        symbol = forexMatch[1];
      } else {
        // Pattern 3: Symboles simples (BTC, ETH, etc.)
        const cryptoMatch = text.match(/\b([A-Z]{3,4})\b/);
        if (cryptoMatch && !['LONG', 'SHORT', 'BUY', 'SELL'].includes(cryptoMatch[1])) {
          symbol = cryptoMatch[1];
        }
      }
    }
    
    // Déterminer le type basé sur le texte
    let type = 'BUY';
    if (text.toUpperCase().includes('SELL') || text.toUpperCase().includes('SHORT')) {
      type = 'SELL';
    } else if (text.toUpperCase().includes('BUY') || text.toUpperCase().includes('LONG')) {
      type = 'BUY';
    }
    
    // Si on a au moins 1 nombre, on peut commencer à remplir
    if (numbers && numbers.length >= 1) {
      const newData = {
        symbol: symbol || 'UNKNOWN',
        entry: numbers[0] || '',
        takeProfit: numbers[1] || '', 
        stopLoss: numbers[2] || '',
        type: type
      };
      

      
      setSignalData(prev => ({
        ...prev,
        ...newData
      }));
      
      if (numbers.length >= 3) {
        console.log(`✅ Données importées - Symbole: ${newData.symbol}, Entrée: ${newData.entry}, TP: ${newData.takeProfit}, SL: ${newData.stopLoss}`);
      } else {
        console.warn(`⚠️ Données partielles importées - Symbole: ${newData.symbol}, Entrée: ${newData.entry}. Complétez les champs manquants`);
      }
      
      return true;
    }
    
    console.warn('❌ Aucun nombre détecté. Exemple : "NQ1! 22950 23004 22896"');
    return false;
  };
  const getTradingCalendar = () => {
    console.log('🔥 getTradingCalendar appelé pour channel:', selectedChannel.id);
    console.log('🔥 personalTrades dans calendrier:', personalTrades.length);
    
    if (selectedChannel.id === 'check-trade') {
      return (
        <div className="bg-gray-900 text-white p-2 md:p-4 h-full overflow-y-auto" style={{ paddingTop: '72px' }}>
          <CheckTradeChecklist />
        </div>
      );
    }

    if (selectedChannel.id === 'indicateur') {
      const hasIndicatorAccess = isAdmin || userPlan === 'basic' || userPlan === 'premium';
      return (
        <div className="bg-gray-900 text-white h-full overflow-y-auto" style={{ paddingTop: '72px' }}>
          <div className="max-w-2xl mx-auto px-6 py-8">
            {/* Header */}
            <div className="mb-8">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-sm font-medium mb-4" style={{ background: 'rgba(59,130,246,0.15)', border: '1px solid rgba(59,130,246,0.3)', color: '#93c5fd' }}>
                📊 TradingView
              </div>
              <h1 className="text-3xl font-bold text-white mb-3">Indicateur TPLN</h1>
              <p className="text-gray-400 text-base leading-relaxed">
                L&apos;indicateur affiche directement sur le graphique les setups validés, les niveaux d&apos;entrée, stop-loss et objectif. Une alerte en temps réel te prévient dès qu&apos;une opportunité se forme.
              </p>
            </div>

            {/* Preview image */}
            <div className="mb-8 rounded-2xl overflow-hidden" style={{ border: '1px solid rgba(255,255,255,0.08)' }}>
              <img
                src="/indicateur.png"
                alt="Indicateur TPLN sur TradingView"
                style={{ width: '100%', height: 'auto', display: 'block', filter: hasIndicatorAccess ? 'none' : 'blur(6px) brightness(0.5)' }}
              />
            </div>

            {hasIndicatorAccess ? (
              <>
                {/* Steps */}
                <div className="space-y-3 mb-8">
                  {[
                    { n: '1', title: 'Ouvre TradingView', desc: 'Va sur tradingview.com et connecte-toi à ton compte.' },
                    { n: '2', title: 'Accède à l\'indicateur', desc: 'Clique sur le bouton ci-dessous pour accéder à l\'indicateur TPLN dans la bibliothèque.' },
                    { n: '3', title: 'Ajoute au graphique', desc: 'Clique sur "Ajouter au graphique" pour l\'activer sur n\'importe quel instrument.' },
                    { n: '4', title: 'Configure les alertes', desc: 'Dans les paramètres de l\'indicateur, active les alertes pour être notifié dès qu\'un setup apparaît.' },
                  ].map(step => (
                    <div key={step.n} className="flex gap-4 p-4 rounded-xl" style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)' }}>
                      <div className="flex-shrink-0 w-7 h-7 rounded-full flex items-center justify-center text-white font-bold text-xs" style={{ background: '#3b82f6' }}>
                        {step.n}
                      </div>
                      <div>
                        <div className="font-semibold text-white text-sm">{step.title}</div>
                        <div className="text-gray-400 text-sm mt-0.5">{step.desc}</div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* CTA */}
                <a
                  href="https://www.tradingview.com/Pine-script-docs/en/v5/Introduction.html"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-2 w-full py-3 rounded-xl font-semibold text-white transition-colors"
                  style={{ background: '#3b82f6' }}
                  onMouseEnter={e => (e.currentTarget.style.background = '#2563eb')}
                  onMouseLeave={e => (e.currentTarget.style.background = '#3b82f6')}
                >
                  Accéder à l&apos;indicateur sur TradingView
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
                </a>

                <div className="mt-5 p-4 rounded-xl text-sm text-gray-400" style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.07)' }}>
                  L&apos;accès est inclus dans ton abonnement. Pour toute question, contacte le support via l&apos;onglet Support.
                </div>
              </>
            ) : (
              /* Locked — journal/trial plan */
              <div className="rounded-2xl p-8 text-center" style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}>
                <div className="text-4xl mb-4">🔒</div>
                <h2 className="text-xl font-bold text-white mb-2">Accès non inclus dans ton abonnement</h2>
                <p className="text-gray-400 mb-6 text-sm leading-relaxed">
                  L&apos;indicateur TradingView TPLN est inclus dans les formules <strong className="text-white">Méthode TPLN</strong> et <strong className="text-white">Environnement Complet</strong>.<br />
                  Passe à la formule supérieure pour y accéder.
                </p>
                <button
                  onClick={() => { window.location.href = '/#pricing'; }}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl font-semibold text-white transition-colors"
                  style={{ background: '#3b82f6' }}
                  onMouseEnter={e => (e.currentTarget.style.background = '#2563eb')}
                  onMouseLeave={e => (e.currentTarget.style.background = '#3b82f6')}
                >
                  Voir les formules
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
                </button>
              </div>
            )}
          </div>
        </div>
      );
    }

    if (selectedChannel.id === 'support') {
      if (supportUnread) setSupportUnread(false);
      return (
        <SupportChat
          userId={user?.id || 'guest'}
          userEmail={user?.email || ''}
          visitorName={currentUsername || user?.email?.split('@')[0] || 'Utilisateur'}
          onNewAdminMessage={() => setSupportUnread(true)}
        />
      );
    }

    const isJournalPerso = selectedChannel.id === 'journal' || selectedChannel.id === 'trading-journal' || selectedChannel.id === 'tpln-model';
    const isMobile = window.innerWidth < 768;
    return (
    <div className="bg-gray-900 text-white p-2 md:p-4" style={{ height: (isMobile && isJournalPerso) ? 'auto' : '100%', overflowY: (isMobile && isJournalPerso) ? 'visible' : 'auto', paddingTop: (isMobile && isJournalPerso) ? '20px' : '0px', marginTop: (isMobile && !isJournalPerso) ? '-9px' : '0px', touchAction: 'pan-y', maxWidth: '100%', overflowX: 'clip' }}>
      {/* Header */}
      <div className={`flex flex-col md:flex-row items-start md:items-center justify-between mb-6 md:mb-8 pb-4 gap-4 md:gap-0 ${isMobile && !isJournalPerso ? '' : 'border-b border-gray-600'}`}>
        <div className="hidden md:flex md:items-center md:gap-6">
          <div>
            <h1 className="text-2xl font-bold text-white">
              {(selectedChannel.id === 'trading-journal' || selectedChannel.id === 'journal' || selectedChannel.id === 'tpln-model') ? (selectedChannel.id === 'tpln-model' || activeJournalButton === 'tpln' ? 'TPLN model' : 'Trading Journal') : 'Journal des Signaux'}
            </h1>
          </div>
          
          {/* Sélecteur de compte - DESKTOP (pas sur TPLN model ni TPLN button) */}
          {(selectedChannel.id === 'trading-journal' || selectedChannel.id === 'journal') && activeJournalButton !== 'tpln' && (
            <div className="flex items-center gap-2">
              {tradingAccounts.length > 0 ? (
                <select
                  value={selectedAccount}
                  onChange={(e) => handleAccountChange(e.target.value)}
                  className="bg-gray-600 hover:bg-gray-500 border border-gray-500 text-gray-200 hover:text-white rounded-lg text-sm font-medium focus:outline-none focus:border-gray-400 cursor-pointer h-9 appearance-none text-center min-w-[10rem]"
                  style={{ 
                    backgroundImage: 'none',
                    WebkitAppearance: 'none',
                    MozAppearance: 'none',
                    background: 'rgb(75, 85, 99)',
                    boxShadow: 'none',
                    textAlign: 'center',
                    lineHeight: '36px',
                    paddingTop: 0,
                    paddingBottom: 0,
                    paddingLeft: '1.75rem',
                    paddingRight: '1.25rem'
                  }}
                >
                  <option value="Tous les comptes">📊 Tous les comptes</option>
                  <option value="TPLN">📋 TPLN model</option>
                  {tradingAccounts.map((account) => (
                    <option key={account.id} value={account.account_name}>
                      {account.account_name}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="text-sm text-gray-400 italic px-3 py-2 h-9 flex items-center">
                  Aucun compte enregistré
                </div>
              )}
              
              <button
                onClick={() => handleAccountOptions(selectedAccount)}
                disabled={tradingAccounts.length === 0}
                className={`px-3 py-2 rounded-lg text-sm font-medium h-9 flex items-center justify-center ${
                  tradingAccounts.length === 0
                    ? 'bg-gray-700 border border-gray-600 text-gray-500 cursor-not-allowed'
                    : 'bg-gray-600 hover:bg-gray-500 border border-gray-500 text-gray-200 hover:text-white'
                }`}
                title="Options du compte"
              >
                ⚙️
              </button>
              
              <button
                onClick={() => {
                  if (userPlan === 'basic' && tradingAccounts.length >= 1) {
                    setShowPremiumPopup(true);
                  } else {
                    setShowAddAccountModal(true);
                  }
                }}
                className="bg-gray-600 hover:bg-gray-500 border border-gray-500 text-gray-200 hover:text-white px-3 py-2 rounded-lg text-sm font-medium whitespace-nowrap h-9 flex items-center justify-center"
              >
                + Compte
              </button>
            </div>
          )}
        </div>
        
        <div className={`flex items-center ${(selectedChannel.id === 'trading-journal' || selectedChannel.id === 'journal' || selectedChannel.id === 'tpln-model') ? 'gap-4' : ''}`}>
          <div className="flex items-center gap-3 text-white">
            <button
              onClick={goToPreviousMonth}
              className="p-2 hover:bg-gray-700 rounded-lg text-lg font-bold text-white active:opacity-70"
              style={{ WebkitTapHighlightColor: 'transparent' }}
            >
              ‹
            </button>
            <div className="text-center">
              <div className="text-lg font-semibold">{getMonthName(currentDate)}</div>
              <div className="text-sm text-gray-400">{currentDate.getFullYear()}</div>
            </div>
            <button
              onClick={goToNextMonth}
              className="p-2 hover:bg-gray-700 rounded-lg text-lg font-bold text-white active:opacity-70"
              style={{ WebkitTapHighlightColor: 'transparent' }}
            >
              ›
            </button>
          </div>
          {(selectedChannel.id === 'trading-journal' || selectedChannel.id === 'journal' || selectedChannel.id === 'tpln-model') && (
            <>
            <button 
              onClick={handleAddTrade}
              className="bg-gray-600 hover:bg-gray-500 px-4 py-2 rounded-lg text-sm font-medium"
            >
              + Ajouter Trade
            </button>
            <button 
              onClick={() => setShowFinSessionModal(true)}
              className="bg-gray-600 hover:bg-gray-500 px-4 py-2 rounded-lg text-sm font-medium"
              title="Statistiques en fin de session"
            >
              Fin session
            </button>
            </>
          )}
        </div>
      </div>

      <div className="flex flex-col lg:flex-row gap-6 lg:gap-8 items-start" style={{ maxWidth: '100%' }}>
        {/* Calendrier principal */}
        <div className="flex-1 w-full" style={{ maxWidth: '100%' }}>
          {/* Jours de la semaine */}
          <div className="grid grid-cols-7 gap-0.5 md:gap-1 mb-4 w-full">
            {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map(day => (
              <div key={day} className="text-center text-gray-400 font-semibold py-3 text-sm uppercase tracking-wide">
                {day.substring(0, 3)}
              </div>
            ))}
          </div>

          {/* Grille du calendrier */}
          <div className="grid grid-cols-7 gap-0.5 md:gap-1 w-full pb-1" style={{ touchAction: 'pan-y' }} key={`calendar-${selectedChannel.id}-${selectedAccount}-${personalTrades.length}-${statsUpdateTrigger}-${calendarRefreshKey}-${currentDate.getMonth()}-${currentDate.getFullYear()}`}>
            {(() => {
              const firstDayOfMonth = new Date(currentDate.getFullYear(), currentDate.getMonth(), 1);
              const lastDayOfMonth = new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 0);
              const daysInMonth = lastDayOfMonth.getDate();
              const firstDayWeekday = firstDayOfMonth.getDay(); // 0 = dimanche, 1 = lundi, etc.
              
              // Ajuster pour que lundi soit 0
              const adjustedFirstDay = firstDayWeekday === 0 ? 6 : firstDayWeekday - 1;
              
              const totalCells = Math.ceil((adjustedFirstDay + daysInMonth) / 7) * 7;
              
              return Array.from({ length: totalCells }, (_, i) => {
                const dayNumber = i - adjustedFirstDay + 1;
                const today = new Date();
                const isToday = dayNumber === today.getDate() && 
                               currentDate.getMonth() === today.getMonth() && 
                               currentDate.getFullYear() === today.getFullYear();
                
                // Celles vides au début
                if (dayNumber < 1) {
                  return <div key={i} className="border-2 rounded-lg h-16 md:h-24 p-1 md:p-2 bg-gray-800 border-gray-700" style={{minHeight: '64px'}}></div>;
                }
                
                // Celles vides à la fin
                if (dayNumber > daysInMonth) {
                  return <div key={i} className="border-2 rounded-lg h-16 md:h-24 p-1 md:p-2 bg-gray-800 border-gray-700" style={{minHeight: '64px'}}></div>;
                }
              
                              // Vérifier s'il y a des trades personnels ou des signaux pour ce jour (comparaison string comme getTradesForDate pour éviter les bugs timezone)
                const dateStrForDay = `${currentDate.getFullYear()}-${String(currentDate.getMonth() + 1).padStart(2, '0')}-${String(dayNumber).padStart(2, '0')}`;
                const dayTrades = (selectedChannel.id === 'trading-journal' || selectedChannel.id === 'journal' || selectedChannel.id === 'tpln-model') ? 
                  getTradesForSelectedAccount.filter(trade => trade.date === dateStrForDay) : [];

                const daySignals = (selectedChannel.id !== 'trading-journal' && selectedChannel.id !== 'journal' && selectedChannel.id !== 'tpln-model') ? 
                  realTimeSignals.filter(signal => {
                    // Utiliser le timestamp original pour déterminer la vraie date
                    const signalDate = new Date(signal.originalTimestamp || signal.timestamp);
                    
                    // Si la date est invalide, ignorer ce signal
                    if (isNaN(signalDate.getTime())) {
                      return false;
                    }
                    
                    const isMatch = signalDate.getDate() === dayNumber && 
                                  signalDate.getMonth() === currentDate.getMonth() && 
                                  signalDate.getFullYear() === currentDate.getFullYear();
                    
                    return isMatch;
                  }) : [];

                // Déterminer la couleur selon les trades ou signaux
                let bgColor = 'bg-gray-700 border-gray-600 text-gray-400'; // No trade par défaut
                let tradeCount = 0;

                if (selectedChannel.id === 'trading-journal' || selectedChannel.id === 'journal' || selectedChannel.id === 'tpln-model') {
                  // Logique pour les trades personnels - basée sur PnL total
                  if (dayTrades.length > 0) {
                    tradeCount = dayTrades.length;
                    
                    // Calculer le PnL total pour ce jour
                    const totalPnL = dayTrades.reduce((total, trade) => {
                      if (trade.pnl) {
                        return total + parsePnL(trade.pnl);
                      }
                      return total;
                    }, 0);
                    
                    // Déterminer la couleur selon le PnL total
                    if (totalPnL > 0) {
                      bgColor = 'calendar-cell-profit'; // PnL positif
                    } else if (totalPnL < 0) {
                      bgColor = 'calendar-cell-loss border-2'; // PnL négatif - rouge pâle (cases calendrier)
                    } else {
                      bgColor = 'bg-blue-500/60 border-blue-400/50 text-white'; // PnL = 0 (BE)
                    }
                  }
                } else {
                  // Logique pour les signaux (calendrier normal) - basée sur PnL
                  if (daySignals.length > 0) {
                    tradeCount = daySignals.length;
                    
                    // Calculer le PnL total pour ce jour
                    const totalPnL = daySignals.reduce((total, signal) => {
                      if (signal.pnl) {
                        return total + parsePnL(signal.pnl);
                      }
                      return total;
                    }, 0);
                    
                    // Déterminer la couleur selon le PnL total
                    if (totalPnL > 0) {
                      bgColor = 'calendar-cell-profit'; // PnL positif
                    } else if (totalPnL < 0) {
                      bgColor = 'calendar-cell-loss border-2'; // PnL négatif - rouge pâle (cases calendrier)
                    } else {
                      bgColor = 'bg-blue-500/60 border-blue-400/50 text-white'; // PnL = 0
                    }
                  }
                }
              
              return (
                  <div 
                    key={i} 
                    onClick={(e) => {
                      try {
                        e.preventDefault();
                        e.stopPropagation();
                        
                        const clickedDate = new Date(currentDate.getFullYear(), currentDate.getMonth(), dayNumber);
                        
                        if (selectedChannel.id === 'trading-journal' || selectedChannel.id === 'journal' || selectedChannel.id === 'tpln-model') {
                          setSelectedDate(clickedDate);
                          
                          // Ouvrir le popup des trades (toujours, même s'il n'y en a pas)
                          const tradesForDate = getTradesForDate(clickedDate);
                          console.log('Clic sur jour:', dayNumber, 'Trades trouvés:', tradesForDate.length);

                          setSelectedTradesDate(clickedDate);
                          setModalFullTrades(tradesForDate);
                          setShowTradesModal(true);
                          // Lazy-load full trade data (avec images) en arrière-plan
                          if (tradesForDate.length > 0) {
                            Promise.all(tradesForDate.map(t => getPersonalTradeById(t.id))).then(full => {
                              setModalFullTrades(full.filter(Boolean) as PersonalTrade[]);
                            });
                          }
                        } else {
                          // Ouvrir le popup des signaux si il y en a
                          const signalsForDate = getSignalsForDate(clickedDate);
                          if (signalsForDate.length > 0) {
                            setSelectedSignalsDate(clickedDate);
                            setShowSignalsModal(true);
                          }
                        }
                      } catch (error) {
                        console.error('Erreur lors du clic sur le jour:', error);
                        console.error('Erreur lors du clic sur le jour:', error);
                      }
                    }}
                    className={`
                    border-2 rounded-lg h-16 md:h-24 p-1 md:p-2 cursor-pointer transition-all hover:shadow-md relative
                      ${bgColor}
                    ${isToday ? 'ring-2 ring-blue-400' : ''}
                      ${(selectedChannel.id === 'trading-journal' || selectedChannel.id === 'journal' || selectedChannel.id === 'tpln-model') && selectedDate && 
                        selectedDate.getDate() === dayNumber && 
                        selectedDate.getMonth() === currentDate.getMonth() && 
                        selectedDate.getFullYear() === currentDate.getFullYear() 
                        ? 'ring-2 ring-purple-400' : ''}
                  `}
                    style={{minHeight: '64px'}}>
                  <div className="flex flex-col h-full justify-between">
                      <div className="text-xs md:text-sm font-semibold">{dayNumber}</div>
                      {(() => {
                        let totalPnL = 0;
                        let tradeCount = 0;
                        if (selectedChannel.id === 'trading-journal' || selectedChannel.id === 'journal' || selectedChannel.id === 'tpln-model') {
                          const dayTrades = getTradesForSelectedAccount.filter(trade => trade.date === dateStrForDay);
                          tradeCount = dayTrades.length;
                          totalPnL = dayTrades.reduce((total, trade) => {
                            if (trade.pnl) {
                              return total + parsePnL(trade.pnl);
                            }
                            return total;
                          }, 0);
                        } else {
                          // Pour les signaux - utiliser allSignalsForStats qui contient TOUS les signaux
                          const daySignals = allSignalsForStats.filter(signal => {
                            const signalDate = new Date(signal.originalTimestamp || signal.timestamp);
                            return signalDate.getDate() === dayNumber && 
                                   signalDate.getMonth() === currentDate.getMonth() && 
                                   signalDate.getFullYear() === currentDate.getFullYear();
                          });
                          tradeCount = daySignals.length;
                          totalPnL = daySignals.reduce((total, signal) => {
                            if (signal.pnl) {
                              return total + parsePnL(signal.pnl);
                            }
                            return total;
                          }, 0);
                        }
                        const dayDate = new Date(currentDate.getFullYear(), currentDate.getMonth(), dayNumber);
                        const noteMoy = (selectedChannel.id === 'trading-journal' || selectedChannel.id === 'journal' || selectedChannel.id === 'tpln-model') ? getNoteMoyenneForDate(dayDate) : null;
                        const discColor = noteMoy != null ? getDisciplineColorForScore(noteMoy) : null;
                        const discTitle = noteMoy != null ? getDisciplineLabelForScore(noteMoy) : '';
                        return (
                          <>
                            <div className="flex flex-col items-center space-y-1">
                              {totalPnL !== 0 && (
                                <div className="text-xs font-bold text-center">
                                  {selectedChannel.id === 'calendrier'
                                    ? `${totalPnL > 0 ? '+' : ''}${totalPnL % 1 === 0 ? totalPnL : totalPnL.toFixed(1)}R`
                                    : `$${totalPnL.toFixed(0)}`}
                                </div>
                              )}
                              {tradeCount > 0 && (
                                <div className="text-xs font-bold text-right self-end">
                                  {tradeCount}
                                </div>
                              )}
                            </div>
                            {noteMoy !== null && (
                              <div
                                className={`absolute bottom-1 left-1 text-xs font-bold ${discColor === 'green' ? 'text-green-100' : discColor === 'yellow' ? 'text-yellow-400' : 'text-red-400'}`}
                                title={`Étoile discipline (sur 5): ${noteMoy} – ${discTitle}`}
                              >
                                ★ {noteMoy}
                              </div>
                            )}
                          </>
                        );
                      })()}
                  </div>
                </div>
              );
              });
            })()}
            </div>

          {/* Légende - directement sous le calendrier pour journal perso */}
          {(selectedChannel.id === 'trading-journal' || selectedChannel.id === 'journal' || selectedChannel.id === 'tpln-model') && (
            <div className="flex items-center justify-center gap-3 mt-4 pt-3" style={{ borderTop: '1px solid var(--border-color)' }}>
              <div className="flex items-center gap-1">
                <div className="w-3 h-3 rounded" style={{ background: 'rgba(134,239,172,0.5)', border: '1px solid rgba(134,239,172,0.4)' }}></div>
                <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>WIN</span>
              </div>
              <div className="flex items-center gap-1">
                <div className="w-3 h-3 rounded" style={{ background: 'rgba(217,115,115,0.6)', border: '1px solid rgba(217,115,115,0.5)' }}></div>
                <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>LOSS</span>
              </div>
              <div className="flex items-center gap-1">
                <div className="w-3 h-3 rounded" style={{ background: 'rgba(59,130,246,0.6)', border: '1px solid rgba(96,165,250,0.5)' }}></div>
                <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>BREAK</span>
              </div>
              <div className="flex items-center gap-1">
                <div className="w-3 h-3 rounded" style={{ background: 'var(--bg-tertiary)', border: '1px solid var(--border-color)' }}></div>
                <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>NO TRADE</span>
              </div>
              <div className="flex items-center gap-1">
                <div className="w-3 h-3 rounded" style={{ border: '2px solid #60a5fa' }}></div>
                <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>Today</span>
              </div>
            </div>
          )}

          {selectedChannel.id !== 'trading-journal' && selectedChannel.id !== 'journal' && selectedChannel.id !== 'tpln-model' && (
            <>
              <div className="mt-6 pt-4 flex items-center justify-center gap-3" style={{ borderTop: '1px solid var(--border-color)' }}>
                <div className="flex items-center gap-2 text-xs">
                  <span className="inline-flex items-center justify-center w-3 h-3 rounded" style={{ background: 'rgba(134,239,172,0.5)', border: '1px solid rgba(134,239,172,0.4)' }}></span>
                  <span style={{ color: 'var(--text-secondary)' }}>WIN</span>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <span className="inline-flex items-center justify-center w-3 h-3 rounded" style={{ background: 'rgba(217,115,115,0.6)', border: '1px solid rgba(217,115,115,0.5)' }}></span>
                  <span style={{ color: 'var(--text-secondary)' }}>LOSS</span>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <span className="inline-flex items-center justify-center w-3 h-3 rounded" style={{ background: 'rgba(59,130,246,0.6)', border: '1px solid rgba(96,165,250,0.5)' }}></span>
                  <span style={{ color: 'var(--text-secondary)' }}>BREAK</span>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <span className="inline-flex items-center justify-center w-3 h-3 rounded" style={{ background: 'var(--bg-tertiary)', border: '1px solid var(--border-color)' }}></span>
                  <span style={{ color: 'var(--text-secondary)' }}>NO TRADE</span>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <span className="inline-flex items-center justify-center w-3 h-3 rounded" style={{ border: '2px solid #60a5fa' }}></span>
                  <span style={{ color: 'var(--text-secondary)' }}>Today</span>
                </div>
              </div>

              {lossAnalysisStateForSignals.totalLosses > 0 && (
                <div className="bg-gray-700 rounded-lg p-4 mt-4">
                  <h4 className="text-base font-medium text-loss mb-4">📊 Analyse des Pertes</h4>
                  <div className="space-y-3">
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-400">Total pertes:</span>
                      <span className="text-loss font-medium">{lossAnalysisStateForSignals.totalLosses}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-400">P&L total pertes:</span>
                      <span className="text-loss font-medium">${lossAnalysisStateForSignals.totalLossPnl}</span>
                    </div>
                    {lossAnalysisStateForSignals.reasons.length > 0 ? (
                      <div className="mt-3">
                        <div className="text-xs text-gray-500 mb-2">Raisons des pertes:</div>
                        <div className="space-y-2">
                          {lossAnalysisStateForSignals.reasons.map((reason) => (
                            <div key={reason.reason} className="flex justify-between text-sm">
                              <span className="text-gray-300">{getCustomLossReasonLabel(reason.reason)}</span>
                              <span className="text-loss font-medium">{reason.count} ({reason.percentage}%)</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="text-xs text-gray-500 italic">
                        Ajoute des raisons aux pertes pour voir l'analyse
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
        {/* Panneau des statistiques */}
        <div className="w-full lg:w-80 bg-gray-800 rounded-xl p-4 md:p-6" style={{ paddingTop: 'calc(1rem + 1cm - 1mm)', paddingBottom: 'calc(1rem - 0.5cm)' }} key={`stats-${selectedAccount}-${currentDate.getMonth()}-${currentDate.getFullYear()}-${statsUpdateTrigger}`}>
          {/* Mois / Jour - uniquement Journal perso et TPLN model */}
          {(selectedChannel.id === 'trading-journal' || selectedChannel.id === 'journal' || selectedChannel.id === 'tpln-model') && (
            <div className="flex gap-2 mb-4">
              <button
                type="button"
                onClick={() => setStatsPeriod('mois')}
                className={`flex-1 py-2 rounded-lg text-sm font-medium ${statsPeriod === 'mois' ? 'bg-gray-600 text-white' : 'bg-gray-600 text-gray-300 hover:bg-gray-500'}`}
              >
                Mois
              </button>
              <button
                type="button"
                onClick={() => setStatsPeriod('jour')}
                className={`flex-1 py-2 rounded-lg text-sm font-medium ${statsPeriod === 'jour' ? 'bg-gray-600 text-white' : 'bg-gray-600 text-gray-300 hover:bg-gray-500'}`}
              >
                Jour
              </button>
            </div>
          )}
          {/* Métriques principales */}
          <div className="space-y-2 mb-8">
            {/* PnL (Journal perso - tous comptes ou compte sélectionné) */}
            {(selectedChannel.id === 'trading-journal' || selectedChannel.id === 'journal') && activeJournalButton !== 'tpln' && (() => {
              // Si un jour est sélectionné (modal ouvert), afficher le PnL de ce jour
              const isDaySelected = showTradesModal && selectedTradesDate != null;
              const tradesForDay = isDaySelected ? getTradesForDate(selectedTradesDate) : [];
              const dayPnl = tradesForDay.reduce((sum, t) => sum + parsePnL(t.pnl || '0'), 0);
              
              const displayPnl = isDaySelected ? dayPnl : calculateTotalPnLTradesForDisplay();
              const scopeLabel = selectedAccount === 'Tous les comptes' ? ' (tous comptes)' : '';
              const displayLabel = isDaySelected
                ? `PnL (ce jour)${scopeLabel}`
                : (statsPeriod === 'jour' ? `P&L du jour${scopeLabel}` : `PnL${scopeLabel}`);
              
              return (
                <div className={`border rounded-lg p-4 border ${
                  displayPnl >= 0 ? 'bg-green-200/20 border-green-200/30' : 'bg-loss/20 border-loss/30'
                }`}>
                  <div className={`text-sm mb-1 ${
                    displayPnl >= 0 ? 'text-green-100' : 'text-loss'
                  }`}>
                    {displayLabel}
                  </div>
                  <div className={`text-2xl font-bold ${
                    displayPnl >= 0 ? 'text-green-100' : 'text-loss'
                  }`}>
                    {displayPnl >= 0 ? '+' : ''}${displayPnl}
                  </div>
                </div>
              );
            })()}

            {/* Résultat (somme des R du mois) - Journal Signaux uniquement */}
            {selectedChannel.id === 'calendrier' && (() => {
              const totalR = calculateTotalPnLForMonth();
              const isPositive = totalR >= 0;
              return (
                <div className={`border rounded-lg p-4 ${isPositive ? 'bg-green-200/20 border-green-200/30' : 'bg-loss/20 border-loss/30'}`}>
                  <div className={`text-sm mb-1 ${isPositive ? 'text-green-100' : 'text-loss'}`}>Résultat</div>
                  <div className={`text-2xl font-bold ${isPositive ? 'text-green-100' : 'text-loss'}`}>
                    {isPositive ? '+' : ''}{totalR % 1 === 0 ? totalR : totalR.toFixed(1)}R
                  </div>
                </div>
              );
            })()}

            {/* Win Rate */}
            <div className="rounded-lg py-1 px-4 border flex items-center justify-between" style={{ background: 'rgba(59,130,246,0.12)', borderColor: 'rgba(59,130,246,0.35)' }}>
              <div className="flex-1">
                <div className="text-sm font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>Win Rate</div>
                <div className="text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>
                  {(selectedChannel.id === 'trading-journal' || selectedChannel.id === 'journal' || selectedChannel.id === 'tpln-model') ? calculateWinRateTradesForDisplay() : calculateWinRateForMonth()}%
                </div>
              </div>
              <div style={{ marginLeft: '-4cm' }}>
                <WinRateGauge
                  {...((selectedChannel.id === 'trading-journal' || selectedChannel.id === 'journal' || selectedChannel.id === 'tpln-model') ? getWinsAndLossesTradesForDisplay() : getWinsAndLossesForMonth())}
                />
              </div>
            </div>

            {/* Profit Factor (pas sur TPLN model, ni TPLN button, ni Journal Signaux) */}
            {(selectedChannel.id === 'trading-journal' || selectedChannel.id === 'journal') && activeJournalButton !== 'tpln' && (
            <div className="bg-gray-700 rounded-lg p-4 border border-gray-600 flex items-center justify-between">
              <div className="flex-1">
                <div className="text-sm text-gray-400 mb-1 flex items-center gap-1">
                  Profit Factor
                  <div className="group relative">
                    <span className="text-gray-400 cursor-help">?</span>
                    <div className="absolute left-0 bottom-full mb-2 w-48 p-2 bg-gray-800 text-xs text-white rounded opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-10 border border-gray-600">
                      Ratio gains totaux<br />sur pertes totales
                    </div>
                  </div>
                </div>
                <div className="text-2xl font-bold text-white">
                  {((selectedChannel.id === 'trading-journal' || selectedChannel.id === 'journal') ? 
                    (() => {
                      const { totalWins, totalLosses } = getProfitFactorDataTradesForDisplay();
                      return totalLosses > 0 ? (totalWins / totalLosses).toFixed(2) : totalWins > 0 ? '∞' : '0.00';
                    })() :
                    (() => {
                      const { totalWins, totalLosses } = getProfitFactorDataForMonth();
                      return totalLosses > 0 ? (totalWins / totalLosses).toFixed(2) : totalWins > 0 ? '∞' : '0.00';
                    })())
                  }
                </div>
              </div>
              <ProfitFactorGauge 
                {...((selectedChannel.id === 'trading-journal' || selectedChannel.id === 'journal') ? getProfitFactorDataTradesForDisplay() : getProfitFactorDataForMonth())} 
              />
            </div>
            )}
            
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-gray-700 rounded-lg p-3 border border-gray-600">
                <div className="text-xs text-gray-400 mb-1">Trade auj</div>
                <div className="text-lg font-bold text-blue-400">
                  {(selectedChannel.id === 'trading-journal' || selectedChannel.id === 'journal' || selectedChannel.id === 'tpln-model') ? getTodayTradesForMonth().length : getTodaySignalsForMonth()}
                </div>
              </div>
              <div className="bg-gray-700 rounded-lg p-3 border border-gray-600">
                <div className="text-xs text-gray-400 mb-1">Trade ce mois</div>
                <div className="text-lg font-bold text-white">
                  {(selectedChannel.id === 'trading-journal' || selectedChannel.id === 'journal' || selectedChannel.id === 'tpln-model') ? getThisMonthTradesForMonth().length : getThisMonthSignalsForMonth()}
                </div>
              </div>
            </div>
            
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-gray-700 rounded-lg p-3 border border-gray-600">
                <div className="text-xs text-gray-400 mb-1">Avg Win</div>
                <div className="text-lg font-bold" style={{ color: '#22c55e' }}>
                  {(selectedChannel.id === 'trading-journal' || selectedChannel.id === 'journal' || selectedChannel.id === 'tpln-model') ?
                    (calculateAvgWinTradesForDisplay() > 0 ? `+$${calculateAvgWinTradesForDisplay()}` : '-') :
                    (() => {
                      const monthWins = realTimeSignals.filter(s => {
                        const d = new Date(s.originalTimestamp || s.timestamp);
                        return s.status === 'WIN' && s.pnl && d.getMonth() === currentDate.getMonth() && d.getFullYear() === currentDate.getFullYear();
                      });
                      if (monthWins.length === 0) return '-';
                      const avg = monthWins.reduce((sum, s) => sum + parsePnL(s.pnl || '0'), 0) / monthWins.length;
                      return `+${avg.toFixed(1)}R`;
                    })()
                  }
                </div>
              </div>
              <div className="bg-gray-700 rounded-lg p-3 border border-gray-600">
                <div className="text-xs text-gray-400 mb-1">Avg Loss</div>
                <div className="text-lg font-bold text-loss">
                  {(selectedChannel.id === 'trading-journal' || selectedChannel.id === 'journal' || selectedChannel.id === 'tpln-model') ?
                    (calculateAvgLossTradesForDisplay() > 0 ? `-$${calculateAvgLossTradesForDisplay()}` : '-') :
                    (() => {
                      const monthLosses = realTimeSignals.filter(s => {
                        const d = new Date(s.originalTimestamp || s.timestamp);
                        return s.status === 'LOSS' && s.pnl && d.getMonth() === currentDate.getMonth() && d.getFullYear() === currentDate.getFullYear();
                      });
                      if (monthLosses.length === 0) return '-';
                      const avg = Math.abs(monthLosses.reduce((sum, s) => sum + parsePnL(s.pnl || '0'), 0) / monthLosses.length);
                      return `-${avg.toFixed(1)}R`;
                    })()
                  }
                </div>
              </div>
            </div>

            {/* Perf par session (taux de réussite %): sous Avg Win - Asian/London | NY AM/NY PM */}
            {(selectedChannel.id === 'trading-journal' || selectedChannel.id === 'journal' || selectedChannel.id === 'tpln-model') && (
            <div className="bg-gray-700 rounded-lg p-4 border border-gray-600 grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-2">
                <div>
                  <div className="text-xs text-gray-400 mb-0.5">Asian</div>
                  <div className="text-base font-bold text-white">
                    {getWinRateForSessionDisplay(['18h', 'Open Asian']) !== null ? `${getWinRateForSessionDisplay(['18h', 'Open Asian'])}%` : '–'}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-gray-400 mb-0.5">London</div>
                  <div className="text-base font-bold text-white">
                    {getWinRateForSessionDisplay(['London']) !== null ? `${getWinRateForSessionDisplay(['London'])}%` : '–'}
                  </div>
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <div>
                  <div className="text-xs text-gray-400 mb-0.5">NY AM</div>
                  <div className="text-base font-bold text-white">
                    {getWinRateForSessionDisplay(['NY AM']) !== null ? `${getWinRateForSessionDisplay(['NY AM'])}%` : '–'}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-gray-400 mb-0.5">NY PM</div>
                  <div className="text-base font-bold text-white">
                    {getWinRateForSessionDisplay(['NY PM']) !== null ? `${getWinRateForSessionDisplay(['NY PM'])}%` : '–'}
                  </div>
                </div>
              </div>
            </div>
            )}

            {/* Raisons des SL (trades du mois) - sous Avg Win/Loss et sessions */}
            {(selectedChannel.id === 'trading-journal' || selectedChannel.id === 'journal' || selectedChannel.id === 'tpln-model') && lossAnalysisState.totalLosses > 0 && (
              <div className="bg-gray-700 rounded-lg p-4 border border-gray-600 mt-4">
                <h4 className="text-sm font-semibold text-loss mb-3">Raisons des SL</h4>
                <div className="flex justify-between text-sm mb-2">
                  <span className="text-gray-400">Pertes ce mois:</span>
                  <span className="text-loss font-medium">{lossAnalysisState.totalLosses} trades</span>
                </div>
                <div className="flex justify-between text-sm mb-3">
                  <span className="text-gray-400">PnL total:</span>
                  <span className="text-loss font-medium">${Math.round(lossAnalysisState.totalLossPnl)}</span>
                </div>
                {lossAnalysisState.reasons.length > 0 ? (
                  <div className="space-y-2">
                    {lossAnalysisState.reasons.map((r) => (
                      <div key={r.reason} className="flex justify-between text-sm">
                        <span className="text-gray-300">{getCustomLossReasonLabel(r.reason)}</span>
                        <span className="text-loss font-medium">{r.count} ({r.percentage}%)</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-xs text-gray-500 italic">Aucune raison renseignée</div>
                )}
              </div>
            )}

          </div>

          {/* Résumé hebdomadaire */}
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-widest mb-3" style={{ color: 'var(--text-muted)' }}>Weekly Breakdown</h4>
            <div className="space-y-1">
              {((selectedChannel.id === 'trading-journal' || selectedChannel.id === 'journal' || selectedChannel.id === 'tpln-model') ? getWeeklyBreakdownTradesForMonth() : getWeeklyBreakdownForMonth()).map((weekData, index) => (
                <div
                  key={index}
                  onClick={() => { setSelectedWeek(weekData.weekNum); setShowWeekSignalsModal(true); }}
                  className="flex items-center justify-between px-3 py-2 rounded-lg cursor-pointer transition-all duration-150"
                  style={{
                    borderLeft: `3px solid ${weekData.isCurrentWeek ? '#3b82f6' : weekData.pnl > 0 ? '#22c55e' : weekData.pnl < 0 ? 'var(--loss-color)' : 'var(--border-color)'}`,
                    background: weekData.isCurrentWeek ? 'rgba(59,130,246,0.07)' : 'var(--bg-secondary)',
                  }}
                  onMouseEnter={e => (e.currentTarget.style.background = weekData.isCurrentWeek ? 'rgba(59,130,246,0.13)' : 'var(--bg-tertiary)')}
                  onMouseLeave={e => (e.currentTarget.style.background = weekData.isCurrentWeek ? 'rgba(59,130,246,0.07)' : 'var(--bg-secondary)')}
                >
                  {/* Label */}
                  <span className="text-xs font-semibold" style={{ color: weekData.isCurrentWeek ? '#3b82f6' : 'var(--text-secondary)', minWidth: 44 }}>
                    {weekData.week}
                  </span>

                  {/* W/L pills */}
                  <div className="flex items-center gap-1 flex-1 justify-center">
                    {weekData.wins === 0 && weekData.losses === 0 ? (
                      <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>—</span>
                    ) : (
                      <>
                        {weekData.wins > 0 && (
                          <span style={{ fontSize: 10, fontWeight: 700, padding: '1px 7px', borderRadius: 20, background: 'rgba(34,197,94,0.15)', color: '#22c55e' }}>
                            {weekData.wins}W
                          </span>
                        )}
                        {weekData.losses > 0 && (
                          <span style={{ fontSize: 10, fontWeight: 700, padding: '1px 7px', borderRadius: 20, background: 'rgba(211,115,115,0.15)', color: 'var(--loss-color)' }}>
                            {weekData.losses}L
                          </span>
                        )}
                      </>
                    )}
                  </div>

                  {/* PnL / R */}
                  <span style={{
                    fontSize: 11, fontWeight: 700, minWidth: 52, textAlign: 'right',
                    color: weekData.pnl > 0 ? '#22c55e' : weekData.pnl < 0 ? 'var(--loss-color)' : 'var(--text-muted)'
                  }}>
                    {weekData.pnl !== 0
                      ? selectedChannel.id === 'calendrier'
                        ? `${weekData.pnl > 0 ? '+' : ''}${weekData.pnl % 1 === 0 ? weekData.pnl : weekData.pnl.toFixed(1)}R`
                        : `${weekData.pnl > 0 ? '+' : ''}$${weekData.pnl}`
                      : ''}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Solde du compte - Journal perso uniquement (pas TPLN ni Tous les comptes) */}
          {(selectedChannel.id === 'trading-journal' || selectedChannel.id === 'journal') && activeJournalButton !== 'tpln' && selectedAccount !== 'Tous les comptes' && (
            <div className="mt-4">
              <div className="p-3 bg-gray-800 rounded-lg border border-gray-600">
                <div className="flex items-center justify-between mb-2">
                  <h4 className="text-xs font-medium text-gray-300">Solde du compte</h4>
                  <div className={`text-base font-bold ${
                    calculateAccountBalance() >= (tradingAccounts.find(acc => acc.account_name === selectedAccount)?.initial_balance || 0) 
                      ? 'text-green-100' : 'text-loss'
                  }`}>
                    ${calculateAccountBalance().toFixed(2)}
                  </div>
                </div>
                <p className="text-xs text-gray-400">{selectedAccount}</p>
                <div className="mt-2 space-y-1">
                  <div className="text-xs text-gray-400">
                    Balance initiale: ${(() => {
                      const account = tradingAccounts.find(acc => acc.account_name === selectedAccount);
                      let initialBalance = account?.initial_balance || 0;
                      if (!initialBalance) {
                        const savedBalances = localStorage.getItem('accountBalances');
                        if (savedBalances) {
                          const balances = JSON.parse(savedBalances);
                          initialBalance = balances[selectedAccount] || 0;
                        }
                      }
                      return initialBalance.toFixed(2);
                    })()}
                  </div>
                  <div className="text-xs text-gray-400">
                    Stop-loss: ${(() => {
                      const stopLoss = calculateTrailingStopLoss();
                      return stopLoss.currentStopLoss?.toFixed(2) || 'Non défini';
                    })()}
                  </div>
                  <div className="text-xs text-gray-400">
                    Marge de sécurité: ${(() => {
                      const stopLoss = calculateTrailingStopLoss();
                      return stopLoss.remaining?.toFixed(2) || 'N/A';
                    })()}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Courbe P&L - Journal perso uniquement */}
          {(selectedChannel.id === 'trading-journal' || selectedChannel.id === 'journal') && activeJournalButton !== 'tpln' && dailyPnLChartData.length > 0 && (
            <div className="mt-4">
              <DailyPnLChart 
                data={dailyPnLChartData} 
                height={250} 
                initialBalance={selectedAccount !== 'Tous les comptes' ? (tradingAccounts.find(acc => acc.account_name === selectedAccount)?.initial_balance ?? (() => { try { const s = localStorage.getItem('accountBalances'); return s ? JSON.parse(s)[selectedAccount] : undefined; } catch { return undefined; } })()) : undefined} 
              />
            </div>
          )}

          {/* Boutons Tous les WIN / LOSS / Tableau - tout en bas, en colonne */}
          {(selectedChannel.id === 'trading-journal' || selectedChannel.id === 'journal' || selectedChannel.id === 'tpln-model' || selectedChannel.id === 'calendrier') && (
            <div className="flex flex-col gap-2 mt-6 mb-10">
              <button
                onClick={() => {
                  setWinsLossFilter('WIN');
                  setWinsLossTradeIndex(0);
                  setShowWinsLossModal(true);
                }}
                className="w-full px-3 py-2.5 rounded-lg transition-colors text-sm font-semibold flex items-center justify-between"
                style={{ background: 'rgba(34,197,94,0.12)', border: '1px solid rgba(34,197,94,0.35)', color: '#22c55e' }}
                onMouseEnter={e => (e.currentTarget.style.background = 'rgba(34,197,94,0.22)')}
                onMouseLeave={e => (e.currentTarget.style.background = 'rgba(34,197,94,0.12)')}
              >
                <span>📈 Tous les WIN</span>
                <span className="text-xs opacity-75 font-bold">{selectedChannel.id === 'calendrier' ? signals.filter(s => s.status === 'WIN' && s.channel_id === 'calendrier').length : getTradesForSelectedAccount.filter(t => t.status === 'WIN').length}</span>
              </button>
              <button
                onClick={() => {
                  setWinsLossFilter('LOSS');
                  setWinsLossTradeIndex(0);
                  setShowWinsLossModal(true);
                }}
                className="w-full px-3 py-2.5 rounded-lg transition-colors text-sm font-semibold flex items-center justify-between"
                style={{ background: 'rgba(211,115,115,0.12)', border: '1px solid rgba(211,115,115,0.35)', color: 'var(--loss-color)' }}
                onMouseEnter={e => (e.currentTarget.style.background = 'rgba(211,115,115,0.22)')}
                onMouseLeave={e => (e.currentTarget.style.background = 'rgba(211,115,115,0.12)')}
              >
                <span>📉 Tous les LOSS</span>
                <span className="text-xs opacity-75 font-bold">{selectedChannel.id === 'calendrier' ? signals.filter(s => s.status === 'LOSS' && s.channel_id === 'calendrier').length : getTradesForSelectedAccount.filter(t => t.status === 'LOSS').length}</span>
              </button>
              <button
                onClick={() => {
                  setWinsLossFilter('BE');
                  setWinsLossTradeIndex(0);
                  setShowWinsLossModal(true);
                }}
                className="w-full px-3 py-2.5 rounded-lg transition-colors text-sm font-semibold flex items-center justify-between"
                style={{ background: 'rgba(59,130,246,0.12)', border: '1px solid rgba(59,130,246,0.35)', color: '#3b82f6' }}
                onMouseEnter={e => (e.currentTarget.style.background = 'rgba(59,130,246,0.22)')}
                onMouseLeave={e => (e.currentTarget.style.background = 'rgba(59,130,246,0.12)')}
              >
                <span>🔵 Tous les BE</span>
                <span className="text-xs opacity-75 font-bold">{selectedChannel.id === 'calendrier' ? signals.filter(s => s.status === 'BE' && s.channel_id === 'calendrier').length : getTradesForSelectedAccount.filter(t => t.status === 'BE').length}</span>
              </button>
              <button
                onClick={() => setShowPerformanceTableModal(true)}
                className="w-full px-3 py-2.5 rounded-lg transition-colors text-sm font-semibold"
                style={{ background: 'var(--bg-tertiary)', border: '1px solid var(--border-color)', color: 'var(--text-secondary)' }}
                onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg-hover)')}
                onMouseLeave={e => (e.currentTarget.style.background = 'var(--bg-tertiary)')}
              >
                📊 Tableau de performance
              </button>
            </div>
          )}
          
          {/* Espace supplémentaire en bas pour éviter que la dernière ligne soit cachée */}
          <div className="h-24 md:h-32"></div>
        </div>
      </div>
    </div>
  );
  };



  return (
    <div className="h-screen w-full overflow-hidden flex" style={{ paddingTop: '0px', background: 'var(--bg-primary)', color: 'var(--text-primary)', minHeight: '100vh' }}>
      <SupportPoller
        userId={user?.id || 'guest'}
        isOnSupportChannel={selectedChannel.id === 'support'}
        onNewAdminMessage={() => setSupportUnread(true)}
      />
      {/* Support Paywall Modal */}
      {showSupportPaywall && (
        <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center p-0 md:p-4" style={{ background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(4px)' }} onClick={() => setShowSupportPaywall(false)}>
          <div className="w-full md:max-w-md rounded-t-3xl md:rounded-2xl overflow-hidden shadow-2xl" onClick={e => e.stopPropagation()} style={{ background: '#0f0a00', border: '1px solid rgba(201,168,76,0.4)', boxShadow: '0 0 60px rgba(201,168,76,0.1)' }}>
            {/* Header gradient */}
            <div style={{ background: 'linear-gradient(135deg, #1a1200 0%, #2d1f00 50%, #1a1200 100%)', padding: '32px 28px 24px', position: 'relative', overflow: 'hidden' }}>
              <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(ellipse at 50% 0%, rgba(201,168,76,0.15) 0%, transparent 70%)' }} />
              <div style={{ position: 'relative' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div style={{ width: 40, height: 40, borderRadius: '50%', background: 'rgba(201,168,76,0.15)', border: '1.5px solid rgba(201,168,76,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#c9a84c" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
                    </div>
                    <div>
                      <div style={{ fontSize: 11, color: '#c9a84c', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase' }}>Premium</div>
                      <div style={{ fontSize: 17, fontWeight: 800, color: '#fff' }}>Support prioritaire</div>
                    </div>
                  </div>
                  <button onClick={() => setShowSupportPaywall(false)} style={{ background: 'rgba(255,255,255,0.08)', border: 'none', borderRadius: '50%', width: 32, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: '#9ca3af' }}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                  </button>
                </div>
                <p style={{ fontSize: 14, color: '#d1a84a', lineHeight: 1.5 }}>Accède au chat direct avec le formateur, inclus dans la formule Premium.</p>
              </div>
            </div>
            {/* Features */}
            <div style={{ padding: '20px 28px' }}>
              {[
                { svg: <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#c9a84c" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>, text: 'Chat privé direct avec le formateur' },
                { svg: <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#c9a84c" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>, text: 'Réponse en moins de 24h garantie' },
                { svg: <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#c9a84c" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg>, text: 'Sessions vidéo 1:1 incluses' },
                { svg: <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#c9a84c" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>, text: 'Suivi personnalisé de ton trading' },
              ].map(({ svg, text }) => (
                <div key={text} style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
                  <div style={{ width: 36, height: 36, borderRadius: 10, background: 'rgba(201,168,76,0.08)', border: '1px solid rgba(201,168,76,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{svg}</div>
                  <span style={{ fontSize: 14, color: '#d1a84a', fontWeight: 500 }}>{text}</span>
                </div>
              ))}
              <div style={{ marginTop: 8, padding: '12px 16px', background: 'rgba(201,168,76,0.06)', borderRadius: 12, border: '1px solid rgba(201,168,76,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div>
                  <div style={{ fontSize: 12, color: '#9ca3af' }}>Formule Premium</div>
                  <div style={{ fontSize: 22, fontWeight: 800, color: '#c9a84c' }}>69€<span style={{ fontSize: 13, fontWeight: 500, color: '#9ca3af' }}>/mois</span></div>
                </div>
                <div style={{ fontSize: 12, color: '#a07830', textAlign: 'right' }}>
                  <div>ou 57€/mois</div>
                  <div>en annuel</div>
                </div>
              </div>
            </div>
            {/* CTA */}
            <div style={{ padding: '0 28px 32px' }}>
              <button
                onClick={() => { setShowSupportPaywall(false); window.location.href = '/premium'; }}
                style={{ width: '100%', padding: '15px', borderRadius: 14, background: 'linear-gradient(135deg, #c9a84c, #a07830)', border: 'none', color: '#000', fontWeight: 800, fontSize: 16, cursor: 'pointer', letterSpacing: '0.02em', boxShadow: '0 4px 20px rgba(201,168,76,0.35)' }}
              >
                Passer Premium →
              </button>
              <button onClick={() => setShowSupportPaywall(false)} style={{ width: '100%', marginTop: 10, padding: '12px', background: 'none', border: 'none', color: '#6b7280', fontSize: 14, cursor: 'pointer' }}>
                Pas maintenant
              </button>
            </div>
          </div>
        </div>
      )}

      {showMonCompte && (
        <MonCompteModal
          onClose={() => setShowMonCompte(false)}
          username={currentUsername || ''}
          email={user?.email || ''}
          plan={userPlan}
          profileImage={profileImage}
          notificationsEnabled={notificationsEnabled}
          onLogout={() => { setShowMonCompte(false); handleLogout(); }}
          onToggleNotifications={handleToggleNotifications}
          onNavigateToSupport={() => { setShowMonCompte(false); handleChannelChange('support', 'support'); }}
          onUpdateUsername={async (name: string) => { await updateUserProfile(name, undefined, 'user'); setCurrentUsername(name); }}
          onUpdatePhoto={(file: File) => { const evt = { target: { files: [file] } } as any; handleProfileImageChange(evt); }}
        />
      )}
      {/* Desktop Sidebar */}
      <div className="hidden md:flex w-56 min-w-56 flex-shrink-0 flex-col" style={{ background: 'var(--bg-secondary)', borderRight: '1px solid var(--border-color)' }}>
        <div className="p-4 border-b" style={{ borderColor: 'var(--border-color)' }}>
          <div className="flex items-center gap-3">
            <label className="cursor-pointer">
              <input
                type="file"
                onChange={handleProfileImageChange}
                className="hidden"
                accept="image/*"
              />
              <div className="h-8 w-8 bg-blue-500 rounded-full flex items-center justify-center text-sm overflow-hidden">
                {profileImage ? (
                  <img src={profileImage} alt="Profile" className="w-full h-full object-cover" />
                ) : (
                  'TT'
                )}
            </div>
            </label>
            <div className="flex-1">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setShowMonCompte(true)}
                  className="p-1 rounded-full hover:bg-gray-600 transition-colors text-gray-400 hover:text-white"
                  title="Mon compte"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>
                  </svg>
                </button>
                <div>
                  <p
                    className="text-sm font-medium cursor-pointer hover:text-blue-300 transition-colors"
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setUsernameInput(currentUsername || '');
                      setIsEditingUsername(true);
                    }}
                    onTouchStart={(e) => {
                      const timeout = setTimeout(() => {
                        setUsernameInput(currentUsername || '');
                        setIsEditingUsername(true);
                      }, 500);
                      e.currentTarget.dataset.timeout = timeout;
                    }}
                    onTouchEnd={(e) => {
                      const timeout = e.currentTarget.dataset.timeout;
                      if (timeout) {
                        clearTimeout(timeout);
                        delete e.currentTarget.dataset.timeout;
                      }
                    }}
                    title="Clic droit ou appui long pour modifier"
                  >
                    {isEditingUsername ? (
                      <input
                        type="text"
                        value={usernameInput}
                        onChange={(e) => setUsernameInput(e.target.value)}
                        className="bg-gray-700 text-white text-sm px-2 py-1 rounded border border-gray-600 w-24"
                        autoFocus
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            handleUsernameEdit();
                          } else if (e.key === 'Escape') {
                            handleUsernameCancel();
                          }
                        }}
                      />
                    ) : (
                      currentUsername || 'Chargement...'
                    )}
                  </p>
                  <p className="text-xs text-gray-400">En ligne</p>
                </div>
                {isEditingUsername && (
                  <div className="flex gap-1">
                    <button
                      onClick={handleUsernameEdit}
                      className="text-xs bg-green-600 hover:bg-green-700 px-2 py-0.5 rounded text-white"
                    >
                      ✓
                    </button>
                    <button
                      onClick={handleUsernameCancel}
                      className="text-xs bg-red-600 hover:bg-red-700 px-2 py-0.5 rounded text-white"
                    >
                      ✗
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Thème */}
          <ThemeToggle />
          <div style={{ height: 1, background: 'var(--border-color)', margin: '4px 0 8px' }} />
          {/* Accueil Feed - Desktop */}
          <button onClick={() => setShowFeed(v => !v)} className={`w-full text-left px-3 py-2 rounded text-sm flex items-center gap-2 ${showFeed ? 'bg-gray-700 text-white' : 'text-gray-400 hover:text-white hover:bg-gray-700'}`}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill={showFeed ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><polyline points="9,22 9,12 15,12 15,22"/></svg>
            Accueil
          </button>
          <div>
            <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">ÉDUCATION</h3>
            <div className="space-y-1">
              {channels.find(c => c.id === 'fondamentaux') && (
                <button onClick={() => handleChannelChange('fondamentaux', 'fondamentaux')} className={`w-full text-left px-3 py-2 rounded text-sm ${selectedChannel.id === 'fondamentaux' ? 'bg-gray-700 text-white' : 'text-gray-400 hover:text-white hover:bg-gray-700'}`}>📚 Fondamentaux</button>
              )}
            </div>
          </div>

          <div>
            <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">SIGNAUX</h3>
            <div className="space-y-1">
              {channels.filter(c => ['general-chat-2', 'general-chat-3', 'general-chat-4'].includes(c.id)).map(channel => (
                <button 
                  key={channel.id}
                  onClick={() => handleChannelChange(channel.id, channel.name)} 
                  className={`w-full text-left px-3 py-2 rounded text-sm flex items-center gap-2 ${selectedChannel.id === channel.id ? 'bg-gray-700 text-white' : 'text-gray-400 hover:text-white hover:bg-gray-700'}`}
                >
                  <span className="inline-flex items-center justify-center w-5 h-5 shrink-0 text-center text-sm">{channel.emoji}</span>
                  {channel.fullName}
                </button>
              ))}
            </div>
          </div>

          <div>
            <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">TRADING HUB</h3>
            <div className="space-y-1">
              {channels.find(c => c.id === 'calendrier') && (
                <button onClick={async () => {
                  console.log('🔵 Desktop: Clic sur Journal Signaux');
                  // Vérifier le plan en PWA si nécessaire
                  let currentPlan = userPlan;
                  const isPWA = window.matchMedia('(display-mode: standalone)').matches;
                  if (isPWA && !isAdmin && user) {
                    const subscription = await getUserSubscription();
                    if (subscription?.plan_type) {
                      currentPlan = subscription.plan_type;
                    }
                  }
                  if (currentPlan === 'journal') {
                    setShowAccessRestrictedPopup(true);
                    return;
                  }
                  handleChannelChange('calendrier', 'calendrier');
                  setView('signals');
                }} className={`w-full text-left px-3 py-2 rounded text-sm ${selectedChannel.id === 'calendrier' ? 'bg-gray-700 text-white' : selectedChannel.id === 'tpln-model' ? 'text-gray-300 hover:text-white hover:bg-gray-700' : 'text-gray-400 hover:text-white hover:bg-gray-700'}`}>📅 Journal Signaux</button>
              )}
              {channels.find(c => c.id === 'journal') && (
                <>
                  <button onClick={() => { handleChannelChange('journal', 'journal'); setActiveJournalButton('trading-journal'); }} className={`w-full text-left px-3 py-2 rounded text-sm ${selectedChannel.id === 'journal' && activeJournalButton === 'trading-journal' ? 'bg-gray-700 text-white' : selectedChannel.id === 'tpln-model' ? 'text-gray-300 hover:text-white hover:bg-gray-700' : 'text-gray-400 hover:text-white hover:bg-gray-700'}`}>📓 Trading Journal</button>
                  <button onClick={() => { handleChannelChange('journal', 'journal'); setActiveJournalButton('tpln'); }} className={`w-full text-left px-3 py-2 rounded text-sm ${selectedChannel.id === 'journal' && activeJournalButton === 'tpln' ? 'bg-gray-700 text-white' : selectedChannel.id === 'tpln-model' ? 'text-gray-300 hover:text-white hover:bg-gray-700' : 'text-gray-400 hover:text-white hover:bg-gray-700'}`}>📓 TPLN model</button>
                </>
              )}
              <button
                onClick={() => handleChannelChange('indicateur', 'indicateur')}
                className={`w-full text-left px-3 py-2 rounded text-sm flex items-center gap-2 ${selectedChannel.id === 'indicateur' ? 'bg-gray-700 text-white' : 'text-gray-400 hover:text-white hover:bg-gray-700'}`}
              >
                📊 Indicateur TradingView
                {(!isAdmin && userPlan !== 'basic' && userPlan !== 'premium') && (
                  <span className="ml-auto text-xs text-gray-500">🔒</span>
                )}
              </button>
              {channels.find(c => c.id === 'check-trade') && (
                <button onClick={() => handleChannelChange('check-trade', 'check-trade')} className={`w-full text-left px-3 py-2 rounded text-sm ${selectedChannel.id === 'check-trade' ? 'bg-gray-700 text-white' : 'text-gray-400 hover:text-white hover:bg-gray-700'}`}>✅ Check Trade</button>
              )}
              {channels.find(c => c.id === 'livestream-premium') && (
                <button onClick={() => handleChannelChange('livestream-premium', 'livestream-premium')} className={`w-full text-left px-3 py-2 rounded text-sm ${selectedChannel.id === 'livestream-premium' ? 'bg-gray-700 text-white' : 'text-gray-400 hover:text-white hover:bg-gray-700'}`}>
                  <div className="flex items-start gap-2">
                    <span>⭐</span>
                    <div className="flex flex-col">
                      <span>Livestream</span>
                      <span>Premium</span>
                    </div>
                  </div>
                </button>
              )}
              {channels.find(c => c.id === 'video') && (
                <button onClick={() => handleChannelChange('video', 'video')} className={`w-full text-left px-3 py-2 rounded text-sm ${selectedChannel.id === 'video' ? 'bg-gray-700 text-white' : 'text-gray-400 hover:text-white hover:bg-gray-700'}`}>📺 Livestream</button>
              )}
            </div>
          </div>

          <div className="bg-gray-700 rounded-lg p-3">
            <h4 className="text-sm font-medium mb-2">Statistiques</h4>
            <div className="space-y-2">
              <div className="flex justify-between text-sm">
                <span className="text-gray-400">Win Rate:</span>
                <span className="text-white">{calculateWinRate()}%</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-gray-400">P&L Total:</span>
                <span className={calculateTotalPnL() >= 0 ? 'text-green-100' : 'text-red-400'}>
                  {calculateTotalPnL() >= 0 ? '+' : ''}${calculateTotalPnL()}
                </span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-gray-400">Signaux actifs:</span>
                <span className="text-white">{realTimeSignals.filter(s => s.status === 'ACTIVE').length}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-gray-400">Total Trades:</span>
                <span className="text-white">{realTimeSignals.length}</span>
              </div>
            </div>
          </div>

          {/* Bouton Support */}
          <button
            onClick={() => { if (userPlan !== 'premium' && !isAdmin) { setShowSupportPaywall(true); return; } handleChannelChange('support', 'support'); setSupportUnread(false); }}
            className="w-full px-3 py-2 rounded-lg text-sm font-medium transition-all duration-200 flex items-center justify-between"
            style={{
              background: selectedChannel.id === 'support' ? 'rgba(16,185,129,0.18)' : 'var(--btn-ghost-bg)',
              border: `1px solid ${selectedChannel.id === 'support' ? 'rgba(16,185,129,0.45)' : 'var(--border-color)'}`,
              color: selectedChannel.id === 'support' ? '#10b981' : 'var(--text-secondary)',
            }}
          >
            <div className="flex items-center gap-2">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
              </svg>
              <span>Support</span>
              {userPlan !== 'premium' && !isAdmin && <span className="text-xs opacity-60">🔒</span>}
            </div>
            {supportUnread && selectedChannel.id !== 'support' && (
              <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#ef4444', display: 'inline-block', flexShrink: 0 }} />
            )}
          </button>

        </div>
      </div>
      {/* Main Content */}
      <div className="flex-1 flex flex-col">
        {/* Mobile Navigation - Fixed */}
        <div className={`md:hidden bg-gray-800 p-3 fixed top-0 left-0 right-0 z-30 ${selectedChannel.id === 'calendrier' || selectedChannel.id === 'trading-journal' || selectedChannel.id === 'journal' || selectedChannel.id === 'tpln-model' ? '' : 'border-b border-gray-700'}`} style={{ height: 'calc(60px + env(safe-area-inset-top, 0px))', paddingTop: 'calc(12px + env(safe-area-inset-top, 0px))' }}>
          {showFeed ? (
            <div className="flex items-center justify-between h-full">
              <div className="flex items-center gap-3">
                <div className="h-8 w-8 bg-blue-500 rounded-full flex items-center justify-center text-sm overflow-hidden" onClick={() => setShowMonCompte(true)} style={{ cursor: 'pointer' }}>
                  {profileImage ? <img src={profileImage} alt="Profile" className="w-full h-full object-cover" /> : 'TT'}
                </div>
                <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>{currentUsername || 'Accueil'}</span>
              </div>
              <button
                onClick={() => { if (userPlan !== 'premium' && !isAdmin) { setShowSupportPaywall(true); return; } handleChannelChange('support', 'support'); setSupportUnread(false); setShowFeed(false); setMobileView('content'); }}
                style={{ position: 'relative', width: 34, height: 34, borderRadius: '50%', background: 'var(--bg-tertiary)', border: '1.5px solid var(--border-color)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="var(--text-secondary)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
                </svg>
                {supportUnread && <span style={{ position: 'absolute', top: -2, right: -2, width: 9, height: 9, borderRadius: '50%', background: '#ef4444', border: '1.5px solid var(--bg-primary)', display: 'block' }} />}
              </button>
            </div>
          ) : mobileView === 'channels' ? (
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <label className="cursor-pointer">
                  <input
                    type="file"
                    onChange={handleProfileImageChange}
                    className="hidden"
                    accept="image/*"
                  />
                  <div className="h-8 w-8 bg-blue-500 rounded-full flex items-center justify-center text-sm overflow-hidden">
                    {profileImage ? (
                      <img src={profileImage} alt="Profile" className="w-full h-full object-cover" />
                    ) : (
                      'TT'
                    )}
                </div>
                </label>
                <div className="flex-1">
                  {isEditingUsername ? (
                    <div className="flex flex-col gap-1">
                      <input
                        type="text"
                        value={usernameInput}
                        onChange={(e) => setUsernameInput(e.target.value)}
                        className="text-sm bg-transparent border border-blue-400 rounded px-1 py-0.5 text-white placeholder-gray-400 focus:outline-none focus:border-blue-300"
                        placeholder="Nouveau nom..."
                        autoFocus
                        onKeyPress={(e) => e.key === 'Enter' && handleUsernameEdit()}
                        onKeyDown={(e) => e.key === 'Escape' && handleUsernameCancel()}
                      />
                      <div className="flex gap-1">
                        <button
                          onClick={handleUsernameEdit}
                          className="text-xs bg-green-600 hover:bg-green-700 px-2 py-0.5 rounded text-white"
                        >
                          ✓
                        </button>
                        <button
                          onClick={handleUsernameCancel}
                          className="text-xs bg-red-600 hover:bg-red-700 px-2 py-0.5 rounded text-white"
                        >
                          ✗
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <div>
                        <p
                          className="text-sm font-medium cursor-pointer hover:text-blue-300 transition-colors"
                          onContextMenu={(e) => {
                            e.preventDefault();
                            setUsernameInput(currentUsername || '');
                            setIsEditingUsername(true);
                          }}
                          onTouchStart={(e) => {
                            const timeout = setTimeout(() => {
                              setUsernameInput(currentUsername || '');
                              setIsEditingUsername(true);
                            }, 500);
                            e.currentTarget.dataset.timeout = timeout;
                          }}
                          onTouchEnd={(e) => {
                            const timeout = e.currentTarget.dataset.timeout;
                            if (timeout) {
                              clearTimeout(timeout);
                              delete e.currentTarget.dataset.timeout;
                            }
                          }}
                          title="Clic droit ou appui long pour modifier"
                        >
                          {currentUsername || 'Chargement...'}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-3">
                {/* Bulle support chat */}
                <button
                  onClick={() => { if (userPlan !== 'premium' && !isAdmin) { setShowSupportPaywall(true); return; } handleChannelChange('support', 'support'); setSupportUnread(false); setMobileView('content'); }}
                  style={{ position: 'relative', width: 34, height: 34, borderRadius: '50%', background: selectedChannel.id === 'support' ? '#10b981' : 'var(--bg-tertiary)', border: '1.5px solid var(--border-color)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}
                >
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke={selectedChannel.id === 'support' ? '#fff' : 'var(--text-secondary)'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
                  </svg>
                  {supportUnread && (
                    <span style={{ position: 'absolute', top: -2, right: -2, width: 9, height: 9, borderRadius: '50%', background: '#ef4444', border: '1.5px solid var(--bg-primary)', display: 'block' }} />
                  )}
                </button>
                <button onClick={() => setShowMonCompte(true)} className="text-gray-400 hover:text-white">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>
                  </svg>
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between">
              <button 
                onClick={() => {
                  setMobileView('channels');
                  // Force scroll to top immediately
                  window.scrollTo({ top: 0, behavior: 'instant' });
                  // Also force scroll on the channels container
                  requestAnimationFrame(() => {
                    const channelsContainer = document.querySelector('.p-4.space-y-3.h-full.overflow-y-auto');
                    if (channelsContainer) {
                      channelsContainer.scrollTop = 0;
                    }
                  });
                }}
                className="flex items-center gap-2 text-gray-400 hover:text-white"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                </svg>
                <span className="text-sm font-medium">
                  {view === 'calendar' ? '📅 Journal Signaux' : 
                   selectedChannel.id === 'tpln-model' ? '📋 TPLN model' :
                   channels.find(c => c.id === selectedChannel.id)?.fullName || selectedChannel.name}
                </span>
              </button>

            </div>
          )}
        </div>

        {/* Mobile Feed View */}
        {showFeed && (
          <div className="md:hidden fixed inset-0 bg-gray-900 z-20 overflow-y-auto" style={{ paddingTop: 'calc(60px + env(safe-area-inset-top, 0px))', paddingBottom: 'calc(78px + env(safe-area-inset-bottom, 0px))' }}>
            <HomeFeed
              isAdmin={isAdmin}
              userId={user?.id || ''}
              username={currentUsername || ''}
              sessionToken={sessionToken}
              shareChannels={isAdmin ? feedShareChannels : undefined}
              onShareToChannel={isAdmin ? handleShareToChannel : undefined}
            />
          </div>
        )}

        {/* Mobile Content Container with Slide Animation */}
        <div className="md:hidden relative flex-1 overflow-hidden" style={{ paddingTop: 'calc(60px + env(safe-area-inset-top, 0px))' }}>
          {/* Channels List - Slides from left */}
          <div 
            className={`absolute inset-0 bg-gray-800 transform transition-transform duration-300 ease-in-out z-10 ${
              mobileView === 'channels' ? 'translate-x-0 pointer-events-auto' : '-translate-x-full pointer-events-none'
            }`}
          >
            <div className="p-4 space-y-3 h-full overflow-y-auto" style={{ paddingTop: '80px', paddingBottom: '80px', WebkitOverflowScrolling: 'touch', touchAction: 'pan-y' }}>
              {/* Statistiques en haut */}
              <div className="bg-gray-700 rounded-lg p-6">
                <h3 className="font-medium text-white mb-3 text-center">📊 Statistiques signaux</h3>
                <div className="grid grid-cols-2 gap-4">
                  {/* Colonne gauche */}
                  <div className="space-y-2">
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-400">Win Rate:</span>
                      <span className="text-gray-200 font-medium">{calculateWinRateForMonth()}%</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-400">P&L Total:</span>
                      <span className={calculateTotalPnLForMonth() >= 0 ? 'text-green-100 font-medium' : 'text-red-200 font-medium'}>
                        {calculateTotalPnLForMonth() >= 0 ? '+' : ''}${calculateTotalPnLForMonth()}
                      </span>
                    </div>
                  </div>
                  {/* Colonne droite */}
                  <div className="space-y-2">
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-400">Signaux actifs:</span>
                      <span className="text-gray-200 font-medium">{realTimeSignals.filter(s => s.status === 'ACTIVE').length}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-400">Total Trades:</span>
                      <span className="text-gray-200 font-medium">{realTimeSignals.length}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1">ÉDUCATION</h3>
                <div className="space-y-2">
                  {channels.filter(c => ['fondamentaux'].includes(c.id)).map(channel => (
                    <button
                      key={channel.id}
                      onClick={() => {
                        handleChannelChange(channel.id, channel.name);
                        setMobileView('content');
                      }}
                      className="w-full text-left px-4 py-3 rounded-lg bg-gray-700 hover:bg-gray-600 transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        <span className="text-lg">{channel.emoji}</span>
                        <div>
                          <p className="font-medium text-white">{channel.fullName}</p>
                          <p className="text-sm text-gray-400">Contenu éducatif</p>
                        </div>
                      </div>

                    </button>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1">SIGNAUX</h3>
                <div className="space-y-2">
                  {channels.filter(c => ['general-chat-2', 'general-chat-3', 'general-chat-4'].includes(c.id)).map(channel => (
                    <button
                      key={channel.id}
                      onClick={() => {
                        handleChannelChange(channel.id, channel.name);
                        setMobileView('content');
                      }}
                      className="w-full text-left px-4 py-3 rounded-lg bg-gray-700 hover:bg-gray-600 transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        <span className="inline-flex items-center justify-center w-6 h-6 shrink-0 text-center text-lg">{channel.emoji}</span>
                        <div>
                          <p className="font-semibold text-white">{channel.fullName}</p>
                          <p className="text-sm text-gray-400">Canal de signaux</p>
                        </div>
                      </div>

                    </button>
                  ))}
                  
                </div>
              </div>

              <div>
                <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1">TRADING HUB</h3>
                <div className="space-y-2">
                  {channels.find(c => c.id === 'calendrier') && (
                    <button
                      onClick={async () => {
                        console.log('🔵 Clic sur Journal Signaux');
                        // Vérifier le plan en PWA si nécessaire
                        let currentPlan = userPlan;
                        const isPWA = window.matchMedia('(display-mode: standalone)').matches;
                        if (isPWA && !isAdmin && user) {
                          const subscription = await getUserSubscription();
                          if (subscription?.plan_type) {
                            currentPlan = subscription.plan_type;
                          }
                        }
                        if (currentPlan === 'journal') {
                          setShowAccessRestrictedPopup(true);
                          return;
                        }
                        handleChannelChange('calendrier', 'calendrier');
                        setView('signals');
                        setMobileView('content');
                        console.log('✅ État mis à jour: calendrier');
                      }}
                      className="w-full text-left px-4 py-3 rounded-lg bg-gray-700 hover:bg-gray-600 transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        <span className="text-lg">📅</span>
                        <div>
                          <p className="font-semibold text-white">Journal Signaux</p>
                          <p className="text-sm text-gray-400">Suivi des signaux du mois</p>
                        </div>
                      </div>
                    </button>
                  )}
                  
                  {channels.find(c => c.id === 'journal') && (
                    <>
                      <button
                        onClick={() => {
                          handleChannelChange('journal', 'journal');
                          setActiveJournalButton('trading-journal');
                          setMobileView('content');
                        }}
                        className={`w-full text-left px-4 py-3 rounded-lg transition-colors ${selectedChannel.id === 'journal' && activeJournalButton === 'trading-journal' && mobileView === 'content' ? 'bg-gray-600' : 'bg-gray-700 hover:bg-gray-600'}`}
                      >
                        <div className="flex items-center gap-3">
                          <span className="text-lg">📓</span>
                          <div>
                            <p className="font-semibold text-white">Journal Perso</p>
                            <p className="text-sm text-gray-400">Journal personnel</p>
                          </div>
                        </div>
                      </button>
                      <button
                        onClick={() => {
                          handleChannelChange('journal', 'journal');
                          setActiveJournalButton('tpln');
                          setMobileView('content');
                        }}
                        className={`w-full text-left px-4 py-3 rounded-lg transition-colors ${selectedChannel.id === 'journal' && activeJournalButton === 'tpln' && mobileView === 'content' ? 'bg-gray-600' : 'bg-gray-700 hover:bg-gray-600'}`}
                      >
                        <div className="flex items-center gap-3">
                          <span className="text-lg">📓</span>
                          <div>
                            <p className="font-semibold text-white">TPLN model</p>
                            <p className="text-sm text-gray-400">Calendrier et stats du modèle</p>
                          </div>
                        </div>
                      </button>
                    </>
                  )}

                  <button
                    onClick={() => {
                      handleChannelChange('indicateur', 'indicateur');
                      setMobileView('content');
                    }}
                    className={`w-full text-left px-4 py-3 rounded-lg transition-colors ${selectedChannel.id === 'indicateur' && mobileView === 'content' ? 'bg-gray-600' : 'bg-gray-700 hover:bg-gray-600'}`}
                  >
                    <div className="flex items-center gap-3">
                      <span className="text-lg">📊</span>
                      <div className="flex-1">
                        <p className="font-semibold text-white">Indicateur TradingView</p>
                        <p className="text-sm text-gray-400">Setups + alertes en temps réel</p>
                      </div>
                      {(!isAdmin && userPlan !== 'basic' && userPlan !== 'premium') && (
                        <span className="text-gray-500 text-sm">🔒</span>
                      )}
                    </div>
                  </button>

                  {channels.find(c => c.id === 'check-trade') && (
                    <button
                      onClick={() => {
                        handleChannelChange('check-trade', 'check-trade');
                        setMobileView('content');
                      }}
                      className={`w-full text-left px-4 py-3 rounded-lg transition-colors ${selectedChannel.id === 'check-trade' && mobileView === 'content' ? 'bg-gray-600' : 'bg-gray-700 hover:bg-gray-600'}`}
                    >
                      <div className="flex items-center gap-3">
                        <span className="text-lg">✅</span>
                        <div>
                          <p className="font-semibold text-white">Check Trade</p>
                          <p className="text-sm text-gray-400">Checklist de trade</p>
                        </div>
                      </div>
                    </button>
                  )}

                  {channels.find(c => c.id === 'livestream-premium') && (
                    <button
                      onClick={() => {
                        handleChannelChange('livestream-premium', 'livestream-premium');
                        setMobileView('content');
                      }}
                      className="w-full text-left px-4 py-3 rounded-lg transition-colors"
                      style={{ background: 'linear-gradient(135deg, rgba(201,168,76,0.12), rgba(160,120,48,0.08))', border: '1px solid rgba(201,168,76,0.25)' }}
                    >
                      <div className="flex items-center gap-3">
                        <span className="text-lg">⭐</span>
                        <div>
                          <p className="font-semibold" style={{ color: '#c9a84c' }}>Livestream Premium</p>
                          <p className="text-sm text-gray-400">Accès exclusif</p>
                        </div>
                      </div>
                    </button>
                  )}

                  {channels.find(c => c.id === 'video') && (
                    <button
                      onClick={() => {
                        handleChannelChange('video', 'video');
                        setMobileView('content');
                      }}
                      className="w-full text-left px-4 py-3 rounded-lg bg-gray-700 hover:bg-gray-600 transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        <span className="text-lg">📺</span>
                        <div>
                          <p className="font-semibold text-white">Livestream</p>
                          <p className="text-sm text-gray-400">Stream en direct</p>
                        </div>
                      </div>
                    </button>
                  )}

              </div>

              {/* Noble Premium CTA */}
              {userPlan !== 'premium' && (
                <button
                  onClick={() => { window.location.href = '/premium'; }}
                  style={{
                    marginTop: 16,
                    width: '100%',
                    background: 'linear-gradient(135deg, #1a1200 0%, #2d1f00 50%, #1a1200 100%)',
                    border: '1px solid rgba(201,168,76,0.4)',
                    borderRadius: 14,
                    padding: '16px 20px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 14,
                    boxShadow: '0 0 24px rgba(201,168,76,0.12)',
                  }}
                >
                  <div style={{ width: 40, height: 40, borderRadius: '50%', background: 'linear-gradient(135deg, #c9a84c, #a07830)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="#fff"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>
                  </div>
                  <div style={{ textAlign: 'left', flex: 1 }}>
                    <div style={{ fontSize: 14, fontWeight: 700, color: '#c9a84c', letterSpacing: '0.04em' }}>Passer Premium</div>
                    <div style={{ fontSize: 12, color: '#8b6914', marginTop: 2 }}>Accès illimité à tous les salons</div>
                  </div>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#c9a84c" strokeWidth="2.5"><polyline points="9 18 15 12 9 6"/></svg>
                </button>
              )}
              {/* Thème - bas de la liste */}
              <ThemeToggle />
              </div>
            </div>
          </div>

          {/* Content Area - Slides from right */}
          <div
            className={`absolute inset-0 bg-gray-900 transform transition-transform duration-300 ease-in-out z-10 ${
              mobileView === 'content' ? 'translate-x-0 pointer-events-auto' : 'translate-x-full pointer-events-none'
            }`}
            style={{ opacity: contentReady ? 1 : 0, transition: 'transform 300ms ease-in-out, opacity 150ms ease-in' }}
          >
            {selectedChannel.id === 'support' ? (
              <div style={{ position: 'absolute', top: 'calc(60px + env(safe-area-inset-top, 0px))', left: 0, right: 0, bottom: 'calc(78px + env(safe-area-inset-bottom, 0px))', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                {getTradingCalendar()}
              </div>
            ) : (view === 'calendar' || selectedChannel.id === 'trading-journal' || selectedChannel.id === 'calendrier' || selectedChannel.id === 'tpln-model' || selectedChannel.id === 'video' || selectedChannel.id === 'livestream-premium' || selectedChannel.id === 'journal') ? (
              <div className="bg-gray-900 text-white p-4 md:p-6 h-full overflow-y-auto overflow-x-hidden" style={{ paddingTop: 'calc(60px + env(safe-area-inset-top, 0px) + 18px)', WebkitOverflowScrolling: 'touch', touchAction: 'pan-y' }}>
                {/* Header avec sélecteur de compte et bouton Ajouter Trade pour Trading Journal (pas sur TPLN model) */}
                {(selectedChannel.id === 'trading-journal' || selectedChannel.id === 'journal') ? (
                  <div className="mb-4 md:mb-6 border-b border-gray-600 pb-4">
                    <div className="space-y-4">
                      {/* Sélecteur de compte et boutons (pas sur TPLN) */}
                      {activeJournalButton !== 'tpln' && (
                      <div className="flex flex-col md:flex-row md:justify-between md:items-center gap-3">
                        <div className="flex items-center gap-2">
                          {tradingAccounts.length > 0 ? (
                            <select
                              value={selectedAccount}
                              onChange={(e) => handleAccountChange(e.target.value)}
                              className="bg-gray-700 hover:bg-gray-600 border border-gray-600 text-gray-200 hover:text-white rounded-lg px-3 py-2 text-sm font-medium focus:outline-none focus:border-gray-500 cursor-pointer h-9"
                  style={{ height: '36px', background: 'rgba(55,65,81,1)' }}
                            >
                              <option value="Tous les comptes">📊 Tous les comptes</option>
                              <option value="TPLN">📋 TPLN model</option>
                              {tradingAccounts.map((account) => (
                                <option key={account.id} value={account.account_name}>
                                  {account.account_name}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <div className="text-sm text-gray-400 italic px-3 py-2">
                              Aucun compte enregistré
                            </div>
                          )}
                          
                          <button
                            onClick={() => handleAccountOptions(selectedAccount)}
                            disabled={tradingAccounts.length === 0}
                            className={`px-3 py-2 rounded-lg text-sm font-medium ${
                              tradingAccounts.length === 0
                                ? 'bg-gray-700 border border-gray-600 text-gray-500 cursor-not-allowed'
                                : 'bg-gray-700 hover:bg-gray-600 border border-gray-600 text-gray-200 hover:text-white'
                            }`}
                            title="Options du compte"
                          >
                            ⚙️
                          </button>
                          
                          <button
                            onClick={() => {
                              if (userPlan === 'basic' && tradingAccounts.length >= 1) {
                                setShowPremiumPopup(true);
                              } else {
                                setShowAddAccountModal(true);
                              }
                            }}
                            className="bg-gray-700 hover:bg-gray-600 border border-gray-600 text-gray-200 hover:text-white px-3 py-2 rounded-lg text-sm font-medium whitespace-nowrap"
                          >
                            + Compte
                          </button>
                        </div>
                      </div>
                      )}
                    </div>
                  </div>
                ) : null}
                
                  {/* Header pour le calendrier normal */}
                {false && (view === 'calendar' || selectedChannel.id === 'calendrier') && selectedChannel.id !== 'trading-journal' && (
                  <div className="flex justify-between items-center mb-6 border-b border-gray-600 pb-4">
                    <div>
                      <h1 className="text-2xl font-bold text-white">Journal des Signaux</h1>
                    </div>
                  </div>
                )}
                
                {/* Affichage du calendrier (Journal Perso, Journal Signaux, TPLN model, Check Trade) */}
                {(selectedChannel.id === 'calendrier' || selectedChannel.id === 'trading-journal' || selectedChannel.id === 'journal' || selectedChannel.id === 'tpln-model' || selectedChannel.id === 'check-trade' || selectedChannel.id === 'support') && getTradingCalendar()}

                {/* Interface Livestream pour mobile */}
                {(selectedChannel.id === 'video' || selectedChannel.id === 'livestream-premium') && (
                  <div className="flex flex-col h-full bg-gray-900">
                    <LiveStreamViewer
                      roomName={selectedChannel.id === 'livestream-premium' ? 'stream-premium' : 'stream-public'}
                      userId={user?.id || 'guest'}
                      identity={currentUsername || user?.id || 'guest'}
                      label={selectedChannel.id === 'livestream-premium' ? 'Livestream Premium' : 'Livestream'}
                    />
                  </div>
                )}
                
                {/* Affichage des trades pour la date sélectionnée - SEULEMENT pour Trading Journal */}
                {(() => {
                  console.log('Vérification affichage trades:', {
                    channel: selectedChannel.id,
                    selectedDate: selectedDate,
                    shouldShow: selectedChannel.id === 'trading-journal' && selectedDate,
                    tradesCount: selectedDate ? getTradesForDate(selectedDate).length : 0
                  });
                  return selectedChannel.id === 'trading-journal' && selectedDate;
                })() && (
                  <div className="mt-8 border-t border-gray-600 pt-6">
                    <h3 className="text-lg font-bold text-white mb-4">
                      Trades du {selectedDate.toLocaleDateString('fr-FR')}
                    </h3>
                    {getTradesForDate(selectedDate).length === 0 ? (
                      <div className="text-center py-8 text-gray-400">
                        Aucun trade pour cette date
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {getTradesForDate(selectedDate).map((trade) => (
                          <div key={trade.id} className="bg-gray-800 rounded-lg p-4 border border-gray-700">
                            <div className="flex items-center justify-between mb-3">
                              <div className="flex items-center gap-3">
                                <span className={`px-3 py-1 rounded-lg text-sm font-medium ${
                                  trade.status === 'WIN' ? 'bg-green-200/60 text-white' :
                                  trade.status === 'LOSS' ? 'bg-red-500 text-white' :
                                  'bg-blue-500 text-white'
                                }`}>
                                  {trade.status}
                                </span>
                                <span className="text-white font-semibold">{trade.symbol}</span>
                                <span className="text-gray-400">{trade.type}</span>
                              </div>
                              <div className="flex items-center gap-3">
                                <span className={`text-lg font-bold ${
                                  parseFloat(trade.pnl) >= 0 ? 'text-green-100' : 'text-red-400'
                                }`}>
                                  {parseFloat(trade.pnl) >= 0 ? '+' : ''}{trade.pnl}$
                                </span>
                                <button
                                  onClick={() => handleEditTrade(trade)}
                                  className="px-3 py-1 rounded text-sm bg-gray-600 hover:bg-gray-500 text-white"
                                  title="Modifier ce trade"
                                >
                                  Modifier
                                </button>
                                <button
                                  onClick={async () => {
                                    if (confirm('Supprimer ce trade ?')) {
                                      const tradesToDelete = selectedAccount === 'Tous les comptes'
                                        ? personalTrades.filter(t => t.date === trade.date && t.symbol === trade.symbol && t.entry === trade.entry && t.exit === trade.exit && t.pnl === trade.pnl)
                                        : [trade];
                                      for (const t of tradesToDelete) {
                                        const success = await deletePersonalTrade(t.id);
                                        if (success) setPersonalTrades(prev => prev.filter(x => x.id !== t.id));
                                      }
                                    }
                                  }}
                                  className="text-red-400 hover:text-red-300 transition-colors"
                                  title="Supprimer ce trade"
                                >
                                  ❌
                                </button>
                              </div>
                            </div>
                            {selectedChannel.id === 'tpln-model' && (trade.status === 'LOSS' || trade.status === 'BE') && (() => {
                              const reasons = trade.lossReasons?.length ? trade.lossReasons : (trade.lossReason ? [trade.lossReason] : []);
                              if (reasons.length === 0) return null;
                              const labels = reasons.map(v => customLossReasons.find(r => r.value === v)).filter(Boolean);
                              return (
                                <div className="mb-2 text-sm text-gray-400">
                                  Raisons {trade.status === 'LOSS' ? 'SL' : 'BE'}: {labels.map((r: any) => `${r.emoji} ${r.label}`).join(', ')}
                                </div>
                              );
                            })()}
                            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                              <div>
                                <span className="text-gray-400">Entry:</span>
                                <span className="text-white ml-2">{trade.entry}</span>
                              </div>
                              <div>
                                <span className="text-gray-400">Exit:</span>
                                <span className="text-white ml-2">{trade.exit}</span>
                              </div>
                              <div>
                                <span className="text-gray-400">Stop Loss:</span>
                                <span className="text-white ml-2">{trade.stopLoss || 'N/A'}</span>
                              </div>
                              <div>
                                <span className="text-gray-400">Time:</span>
                                <span className="text-white ml-2">{trade.timestamp}</span>
                              </div>
                              {(() => {
                                const entry = parseFloat(trade.entry);
                                const exit = parseFloat(trade.exit);
                                const sl = parseFloat(trade.stopLoss);
                                if (!isNaN(entry) && !isNaN(exit) && !isNaN(sl) && entry !== sl) {
                                  const rr = trade.type === 'BUY'
                                    ? (exit - entry) / (entry - sl)
                                    : (entry - exit) / (sl - entry);
                                  const color = rr >= 2 ? '#10b981' : rr >= 1 ? '#f59e0b' : '#ef4444';
                                  return (
                                    <div>
                                      <span className="text-gray-400">R:R</span>
                                      <span className="ml-2 font-semibold" style={{ color }}>{rr >= 0 ? `${rr.toFixed(2)}R` : 'N/A'}</span>
                                    </div>
                                  );
                                }
                                return null;
                              })()}
                            </div>
                            
                            {trade.notes && (
                              <div className="mt-3 pt-3 border-t border-gray-600">
                                <span className="text-gray-400 text-sm">Notes:</span>
                                <p className="text-white text-sm mt-1">{trade.notes}</p>
                              </div>
                            )}
                            
                            {(trade.image1 || trade.image2) && (
                              <div className="mt-3 pt-3 border-t border-gray-600">
                                <span className="text-gray-400 text-sm">Images:</span>
                                <div className="flex gap-2 mt-2">
                                  {trade.image1 && (
                                    <img 
                                      src={trade.image1} 
                                      alt="Trade screenshot 1"
                                      className="w-20 h-20 object-cover rounded border border-gray-600"
                                    />
                                  )}
                                  {trade.image2 && (
                                    <img 
                                      src={trade.image2} 
                                      alt="Trade screenshot 2"
                                      className="w-20 h-20 object-cover rounded border border-gray-600"
                                    />
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="p-4 md:p-6 space-y-4 w-full h-full overflow-y-auto" style={{ WebkitOverflowScrolling: 'touch', touchAction: 'pan-y' }}>



                {/* Affichage du calendrier pour le canal calendrier */}
                {view === 'signals' && (selectedChannel.id === 'calendrier' || selectedChannel.id === 'journal' || selectedChannel.id === 'check-trade') ? (
                  getTradingCalendar()
                ) : null}
                
                {/* Affichage des signaux */}
                      {view === 'signals' && !['fondamentaux', 'general-chat-2', 'general-chat-3', 'general-chat-4', 'profit-loss', 'video', 'livestream-premium', '', 'calendrier', 'journal', 'check-trade'].includes(selectedChannel.id) ? (
                  <div className="space-y-4">
                    {/* Bouton Voir plus fixe en haut */}
                    <div className="flex justify-center pt-2 sticky top-0 bg-gray-900 p-2 rounded z-10">
                      <button
                        onClick={async () => {
                          try {
                            const currentSignals = signals.filter(s => s.channel_id === selectedChannel.id);
                            if (currentSignals.length > 0) {
                              // Trouver le timestamp du signal le plus ancien
                              const oldestSignal = currentSignals[currentSignals.length - 1]; // Le dernier dans l'ordre chronologique
                              const beforeTimestamp = new Date(oldestSignal.timestamp).getTime();
                              
                              console.log('🔍 Chargement de signaux plus anciens avant:', beforeTimestamp);
                              
                              // Charger 10 signaux plus anciens
                              const more = await getSignals(selectedChannel.id, 10, beforeTimestamp);
                              
                              if (more && more.length > 0) {
                                const formatted = more.map(signal => ({
                                  id: signal.id || '',
                                  type: signal.type,
                                  symbol: signal.symbol,
                                  timeframe: signal.timeframe,
                                  entry: signal.entry?.toString() || 'N/A',
                                  takeProfit: signal.takeProfit?.toString() || 'N/A',
                                  stopLoss: signal.stopLoss?.toString() || 'N/A',
                                  description: signal.description || '',
                                  image: signal.image || signal.attachment_data,
        attachment_data: signal.attachment_data || signal.image,
        attachment_type: signal.attachment_type,
        attachment_name: signal.attachment_name,
        closure_image: signal.closure_image,
        closure_image_type: signal.closure_image_type,
        closure_image_name: signal.closure_image_name,
                                  timestamp: new Date(signal.timestamp || Date.now()).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
                                  status: signal.status || 'ACTIVE' as const,
                                  channel_id: signal.channel_id,
                                  reactions: signal.reactions || [],
                                  pnl: signal.pnl,
                                  closeMessage: signal.closeMessage
                                }));
                                
                                // Filtrer les doublons avant d'ajouter
                                const existingIds = new Set(currentSignals.map(s => s.id));
                                const signals = formatted.filter(s => !existingIds.has(s.id));
                                
                                if (signals.length > 0) {
                                  setSignals(prev => [...prev, ...signals]);
                                  console.log(`✅ ${signals.length} nouveaux signaux ajoutés`);
                                } else {
                                  console.log('ℹ️ Aucun nouveau signal à ajouter');
                                }
                              } else {
                                console.log('ℹ️ Aucun signal plus ancien trouvé');
                              }
                            }
                          } catch (error) {
                            console.error('❌ Erreur lors du chargement de signaux supplémentaires:', error);
                          }
                        }}
                        className="px-4 py-2 text-sm rounded bg-gray-700 hover:bg-gray-600 text-white"
                      >
                        Voir plus (+10)
                      </button>
                    </div>
                    {signals.filter(signal => signal.channel_id === selectedChannel.id).length === 0 ? (
                      <div className="text-center py-8">
                        <div className="text-gray-400 text-sm">Aucun signal pour le moment</div>
                        <div className="text-gray-500 text-xs mt-1">Créez votre premier signal avec le bouton "+"</div>
                      </div>
                    ) : (
                      signals.filter(signal => signal.channel_id === selectedChannel.id).map((signal) => (
                        <div key={signal.id} id={`signal-${signal.id}`} className="flex items-start gap-3">
                          <div className="h-10 w-10 bg-blue-500 rounded-full flex items-center justify-center text-sm overflow-hidden">
                            {profileImage ? (
                              <img src={profileImage} alt="Profile" className="w-full h-full object-cover" />
                            ) : (
                              'TT'
                            )}
                          </div>
                          <div className="flex-1">
                            <div className="flex items-center gap-2 mb-2">
                              <span className="font-semibold text-white">TheTheTrader</span>
                              <span className="text-xs text-gray-400">{signal.timestamp}</span>
                            </div>

                            <div className="bg-gray-800 rounded-lg p-4 border border-gray-700 max-w-2xl md:max-w-2xl max-w-full">
                              <div className="space-y-3">
                                {/* Header avec titre et indicateur */}
                                  <div className="flex items-center gap-2">
                                  <div className={`w-3 h-3 rounded-full ${signal.status === 'ACTIVE' ? 'bg-green-200/60' : 'bg-gray-500'}`}></div>
                                  <h3 className="font-bold text-white text-lg">
                                    Signal {signal.type} {signal.symbol} – {signal.timeframe}
                                  </h3>
                                </div>
                                
                                {/* Détails du signal */}
                                <div className="space-y-2">
                                    {signal.entry !== 'N/A' && (
                                      <div className="flex items-center gap-2">
                                      <span className="text-gray-400 text-sm">📈</span>
                                      <span className="text-white">Entrée : {signal.entry} USD</span>
                                      </div>
                                    )}
                                    {signal.stopLoss !== 'N/A' && (
                                      <div className="flex items-center gap-2">
                                      <span className="text-gray-400 text-sm">🛡️</span>
                                      <span className="text-white">Stop Loss : {signal.stopLoss} USD</span>
                                      </div>
                                    )}
                                  {signal.takeProfit !== 'N/A' && (
                                      <div className="flex items-center gap-2">
                                      <span className="text-gray-400 text-sm">🎯</span>
                                      <span className="text-white">Take Profit : {signal.takeProfit} USD</span>
                                      </div>
                                    )}
                                  </div>

                                {/* Ratio R:R */}
                                {signal.entry !== 'N/A' && signal.takeProfit !== 'N/A' && signal.stopLoss !== 'N/A' && (
                                  <div className="flex items-center gap-2 pt-2 border-t border-gray-600">
                                    <span className="text-gray-400 text-sm">⚖️</span>
                                    <span className="text-white text-sm">
                                      R:R {calculateRiskReward(signal.entry, signal.takeProfit, signal.stopLoss)}
                                    </span>
                                </div>
                                )}

                                {/* Message de fermeture */}
                                {signal.closeMessage && (
                                  <div className="flex items-center justify-between pt-2 border-t border-gray-600">
                                    <div className="flex items-center gap-2">
                                      <span className="text-yellow-400 text-sm">🔒</span>
                                      <span className="text-yellow-400 text-sm font-medium">
                                        {signal.closeMessage}
                                      </span>
                                    </div>
                                    {/* Flèche pour remonter au signal initial */}
                                    {signal.status !== 'ACTIVE' && (
                                      <button
                                        onClick={() => {
                                          // Chercher le signal initial (ACTIVE) avec le même symbol et timeframe
                                          const allSignals = signals.filter(s => s.channel_id === selectedChannel.id);
                                          const originalSignal = allSignals.find((s) => 
                                            s.id !== signal.id && 
                                            s.symbol === signal.symbol && 
                                            s.timeframe === signal.timeframe && 
                                            s.status === 'ACTIVE'
                                          );
                                          
                                          if (originalSignal) {
                                            const element = document.getElementById(`signal-${originalSignal.id}`);
                                            if (element) {
                                              element.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                              element.style.backgroundColor = 'rgba(59, 130, 246, 0.3)';
                                              setTimeout(() => {
                                                element.style.backgroundColor = '';
                                              }, 2000);
                                            }
                                          }
                                        }}
                                        className="flex items-center gap-1 text-yellow-400 hover:text-yellow-300 transition-colors text-sm font-medium cursor-pointer"
                                        title="Remonter au signal d'origine"
                                      >
                                        <span className="text-lg">⬆️</span>
                                        <span className="text-xs">Voir le signal</span>
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>

                            {signal.image && (
                              <div className="mt-2">
                                <img 
                                  src={signal.image} 
                                  alt="Signal screenshot"
                                  className="max-w-full md:max-w-2xl rounded-lg border border-gray-600"
                                />
                              </div>
                            )}

                            {/* Boutons de statut supprimés - seul admin peut changer WIN/LOSS/BE */}


                          </div>
                        </div>
                      ))
                    )}
                  </div>
                                ) : false ? (
                  <div className="flex flex-col h-full">
                    {/* Interface Livestream */}
                    <div className="flex-1 flex flex-col lg:flex-row gap-4 p-4">
                      {/* Zone de stream */}
                      <div className="flex-1 bg-gray-900 rounded-lg overflow-hidden">
                        {!isLiveStreaming ? (
                          <div className="h-full flex flex-col items-center justify-center p-8">
                            <div className="text-center space-y-4">
                              <div className="w-20 h-20 bg-red-500 rounded-full flex items-center justify-center mx-auto">
                                <svg className="w-10 h-10 text-white" fill="currentColor" viewBox="0 0 24 24">
                                  <path d="M8 5v14l11-7z"/>
                                </svg>
                              </div>
                              <h2 className="text-xl font-bold text-white">Aucun stream en cours</h2>
                              <p className="text-gray-400">Commencez votre session de trading en direct</p>
                              
                              {/* Formulaire de démarrage */}
                              <div className="space-y-3 max-w-md mx-auto">
                                <input
                                  type="text"
                                  placeholder="Titre du stream (ex: Session TradingView - EURUSD)"
                                  value={streamTitle}
                                  onChange={(e) => setStreamTitle(e.target.value)}
                                  className="w-full bg-gray-700 border border-gray-600 rounded-lg px-3 py-2 text-white placeholder-gray-400 focus:outline-none focus:border-blue-500"
                                />
                                <textarea
                                  placeholder="Description (optionnel)"
                                  value={streamDescription}
                                  onChange={(e) => setStreamDescription(e.target.value)}
                                  className="w-full bg-gray-700 border border-gray-600 rounded-lg px-3 py-2 text-white placeholder-gray-400 focus:outline-none focus:border-blue-500"
                                  rows={2}
                                />
                                <div className="flex gap-2">
                                  <button
                                    onClick={handleStartStream}
                                    className="flex-1 bg-red-600 hover:bg-red-700 px-4 py-2 rounded-lg text-white font-medium"
                                  >
                                    🎥 Démarrer Stream
                                  </button>
                                  <button
                                    onClick={handleShareScreen}
                                    className="bg-blue-600 hover:bg-blue-700 px-4 py-2 rounded-lg text-white"
                                  >
                                    📺 Partager Écran
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="h-full flex flex-col">
                            {/* Header du stream */}
                            <div className="bg-gray-800 p-4 border-b border-gray-700">
                              <div className="flex items-center justify-between">
                                <div>
                                  <h3 className="text-lg font-bold text-white">{streamTitle}</h3>
                                  <p className="text-sm text-gray-400">{streamDescription}</p>
                                </div>
                                <div className="flex items-center gap-4">
                                  <div className="flex items-center gap-2 text-red-400">
                                    <div className="w-2 h-2 bg-red-400 rounded-full animate-pulse"></div>
                                    <span className="text-sm font-medium">EN DIRECT</span>
                                  </div>
                                  <div className="flex items-center gap-1 text-gray-400">
                                    <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                                      <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/>
                                    </svg>
                                    <span className="text-sm">{viewerCount} spectateurs</span>
                                  </div>
                                  <button
                                    onClick={handleStopStream}
                                    className="bg-gray-600 hover:bg-gray-500 px-3 py-1 rounded text-sm text-white"
                                  >
                                    Arrêter
                                  </button>
                                </div>
                              </div>
                            </div>
                            
                            {/* Zone de vidéo */}
                            <div className="flex-1 bg-black flex items-center justify-center">
                              <div className="text-center text-gray-400">
                                <div className="w-16 h-16 bg-gray-800 rounded-lg flex items-center justify-center mx-auto mb-4">
                                  <svg className="w-8 h-8" fill="currentColor" viewBox="0 0 24 24">
                                    <path d="M17 10.5V7c0-.55-.45-1-1-1H4c-.55 0-1 .45-1 1v10c0 .55.45 1 1 1h12c.55 0 1-.45 1-1v-3.5l4 4v-11l-4 4z"/>
                                  </svg>
                                </div>
                                <p className="text-sm">Stream en cours...</p>
                                <p className="text-xs mt-1">Partagez votre écran TradingView</p>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                      
                      {/* Chat live */}
                      <div className="w-full lg:w-80 bg-gray-800 rounded-lg flex flex-col">
                        <div className="p-4 border-b border-gray-700">
                          <h3 className="font-semibold text-white">💬 Chat Live</h3>
                          <p className="text-xs text-gray-400">{viewerCount} spectateurs en ligne</p>
                        </div>
                        
                        <div className="flex-1 overflow-y-auto p-4 space-y-3">
                          {(messages[''] || []).length === 0 ? (
                        <div className="text-center py-8">
                              <div className="text-gray-400 text-sm">Aucun message</div>
                              <div className="text-gray-500 text-xs mt-1">Soyez le premier à commenter !</div>
                        </div>
                      ) : (
                            (messages[''] || []).map((message) => (
                              <div key={message.id} className="flex items-start gap-2">
                                <div className="h-6 w-6 bg-blue-500 rounded-full flex items-center justify-center text-xs overflow-hidden">
                                  {message.author === currentUsername && profileImage ? (
                                    <img src={profileImage} alt="Profile" className="w-full h-full object-cover" />
                                  ) : (
                                    'T'
                                  )}
                                </div>
                                <div className="flex-1">
                                  <div className="flex items-center gap-2 mb-1">
                                    <span className="font-medium text-white text-sm">{message.author}</span>
                                    <span className="text-xs text-gray-400">{message.timestamp}</span>
                                  </div>
                                  <div className="bg-gray-700 rounded-lg p-2">
                                    <p className="text-white text-sm">{message.text}</p>
                                  </div>
                                  
                                  {/* Bouton de réaction flamme */}
                                  <div className="mt-2 flex justify-start">
                                    <button
                                      onClick={() => handleAddReaction(message.id)}
                                      className={`flex items-center gap-1 px-2 py-1 rounded text-xs transition-colors ${
                                        (messageReactions[message.id]?.users || []).includes(user?.email || 'Anonymous')
                                          ? 'bg-orange-500 text-white hover:bg-orange-600'
                                          : 'bg-gray-600 text-gray-300 hover:bg-gray-500 hover:text-white'
                                      }`}
                                    >
                                      🔥
                                      <span className="text-xs">
                                        {messageReactions[message.id]?.fire || 0}
                                      </span>
                                    </button>
                                  </div>
                                </div>
                              </div>
                            ))
                          )}
                        </div>
                        
                        {/* Barre de message pour le chat live */}
                        <div className="p-4 border-t border-gray-700">
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={chatMessage}
                              onChange={(e) => setChatMessage(e.target.value)}
                              onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
                              placeholder="Commenter le stream..."
                              className="flex-1 bg-gray-700 border border-gray-600 rounded-lg px-3 py-2 text-white placeholder-gray-400 focus:outline-none focus:border-blue-500 text-sm"
                            />
                            <button
                              onClick={handleSendMessage}
                              className="bg-blue-600 hover:bg-blue-700 px-3 py-2 rounded-lg text-white text-sm"
                            >
                              Envoyer
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : ['fondamentaux', 'general-chat-2', 'general-chat-3', 'general-chat-4'].includes(selectedChannel.id) ? (
                  <div className="flex flex-col h-full">
                    {/* Messages de chat */}
                    <div ref={messagesContainerRef} className={`flex-1 overflow-y-auto overflow-x-hidden p-4 space-y-4 ${selectedChannel.id === 'fondamentaux' ? '' : 'pb-32'}`}>
                      
                      {/* Galerie verticale pour Fondamentaux */}
                      {selectedChannel.id === 'fondamentaux' && (
                        <div className="w-full space-y-6">
                          {Array.from({ length: 16 }, (_, i) => i + 1).map((pageNum) => (
                            <div key={pageNum} className="w-full flex flex-col items-center">
                              <div className="text-center mb-2">
                                <span className="text-sm font-medium text-gray-400">Page {pageNum}/16</span>
                              </div>
                              <img 
                                src={`/fondamentaux/page-${pageNum}.jpg`}
                                alt={`Page ${pageNum}`}
                                className="w-full max-w-3xl rounded-lg shadow-lg border border-gray-700 cursor-pointer hover:opacity-90 transition-opacity"
                                loading="lazy"
                                onClick={() => setSelectedImage(`/fondamentaux/page-${pageNum}.jpg`)}
                              />
                            </div>
                          ))}
                        </div>
                      )}
                      
                      {(messages[selectedChannel.id] || []).length > 0 && 
                        (messages[selectedChannel.id] || []).map((message, index) => {
                          // Vérifier si c'est un nouveau jour par rapport au message précédent
                          let messageDate: Date;
                          
                          // Gérer différents formats de timestamp
                          if (typeof message.timestamp === 'string') {
                            messageDate = new Date(message.timestamp);
                          } else if (typeof message.timestamp === 'number') {
                            // Si c'est un timestamp Firebase (millisecondes)
                            messageDate = new Date(message.timestamp);
                          } else {
                            // Fallback: utiliser la date actuelle
                            messageDate = new Date();
                          }
                          
                          // Vérifier si la date est valide
                          if (isNaN(messageDate.getTime())) {
                            messageDate = new Date(); // Fallback si date invalide
                          }
                          
                          const currentMessageDate = messageDate.toDateString();
                          const previousMessage = index > 0 ? messages[selectedChannel.id][index - 1] : null;
                          let previousMessageDate = null;
                          
                          if (previousMessage) {
                            let prevDate: Date;
                            if (typeof previousMessage.timestamp === 'string') {
                              prevDate = new Date(previousMessage.timestamp);
                            } else if (typeof previousMessage.timestamp === 'number') {
                              prevDate = new Date(previousMessage.timestamp);
                            } else {
                              prevDate = new Date();
                            }
                            
                            if (!isNaN(prevDate.getTime())) {
                              previousMessageDate = prevDate.toDateString();
                            }
                          }
                          
                          const showDateSeparator = index > 0 && previousMessageDate && currentMessageDate !== previousMessageDate;
                          
                          // Formater la date pour l'affichage
                          const today = new Date();
                          const yesterday = new Date(today);
                          yesterday.setDate(yesterday.getDate() - 1);
                          
                          let dayLabel = '';
                          if (messageDate.toDateString() === today.toDateString()) {
                            dayLabel = 'Aujourd\'hui';
                          } else if (messageDate.toDateString() === yesterday.toDateString()) {
                            dayLabel = 'Hier';
                          } else {
                            dayLabel = messageDate.toLocaleDateString('fr-FR', { 
                              weekday: 'long', 
                              day: 'numeric', 
                              month: 'long' 
                            });
                          }

                          return (
                            <div key={message.id} id={`message-${message.id}`}>
                              {/* Message */}
                              <div className="flex items-start gap-3">
                            <div className="h-8 w-8 bg-blue-500 rounded-full flex items-center justify-center text-sm overflow-hidden">
                              {message.author_avatar ? (
                                <img src={message.author_avatar} alt="Profile" className="w-full h-full object-cover" />
                              ) : message.author === 'Admin' ? (
                                'A'
                              ) : message.author === currentUsername ? (
                                currentUsername.charAt(0).toUpperCase()
                              ) : (
                                'U'
                              )}
                            </div>
                            <div className="flex-1">
                              <div className="flex items-center gap-2 mb-1">
                                <span className="font-semibold text-white">{message.author}</span>
                                <span className="text-xs text-gray-400">{message.timestamp}</span>
                              </div>
                              <div 
                                className="bg-gray-700 rounded-lg p-3 hover:shadow-lg hover:shadow-gray-900/50 transition-shadow duration-200 max-w-full break-words"
                                data-signal-id={message.text.includes('[SIGNAL_ID:') ? message.text.match(/\[SIGNAL_ID:([^\]]+)\]/)?.[1] : undefined}
                              >
                                <div className="text-white">
                                  {(() => {
                                    const signalData = formatSignalMessage(message.text);
                                    if (signalData) {
                                      return (
                                        <div>
                                          <div className="bg-gray-800 rounded-lg p-3 border border-gray-600">
                                              <div className="space-y-2">
                                                <div className="flex items-center gap-2">
                                                  <span className="text-lg">🚀</span>
                                                  <span className="font-bold text-white">
                                                    {signalData.type} {signalData.symbol}
                                                  </span>
                                                </div>
                                                {signalData.entry && (
                                                  <div className="flex items-center gap-2 text-sm">
                                                    <span className="text-gray-400">📈</span>
                                                    <span className="text-white">Entry: {signalData.entry}</span>
                                                  </div>
                                                )}
                                                {signalData.tp && (
                                                  <div className="flex items-center gap-2 text-sm">
                                                    <span className="text-gray-400">🎯</span>
                                                    <span className="text-white">TP: {signalData.tp}</span>
                                                  </div>
                                                )}
                                                {signalData.sl && (
                                                  <div className="flex items-center gap-2 text-sm">
                                                    <span className="text-gray-400">🛡️</span>
                                                    <span className="text-white">SL: {signalData.sl}</span>
                                                  </div>
                                                )}
                                                {signalData.rr && (
                                                  <div className="flex items-center gap-2 text-sm">
                                                    <span className="text-gray-400">⚖️</span>
                                                    <span className="text-white">R:R {signalData.rr}</span>
                                                  </div>
                                                )}
                                              </div>
                                          </div>
                                        </div>
                                      );
                                    }
                                    return message.text.includes('[SIGNAL_ID:') ? (
                                      <>
                                        {message.text.split('[SIGNAL_ID:')[0]}
                                        <span className="text-gray-700 text-xs">[SIGNAL_ID:{message.text.split('[SIGNAL_ID:')[1].split(']')[0]}]</span>
                                        {message.text.split(']').slice(1).join(']')}
                                      </>
                                    ) : message.text;
                                  })()}
                                </div>
                                
                                {/* Boutons WIN/LOSS/BE pour les messages de signal (pas pour les messages de fermeture) */}
                                {message.text.includes('[SIGNAL_ID:') && !message.text.includes('SIGNAL FERMÉ') && (() => {
                                  // Extraire l'ID du signal pour vérifier son statut
                                  const signalIdMatch = message.text.match(/\[SIGNAL_ID:([^\]]+)\]/);
                                  const signalId = signalIdMatch ? signalIdMatch[1] : '';
                                  const currentSignal = signals.find(s => s.id === signalId);
                                  const isClosed = currentSignal && ['WIN', 'LOSS', 'BE'].includes(currentSignal.status);
                                  
                                  return (
                                    <div className="mt-3 pt-3 border-t border-gray-600">
                                      {isClosed ? (
                                        <div
                                          className="px-3 py-2 rounded-lg flex flex-col gap-1"
                                          style={
                                            currentSignal?.status === 'WIN'
                                              ? { background: 'rgba(134,239,172,0.15)', border: '1px solid rgba(134,239,172,0.3)' }
                                              : currentSignal?.status === 'LOSS'
                                              ? { background: 'rgba(217,115,115,0.15)', border: '1px solid rgba(217,115,115,0.35)' }
                                              : { background: 'rgba(96,165,250,0.15)', border: '1px solid rgba(96,165,250,0.3)' }
                                          }
                                        >
                                          <span className="text-xs text-gray-400 uppercase tracking-wide">Signal fermé</span>
                                          <div className="flex items-center justify-between">
                                            <span
                                              className="text-sm font-bold"
                                              style={{
                                                color: currentSignal?.status === 'WIN' ? '#86efac' : currentSignal?.status === 'LOSS' ? '#d97373' : '#93c5fd'
                                              }}
                                            >
                                              {currentSignal?.status === 'WIN' ? '🟢 GAGNANT' : currentSignal?.status === 'LOSS' ? '🔴 PERDANT' : '🔵 BREAK-EVEN'}
                                            </span>
                                            {currentSignal?.pnl && (
                                              <span
                                                className="text-sm font-bold"
                                                style={{
                                                  color: currentSignal?.status === 'WIN' ? '#86efac' : currentSignal?.status === 'LOSS' ? '#d97373' : '#93c5fd'
                                                }}
                                              >
                                                {currentSignal.pnl}
                                              </span>
                                            )}
                                          </div>
                                        </div>
                                      ) : (
                                        <span className="text-xs text-gray-400">⏳ EN ATTENTE</span>
                                      )}
                                    </div>
                                  );
                                })()}

                                {message.attachment_data && (
                                  <div className="mt-2 max-w-full overflow-hidden">
                                    <div className="relative">
                                      <img 
                                        src={message.attachment_data} 
                                        alt="Attachment"
                                        className="mt-2 w-full max-w-full h-auto max-h-40 md:max-h-96 object-contain rounded-lg border border-gray-600 cursor-pointer hover:opacity-80 transition-opacity"
                                        onClick={() => setSelectedImage(message.attachment_data)}
                                      />
                                    </div>
                                  </div>
                                )}
                              </div>
                              
                              {/* Bouton de réaction flamme + voir signal d'origine */}
                              <div className="mt-2 flex items-center gap-2 justify-start">
                                <button
                                  onClick={() => handleAddReaction(message.id)}
                                  className={`flex items-center gap-1 px-2 py-1 rounded text-xs transition-colors ${
                                    (messageReactions[message.id]?.users || []).includes(user?.email || 'Anonymous')
                                      ? 'bg-orange-500 text-white hover:bg-orange-600'
                                      : 'bg-gray-600 text-gray-300 hover:bg-gray-500 hover:text-white'
                                  }`}
                                >
                                  🔥
                                  <span className="text-xs">
                                    {messageReactions[message.id]?.fire || 0}
                                  </span>
                                </button>
                                {(() => {
                                  const sd = formatSignalMessage(message.text);
                                  if (!sd || (sd.status !== 'WIN' && sd.status !== 'LOSS') || !sd.signalId) return null;
                                  const currentSignalId = sd.signalId;
                                  return (
                                    <button
                                      onClick={() => {
                                        const channelMessages = (messages[selectedChannel.id] || []);
                                        const originalMessage = channelMessages.find((msg) => {
                                          const msgSignalData = formatSignalMessage(msg.text);
                                          return msgSignalData &&
                                                 msgSignalData.signalId === currentSignalId &&
                                                 msgSignalData.status !== 'CLOSED' &&
                                                 msgSignalData.status !== 'WIN' &&
                                                 msgSignalData.status !== 'LOSS' &&
                                                 msg.id !== message.id;
                                        });
                                        if (originalMessage) {
                                          const element = document.getElementById(`message-${originalMessage.id}`);
                                          if (element) {
                                            element.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                            element.style.backgroundColor = 'rgba(59, 130, 246, 0.3)';
                                            setTimeout(() => { element.style.backgroundColor = ''; }, 2000);
                                          } else {
                                            const fallbackElement = document.querySelector(`[data-signal-id="${currentSignalId}"]`);
                                            if (fallbackElement) {
                                              const container = fallbackElement.closest('[id^="message-"]') || fallbackElement.parentElement;
                                              if (container) {
                                                (container as HTMLElement).scrollIntoView({ behavior: 'smooth', block: 'center' });
                                                (container as HTMLElement).style.backgroundColor = 'rgba(59, 130, 246, 0.3)';
                                                setTimeout(() => { (container as HTMLElement).style.backgroundColor = ''; }, 2000);
                                              }
                                            }
                                          }
                                        }
                                      }}
                                      className="flex items-center gap-1 px-2 py-1 rounded text-xs bg-gray-600 text-gray-300 hover:bg-gray-500 hover:text-white transition-colors"
                                      title="Remonter au signal d'origine"
                                    >
                                      ⬆️
                                    </button>
                                  );
                                })()}
                              </div>

                            </div>
                              </div>
                            </div>
                          );
                        })
                      }
                      <div ref={messagesEndRef} />
                    </div>
                  </div>
                ) : false ? (
                  <div className="flex flex-col h-full">
                    {/* Interface Livestream Desktop */}
                    <div className="flex-1 flex flex-col lg:flex-row gap-4 p-4">
                      {/* Zone de stream */}
                      <div className="flex-1 bg-gray-900 rounded-lg overflow-hidden">
                        {!isLiveStreaming ? (
                          <div className="h-full flex flex-col items-center justify-center p-8">
                            <div className="text-center space-y-4">
                              <div className="w-20 h-20 bg-red-500 rounded-full flex items-center justify-center mx-auto">
                                <svg className="w-10 h-10 text-white" fill="currentColor" viewBox="0 0 24 24">
                                  <path d="M8 5v14l11-7z"/>
                                </svg>
                              </div>
                              <h2 className="text-xl font-bold text-white">Aucun stream en cours</h2>
                              <p className="text-gray-400">Commencez votre session de trading en direct</p>
                              
                              {/* Formulaire de démarrage */}
                              <div className="space-y-3 max-w-md mx-auto">
                                <input
                                  type="text"
                                  placeholder="Titre du stream (ex: Session TradingView - EURUSD)"
                                  value={streamTitle}
                                  onChange={(e) => setStreamTitle(e.target.value)}
                                  className="w-full bg-gray-700 border border-gray-600 rounded-lg px-3 py-2 text-white placeholder-gray-400 focus:outline-none focus:border-blue-500"
                                />
                                <textarea
                                  placeholder="Description (optionnel)"
                                  value={streamDescription}
                                  onChange={(e) => setStreamDescription(e.target.value)}
                                  className="w-full bg-gray-700 border border-gray-600 rounded-lg px-3 py-2 text-white placeholder-gray-400 focus:outline-none focus:border-blue-500"
                                  rows={2}
                                />
                                <div className="flex gap-2">
                                  <button
                                    onClick={handleStartStream}
                                    className="flex-1 bg-red-600 hover:bg-red-700 px-4 py-2 rounded-lg text-white font-medium"
                                  >
                                    🎥 Démarrer Stream
                                  </button>
                                  <button
                                    onClick={handleShareScreen}
                                    className="bg-blue-600 hover:bg-blue-700 px-4 py-2 rounded-lg text-white"
                                  >
                                    📺 Partager Écran
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="h-full flex flex-col">
                            {/* Header du stream */}
                            <div className="bg-gray-800 p-4 border-b border-gray-700">
                              <div className="flex items-center justify-between">
                                <div>
                                  <h3 className="text-lg font-bold text-white">{streamTitle}</h3>
                                  <p className="text-sm text-gray-400">{streamDescription}</p>
                                </div>
                                <div className="flex items-center gap-4">
                                  <div className="flex items-center gap-2 text-red-400">
                                    <div className="w-2 h-2 bg-red-400 rounded-full animate-pulse"></div>
                                    <span className="text-sm font-medium">EN DIRECT</span>
                                  </div>
                                  <div className="flex items-center gap-1 text-gray-400">
                                    <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                                      <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/>
                                    </svg>
                                    <span className="text-sm">{viewerCount} spectateurs</span>
                                  </div>
                                  <button
                                    onClick={handleStopStream}
                                    className="bg-gray-600 hover:bg-gray-500 px-3 py-1 rounded text-sm text-white"
                                  >
                                    Arrêter
                                  </button>
                                </div>
                              </div>
                            </div>
                            
                            {/* Zone de vidéo */}
                            <div className="flex-1 bg-black flex items-center justify-center">
                              <div className="text-center text-gray-400">
                                <div className="w-16 h-16 bg-gray-800 rounded-lg flex items-center justify-center mx-auto mb-4">
                                  <svg className="w-8 h-8" fill="currentColor" viewBox="0 0 24 24">
                                    <path d="M17 10.5V7c0-.55-.45-1-1-1H4c-.55 0-1 .45-1 1v10c0 .55.45 1 1 1h12c.55 0 1-.45 1-1v-3.5l4 4v-11l-4 4z"/>
                                  </svg>
                                </div>
                                <p className="text-sm">Stream en cours...</p>
                                <p className="text-xs mt-1">Partagez votre écran TradingView</p>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                      
                      {/* Chat live */}
                      <div className="w-full lg:w-80 bg-gray-800 rounded-lg flex flex-col">
                        <div className="p-4 border-b border-gray-700">
                          <h3 className="font-semibold text-white">💬 Chat Live</h3>
                          <p className="text-xs text-gray-400">{viewerCount} spectateurs en ligne</p>
                        </div>
                        
                        <div className="flex-1 overflow-y-auto p-4 space-y-3">
                          {(messages[''] || []).length === 0 ? (
                            <div className="text-center py-8">
                              <div className="text-gray-400 text-sm">Aucun message</div>
                              <div className="text-gray-500 text-xs mt-1">Soyez le premier à commenter !</div>
                            </div>
                          ) : (
                            (messages[''] || []).map((message) => (
                              <div key={message.id} className="flex items-start gap-2">
                                <div className="h-6 w-6 bg-blue-500 rounded-full flex items-center justify-center text-xs overflow-hidden">
                                  {message.author === currentUsername && profileImage ? (
                                    <img src={profileImage} alt="Profile" className="w-full h-full object-cover" />
                                  ) : (
                                    'T'
                                  )}
                                </div>
                                <div className="flex-1">
                                  <div className="flex items-center gap-2 mb-1">
                                    <span className="font-medium text-white text-sm">{message.author}</span>
                                    <span className="text-xs text-gray-400">{message.timestamp}</span>
                                  </div>
                                  <div className="bg-gray-700 rounded-lg p-2">
                                    <p className="text-white text-sm">{message.text}</p>
                                  </div>
                                </div>
                                
                                {/* Bouton de réaction flamme pour les messages (en dehors du conteneur gris) */}
                                <div className="mt-2 flex justify-start">
                                  <button
                                    onClick={() => handleAddReaction(message.id)}
                                    className={`flex items-center gap-1 px-2 py-1 rounded text-xs transition-colors ${
                                      (messageReactions[message.id]?.users || []).includes(user?.email || 'Anonymous')
                                        ? 'bg-orange-500 text-white hover:bg-orange-600'
                                        : 'bg-gray-600 text-gray-300 hover:bg-gray-500 hover:text-white'
                                    }`}
                                  >
                                    🔥
                                    <span className="text-xs">
                                      {messageReactions[message.id]?.fire || 0}
                                    </span>
                                  </button>
                                </div>
                              </div>
                            ))
                          )}
                        </div>
                        
                        {/* Barre de message pour le chat live */}
                        <div className="p-4 border-t border-gray-700">
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={chatMessage}
                              onChange={(e) => setChatMessage(e.target.value)}
                              onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
                              placeholder="Commenter le stream..."
                              className="flex-1 bg-gray-700 border border-gray-600 rounded-lg px-3 py-2 text-white placeholder-gray-400 focus:outline-none focus:border-blue-500 text-sm"
                            />
                            <button
                              onClick={handleSendMessage}
                              className="bg-blue-600 hover:bg-blue-700 px-3 py-2 rounded-lg text-white text-sm"
                            >
                              Envoyer
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            )}
          </div>
        </div>
        {/* Desktop Content Area */}
        <div className="hidden md:block flex-1 overflow-y-auto overflow-x-hidden">
          {showFeed ? (
            <HomeFeed
              isAdmin={isAdmin}
              userId={user?.id || ''}
              username={currentUsername || ''}
              sessionToken={sessionToken}
              shareChannels={isAdmin ? feedShareChannels : undefined}
              onShareToChannel={isAdmin ? handleShareToChannel : undefined}
            />
          ) : (view === 'calendar' || selectedChannel.id === 'trading-journal' || selectedChannel.id === 'tpln-model' || selectedChannel.id === 'check-trade' || selectedChannel.id === 'support') ? (
            getTradingCalendar()
          ) : (
            <div className="p-4 md:p-6 space-y-4 w-full" style={{ paddingTop: '80px', paddingBottom: '80px' }}>
              {/* Bouton + Signal supprimé - seul admin peut créer des signaux */}

              {/* Affichage du calendrier pour le canal calendrier */}
              {view === 'signals' && (selectedChannel.id === 'calendrier' || selectedChannel.id === 'journal' || selectedChannel.id === 'check-trade') ? (
                getTradingCalendar()
              ) : null}
              
              {/* Affichage des signaux */}
                              {view === 'signals' && !['fondamentaux', 'general-chat-2', 'general-chat-3', 'general-chat-4', 'profit-loss', 'video', 'livestream-premium', 'trading-hub', '', 'calendrier', 'journal', 'check-trade'].includes(selectedChannel.id) ? (
                <div className="space-y-4">
                  {signals.filter(signal => signal.channel_id === selectedChannel.id).length === 0 ? (
                    <div className="text-center py-8">
                      <div className="text-gray-400 text-sm">Aucun signal pour le moment</div>
                      <div className="text-gray-500 text-xs mt-1">Créez votre premier signal avec le bouton "+"</div>
                    </div>
                  ) : (
                    signals.filter(signal => signal.channel_id === selectedChannel.id).map((signal) => (
                      <div key={signal.id} id={`signal-${signal.id}`} className="flex items-start gap-3">
                        <div className="h-10 w-10 bg-blue-500 rounded-full flex items-center justify-center text-sm overflow-hidden">
                          {profileImage ? (
                            <img src={profileImage} alt="Profile" className="w-full h-full object-cover" />
                          ) : (
                            'TT'
                          )}
                        </div>
                        <div className="flex-1">
                          <div className="flex items-center gap-2 mb-2">
                            <span className="font-semibold text-white">TheTheTrader</span>
                            <span className="text-xs text-gray-400">{signal.timestamp}</span>
                          </div>

                          <div className="bg-gray-800 rounded-lg p-4 border border-gray-700 max-w-full md:max-w-2xl">
                            <div className="space-y-3">
                              {/* Header avec titre et indicateur */}
                                <div className="flex items-center gap-2">
                                <div className={`w-3 h-3 rounded-full ${signal.status === 'ACTIVE' ? 'bg-green-200/60' : 'bg-gray-500'}`}></div>
                                <h3 className="font-bold text-white text-lg">
                                  Signal {signal.type} {signal.symbol} – {signal.timeframe}
                                </h3>
                              </div>
                              
                              {/* Détails du signal */}
                              <div className="space-y-2">
                                  {signal.entry !== 'N/A' && (
                                    <div className="flex items-center gap-2">
                                    <span className="text-blue-400 text-sm">🔹</span>
                                    <span className="text-white">Entrée : {signal.entry} USD</span>
                                    </div>
                                  )}
                                  {signal.stopLoss !== 'N/A' && (
                                    <div className="flex items-center gap-2">
                                    <span className="text-blue-400 text-sm">🔹</span>
                                    <span className="text-white">Stop Loss : {signal.stopLoss} USD</span>
                                    </div>
                                  )}
                                {signal.takeProfit !== 'N/A' && (
                                    <div className="flex items-center gap-2">
                                    <span className="text-blue-400 text-sm">🔹</span>
                                    <span className="text-white">Take Profit : {signal.takeProfit} USD</span>
                                    </div>
                                  )}
                                </div>
                              
                              {/* Ratio R:R */}
                              {signal.entry !== 'N/A' && signal.takeProfit !== 'N/A' && signal.stopLoss !== 'N/A' && (
                                <div className="flex items-center gap-2 pt-2 border-t border-gray-600">
                                  <span className="text-red-400 text-sm">🎯</span>
                                  <span className="text-white text-sm">
                                    Ratio R:R : ≈ {calculateRiskReward(signal.entry, signal.takeProfit, signal.stopLoss)}
                                  </span>
                              </div>
                              )}

                              {/* Message de fermeture */}
                              {signal.closeMessage && (
                                <div className="flex items-center justify-between pt-2 border-t border-gray-600">
                                  <div className="flex items-center gap-2">
                                    <span className="text-yellow-400 text-sm">🔒</span>
                                    <span className="text-yellow-400 text-sm font-medium">
                                      {signal.closeMessage}
                                    </span>
                                  </div>
                                  {/* Flèche pour remonter au signal initial */}
                                  {signal.status !== 'ACTIVE' && (
                                    <button
                                      onClick={() => {
                                        // Chercher le signal initial (ACTIVE) avec le même symbol et timeframe
                                        const allSignals = signals.filter(s => s.channel_id === selectedChannel.id);
                                        const originalSignal = allSignals.find((s) => 
                                          s.id !== signal.id && 
                                          s.symbol === signal.symbol && 
                                          s.timeframe === signal.timeframe && 
                                          s.status === 'ACTIVE'
                                        );
                                        
                                        if (originalSignal) {
                                          const element = document.getElementById(`signal-${originalSignal.id}`);
                                          if (element) {
                                            element.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                            element.style.backgroundColor = 'rgba(59, 130, 246, 0.3)';
                                            setTimeout(() => {
                                              element.style.backgroundColor = '';
                                            }, 2000);
                                          }
                                        }
                                      }}
                                      className="flex items-center gap-1 text-yellow-400 hover:text-yellow-300 transition-colors text-sm font-medium cursor-pointer"
                                      title="Remonter au signal d'origine"
                                    >
                                      <span className="text-lg">⬆️</span>
                                      <span className="text-xs">Voir le signal</span>
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>

                          {signal.image && (
                            <div className="mt-2">
                              <img 
                                src={signal.image} 
                                alt="Signal screenshot"
                                className="max-w-full md:max-w-2xl rounded-lg border border-gray-600"
                              />
                            </div>
                          )}

                          {signal.closure_image && (
                            <div className="mt-2">
                              <div className="text-xs text-gray-400 mb-1">📸 Photo de clôture:</div>
                              <img 
                                src={signal.closure_image} 
                                alt="Closure screenshot"
                                className="max-w-full md:max-w-2xl rounded-lg border border-gray-600"
                              />
                            </div>
                          )}

                          {/* Boutons de statut supprimés - seul admin peut changer WIN/LOSS/BE */}


                        </div>
                      </div>
                    ))
                  )}
                </div>
              ) : ['fondamentaux', 'general-chat-2', 'general-chat-3', 'general-chat-4'].includes(selectedChannel.id) ? (
                <div className="flex flex-col h-full">
                  {/* Messages de chat */}
                  <div ref={messagesContainerRef} className={`flex-1 overflow-y-auto overflow-x-hidden p-4 space-y-4 ${selectedChannel.id === 'fondamentaux' ? '' : 'pb-32'}`}>
                      
                      {/* Galerie verticale pour Fondamentaux */}
                      {selectedChannel.id === 'fondamentaux' && (
                        <div className="w-full space-y-6">
                          {Array.from({ length: 16 }, (_, i) => i + 1).map((pageNum) => (
                            <div key={pageNum} className="w-full flex flex-col items-center">
                              <div className="text-center mb-2">
                                <span className="text-sm font-medium text-gray-400">Page {pageNum}/16</span>
                              </div>
                              <img 
                                src={`/fondamentaux/page-${pageNum}.jpg`}
                                alt={`Page ${pageNum}`}
                                className="w-full max-w-3xl rounded-lg shadow-lg border border-gray-700 cursor-pointer hover:opacity-90 transition-opacity"
                                loading="lazy"
                                onClick={() => setSelectedImage(`/fondamentaux/page-${pageNum}.jpg`)}
                              />
                            </div>
                          ))}
                        </div>
                      )}
                      
                      {(messages[selectedChannel.id] || []).length > 0 && 
                        (messages[selectedChannel.id] || []).map((message, index) => {
                          // Vérifier si c'est un nouveau jour par rapport au message précédent
                          let messageDate: Date;
                          
                          // Gérer différents formats de timestamp
                          if (typeof message.timestamp === 'string') {
                            messageDate = new Date(message.timestamp);
                          } else if (typeof message.timestamp === 'number') {
                            // Si c'est un timestamp Firebase (millisecondes)
                            messageDate = new Date(message.timestamp);
                          } else {
                            // Fallback: utiliser la date actuelle
                            messageDate = new Date();
                          }
                          
                          // Vérifier si la date est valide
                          if (isNaN(messageDate.getTime())) {
                            messageDate = new Date(); // Fallback si date invalide
                          }
                          
                          const currentMessageDate = messageDate.toDateString();
                          const previousMessage = index > 0 ? messages[selectedChannel.id][index - 1] : null;
                          let previousMessageDate = null;
                          
                          if (previousMessage) {
                            let prevDate: Date;
                            if (typeof previousMessage.timestamp === 'string') {
                              prevDate = new Date(previousMessage.timestamp);
                            } else if (typeof previousMessage.timestamp === 'number') {
                              prevDate = new Date(previousMessage.timestamp);
                            } else {
                              prevDate = new Date();
                            }
                            
                            if (!isNaN(prevDate.getTime())) {
                              previousMessageDate = prevDate.toDateString();
                            }
                          }
                          
                          const showDateSeparator = index > 0 && previousMessageDate && currentMessageDate !== previousMessageDate;
                          
                          // Formater la date pour l'affichage
                          const today = new Date();
                          const yesterday = new Date(today);
                          yesterday.setDate(yesterday.getDate() - 1);
                          
                          let dayLabel = '';
                          if (messageDate.toDateString() === today.toDateString()) {
                            dayLabel = 'Aujourd\'hui';
                          } else if (messageDate.toDateString() === yesterday.toDateString()) {
                            dayLabel = 'Hier';
                          } else {
                            dayLabel = messageDate.toLocaleDateString('fr-FR', { 
                              weekday: 'long', 
                              day: 'numeric', 
                              month: 'long' 
                            });
                          }

                          return (
                            <div key={message.id} id={`message-${message.id}`}>
                              {/* Message */}
                              <div className="flex items-start gap-3">
                            <div className="h-8 w-8 bg-blue-500 rounded-full flex items-center justify-center text-sm overflow-hidden">
                              {message.author_avatar ? (
                                <img src={message.author_avatar} alt="Profile" className="w-full h-full object-cover" />
                              ) : message.author === 'Admin' ? (
                                'A'
                              ) : message.author === currentUsername ? (
                                currentUsername.charAt(0).toUpperCase()
                              ) : (
                                'U'
                              )}
                            </div>
                            <div className="flex-1">
                              <div className="flex items-center gap-2 mb-1">
                                <span className="font-semibold text-white">{message.author}</span>
                                <span className="text-xs text-gray-400">{message.timestamp}</span>
                              </div>
                              <div 
                                className="bg-gray-700 rounded-lg p-3 hover:shadow-lg hover:shadow-gray-900/50 transition-shadow duration-200 max-w-full break-words"
                                data-signal-id={message.text.includes('[SIGNAL_ID:') ? message.text.match(/\[SIGNAL_ID:([^\]]+)\]/)?.[1] : undefined}
                              >
                                <div className="text-white">
                                  {(() => {
                                    const signalData = formatSignalMessage(message.text);
                                    if (signalData) {
                                      return (
                                        <div>
                                          <div className="bg-gray-800 rounded-lg p-3 border border-gray-600">
                                              <div className="space-y-2">
                                                <div className="flex items-center gap-2">
                                                  <span className="text-lg">🚀</span>
                                                  <span className="font-bold text-white">
                                                    {signalData.type} {signalData.symbol}
                                                  </span>
                                                </div>
                                                {signalData.entry && (
                                                  <div className="flex items-center gap-2 text-sm">
                                                    <span className="text-gray-400">📈</span>
                                                    <span className="text-white">Entry: {signalData.entry}</span>
                                                  </div>
                                                )}
                                                {signalData.tp && (
                                                  <div className="flex items-center gap-2 text-sm">
                                                    <span className="text-gray-400">🎯</span>
                                                    <span className="text-white">TP: {signalData.tp}</span>
                                                  </div>
                                                )}
                                                {signalData.sl && (
                                                  <div className="flex items-center gap-2 text-sm">
                                                    <span className="text-gray-400">🛡️</span>
                                                    <span className="text-white">SL: {signalData.sl}</span>
                                                  </div>
                                                )}
                                                {signalData.rr && (
                                                  <div className="flex items-center gap-2 text-sm">
                                                    <span className="text-gray-400">⚖️</span>
                                                    <span className="text-white">R:R {signalData.rr}</span>
                                                  </div>
                                                )}
                                              </div>
                                          </div>
                                        </div>
                                      );
                                    }
                                    return message.text.includes('[SIGNAL_ID:') ? (
                                      <>
                                        {message.text.split('[SIGNAL_ID:')[0]}
                                        <span className="text-gray-700 text-xs">[SIGNAL_ID:{message.text.split('[SIGNAL_ID:')[1].split(']')[0]}]</span>
                                        {message.text.split(']').slice(1).join(']')}
                                      </>
                                    ) : message.text;
                                  })()}
                                </div>
                                
                                {/* Boutons WIN/LOSS/BE pour les messages de signal (pas pour les messages de fermeture) */}
                                {message.text.includes('[SIGNAL_ID:') && !message.text.includes('SIGNAL FERMÉ') && (() => {
                                  // Extraire l'ID du signal pour vérifier son statut
                                  const signalIdMatch = message.text.match(/\[SIGNAL_ID:([^\]]+)\]/);
                                  const signalId = signalIdMatch ? signalIdMatch[1] : '';
                                  const currentSignal = signals.find(s => s.id === signalId);
                                  const isClosed = currentSignal && ['WIN', 'LOSS', 'BE'].includes(currentSignal.status);
                                  
                                  return (
                                    <div className="mt-3 pt-3 border-t border-gray-600">
                                      {isClosed ? (
                                        <div
                                          className="px-3 py-2 rounded-lg flex flex-col gap-1"
                                          style={
                                            currentSignal?.status === 'WIN'
                                              ? { background: 'rgba(134,239,172,0.15)', border: '1px solid rgba(134,239,172,0.3)' }
                                              : currentSignal?.status === 'LOSS'
                                              ? { background: 'rgba(217,115,115,0.15)', border: '1px solid rgba(217,115,115,0.35)' }
                                              : { background: 'rgba(96,165,250,0.15)', border: '1px solid rgba(96,165,250,0.3)' }
                                          }
                                        >
                                          <span className="text-xs text-gray-400 uppercase tracking-wide">Signal fermé</span>
                                          <div className="flex items-center justify-between">
                                            <span
                                              className="text-sm font-bold"
                                              style={{
                                                color: currentSignal?.status === 'WIN' ? '#86efac' : currentSignal?.status === 'LOSS' ? '#d97373' : '#93c5fd'
                                              }}
                                            >
                                              {currentSignal?.status === 'WIN' ? '🟢 GAGNANT' : currentSignal?.status === 'LOSS' ? '🔴 PERDANT' : '🔵 BREAK-EVEN'}
                                            </span>
                                            {currentSignal?.pnl && (
                                              <span
                                                className="text-sm font-bold"
                                                style={{
                                                  color: currentSignal?.status === 'WIN' ? '#86efac' : currentSignal?.status === 'LOSS' ? '#d97373' : '#93c5fd'
                                                }}
                                              >
                                                {currentSignal.pnl}
                                              </span>
                                            )}
                                          </div>
                                        </div>
                                      ) : (
                                        <span className="text-xs text-gray-400">⏳ EN ATTENTE</span>
                                      )}
                                    </div>
                                  );
                                })()}

                                {message.attachment_data && (
                                  <div className="mt-2 max-w-full overflow-hidden">
                                    <div className="relative">
                                      <img 
                                        src={message.attachment_data} 
                                        alt="Attachment"
                                        className="mt-2 w-full max-w-full h-auto max-h-40 md:max-h-96 object-contain rounded-lg border border-gray-600 cursor-pointer hover:opacity-80 transition-opacity"
                                        onClick={() => setSelectedImage(message.attachment_data)}
                                      />
                                    </div>
                                  </div>
                                )}
                              </div>
                              
                              {/* Bouton de réaction flamme + voir signal d'origine */}
                              <div className="mt-2 flex items-center gap-2 justify-start">
                                <button
                                  onClick={() => handleAddReaction(message.id)}
                                  className={`flex items-center gap-1 px-2 py-1 rounded text-xs transition-colors ${
                                    (messageReactions[message.id]?.users || []).includes(user?.email || 'Anonymous')
                                      ? 'bg-orange-500 text-white hover:bg-orange-600'
                                      : 'bg-gray-600 text-gray-300 hover:bg-gray-500 hover:text-white'
                                  }`}
                                >
                                  🔥
                                  <span className="text-xs">
                                    {messageReactions[message.id]?.fire || 0}
                                  </span>
                                </button>
                                {(() => {
                                  const sd = formatSignalMessage(message.text);
                                  if (!sd || (sd.status !== 'WIN' && sd.status !== 'LOSS') || !sd.signalId) return null;
                                  const currentSignalId = sd.signalId;
                                  return (
                                    <button
                                      onClick={() => {
                                        const channelMessages = (messages[selectedChannel.id] || []);
                                        const originalMessage = channelMessages.find((msg) => {
                                          const msgSignalData = formatSignalMessage(msg.text);
                                          return msgSignalData &&
                                                 msgSignalData.signalId === currentSignalId &&
                                                 msgSignalData.status !== 'CLOSED' &&
                                                 msgSignalData.status !== 'WIN' &&
                                                 msgSignalData.status !== 'LOSS' &&
                                                 msg.id !== message.id;
                                        });
                                        if (originalMessage) {
                                          const element = document.getElementById(`message-${originalMessage.id}`);
                                          if (element) {
                                            element.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                            element.style.backgroundColor = 'rgba(59, 130, 246, 0.3)';
                                            setTimeout(() => { element.style.backgroundColor = ''; }, 2000);
                                          } else {
                                            const fallbackElement = document.querySelector(`[data-signal-id="${currentSignalId}"]`);
                                            if (fallbackElement) {
                                              const container = fallbackElement.closest('[id^="message-"]') || fallbackElement.parentElement;
                                              if (container) {
                                                (container as HTMLElement).scrollIntoView({ behavior: 'smooth', block: 'center' });
                                                (container as HTMLElement).style.backgroundColor = 'rgba(59, 130, 246, 0.3)';
                                                setTimeout(() => { (container as HTMLElement).style.backgroundColor = ''; }, 2000);
                                              }
                                            }
                                          }
                                        }
                                      }}
                                      className="flex items-center gap-1 px-2 py-1 rounded text-xs bg-gray-600 text-gray-300 hover:bg-gray-500 hover:text-white transition-colors"
                                      title="Remonter au signal d'origine"
                                    >
                                      ⬆️
                                    </button>
                                  );
                                })()}
                              </div>

                            </div>
                              </div>
                            </div>
                          );
                        })
                      }
                      <div ref={messagesEndRef} />
                    </div>
                  </div>
              ) : false ? (
                <div className="flex flex-col h-full">
                  {/* Interface Livestream Desktop */}
                  <div className="flex-1 flex flex-col lg:flex-row gap-4 p-4">
                    {/* Zone de stream */}
                    <div className="flex-1 bg-gray-900 rounded-lg overflow-hidden">
                      {!isLiveStreaming ? (
                        <div className="h-full flex flex-col items-center justify-center p-8">
                          <div className="text-center space-y-4">
                            <div className="w-20 h-20 bg-red-500 rounded-full flex items-center justify-center mx-auto">
                              <svg className="w-10 h-10 text-white" fill="currentColor" viewBox="0 0 24 24">
                                <path d="M8 5v14l11-7z"/>
                              </svg>
                            </div>
                            <h2 className="text-xl font-bold text-white">Aucun stream en cours</h2>
                            <p className="text-gray-400">Commencez votre session de trading en direct</p>
                            
                            {/* Formulaire de démarrage */}
                            <div className="space-y-3 max-w-md mx-auto">
                              <input
                                type="text"
                                placeholder="Titre du stream (ex: Session TradingView - EURUSD)"
                                value={streamTitle}
                                onChange={(e) => setStreamTitle(e.target.value)}
                                className="w-full bg-gray-700 border border-gray-600 rounded-lg px-3 py-2 text-white placeholder-gray-400 focus:outline-none focus:border-blue-500"
                              />
                              <textarea
                                placeholder="Description (optionnel)"
                                value={streamDescription}
                                onChange={(e) => setStreamDescription(e.target.value)}
                                className="w-full bg-gray-700 border border-gray-600 rounded-lg px-3 py-2 text-white placeholder-gray-400 focus:outline-none focus:border-blue-500"
                                rows={2}
                              />
                              <div className="flex gap-2">
                                <button
                                  onClick={handleStartStream}
                                  className="flex-1 bg-red-600 hover:bg-red-700 px-4 py-2 rounded-lg text-white font-medium"
                                >
                                  🎥 Démarrer Stream
                                </button>
                                <button
                                  onClick={handleShareScreen}
                                  className="bg-blue-600 hover:bg-blue-700 px-4 py-2 rounded-lg text-white"
                                >
                                  📺 Partager Écran
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="h-full flex flex-col">
                          {/* Header du stream */}
                          <div className="bg-gray-800 p-4 border-b border-gray-700">
                            <div className="flex items-center justify-between">
                              <div>
                                <h3 className="text-lg font-bold text-white">{streamTitle}</h3>
                                <p className="text-sm text-gray-400">{streamDescription}</p>
                              </div>
                              <div className="flex items-center gap-4">
                                <div className="flex items-center gap-2 text-red-400">
                                  <div className="w-2 h-2 bg-red-400 rounded-full animate-pulse"></div>
                                  <span className="text-sm font-medium">EN DIRECT</span>
                                </div>
                                <div className="flex items-center gap-1 text-gray-400">
                                  <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                                    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/>
                                  </svg>
                                  <span className="text-sm">{viewerCount} spectateurs</span>
                                </div>
                                <button
                                  onClick={handleStopStream}
                                  className="bg-gray-600 hover:bg-gray-500 px-3 py-1 rounded text-sm text-white"
                                >
                                  Arrêter
                                </button>
                              </div>
                            </div>
                          </div>
                          
                          {/* Zone de vidéo */}
                          <div className="flex-1 bg-black flex items-center justify-center">
                            <div className="text-center text-gray-400">
                              <div className="w-16 h-16 bg-gray-800 rounded-lg flex items-center justify-center mx-auto mb-4">
                                <svg className="w-8 h-8" fill="currentColor" viewBox="0 0 24 24">
                                  <path d="M17 10.5V7c0-.55-.45-1-1-1H4c-.55 0-1 .45-1 1v10c0 .55.45 1 1 1h12c.55 0 1-.45 1-1v-3.5l4 4v-11l-4 4z"/>
                                </svg>
                              </div>
                              <p className="text-sm">Stream en cours...</p>
                              <p className="text-xs mt-1">Partagez votre écran TradingView</p>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                    
                    {/* Chat live */}
                    <div className="w-full lg:w-80 bg-gray-800 rounded-lg flex flex-col">
                      <div className="p-4 border-b border-gray-700">
                        <h3 className="font-semibold text-white">💬 Chat Live</h3>
                        <p className="text-xs text-gray-400">{viewerCount} spectateurs en ligne</p>
                      </div>
                      
                      <div className="flex-1 overflow-y-auto p-4 space-y-3">
                        {(messages[''] || []).length === 0 ? (
                      <div className="text-center py-8">
                            <div className="text-gray-400 text-sm">Aucun message</div>
                            <div className="text-gray-500 text-xs mt-1">Soyez le premier à commenter !</div>
                      </div>
                    ) : (
                          (messages[''] || []).map((message) => (
                            <div key={message.id} className="flex items-start gap-2">
                              <div className="h-6 w-6 bg-blue-500 rounded-full flex items-center justify-center text-xs overflow-hidden">
                                {message.author_avatar ? (
                                  <img src={message.author_avatar} alt="Profile" className="w-full h-full object-cover" />
                                ) : message.author === 'Admin' ? (
                                  'A'
                              ) : message.author === currentUsername ? (
                                currentUsername.charAt(0).toUpperCase()
                                ) : (
                                'U'
                                )}
                              </div>
                              <div className="flex-1">
                                <div className="flex items-center gap-2 mb-1">
                                  <span className="font-medium text-white text-sm">{message.author}</span>
                                  <span className="text-xs text-gray-400">{message.timestamp}</span>
                                </div>
                                <div className="bg-gray-700 rounded-lg p-2">
                                  <p className="text-white text-sm">{message.text}</p>
                                  
                                  {/* Bouton de réaction flamme pour les messages */}
                                  <div className="mt-2 pt-2 border-t border-gray-600">
                                    <button
                                      onClick={() => handleAddReaction(message.id)}
                                      className={`flex items-center gap-1 px-2 py-1 rounded text-xs transition-colors ${
                                        (messageReactions[message.id]?.users || []).includes(user?.email || 'Anonymous')
                                          ? 'bg-orange-500 text-white hover:bg-orange-600'
                                          : 'bg-gray-600 text-gray-300 hover:bg-gray-500 hover:text-white'
                                      }`}
                                    >
                                      🔥
                                      <span className="text-xs">
                                        {messageReactions[message.id]?.fire || 0}
                                      </span>
                                    </button>
                                  </div>
                                </div>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                      
                      {/* Barre de message pour le chat live */}
                      <div className="p-4 border-t border-gray-700">
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={chatMessage}
                            onChange={(e) => setChatMessage(e.target.value)}
                            onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
                            placeholder="Commenter le stream..."
                            className="flex-1 bg-gray-700 border border-gray-600 rounded-lg px-3 py-2 text-white placeholder-gray-400 focus:outline-none focus:border-blue-500 text-sm"
                          />
                          <button
                            onClick={handleSendMessage}
                            className="bg-blue-600 hover:bg-blue-700 px-3 py-2 rounded-lg text-white text-sm"
                          >
                            Envoyer
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ) : selectedChannel.id === 'profit-loss' ? (
                <ProfitLoss />
              ) : (selectedChannel.id === 'video' || selectedChannel.id === 'livestream-premium') ? (
                <div className="flex flex-col h-full bg-gray-900">
                  <LiveStreamViewer
                    roomName={selectedChannel.id === 'livestream-premium' ? 'stream-premium' : 'stream-public'}
                    userId={user?.id || 'guest'}
                    identity={currentUsername || user?.id || 'guest'}
                    label={selectedChannel.id === 'livestream-premium' ? 'Livestream Premium' : 'Livestream'}
                  />
                </div>
              ) : selectedChannel.id === 'trading-hub' ? (
                <div className="flex flex-col h-full bg-gray-900">
                  {/* Trading Hub - RumbleTalk */}
                  <div className="flex-1 flex flex-col p-4">
                    <div className="text-center mb-4">
                      <h1 className="text-3xl font-bold text-white mb-2">💬 Trading Hub</h1>
                      <p className="text-gray-400">Discute avec la communauté en temps réel</p>
                    </div>
                    
                    {/* RumbleTalk Chat */}
                    <div className="flex-1 flex items-center justify-center">
                      <RumbleTalk />
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </div>
      </div>

      {/* Modal de création de signal */}
      {/* Modal de signal supprimée - seul admin peut créer des signaux */}

      {/* Modal pour ajouter un trade */}
      {showTradeModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-800 rounded-lg w-full max-w-md max-h-[90vh] overflow-y-auto">
            <div className="p-6">
              <div className="flex justify-between items-center mb-4">
                <h2 className="text-lg font-semibold text-white">{editingTrade ? 'Modifier le trade' : 'Ajouter un trade'}</h2>
                <button 
                  onClick={() => { setSelectedAccounts([]); setEditingTrade(null); setShowTradeModal(false); }}
                  className="text-gray-400 hover:text-white"
                >
                  ✕
                </button>
              </div>
              
              <div className="space-y-4">
                {/* Zone de collage TradingView */}
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">📋 Coller depuis TradingView</label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <textarea
                      placeholder="Appuyez ici → maintenez → Coller"
                      rows={4}
                      onPaste={(e) => {
                        e.preventDefault();
                        const html = e.clipboardData.getData('text/html') || '';
                        const text = e.clipboardData.getData('text') || '';
                        const el = e.target as HTMLTextAreaElement;
                        el.value = text || '(vide)';
                        if (!text && !html) { setClipboardTradeStatus('err'); setTimeout(() => setClipboardTradeStatus('idle'), 3000); return; }

                        const extracted: Record<string, any> = {};
                        let found = false;

                        // Essai parsing HTML TradingView (data-tradingview-clip)
                        if (html.includes('data-tradingview-clip')) {
                          try {
                            const match = html.match(/data-tradingview-clip="([^"]+)"/);
                            if (match?.[1]) {
                              const data = JSON.parse(match[1].replace(/&(?:quot|#34);/g, '"'));
                              const source = data.sources?.[0]?.source;
                              const points = source?.points;
                              const state = source?.state;
                              if (points?.length >= 2) {
                                found = true;
                                let ticker = (state?.symbol || '').split(':')[1] || state?.symbol || '';
                                if (ticker.startsWith('NQ1')) ticker = 'NQ';
                                else if (ticker.startsWith('ES1')) ticker = 'ES';
                                else if (ticker.startsWith('MNQ')) ticker = 'MNQ';
                                extracted.symbol = ticker;
                                const type = source?.type || '';
                                extracted.tradeType = /long/i.test(type) ? 'BUY' : 'SELL';
                                extracted.outcome = 'WIN';
                                extracted.entryPrice = points[0]?.price?.toString();
                                extracted.exitPrice = points[points.length - 1]?.price?.toString();
                                const { stopLevel, profitLevel } = state || {};
                                if (stopLevel && profitLevel && extracted.entryPrice) {
                                  const entry = parseFloat(extracted.entryPrice);
                                  extracted.stopLoss = (extracted.tradeType === 'BUY' ? entry - stopLevel / 4 : entry + stopLevel / 4).toString();
                                  extracted.rr = (Math.round((profitLevel / stopLevel) * 100) / 100).toString();
                                }
                              }
                            }
                          } catch {}
                        }

                        // Fallback texte (supporte le français TradingView mobile)
                        if (!found) {
                          if (/buy|long|longue/i.test(text)) { extracted.tradeType = 'BUY'; extracted.outcome = 'WIN'; found = true; }
                          else if (/sell|short|courte/i.test(text)) { extracted.tradeType = 'SELL'; extracted.outcome = 'WIN'; found = true; }
                          const sym = text.match(/\b([A-Z]{1,6}\d*(?:USD|BTC|ETH|EUR)?)\b/);
                          if (sym) { extracted.symbol = sym[1]; found = true; }
                          const nums = text.match(/\b\d+(\.\d+)?\b/g) || [];
                          if (nums.length >= 2) { extracted.entryPrice = nums[0]; extracted.exitPrice = nums[1]; if (nums.length >= 3) extracted.stopLoss = nums[2]; found = true; }
                        }

                        if (found) {
                          if (extracted.symbol) setTradeData(prev => ({ ...prev, symbol: extracted.symbol }));
                          if (extracted.tradeType) setTradeData(prev => ({ ...prev, type: extracted.tradeType }));
                          if (extracted.outcome) setTradeData(prev => ({ ...prev, status: extracted.outcome }));
                          if (extracted.entryPrice) setTradeData(prev => ({ ...prev, entry: extracted.entryPrice }));
                          if (extracted.exitPrice) setTradeData(prev => ({ ...prev, exit: extracted.exitPrice }));
                          if (extracted.stopLoss) setTradeData(prev => ({ ...prev, stopLoss: extracted.stopLoss }));
                          setClipboardTradeStatus('ok');
                          el.value = `✅ ${extracted.tradeType || ''} ${extracted.symbol || ''} — Entrée: ${extracted.entryPrice || '?'} TP: ${extracted.exitPrice || '?'} SL: ${extracted.stopLoss || '?'}`;
                        } else {
                          setClipboardTradeStatus('err');
                        }
                        setTimeout(() => setClipboardTradeStatus('idle'), 5000);
                      }}
                      className="flex-1 bg-gray-700 border rounded px-3 py-2 text-sm resize-none text-white"
                      style={{
                        borderColor: clipboardTradeStatus === 'ok' ? '#16a34a' : clipboardTradeStatus === 'err' ? '#dc2626' : '#4b5563',
                        outline: 'none',
                      }}
                    />
                  </div>
                  <p className="text-xs text-gray-500 mt-1">Tap → maintenir appuyé → Coller (fonctionne sur mobile et desktop)</p>
                </div>

                {/* Compte destination */}
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">Comptes (sélectionner plusieurs)</label>
                  <div className="space-y-2 max-h-48 overflow-y-auto bg-gray-700 border border-gray-600 rounded p-3">
                    <label className="flex items-center gap-2 cursor-pointer hover:bg-gray-600 p-2 rounded">
                      <input
                        type="checkbox"
                        checked={selectedAccounts.includes('Tous les comptes')}
                        onChange={(e) => {
                          if (e.target.checked) {
                            const allAccounts = ['TPLN', ...(tradingAccounts.length > 0 ? tradingAccounts.map(a => a.account_name) : ['Compte Principal'])];
                            setSelectedAccounts(allAccounts);
                          } else {
                            setSelectedAccounts([]);
                          }
                        }}
                        className="w-4 h-4"
                      />
                      <span className="text-white text-sm">📊 Tous les comptes</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer hover:bg-gray-600 p-2 rounded">
                      <input
                        type="checkbox"
                        checked={selectedAccounts.includes('TPLN')}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedAccounts([...selectedAccounts.filter(a => a !== 'Tous les comptes'), 'TPLN']);
                          } else {
                            setSelectedAccounts(selectedAccounts.filter(a => a !== 'TPLN'));
                          }
                        }}
                        className="w-4 h-4"
                      />
                      <span className="text-white text-sm">📋 TPLN model</span>
                    </label>
                    {tradingAccounts.map((account) => (
                      <label key={account.id} className="flex items-center gap-2 cursor-pointer hover:bg-gray-600 p-2 rounded">
                        <input
                          type="checkbox"
                          checked={selectedAccounts.includes(account.account_name)}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedAccounts([...selectedAccounts.filter(a => a !== 'Tous les comptes'), account.account_name]);
                            } else {
                              setSelectedAccounts(selectedAccounts.filter(a => a !== account.account_name));
                            }
                          }}
                          className="w-4 h-4"
                        />
                        <span className="text-white text-sm">{account.account_name}</span>
                      </label>
                    ))}
                    {tradingAccounts.length === 0 && (
                      <label className="flex items-center gap-2 cursor-pointer hover:bg-gray-600 p-2 rounded">
                        <input
                          type="checkbox"
                          checked={selectedAccounts.includes('Compte Principal')}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedAccounts([...selectedAccounts.filter(a => a !== 'Tous les comptes'), 'Compte Principal']);
                            } else {
                              setSelectedAccounts(selectedAccounts.filter(a => a !== 'Compte Principal'));
                            }
                          }}
                          className="w-4 h-4"
                        />
                        <span className="text-white text-sm">Compte Principal</span>
                      </label>
                    )}
                  </div>
                  {selectedAccounts.length > 0 && (
                    <p className="text-xs text-gray-400 mt-2">
                      {selectedAccounts.length} compte{selectedAccounts.length > 1 ? 's' : ''} sélectionné{selectedAccounts.length > 1 ? 's' : ''}
                    </p>
                  )}
                </div>

                {/* Type de trade */}
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">Type</label>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setTradeData({...tradeData, type: 'BUY'})}
                      className={`px-3 py-2 rounded text-sm ${tradeData.type === 'BUY' ? 'bg-green-600 text-white' : 'bg-gray-600 text-gray-300'}`}
                    >
                      📈 BUY
                    </button>
                    <button
                      onClick={() => setTradeData({...tradeData, type: 'SELL'})}
                      className={`px-3 py-2 rounded text-sm ${tradeData.type === 'SELL' ? 'bg-red-600 text-white' : 'bg-gray-600 text-gray-300'}`}
                    >
                      📉 SELL
                    </button>
                  </div>
                </div>

                {/* Session */}
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">Session</label>
                  <select
                    value={tradeData.session}
                    onChange={(e) => setTradeData({...tradeData, session: e.target.value})}
                    className="w-full bg-gray-700 border border-gray-600 rounded px-3 py-2 text-white"
                  >
                    <option value="">— Choisir —</option>
                    <option value="18h">18h</option>
                    <option value="Open Asian">Open Asian</option>
                    <option value="London">London</option>
                    <option value="NY AM">NY AM</option>
                    <option value="NY PM">NY PM</option>
                  </select>
                </div>

                {/* Symbol */}
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">Symbole *</label>
                  <input
                    type="text"
                    value={tradeData.symbol}
                    onChange={(e) => setTradeData({...tradeData, symbol: e.target.value})}
                    placeholder="BTC, ETH, NQ1!, etc."
                    className="w-full bg-gray-700 border border-gray-600 rounded px-3 py-2 text-white placeholder-gray-400"
                  />
                </div>

                {/* Entry */}
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">Prix d'entrée *</label>
                  <input
                    type="text"
                    value={tradeData.entry}
                    onChange={(e) => setTradeData({...tradeData, entry: e.target.value})}
                    placeholder="45000"
                    className="w-full bg-gray-700 border border-gray-600 rounded px-3 py-2 text-white placeholder-gray-400"
                  />
                </div>

                {/* Exit */}
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">Prix de sortie *</label>
                  <input
                    type="text"
                    value={tradeData.exit}
                    onChange={(e) => setTradeData({...tradeData, exit: e.target.value})}
                    placeholder="46000"
                    className="w-full bg-gray-700 border border-gray-600 rounded px-3 py-2 text-white placeholder-gray-400"
                  />
                </div>

                {/* Stop Loss */}
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">Stop Loss</label>
                  <input
                    type="text"
                    value={tradeData.stopLoss}
                    onChange={(e) => setTradeData({...tradeData, stopLoss: e.target.value})}
                    placeholder="44000"
                    className="w-full bg-gray-700 border border-gray-600 rounded px-3 py-2 text-white placeholder-gray-400"
                  />
                </div>

                {/* PnL */}
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">P&L *</label>
                  <input
                    type="text"
                    value={tradeData.pnl}
                    onChange={(e) => setTradeData({...tradeData, pnl: e.target.value})}
                    placeholder="+500 ou -200"
                    className="w-full bg-gray-700 border border-gray-600 rounded px-3 py-2 text-white placeholder-gray-400"
                  />
                </div>

                {/* Status */}
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">Résultat</label>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setTradeData({...tradeData, status: 'WIN'})}
                      className={`px-3 py-2 rounded text-sm ${tradeData.status === 'WIN' ? 'bg-green-600 text-white' : 'bg-gray-600 text-gray-300'}`}
                    >
                      ✅ WIN
                    </button>
                    <button
                      onClick={() => setTradeData({...tradeData, status: 'LOSS'})}
                      className={`px-3 py-2 rounded text-sm ${tradeData.status === 'LOSS' ? 'bg-red-600 text-white' : 'bg-gray-600 text-gray-300'}`}
                    >
                      ❌ LOSS
                    </button>
                    <button
                      onClick={() => setTradeData({...tradeData, status: 'BE'})}
                      className={`px-3 py-2 rounded text-sm ${tradeData.status === 'BE' ? 'bg-blue-600 text-white' : 'bg-gray-600 text-gray-300'}`}
                    >
                      ⚖️ BE
                    </button>
                  </div>
                </div>

                {/* Sélection multiple des raisons (affiché si LOSS ou BE) */}
                {(tradeData.status === 'LOSS' || tradeData.status === 'BE') && (
                  <div>
                    <label className="block text-sm font-medium text-gray-300 mb-2">
                      {tradeData.status === 'LOSS' ? 'Raisons du Stop-Loss' : 'Raisons du BE'}
                    </label>
                    <div className="space-y-2">
                      {(tradeData.lossReasons.length === 0 ? [''].slice(0, 1) : [...tradeData.lossReasons, '']).map((_, index) => (
                        <div key={index} className="flex items-center gap-2">
                          <select
                            value={tradeData.lossReasons[index] ?? ''}
                            onChange={(e) => {
                              const newLossReasons = [...tradeData.lossReasons];
                              if (index >= newLossReasons.length) newLossReasons.push('');
                              if (e.target.value) {
                                newLossReasons[index] = e.target.value;
                              } else {
                                newLossReasons.splice(index, 1);
                              }
                              setTradeData({...tradeData, lossReasons: newLossReasons.filter(Boolean)});
                            }}
                            className="flex-1 bg-gray-700 border border-gray-600 rounded px-3 py-2 text-white"
                          >
                            <option value="">{index === 0 ? 'Sélectionner une raison...' : 'Autre raison...'}</option>
                            {customLossReasons.map(reason => (
                              <option key={reason.value} value={reason.value}>
                                {reason.emoji} {reason.label}
                              </option>
                            ))}
                          </select>
                          {(index > 0 || (tradeData.lossReasons[index] && tradeData.lossReasons.length > 1)) && (
                            <button
                              type="button"
                              onClick={() => {
                                const newLossReasons = tradeData.lossReasons.filter((_, i) => i !== index);
                                setTradeData({...tradeData, lossReasons: newLossReasons});
                              }}
                              className="text-red-400 hover:text-red-300 px-2 shrink-0"
                              title="Supprimer cette raison"
                            >
                              ✕
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => setTradeData({...tradeData, lossReasons: [...tradeData.lossReasons, '']})}
                      className="mt-2 text-sm text-purple-400 hover:text-purple-300"
                    >
                      + Ajouter une raison
                    </button>
                    {tradeData.lossReasons.filter(Boolean).length > 0 && (
                      <div className="mt-2 text-sm text-gray-400">
                        Raisons sélectionnées: {tradeData.lossReasons.filter(Boolean).map(reason => {
                          const reasonObj = customLossReasons.find(r => r.value === reason);
                          return reasonObj ? `${reasonObj.emoji} ${reasonObj.label}` : reason;
                        }).join(', ')}
                      </div>
                    )}
                  </div>
                )}

                {/* Notes */}
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">Notes</label>
                  <textarea
                    value={tradeData.notes}
                    onChange={(e) => setTradeData({...tradeData, notes: e.target.value})}
                    placeholder="Notes sur le trade..."
                    rows={3}
                    className="w-full bg-gray-700 border border-gray-600 rounded px-3 py-2 text-white placeholder-gray-400"
                  ></textarea>
                </div>
                
                {/* Images */}
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">Image 1</label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) setTradeData({...tradeData, image1: file});
                    }}
                    className="w-full bg-gray-700 border border-gray-600 rounded px-3 py-2 text-white"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">Image 2</label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) setTradeData({...tradeData, image2: file});
                    }}
                    className="w-full bg-gray-700 border border-gray-600 rounded px-3 py-2 text-white"
                  />
                </div>
               
                {/* Boutons */}
                <div className="flex gap-3 pt-4">
                  <button
                    onClick={() => { setSelectedAccounts([]); setEditingTrade(null); setShowTradeModal(false); }}
                    className="flex-1 bg-gray-600 hover:bg-gray-500 px-4 py-2 rounded text-white"
                  >
                    Annuler
                  </button>
                  <button
                    onClick={handleTradeSubmit}
                    className="flex-1 bg-blue-600 hover:bg-blue-700 px-4 py-2 rounded text-white"
                  >
                    {editingTrade ? 'Modifier le trade' : 'Ajouter le trade'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Fin session - 4 stats psy */}
      {showFinSessionModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-800 rounded-lg w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="p-6">
              <div className="flex justify-between items-center mb-4">
                <h2 className="text-lg font-semibold text-white">🧠 LES 4 STATS PSY ESSENTIELLES (fin de session)</h2>
                <button onClick={() => setShowFinSessionModal(false)} className="text-gray-400 hover:text-white">✕</button>
              </div>
              <div className="mb-4">
                <label className="block text-sm font-medium text-gray-300 mb-2">Session</label>
                <select
                  value={finSessionSelectedSession}
                  onChange={(e) => setFinSessionSelectedSession(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-gray-700 border border-gray-600 text-white text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                >
                  <option value="18h">18h</option>
                  <option value="Open Asian">Open Asian</option>
                  <option value="London">London</option>
                  <option value="NY AM">NY AM</option>
                  <option value="NY PM">NY PM</option>
                </select>
              </div>
              {(selectedChannel.id === 'trading-journal' || selectedChannel.id === 'journal' || selectedChannel.id === 'tpln-model') && (() => {
                const accountOptions = ['Compte Principal', 'TPLN', ...tradingAccounts.filter(a => a.account_name !== 'TPLN' && a.account_name !== 'TPLN model').map(a => a.account_name)];
                const uniqueOptions = Array.from(new Set(accountOptions));
                return (
                  <div className="mb-4">
                    <label className="block text-sm font-medium text-gray-300 mb-2">Comptes (mêmes stats enregistrées pour chaque compte coché)</label>
                    <div className="flex flex-wrap gap-3">
                      {uniqueOptions.map((name) => (
                        <label key={name} className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={finSessionSelectedAccounts.includes(name)}
                            onChange={() => setFinSessionSelectedAccounts(prev => prev.includes(name) ? prev.filter(a => a !== name) : [...prev, name])}
                            className="rounded border-gray-500 bg-gray-700 text-blue-500 focus:ring-blue-500"
                          />
                          <span className="text-sm text-white">{name}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                );
              })()}
              <div className="space-y-6">
                {/* 1. Respect du plan */}
                <div className="bg-gray-700/50 rounded-lg p-4 border border-gray-600">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="w-7 h-7 rounded bg-gray-600 text-gray-300 text-sm font-bold flex items-center justify-center">1</span>
                    <span className="font-medium text-white">Respect du plan</span>
                    <span className="text-yellow-400">⭐⭐⭐</span>
                  </div>
                  <p className="text-sm text-gray-300 mb-1"><strong>Question :</strong> <em>Ai-je respecté mon plan du début à la fin ?</em></p>
                  <div className="flex gap-2 flex-wrap mb-2">
                    {(['Oui', 'Non', 'Partiel'] as const).map((opt) => (
                      <button
                        key={opt}
                        onClick={() => setFinSessionRespectPlan(opt)}
                        className={`px-3 py-1.5 rounded text-sm ${finSessionRespectPlan === opt ? 'bg-blue-600 text-white' : 'bg-gray-600 text-gray-300 hover:bg-gray-500'}`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                  <p className="text-xs text-gray-400">👍 Stat n°1 absolue. Un trader peut perdre en respectant → journée réussie.</p>
                </div>
                {/* 2. Qualité des décisions */}
                <div className="bg-gray-700/50 rounded-lg p-4 border border-gray-600">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="w-7 h-7 rounded bg-gray-600 text-gray-300 text-sm font-bold flex items-center justify-center">2</span>
                    <span className="font-medium text-white">Qualité des décisions</span>
                    <span className="text-yellow-400">⭐⭐</span>
                  </div>
                  <p className="text-sm text-gray-300 mb-1"><strong>Question :</strong> <em>Mes trades étaient-ils pris par lecture ou par émotion ?</em></p>
                  <div className="flex gap-2 flex-wrap mb-2">
                    {(['Lecture', 'Mixte', 'Émotion'] as const).map((opt) => (
                      <button
                        key={opt}
                        onClick={() => setFinSessionQualiteDecisions(opt)}
                        className={`px-3 py-1.5 rounded text-sm ${finSessionQualiteDecisions === opt ? (opt === 'Émotion' ? 'bg-red-600 text-white' : 'bg-blue-600 text-white') : opt === 'Émotion' ? 'bg-gray-600 text-red-300 hover:bg-gray-500' : 'bg-gray-600 text-gray-300 hover:bg-gray-500'}`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                  {finSessionQualiteDecisions === 'Émotion' && <p className="text-sm text-red-400 font-medium">⚠️ Alerte : émotion détectée.</p>}
                  <p className="text-xs text-gray-400">👍 Si &quot;émotion&quot; apparaît → alerte.</p>
                </div>
                {/* 3. Gestion après erreur */}
                <div className="bg-gray-700/50 rounded-lg p-4 border border-gray-600">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="w-7 h-7 rounded bg-gray-600 text-gray-300 text-sm font-bold flex items-center justify-center">3</span>
                    <span className="font-medium text-white">Gestion après erreur</span>
                    <span className="text-yellow-400">⭐⭐⭐</span>
                  </div>
                  <p className="text-sm text-gray-300 mb-1"><strong>Question :</strong> <em>Après une erreur (SL, entrée ratée), ai-je gardé le contrôle ?</em></p>
                  <div className="flex gap-2 flex-wrap mb-2">
                    {(['Oui', 'Non'] as const).map((opt) => (
                      <button
                        key={opt}
                        onClick={() => setFinSessionGestionErreur(opt)}
                        className={`px-3 py-1.5 rounded text-sm ${finSessionGestionErreur === opt ? 'bg-blue-600 text-white' : 'bg-gray-600 text-gray-300 hover:bg-gray-500'}`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                  <p className="text-xs text-gray-400">👍 C&apos;est LA stat qui prédit la régularité future.</p>
                </div>
                {/* 4. Niveau de pression ressenti */}
                <div className="bg-gray-700/50 rounded-lg p-4 border border-gray-600">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="w-7 h-7 rounded bg-gray-600 text-gray-300 text-sm font-bold flex items-center justify-center">4</span>
                    <span className="font-medium text-white">Niveau de pression ressenti</span>
                    <span className="text-yellow-400">⭐⭐</span>
                  </div>
                  <p className="text-sm text-gray-300 mb-1"><strong>Auto-note :</strong> 1 = très calme → 5 = très tendu</p>
                  <div className="flex gap-2 flex-wrap mb-2">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        onClick={() => setFinSessionPression(n)}
                        className={`w-10 h-10 rounded text-sm font-bold ${finSessionPression === n ? 'bg-blue-600 text-white' : 'bg-gray-600 text-gray-300 hover:bg-gray-500'}`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                  <p className="text-xs text-gray-400">Tu veux voir : pression ≤ 3 les bons jours, pression maîtrisée même les jours rouges.</p>
                </div>
                {/* 5. Max Drawdown (DD) */}
                <div className="bg-gray-700/50 rounded-lg p-4 border border-gray-600">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="w-7 h-7 rounded bg-gray-600 text-gray-300 text-sm font-bold flex items-center justify-center">5</span>
                    <span className="font-medium text-white">Max Drawdown (DD)</span>
                  </div>
                  <p className="text-sm text-gray-300 mb-2">Drawdown max de la session ($, ex: -50)</p>
                  <input
                    type="number"
                    placeholder="-50"
                    value={finSessionMaxDrawdown}
                    onChange={(e) => setFinSessionMaxDrawdown(e.target.value)}
                    className="w-full bg-gray-600 border border-gray-500 rounded px-3 py-2 text-white placeholder-gray-400 focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-4">
                <button onClick={() => setShowFinSessionModal(false)} className="bg-gray-600 hover:bg-gray-500 px-4 py-2 rounded text-white text-sm">
                  Fermer
                </button>
                <button
                  onClick={async () => {
                    if (finSessionRespectPlan && finSessionQualiteDecisions && finSessionGestionErreur && finSessionPression !== '') {
                      const accountsToSave = (selectedChannel.id === 'trading-journal' || selectedChannel.id === 'journal' || selectedChannel.id === 'tpln-model') ? finSessionSelectedAccounts : ['Compte Principal'];
                      if (accountsToSave.length === 0) {
                        alert('Sélectionne au moins un compte.');
                        return;
                      }
                      const maxDd = finSessionMaxDrawdown.trim() === '' ? undefined : parseFloat(finSessionMaxDrawdown);
                      const payload = { respectPlan: finSessionRespectPlan, qualiteDecisions: finSessionQualiteDecisions, gestionErreur: finSessionGestionErreur, pression: finSessionPression, sessionType: finSessionSelectedSession, ...(maxDd != null && !Number.isNaN(maxDd) && { maxDrawdown: maxDd }) };
                      let allOk = true;
                      let firstError: string | null = null;
                      for (const acc of accountsToSave) {
                        const result = await saveFinSessionForDate(new Date(), { ...payload, account: acc });
                        if (!result.ok) { allOk = false; firstError = result.message ?? result.reason ?? 'Erreur'; }
                      }
                      if (allOk) {
                        const fromServer = await getFinSessionStatsFromSupabase();
                        setFinSessionCache(fromServer);
                        setShowFinSessionModal(false);
                        alert(`Stats enregistrées pour ${accountsToSave.length} compte(s) (sauvegardées en ligne).`);
                      } else alert(firstError === 'non_connecte' ? 'Tu n’es pas connecté. Déconnecte-toi puis reconnecte-toi (Supabase).' : `Erreur enregistrement. ${firstError ?? 'Vérifie ta connexion ou réessaie.'}`);
                    } else {
                      alert('Remplis les 4 stats pour enregistrer.');
                    }
                  }}
                  className="bg-blue-600 hover:bg-blue-700 px-4 py-2 rounded text-white text-sm"
                >
                  Enregistrer ({finSessionSelectedSession})
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal des Trades */}
      {showTradesModal && selectedTradesDate && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-800 rounded-lg max-w-4xl w-full max-h-[90vh] overflow-y-auto">
            <div className="p-6">
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-xl font-bold text-white">
                  Trades du {selectedTradesDate.toLocaleDateString('fr-FR', { 
                    weekday: 'long', 
                    year: 'numeric', 
                    month: 'long', 
                    day: 'numeric' 
                  })}
                </h2>
                <button
                  onClick={() => { setShowTradesModal(false); setModalFullTrades([]); }}
                  className="text-gray-400 hover:text-white text-2xl"
                >
                  ×
                </button>
              </div>

              {/* Stats fin de session pour ce jour (en haut) */}
              {(() => {
                const fs = getFinSessionForDate(selectedTradesDate);
                if (!fs) return null;
                const dateKey = getDateKey(selectedTradesDate);
                return (
                  <div className="mb-6 p-4 rounded-lg relative bg-gray-700 border border-gray-600">
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="text-sm font-semibold" style={{ color: 'var(--text-secondary)' }}>🧠 Stats fin de session</h3>
                      <button
                        type="button"
                        onClick={async () => {
                          if (confirm('Supprimer ces stats fin de session pour ce jour ?')) {
                            const acc = getEffectiveAccountForFinSession();
                            const ok = await deleteFinSessionStatFromSupabase(dateKey, acc);
                            if (ok) setFinSessionCache(prev => { const next = { ...prev }; delete next[getFinSessionCacheKey(dateKey, acc)]; return next; });
                          }
                        }}
                        className="text-gray-400 hover:text-white p-1 rounded"
                        title="Supprimer ces stats"
                        aria-label="Supprimer"
                      >
                        ✕
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-sm" style={{ color: 'var(--text-primary)' }}>
                      <div><span style={{ color: 'var(--text-muted)' }}>Respect du plan:</span> <span className="font-medium">{fs.respectPlan}</span></div>
                      <div><span style={{ color: 'var(--text-muted)' }}>Qualité décisions:</span> <span className={fs.qualiteDecisions === 'Émotion' ? 'text-red-400 font-medium' : 'font-medium'}>{fs.qualiteDecisions}</span></div>
                      <div><span style={{ color: 'var(--text-muted)' }}>Gestion après erreur:</span> <span className="font-medium">{fs.gestionErreur}</span></div>
                      <div><span style={{ color: 'var(--text-muted)' }}>Pression (1-5):</span> <span className="font-medium">{fs.pression}</span></div>
                      {fs.maxDrawdown != null && <div className="col-span-2"><span style={{ color: 'var(--text-muted)' }}>Max Drawdown (DD):</span> <span className={fs.maxDrawdown < 0 ? 'text-red-400 font-medium' : 'font-medium'}>{fs.maxDrawdown}$</span></div>}
                    </div>
                  </div>
                );
              })()}

              <div className="space-y-4">
                {modalFullTrades.length === 0 ? (
                  <div className="text-center py-8 text-gray-400">
                    Aucun trade pour cette date
                  </div>
                ) : (
                  modalFullTrades.map((trade) => (
                  <div key={trade.id} className="bg-gray-700 rounded-lg p-4 border border-gray-600">
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-3">
                        <span className={`px-2 py-1 rounded text-xs font-bold ${
                          trade.type === 'BUY' ? 'bg-green-600 text-white' : 'bg-red-600 text-white'
                        }`}>
                          {trade.type}
                        </span>
                        <span className="text-lg font-bold text-white">{trade.symbol}</span>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-lg font-bold" style={{ color: (trade.pnl && parseFloat(trade.pnl) >= 0) ? 'var(--profit-color)' : 'var(--loss-color)' }}>
                          {(trade.pnl && parseFloat(trade.pnl) >= 0) ? '+' : ''}{trade.pnl || '0'}$
                        </span>
                        <button
                          onClick={async () => {
                            setShowTradesModal(false);
                            await handleEditTrade(trade);
                          }}
                          className="px-3 py-1 rounded text-sm bg-gray-600 hover:bg-gray-500 text-white"
                          title="Modifier ce trade"
                        >
                          Modifier
                        </button>
                        <button
                          onClick={async () => {
                            if (confirm('Supprimer ce trade ?')) {
                              const tradesToDelete = selectedAccount === 'Tous les comptes'
                                ? personalTrades.filter(t => t.date === trade.date && t.symbol === trade.symbol && t.entry === trade.entry && t.exit === trade.exit && t.pnl === trade.pnl)
                                : [trade];
                              for (const t of tradesToDelete) {
                                const success = await deletePersonalTrade(t.id);
                                if (success) setPersonalTrades(prev => prev.filter(x => x.id !== t.id));
                              }
                            }
                          }}
                          className="text-red-400 hover:text-red-300 text-xl font-bold"
                          title="Supprimer ce trade"
                        >
                          ×
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4 mb-3">
                      <div>
                        <span className="text-sm text-gray-400">Entry:</span>
                        <span className="text-white ml-2">{trade.entry}</span>
                      </div>
                      <div>
                        <span className="text-sm text-gray-400">Exit:</span>
                        <span className="text-white ml-2">{trade.exit}</span>
                      </div>
                      <div>
                        <span className="text-sm text-gray-400">Stop Loss:</span>
                        <span className="text-white ml-2">{trade.stopLoss}</span>
                      </div>
                      <div>
                        <span className="text-sm text-gray-400">Status:</span>
                        <span className={`ml-2 px-2 py-1 rounded text-xs ${
                          trade.status === 'WIN' ? 'bg-green-600 text-white' :
                          trade.status === 'LOSS' ? 'bg-red-600 text-white' :
                          'bg-blue-600 text-white'
                        }`}>
                          {trade.status}
                        </span>
                      </div>
                    </div>
                    {selectedChannel.id === 'tpln-model' && (trade.status === 'LOSS' || trade.status === 'BE') && (() => {
                      const reasons = trade.lossReasons?.length ? trade.lossReasons : (trade.lossReason ? [trade.lossReason] : []);
                      if (reasons.length === 0) return null;
                      const labels = reasons.map(v => customLossReasons.find(r => r.value === v)).filter(Boolean);
                      return (
                        <div className="mb-3 text-sm text-gray-400">
                          Raisons {trade.status === 'LOSS' ? 'SL' : 'BE'}: {labels.map((r: any) => `${r.emoji} ${r.label}`).join(', ')}
                        </div>
                      );
                    })()}
                    {trade.notes && (
                      <div className="mb-3">
                        <span className="text-sm text-gray-400">Notes:</span>
                        <p className="text-white mt-1">{trade.notes}</p>
                      </div>
                    )}

                    {/* Images */}
                    {(trade.image1 || trade.image2) && (
                      <div className="mb-3">
                        <div className="mt-2 space-y-3 flex flex-col items-center">
                          {trade.image1 && (
                            <img
                              src={trade.image1 instanceof File ? URL.createObjectURL(trade.image1) : trade.image1}
                              alt="Trade image 1"
                              className="w-full max-w-sm object-cover rounded cursor-pointer hover:opacity-80 border border-gray-600"
                              onClick={() => setSelectedImage(trade.image1 instanceof File ? URL.createObjectURL(trade.image1) : trade.image1)}
                            />
                          )}
                          {trade.image2 && (
                            <img
                              src={trade.image2 instanceof File ? URL.createObjectURL(trade.image2) : trade.image2}
                              alt="Trade image 2"
                              className="w-full max-w-sm object-cover rounded cursor-pointer hover:opacity-80 border border-gray-600"
                              onClick={() => setSelectedImage(trade.image2 instanceof File ? URL.createObjectURL(trade.image2) : trade.image2)}
                            />
                          )}
                        </div>
                      </div>
                    )}

                    <div className="flex items-center justify-between text-sm text-gray-400">
                      <span>Ajouté le {trade.timestamp}</span>
                    </div>
                  </div>
                  ))
                )}
              </div>

              <div className="mt-6 pt-4 border-t border-gray-600">
                <button
                  onClick={() => { setShowTradesModal(false); setModalFullTrades([]); }}
                  className="w-full bg-gray-600 hover:bg-gray-500 px-4 py-2 rounded text-white"
                >
                  Fermer
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Tous les WIN / Tous les LOSS - Journal perso, TPLN model, et Journal Signaux */}
      {showWinsLossModal && winsLossFilter && (
        <div className="fixed inset-0 bg-black/90 flex items-center justify-center z-50 p-4" onClick={() => setShowWinsLossModal(false)}>
          <div className="bg-gray-800 rounded-xl max-w-4xl w-full max-h-[90vh] overflow-hidden flex flex-col" onClick={e => e.stopPropagation()}>
            {(() => {
              // Pour le calendrier (signaux) ou les trades (journal perso/TPLN)
              const isSignalsMode = selectedChannel.id === 'calendrier';
              const signalChannelIds = ['general-chat-2', 'general-chat-3', 'general-chat-4'];
              const filteredItems = isSignalsMode
                ? allSignalsForStats.filter(s => s.status === winsLossFilter && signalChannelIds.includes(s.channel_id))
                : getTradesForSelectedAccount.filter(t => t.status === winsLossFilter);
              const currentItem = filteredItems[winsLossTradeIndex];
              
              if (!currentItem) {
                return (
                  <div className="p-6">
                    <div className="flex justify-between items-center mb-4">
                      <h2 className="text-xl font-bold text-white">
                        {winsLossFilter === 'WIN' ? '📈 Tous les WIN' : winsLossFilter === 'LOSS' ? '📉 Tous les LOSS' : '🔵 Tous les BE'}
                      </h2>
                      <button onClick={() => setShowWinsLossModal(false)} className="text-gray-400 hover:text-white text-2xl">×</button>
                    </div>
                    <div className="text-center py-12 text-gray-400">Aucun {isSignalsMode ? 'signal' : 'trade'} {winsLossFilter === 'WIN' ? 'gagnant' : winsLossFilter === 'LOSS' ? 'perdant' : 'break-even'}</div>
                  </div>
                );
              }
              
              // Image: pour les signaux, utiliser image ou closure_image; pour les trades, utiliser le trade complet (avec images)
              const tradeWithImg = isSignalsMode ? currentItem : (winsLossCurrentFull?.id === (currentItem as any).id ? winsLossCurrentFull : currentItem);
              const imgSrc = isSignalsMode
                ? (currentItem as any).image || (currentItem as any).closure_image
                : (tradeWithImg as any).image1 || (tradeWithImg as any).image2;
              const imgUrl = imgSrc ? (typeof imgSrc === 'string' ? imgSrc : URL.createObjectURL(imgSrc as any)) : null;
              
              let wlSwipeStartX = 0;
              return (
                <>
                  <div className="flex justify-between items-center p-4 border-b border-gray-700">
                    <h2 className="text-xl font-bold text-white">
                      {winsLossFilter === 'WIN' ? '📈 Tous les WIN' : winsLossFilter === 'LOSS' ? '📉 Tous les LOSS' : '🔵 Tous les BE'} ({winsLossTradeIndex + 1}/{filteredItems.length})
                    </h2>
                    <button onClick={() => setShowWinsLossModal(false)} className="text-gray-400 hover:text-white text-2xl">×</button>
                  </div>
                  <div
                    className="flex-1 flex flex-col items-center p-4 overflow-y-auto"
                    onTouchStart={e => { wlSwipeStartX = e.touches[0].clientX; }}
                    onTouchEnd={e => {
                      const dx = e.changedTouches[0].clientX - wlSwipeStartX;
                      if (Math.abs(dx) > 50) {
                        if (dx < 0) setWinsLossTradeIndex(i => (i >= filteredItems.length - 1 ? 0 : i + 1));
                        else setWinsLossTradeIndex(i => (i <= 0 ? filteredItems.length - 1 : i - 1));
                      }
                    }}
                  >
                    {imgUrl ? (
                      <img
                        src={imgUrl}
                        alt={isSignalsMode ? "Signal" : "Trade"}
                        className="w-full max-h-[75vh] object-contain rounded-lg border border-gray-600 cursor-zoom-in"
                        onClick={() => setSelectedImage(imgUrl)}
                      />
                    ) : (
                      <div className="w-full h-64 flex items-center justify-center bg-gray-700 rounded-lg text-gray-500">
                        {!isSignalsMode && winsLossCurrentFull?.id !== (currentItem as any).id ? '⏳ Chargement...' : ''}
                      </div>
                    )}
                    {isSignalsMode && (currentItem as any).closure_image && (currentItem as any).image && (
                      <img
                        src={(currentItem as any).closure_image}
                        alt="Closure"
                        className="w-full max-h-[75vh] object-contain rounded-lg border border-gray-600 mt-3 cursor-zoom-in"
                        onClick={() => setSelectedImage((currentItem as any).closure_image)}
                      />
                    )}
                    <div className="mt-4 text-center">
                      <span className="text-lg font-bold text-white">{currentItem.symbol}</span>
                      {currentItem.pnl && (
                        <span className={`ml-2 text-lg font-bold ${currentItem.pnl.includes('-') ? 'text-red-400' : 'text-green-100'}`}>
                          {isSignalsMode ? `R: ${currentItem.pnl}` : `${parseFloat(currentItem.pnl) >= 0 ? '+' : ''}${currentItem.pnl}$`}
                        </span>
                      )}
                      <span className="ml-2 text-gray-400 text-sm">{isSignalsMode ? new Date((currentItem as any).originalTimestamp || (currentItem as any).timestamp).toLocaleDateString('fr-FR') : (currentItem as any).date}</span>
                    </div>
                    <div className="mt-3 text-xs text-gray-500">← Swipe pour naviguer →</div>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* Modal Tableau de performance */}
      {showPerformanceTableModal && (selectedChannel.id === 'trading-journal' || selectedChannel.id === 'journal' || selectedChannel.id === 'tpln-model' || selectedChannel.id === 'calendrier') && (
        <div className="fixed inset-0 bg-black/90 flex items-center justify-center z-50 p-4" onClick={() => setShowPerformanceTableModal(false)}>
          <div className="bg-gray-800 rounded-xl max-w-2xl w-full max-h-[90vh] overflow-hidden flex flex-col border border-gray-600" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-center p-4 border-b border-gray-600">
              <h2 className="text-xl font-bold text-white">Tableau de performance</h2>
              <button onClick={() => setShowPerformanceTableModal(false)} className="text-gray-400 hover:text-white text-2xl">×</button>
            </div>
            <div className="overflow-auto p-4">
              {monthlyPerformanceData.length === 0 ? (
                <p className="text-gray-400 text-center py-8">Aucune donnée</p>
              ) : (
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-gray-600">
                      <th className="py-2 pr-4 text-gray-400 font-medium">Mois</th>
                      <th className="py-2 pr-4 text-gray-400 font-medium text-right">Trades</th>
                      <th className="py-2 pr-4 text-gray-400 font-medium text-right">P&L ($)</th>
                      <th className="py-2 pr-4 text-gray-400 font-medium text-right">WR</th>
                      <th className="py-2 pr-4 text-gray-400 font-medium text-right">PF</th>
                      <th className="py-2 text-gray-400 font-medium text-right">Max DD ($)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {monthlyPerformanceData.map(row => (
                      <tr key={row.monthKey} className="border-b border-gray-700">
                        <td className="py-2 pr-4 text-white">{row.monthLabel}</td>
                        <td className="py-2 pr-4 text-white text-right">{row.trades}</td>
                        <td className={`py-2 pr-4 text-right font-medium ${row.pnl >= 0 ? 'text-green-100' : 'text-red-400'}`}>
                          {row.pnl >= 0 ? '+' : ''}{row.pnl.toFixed(0)}
                        </td>
                        <td className="py-2 pr-4 text-white text-right">{row.wr} %</td>
                        <td className="py-2 pr-4 text-white text-right">{row.pf === Infinity ? '∞' : row.pf.toFixed(1)}</td>
                        <td className="py-2 text-right text-red-400">{row.maxDdPnl != null ? `$${row.maxDdPnl}` : '–'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal des Signaux */}
      {showSignalsModal && selectedSignalsDate && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-800 rounded-xl max-w-2xl w-full max-h-[80vh] overflow-y-auto">
            <div className="p-6">
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-xl font-bold text-white">
                  {selectedChannel.id === 'trading-journal' ? 'Trades du' : 'Signaux du'} {selectedSignalsDate.toLocaleDateString('fr-FR', { 
                    weekday: 'long', 
                    year: 'numeric', 
                    month: 'long', 
                    day: 'numeric' 
                  })}
                </h2>
                <button
                  onClick={() => setShowSignalsModal(false)}
                  className="text-gray-400 hover:text-white text-2xl"
                >
                  ×
                </button>
              </div>

              <div className="space-y-4">
                {(selectedChannel.id === 'trading-journal' ? 
                  getTradesForDate(selectedSignalsDate).length > 0 : 
                  getSignalsForDate(selectedSignalsDate).length > 0) ? (
                  (() => {
                    const signals = selectedChannel.id === 'trading-journal' ? 
                      getTradesForDate(selectedSignalsDate) : 
                      getSignalsForDate(selectedSignalsDate);
                    console.log('🔍 [POPUP USER] Données reçues dans le popup:', signals);
                    signals.forEach(signal => {
                      console.log('🔍 [POPUP USER] Signal individuel COMPLET:', {
                        id: signal.id,
                        symbol: signal.symbol,
                        image: signal.image,
                        attachment_data: signal.attachment_data,
                        attachment_type: signal.attachment_type,
                        attachment_name: signal.attachment_name,
                        closure_image: signal.closure_image,
                        closure_image_type: signal.closure_image_type,
                        closure_image_name: signal.closure_image_name,
                        status: signal.status,
                        timestamp: signal.timestamp,
                        ALL_KEYS: Object.keys(signal)
                      });
                    });
                    
                    return signals.map((signal) => (
                      <div key={signal.id} className="bg-gray-700 rounded-lg p-4 border border-gray-600">
                        <div className="flex flex-col sm:flex-row gap-4">
                          {/* Cadres à gauche : infos du signal */}
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between mb-3">
                              <div className="flex items-center gap-3">
                                <span className={`px-2 py-1 rounded text-xs font-bold ${
                                  signal.type === 'BUY' ? 'bg-green-600 text-white' : 'bg-red-600 text-white'
                                }`}>
                                  {signal.type}
                                </span>
                                <span className="text-lg font-bold text-white">{signal.symbol}</span>
                                <span className="text-sm text-gray-400">{signal.timeframe}</span>
                              </div>
                              <span className={`px-2 py-1 rounded text-xs ${
                                signal.status === 'WIN' ? 'bg-green-700/60 text-green-100' :
                                signal.status === 'LOSS' ? 'bg-red-900/60 text-red-300' :
                                signal.status === 'BE' ? 'bg-blue-900/60 text-blue-300' :
                                'bg-yellow-900/60 text-yellow-200'
                              }`}>
                                {signal.status}
                              </span>
                            </div>

                            <div className="grid grid-cols-2 gap-4 mb-3">
                              <div>
                                <span className="text-sm text-gray-400">Entry:</span>
                                <span className="text-white ml-2">{signal.entry}</span>
                              </div>
                              <div>
                                <span className="text-sm text-gray-400">Take Profit:</span>
                                <span className="text-white ml-2">{signal.takeProfit}</span>
                              </div>
                              <div>
                                <span className="text-sm text-gray-400">Stop Loss:</span>
                                <span className="text-white ml-2">{signal.stopLoss}</span>
                              </div>
                              <div>
                                <span className="text-sm text-gray-400">PnL:</span>
                                <span className={`ml-2 font-bold ${
                                  signal.pnl && signal.pnl.includes('-') ? 'text-red-400' : 'text-green-100'
                                }`}>
                                  {signal.pnl || 'N/A'}
                                </span>
                              </div>
                            </div>

                            {/* Description */}
                            {signal.description && (
                              <div className="mb-3">
                                <span className="text-sm text-gray-400">Description:</span>
                                <p className="text-white mt-1 whitespace-pre-wrap">{signal.description}</p>
                              </div>
                            )}
                          </div>

                          {/* Images */}
                          {(signal.image || signal.attachment_data || signal.closure_image) && (
                            <div className="flex-shrink-0 flex flex-col gap-3">
                              <div className="flex flex-col gap-3">
                                {(signal.image || signal.attachment_data) && (
                                  <img
                                    src={signal.image || signal.attachment_data}
                                    alt="Signal image"
                                    className="max-w-[200px] sm:max-w-[240px] h-auto max-h-64 object-contain rounded cursor-pointer hover:opacity-80 border border-gray-600"
                                    onClick={() => setSelectedImage(signal.image || signal.attachment_data)}
                                  />
                                )}
                                {signal.closure_image && (
                                  <img
                                    src={signal.closure_image}
                                    alt="Signal closure image"
                                    className="max-w-[200px] sm:max-w-[240px] h-auto max-h-64 object-contain rounded cursor-pointer hover:opacity-80 border border-gray-600"
                                    onClick={() => setSelectedImage(signal.closure_image)}
                                  />
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    ));
                  })()
                ) : (
                  <div className="text-center py-8">
                    <div className="text-gray-400 text-lg mb-2">📅</div>
                    <div className="text-gray-300 text-lg font-medium">
                      {selectedChannel.id === 'trading-journal' ? 'Aucun trade pour ce jour' : 'Aucun signal pour ce jour'}
                    </div>
                    <div className="text-gray-500 text-sm mt-1">
                      {selectedChannel.id === 'trading-journal' ? 
                        'Ajoute tes trades avec le bouton "+" pour les voir ici' : 
                        'Les signaux apparaîtront ici quand ils seront créés'}
                    </div>
                  </div>
                )}
              </div>

              <div className="mt-6 pt-4 border-t border-gray-600">
                <button
                  onClick={() => setShowSignalsModal(false)}
                  className="w-full bg-gray-600 hover:bg-gray-500 px-4 py-2 rounded text-white"
                >
                  Fermer
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Popup Semaine */}
      {showWeekSignalsModal && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4" key={`week-modal-${selectedAccount}-${selectedWeek}`}>
          <div className="bg-gray-800 rounded-lg max-w-4xl w-full max-h-[90vh] overflow-y-auto">
            <div className="p-6">
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-2xl font-bold text-white">
                  {(selectedChannel.id === 'trading-journal' || selectedChannel.id === 'journal' || selectedChannel.id === 'tpln-model') ? 'Trades de la Semaine' : 'Signaux de la Semaine'} {selectedWeek}
                </h2>
                <button
                  onClick={() => setShowWeekSignalsModal(false)}
                  className="text-gray-400 hover:text-white text-2xl"
                >
                  ×
                </button>
              </div>

              <div className="space-y-4">
                {(selectedChannel.id === 'trading-journal' || selectedChannel.id === 'journal' || selectedChannel.id === 'tpln-model') ? (
                  // Affichage des trades pour le journal perso
                  getTradesForWeek(selectedWeek).length > 0 ? (
                    getTradesForWeek(selectedWeek).map((trade) => (
                      <div key={trade.id} className="bg-gray-700 rounded-lg p-4 border border-gray-600">
                        <div className="flex items-center justify-between mb-3">
                          <div className="flex items-center gap-3">
                            <span className={`px-2 py-1 rounded text-xs font-bold ${
                              trade.type === 'BUY' ? 'bg-green-600 text-white' : 'bg-red-600 text-white'
                            }`}>
                              {trade.type}
                            </span>
                            <span className="text-lg font-bold text-white">{trade.symbol}</span>
                            <span className="text-sm text-gray-400">{trade.date}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className={`px-2 py-1 rounded text-xs ${
                              trade.status === 'WIN' ? 'bg-green-600 text-white' :
                              trade.status === 'LOSS' ? 'bg-red-600 text-white' :
                              trade.status === 'BE' ? 'bg-blue-600 text-white' :
                              'bg-yellow-600 text-white'
                            }`}>
                              {trade.status}
                            </span>
                            <button
                              onClick={() => handleEditTrade(trade)}
                              className="px-3 py-1 rounded text-sm bg-gray-600 hover:bg-gray-500 text-white"
                              title="Modifier ce trade"
                            >
                              Modifier
                            </button>
                          </div>
                        </div>
                        {selectedChannel.id === 'tpln-model' && (trade.status === 'LOSS' || trade.status === 'BE') && (() => {
                          const reasons = trade.lossReasons?.length ? trade.lossReasons : (trade.lossReason ? [trade.lossReason] : []);
                          if (reasons.length === 0) return null;
                          const labels = reasons.map(v => customLossReasons.find(r => r.value === v)).filter(Boolean);
                          return (
                            <div className="mb-2 text-sm text-gray-400">
                              Raisons {trade.status === 'LOSS' ? 'SL' : 'BE'}: {labels.map((r: any) => `${r.emoji} ${r.label}`).join(', ')}
                            </div>
                          );
                        })()}
                        <div className="grid grid-cols-2 gap-4 mb-3">
                          <div>
                            <span className="text-sm text-gray-400">Entry:</span>
                            <span className="text-white ml-2">{trade.entry}</span>
                          </div>
                          <div>
                            <span className="text-sm text-gray-400">Exit:</span>
                            <span className="text-white ml-2">{trade.exit}</span>
                          </div>
                          <div>
                            <span className="text-sm text-gray-400">Stop Loss:</span>
                            <span className="text-white ml-2">{trade.stopLoss}</span>
                          </div>
                          <div>
                            <span className="text-sm text-gray-400">PnL:</span>
                            <span className={`ml-2 font-bold ${
                              trade.pnl && trade.pnl.includes('-') ? 'text-red-400' : 'text-green-100'
                            }`}>
                              {trade.pnl || 'N/A'}
                            </span>
                          </div>
                        </div>

                        {trade.notes && (
                          <div className="mb-3">
                            <span className="text-sm text-gray-400">Notes:</span>
                            <p className="text-white mt-1">{trade.notes}</p>
                          </div>
                        )}

                        {/* Affichage des images */}
                        {(trade.image1 || trade.image2) && (
                          <div className="mb-3 flex flex-col items-center gap-3">
                            {trade.image1 && (
                              <img
                                src={trade.image1 instanceof File ? URL.createObjectURL(trade.image1) : trade.image1}
                                alt="Trade image 1"
                                className="w-full max-w-sm object-cover rounded cursor-pointer hover:opacity-80 border border-gray-600"
                                onClick={() => setSelectedImage(trade.image1 instanceof File ? URL.createObjectURL(trade.image1) : trade.image1)}
                              />
                            )}
                            {trade.image2 && (
                              <img
                                src={trade.image2 instanceof File ? URL.createObjectURL(trade.image2) : trade.image2}
                                alt="Trade image 2"
                                className="w-full max-w-sm object-cover rounded cursor-pointer hover:opacity-80 border border-gray-600"
                                onClick={() => setSelectedImage(trade.image2 instanceof File ? URL.createObjectURL(trade.image2) : trade.image2)}
                              />
                            )}
                          </div>
                        )}

                        <div className="flex items-center justify-between text-sm text-gray-400">
                          <span>Créé le {trade.timestamp}</span>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="text-center py-8">
                      <div className="text-gray-400 text-lg mb-2">📊</div>
                      <div className="text-gray-300 text-lg font-medium">Aucun trade pour cette semaine</div>
                      <div className="text-gray-500 text-sm mt-1">Tes trades apparaîtront ici quand tu les ajouteras</div>
                    </div>
                  )
                ) : (
                  // Affichage des signaux pour les autres canaux
                  getSignalsForWeek(selectedWeek).length > 0 ? (
                    getSignalsForWeek(selectedWeek).map((signal) => (
                      <div key={signal.id} className="bg-gray-700 rounded-lg p-4 border border-gray-600">
                        <div className="flex items-center justify-between mb-3">
                          <div className="flex items-center gap-3">
                            <span className={`px-2 py-1 rounded text-xs font-bold ${
                              signal.type === 'BUY' ? 'bg-green-600 text-white' : 'bg-red-600 text-white'
                            }`}>
                              {signal.type}
                            </span>
                            <span className="text-lg font-bold text-white">{signal.symbol}</span>
                            <span className="text-sm text-gray-400">{signal.timeframe}</span>
                          </div>
                          <span className={`px-2 py-1 rounded text-xs ${
                            signal.status === 'WIN' ? 'bg-green-600 text-white' :
                            signal.status === 'LOSS' ? 'bg-red-600 text-white' :
                            signal.status === 'BE' ? 'bg-blue-600 text-white' :
                            'bg-yellow-600 text-white'
                          }`}>
                            {signal.status}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-4 mb-3">
                          <div>
                            <span className="text-sm text-gray-400">Entry:</span>
                            <span className="text-white ml-2">{signal.entry}</span>
                          </div>
                          <div>
                            <span className="text-sm text-gray-400">Take Profit:</span>
                            <span className="text-white ml-2">{signal.takeProfit}</span>
                          </div>
                          <div>
                            <span className="text-sm text-gray-400">Stop Loss:</span>
                            <span className="text-white ml-2">{signal.stopLoss}</span>
                          </div>
                          <div>
                            <span className="text-sm text-gray-400">PnL:</span>
                            <span className={`ml-2 font-bold ${
                              signal.pnl && signal.pnl.includes('-') ? 'text-red-400' : 'text-green-100'
                            }`}>
                              {signal.pnl || 'N/A'}
                            </span>
                          </div>
                        </div>

                        {/* Description */}
                        {signal.description && (
                          <div className="mb-3">
                            <span className="text-sm text-gray-400">Description:</span>
                            <p className="text-white mt-1 whitespace-pre-wrap">{signal.description}</p>
                          </div>
                        )}

                        {/* Affichage des images */}
                        {(signal.image || signal.attachment_data || signal.closure_image) && (
                          <div className="mb-3 flex flex-col items-center gap-3">
                            {(signal.image || signal.attachment_data) && (
                              <img
                                src={signal.image || signal.attachment_data}
                                alt="Signal image"
                                className="w-full max-w-sm object-cover rounded cursor-pointer hover:opacity-80 border border-gray-600"
                                onClick={() => setSelectedImage(signal.image || signal.attachment_data)}
                              />
                            )}
                            {signal.closure_image && (
                              <img
                                src={signal.closure_image}
                                alt="Signal closure image"
                                className="w-full max-w-sm object-cover rounded cursor-pointer hover:opacity-80 border border-gray-600"
                                onClick={() => setSelectedImage(signal.closure_image)}
                              />
                            )}
                          </div>
                        )}
                      </div>
                    ))
                  ) : (
                    <div className="text-center py-8">
                      <div className="text-gray-400 text-lg mb-2">📅</div>
                      <div className="text-gray-300 text-lg font-medium">Aucun signal pour cette semaine</div>
                      <div className="text-gray-500 text-sm mt-1">Les signaux apparaîtront ici quand ils seront créés</div>
                    </div>
                  )
                )}
              </div>

              <div className="mt-6 pt-4 border-t border-gray-600">
                <button
                  onClick={() => setShowWeekSignalsModal(false)}
                  className="w-full bg-gray-600 hover:bg-gray-500 px-4 py-2 rounded text-white"
                >
                  Fermer
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Popup Image avec Zoom */}
      {selectedImage && (
        <div 
          className="fixed inset-0 bg-black/90 flex items-center justify-center z-50 p-4" 
          onClick={() => {
            setSelectedImage(null);
            resetImageView();
          }}
        >
          <div className="relative w-full h-full flex items-center justify-center">
            <img 
              src={selectedImage} 
              alt="Image agrandie"
              className="max-w-full max-h-full object-contain rounded-lg transition-transform duration-200 cursor-grab active:cursor-grabbing"
              style={{
                transform: `scale(${imageZoom}) translate(${imagePosition.x}px, ${imagePosition.y}px)`,
                transformOrigin: 'center center'
              }}
              onClick={handleImageClick}
              onMouseDown={handleImageDragStart}
              onMouseMove={handleImageDrag}
              onMouseUp={handleImageDragEnd}
              onMouseLeave={handleImageDragEnd}
              onWheel={(e) => {
                e.preventDefault();
                const delta = e.deltaY > 0 ? -0.1 : 0.1;
                handleImageZoom(delta);
              }}
              onTouchStart={handleTouchStart}
              onTouchMove={handleTouchMove}
              onTouchEnd={handleTouchEnd}
            />
            
            {/* Contrôles de zoom - Cachés sur PWA */}
            {!window.matchMedia('(display-mode: standalone)').matches && (
              <div className="absolute bottom-4 left-1/2 transform -translate-x-1/2 flex gap-2 bg-black/50 rounded-lg p-2">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleImageZoom(-0.2);
                  }}
                  className="bg-white/20 hover:bg-white/30 text-white px-3 py-1 rounded text-sm font-bold"
                  disabled={imageZoom <= 0.5}
                >
                  −
                </button>
                <span className="text-white text-sm px-2 py-1 bg-white/20 rounded">
                  {Math.round(imageZoom * 100)}%
                </span>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleImageZoom(0.2);
                  }}
                  className="bg-white/20 hover:bg-white/30 text-white px-3 py-1 rounded text-sm font-bold"
                  disabled={imageZoom >= 5}
                >
                  +
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    resetImageView();
                  }}
                  className="bg-blue-500/50 hover:bg-blue-500/70 text-white px-3 py-1 rounded text-sm"
                >
                  🔄 Reset
                </button>
              </div>
            )}

            {/* Bouton fermer */}
            <button
              onClick={() => {
                setSelectedImage(null);
                resetImageView();
              }}
              className="absolute top-4 right-4 bg-black/50 hover:bg-black/70 text-white rounded-full w-10 h-10 flex items-center justify-center text-xl transition-all"
            >
              ×
            </button>

          </div>
        </div>
      )}
      
      {/* Popup Premium */}
      {showPremiumPopup && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-gray-800 rounded-lg p-6 w-96">
            <h3 className="text-lg font-bold text-white mb-4">Seulement pour les premium!</h3>
            <p className="text-gray-300 mb-6">
              Cette fonctionnalité est réservée aux abonnés PREMIUM. Passez à PREMIUM pour ajouter plusieurs comptes.
            </p>
            <div className="flex justify-end">
              <button
                onClick={() => setShowPremiumPopup(false)}
                className="bg-green-200/60 hover:bg-green-600 text-white px-4 py-2 rounded-lg font-medium"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}
      
      {/* Popup Accès Restreint pour plan Journal */}
      {showAccessRestrictedPopup && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-gray-800 rounded-lg p-6 w-96">
            <h3 className="text-lg font-bold text-white mb-4">Accès restreint</h3>
            <p className="text-gray-300 mb-6">
              Abonne-toi à une autre formule pour y avoir accès.
            </p>
            <div className="flex justify-end gap-3">
              <button
                onClick={() => {
                  setShowAccessRestrictedPopup(false);
                  // Revenir à la liste des salons
                  setMobileView('channels');
                }}
                className="bg-gray-600 hover:bg-gray-700 text-white px-4 py-2 rounded-lg font-medium"
              >
                Fermer
              </button>
              <button
                onClick={() => {
                  setShowAccessRestrictedPopup(false);
                  // Rediriger vers la page d'accueil avec hash pricing
                  window.location.href = '/#pricing';
                }}
                className="bg-green-200/60 hover:bg-green-600 text-white px-4 py-2 rounded-lg font-medium"
              >
                Abonnement
              </button>
            </div>
          </div>
        </div>
      )}
      
      {/* Modal pour ajouter un nouveau compte */}
      {showAddAccountModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-gray-800 rounded-lg p-6 w-96">
            <h3 className="text-lg font-bold text-white mb-4">Ajouter un nouveau compte</h3>
            
            <div className="mb-4">
              <label className="block text-sm text-gray-300 mb-2">Nom du compte</label>
              <input
                type="text"
                value={newAccountName}
                onChange={(e) => setNewAccountName(e.target.value)}
                placeholder="Ex: Compte Demo, Compte Live..."
                className="w-full bg-gray-700 border border-gray-600 text-white rounded-lg px-3 py-2 focus:outline-none focus:border-blue-500"
                onKeyPress={(e) => e.key === 'Enter' && handleAddAccount()}
              />
            </div>
            
            <div className="mb-4">
              <label className="block text-sm text-gray-300 mb-2">Balance initiale ($)</label>
              <input
                type="number"
                value={newAccountBalance}
                onChange={(e) => setNewAccountBalance(e.target.value)}
                placeholder="Ex: 10000"
                className="w-full bg-gray-700 border border-gray-600 text-white rounded-lg px-3 py-2 focus:outline-none focus:border-blue-500"
                onKeyPress={(e) => e.key === 'Enter' && handleAddAccount()}
              />
            </div>
            
            <div className="mb-4">
              <label className="block text-sm text-gray-300 mb-2">Balance actuelle ($) <span className="text-gray-500 text-xs">(optionnel)</span></label>
              <input
                type="number"
                value={newAccountCurrentBalance}
                onChange={(e) => setNewAccountCurrentBalance(e.target.value)}
                placeholder="Ex: 12500 (si tu as déjà tradé)"
                className="w-full bg-gray-700 border border-gray-600 text-white rounded-lg px-3 py-2 focus:outline-none focus:border-blue-500"
                onKeyPress={(e) => e.key === 'Enter' && handleAddAccount()}
              />
              <p className="text-xs text-gray-500 mt-1">Si tu as déjà commencé à trader avec ce compte, indique ton solde actuel</p>
            </div>
            
            <div className="mb-4">
              <label className="block text-sm text-gray-300 mb-2">Balance minimum ($)</label>
              <input
                type="number"
                value={newAccountMinimum}
                onChange={(e) => setNewAccountMinimum(e.target.value)}
                placeholder="Ex: 5000 (seuil d'arrêt)"
                className="w-full bg-gray-700 border border-gray-600 text-white rounded-lg px-3 py-2 focus:outline-none focus:border-blue-500"
                onKeyPress={(e) => e.key === 'Enter' && handleAddAccount()}
              />
            </div>
            
            <div className="flex gap-3">
              <button
                onClick={handleAddAccount}
                className="flex-1 bg-green-600 hover:bg-green-700 px-4 py-2 rounded-lg text-white font-medium"
              >
                Ajouter
              </button>
              <button
                onClick={() => {
                  setShowAddAccountModal(false);
                  setNewAccountName('');
                  setNewAccountBalance('');
                  setNewAccountCurrentBalance('');
                  setNewAccountMinimum('');
                }}
                className="flex-1 bg-gray-600 hover:bg-gray-700 px-4 py-2 rounded-lg text-white font-medium"
              >
                Annuler
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de gestion des raisons de perte */}
      {showLossReasonsModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-800 rounded-lg w-full max-w-3xl max-h-[90vh] overflow-y-auto">
            <div className="p-6">
              <div className="flex justify-between items-center mb-6">
                <h3 className="text-xl font-semibold text-white">⚙️ Gérer les raisons de perte</h3>
                <button
                  onClick={() => {
                    setShowLossReasonsModal(false);
                    setEditingIndex(null);
                    setNewReason({ value: '', emoji: '', label: '' });
                  }}
                  className="text-gray-400 hover:text-white text-2xl"
                >
                  ×
                </button>
              </div>

              {/* Formulaire d'ajout/édition */}
              <div className="mb-6 p-4 bg-gray-700 rounded-lg">
                <h4 className="text-sm font-medium text-gray-300 mb-3">
                  {editingIndex !== null ? '✏️ Modifier la raison' : '➕ Ajouter une raison'}
                </h4>
                <div className="mb-3">
                  <input
                    type="text"
                    placeholder="Nom de la raison"
                    value={newReason.label}
                    onChange={(e) => {
                      const label = e.target.value;
                      const value = label.toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '');
                      setNewReason({...newReason, label, value});
                    }}
                    className="w-full bg-gray-600 border border-gray-500 rounded px-3 py-2 text-white"
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => {
                      if (!newReason.label.trim()) {
                        alert('Entre un nom');
                        return;
                      }
                      
                      if (editingIndex !== null) {
                        // Modifier
                        if (!newReason.label.trim()) {
                          alert('Entre un nom');
                          return;
                        }
                        const updated = [...customLossReasons];
                        updated[editingIndex] = newReason;
                        setCustomLossReasons(updated);
                        localStorage.setItem('customLossReasons', JSON.stringify(updated));
                        setEditingIndex(null);
                      } else {
                        // Ajouter
                        if (!newReason.value || !newReason.label) {
                          alert('Remplis le nom');
                          return;
                        }
                        const updated = [...customLossReasons, newReason];
                        setCustomLossReasons(updated);
                        localStorage.setItem('customLossReasons', JSON.stringify(updated));
                      }
                      
                      setNewReason({ value: '', emoji: '', label: '' });
                    }}
                    className="flex-1 bg-blue-600 hover:bg-blue-700 px-4 py-2 rounded text-white font-medium"
                  >
                    {editingIndex !== null ? '✓ Modifier' : '+ Ajouter'}
                  </button>
                  {editingIndex !== null && (
                    <button
                      onClick={() => {
                        setEditingIndex(null);
                        setNewReason({ value: '', emoji: '', label: '' });
                      }}
                      className="bg-gray-600 hover:bg-gray-700 px-4 py-2 rounded text-white"
                    >
                      Annuler
                    </button>
                  )}
                </div>
              </div>

              {/* Liste des raisons */}
              <div className="space-y-2 mb-6">
                <h4 className="text-sm font-medium text-gray-300 mb-3">Raisons actuelles ({customLossReasons.length}) :</h4>
                {customLossReasons.map((reason, index) => (
                  <div 
                    key={index}
                    className="flex items-center gap-3 p-3 bg-gray-700 rounded-lg hover:bg-gray-600 transition-colors"
                  >
                    <span className="text-2xl">{reason.emoji}</span>
                    <div className="flex-1">
                      <div className="text-white font-medium">{reason.label}</div>
                      <div className="text-xs text-gray-400 font-mono">{reason.value}</div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => {
                          setNewReason(reason);
                          setEditingIndex(index);
                        }}
                        className="text-blue-400 hover:text-blue-300 px-3 py-1 text-sm"
                        title="Modifier le nom"
                      >
                        ✏️
                      </button>
                      <button
                        onClick={() => {
                          if (confirm(`Supprimer "${reason.label}" ?`)) {
                            const updated = customLossReasons.filter((_, i) => i !== index);
                            setCustomLossReasons(updated);
                            localStorage.setItem('customLossReasons', JSON.stringify(updated));
                            setEditingIndex(null);
                            setNewReason({ value: '', emoji: '', label: '' });
                          }
                        }}
                        className="text-red-400 hover:text-red-300 px-3 py-1 text-sm"
                        title="Supprimer"
                      >
                        🗑️
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Boutons d'action */}
              <div className="flex gap-3">
                <button
                  onClick={() => {
                    if (confirm('Réinitialiser aux raisons par défaut ?')) {
                      setCustomLossReasons(LOSS_REASONS);
                      localStorage.setItem('customLossReasons', JSON.stringify(LOSS_REASONS));
                      setEditingIndex(null);
                      setNewReason({ value: '', emoji: '', label: '' });
                    }
                  }}
                  className="flex-1 bg-yellow-600 hover:bg-yellow-700 px-4 py-2 rounded text-white font-medium"
                >
                  🔄 Réinitialiser
                </button>
                <button
                  onClick={() => {
                    setShowLossReasonsModal(false);
                    setEditingIndex(null);
                    setNewReason({ value: '', emoji: '', label: '' });
                  }}
                  className="flex-1 bg-gray-600 hover:bg-gray-700 px-4 py-2 rounded text-white font-medium"
                >
                  Fermer
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Tab Bar */}
      {!(showTradesModal || showSignalsModal || !!selectedImage || showWinsLossModal || showPerformanceTableModal || showWeekSignalsModal || showTradeModal || showFinSessionModal || showLossReasonsModal || showAddAccountModal) && <div className="md:hidden fixed bottom-0 left-0 right-0 z-50" style={{
        backgroundColor: 'var(--bg-secondary)',
        borderTop: '1px solid var(--border-color)',
        paddingBottom: 'env(safe-area-inset-bottom, 6px)',
        overflow: 'visible',
      }}>
        {/* All 4 side buttons centered at the same height as the salon button center */}
        <div style={{ display: 'flex', alignItems: 'flex-end', height: 78, position: 'relative' }}>
          {/* Accueil */}
          <button onClick={() => { if(navigator.vibrate)navigator.vibrate(12); setShowFeed(true); }} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 3, height: '100%', color: showFeed ? 'var(--text-primary)' : 'var(--text-muted)', background: 'none', border: 'none', cursor: 'pointer' }}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill={showFeed ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><polyline points="9,22 9,12 15,12 15,22"/>
            </svg>
            <span style={{ fontSize: 10, fontWeight: 500 }}>Accueil</span>
          </button>
          {/* Journal */}
          <button onClick={() => { if(navigator.vibrate)navigator.vibrate(12); setShowFeed(false); const ch = channels.find(c => c.id === 'calendrier'); if (ch) { handleChannelChange(ch.id, ch.name); setView('calendar'); setMobileView('content'); } }} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 3, height: '100%', color: selectedChannel.id === 'calendrier' && mobileView === 'content' && !showFeed ? 'var(--text-primary)' : 'var(--text-muted)', background: 'none', border: 'none', cursor: 'pointer' }}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="9" y1="21" x2="9" y2="9"/>
            </svg>
            <span style={{ fontSize: 10, fontWeight: 500 }}>Journal</span>
          </button>
          {/* Salons - Centre proéminent */}
          <button onClick={() => { if(navigator.vibrate)navigator.vibrate(12); setShowFeed(false); setMobileView('channels'); }} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 8, background: 'none', border: 'none', cursor: 'pointer' }}>
            <div style={{
              width: 58, height: 58,
              borderRadius: '50%',
              background: mobileView === 'channels' && !showFeed
                ? 'linear-gradient(135deg, #c9a84c, #a07830)'
                : 'linear-gradient(135deg, #374151, #4b5563)',
              boxShadow: mobileView === 'channels' && !showFeed
                ? '0 4px 20px rgba(201,168,76,0.45)'
                : '0 2px 8px rgba(0,0,0,0.4)',
              display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
              color: '#fff',
              transform: 'translateY(0px)',
              transition: 'all 0.2s',
            }}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
              </svg>
              <span style={{ fontSize: 8, fontWeight: 700, marginTop: 2, lineHeight: 1 }}>Salons</span>
            </div>
          </button>
          {/* Signaux */}
          <button onClick={() => { if(navigator.vibrate)navigator.vibrate(12); setShowFeed(false); const ch = channels.find(c => ['general-chat-2','general-chat-3','general-chat-4'].includes(c.id)); if (ch) { handleChannelChange(ch.id, ch.name); setMobileView('content'); } }} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 3, height: '100%', color: ['general-chat-2','general-chat-3','general-chat-4'].includes(selectedChannel.id) && mobileView === 'content' && !showFeed ? 'var(--text-primary)' : 'var(--text-muted)', background: 'none', border: 'none', cursor: 'pointer' }}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="22,12 18,12 15,21 9,3 6,12 2,12"/>
            </svg>
            <span style={{ fontSize: 10, fontWeight: 500 }}>Signaux</span>
          </button>
          {/* Formation */}
          <button onClick={() => { if(navigator.vibrate)navigator.vibrate(12); setShowFeed(false); const ch = channels.find(c => c.id === 'fondamentaux'); if (ch) { handleChannelChange(ch.id, ch.name); setMobileView('content'); } }} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 3, height: '100%', color: selectedChannel.id === 'fondamentaux' && mobileView === 'content' && !showFeed ? 'var(--text-primary)' : 'var(--text-muted)', background: 'none', border: 'none', cursor: 'pointer' }}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/>
            </svg>
            <span style={{ fontSize: 10, fontWeight: 500 }}>Formation</span>
          </button>
        </div>
      </div>}

    </div>
  );
}