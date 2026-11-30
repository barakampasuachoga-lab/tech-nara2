import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import axios from 'axios'
import api, { setAccessToken } from './api'

export type Account = {
  id: number
  name: string
  email: string
  role: 'Customer' | 'Administrator'
  isActive: boolean
}

type AuthContextValue = {
  account: Account | null
  authResolved: boolean
  setAccount: (account: Account | null) => void
  login: (email: string, password: string, rememberMe: boolean, guestSessionId: string) => Promise<Account>
  register: (name: string, email: string, password: string, guestSessionId: string, phone?: string) => Promise<Account>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

async function loadCurrentAccount() {
  const response = await api.get<Account>('/auth/me')
  return response.data
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [account, setAccount] = useState<Account | null>(null)
  const [authResolved, setAuthResolved] = useState(false)

  useEffect(() => {
    let active = true
    localStorage.removeItem('technara-auth-token')
    const restoreSession = async () => {
      try {
        const response = await api.post('/auth/refresh')
        setAccessToken(response.data.accessToken)
        const currentAccount = await loadCurrentAccount()
        if (active) setAccount(currentAccount)
      } catch (error) {
        setAccessToken(null)
        if (!axios.isAxiosError(error) || error.response?.status !== 401) {
          console.error('Unable to restore the Tech-Nara session.', error)
        }
      } finally {
        if (active) setAuthResolved(true)
      }
    }

    void restoreSession()
    const onExpired = () => {
      setAccount(null)
      setAuthResolved(true)
      if (window.location.pathname.startsWith('/account') ||
          window.location.pathname.startsWith('/admin')) {
        window.location.assign(window.location.pathname.startsWith('/admin') ? '/admin/login' : '/login')
      }
    }
    window.addEventListener('technara:auth-expired', onExpired)

    return () => {
      active = false
      window.removeEventListener('technara:auth-expired', onExpired)
    }
  }, [])

  const login = useCallback(async (
    email: string,
    password: string,
    rememberMe: boolean,
    guestSessionId: string
  ) => {
    const response = await api.post('/auth/login', { email, password, rememberMe, guestSessionId })
    setAccessToken(response.data.accessToken)
    try {
      const currentAccount = await loadCurrentAccount()
      setAccount(currentAccount)
      return currentAccount
    } catch (error) {
      setAccessToken(null)
      throw error
    }
  }, [])

  const register = useCallback(async (
    name: string,
    email: string,
    password: string,
    guestSessionId: string,
    phone?: string
  ) => {
    const response = await api.post('/auth/register', { name, email, password, guestSessionId, phone })
    setAccessToken(response.data.accessToken)
    try {
      const currentAccount = await loadCurrentAccount()
      setAccount(currentAccount)
      return currentAccount
    } catch (error) {
      setAccessToken(null)
      throw error
    }
  }, [])

  const logout = useCallback(async () => {
    await api.post('/auth/logout')
    setAccessToken(null)
    setAccount(null)
  }, [])

  const value = useMemo(() => ({
    account,
    authResolved,
    setAccount,
    login,
    register,
    logout
  }), [account, authResolved, login, register, logout])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within AuthProvider')
  return context
}
