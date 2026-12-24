import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { api, getToken, setToken } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadUser = useCallback(async () => {
    const token = getToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const data = await api.get('/auth/me');
      setUser(data.user);
    } catch {
      setToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUser();
    const handleUnauth = () => {
      setUser(null);
    };
    window.addEventListener('peoplehub:unauthorized', handleUnauth);
    return () => window.removeEventListener('peoplehub:unauthorized', handleUnauth);
  }, [loadUser]);

  const login = async (email, password) => {
    const data = await api.post('/auth/login', { email, password });
    setToken(data.token);
    setUser(data.user);
    return data.user;
  };

  const logout = async () => {
    try {
      if (getToken()) {
        await api.post('/auth/logout', {});
      }
    } catch {
      // ignore network errors on logout
    }
    setToken(null);
    setUser(null);
  };

  const role = user?.role || 'employee';
  const value = {
    user,
    loading,
    login,
    logout,
    refreshUser: loadUser,
    isAdmin: role === 'admin',
    isHR: role === 'hr',
    isPrivileged: role === 'admin' || role === 'hr',
    isManagerOrAbove: role === 'admin' || role === 'hr' || role === 'manager',
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
