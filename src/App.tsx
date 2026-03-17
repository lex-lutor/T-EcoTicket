/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { 
  collection, 
  onSnapshot, 
  query, 
  orderBy, 
  addDoc, 
  doc, 
  getDoc,
  setDoc,
  getDocFromServer
} from 'firebase/firestore';
import { 
  signInWithPopup, 
  GoogleAuthProvider, 
  onAuthStateChanged, 
  signOut,
  User as FirebaseUser
} from 'firebase/auth';
import { db, auth, handleFirestoreError, OperationType } from './firebase';
import { 
  Ticket, 
  Calendar, 
  MapPin, 
  Search, 
  User as UserIcon, 
  LogOut, 
  ChevronRight, 
  Plus,
  ShoppingBag,
  History,
  X,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { format } from 'date-fns';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

// --- Utilities ---
function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// --- Types ---
interface TicketType {
  name: string;
  price: number;
  capacity: number;
  sold: number;
}

interface Event {
  id: string;
  title: string;
  description: string;
  date: string;
  location: string;
  imageUrl: string;
  category: string;
  ticketTypes: TicketType[];
}

interface Order {
  id: string;
  userId: string;
  eventId: string;
  eventTitle: string;
  tickets: { type: string; quantity: number; price: number }[];
  totalAmount: number;
  createdAt: string;
}

interface UserProfile {
  uid: string;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
  role: 'user' | 'admin';
}

// --- Components ---

const ErrorBoundary = ({ error, reset }: { error: string; reset: () => void }) => {
  let displayError = error;
  try {
    const parsed = JSON.parse(error);
    displayError = parsed.error || error;
  } catch (e) {
    // Not JSON
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl p-8 max-w-md w-full shadow-2xl border border-red-100">
        <div className="flex flex-col items-center text-center">
          <div className="w-16 h-16 bg-red-50 rounded-full flex items-center justify-center mb-4">
            <AlertCircle className="w-8 h-8 text-red-500" />
          </div>
          <h2 className="text-2xl font-bold text-gray-900 mb-2">Algo salió mal</h2>
          <p className="text-gray-600 mb-6">{displayError}</p>
          <button
            onClick={reset}
            className="w-full py-3 bg-black text-white rounded-xl font-semibold hover:bg-gray-800 transition-colors"
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
};

export default function App() {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [events, setEvents] = useState<Event[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<Event | null>(null);
  const [view, setView] = useState<'home' | 'my-tickets' | 'admin'>('home');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');

  // --- Auth ---
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        try {
          const userDoc = await getDoc(doc(db, 'users', firebaseUser.uid));
          const isAdminEmail = firebaseUser.email === 'trinidaddalkin@gmail.com';
          
          if (userDoc.exists()) {
            const existingProfile = userDoc.data() as UserProfile;
            // Force admin role if email matches but role is not admin
            if (isAdminEmail && existingProfile.role !== 'admin') {
              const updatedProfile = { ...existingProfile, role: 'admin' as const };
              await setDoc(doc(db, 'users', firebaseUser.uid), updatedProfile);
              setProfile(updatedProfile);
            } else {
              setProfile(existingProfile);
            }
          } else {
            const newProfile: UserProfile = {
              uid: firebaseUser.uid,
              displayName: firebaseUser.displayName,
              email: firebaseUser.email,
              photoURL: firebaseUser.photoURL,
              role: isAdminEmail ? 'admin' : 'user'
            };
            await setDoc(doc(db, 'users', firebaseUser.uid), newProfile);
            setProfile(newProfile);
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `users/${firebaseUser.uid}`);
        }
      } else {
        setProfile(null);
      }
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  // --- Data Fetching ---
  useEffect(() => {
    const q = query(collection(db, 'events'), orderBy('date', 'asc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const eventList = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Event));
      setEvents(eventList);
    }, (err) => {
      handleFirestoreError(err, OperationType.LIST, 'events');
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!user) {
      setOrders([]);
      return;
    }
    const q = query(collection(db, 'orders'), orderBy('createdAt', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const orderList = snapshot.docs
        .map(doc => ({ id: doc.id, ...doc.data() } as Order))
        .filter(order => order.userId === user.uid);
      setOrders(orderList);
    }, (err) => {
      handleFirestoreError(err, OperationType.LIST, 'orders');
    });
    return unsubscribe;
  }, [user]);

  // --- Connection Test ---
  useEffect(() => {
    async function testConnection() {
      try {
        await getDocFromServer(doc(db, 'test', 'connection'));
      } catch (err) {
        if (err instanceof Error && err.message.includes('the client is offline')) {
          setError("Error de conexión con Firebase. Por favor verifica la configuración.");
        }
      }
    }
    testConnection();
  }, []);

  const handleLogin = async () => {
    const provider = new GoogleAuthProvider();
    try {
      await signInWithPopup(auth, provider);
    } catch (err) {
      console.error(err);
    }
  };

  const handleLogout = () => signOut(auth);

  const filteredEvents = events.filter(e => {
    const matchesSearch = e.title.toLowerCase().includes(searchQuery.toLowerCase()) || 
                         e.location.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesCategory = categoryFilter === 'All' || e.category === categoryFilter;
    return matchesSearch && matchesCategory;
  });

  const categories = ['All', 'Concerts', 'Theatre', 'Sports', 'Family', 'Other'];

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="w-12 h-12 border-4 border-black border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-gray-900 font-sans">
      {error && <ErrorBoundary error={error} reset={() => setError(null)} />}

      {/* Navigation */}
      <nav className="sticky top-0 z-40 bg-white/80 backdrop-blur-md border-b border-gray-100 px-4 py-3">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div 
            className="flex items-center gap-2 cursor-pointer" 
            onClick={() => { setView('home'); setSelectedEvent(null); }}
          >
            <div className="w-10 h-10 bg-black rounded-xl flex items-center justify-center">
              <Ticket className="text-white w-6 h-6" />
            </div>
            <span className="text-xl font-black tracking-tighter">UEPA CLONE</span>
          </div>

          <div className="hidden md:flex items-center gap-8 text-sm font-medium">
            {categories.map(cat => (
              <button 
                key={cat}
                onClick={() => { setCategoryFilter(cat); setView('home'); }}
                className={cn(
                  "hover:text-black transition-colors",
                  categoryFilter === cat ? "text-black underline underline-offset-8" : "text-gray-500"
                )}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-4">
            {user ? (
              <div className="flex items-center gap-3">
                <button 
                  onClick={() => setView('my-tickets')}
                  className="p-2 hover:bg-gray-100 rounded-full transition-colors relative"
                >
                  <ShoppingBag className="w-5 h-5" />
                  {orders.length > 0 && (
                    <span className="absolute top-0 right-0 w-4 h-4 bg-red-500 text-white text-[10px] flex items-center justify-center rounded-full">
                      {orders.length}
                    </span>
                  )}
                </button>
                <div className="group relative">
                  <img 
                    src={user.photoURL || ''} 
                    alt={user.displayName || ''} 
                    className="w-9 h-9 rounded-full border border-gray-200 cursor-pointer"
                  />
                  <div className="absolute right-0 top-full mt-2 w-48 bg-white rounded-xl shadow-xl border border-gray-100 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all p-2">
                    <div className="px-3 py-2 border-b border-gray-50 mb-1">
                      <p className="text-xs font-bold truncate">{user.displayName}</p>
                      <p className="text-[10px] text-gray-500 truncate">{user.email}</p>
                    </div>
                    {profile?.role === 'admin' && (
                      <button 
                        onClick={() => setView('admin')}
                        className="w-full text-left px-3 py-2 text-xs hover:bg-gray-50 rounded-lg flex items-center gap-2"
                      >
                        <Plus className="w-4 h-4" /> Panel Admin
                      </button>
                    )}
                    <button 
                      onClick={() => setView('my-tickets')}
                      className="w-full text-left px-3 py-2 text-xs hover:bg-gray-50 rounded-lg flex items-center gap-2"
                    >
                      <History className="w-4 h-4" /> Mis Tickets
                    </button>
                    <button 
                      onClick={handleLogout}
                      className="w-full text-left px-3 py-2 text-xs hover:bg-red-50 text-red-600 rounded-lg flex items-center gap-2"
                    >
                      <LogOut className="w-4 h-4" /> Cerrar Sesión
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <button 
                onClick={handleLogin}
                className="bg-black text-white px-5 py-2 rounded-full text-sm font-bold hover:bg-gray-800 transition-all flex items-center gap-2"
              >
                <UserIcon className="w-4 h-4" /> Ingresar
              </button>
            )}
          </div>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto px-4 py-8">
        <AnimatePresence mode="wait">
          {view === 'home' && (
            <motion.div 
              key="home"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
            >
              {/* Hero / Search */}
              <div className="mb-12">
                <h1 className="text-4xl md:text-6xl font-black tracking-tight mb-6">
                  Descubre los mejores <br />
                  <span className="text-gray-400">eventos en vivo.</span>
                </h1>
                <div className="relative max-w-2xl">
                  <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400 w-5 h-5" />
                  <input 
                    type="text"
                    placeholder="Busca por artista, evento o lugar..."
                    className="w-full pl-12 pr-4 py-4 bg-white border border-gray-200 rounded-2xl shadow-sm focus:outline-none focus:ring-2 focus:ring-black/5 transition-all"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </div>
              </div>

              {/* Event Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                {filteredEvents.map(event => (
                  <div key={event.id}>
                    <EventCard 
                      event={event} 
                      onClick={() => setSelectedEvent(event)} 
                    />
                  </div>
                ))}
                {filteredEvents.length === 0 && (
                  <div className="col-span-full py-20 text-center">
                    <div className="bg-gray-100 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4">
                      <Search className="text-gray-400 w-8 h-8" />
                    </div>
                    <p className="text-gray-500 font-medium">No encontramos eventos que coincidan con tu búsqueda.</p>
                  </div>
                )}
              </div>
            </motion.div>
          )}

          {view === 'my-tickets' && (
            <motion.div 
              key="tickets"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="max-w-3xl mx-auto"
            >
              <div className="flex items-center justify-between mb-8">
                <h2 className="text-3xl font-black">Mis Tickets</h2>
                <button onClick={() => setView('home')} className="text-sm font-bold text-gray-500 hover:text-black">Volver</button>
              </div>
              <div className="space-y-4">
                {orders.map(order => (
                  <div key={order.id} className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                      <h3 className="font-bold text-lg">{order.eventTitle}</h3>
                      <p className="text-xs text-gray-500 mb-2">{format(new Date(order.createdAt), 'PPP p')}</p>
                      <div className="flex flex-wrap gap-2">
                        {order.tickets.map((t, i) => (
                          <span key={i} className="px-2 py-1 bg-gray-100 rounded text-[10px] font-bold uppercase">
                            {t.quantity}x {t.type}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-xl font-black">${order.totalAmount.toFixed(2)}</p>
                      <p className="text-[10px] text-emerald-600 font-bold uppercase flex items-center justify-end gap-1">
                        <CheckCircle2 className="w-3 h-3" /> Confirmado
                      </p>
                    </div>
                  </div>
                ))}
                {orders.length === 0 && (
                  <div className="text-center py-20 bg-white rounded-3xl border border-dashed border-gray-200">
                    <p className="text-gray-400">Aún no tienes tickets comprados.</p>
                  </div>
                )}
              </div>
            </motion.div>
          )}

          {view === 'admin' && profile?.role === 'admin' && (
            <AdminPanel onClose={() => setView('home')} />
          )}
        </AnimatePresence>
      </main>

      {/* Event Details Modal */}
      <AnimatePresence>
        {selectedEvent && (
          <EventDetails 
            event={selectedEvent} 
            onClose={() => setSelectedEvent(null)} 
            user={user}
            onPurchase={() => {
              setSelectedEvent(null);
              setView('my-tickets');
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

interface EventCardProps {
  event: Event;
  onClick: () => void;
}

function EventCard({ event, onClick }: EventCardProps) {
  return (
    <motion.div 
      whileHover={{ y: -5 }}
      onClick={onClick}
      className="bg-white rounded-3xl overflow-hidden border border-gray-100 shadow-sm hover:shadow-xl transition-all cursor-pointer group"
    >
      <div className="aspect-[4/5] relative overflow-hidden">
        <img 
          src={event.imageUrl} 
          alt={event.title} 
          className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500"
          referrerPolicy="no-referrer"
        />
        <div className="absolute top-4 left-4">
          <span className="px-3 py-1 bg-white/90 backdrop-blur-sm rounded-full text-[10px] font-bold uppercase tracking-wider">
            {event.category}
          </span>
        </div>
      </div>
      <div className="p-5">
        <div className="flex items-center gap-2 text-gray-400 text-[10px] font-bold uppercase tracking-widest mb-2">
          <Calendar className="w-3 h-3" />
          {format(new Date(event.date), 'MMM d, yyyy')}
        </div>
        <h3 className="font-bold text-lg leading-tight mb-3 group-hover:text-gray-600 transition-colors">{event.title}</h3>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1 text-gray-500 text-xs">
            <MapPin className="w-3 h-3" />
            <span className="truncate max-w-[120px]">{event.location}</span>
          </div>
          <div className="text-right">
            <p className="text-[10px] text-gray-400 font-bold uppercase">Desde</p>
            <p className="font-black text-lg">${Math.min(...event.ticketTypes.map(t => t.price))}</p>
          </div>
        </div>
      </div>
    </motion.div>
  );
}

function EventDetails({ event, onClose, user, onPurchase }: { event: Event; onClose: () => void; user: FirebaseUser | null; onPurchase: () => void }) {
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [buying, setBuying] = useState(false);

  const total = event.ticketTypes.reduce((acc, t) => acc + (quantities[t.name] || 0) * t.price, 0);
  const hasSelection = total > 0;

  const handlePurchase = async () => {
    if (!user) {
      const provider = new GoogleAuthProvider();
      await signInWithPopup(auth, provider);
      return;
    }

    setBuying(true);
    try {
      const orderData = {
        userId: user.uid,
        eventId: event.id,
        eventTitle: event.title,
        tickets: event.ticketTypes
          .filter(t => quantities[t.name] > 0)
          .map(t => ({ type: t.name, quantity: quantities[t.name], price: t.price })),
        totalAmount: total,
        createdAt: new Date().toISOString()
      };
      await addDoc(collection(db, 'orders'), orderData);
      onPurchase();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'orders');
    } finally {
      setBuying(false);
    }
  };

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/60 backdrop-blur-sm p-0 md:p-4"
    >
      <motion.div 
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        className="bg-white w-full max-w-4xl h-[90vh] md:h-auto md:max-h-[90vh] rounded-t-[2rem] md:rounded-[2rem] overflow-hidden flex flex-col md:flex-row shadow-2xl"
      >
        <div className="w-full md:w-1/2 h-64 md:h-auto relative">
          <img src={event.imageUrl} alt={event.title} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
          <button 
            onClick={onClose}
            className="absolute top-6 left-6 w-10 h-10 bg-white/20 backdrop-blur-md rounded-full flex items-center justify-center text-white hover:bg-white/40 transition-all md:hidden"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="flex-1 p-8 overflow-y-auto">
          <div className="hidden md:flex justify-end mb-4">
            <button onClick={onClose} className="p-2 hover:bg-gray-100 rounded-full transition-colors">
              <X className="w-6 h-6" />
            </button>
          </div>

          <div className="mb-8">
            <span className="px-3 py-1 bg-gray-100 rounded-full text-[10px] font-bold uppercase tracking-widest mb-4 inline-block">
              {event.category}
            </span>
            <h2 className="text-4xl font-black tracking-tight mb-4">{event.title}</h2>
            
            <div className="flex flex-wrap gap-6 text-sm text-gray-500 font-medium">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-black" />
                {format(new Date(event.date), 'PPPP p')}
              </div>
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-black" />
                {event.location}
              </div>
            </div>
          </div>

          <p className="text-gray-600 leading-relaxed mb-8">{event.description}</p>

          <div className="space-y-4 mb-8">
            <h3 className="font-bold text-lg">Selecciona tus boletos</h3>
            {event.ticketTypes.map(type => (
              <div key={type.name} className="flex items-center justify-between p-4 bg-gray-50 rounded-2xl border border-gray-100">
                <div>
                  <p className="font-bold">{type.name}</p>
                  <p className="text-xl font-black">${type.price}</p>
                </div>
                <div className="flex items-center gap-4">
                  <button 
                    onClick={() => setQuantities(prev => ({ ...prev, [type.name]: Math.max(0, (prev[type.name] || 0) - 1) }))}
                    className="w-8 h-8 rounded-full border border-gray-200 flex items-center justify-center hover:bg-white transition-colors"
                  >
                    -
                  </button>
                  <span className="font-bold w-4 text-center">{quantities[type.name] || 0}</span>
                  <button 
                    onClick={() => setQuantities(prev => ({ ...prev, [type.name]: (prev[type.name] || 0) + 1 }))}
                    className="w-8 h-8 rounded-full border border-gray-200 flex items-center justify-center hover:bg-white transition-colors"
                  >
                    +
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="sticky bottom-0 bg-white pt-4 border-t border-gray-100">
            <div className="flex items-center justify-between mb-4">
              <p className="text-gray-500 font-bold">Total</p>
              <p className="text-3xl font-black">${total.toFixed(2)}</p>
            </div>
            <button 
              disabled={!hasSelection || buying}
              onClick={handlePurchase}
              className={cn(
                "w-full py-4 rounded-2xl font-black text-lg transition-all flex items-center justify-center gap-2",
                hasSelection && !buying ? "bg-black text-white hover:bg-gray-800" : "bg-gray-100 text-gray-400 cursor-not-allowed"
              )}
            >
              {buying ? (
                <div className="w-6 h-6 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
              ) : (
                <>
                  {user ? 'Comprar Ahora' : 'Ingresa para comprar'}
                  <ChevronRight className="w-5 h-5" />
                </>
              )}
            </button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}

function AdminPanel({ onClose }: { onClose: () => void }) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState('');
  const [location, setLocation] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [category, setCategory] = useState('Concerts');
  const [ticketTypes, setTicketTypes] = useState<TicketType[]>([
    { name: 'General', price: 50, capacity: 100, sold: 0 },
    { name: 'VIP', price: 150, capacity: 20, sold: 0 }
  ]);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await addDoc(collection(db, 'events'), {
        title,
        description,
        date,
        location,
        imageUrl,
        category,
        ticketTypes
      });
      onClose();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'events');
    } finally {
      setSaving(false);
    }
  };

  const addMockEvents = async () => {
    const mocks = [
      {
        title: "Bad Bunny - World's Hottest Tour",
        description: "El Conejo Malo llega a Santo Domingo con su gira más espectacular hasta la fecha. No te pierdas el evento del año.",
        date: "2026-10-21T20:00:00",
        location: "Estadio Olímpico Félix Sánchez",
        imageUrl: "https://picsum.photos/seed/badbunny/800/1000",
        category: "Concerts",
        ticketTypes: [
          { name: "General", price: 2500, capacity: 10000, sold: 0 },
          { name: "VIP", price: 8500, capacity: 2000, sold: 0 },
          { name: "Special Guest", price: 15000, capacity: 500, sold: 0 }
        ]
      },
      {
        title: "El Rey León - El Musical",
        description: "Directamente desde Broadway, el musical más exitoso de todos los tiempos llega para cautivar a toda la familia.",
        date: "2026-05-15T19:30:00",
        location: "Teatro Nacional Eduardo Brito",
        imageUrl: "https://picsum.photos/seed/lionking/800/1000",
        category: "Theatre",
        ticketTypes: [
          { name: "Balcón", price: 1800, capacity: 500, sold: 0 },
          { name: "Platea", price: 3500, capacity: 800, sold: 0 }
        ]
      },
      {
        title: "NBA Global Games: Miami Heat vs Boston Celtics",
        description: "Vive la emoción de la NBA en vivo. Un partido de exhibición con las estrellas más grandes del baloncesto mundial.",
        date: "2026-12-05T18:00:00",
        location: "Palacio de los Deportes",
        imageUrl: "https://picsum.photos/seed/nba/800/1000",
        category: "Sports",
        ticketTypes: [
          { name: "Gradas", price: 1200, capacity: 5000, sold: 0 },
          { name: "Courtside", price: 12000, capacity: 100, sold: 0 }
        ]
      }
    ];

    for (const event of mocks) {
      await addDoc(collection(db, 'events'), event);
    }
    onClose();
  };

  return (
    <div className="max-w-2xl mx-auto bg-white p-8 rounded-[2rem] border border-gray-100 shadow-sm">
      <div className="flex items-center justify-between mb-8">
        <h2 className="text-3xl font-black">Agregar Evento</h2>
        <div className="flex gap-2">
          <button onClick={addMockEvents} className="text-xs font-bold text-emerald-600 hover:underline">Cargar Mocks</button>
          <button onClick={onClose} className="text-xs font-bold text-gray-500 hover:text-black">Cerrar</button>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-2">
            <label className="text-xs font-bold uppercase text-gray-400">Título</label>
            <input required value={title} onChange={e => setTitle(e.target.value)} className="w-full p-3 bg-gray-50 border border-gray-100 rounded-xl focus:outline-none focus:ring-2 focus:ring-black/5" />
          </div>
          <div className="space-y-2">
            <label className="text-xs font-bold uppercase text-gray-400">Categoría</label>
            <select value={category} onChange={e => setCategory(e.target.value)} className="w-full p-3 bg-gray-50 border border-gray-100 rounded-xl focus:outline-none focus:ring-2 focus:ring-black/5">
              {['Concerts', 'Theatre', 'Sports', 'Family', 'Other'].map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
        </div>

        <div className="space-y-2">
          <label className="text-xs font-bold uppercase text-gray-400">Descripción</label>
          <textarea required value={description} onChange={e => setDescription(e.target.value)} className="w-full p-3 bg-gray-50 border border-gray-100 rounded-xl h-24 focus:outline-none focus:ring-2 focus:ring-black/5" />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-2">
            <label className="text-xs font-bold uppercase text-gray-400">Fecha y Hora</label>
            <input required type="datetime-local" value={date} onChange={e => setDate(e.target.value)} className="w-full p-3 bg-gray-50 border border-gray-100 rounded-xl focus:outline-none focus:ring-2 focus:ring-black/5" />
          </div>
          <div className="space-y-2">
            <label className="text-xs font-bold uppercase text-gray-400">Ubicación</label>
            <input required value={location} onChange={e => setLocation(e.target.value)} className="w-full p-3 bg-gray-50 border border-gray-100 rounded-xl focus:outline-none focus:ring-2 focus:ring-black/5" />
          </div>
        </div>

        <div className="space-y-2">
          <label className="text-xs font-bold uppercase text-gray-400">URL de Imagen</label>
          <input required type="url" value={imageUrl} onChange={e => setImageUrl(e.target.value)} className="w-full p-3 bg-gray-50 border border-gray-100 rounded-xl focus:outline-none focus:ring-2 focus:ring-black/5" />
        </div>

        <button 
          disabled={saving}
          type="submit"
          className="w-full py-4 bg-black text-white rounded-2xl font-black text-lg hover:bg-gray-800 transition-all flex items-center justify-center gap-2"
        >
          {saving ? <div className="w-6 h-6 border-2 border-white border-t-transparent rounded-full animate-spin"></div> : 'Publicar Evento'}
        </button>
      </form>
    </div>
  );
}
