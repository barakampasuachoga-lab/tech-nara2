import { useEffect, useState } from 'react'
import axios from 'axios'
import {
  ChevronDown, Heart, Laptop, Menu, Search, ShoppingBag, ShoppingCart,
  Smartphone, UserRound, X, Headphones, Gamepad2, Cable, Truck,
  ShieldCheck, RotateCcw, BadgeCheck, ArrowRight, Star, Plus, Minus, Trash2, LogOut, EyeOff,
  LayoutDashboard, Package, Users, ClipboardList, Settings, Bell, Eye, CreditCard,
  BarChart3
} from 'lucide-react'
import {
  Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis
} from 'recharts'
import { AuthProvider, type Account, useAuth } from './AuthProvider'
import api from './api'
import './App.css'

type Product = {
  id: number
  name: string
  slug: string
  sku: string
  description: string
  shortDescription: string
  price: number
  discountPrice?: number
  stockQuantity: number
  brand: string
  imageUrl: string
  rating: number
  reviewCount: number
  featured: boolean
  newArrival: boolean
  bestSeller: boolean
  categoryId: number
  category?: { name: string }
}

type Category = { id: number; name: string; slug: string; icon: string }
type CartItem = { id: number; productId: number; quantity: number; product: Product }

const money = (value: number) => `KES ${value.toLocaleString('en-KE')}`

function App() {
  return <AuthProvider><Storefront /></AuthProvider>
}

