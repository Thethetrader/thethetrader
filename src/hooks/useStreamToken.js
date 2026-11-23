// Hook pour obtenir un token GetStream depuis l'API
import { useState, useCallback } from 'react';

const API_URL = import.meta.env.DEV
  ? 'http://localhost:8888/.netlify/functions/get-stream-token'
  : '/.netlify/functions/get-stream-token';

export const useStreamToken = () => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const getToken = useCallback(async (userId) => {
    if (!userId) {
      setError('User ID requis');
      return null;
    }

    try {
      setLoading(true);
      setError(null);

      const response = await fetch(API_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ userId }),
      });

      if (!response.ok) {
        throw new Error(`Erreur API: ${response.status}`);
      }

      const data = await response.json();
      
      if (data.success && data.token) {
        console.log('✅ Token GetStream obtenu pour:', userId);
        return data.token;
      } else {
        throw new Error(data.error || 'Token non généré');
      }
    } catch (err) {
      console.error('❌ Erreur obtention token:', err);
      setError(err.message);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  const testConnection = useCallback(async () => {
    try {
      const response = await fetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: 'test-connection' }),
      });
      const ok = response.ok;
      console.log(ok ? '✅ Test API GetStream OK' : '❌ Test API GetStream échoué');
      return ok;
    } catch (err) {
      console.error('❌ Test API GetStream échoué:', err);
      return false;
    }
  }, []);

  return {
    getToken,
    testConnection,
    loading,
    error,
  };
};
