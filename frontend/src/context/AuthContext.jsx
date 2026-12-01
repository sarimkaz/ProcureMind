import React, { createContext, useContext, useReducer } from 'react';
import api from '../utils/api';

const AuthContext = createContext(null);

const reducer = (state, action) => {
  switch (action.type) {
    case 'LOGIN':
      localStorage.setItem('pm_token', action.payload.token);
      localStorage.setItem('pm_user', JSON.stringify(action.payload.user));
      return { user: action.payload.user, token: action.payload.token, loading: false };
    case 'LOGOUT':
      localStorage.removeItem('pm_token');
      localStorage.removeItem('pm_user');
      return { user: null, token: null, loading: false };
    case 'LOADING':
      return { ...state, loading: action.payload };
    default:
      return state;
  }
};

export const AuthProvider = ({ children }) => {
  const [state, dispatch] = useReducer(reducer, {
    user:    JSON.parse(localStorage.getItem('pm_user') || 'null'),
    token:   localStorage.getItem('pm_token'),
    loading: false,
  });

  const login = async (email, password) => {
    dispatch({ type: 'LOADING', payload: true });
    try {
      const res = await api.post('/auth/login', { email, password });
      dispatch({ type: 'LOGIN', payload: res.data });
      return res.data;
    } catch (err) {
      dispatch({ type: 'LOADING', payload: false });
      throw err;
    }
  };

  const logout = () => dispatch({ type: 'LOGOUT' });

  return (
    <AuthContext.Provider value={{ ...state, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