function Storefront() {
  const { account, authResolved, logout } = useAuth()
  const [products, setProducts] = useState<Product[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [cart, setCart] = useState<CartItem[]>([])
  const [search, setSearch] = useState('')
  const [categoryId, setCategoryId] = useState<number>()
  const [cartOpen, setCartOpen] = useState(false)
  const [checkoutOpen, setCheckoutOpen] = useState(false)
  const [orderComplete, setOrderComplete] = useState('')
  const [mobileOpen, setMobileOpen] = useState(false)
  const [authOpen, setAuthOpen] = useState(false)
  const [routeHash, setRouteHash] = useState(window.location.hash)
  const [sessionId] = useState(() => {
    const saved = localStorage.getItem('technara-session')
    if (saved) return saved
    const created = crypto.randomUUID()
    localStorage.setItem('technara-session', created)
    return created
  })

  const signOut = async () => {
    try {
      await logout()
    } catch (logoutError) {
      if (axios.isAxiosError(logoutError)) {
        window.alert('Unable to sign out. Please check your connection and try again.')
        return
      }
      throw logoutError
    }

    setAuthOpen(false)
    window.location.assign('/')
  }

  const loadProducts = async (term = '', cat?: number) => {
    const response = await api.get('/products', { params: { search: term, categoryId: cat, pageSize: 12 } })
    setProducts(response.data.items)
  }
  const loadCart = async () => {
    try {
      const response = account
        ? await api.get('/cart/mine')
        : await api.get(`/cart/${sessionId}`)
      setCart(response.data)
    } catch {
      setCart([])
    }
  }

  useEffect(() => {
    api.get('/categories').then(r => setCategories(r.data)).catch(() => setCategories([]))
    loadProducts()
  }, [])

  useEffect(() => {
    void loadCart()
  }, [account])

  useEffect(() => {
    const onHashChange = () => setRouteHash(window.location.hash)
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  useEffect(() => {
    if (!mobileOpen) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileOpen(false)
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [mobileOpen])

  useEffect(() => {
    const timer = setTimeout(() => loadProducts(search, categoryId), 250)
    return () => clearTimeout(timer)
  }, [search, categoryId])

  if (window.location.pathname === '/admin/login') {
    return <LoginPage guestSessionId={sessionId} account={account} authResolved={authResolved} adminOnly />
  }

  if (window.location.pathname === '/login') {
    return <LoginPage guestSessionId={sessionId} account={account} authResolved={authResolved} />
  }

  if (window.location.pathname === '/reset-password') {
    return <ResetPasswordPage />
  }

  if (window.location.pathname.startsWith('/account')) {
    if (!authResolved) return <div className="dashboard-loading" role="status">Verifying your account...</div>
    if (!account) {
      window.location.replace('/login')
      return null
    }
    if (account.role !== 'Customer') {
      window.location.replace('/admin/dashboard')
      return null
    }
    return <CustomerDashboard account={account} onSignOut={signOut} />
  }

  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0)
  const cartTotal = cart.reduce((sum, item) => sum + (item.product.discountPrice ?? item.product.price) * item.quantity, 0)

  const addToCart = async (productId: number) => {
    if (account) await api.post('/cart/mine', { productId, quantity: 1 })
    else await api.post(`/cart/${sessionId}`, { productId, quantity: 1 })
    await loadCart()
  }

  const updateCart = async (productId: number, quantity: number) => {
    if (account) await api.put(`/cart/mine/${productId}?quantity=${quantity}`)
    else await api.put(`/cart/${sessionId}/${productId}?quantity=${quantity}`)
    await loadCart()
  }

  const removeCart = async (productId: number) => {
    if (account) await api.delete(`/cart/mine/${productId}`)
    else await api.delete(`/cart/${sessionId}/${productId}`)
    await loadCart()
  }

  const closeMobileMenu = () => setMobileOpen(false)

  const categoryIcon = (icon: string) => {
    if (icon === 'laptop') return <Laptop size={25} />
    if (icon === 'smartphone') return <Smartphone size={25} />
    if (icon === 'gamepad') return <Gamepad2 size={25} />
    if (icon === 'headphones') return <Headphones size={25} />
    return <Cable size={25} />
  }

  if (window.location.pathname.startsWith('/admin') || routeHash === '#/admin/dashboard') {
    if (!authResolved) return <div className="dashboard-loading" role="status">Verifying your account...</div>
    if (!account) {
      window.location.replace('/admin/login')
      return null
    }
    if (account.role !== 'Administrator') {
      window.location.replace('/account/dashboard')
      return null
    }
    return <AdminDashboard account={account} onSignOut={signOut} />
  }

  return (
    <div className="app">
      <div className="announcement">
        <span>Free delivery in Nairobi for orders over KES 10,000</span>
        <div><a href="#support">Help Center</a><a href="#track">Track Order</a></div>
      </div>

      <header className="header">
        <button
          className="mobile-menu"
          onClick={() => setMobileOpen(!mobileOpen)}
          aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={mobileOpen}
          aria-controls="primary-navigation"
        >
          {mobileOpen ? <X /> : <Menu />}
        </button>
        <a className="brand" href="#" aria-label="Tech-Nara home">
          <span className="brand-mark"><span></span><span></span><span></span></span>
          <span>TECH<span>-</span>NARA</span>
        </a>
        <nav id="primary-navigation" className={mobileOpen ? 'nav open' : 'nav'}>
          <a className="active" href="#" onClick={closeMobileMenu}>Home</a>
          <button onClick={() => { closeMobileMenu(); document.querySelector('#shop')?.scrollIntoView({ behavior: 'smooth' }) }}>Categories <ChevronDown size={14} /></button>
          <button onClick={() => { closeMobileMenu(); setCategoryId(undefined); document.querySelector('#shop')?.scrollIntoView({ behavior: 'smooth' }) }}>Products</button>
          <a href="#deals" onClick={closeMobileMenu}>Deals</a>
          <a href="#about" onClick={closeMobileMenu}>About</a>
          <a href="#support" onClick={closeMobileMenu}>Contact</a>
        </nav>
        <div className="header-actions">
          <button className="icon-button" aria-label="Wishlist"><Heart /></button>
          <button className="icon-button account" onClick={() => account ? setAuthOpen(true) : window.location.assign('/login')} aria-label={account ? 'Account' : 'Sign in'} title={account ? account.name : 'Sign in'}>
            <UserRound /><span>{account ? account.name.split(' ')[0] : 'Sign in'}</span>
          </button>
          <button className="cart-button" onClick={() => setCartOpen(true)} aria-label="Shopping cart">
            <ShoppingCart /><span>{cartCount}</span>
          </button>
        </div>
      </header>

      <main>
        <section className="hero-section">
          <div className="hero-content">
            <span className="eyebrow">NEW ARRIVALS 2026</span>
            <h1>Discover Your Next <em>Technology.</em></h1>
            <p>Shop quality electronics, computers, accessories, and smart devices at competitive prices.</p>
            <div className="hero-actions">
              <button className="primary" onClick={() => document.querySelector('#shop')?.scrollIntoView({ behavior: 'smooth' })}>Shop Now <ArrowRight size={18} /></button>
              <button className="secondary" onClick={() => document.querySelector('#deals')?.scrollIntoView({ behavior: 'smooth' })}>Explore Deals</button>
            </div>
            <div className="hero-proof"><div className="avatars"><span>A</span><span>M</span><span>J</span></div><div><strong>4.9/5</strong><small>from 2,000+ customers</small></div></div>
          </div>
          <div className="hero-visual">
            <div className="hero-orbit orbit-one"></div>
            <div className="hero-orbit orbit-two"></div>
            <div className="hero-badge"><strong>30%</strong><span>OFF</span></div>
            <img src="https://images.unsplash.com/photo-1593642702821-c8da6771f0c6?auto=format&fit=crop&w=900&q=90" alt="Premium laptop" />
          </div>
        </section>

        <section className="search-strip">
          <Search size={20} />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search products, brands or SKU..." />
          <button onClick={() => loadProducts(search, categoryId)}>Search</button>
        </section>

        <section className="category-section" id="shop">
          <div className="section-heading">
            <div><span className="eyebrow dark">EXPLORE</span><h2>Shop by Category</h2></div>
            <button onClick={() => setCategoryId(undefined)}>View all <ArrowRight size={16} /></button>
          </div>
          <div className="category-grid">
            {(categories.length ? categories : [
              { id: 1, name: 'Smartphones', slug: 'smartphones', icon: 'smartphone' },
              { id: 2, name: 'Laptops', slug: 'laptops', icon: 'laptop' },
              { id: 3, name: 'Gaming', slug: 'gaming', icon: 'gamepad' },
              { id: 4, name: 'Audio', slug: 'audio', icon: 'headphones' },
              { id: 5, name: 'Accessories', slug: 'accessories', icon: 'cable' }
            ]).map(category => (
              <button key={category.id} className={categoryId === category.id ? 'category-card selected' : 'category-card'} onClick={() => setCategoryId(category.id)}>
                <span className="category-icon">{categoryIcon(category.icon)}</span>
                <strong>{category.name}</strong>
              </button>
            ))}
          </div>
        </section>

        <section className="products-section" id="deals">
          <div className="section-heading">
            <div><span className="eyebrow dark">CURATED FOR YOU</span><h2>Featured Products</h2></div>
            <div className="product-controls">
              <button className={categoryId === undefined ? 'filter active' : 'filter'} onClick={() => setCategoryId(undefined)}>All</button>
              {categories.slice(0, 4).map(c => <button key={c.id} className={categoryId === c.id ? 'filter active' : 'filter'} onClick={() => setCategoryId(c.id)}>{c.name}</button>)}
            </div>
          </div>
          <div className="product-grid">
            {products.map(product => (
              <article className="product-card" key={product.id}>
                <div className="product-image">
                  {product.discountPrice && <span className="sale-badge">SALE</span>}
                  <button className="wish-button" aria-label="Add to wishlist"><Heart size={18} /></button>
                  <img src={product.imageUrl} alt={product.name} />
                  <button className="quick-add" onClick={() => addToCart(product.id)}><ShoppingBag size={17} /> Add to cart</button>
                </div>
                <div className="product-info">
                  <span className="brand-name">{product.brand}</span>
                  <h3>{product.name}</h3>
                  <div className="rating"><Star size={15} fill="currentColor" /><strong>{product.rating}</strong><span>({product.reviewCount})</span></div>
                  <div className="price-row">
                    <strong>{money(product.discountPrice ?? product.price)}</strong>
                    {product.discountPrice && <del>{money(product.price)}</del>}
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section className="benefits" id="about">
          <div><span><Truck /></span><strong>Fast Delivery</strong><small>Across Kenya</small></div>
          <div><span><ShieldCheck /></span><strong>Secure Payments</strong><small>Protected checkout</small></div>
          <div><span><RotateCcw /></span><strong>Easy Returns</strong><small>7-day return policy</small></div>
          <div><span><BadgeCheck /></span><strong>Genuine Products</strong><small>Official warranty</small></div>
        </section>

        <section className="newsletter" id="support">
          <div><span className="eyebrow">TECH INSIDER</span><h2>Get updates on new arrivals</h2><p>Exclusive deals and technology news, straight to your inbox.</p></div>
          <form onSubmit={e => e.preventDefault()}><input type="email" placeholder="Enter your email address" /><button>Subscribe <ArrowRight size={16} /></button></form>
        </section>
      </main>

      <footer>
        <div className="footer-brand"><a className="brand" href="#"><span className="brand-mark"><span></span><span></span><span></span></span><span>TECH<span>-</span>NARA</span></a><p>Technology Made Accessible.</p></div>
        <div><strong>Shop</strong><a href="#">Smartphones</a><a href="#">Laptops</a><a href="#">Gaming</a></div>
        <div><strong>Customer Care</strong><a href="#">Help Center</a><a href="#">Shipping</a><a href="#">Returns</a></div>
        <div><strong>Company</strong><a href="#">About Us</a><a href="#">Contact</a><a href="#">Privacy</a></div>
      </footer>

      {cartOpen && <div className="overlay" onMouseDown={() => setCartOpen(false)}>
        <aside className="cart-drawer" onMouseDown={e => e.stopPropagation()}>
          <div className="drawer-head"><div><span>YOUR CART</span><h2>Shopping Cart</h2></div><button onClick={() => setCartOpen(false)}><X /></button></div>
          <div className="cart-items">
            {cart.length === 0 ? <div className="empty-cart"><ShoppingCart /><h3>Your cart is empty</h3><p>Explore our latest technology.</p></div> : cart.map(item => (
              <div className="cart-item" key={item.id}>
                <img src={item.product.imageUrl} alt="" />
                <div><strong>{item.product.name}</strong><span>{money(item.product.discountPrice ?? item.product.price)}</span><div className="quantity"><button onClick={() => updateCart(item.productId, item.quantity - 1)}><Minus /></button><span>{item.quantity}</span><button onClick={() => updateCart(item.productId, item.quantity + 1)}><Plus /></button></div></div>
                <button className="remove" onClick={() => removeCart(item.productId)}><Trash2 /></button>
              </div>
            ))}
          </div>
          {cart.length > 0 && <div className="drawer-footer"><div><span>Subtotal</span><strong>{money(cartTotal)}</strong></div><button onClick={() => { setCartOpen(false); setCheckoutOpen(true) }}>Proceed to Checkout <ArrowRight /></button></div>}
        </aside>
      </div>}

      {checkoutOpen && <CheckoutModal total={cartTotal} sessionId={sessionId} onClose={() => setCheckoutOpen(false)} onComplete={async (number) => { setCheckoutOpen(false); await loadCart(); setOrderComplete(number) }} />}
      {authOpen && account && <AuthModal account={account} onClose={() => setAuthOpen(false)} onSignOut={signOut} />}
      {orderComplete && <div className="overlay"><div className="success-modal"><div className="success-icon"><BadgeCheck /></div><span>ORDER CONFIRMED</span><h2>Thank you for your order!</h2><p>Your order <strong>{orderComplete}</strong> has been received.</p><button onClick={() => setOrderComplete('')}>Continue Shopping</button></div></div>}
    </div>
  )
}

function CustomerOrdersSection() {
  type OrderItem = { id: number; productName: string; imageUrl?: string; unitPrice: number; quantity: number }
  type OrderSummary = {
    id: number; orderNumber: string; createdAt: string; total: number;
    paymentMethod: string; paymentStatus: string; status: string; items: OrderItem[]
  }
  type OrderDetail = OrderSummary & {
    customerName: string; email: string; phone: string; address: string;
    subtotal: number; discount: number; deliveryCharge: number; tax: number; grandTotal: number;
    timeline: Array<{ status: string; note?: string; createdAtUtc: string }>
  }

  const [orders, setOrders] = useState<OrderSummary[]>([])
  const [order, setOrder] = useState<OrderDetail | null>(null)
  const [tracking, setTracking] = useState<{ orderNumber: string; status: string; createdAt: string; deliveryLocation: string; timeline: OrderDetail['timeline'] } | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [paymentStatus, setPaymentStatus] = useState('')
  const [sort, setSort] = useState('newest')
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)

  const pathParts = window.location.pathname.split('/').filter(Boolean)
  const detailId = pathParts.length >= 3 ? Number(pathParts[2]) : null
  const isTracking = pathParts[3] === 'tracking'

  useEffect(() => {
    setLoading(true)
    setError('')
    if (detailId) {
      const request = isTracking
        ? api.get(`/v1/account/orders/${detailId}/tracking`)
        : api.get<OrderDetail>(`/v1/account/orders/${detailId}`)
      request
        .then(response => {
          if (isTracking) setTracking(response.data)
          else setOrder(response.data)
        })
        .catch(() => setError('We could not load this order.'))
        .finally(() => setLoading(false))
      return
    }

    api.get<{ items: OrderSummary[]; total: number }>('/v1/account/orders', {
      params: { search: search || undefined, status: status || undefined, paymentStatus: paymentStatus || undefined, sort, page, pageSize: 10 }
    })
      .then(response => { setOrders(response.data.items); setTotal(response.data.total) })
      .catch(() => setError('Unable to load your orders.'))
      .finally(() => setLoading(false))
  }, [detailId, isTracking, search, status, paymentStatus, sort, page])

  const downloadInvoice = async (orderId: number) => {
    try {
      const response = await api.get(`/v1/account/orders/${orderId}/invoice`, { responseType: 'blob' })
      const url = URL.createObjectURL(response.data)
      const link = document.createElement('a')
      link.href = url
      link.download = `Tech-Nara-order-${orderId}-invoice.txt`
      link.click()
      URL.revokeObjectURL(url)
    } catch {
      setError('Unable to download the invoice.')
    }
  }

  const cancelOrder = async (orderId: number) => {
    if (!window.confirm('Cancel this order?')) return
    try {
      await api.post(`/v1/account/orders/${orderId}/cancel`)
      window.location.reload()
    } catch (requestError) {
      if (axios.isAxiosError<{ message?: string }>(requestError))
        setError(requestError.response?.data?.message ?? 'Unable to cancel this order.')
      else setError('Unable to cancel this order.')
    }
  }

  if (loading) return <div className="customer-skeleton-grid" aria-label="Loading orders"><div className="customer-skeleton" /><div className="customer-skeleton" /><div className="customer-skeleton" /></div>
  if (error) return <div className="customer-error" role="alert">{error}</div>

  if (detailId) {
    if (isTracking && tracking) return <section className="customer-order-detail">
      <div className="customer-panel-head"><div><span>ORDER TRACKING</span><h1>{tracking.orderNumber}</h1></div><button type="button" onClick={() => window.location.assign(`/account/orders/${detailId}`)}>Order details <ArrowRight size={15} /></button></div>
      <div className="tracking-current"><span>Current status</span><strong>{tracking.status}</strong><small>Placed {new Date(tracking.createdAt).toLocaleDateString('en-KE')}</small></div>
      <div className="customer-timeline">{tracking.timeline.map((step, index) => <div className={index === tracking.timeline.length - 1 ? 'active' : 'complete'} key={`${step.status}-${index}`}><span>{index + 1}</span><div><strong>{step.status}</strong>{step.note && <small>{step.note}</small>}<time>{new Date(step.createdAtUtc).toLocaleString('en-KE')}</time></div></div>)}</div>
      <div className="tracking-location"><Truck /><div><span>Delivery location</span><strong>{tracking.deliveryLocation}</strong></div></div>
    </section>

    if (order) return <section className="customer-order-detail">
      <div className="customer-panel-head"><div><span>ORDER DETAILS</span><h1>{order.orderNumber}</h1></div><div className="customer-detail-actions"><button type="button" onClick={() => window.location.assign(`/account/orders/${order.id}/tracking`)}>Track</button><button type="button" onClick={() => downloadInvoice(order.id)}>Invoice</button></div></div>
      <div className="customer-order-meta"><div><span>Order date</span><strong>{new Date(order.createdAt).toLocaleDateString('en-KE')}</strong></div><div><span>Order status</span><strong>{order.status}</strong></div><div><span>Payment</span><strong>{order.paymentStatus}</strong></div></div>
      <div className="customer-detail-grid">
        <div className="customer-detail-panel"><h2>Products</h2>{order.items.map(item => <div className="customer-order-item" key={item.id}>{item.imageUrl && <img src={item.imageUrl} alt="" />}<div><strong>{item.productName}</strong><small>Quantity: {item.quantity}</small></div><strong>{money(item.unitPrice * item.quantity)}</strong></div>)}</div>
        <div className="customer-detail-panel"><h2>Financial Summary</h2><dl><div><dt>Subtotal</dt><dd>{money(order.subtotal)}</dd></div><div><dt>Discount</dt><dd>{money(order.discount)}</dd></div><div><dt>Delivery</dt><dd>{money(order.deliveryCharge)}</dd></div><div><dt>Tax</dt><dd>{money(order.tax)}</dd></div><div className="grand-total"><dt>Grand total</dt><dd>{money(order.grandTotal)}</dd></div></dl></div>
      </div>
      <div className="customer-detail-grid">
        <div className="customer-detail-panel"><h2>Delivery Information</h2><p><strong>{order.customerName}</strong><br />{order.phone}<br />{order.address}</p></div>
        <div className="customer-detail-panel"><h2>Payment Information</h2><p><strong>{order.paymentMethod}</strong><br />Status: {order.paymentStatus}</p></div>
      </div>
      {order.status !== 'Delivered' && order.status !== 'Cancelled' && order.status !== 'Refunded' && <button className="customer-cancel-order" type="button" onClick={() => cancelOrder(order.id)}>Cancel order</button>}
    </section>
  }

  return <section className="customer-orders-page">
    <div className="customer-panel-head"><div><span>ORDER MANAGEMENT</span><h1>My Orders</h1></div></div>
    <div className="customer-order-filters">
      <label><Search size={16} /><input value={search} onChange={event => { setSearch(event.target.value); setPage(1) }} placeholder="Search order number" /></label>
      <select value={status} onChange={event => { setStatus(event.target.value); setPage(1) }}><option value="">All statuses</option>{['Pending','Awaiting Payment','Paid','Processing','Ready for Dispatch','Shipped','Delivered','Cancelled','Refunded'].map(value => <option key={value}>{value}</option>)}</select>
      <select value={paymentStatus} onChange={event => { setPaymentStatus(event.target.value); setPage(1) }}><option value="">All payments</option>{['Unpaid','Pending','Paid','Failed','Partially Refunded','Refunded'].map(value => <option key={value}>{value}</option>)}</select>
      <select value={sort} onChange={event => { setSort(event.target.value); setPage(1) }}><option value="newest">Newest</option><option value="oldest">Oldest</option></select>
    </div>
    {orders.length ? <>
      <div className="customer-orders-table customer-orders-full"><table><thead><tr><th>Order</th><th>Date</th><th>Products</th><th>Total</th><th>Payment</th><th>Status</th><th>Actions</th></tr></thead><tbody>{orders.map(order => <tr key={order.id}><td><strong>{order.orderNumber}</strong></td><td>{new Date(order.createdAt).toLocaleDateString('en-KE')}</td><td>{order.items.map(item => item.productName).join(', ') || 'No product details'}</td><td><strong>{money(order.total)}</strong></td><td><span className="customer-status">{order.paymentStatus}</span></td><td><span className="customer-status">{order.status}</span></td><td><div className="customer-row-actions"><button type="button" onClick={() => window.location.assign(`/account/orders/${order.id}`)} aria-label="View details"><Eye size={15} /></button><button type="button" onClick={() => window.location.assign(`/account/orders/${order.id}/tracking`)} aria-label="Track order"><Truck size={15} /></button><button type="button" onClick={() => downloadInvoice(order.id)} aria-label="Download invoice"><Package size={15} /></button></div></td></tr>)}</tbody></table></div>
      <div className="customer-pagination"><span>{total} orders</span><div><button type="button" disabled={page === 1} onClick={() => setPage(value => value - 1)}>Previous</button><strong>{page}</strong><button type="button" disabled={page * 10 >= total} onClick={() => setPage(value => value + 1)}>Next</button></div></div>
    </> : <div className="customer-empty"><Package /><h3>No matching orders</h3><p>Try changing your search or filters.</p></div>}
  </section>
}

function CustomerDashboard({ account, onSignOut }: {
  account: Account
  onSignOut: () => void
}) {
  type DashboardData = {
    name: string
    email: string
    accountStatus: string
    avatarInitials: string
    summary: {
      totalOrders: number
      pendingOrders: number
      completedOrders: number
      wishlistItems: number
      cartItems: number
      totalSpending: number
      unreadNotifications: number
    }
    recentOrders: Array<{
      id: number
      orderNumber: string
      createdAt: string
      total: number
      paymentStatus: string
      status: string
    }>
    recentPurchases: Array<{
      productName: string
      imageUrl: string | null
      unitPrice: number
      quantity: number
      orderNumber: string
      createdAt: string
    }>
  }

  const [dashboard, setDashboard] = useState<DashboardData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [mobileOpen, setMobileOpen] = useState(false)
  const [checkoutOpen, setCheckoutOpen] = useState(false)
  const [checkoutTotal, setCheckoutTotal] = useState(0)
  const [theme, setTheme] = useState<'light' | 'dark'>(() => (
    localStorage.getItem('technara-theme') === 'dark' ? 'dark' : 'light'
  ))

  useEffect(() => {
    api.get<DashboardData>('/v1/account/dashboard')
      .then(response => setDashboard(response.data))
      .catch(() => setError('Unable to load your dashboard. Please try again.'))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('technara-theme', theme)
  }, [theme])

  const navItems = [
    { label: 'Dashboard', path: '/account/dashboard', icon: <LayoutDashboard size={19} /> },
    { label: 'My Orders', path: '/account/orders', icon: <Package size={19} /> },
    { label: 'Shopping Cart', path: '/account/cart', icon: <ShoppingCart size={19} /> },
    { label: 'Wishlist', path: '/account/wishlist', icon: <Heart size={19} /> },
    { label: 'My Profile', path: '/account/profile', icon: <UserRound size={19} /> },
    { label: 'Addresses', path: '/account/addresses', icon: <Truck size={19} /> },
    { label: 'Payment Methods', path: '/account/payment-methods', icon: <ShieldCheck size={19} /> },
    { label: 'My Reviews', path: '/account/reviews', icon: <Star size={19} /> },
    { label: 'Notifications', path: '/account/notifications', icon: <Bell size={19} /> },
    { label: 'Customer Support', path: '/account/support', icon: <Headphones size={19} /> },
    { label: 'Account Security', path: '/account/security', icon: <ShieldCheck size={19} /> },
    { label: 'Settings', path: '/account/settings', icon: <Settings size={19} /> }
  ]

  const navigate = (path: string) => {
    setMobileOpen(false)
    window.location.assign(path)
  }

  const summary = dashboard?.summary
  const firstName = dashboard?.name?.split(' ')[0] ?? account.name.split(' ')[0]
  const currentPath = window.location.pathname
  const isDashboardPage = currentPath === '/account' || currentPath === '/account/dashboard'

  return <div className={`customer-route ${theme}`}>
    {mobileOpen && <button className="customer-drawer-backdrop" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />}
    <aside className={mobileOpen ? 'customer-sidebar open' : 'customer-sidebar'}>
      <a className="brand customer-brand" href="/" aria-label="Tech-Nara home">
        <span className="brand-mark"><span></span><span></span><span></span></span>
        <span>TECH<span>-</span>NARA</span>
      </a>
      <nav aria-label="Customer account navigation">
        {navItems.map(item => <button
          key={item.path}
          className={(item.path === '/account/dashboard' && isDashboardPage) ||
                     (item.path === '/account/orders' && currentPath.startsWith('/account/orders')) ||
                     (item.path !== '/account/dashboard' && item.path !== '/account/orders' && currentPath === item.path) ? 'active' : ''}
          type="button"
          onClick={() => navigate(item.path)}
        >
          {item.icon}<span>{item.label}</span>
        </button>)}
      </nav>
      <button className="customer-logout" type="button" onClick={onSignOut}><LogOut size={19} /><span>Logout</span></button>
    </aside>

    <div className="customer-workspace">
      <header className="customer-topbar">
        <button className="customer-menu-button" type="button" aria-label="Open navigation" aria-expanded={mobileOpen} onClick={() => setMobileOpen(true)}><Menu /></button>
        <div><strong>{currentPath.startsWith('/account/orders') ? 'My Orders' : currentPath.split('/').pop()?.replaceAll('-', ' ') ?? 'Dashboard'}</strong><span>{new Date().toLocaleDateString('en-KE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span></div>
        <div className="customer-top-actions">
          <label className="customer-search"><Search size={17} /><input aria-label="Search dashboard" placeholder="Search" /></label>
          <button className="customer-notification" type="button" aria-label={`${summary?.unreadNotifications ?? 0} unread notifications`} onClick={() => navigate('/account/notifications')}>
            <Bell size={19} />{(summary?.unreadNotifications ?? 0) > 0 && <span>{summary?.unreadNotifications}</span>}
          </button>
          <button className="customer-profile" type="button" onClick={() => navigate('/account/profile')}>
            <span>{dashboard?.avatarInitials || firstName.charAt(0).toUpperCase()}</span><div><strong>{account.name}</strong><small>{dashboard?.accountStatus ?? 'Active'} account</small></div>
          </button>
        </div>
      </header>

      <main className="customer-main">
        {currentPath.startsWith('/account/orders') ? <CustomerOrdersSection /> : !isDashboardPage
          ? <CustomerAccountSection
              path={currentPath}
              account={account}
              onCheckout={total => { setCheckoutTotal(total); setCheckoutOpen(true) }}
            />
          : loading ? <div className="customer-skeleton-grid" aria-label="Loading dashboard">
          {[1, 2, 3, 4].map(item => <div className="customer-skeleton" key={item} />)}
        </div> : error ? <div className="customer-error" role="alert">{error}<button type="button" onClick={() => window.location.reload()}>Retry</button></div> : <>
          <section className="customer-welcome">
            <div>
              <span>ACCOUNT OVERVIEW</span>
              <h1>Welcome back, {firstName}!</h1>
              <p>Your account is {dashboard?.accountStatus?.toLowerCase() ?? 'active'} and ready.</p>
            </div>
            <div className="customer-welcome-actions">
              <button type="button" onClick={() => navigate('/')}><ShoppingBag size={17} /> Browse Products</button>
              <button type="button" onClick={() => navigate('/account/orders')}>View Orders <ArrowRight size={17} /></button>
            </div>
          </section>

          <section className="customer-stat-grid" aria-label="Account summary">
            <article><span className="customer-stat-icon orange"><Package /></span><div><small>Total Orders</small><strong>{summary?.totalOrders ?? 0}</strong></div></article>
            <article><span className="customer-stat-icon blue"><ClipboardList /></span><div><small>Pending Orders</small><strong>{summary?.pendingOrders ?? 0}</strong></div></article>
            <article><span className="customer-stat-icon green"><BadgeCheck /></span><div><small>Completed</small><strong>{summary?.completedOrders ?? 0}</strong></div></article>
            <article><span className="customer-stat-icon purple"><Heart /></span><div><small>Wishlist Items</small><strong>{summary?.wishlistItems ?? 0}</strong></div></article>
            <article><span className="customer-stat-icon blue"><ShoppingCart /></span><div><small>Cart Items</small><strong>{summary?.cartItems ?? 0}</strong></div></article>
            <article><span className="customer-stat-icon ink"><CreditCard /></span><div><small>Total Spending</small><strong>{money(summary?.totalSpending ?? 0)}</strong></div></article>
            <article><span className="customer-stat-icon orange"><Bell /></span><div><small>Unread Notifications</small><strong>{summary?.unreadNotifications ?? 0}</strong></div></article>
          </section>

          {dashboard?.recentPurchases.length ? <section className="customer-orders-panel">
            <div className="customer-panel-head"><div><span>YOUR TECHNOLOGY</span><h2>Recent purchases</h2></div></div>
            <div className="recent-purchases">
              {dashboard.recentPurchases.map((purchase, index) => <article key={`${purchase.orderNumber}-${purchase.productName}-${index}`}>
                {purchase.imageUrl && <img src={purchase.imageUrl} alt="" />}
                <div><strong>{purchase.productName}</strong><small>{purchase.orderNumber} · {new Date(purchase.createdAt).toLocaleDateString('en-KE')}</small></div>
                <span>{purchase.quantity} × {money(purchase.unitPrice)}</span>
              </article>)}
            </div>
          </section> : null}

          <section className="customer-orders-panel">
            <div className="customer-panel-head"><div><span>RECENT ACTIVITY</span><h2>Recent Orders</h2></div><button type="button" onClick={() => navigate('/account/orders')}>View all <ArrowRight size={15} /></button></div>
            {dashboard?.recentOrders.length ? <div className="customer-orders-table">
              <table>
                <thead><tr><th>Order</th><th>Date</th><th>Total</th><th>Payment</th><th>Status</th><th>Action</th></tr></thead>
                <tbody>{dashboard.recentOrders.map(order => <tr key={order.id}>
                  <td><strong>{order.orderNumber}</strong></td>
                  <td>{new Date(order.createdAt).toLocaleDateString('en-KE')}</td>
                  <td><strong>{money(order.total)}</strong></td>
                  <td><span className={`customer-status ${order.paymentStatus.toLowerCase().replaceAll(' ', '-')}`}>{order.paymentStatus}</span></td>
                  <td><span className={`customer-status ${order.status.toLowerCase().replaceAll(' ', '-')}`}>{order.status}</span></td>
                  <td><button type="button" onClick={() => navigate(`/account/orders/${order.id}`)} aria-label={`View order ${order.orderNumber}`}><Eye size={16} /></button></td>
                </tr>)}</tbody>
              </table>
            </div> : <div className="customer-empty"><Package /><h3>No orders yet</h3><p>When you place an order, it will appear here.</p><button type="button" onClick={() => navigate('/')}>Start Shopping</button></div>}
          </section>

          <button className="theme-toggle" type="button" onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')} aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}>
            {theme === 'light' ? 'Dark mode' : 'Light mode'}
          </button>
        </>}
      </main>
    </div>
    {checkoutOpen && <CheckoutModal
      total={checkoutTotal}
      sessionId=""
      onClose={() => setCheckoutOpen(false)}
      onComplete={() => window.location.reload()}
    />}
  </div>
}

function CustomerAccountSection({ path, account, onCheckout }: {
  path: string
  account: Account
  onCheckout: (total: number) => void
}) {
  if (path === '/account/cart')
    return <CustomerCartSection onCheckout={onCheckout} />
  if (path === '/account/wishlist')
    return <CustomerWishlistSection />
  if (path === '/account/profile')
    return <CustomerProfileSection account={account} />
  if (path === '/account/notifications')
    return <CustomerNotificationsSection />

  const pageTitles: Record<string, string> = {
    '/account/addresses': 'Addresses',
    '/account/payment-methods': 'Payment Methods',
    '/account/reviews': 'My Reviews',
    '/account/support': 'Customer Support',
    '/account/security': 'Account Security',
    '/account/settings': 'Settings'
  }
  const title = pageTitles[path] ?? 'Your account'
  return <section className="customer-orders-page">
    <div className="customer-panel-head"><div><span>ACCOUNT</span><h1>{title}</h1></div></div>
    <div className="customer-empty"><Settings /><h3>{title} is not available yet</h3><p>This account feature has not been configured for your account.</p></div>
  </section>
}

function CustomerCartSection({ onCheckout }: { onCheckout: (total: number) => void }) {
  const [items, setItems] = useState<CartItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = async () => {
    try {
      const response = await api.get<CartItem[]>('/cart/mine')
      setItems(response.data)
    } catch {
      setError('Unable to load your saved cart.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void load() }, [])

  const updateQuantity = async (item: CartItem, quantity: number) => {
    try {
      await api.put(`/cart/mine/${item.productId}?quantity=${quantity}`)
      await load()
    } catch (requestError) {
      if (axios.isAxiosError<{ message?: string }>(requestError))
        setError(requestError.response?.data?.message ?? 'Unable to update this item.')
      else setError('Unable to update this item.')
    }
  }

  const saveForLater = async (item: CartItem) => {
    try {
      await api.post('/v1/account/wishlist', { productId: item.productId })
      await api.delete(`/cart/mine/${item.productId}`)
      await load()
    } catch {
      setError('Unable to save this product for later.')
    }
  }

  const total = items.reduce((sum, item) =>
    sum + (item.product.discountPrice ?? item.product.price) * item.quantity, 0)

  if (loading) return <div className="customer-skeleton-grid" aria-label="Loading cart"><div className="customer-skeleton" /></div>
  return <section className="customer-orders-page">
    <div className="customer-panel-head"><div><span>YOUR SAVED CART</span><h1>Shopping Cart</h1></div></div>
    {error && <div className="customer-error" role="alert">{error}</div>}
    {items.length ? <>
      <div className="customer-cart-list">{items.map(item => <article key={item.id}>
        <img src={item.product.imageUrl} alt={item.product.name} />
        <div><strong>{item.product.name}</strong><small>{money(item.product.discountPrice ?? item.product.price)} · {item.product.stockQuantity} available</small>
          <div className="customer-cart-actions">
            <button type="button" disabled={item.quantity <= 1} onClick={() => updateQuantity(item, item.quantity - 1)} aria-label={`Decrease ${item.product.name} quantity`}>−</button>
            <span>{item.quantity}</span>
            <button type="button" disabled={item.quantity >= item.product.stockQuantity} onClick={() => updateQuantity(item, item.quantity + 1)} aria-label={`Increase ${item.product.name} quantity`}>+</button>
            <button type="button" onClick={() => saveForLater(item)}>Save for later</button>
            <button type="button" onClick={() => updateQuantity(item, 0)}>Remove</button>
          </div>
        </div>
      </article>)}</div>
      <div className="customer-cart-total"><strong>Subtotal</strong><strong>{money(total)}</strong></div>
      <button className="login-submit customer-checkout" type="button" onClick={() => onCheckout(total)}>Continue to checkout <ArrowRight size={17} /></button>
    </> : <div className="customer-empty"><ShoppingCart /><h3>Your cart is empty</h3><p>Your saved cart will be here when you add products.</p><a href="/">Continue shopping</a></div>}
  </section>
}

function CustomerWishlistSection() {
  type WishlistEntry = {
    id: number
    productId: number
    product: Pick<Product, 'name' | 'imageUrl' | 'price' | 'discountPrice'> | null
  }
  const [items, setItems] = useState<WishlistEntry[]>([])
  const [error, setError] = useState('')
  useEffect(() => {
    api.get<WishlistEntry[]>('/v1/account/wishlist')
      .then(response => setItems(response.data))
      .catch(() => setError('Unable to load your wishlist.'))
  }, [])

  const remove = async (productId: number) => {
    try {
      await api.delete(`/v1/account/wishlist/${productId}`)
      setItems(current => current.filter(item => item.productId !== productId))
    } catch {
      setError('Unable to remove this product.')
    }
  }

  return <section className="customer-orders-page">
    <div className="customer-panel-head"><div><span>SAVED PRODUCTS</span><h1>Wishlist</h1></div></div>
    {error && <div className="customer-error" role="alert">{error}</div>}
    {items.length ? <div className="customer-cart-list">{items.map(item => item.product && <article key={item.id}>
      <img src={item.product.imageUrl} alt={item.product.name} />
      <div><strong>{item.product.name}</strong><small>{money(item.product.discountPrice ?? item.product.price)}</small>
        <div className="customer-cart-actions"><button type="button" onClick={() => remove(item.productId)}>Remove from wishlist</button></div>
      </div>
    </article>)}</div> : <div className="customer-empty"><Heart /><h3>Your wishlist is empty</h3><p>Products saved for later will appear here.</p><a href="/">Browse products</a></div>}
  </section>
}

function CustomerProfileSection({ account }: { account: Account }) {
  const { setAccount } = useAuth()
  const [name, setName] = useState(account.name)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    api.get<{ name: string }>('/v1/account/profile')
      .then(response => setName(response.data.name))
      .catch(() => setError('Unable to load your profile.'))
  }, [])

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    setStatus('')
    if (name.trim().length < 2) {
      setError('Name must contain at least 2 characters.')
      return
    }
    setSaving(true)
    try {
      await api.put('/v1/account/profile', { name: name.trim() })
      setAccount({ ...account, name: name.trim() })
      setStatus('Profile updated.')
    } catch (requestError) {
      if (axios.isAxiosError<{ message?: string }>(requestError))
        setError(requestError.response?.data?.message ?? 'Unable to update your profile.')
      else setError('Unable to update your profile.')
    } finally {
      setSaving(false)
    }
  }

  return <section className="customer-orders-page">
    <div className="customer-panel-head"><div><span>YOUR DETAILS</span><h1>My Profile</h1></div></div>
    <form className="customer-profile-form" onSubmit={submit}>
      <div className="customer-profile-avatar" aria-hidden="true">{account.name.trim().charAt(0).toUpperCase()}</div>
      <label>Full name<input value={name} onChange={event => setName(event.target.value)} maxLength={120} required /></label>
      <label>Email address<input value={account.email} readOnly /></label>
      <p>Account status: <strong>{account.isActive ? 'Active' : 'Inactive'}</strong></p>
      {error && <p className="auth-error" role="alert">{error}</p>}
      {status && <p className="login-notice" role="status">{status}</p>}
      <button className="login-submit" type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save changes'}</button>
    </form>
  </section>
}

function CustomerNotificationsSection() {
  type NotificationItem = { id: number; title: string; message: string; isRead: boolean; createdAtUtc: string }
  const [items, setItems] = useState<NotificationItem[]>([])
  const [error, setError] = useState('')
  useEffect(() => {
    api.get<NotificationItem[]>('/v1/account/notifications')
      .then(response => setItems(response.data))
      .catch(() => setError('Unable to load your notifications.'))
  }, [])

  const markRead = async (id: number) => {
    try {
      await api.patch(`/v1/account/notifications/${id}/read`)
      setItems(current => current.map(item => item.id === id ? { ...item, isRead: true } : item))
    } catch {
      setError('Unable to update this notification.')
    }
  }

  return <section className="customer-orders-page">
    <div className="customer-panel-head"><div><span>ACCOUNT UPDATES</span><h1>Notifications</h1></div></div>
    {error && <div className="customer-error" role="alert">{error}</div>}
    {items.length ? <div className="customer-notifications">{items.map(item => <article key={item.id} className={item.isRead ? '' : 'unread'}>
      <div><strong>{item.title}</strong><p>{item.message}</p><small>{new Date(item.createdAtUtc).toLocaleString('en-KE')}</small></div>
      {!item.isRead && <button type="button" onClick={() => markRead(item.id)}>Mark read</button>}
    </article>)}</div> : <div className="customer-empty"><Bell /><h3>No notifications</h3><p>You are up to date.</p></div>}
  </section>
}

type AdminDashboardData = {
  totalRevenue: number
  todayRevenue: number
  monthlyRevenue: number
  totalOrders: number
  pendingOrders: number
  completedOrders: number
  cancelledOrders: number
  totalCustomers: number
  newCustomers: number
  newCustomersThisWeek: number
  newCustomersThisMonth: number
  activeCustomers: number
  suspendedCustomers: number
  customersWithOrders: number
  returningCustomers: number
  totalProducts: number
  lowStockCount: number
  outOfStockCount: number
  paidOrderCount: number
  unpaidOrderCount: number
  dailyRevenue: { date: string; revenue: number }[]
  recentOrders: {
    id: number
    orderNumber: string
    customerName: string
    email: string
    total: number
    status: string
    paymentStatus: string
    createdAt: string
  }[]
  lowStockProducts: Pick<Product, 'id' | 'name' | 'imageUrl' | 'stockQuantity'>[]
}

function AdminDashboard({ account, onSignOut }: {
  account: Account
  onSignOut: () => void
}) {
  const [dashboard, setDashboard] = useState<AdminDashboardData | null>(null)
  const [error, setError] = useState('')
  const currentPath = window.location.pathname
  const customerMatch = currentPath.match(/^\/admin\/customers(?:\/(\d+))?\/?$/)
  const customerId = customerMatch?.[1] ? Number(customerMatch[1]) : undefined
  const showingCustomers = Boolean(customerMatch)
  const activeSection = showingCustomers ? 'Customers' : 'Overview'

  useEffect(() => {
    if (showingCustomers) return
    api.get<AdminDashboardData>('/admin/dashboard')
      .then(response => setDashboard(response.data))
      .catch(() => setError('Unable to load dashboard data. Please refresh or sign in again.'))
  }, [account, showingCustomers])

  const navItems = [
    ['Overview', LayoutDashboard, '/admin/dashboard'],
    ['Customers', Users, '/admin/customers']
  ] as const

  return <div className="admin-shell">
    <aside className="admin-sidebar">
      <a className="admin-brand" href="/" aria-label="Return to storefront"><span className="brand-mark"><span></span><span></span><span></span></span><strong>TECH-NARA</strong></a>
      <nav>
        {navItems.map(([label, Icon, href]) => <a key={label} className={activeSection === label ? 'active' : ''} href={href}>
          <Icon size={19} /><span>{label}</span>
        </a>)}
      </nav>
      <button className="admin-signout" onClick={onSignOut}><LogOut size={18} /> Sign out</button>
    </aside>

    <main className="admin-main">
      <header className="admin-topbar">
        <div><span>ADMINISTRATION</span><h1>{activeSection}</h1></div>
        <div className="admin-actions"><div className="admin-avatar">{account.name.charAt(0)}</div><div><strong>{account.name}</strong><small>Administrator</small></div></div>
      </header>

      {error && <div className="admin-error" role="alert">{error}</div>}

      {showingCustomers && <CustomerManagement customerId={customerId} />}
      {!showingCustomers && !dashboard && !error && <div className="dashboard-loading" role="status">Loading dashboard data...</div>}

      {!showingCustomers && dashboard && <>
        <section className="admin-stat-grid">
          <article><div className="stat-icon blue"><ShoppingBag /></div><span>Total revenue</span><strong>{money(dashboard.totalRevenue)}</strong><small>From paid orders</small></article>
          <article><div className="stat-icon orange"><ClipboardList /></div><span>Pending orders</span><strong>{dashboard.pendingOrders}</strong><small>Need attention</small></article>
          <article><div className="stat-icon green"><Package /></div><span>Products</span><strong>{dashboard.totalProducts}</strong><small>{dashboard.lowStockCount} low · {dashboard.outOfStockCount} out of stock</small></article>
          <article><div className="stat-icon purple"><Users /></div><span>Customers</span><strong>{dashboard.totalCustomers}</strong><small>{dashboard.newCustomers} added today</small></article>
        </section>
        <section className="admin-panel admin-customer-summary">
          <div className="admin-panel-head">
            <div><span>CUSTOMER ACCOUNTS</span><h2>Customer overview</h2></div>
            <a href="/admin/customers">Manage customers <ArrowRight size={15} /></a>
          </div>
          <div className="customer-summary-grid">
            <div><strong>{dashboard.activeCustomers}</strong><span>Active</span></div>
            <div><strong>{dashboard.suspendedCustomers}</strong><span>Suspended</span></div>
            <div><strong>{dashboard.customersWithOrders}</strong><span>With orders</span></div>
            <div><strong>{dashboard.returningCustomers}</strong><span>Returning</span></div>
            <div><strong>{dashboard.newCustomersThisWeek}</strong><span>New this week</span></div>
            <div><strong>{dashboard.newCustomersThisMonth}</strong><span>New this month</span></div>
          </div>
        </section>
        <section className="admin-stat-grid admin-stat-grid-secondary">
          <article><div className="stat-icon blue"><BarChart3 /></div><span>Today's revenue</span><strong>{money(dashboard.todayRevenue)}</strong><small>Paid orders today</small></article>
          <article><div className="stat-icon green"><BarChart3 /></div><span>This month's revenue</span><strong>{money(dashboard.monthlyRevenue)}</strong><small>Paid orders this month</small></article>
          <article><div className="stat-icon orange"><CreditCard /></div><span>Paid orders</span><strong>{dashboard.paidOrderCount}</strong><small>{dashboard.unpaidOrderCount} unpaid</small></article>
          <article><div className="stat-icon purple"><ClipboardList /></div><span>Order outcomes</span><strong>{dashboard.completedOrders} delivered</strong><small>{dashboard.cancelledOrders} cancelled · {dashboard.totalOrders} total</small></article>
        </section>
        <section className="admin-panel admin-chart-panel">
          <div className="admin-panel-head"><div><span>PAID ORDER REVENUE</span><h2>Daily revenue · last 7 days</h2></div></div>
          <div className="admin-chart">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dashboard.dailyRevenue} margin={{ top: 8, right: 12, left: 8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="date" tickFormatter={value => new Date(`${value}T00:00:00`).toLocaleDateString('en-KE', { day: 'numeric', month: 'short' })} />
                <YAxis tickFormatter={value => `${Math.round(Number(value) / 1000)}k`} />
                <Tooltip formatter={value => money(Number(value))} labelFormatter={value => new Date(`${value}T00:00:00`).toLocaleDateString('en-KE')} />
                <Bar dataKey="revenue" name="Revenue" fill="#ff6a32" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
        <section className="admin-content-grid">
          <article className="admin-panel admin-orders">
            <div className="admin-panel-head"><div><span>RECENT ACTIVITY</span><h2>Latest orders</h2></div></div>
            <div className="admin-table-wrap"><table><thead><tr><th>Order</th><th>Customer</th><th>Total</th><th>Status</th></tr></thead><tbody>
              {dashboard.recentOrders.map(order => <tr key={order.id}><td><strong>{order.orderNumber}</strong></td><td>{order.customerName}<small>{order.email}</small></td><td>{money(order.total)}</td><td><span className={`status ${order.status.toLowerCase()}`}>{order.status}</span></td></tr>)}
              {dashboard.recentOrders.length === 0 && <tr><td colSpan={4}>No orders yet.</td></tr>}
            </tbody></table></div>
          </article>
          <article className="admin-panel">
            <div className="admin-panel-head"><div><span>INVENTORY</span><h2>Stock alerts</h2></div></div>
            <div className="stock-list">{dashboard.lowStockProducts.map(product => <div key={product.id}><img src={product.imageUrl} alt="" /><div><strong>{product.name}</strong><small>{product.stockQuantity} units left</small></div><span>{product.stockQuantity <= 3 ? 'Critical' : 'Low'}</span></div>)}
              {dashboard.lowStockProducts.length === 0 && <p className="admin-empty">No low-stock products.</p>}
            </div>
          </article>
        </section>
      </>}
    </main>
  </div>
}

type AdminCustomer = {
  id: number
  name: string
  email: string
  phone: string | null
  profilePictureUrl: string | null
  createdAt: string
  lastLoginAtUtc: string | null
  emailVerified: boolean
  status: 'Active' | 'Inactive' | 'Suspended'
  orderCount: number
  totalSpending: number
}

type AdminCustomerDetails = Omit<AdminCustomer, 'orderCount' | 'totalSpending' | 'lastLoginAtUtc'> & {
  lastLoginAtUtc: string | null
  lastActivityAtUtc: string | null
  totalOrders: number
  pendingOrders: number
  completedOrders: number
  cancelledOrders: number
  totalSpending: number
  averageOrderValue: number
  wishlistItems: number
  reviewsTracked: boolean
  addressesTracked: boolean
}

type AdminCustomerOrder = {
  id: number
  orderNumber: string
  createdAt: string
  total: number
  status: string
  paymentStatus: string
  paymentMethod: string
}

type AdminCustomerActivity = {
  action: string
  actorRole: string
  details: string | null
  createdAtUtc: string
}

function CustomerManagement({ customerId }: { customerId?: number }) {
  const [customers, setCustomers] = useState<AdminCustomer[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [verification, setVerification] = useState('')
  const [orderFilter, setOrderFilter] = useState('')
  const [sort, setSort] = useState('newest')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [customer, setCustomer] = useState<AdminCustomerDetails | null>(null)
  const [orders, setOrders] = useState<AdminCustomerOrder[]>([])
  const [activity, setActivity] = useState<AdminCustomerActivity[]>([])
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const [showNotificationForm, setShowNotificationForm] = useState(false)
  const [notificationTitle, setNotificationTitle] = useState('')
  const [notificationMessage, setNotificationMessage] = useState('')
  const pageSize = 20

  useEffect(() => {
    if (customerId !== undefined) {
      let active = true
      setLoading(true)
      setError('')
      Promise.all([
        api.get<AdminCustomerDetails>(`/v1/admin/customers/${customerId}`),
        api.get<AdminCustomerOrder[]>(`/v1/admin/customers/${customerId}/orders`),
        api.get<AdminCustomerActivity[]>(`/v1/admin/customers/${customerId}/activity`)
      ]).then(([customerResponse, ordersResponse, activityResponse]) => {
        if (!active) return
        setCustomer(customerResponse.data)
        setName(customerResponse.data.name)
        setPhone(customerResponse.data.phone ?? '')
        setOrders(ordersResponse.data)
        setActivity(activityResponse.data)
      }).catch(() => {
        if (active) setError('Unable to load this customer profile.')
      }).finally(() => {
        if (active) setLoading(false)
      })
      return () => { active = false }
    }

    let active = true
    const loadCustomers = async () => {
      try {
        const response = await api.get<{
          items: AdminCustomer[]
          total: number
          page: number
          pageSize: number
        }>('/v1/admin/customers', {
          params: {
            search: search || undefined,
            status: status || undefined,
            verified: verification === '' ? undefined : verification === 'verified',
            hasOrders: orderFilter === '' ? undefined : orderFilter === 'with-orders',
            sort,
            page,
            pageSize
          }
        })
        if (!active) return
        setCustomers(response.data.items)
        setTotal(response.data.total)
        setError('')
      } catch {
        if (active) setError('Unable to load customers. Please try again.')
      } finally {
        if (active) setLoading(false)
      }
    }

    setLoading(true)
    const debounce = window.setTimeout(() => { void loadCustomers() }, 250)
    const refresh = window.setInterval(() => { void loadCustomers() }, 15000)
    return () => {
      active = false
      window.clearTimeout(debounce)
      window.clearInterval(refresh)
    }
  }, [customerId, search, status, verification, orderFilter, sort, page])

  const updateCustomer = async (action: 'save' | 'suspend' | 'activate' | 'deactivate') => {
    if (!customer) return
    setSaving(true)
    setError('')
    setNotice('')
    try {
      if (action === 'save') {
        await api.put(`/v1/admin/customers/${customer.id}`, { name, phone })
        setNotice('Customer profile updated.')
      } else {
        await api.put(`/v1/admin/customers/${customer.id}/${action}`)
        setNotice(`Customer account ${action === 'deactivate' ? 'deactivated' : `${action}d`}.`)
      }
      const response = await api.get<AdminCustomerDetails>(`/v1/admin/customers/${customer.id}`)
      setCustomer(response.data)
      setName(response.data.name)
      setPhone(response.data.phone ?? '')
    } catch {
      setError('Unable to update this customer. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  const sendNotification = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!customer) return
    setSaving(true)
    setError('')
    setNotice('')
    try {
      await api.post(`/v1/admin/customers/${customer.id}/notifications`, {
        title: notificationTitle,
        message: notificationMessage
      })
      setNotificationTitle('')
      setNotificationMessage('')
      setShowNotificationForm(false)
      setNotice('Notification sent to the customer.')
    } catch {
      setError('Unable to send the notification.')
    } finally {
      setSaving(false)
    }
  }

  if (customerId !== undefined) {
    if (loading) return <div className="dashboard-loading" role="status">Loading customer profile...</div>
    if (error && !customer) return <div className="admin-error" role="alert">{error}<p><a href="/admin/customers">Return to customers</a></p></div>
    if (!customer) return null
    return <section className="admin-customer-detail">
      <a className="admin-back-link" href="/admin/customers">← All customers</a>
      {error && <div className="admin-error" role="alert">{error}</div>}
      {notice && <div className="admin-notice" role="status">{notice}</div>}
      <div className="admin-panel customer-profile-panel">
        <div className="customer-profile-heading">
          {customer.profilePictureUrl
            ? <img src={customer.profilePictureUrl} alt="" />
            : <div className="customer-profile-avatar">{customer.name.charAt(0).toUpperCase()}</div>}
          <div><span>CUSTOMER #{customer.id}</span><h2>{customer.name}</h2><p>{customer.email}</p></div>
          <span className={`customer-status ${customer.status.toLowerCase()}`}>{customer.status}</span>
        </div>
        <div className="customer-profile-actions">
          <button type="button" onClick={() => setShowNotificationForm(value => !value)}>Send notification</button>
          {customer.status === 'Active'
            ? <button type="button" className="danger-action" disabled={saving} onClick={() => void updateCustomer('suspend')}>Suspend account</button>
            : <button type="button" disabled={saving} onClick={() => void updateCustomer('activate')}>Activate account</button>}
          {customer.status === 'Active' && <button type="button" className="secondary-action" disabled={saving} onClick={() => void updateCustomer('deactivate')}>Deactivate</button>}
        </div>
      </div>

      {showNotificationForm && <form className="admin-panel customer-notification-form" onSubmit={sendNotification}>
        <h3>Send customer notification</h3>
        <label>Title<input required maxLength={120} value={notificationTitle} onChange={event => setNotificationTitle(event.target.value)} /></label>
        <label>Message<textarea required maxLength={2000} rows={3} value={notificationMessage} onChange={event => setNotificationMessage(event.target.value)} /></label>
        <button type="submit" disabled={saving}>{saving ? 'Sending...' : 'Send notification'}</button>
      </form>}

      <div className="admin-stat-grid customer-detail-stats">
        <article><span>Total orders</span><strong>{customer.totalOrders}</strong></article>
        <article><span>Pending orders</span><strong>{customer.pendingOrders}</strong></article>
        <article><span>Completed orders</span><strong>{customer.completedOrders}</strong></article>
        <article><span>Cancelled orders</span><strong>{customer.cancelledOrders}</strong></article>
        <article><span>Confirmed spending</span><strong>{money(customer.totalSpending)}</strong></article>
        <article><span>Average paid order</span><strong>{money(customer.averageOrderValue)}</strong></article>
        <article><span>Wishlist items</span><strong>{customer.wishlistItems}</strong></article>
        <article><span>Email verified</span><strong>{customer.emailVerified ? 'Yes' : 'No'}</strong></article>
      </div>

      <div className="admin-content-grid customer-detail-grid">
        <section className="admin-panel">
          <div className="admin-panel-head"><div><span>PROFILE</span><h2>Personal information</h2></div></div>
          <form className="customer-edit-form" onSubmit={event => { event.preventDefault(); void updateCustomer('save') }}>
            <label>Full name<input required minLength={2} maxLength={120} value={name} onChange={event => setName(event.target.value)} /></label>
            <label>Email<input value={customer.email} readOnly /></label>
            <label>Phone<input type="tel" maxLength={32} value={phone} onChange={event => setPhone(event.target.value)} /></label>
            <label>Registered<input value={new Date(customer.createdAt).toLocaleString('en-KE')} readOnly /></label>
            <label>Last login<input value={customer.lastLoginAtUtc ? new Date(customer.lastLoginAtUtc).toLocaleString('en-KE') : 'Never'} readOnly /></label>
            <label>Last activity<input value={customer.lastActivityAtUtc ? new Date(customer.lastActivityAtUtc).toLocaleString('en-KE') : 'Not recorded'} readOnly /></label>
            <button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save profile'}</button>
          </form>
          <p className="admin-data-note">
            {customer.addressesTracked ? 'Saved addresses are available.' : 'Address management is not configured in this project.'}
            {' '}{customer.reviewsTracked ? 'Reviews are available.' : 'Customer reviews are not configured in this project.'}
          </p>
        </section>
        <section className="admin-panel">
          <div className="admin-panel-head"><div><span>ACCOUNT ACTIVITY</span><h2>Recent activity</h2></div></div>
          {activity.length ? <ol className="customer-activity-list">{activity.map((item, index) => <li key={`${item.action}-${item.createdAtUtc}-${index}`}>
            <strong>{item.action.replaceAll(/([a-z])([A-Z])/g, '$1 $2')}</strong>
            <span>{item.details}</span>
            <small>{new Date(item.createdAtUtc).toLocaleString('en-KE')} · {item.actorRole}</small>
          </li>)}</ol> : <p className="admin-empty">No activity recorded yet.</p>}
        </section>
      </div>

      <section className="admin-panel customer-orders-panel">
        <div className="admin-panel-head"><div><span>ORDER HISTORY</span><h2>Customer orders</h2></div></div>
        <div className="admin-table-wrap"><table><thead><tr><th>Order</th><th>Date</th><th>Total</th><th>Payment</th><th>Status</th></tr></thead><tbody>
          {orders.map(order => <tr key={order.id}><td><strong>{order.orderNumber}</strong></td><td>{new Date(order.createdAt).toLocaleDateString('en-KE')}</td><td>{money(order.total)}</td><td>{order.paymentStatus}</td><td>{order.status}</td></tr>)}
          {!orders.length && <tr><td colSpan={5}>No orders for this customer.</td></tr>}
        </tbody></table></div>
      </section>
    </section>
  }

  const pageCount = Math.max(1, Math.ceil(total / pageSize))
  const setCustomerStatus = async (item: AdminCustomer) => {
    try {
      await api.put(`/v1/admin/customers/${item.id}/${item.status === 'Active' ? 'suspend' : 'activate'}`)
      const response = await api.get<{ items: AdminCustomer[]; total: number }>('/v1/admin/customers', {
        params: {
          search: search || undefined,
          status: status || undefined,
          verified: verification === '' ? undefined : verification === 'verified',
          hasOrders: orderFilter === '' ? undefined : orderFilter === 'with-orders',
          sort,
          page,
          pageSize
        }
      })
      setCustomers(response.data.items)
      setTotal(response.data.total)
    } catch {
      setError('Unable to change this customer account status.')
    }
  }

  return <section className="admin-customer-list">
    <div className="customer-list-heading"><div><span>CUSTOMER ACCOUNTS</span><h2>Registered customers <small>{total}</small></h2></div>
      <span>Refreshes automatically</span></div>
    {error && <div className="admin-error" role="alert">{error}</div>}
    <div className="admin-panel customer-filters">
      <label className="customer-search"><Search size={18} /><input aria-label="Search customers" placeholder="Search name, email, phone or ID" value={search} onChange={event => { setPage(1); setSearch(event.target.value) }} /></label>
      <select aria-label="Filter by status" value={status} onChange={event => { setPage(1); setStatus(event.target.value) }}>
        <option value="">All customers</option><option value="recently-registered">Recently registered</option><option value="active">Active</option><option value="inactive">Inactive</option><option value="suspended">Suspended</option>
      </select>
      <select aria-label="Filter by verification" value={verification} onChange={event => { setPage(1); setVerification(event.target.value) }}>
        <option value="">All verification states</option><option value="verified">Verified</option><option value="unverified">Unverified</option>
      </select>
      <select aria-label="Filter by order history" value={orderFilter} onChange={event => { setPage(1); setOrderFilter(event.target.value) }}>
        <option value="">All order history</option><option value="with-orders">With orders</option><option value="without-orders">Without orders</option>
      </select>
      <select aria-label="Sort customers" value={sort} onChange={event => { setPage(1); setSort(event.target.value) }}>
        <option value="newest">Newest registered</option><option value="oldest">Oldest registered</option><option value="name-asc">Name A–Z</option><option value="name-desc">Name Z–A</option><option value="highest-spending">Highest spending</option><option value="most-orders">Most orders</option><option value="recent-login">Recently logged in</option>
      </select>
    </div>
    <div className="admin-panel customer-table-panel">
      {loading ? <div className="dashboard-loading" role="status">Loading customers...</div> : <div className="admin-table-wrap"><table><thead><tr>
        <th>Customer</th><th>Phone</th><th>Registered</th><th>Last login</th><th>Status</th><th>Orders</th><th>Total spending</th><th>Actions</th>
      </tr></thead><tbody>
        {customers.map(item => <tr key={item.id}>
          <td><a className="customer-table-name" href={`/admin/customers/${item.id}`}><strong>#{item.id} · {item.name}</strong><small>{item.email}</small></a></td>
          <td>{item.phone || '—'}</td>
          <td>{new Date(item.createdAt).toLocaleDateString('en-KE')}</td>
          <td>{item.lastLoginAtUtc ? new Date(item.lastLoginAtUtc).toLocaleDateString('en-KE') : 'Never'}</td>
          <td><span className={`customer-status ${item.status.toLowerCase()}`}>{item.status}</span></td>
          <td>{item.orderCount}</td><td>{money(item.totalSpending)}</td>
          <td><div className="customer-row-actions"><a href={`/admin/customers/${item.id}`}>View</a><button type="button" onClick={() => void setCustomerStatus(item)}>{item.status === 'Active' ? 'Suspend' : 'Activate'}</button></div></td>
        </tr>)}
        {!customers.length && <tr><td colSpan={8}>No customers match these filters.</td></tr>}
      </tbody></table></div>}
      <div className="customer-pagination"><span>Showing {total ? (page - 1) * pageSize + 1 : 0}–{Math.min(page * pageSize, total)} of {total}</span>
        <div><button type="button" disabled={page <= 1} onClick={() => setPage(current => current - 1)}>Previous</button><span>Page {page} of {pageCount}</span><button type="button" disabled={page >= pageCount} onClick={() => setPage(current => current + 1)}>Next</button></div>
      </div>
    </div>
  </section>
}

function LoginPage({ guestSessionId, account, authResolved, adminOnly = false }: {
  guestSessionId: string
  account: Account | null
  authResolved: boolean
  adminOnly?: boolean
}) {
  const { login, register, logout } = useAuth()
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>('login')
  const [showPassword, setShowPassword] = useState(false)
  const [rememberMe, setRememberMe] = useState(localStorage.getItem('technara-remember-me') === 'true')
  const [email, setEmail] = useState(() => localStorage.getItem('technara-remembered-email') ?? '')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (authResolved && account) {
      if (adminOnly) {
        if (account.role === 'Administrator') window.location.replace('/admin/dashboard')
        return
      }
      window.location.replace(account.role === 'Administrator' ? '/admin/dashboard' : '/account/dashboard')
    }
  }, [account, adminOnly, authResolved])

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    setNotice('')
    const form = new FormData(event.currentTarget)
    const formEmail = String(form.get('email') ?? '').trim()
    const formPassword = String(form.get('password') ?? '')
    const name = String(form.get('name') ?? '').trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formEmail) || formEmail.length > 254) {
      setError('Enter a valid email address.')
      return
    }
    if (mode === 'register' && name.length < 2) {
      setError('Enter your full name (at least 2 characters).')
      return
    }
    if (mode !== 'forgot' && (formPassword.length < 8 || formPassword.length > 128)) {
      setError('Password must be between 8 and 128 characters.')
      return
    }
    setLoading(true)
    try {
      if (mode === 'forgot') {
        const response = await api.post('/auth/forgot-password', { email: formEmail })
        setNotice(response.data.message)
      } else {
        let user: Account
        if (mode === 'register') {
          user = await register(
            String(form.get('name') ?? ''),
            formEmail,
            formPassword,
            guestSessionId,
            String(form.get('phone') ?? '').trim() || undefined
          )
        } else {
          user = await login(
            formEmail,
            formPassword,
            rememberMe,
            guestSessionId
          )
        }

        if (adminOnly && user.role !== 'Administrator') {
          await logout()
          setError('This account does not have administrator access.')
          return
        }

        if (rememberMe && mode === 'login') {
          localStorage.setItem('technara-remember-me', 'true')
          localStorage.setItem('technara-remembered-email', formEmail)
        } else {
          localStorage.removeItem('technara-remember-me')
          localStorage.removeItem('technara-remembered-email')
        }
        window.location.assign(adminOnly || user.role === 'Administrator' ? '/admin/dashboard' : '/account/dashboard')
      }
    } catch (requestError) {
      if (axios.isAxiosError<{ message?: string }>(requestError)) {
        const status = requestError.response?.status
        setError(status === 401
          ? 'Email or password is incorrect.'
          : requestError.response?.data?.message ?? 'Unable to complete your request. Please try again.')
      } else {
        throw requestError
      }
    } finally {
      setLoading(false)
    }
  }

  const heading = mode === 'login' ? (adminOnly ? 'Administrator sign in' : 'Welcome back') : mode === 'register' ? 'Create your account' : 'Reset your password'
  return <main className="login-page">
    <a className="brand login-brand" href="/" aria-label="Tech-Nara home">
      <span className="brand-mark"><span></span><span></span><span></span></span>
      <span>TECH<span>-</span>NARA</span>
    </a>
    <section className="login-card" aria-labelledby="login-title">
      <div className="login-card-heading">
        <span>{adminOnly && mode === 'login' ? 'SECURE ADMINISTRATION' : mode === 'login' ? 'YOUR ACCOUNT, YOUR TECH' : mode === 'register' ? 'JOIN TECH-NARA' : 'ACCOUNT RECOVERY'}</span>
        <h1 id="login-title">{heading}</h1>
        <p>{mode === 'login' ? adminOnly ? 'Sign in with an authorized administrator account.' : 'Sign in to continue to your personalized account.' : mode === 'register' ? 'Create an account to save your cart and track orders.' : 'Enter your email and we will send reset instructions if an account matches.'}</p>
      </div>
      <form onSubmit={submit} noValidate>
        {mode === 'register' && <label>Full name
          <input name="name" type="text" required minLength={2} maxLength={120} autoComplete="name" placeholder="Your full name" />
        </label>}
        {mode === 'register' && <label>Phone number <span className="optional-label">(optional)</span>
          <input name="phone" type="tel" maxLength={32} autoComplete="tel" placeholder="+254 700 000 000" />
        </label>}
        <label>Email address
          <input
            name="email"
            type="email"
            required
            maxLength={254}
            autoComplete="email"
            value={email}
            onChange={event => setEmail(event.target.value)}
            placeholder="you@example.com"
          />
        </label>
        {mode !== 'forgot' && <label>Password
          <span className="login-password-field">
            <input name="password" type={showPassword ? 'text' : 'password'} required minLength={8} maxLength={128} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} placeholder="At least 8 characters" />
            <button type="button" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'}>
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </span>
        </label>}
        {mode === 'login' && <div className="login-options">
          <label className="remember-option"><input type="checkbox" checked={rememberMe} onChange={event => setRememberMe(event.target.checked)} /> Remember me</label>
          <button type="button" onClick={() => { setMode('forgot'); setError(''); setNotice('') }}>Forgot password?</button>
        </div>}
        {error && <p className="auth-error" role="alert">{error}</p>}
        {notice && <p className="login-notice" role="status">{notice}</p>}
        <button className="login-submit" type="submit" disabled={loading}>
          {loading ? 'Please wait...' : mode === 'login' ? 'Sign in' : mode === 'register' ? 'Create account' : 'Send reset link'}
          {!loading && <ArrowRight size={18} />}
        </button>
      </form>
      <div className="login-footer">
        {mode === 'forgot' ? <button type="button" onClick={() => { setMode('login'); setError(''); setNotice('') }}>Back to sign in</button> : adminOnly ? null : <>
          <span>{mode === 'login' ? "Don't have an account?" : 'Already have an account?'}</span>
          <button type="button" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); setNotice('') }}>
            {mode === 'login' ? 'Create account' : 'Sign in'}
          </button>
        </>}
      </div>
      <a className="login-back-link" href={adminOnly ? '/login' : '/'}>{adminOnly ? 'Customer sign in' : 'Continue shopping'}</a>
    </section>
    <p className="login-security-note"><ShieldCheck size={15} /> Your account is protected with secure sign-in.</p>
  </main>
}

function ResetPasswordPage() {
  const params = new URLSearchParams(window.location.search)
  const [email] = useState(() => params.get('email') ?? '')
  const [token] = useState(() => params.get('token') ?? '')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)
  const [loading, setLoading] = useState(false)
  const [showPassword, setShowPassword] = useState(false)

  useEffect(() => {
    window.history.replaceState({}, '', '/reset-password')
  }, [])

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    setLoading(true)
    const password = new FormData(event.currentTarget).get('password')
    try {
      await api.post('/auth/reset-password', { email, token, newPassword: password })
      setSuccess(true)
    } catch (requestError) {
      if (axios.isAxiosError<{ message?: string }>(requestError)) {
        setError(requestError.response?.data?.message ?? 'Unable to reset your password. Request a new reset link.')
      } else {
        throw requestError
      }
    } finally {
      setLoading(false)
    }
  }

  return <main className="login-page">
    <a className="brand login-brand" href="/" aria-label="Tech-Nara home">
      <span className="brand-mark"><span></span><span></span><span></span></span><span>TECH<span>-</span>NARA</span>
    </a>
    <section className="login-card">
      <div className="login-card-heading"><span>ACCOUNT RECOVERY</span><h1>Choose a new password</h1><p>Reset your Tech-Nara account password.</p></div>
      {success ? <div className="login-success" role="status">
        <BadgeCheck size={28} /><p>Your password has been updated. Sign in with your new password.</p>
        <a className="login-submit" href="/login">Return to sign in <ArrowRight size={18} /></a>
      </div> : !email || !token ? <p className="auth-error" role="alert">This reset link is incomplete. Request a new password reset link.</p> : <form onSubmit={submit}>
        <label>New password
          <span className="login-password-field">
            <input name="password" type={showPassword ? 'text' : 'password'} required minLength={8} maxLength={128} autoComplete="new-password" />
            <button type="button" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button>
          </span>
        </label>
        {error && <p className="auth-error" role="alert">{error}</p>}
        <button className="login-submit" type="submit" disabled={loading}>{loading ? 'Updating...' : 'Update password'} <ArrowRight size={18} /></button>
      </form>}
    </section>
  </main>
}

