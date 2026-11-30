import axios from 'axios'

declare module 'axios' {
  export interface InternalAxiosRequestConfig {
    retried?: boolean
  }
}

const api = axios.create({
  baseURL: 'http://127.0.0.1:5177/api',
  withCredentials: true
})

const refreshApi = axios.create({
  baseURL: 'http://127.0.0.1:5177/api',
  withCredentials: true
})

let accessToken: string | null = null
let refreshPromise: Promise<string> | null = null

export const setAccessToken = (token: string | null) => {
  accessToken = token
}

api.interceptors.request.use(config => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`
  return config
})

api.interceptors.response.use(
  response => response,
  async error => {
    const originalRequest = error.config
    const url = originalRequest?.url ?? ''
    if (error.response?.status !== 401 || !originalRequest || originalRequest.retried ||
        url.includes('/auth/login') || url.includes('/auth/register') || url.includes('/auth/refresh')) {
      return Promise.reject(error)
    }

    originalRequest.retried = true
    try {
      refreshPromise ??= refreshApi.post('/auth/refresh').then(response => {
        accessToken = response.data.accessToken as string
        return accessToken
      }).finally(() => { refreshPromise = null })

      originalRequest.headers.Authorization = `Bearer ${await refreshPromise}`
      return api(originalRequest)
    } catch (refreshError) {
      accessToken = null
      window.dispatchEvent(new Event('technara:auth-expired'))
      return Promise.reject(refreshError)
    }
  }
)

export default api