function AuthModal({ account, onClose, onSignOut }: {
  account: Account
  onClose: () => void
  onSignOut: () => void
}) {
  return <div className="overlay" onMouseDown={onClose}>
    <div className="auth-modal" role="dialog" aria-modal="true" aria-labelledby="auth-title" onMouseDown={event => event.stopPropagation()}>
      <div className="drawer-head">
        <div><span>YOUR ACCOUNT</span><h2 id="auth-title">{account.name}</h2></div>
        <button type="button" onClick={onClose} aria-label="Close"><X /></button>
      </div>
      <div className="account-details">
        <p>{account.email}</p>
        <button type="button" onClick={() => window.location.assign(account.role === 'Administrator' ? '/admin/dashboard' : '/account/dashboard')}>
          <LayoutDashboard size={17} /> Open dashboard
        </button>
        <button type="button" onClick={onSignOut}><LogOut size={17} /> Sign out</button>
      </div>
    </div>
  </div>
}

function CheckoutModal({ total, sessionId, onClose, onComplete }: { total: number; sessionId: string; onClose: () => void; onComplete: (number: string) => void }) {
  const [loading, setLoading] = useState(false)
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setLoading(true)
    const form = new FormData(event.currentTarget)
    try {
      const response = await api.post('/orders', {
        sessionId,
        customerName: form.get('name'),
        email: form.get('email'),
        phone: form.get('phone'),
        address: form.get('address'),
        paymentMethod: form.get('payment')
      })
      onComplete(response.data.orderNumber)
    } finally {
      setLoading(false)
    }
  }
  return <div className="overlay" onMouseDown={onClose}><form className="checkout-modal" onSubmit={submit} onMouseDown={e => e.stopPropagation()}>
    <div className="drawer-head"><div><span>SECURE CHECKOUT</span><h2>Delivery Details</h2></div><button type="button" onClick={onClose}><X /></button></div>
    <label>Full name<input name="name" required placeholder="John Kamau" /></label>
    <div className="form-grid"><label>Email address<input name="email" type="email" required placeholder="john@example.com" /></label><label>Phone number<input name="phone" required placeholder="+254 7XX XXX XXX" /></label></div>
    <label>Delivery address<textarea name="address" required placeholder="Building, street and area" /></label>
    <label>Payment method<select name="payment"><option>M-Pesa</option><option>Card</option><option>Cash on Delivery</option></select></label>
    <div className="checkout-total"><span>Total</span><strong>{money(total)}</strong></div>
    <button className="place-order" disabled={loading}>{loading ? 'Processing...' : 'Place Order'} <ArrowRight /></button>
  </form></div>
}

export default App
