import React, { useEffect, useMemo, useRef, useState } from 'react';

const API_BASE = (import.meta.env.VITE_API_URL || '')
  .trim()
  .replace(/\/+$/, '')
  .replace(/\/api$/i, '');

async function safeJson(res) {
  try {
    return await res.json();
  } catch {
    return {};
  }
}

const SERVICE_ALERT_LABELS = {
  WATER: 'Water',
  CUTLERY_TISSUES: 'Cutlery / Tissues',
  BRING_BILL: 'Bill',
};

const UPI_ID = 'shubhamp.ehs-1@okicici';
const TOTAL_TABLES = 8;
const OWNER_CONTACT = {
  name: 'Shubham Patil',
  phone: '+91 8806764504',
  email: 'shubhamp.ehs@gmail.com',
};

const CATEGORIES = [
  'All',
  'Pocket Waffles',
  'Mini Waffles',
  'Bubble Waffles',
  'Mini Pancakes',
  'Sandwitches',
  'French Fries',
  'Desert Bowls',
  'Icecream',
  'Cake Jars',
  'Thick Shakes',
  'Smooties',
  'Cold Coffe',
  'Combo',
];

const MENU_CATEGORIES = CATEGORIES.filter((c) => c !== 'All');

const FALLBACK_OFFERS = [
  {
    _id: 'off-1',
    code: 'WAFFLE10',
    title: '10% Off on Orders ₹150+',
    discountType: 'percent',
    discountValue: 10,
    minOrder: 150,
    isActive: true,
  },
  {
    _id: 'off-2',
    code: 'SWEET30',
    title: 'Flat ₹30 Off on Orders ₹200+',
    discountType: 'flat',
    discountValue: 30,
    minOrder: 200,
    isActive: true,
  },
];

function computeDiscount(offer, subtotal) {
  if (!offer || !offer.isActive) return 0;
  const minOrder = Math.max(0, Number(offer.minOrder) || 0);
  if (subtotal < minOrder) return 0;
  const val = Math.max(0, Number(offer.discountValue) || 0);
  if (offer.discountType === 'percent') {
    return Math.min(subtotal, Math.round((subtotal * Math.min(100, val)) / 100));
  }
  if (offer.discountType === 'flat') {
    return Math.min(subtotal, Math.round(val));
  }
  return 0;
}

function formatOfferTag(offer) {
  return offer.discountType === 'percent'
    ? `${offer.discountValue}% OFF`
    : `₹${offer.discountValue} OFF`;
}

function getLocalDateKey(dateInput = new Date()) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function getYesterdayDateKey() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return getLocalDateKey(d);
}

function formatOrderDateTime(dateInput) {
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function isOrderCompletedForClear(order) {
  return (
    order?.kitchenStatus === 'SERVED' &&
    order?.payment?.status === 'PAID' &&
    !order?.hiddenFromKitchen
  );
}

const STORAGE_MUTE_KEY = 'sp_waffles_owner_sound_muted';
const STORAGE_NOTIFS_KEY = 'sp_waffles_owner_notifications';
const STORAGE_SEEN_IDS_KEY = 'sp_waffles_owner_seen_order_ids';

function loadStoredJson(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveStoredJson(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage unavailable or quota exceeded
  }
}

function getBrowserNotifPermission() {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return window.Notification.permission;
}

function getHistoryScopeLabel(filter, customDate) {
  if (filter === 'today') return 'Today';
  if (filter === 'yesterday') return 'Yesterday';
  if (filter === 'all') return 'All Dates';
  return customDate || 'Selected Date';
}

function getOrCreateAudioContext(ref) {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!ref.current || ref.current.state === 'closed') {
    ref.current = new AudioCtx();
  }
  return ref.current;
}

async function playBellChime(ctxRef) {
  try {
    const ctx = getOrCreateAudioContext(ctxRef);
    if (!ctx) return 'unavailable';
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    if (ctx.state !== 'running') {
      return 'blocked';
    }

    const now = ctx.currentTime;
    const notes = [
      { freq: 880, overtone: 1760, start: 0, duration: 0.38, gain: 0.14 },
      { freq: 1174.66, overtone: 2349.32, start: 0.14, duration: 0.52, gain: 0.16 },
    ];

    for (const n of notes) {
      const oscMain = ctx.createOscillator();
      const oscOver = ctx.createOscillator();
      const env = ctx.createGain();
      const overGain = ctx.createGain();

      oscMain.type = 'sine';
      oscMain.frequency.setValueAtTime(n.freq, now + n.start);

      oscOver.type = 'triangle';
      oscOver.frequency.setValueAtTime(n.overtone, now + n.start);
      overGain.gain.setValueAtTime(0.25, now + n.start);

      env.gain.setValueAtTime(0.0001, now + n.start);
      env.gain.linearRampToValueAtTime(n.gain, now + n.start + 0.015);
      env.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.duration);

      oscMain.connect(env);
      oscOver.connect(overGain);
      overGain.connect(env);
      env.connect(ctx.destination);

      oscMain.start(now + n.start);
      oscOver.start(now + n.start);
      oscMain.stop(now + n.start + n.duration + 0.05);
      oscOver.stop(now + n.start + n.duration + 0.05);
    }

    return 'played';
  } catch {
    return 'blocked';
  }
}

const FALLBACK_MENU = [
  {
    _id: 'mp-1',
    name: 'Triple Choclolate Mini Pancakes',
    category: 'Mini Pancakes',
    price: 60,
    inStock: true,
    variants: [
      { label: '8 PC', price: 60 },
      { label: '12 PC', price: 80 },
    ],
  },
  {
    _id: 'mp-2',
    name: 'Marvel Hazulnut Mini Pancakes',
    category: 'Mini Pancakes',
    price: 60,
    inStock: true,
    variants: [
      { label: '8 PC', price: 60 },
      { label: '12 PC', price: 80 },
    ],
  },
  {
    _id: 'mp-3',
    name: 'Dark Temptation Mini Pancakes',
    category: 'Mini Pancakes',
    price: 60,
    inStock: true,
    variants: [
      { label: '8 PC', price: 60 },
      { label: '12 PC', price: 80 },
    ],
  },
  {
    _id: 'mp-4',
    name: 'Rose Choclolate Mini Pancakes',
    category: 'Mini Pancakes',
    price: 60,
    inStock: true,
    variants: [
      { label: '8 PC', price: 60 },
      { label: '12 PC', price: 70 },
    ],
  },
  {
    _id: 'mp-5',
    name: 'Milk Temptation Mini Pancakes',
    category: 'Mini Pancakes',
    price: 60,
    inStock: true,
    variants: [
      { label: '8 PC', price: 60 },
      { label: '12 PC', price: 70 },
    ],
  },
  {
    _id: 'mp-6',
    name: 'Dark & Milky Beast Mini Pancakes',
    category: 'Mini Pancakes',
    price: 70,
    inStock: true,
    variants: [
      { label: '8 PC', price: 70 },
      { label: '12 PC', price: 80 },
    ],
  },
  { _id: 'pw-1', name: 'Choclolate Overloaded Pocket Waffle', category: 'Pocket Waffles', price: 90, inStock: true },
  { _id: 'pw-2', name: 'Kitkat Nutella Waffle', category: 'Pocket Waffles', price: 110, inStock: true },
  { _id: 'pw-3', name: 'Kiki & Oreo Waffle', category: 'Pocket Waffles', price: 130, inStock: true },
  { _id: 'pw-4', name: 'Caramel Choclolate Waffle', category: 'Pocket Waffles', price: 130, inStock: true },
  { _id: 'pw-5', name: 'Dark & White Fantasy', category: 'Pocket Waffles', price: 100, inStock: true },
  { _id: 'pw-6', name: 'Rocky Road Fantasy', category: 'Pocket Waffles', price: 120, inStock: true },
  { _id: 'pw-7', name: 'Biscoff Choclolate Waffle', category: 'Pocket Waffles', price: 140, inStock: true },
  { _id: 'pw-8', name: 'Marvel Hazulnut Waffle', category: 'Pocket Waffles', price: 120, inStock: true },
  { _id: 'pw-9', name: 'Pista Kunafa Waffle', category: 'Pocket Waffles', price: 140, inStock: true },
  { _id: 'pw-10', name: 'Tripple Choclolate Waffle', category: 'Pocket Waffles', price: 100, inStock: true },
  { _id: 'pw-11', name: 'Blueberry Fantasy', category: 'Pocket Waffles', price: 120, inStock: true },
  { _id: 'pw-12', name: 'Butterscotch Waffle', category: 'Pocket Waffles', price: 130, inStock: true },
  { _id: 'mw-1', name: 'Dark Choclolate Mini Waffle', category: 'Mini Waffles', price: 60, inStock: true },
  { _id: 'mw-2', name: 'Milk Choclolate Mini Waffle', category: 'Mini Waffles', price: 60, inStock: true },
  { _id: 'mw-3', name: 'Tripple Classic Mini Waffle', category: 'Mini Waffles', price: 70, inStock: true },
  { _id: 'mw-4', name: 'Kiki & Oreo Mini Waffle', category: 'Mini Waffles', price: 70, inStock: true },
  { _id: 'mw-5', name: 'Nutella Waffle Mini', category: 'Mini Waffles', price: 70, inStock: true },
  { _id: 'mw-6', name: 'Red Velvet Fantasy Mini', category: 'Mini Waffles', price: 80, inStock: true },
  { _id: 'bw-1', name: 'Cream & Choco Bubble Waffle', category: 'Bubble Waffles', price: 130, inStock: true },
  { _id: 'bw-2', name: 'Nutella & Berry Bubble Waffle', category: 'Bubble Waffles', price: 140, inStock: true },
  { _id: 'bw-3', name: 'Nutella Pistachio Bubble Waffle', category: 'Bubble Waffles', price: 130, inStock: true },
  { _id: 'bw-4', name: 'Mix Berry Waffle', category: 'Bubble Waffles', price: 140, inStock: true },
  { _id: 'bw-5', name: 'Oreo Dinosaur Bubble Waffle', category: 'Bubble Waffles', price: 130, inStock: true },
  { _id: 'bw-6', name: 'Biscoff Dinosaur Bubble Waffle', category: 'Bubble Waffles', price: 140, inStock: true },
  { _id: 'sw-1', name: 'Tandori Sandwitch', category: 'Sandwitches', price: 100, inStock: true },
  { _id: 'sw-2', name: 'Chili Cheese Sandwitch', category: 'Sandwitches', price: 120, inStock: true },
  { _id: 'sw-3', name: 'Bombay Sandwitch', category: 'Sandwitches', price: 110, inStock: true },
  { _id: 'sw-4', name: 'Jumbo Mixed Sandwitch', category: 'Sandwitches', price: 130, inStock: true },
  { _id: 'sw-5', name: 'Volcane Sandwitch', category: 'Sandwitches', price: 120, inStock: true },
  { _id: 'sw-6', name: 'Choclolate Sandwitch', category: 'Sandwitches', price: 100, inStock: true },
  { _id: 'ff-1', name: 'Classic Salted Fries', category: 'French Fries', price: 50, inStock: true },
  { _id: 'ff-2', name: 'Classic Chili Lime Fries', category: 'French Fries', price: 60, inStock: true },
  { _id: 'db-1', name: 'Milky & Dark Choclolate Bowl', category: 'Desert Bowls', price: 70, inStock: true },
  { _id: 'db-2', name: 'Dark Choclolate Bowl', category: 'Desert Bowls', price: 60, inStock: true },
  { _id: 'db-3', name: 'Almond Bowl', category: 'Desert Bowls', price: 80, inStock: true },
  { _id: 'db-4', name: 'Nutella Choclolate Bowl', category: 'Desert Bowls', price: 90, inStock: true },
  { _id: 'db-5', name: 'Kitkat & Oreo Bowl', category: 'Desert Bowls', price: 80, inStock: true },
  { _id: 'db-6', name: 'Blueberry Bowl', category: 'Desert Bowls', price: 90, inStock: true },
  { _id: 'db-7', name: 'Orange Bowl', category: 'Desert Bowls', price: 80, inStock: true },
  { _id: 'db-8', name: 'Strawberry Bowl (Seasonable)', category: 'Desert Bowls', price: 90, inStock: true },
  { _id: 'db-9', name: 'Lotti Choco Pie Bowl', category: 'Desert Bowls', price: 90, inStock: true },
  { _id: 'db-10', name: 'Rosy Cream Bowl', category: 'Desert Bowls', price: 70, inStock: true },
  { _id: 'db-11', name: 'SP Special Bowl', category: 'Desert Bowls', price: 90, inStock: true },
  { _id: 'ic-1', name: 'Butter Scotch Ice-Cream', category: 'Icecream', price: 35, inStock: true },
  { _id: 'ic-2', name: 'Vanilla Ice-Cream', category: 'Icecream', price: 30, inStock: true },
  { _id: 'ic-3', name: 'Kiki & Oreo Ice-Cream', category: 'Icecream', price: 40, inStock: true },
  { _id: 'ic-4', name: 'Choclolate Ice-Cream', category: 'Icecream', price: 35, inStock: true },
  { _id: 'cj-1', name: 'Vanilla Oreo Jar', category: 'Cake Jars', price: 90, inStock: true },
  { _id: 'cj-2', name: 'Black Forest Jar', category: 'Cake Jars', price: 90, inStock: true },
  { _id: 'cj-3', name: 'Lotus Biscoff Jar', category: 'Cake Jars', price: 100, inStock: true },
  { _id: 'cj-4', name: 'Double Choclolate Jar', category: 'Cake Jars', price: 90, inStock: true },
  { _id: 'ts-1', name: 'Kitkat Mixed Shake', category: 'Thick Shakes', price: 100, inStock: true },
  { _id: 'ts-2', name: 'Oreo & Kiki Shake', category: 'Thick Shakes', price: 110, inStock: true },
  { _id: 'ts-3', name: 'Strawberry Milk Shake (Seasonable)', category: 'Thick Shakes', price: 100, inStock: true },
  { _id: 'ts-4', name: 'Dark Fantasy Milk Shake', category: 'Thick Shakes', price: 120, inStock: true },
  { _id: 'ts-5', name: 'Dry Fruit Milk Shake', category: 'Thick Shakes', price: 120, inStock: true },
  { _id: 'sm-1', name: 'Berry Smoothlie', category: 'Smooties', price: 90, inStock: true },
  { _id: 'sm-2', name: 'Choclolate Banana Smoothie', category: 'Smooties', price: 80, inStock: true },
  { _id: 'sm-3', name: 'Strawberry Smoothie', category: 'Smooties', price: 100, inStock: true },
  { _id: 'cc-1', name: 'Hot Coffee', category: 'Cold Coffe', price: 50, inStock: true },
  { _id: 'cc-2', name: 'Cold Coffee', category: 'Cold Coffe', price: 80, inStock: true },
  { _id: 'cc-3', name: 'Cold Coffee with Ice-cream', category: 'Cold Coffe', price: 100, inStock: true },
  { _id: 'cb-1', name: 'Sandwitch + Cold Coffee + French Fries', category: 'Combo', price: 200, inStock: true },
  { _id: 'cb-2', name: 'Pocket Waffle + Cold Coffee + French Fries', category: 'Combo', price: 170, inStock: true },
];

function BrandLogo({ size = 42, ringOrange = false }) {
  const [imgError, setImgError] = useState(false);

  return (
    <div
      style={{ width: size, height: size }}
      className={`shrink-0 overflow-hidden rounded-full bg-[#24160F] flex items-center justify-center ${
        ringOrange ? 'ring-2 ring-[#D95B00] shadow-lg' : 'border border-[#D95B00]/60'
      }`}
    >
      {!imgError ? (
        <img
          src="/logo.jpg"
          alt="SP Waffles & Cafe"
          onError={() => setImgError(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <svg viewBox="0 0 120 120" className="h-full w-full">
          <circle cx="60" cy="60" r="57" fill="#24160F" stroke="#D95B00" strokeWidth="4" />
          <text
            x="48"
            y="64"
            textAnchor="middle"
            fill="#FFF7E6"
            fontSize="42"
            fontFamily="Georgia, serif"
            fontWeight="700"
          >
            S
          </text>
          <text
            x="72"
            y="74"
            textAnchor="middle"
            fill="#E87A24"
            fontSize="42"
            fontFamily="Georgia, serif"
            fontWeight="700"
          >
            P
          </text>
          <text
            x="60"
            y="94"
            textAnchor="middle"
            fill="#F8E7C4"
            fontSize="9"
            fontFamily="sans-serif"
            letterSpacing="1.2"
            fontWeight="700"
          >
            WAFFLES &amp; CAFE
          </text>
        </svg>
      )}
    </div>
  );
}

function CafeHeroBackdrop() {
  const [bgError, setBgError] = useState(false);

  return (
    <div className="absolute inset-0 overflow-hidden">
      {!bgError ? (
        <img
          src="/cafe-bg.jpg"
          alt="SP Waffles & Cafe Interior"
          onError={() => setBgError(true)}
          className="h-full w-full object-cover object-center"
        />
      ) : (
        <svg viewBox="0 0 1440 720" preserveAspectRatio="xMidYMid slice" className="h-full w-full">
          <defs>
            <linearGradient id="wallGold" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#D4A017" />
              <stop offset="55%" stopColor="#B88212" />
              <stop offset="100%" stopColor="#7C530A" />
            </linearGradient>
            <linearGradient id="lowerWall" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#F4E3B2" />
              <stop offset="100%" stopColor="#C8A96E" />
            </linearGradient>
          </defs>
          <rect width="1440" height="720" fill="url(#wallGold)" />
          <path
            d="M760 720 L760 320 Q920 430 1080 310 Q1220 200 1340 310 L1340 720 Z"
            fill="url(#lowerWall)"
          />
          <path
            d="M760 320 Q920 430 1080 310 Q1220 200 1340 310"
            fill="none"
            stroke="#FFF6C3"
            strokeWidth="7"
          />
          <rect x="130" y="150" width="440" height="450" fill="#2A3B4C" stroke="#3D2614" strokeWidth="14" />
          <line x1="350" y1="150" x2="350" y2="600" stroke="#3D2614" strokeWidth="10" />
          <ellipse cx="320" cy="40" rx="54" ry="34" fill="#F2B84B" />
          <ellipse cx="710" cy="48" rx="60" ry="38" fill="#F7C968" />
          <ellipse cx="190" cy="520" rx="55" ry="44" fill="#9E6B1E" />
          <ellipse cx="480" cy="510" rx="58" ry="46" fill="#9E6B1E" />
          <ellipse cx="700" cy="545" rx="64" ry="50" fill="#A97422" />
          <rect x="890" y="540" width="550" height="180" fill="#1C140E" />
        </svg>
      )}
      <div className="absolute inset-0 bg-gradient-to-b from-black/75 via-black/65 to-[#14110F]" />
    </div>
  );
}

function formatCountdown(seconds) {
  const safe = Math.max(0, Math.floor(seconds || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function PasswordToggleIcon({ visible }) {
  return visible ? (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
      <line x1="1" y1="1" x2="23" y2="23" />
      <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
    </svg>
  ) : (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

export default function SPWafflesCafe() {
  const [menuItems, setMenuItems] = useState(FALLBACK_MENU);
  const [activeOffers, setActiveOffers] = useState(FALLBACK_OFFERS);
  const [ownerOffers, setOwnerOffers] = useState(FALLBACK_OFFERS);
  const [backendLive, setBackendLive] = useState(false);
  const [activeCategory, setActiveCategory] = useState('All');
  const [selectedVariants, setSelectedVariants] = useState({});
  const [cart, setCart] = useState([]);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [offerCodeInput, setOfferCodeInput] = useState('');
  const [appliedOfferCode, setAppliedOfferCode] = useState('');
  const [offerMsg, setOfferMsg] = useState({ text: '', isError: false });

  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [selectedTable, setSelectedTable] = useState(null);
  const [customerName, setCustomerName] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('ONLINE_UPI');
  const [transactionRef, setTransactionRef] = useState('');
  const [confirmedOrder, setConfirmedOrder] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [copiedUPI, setCopiedUPI] = useState(false);
  const [copiedAmount, setCopiedAmount] = useState(false);
  const [serviceAlertMsg, setServiceAlertMsg] = useState({ text: '', isError: false });
  const [ownerError, setOwnerError] = useState('');
  const [ownerSuccess, setOwnerSuccess] = useState('');
  const [newItemName, setNewItemName] = useState('');
  const [newItemCategory, setNewItemCategory] = useState(MENU_CATEGORIES[0]);
  const [newItemPrice, setNewItemPrice] = useState('');
  const [newItemAvailable, setNewItemAvailable] = useState(true);
  const [priceDrafts, setPriceDrafts] = useState({});
  const [savingItemId, setSavingItemId] = useState(null);
  const [newOfferCode, setNewOfferCode] = useState('');
  const [newOfferTitle, setNewOfferTitle] = useState('');
  const [newOfferType, setNewOfferType] = useState('percent');
  const [newOfferValue, setNewOfferValue] = useState('');
  const [newOfferMinOrder, setNewOfferMinOrder] = useState('0');
  const [creatingOffer, setCreatingOffer] = useState(false);
  const [creatingMenuItem, setCreatingMenuItem] = useState(false);
  const [confirmDeleteOfferId, setConfirmDeleteOfferId] = useState(null);
  const [confirmDeleteMenuItemId, setConfirmDeleteMenuItemId] = useState(null);
  const [deletingMenuItemId, setDeletingMenuItemId] = useState(null);

  const markCopied = (type) => {
    if (type === 'upi') {
      setCopiedUPI(true);
      setTimeout(() => setCopiedUPI(false), 2000);
    } else if (type === 'amount') {
      setCopiedAmount(true);
      setTimeout(() => setCopiedAmount(false), 2000);
    }
  };

  const fallbackCopy = (text, type) => {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      if (ok) markCopied(type);
    } catch {
      // Clipboard unavailable in this browser context
    }
  };

  const copyToClipboard = (text, type) => {
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard
        .writeText(text)
        .then(() => markCopied(type))
        .catch(() => fallbackCopy(text, type));
    } else {
      fallbackCopy(text, type);
    }
  };

  const [secretTapCount, setSecretTapCount] = useState(0);
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [authModalMode, setAuthModalMode] = useState('login');
  const [ownerLoggedIn, setOwnerLoggedIn] = useState(false);
  const [ownerViewActive, setOwnerViewActive] = useState(false);
  const [ownerTab, setOwnerTab] = useState('orders');
  const [ownerProfile, setOwnerProfile] = useState({
    username: '',
    email: '',
    hasEmail: false,
    ownerName: OWNER_CONTACT.name,
  });
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [loginSuccess, setLoginSuccess] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [recoveryOtp, setRecoveryOtp] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetConfirmPassword, setResetConfirmPassword] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [recoveredUsername, setRecoveredUsername] = useState('');
  const [copiedUsername, setCopiedUsername] = useState(false);
  const [otpSecondsLeft, setOtpSecondsLeft] = useState(0);
  const [resendSecondsLeft, setResendSecondsLeft] = useState(0);

  // Admin Settings states
  const [settingsEmail, setSettingsEmail] = useState('');
  const [settingsEmailPassword, setSettingsEmailPassword] = useState('');
  const [showEmailConfirmPwd, setShowEmailConfirmPwd] = useState(false);
  const [savingEmail, setSavingEmail] = useState(false);
  const [settingsEmailMsg, setSettingsEmailMsg] = useState({ text: '', isError: false });
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showChangeCurrentPwd, setShowChangeCurrentPwd] = useState(false);
  const [showChangeNewPwd, setShowChangeNewPwd] = useState(false);
  const [showChangeConfirmPwd, setShowChangeConfirmPwd] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const [settingsPwdMsg, setSettingsPwdMsg] = useState({ text: '', isError: false });

  const [orders, setOrders] = useState([]);
  const [confirmClearCompleted, setConfirmClearCompleted] = useState(false);
  const [clearingCompleted, setClearingCompleted] = useState(false);
  const [historyDateFilter, setHistoryDateFilter] = useState('today');
  const [historyCustomDate, setHistoryCustomDate] = useState(() => getLocalDateKey());
  const [historyOrders, setHistoryOrders] = useState([]);
  const [historySummary, setHistorySummary] = useState({
    totalOrders: 0,
    totalRevenue: 0,
    paidOrders: 0,
    pendingOrders: 0,
    cancelledOrders: 0,
  });
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);
  const [orderToDelete, setOrderToDelete] = useState(null);
  const [deletingOrder, setDeletingOrder] = useState(false);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkDeleteConfirmText, setBulkDeleteConfirmText] = useState('');
  const [bulkDeletingOrders, setBulkDeletingOrders] = useState(false);

  // Notification Bell & Sound states
  const [notifPanelOpen, setNotifPanelOpen] = useState(false);
  const [orderNotifications, setOrderNotifications] = useState(() => {
    const saved = loadStoredJson(STORAGE_NOTIFS_KEY, []);
    return Array.isArray(saved) ? saved.slice(0, 50) : [];
  });
  const [soundMuted, setSoundMuted] = useState(() =>
    Boolean(loadStoredJson(STORAGE_MUTE_KEY, false))
  );
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [notifPermission, setNotifPermission] = useState(() => getBrowserNotifPermission());
  const [liveNotifToast, setLiveNotifToast] = useState(null);

  const prevOrderCountRef = useRef(0);
  const audioCtxRef = useRef(null);
  const seenOrderIdsRef = useRef(new Set(loadStoredJson(STORAGE_SEEN_IDS_KEY, [])));
  const ordersInitializedRef = useRef(false);
  const soundMutedRef = useRef(soundMuted);
  const notifPermissionRef = useRef(notifPermission);
  const toastTimerRef = useRef(null);
  const notifPanelRef = useRef(null);

  useEffect(() => {
    soundMutedRef.current = soundMuted;
    saveStoredJson(STORAGE_MUTE_KEY, soundMuted);
  }, [soundMuted]);

  useEffect(() => {
    notifPermissionRef.current = notifPermission;
  }, [notifPermission]);

  useEffect(() => {
    saveStoredJson(STORAGE_NOTIFS_KEY, orderNotifications.slice(0, 50));
  }, [orderNotifications]);

  useEffect(() => {
    if (!ownerViewActive || !ownerLoggedIn) return;
    const unlockAudio = () => {
      try {
        const ctx = getOrCreateAudioContext(audioCtxRef);
        if (ctx && ctx.state === 'suspended') {
          ctx.resume()
            .then(() => {
              if (ctx.state === 'running') setAudioBlocked(false);
            })
            .catch(() => {});
        } else if (ctx && ctx.state === 'running') {
          setAudioBlocked(false);
        }
      } catch {
        // Ignore unlock errors
      }
    };
    window.addEventListener('pointerdown', unlockAudio, { passive: true });
    window.addEventListener('keydown', unlockAudio, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
    };
  }, [ownerViewActive, ownerLoggedIn]);

  useEffect(() => {
    if (!notifPanelOpen) return;
    const handleOutside = (e) => {
      if (notifPanelRef.current && !notifPanelRef.current.contains(e.target)) {
        setNotifPanelOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [notifPanelOpen]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch(`${API_BASE}/api/menu`)
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((data) => {
        if (!cancelled && Array.isArray(data)) {
          if (data.length > 0) setMenuItems(data);
          setBackendLive(true);
          fetch(`${API_BASE}/api/offers`)
            .then((r) => (r.ok ? r.json() : []))
            .then((offers) => {
              if (!cancelled && Array.isArray(offers)) {
                setActiveOffers(offers);
              }
            })
            .catch(() => {});
        }
      })
      .catch(() => {
        if (!cancelled) setBackendLive(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (
      !confirmedOrder?.orderNumber ||
      !backendLive ||
      confirmedOrder.tableCleared ||
      confirmedOrder.kitchenStatus === 'CANCELLED'
    ) {
      return;
    }
    const interval = setInterval(() => {
      fetch(`${API_BASE}/api/orders/${confirmedOrder.orderNumber}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((updated) => {
          if (updated) setConfirmedOrder(updated);
        })
        .catch(() => {});
    }, 6000);
    return () => clearInterval(interval);
  }, [
    confirmedOrder?.orderNumber,
    confirmedOrder?.tableCleared,
    confirmedOrder?.kitchenStatus,
    backendLive,
  ]);

  useEffect(() => {
    if (!ownerViewActive || !ownerLoggedIn) return;
    const loadOrders = () => {
      if (!backendLive) return;
      fetch(`${API_BASE}/api/owner/orders`, { credentials: 'include' })
        .then(async (res) => {
          if (res.status === 401) {
            setOwnerLoggedIn(false);
            setOwnerViewActive(false);
            setLoginError('Session expired. Please sign in again.');
            setShowLoginModal(true);
            return null;
          }
          if (!res.ok) {
            setOwnerError('Unable to refresh orders from server.');
            return null;
          }
          return safeJson(res);
        })
        .then((list) => {
          if (!Array.isArray(list)) return;
          setOwnerError('');

          const seen = seenOrderIdsRef.current;
          const persistSeen = () => {
            const arr = Array.from(seen).slice(-500);
            seenOrderIdsRef.current = new Set(arr);
            saveStoredJson(STORAGE_SEEN_IDS_KEY, arr);
          };

          if (!ordersInitializedRef.current) {
            // Initial load / page refresh: seed existing IDs without firing duplicate notifications
            for (const o of list) {
              if (o?._id) seen.add(String(o._id));
            }
            persistSeen();
            ordersInitializedRef.current = true;
          } else {
            const arrivedOrders = list.filter((o) => o?._id && !seen.has(String(o._id)));
            if (arrivedOrders.length > 0) {
              for (const o of arrivedOrders) {
                seen.add(String(o._id));
              }
              persistSeen();

              const newEntries = arrivedOrders.map((o) => ({
                id: String(o._id),
                orderNumber: o.orderNumber,
                tableNumber: o.tableNumber,
                customerName: o.customerName || 'Guest',
                grandTotal: o.bill?.grandTotal ?? 0,
                createdAt: o.createdAt || new Date().toISOString(),
                read: false,
              }));

              setOrderNotifications((prev) => {
                const existingIds = new Set(prev.map((n) => n.id));
                const uniqueNew = newEntries.filter((n) => !existingIds.has(n.id));
                if (uniqueNew.length === 0) return prev;
                return [...uniqueNew, ...prev].slice(0, 50);
              });

              const latest = newEntries[0];
              setLiveNotifToast({
                ...latest,
                extraCount: newEntries.length > 1 ? newEntries.length - 1 : 0,
              });
              if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
              toastTimerRef.current = setTimeout(() => {
                setLiveNotifToast(null);
              }, 8000);

              if (!soundMutedRef.current) {
                playBellChime(audioCtxRef).then((status) => {
                  if (status === 'blocked') {
                    setAudioBlocked(true);
                  } else if (status === 'played') {
                    setAudioBlocked(false);
                  }
                });
              }

              if (
                typeof window !== 'undefined' &&
                'Notification' in window &&
                notifPermissionRef.current === 'granted' &&
                document.hidden
              ) {
                try {
                  new window.Notification(
                    `New Order: ${latest.orderNumber} — Table ${latest.tableNumber}`,
                    {
                      body: `${latest.customerName} • ₹${latest.grandTotal}`,
                      tag: `sp-waffles-order-${latest.id}`,
                    }
                  );
                } catch {
                  // Native notification unavailable in this browser context
                }
              }
            }
          }

          prevOrderCountRef.current = list.length;
          setOrders(list);
        })
        .catch(() => {
          setOwnerError('Connection issue while refreshing orders.');
        });
    };

    loadOrders();
    if (backendLive) {
      fetch(`${API_BASE}/api/owner/session`, { credentials: 'include' })
        .then((res) => (res.ok ? safeJson(res) : null))
        .then((data) => {
          if (data?.owner) {
            setOwnerProfile({
              username: data.owner.username || '',
              email: data.owner.email || '',
              hasEmail: Boolean(data.owner.hasEmail || data.owner.email),
              ownerName: data.owner.ownerName || OWNER_CONTACT.name,
            });
            setSettingsEmail((curr) => curr || data.owner.email || '');
          }
        })
        .catch(() => {});

      fetch(`${API_BASE}/api/owner/offers`, { credentials: 'include' })
        .then(async (res) => {
          if (res.status === 401) {
            setOwnerLoggedIn(false);
            setOwnerViewActive(false);
            setOrders([]);
            prevOrderCountRef.current = 0;
            setLoginError('Session expired. Please sign in again.');
            setAuthModalMode('login');
            setShowLoginModal(true);
            return null;
          }
          return res.ok ? safeJson(res) : null;
        })
        .then((offers) => {
          if (Array.isArray(offers)) {
            setOwnerOffers(offers);
            setActiveOffers(offers.filter((o) => o.isActive));
          }
        })
        .catch(() => {});
    }
    const id = setInterval(loadOrders, 6000);
    return () => clearInterval(id);
  }, [ownerViewActive, ownerLoggedIn, backendLive]);

  useEffect(() => {
    if (!showLoginModal || (otpSecondsLeft <= 0 && resendSecondsLeft <= 0)) return;
    const timer = setInterval(() => {
      setOtpSecondsLeft((s) => (s > 0 ? s - 1 : 0));
      setResendSecondsLeft((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [showLoginModal, otpSecondsLeft, resendSecondsLeft]);

  useEffect(() => {
    if (!ownerViewActive || !ownerLoggedIn || ownerTab !== 'history' || !backendLive) return;
    if (historyDateFilter === 'custom' && !/^\d{4}-\d{2}-\d{2}$/.test(historyCustomDate)) return;

    let cancelled = false;
    const params = new URLSearchParams({
      dateFilter: historyDateFilter,
      tzOffset: String(new Date().getTimezoneOffset()),
    });
    if (historyDateFilter === 'custom') {
      params.set('date', historyCustomDate);
    }

    const loadHistory = async () => {
      setHistoryLoading(true);
      setHistoryError('');
      try {
        const res = await fetch(`${API_BASE}/api/owner/orders/history?${params.toString()}`, {
          credentials: 'include',
        });
        if (res.status === 401) {
          if (!cancelled) {
            setOwnerLoggedIn(false);
            setOwnerViewActive(false);
            setOrders([]);
            setHistoryOrders([]);
            prevOrderCountRef.current = 0;
            setLoginError('Session expired. Please sign in again.');
            setAuthModalMode('login');
            setShowLoginModal(true);
          }
          return;
        }
        const data = await safeJson(res);
        if (!res.ok) {
          if (!cancelled) {
            setHistoryError(data.error || 'Failed to load order history.');
          }
          return;
        }
        if (!cancelled) {
          setHistoryOrders(Array.isArray(data.orders) ? data.orders : []);
          setHistorySummary(
            data.summary || {
              totalOrders: 0,
              totalRevenue: 0,
              paidOrders: 0,
              pendingOrders: 0,
              cancelledOrders: 0,
            }
          );
        }
      } catch {
        if (!cancelled) {
          setHistoryError('Connection issue while loading order history.');
        }
      } finally {
        if (!cancelled) setHistoryLoading(false);
      }
    };

    loadHistory();

    return () => {
      cancelled = true;
    };
  }, [
    ownerViewActive,
    ownerLoggedIn,
    ownerTab,
    backendLive,
    historyDateFilter,
    historyCustomDate,
    historyRefreshKey,
    orders.length,
  ]);

  const offlineHistory = useMemo(() => {
    const targetKey =
      historyDateFilter === 'today'
        ? getLocalDateKey()
        : historyDateFilter === 'yesterday'
        ? getYesterdayDateKey()
        : historyDateFilter === 'all'
        ? ''
        : historyCustomDate;
    const filtered = orders.filter((o) => {
      if (!targetKey) return true;
      return getLocalDateKey(o.createdAt) === targetKey;
    });
    const summary = filtered.reduce(
      (acc, ord) => {
        acc.totalOrders += 1;
        if (ord.kitchenStatus === 'CANCELLED') acc.cancelledOrders += 1;
        else if (ord.payment?.status === 'PAID') {
          acc.paidOrders += 1;
          acc.totalRevenue += Number(ord.bill?.grandTotal) || 0;
        } else {
          acc.pendingOrders += 1;
        }
        return acc;
      },
      { totalOrders: 0, totalRevenue: 0, paidOrders: 0, pendingOrders: 0, cancelledOrders: 0 }
    );
    return { orders: filtered, summary };
  }, [orders, historyDateFilter, historyCustomDate]);

  const filteredMenu = useMemo(() => {
    if (activeCategory === 'All') return menuItems;
    return menuItems.filter((item) => item.category === activeCategory);
  }, [menuItems, activeCategory]);

  const getActiveVariant = (item) => {
    if (!item.variants || item.variants.length === 0) {
      return { label: 'Standard', price: item.price };
    }
    const chosenLabel = selectedVariants[item._id];
    return item.variants.find((v) => v.label === chosenLabel) || item.variants[0];
  };

  const addToCart = (item) => {
    if (!item.inStock) return;
    const variant = getActiveVariant(item);
    const key = `${item._id}__${variant.label}`;

    setCart((prev) => {
      const existing = prev.find((c) => c.key === key);
      if (existing) {
        return prev.map((c) => (c.key === key ? { ...c, qty: c.qty + 1 } : c));
      }
      return [
        ...prev,
        {
          key,
          menuItemId: item._id,
          name: item.name,
          variant: variant.label,
          unitPrice: variant.price,
          qty: 1,
        },
      ];
    });
  };

  const updateCartQty = (key, delta) => {
    setCart((prev) =>
      prev
        .map((c) => (c.key === key ? { ...c, qty: c.qty + delta } : c))
        .filter((c) => c.qty > 0)
    );
  };

  const totalCartCount = cart.reduce((sum, item) => sum + item.qty, 0);
  const subtotal = cart.reduce((sum, item) => sum + item.unitPrice * item.qty, 0);
  const appliedOffer = useMemo(
    () => activeOffers.find((o) => o.code === appliedOfferCode && o.isActive) || null,
    [activeOffers, appliedOfferCode]
  );
  const appliedOfferEligible = appliedOffer
    ? subtotal >= (Number(appliedOffer.minOrder) || 0)
    : false;
  const discountAmount = appliedOfferEligible ? computeDiscount(appliedOffer, subtotal) : 0;
  const grandTotal = Math.max(0, subtotal - discountAmount);

  const flashOwnerSuccess = (text) => {
    setOwnerSuccess(text);
    setTimeout(() => {
      setOwnerSuccess((curr) => (curr === text ? '' : curr));
    }, 2800);
  };

  const applyOfferByCode = (rawCode) => {
    const code = String(rawCode || '').trim().toUpperCase();
    if (!code) {
      setOfferMsg({ text: 'Please enter a discount code.', isError: true });
      return;
    }
    const found = activeOffers.find((o) => o.code === code && o.isActive);
    if (!found) {
      setOfferMsg({ text: `Offer code "${code}" is invalid or inactive.`, isError: true });
      return;
    }
    setAppliedOfferCode(found.code);
    setOfferCodeInput(found.code);
    const minOrder = Number(found.minOrder) || 0;
    if (subtotal > 0 && subtotal < minOrder) {
      setOfferMsg({
        text: `${found.code} selected! Add ₹${minOrder - subtotal} more to unlock ${formatOfferTag(found)}.`,
        isError: false,
      });
    } else {
      setOfferMsg({
        text: `Applied ${found.code} (${formatOfferTag(found)})!`,
        isError: false,
      });
    }
  };

  const removeAppliedOffer = () => {
    setAppliedOfferCode('');
    setOfferCodeInput('');
    setOfferMsg({ text: '', isError: false });
  };

  const handlePlaceOrder = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    if (!selectedTable) {
      setErrorMsg(`Please select your Table Number (1–${TOTAL_TABLES}) before placing the order.`);
      return;
    }
    if (cart.length === 0) {
      setErrorMsg('Your cart is empty.');
      return;
    }

    setSubmitting(true);
    const payload = {
      tableNumber: selectedTable,
      customerName: customerName.trim() || 'Guest',
      items: cart.map((c) => ({
        menuItemId: c.menuItemId,
        name: c.name,
        variant: c.variant,
        unitPrice: c.unitPrice,
        qty: c.qty,
      })),
      paymentMethod,
      transactionRef: paymentMethod === 'ONLINE_UPI' ? transactionRef.trim() : '',
      offerCode: appliedOfferEligible && appliedOffer ? appliedOffer.code : '',
    };

    try {
      if (backendLive) {
        const res = await fetch(`${API_BASE}/api/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await safeJson(res);
        if (!res.ok) {
          setErrorMsg(data.error || 'Could not place order. Please try again.');
          setSubmitting(false);
          return;
        }
        setConfirmedOrder(data);
        setOrders((prev) => {
          const next = [data, ...prev];
          prevOrderCountRef.current = next.length;
          return next;
        });
      } else {
        const now = new Date();
        const dd = String(now.getDate()).padStart(2, '0');
        const mm = String(now.getMonth() + 1).padStart(2, '0');
        const prefix = `SP-${dd}${mm}`;
        const existingSeqs = orders
          .filter((o) => typeof o.orderNumber === 'string' && o.orderNumber.startsWith(prefix))
          .map((o) => Number(o.orderNumber.slice(prefix.length)))
          .filter((n) => Number.isFinite(n) && n > 0);
        const nextSeq = existingSeqs.length > 0 ? Math.max(...existingSeqs) + 1 : 1;
        const localOrder = {
          _id: `local-${Date.now()}`,
          orderNumber: `${prefix}${String(nextSeq).padStart(2, '0')}`,
          tableNumber: selectedTable,
          customerName: payload.customerName,
          items: cart.map((c) => ({ ...c, lineTotal: c.unitPrice * c.qty })),
          bill: {
            subtotal,
            discountAmount,
            offerCode: appliedOfferEligible && appliedOffer ? appliedOffer.code : '',
            offerTitle: appliedOfferEligible && appliedOffer ? appliedOffer.title : '',
            grandTotal,
          },
          payment: {
            method: paymentMethod,
            status: 'PENDING',
            upiId: UPI_ID,
            transactionRef: payload.transactionRef,
          },
          kitchenStatus: 'NEW',
          tableCleared: false,
          serviceAlerts: [],
          createdAt: new Date().toISOString(),
        };
        setConfirmedOrder(localOrder);
        setOrders((prev) => {
          const next = [localOrder, ...prev];
          prevOrderCountRef.current = next.length;
          return next;
        });
      }

      setCart([]);
      setTransactionRef('');
      setAppliedOfferCode('');
      setOfferCodeInput('');
      setOfferMsg({ text: '', isError: false });
      setServiceAlertMsg({ text: '', isError: false });
      setCheckoutOpen(true);
    } catch {
      setErrorMsg('Network error while placing order.');
    } finally {
      setSubmitting(false);
    }
  };

  const sendServiceAlert = async (type) => {
    if (!confirmedOrder) return;
    setServiceAlertMsg({ text: '', isError: false });
    const label = SERVICE_ALERT_LABELS[type] || type.replace('_', ' ');

    if (backendLive) {
      try {
        const res = await fetch(
          `${API_BASE}/api/orders/${confirmedOrder.orderNumber}/service-alert`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ type }),
          }
        );
        const data = await safeJson(res);
        if (!res.ok) {
          setServiceAlertMsg({
            text: data.error || 'Could not send request. Please call staff.',
            isError: true,
          });
          return;
        }
        setConfirmedOrder((prev) =>
          prev ? { ...prev, serviceAlerts: data.serviceAlerts } : prev
        );
        setOrders((prev) =>
          prev.map((o) =>
            o.orderNumber === confirmedOrder.orderNumber
              ? { ...o, serviceAlerts: data.serviceAlerts }
              : o
          )
        );
        setServiceAlertMsg({
          text: `${label} request sent to staff for Table ${confirmedOrder.tableNumber}.`,
          isError: false,
        });
      } catch {
        setServiceAlertMsg({
          text: 'Network error sending request. Please try again.',
          isError: true,
        });
      }
      return;
    }

    const newAlert = { type, requestedAt: new Date().toISOString(), resolved: false };
    setConfirmedOrder((prev) =>
      prev ? { ...prev, serviceAlerts: [...(prev.serviceAlerts || []), newAlert] } : prev
    );
    setOrders((prev) =>
      prev.map((o) =>
        o.orderNumber === confirmedOrder.orderNumber
          ? { ...o, serviceAlerts: [...(o.serviceAlerts || []), newAlert] }
          : o
      )
    );
    setServiceAlertMsg({
      text: `${label} request sent (preview mode) for Table ${confirmedOrder.tableNumber}.`,
      isError: false,
    });
  };

  const resetAuthModalState = (mode = 'login') => {
    setAuthModalMode(mode);
    setLoginError('');
    setLoginSuccess('');
    setAuthSubmitting(false);
    setRecoveryOtp('');
    setResetToken('');
    setResetNewPassword('');
    setResetConfirmPassword('');
    setShowResetPassword(false);
    setShowLoginPassword(false);
    setRecoveredUsername('');
    setCopiedUsername(false);
    setOtpSecondsLeft(0);
    setResendSecondsLeft(0);
  };

  const handleSecretFooterTap = async () => {
    const next = secretTapCount + 1;
    setSecretTapCount(next);
    if (next >= 5) {
      setSecretTapCount(0);
      resetAuthModalState('login');
      if (ownerLoggedIn) {
        setOwnerViewActive(true);
        return;
      }
      if (backendLive) {
        try {
          const res = await fetch(`${API_BASE}/api/owner/session`, { credentials: 'include' });
          if (res.ok) {
            const data = await safeJson(res);
            if (data?.owner) {
              setOwnerProfile({
                username: data.owner.username || '',
                email: data.owner.email || '',
                hasEmail: Boolean(data.owner.hasEmail || data.owner.email),
                ownerName: data.owner.ownerName || OWNER_CONTACT.name,
              });
              setSettingsEmail(data.owner.email || '');
            }
            setOwnerLoggedIn(true);
            setOwnerViewActive(true);
            return;
          }
        } catch {
          // Fall through to login modal
        }
      }
      setShowLoginModal(true);
    }
  };

  const handleOwnerLogin = async (e) => {
    e.preventDefault();
    setLoginError('');
    setLoginSuccess('');

    if (backendLive) {
      setAuthSubmitting(true);
      try {
        const res = await fetch(`${API_BASE}/api/owner/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ identifier: username.trim(), password }),
        });
        const data = await safeJson(res);
        if (!res.ok) {
          setLoginError(data.error || 'Invalid login');
          return;
        }
        setOwnerProfile({
          username: data.username || '',
          email: data.email || '',
          hasEmail: Boolean(data.hasEmail || data.email),
          ownerName: data.ownerName || OWNER_CONTACT.name,
        });
        setSettingsEmail(data.email || '');
        setOwnerLoggedIn(true);
        setOwnerViewActive(true);
        setOwnerError('');
        setShowLoginModal(false);
        setUsername('');
        setPassword('');
        resetAuthModalState('login');
        return;
      } catch {
        setLoginError('Unable to reach server');
        return;
      } finally {
        setAuthSubmitting(false);
      }
    }

    if (username.trim().toLowerCase() === 'owner' && password === 'spwaffles2026') {
      setOwnerProfile({
        username: 'owner',
        email: '',
        hasEmail: false,
        ownerName: OWNER_CONTACT.name,
      });
      setOwnerLoggedIn(true);
      setOwnerViewActive(true);
      setOwnerError('');
      setShowLoginModal(false);
      setUsername('');
      setPassword('');
      resetAuthModalState('login');
    } else {
      setLoginError('Use owner / spwaffles2026 in offline preview mode.');
    }
  };

  const handleSendRecoveryOtp = async (purpose, e) => {
    if (e) e.preventDefault();
    setLoginError('');
    setLoginSuccess('');

    if (!backendLive) {
      setLoginError('Email OTP recovery requires the backend server to be running.');
      return;
    }

    const cleanEmail = recoveryEmail.trim().toLowerCase();
    if (!cleanEmail) {
      setLoginError('Please enter your registered email address.');
      return;
    }

    const endpoint =
      purpose === 'RESET_PASSWORD' ? '/api/owner/forgot-password' : '/api/owner/forgot-username';

    setAuthSubmitting(true);
    try {
      const res = await fetch(`${API_BASE}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail }),
      });
      const data = await safeJson(res);
      if (!res.ok) {
        setLoginError(data.error || 'Could not send OTP.');
        return;
      }
      setRecoveryEmail(cleanEmail);
      setRecoveryOtp('');
      setOtpSecondsLeft(Number(data.expiresInSeconds) || 300);
      setResendSecondsLeft(Number(data.resendCooldownSeconds) || 45);
      setLoginSuccess(data.message || 'If this email is registered, a 6-digit OTP has been sent.');
      setAuthModalMode(
        purpose === 'RESET_PASSWORD' ? 'verify-reset-otp' : 'verify-username-otp'
      );
    } catch {
      setLoginError('Network error while sending OTP.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleVerifyResetOtp = async (e) => {
    e.preventDefault();
    setLoginError('');
    setLoginSuccess('');

    const cleanOtp = recoveryOtp.trim();
    if (!/^\d{6}$/.test(cleanOtp)) {
      setLoginError('Please enter the 6-digit OTP sent to your email.');
      return;
    }

    setAuthSubmitting(true);
    try {
      const res = await fetch(`${API_BASE}/api/owner/verify-reset-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: recoveryEmail.trim().toLowerCase(), otp: cleanOtp }),
      });
      const data = await safeJson(res);
      if (!res.ok) {
        setLoginError(data.error || 'Invalid or expired OTP.');
        return;
      }
      setResetToken(data.resetToken || '');
      setRecoveryOtp('');
      setOtpSecondsLeft(0);
      setResendSecondsLeft(0);
      setLoginSuccess('OTP verified! Please create a strong new password.');
      setAuthModalMode('reset-password');
    } catch {
      setLoginError('Network error while verifying OTP.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleResetPasswordSubmit = async (e) => {
    e.preventDefault();
    setLoginError('');
    setLoginSuccess('');

    if (resetNewPassword.length < 8 || !/[A-Za-z]/.test(resetNewPassword) || !/\d/.test(resetNewPassword)) {
      setLoginError('Password must be at least 8 characters and include letters and numbers.');
      return;
    }
    if (resetNewPassword !== resetConfirmPassword) {
      setLoginError('New password and confirm password do not match.');
      return;
    }

    setAuthSubmitting(true);
    try {
      const res = await fetch(`${API_BASE}/api/owner/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: recoveryEmail.trim().toLowerCase(),
          resetToken,
          newPassword: resetNewPassword,
          confirmPassword: resetConfirmPassword,
        }),
      });
      const data = await safeJson(res);
      if (!res.ok) {
        setLoginError(data.error || 'Could not reset password.');
        return;
      }
      setUsername(recoveryEmail.trim().toLowerCase());
      setPassword('');
      resetAuthModalState('login');
      setLoginSuccess('Password reset successful! Sign in with your new password.');
    } catch {
      setLoginError('Network error while resetting password.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleVerifyUsernameOtp = async (e) => {
    e.preventDefault();
    setLoginError('');
    setLoginSuccess('');

    const cleanOtp = recoveryOtp.trim();
    if (!/^\d{6}$/.test(cleanOtp)) {
      setLoginError('Please enter the 6-digit OTP sent to your email.');
      return;
    }

    setAuthSubmitting(true);
    try {
      const res = await fetch(`${API_BASE}/api/owner/verify-username-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: recoveryEmail.trim().toLowerCase(), otp: cleanOtp }),
      });
      const data = await safeJson(res);
      if (!res.ok) {
        setLoginError(data.error || 'Invalid or expired OTP.');
        return;
      }
      setRecoveredUsername(data.username || '');
      setRecoveryOtp('');
      setOtpSecondsLeft(0);
      setResendSecondsLeft(0);
      setLoginSuccess('OTP verified! Here is your admin username.');
      setAuthModalMode('username-recovered');
    } catch {
      setLoginError('Network error while verifying OTP.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleRegisterEmail = async (e) => {
    e.preventDefault();
    setSettingsEmailMsg({ text: '', isError: false });

    const cleanEmail = settingsEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setSettingsEmailMsg({ text: 'Please enter a valid email address.', isError: true });
      return;
    }
    if (!settingsEmailPassword) {
      setSettingsEmailMsg({ text: 'Enter your current password to confirm.', isError: true });
      return;
    }

    if (!backendLive) {
      setSettingsEmailMsg({
        text: 'Registering recovery email requires the backend server to be running.',
        isError: true,
      });
      return;
    }

    setSavingEmail(true);
    try {
      const res = await fetch(`${API_BASE}/api/owner/register-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email: cleanEmail, currentPassword: settingsEmailPassword }),
      });
      const data = await safeJson(res);
      if (res.status === 401) {
        if (data.error === 'Current password is incorrect.') {
          setSettingsEmailMsg({ text: data.error, isError: true });
          return;
        }
        handleOwnerUnauthorized();
        return;
      }
      if (!res.ok) {
        setSettingsEmailMsg({ text: data.error || 'Failed to save email.', isError: true });
        return;
      }
      setOwnerProfile((prev) => ({
        ...prev,
        email: data.email || cleanEmail,
        hasEmail: true,
      }));
      setSettingsEmail(data.email || cleanEmail);
      setSettingsEmailPassword('');
      setSettingsEmailMsg({
        text: data.message || 'Recovery email saved successfully.',
        isError: false,
      });
      flashOwnerSuccess('Recovery email updated successfully.');
    } catch {
      setSettingsEmailMsg({ text: 'Network error while saving email.', isError: true });
    } finally {
      setSavingEmail(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setSettingsPwdMsg({ text: '', isError: false });

    if (!currentPassword) {
      setSettingsPwdMsg({ text: 'Current password is required.', isError: true });
      return;
    }
    if (newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
      setSettingsPwdMsg({
        text: 'New password must be at least 8 characters and include letters and numbers.',
        isError: true,
      });
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setSettingsPwdMsg({
        text: 'New password and confirm password do not match.',
        isError: true,
      });
      return;
    }
    if (currentPassword === newPassword) {
      setSettingsPwdMsg({
        text: 'New password must be different from your current password.',
        isError: true,
      });
      return;
    }

    if (!backendLive) {
      setSettingsPwdMsg({
        text: 'Changing password requires the backend server to be running.',
        isError: true,
      });
      return;
    }

    setChangingPassword(true);
    try {
      const res = await fetch(`${API_BASE}/api/owner/change-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          currentPassword,
          newPassword,
          confirmPassword: confirmNewPassword,
        }),
      });
      const data = await safeJson(res);
      if (res.status === 401) {
        if (data.error === 'Current password is incorrect.') {
          setSettingsPwdMsg({ text: data.error, isError: true });
          return;
        }
        handleOwnerUnauthorized();
        return;
      }
      if (!res.ok) {
        setSettingsPwdMsg({ text: data.error || 'Failed to change password.', isError: true });
        return;
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setSettingsPwdMsg({
        text: data.message || 'Password changed successfully.',
        isError: false,
      });
      flashOwnerSuccess('Admin password updated successfully.');
    } catch {
      setSettingsPwdMsg({ text: 'Network error while changing password.', isError: true });
    } finally {
      setChangingPassword(false);
    }
  };

  const handleOwnerUnauthorized = () => {
    setOwnerLoggedIn(false);
    setOwnerViewActive(false);
    setOrders([]);
    setHistoryOrders([]);
    setHistoryError('');
    setConfirmClearCompleted(false);
    setOrderToDelete(null);
    setBulkDeleteOpen(false);
    setBulkDeleteConfirmText('');
    setNotifPanelOpen(false);
    setLiveNotifToast(null);
    ordersInitializedRef.current = false;
    prevOrderCountRef.current = 0;
    resetAuthModalState('login');
    setLoginError('Session expired. Please sign in again.');
    setShowLoginModal(true);
  };

  const handleToggleSoundMute = async () => {
    const nextMuted = !soundMuted;
    setSoundMuted(nextMuted);
    if (!nextMuted) {
      const status = await playBellChime(audioCtxRef);
      setAudioBlocked(status === 'blocked');
    } else {
      setAudioBlocked(false);
    }
  };

  const handleEnableSoundClick = async () => {
    const status = await playBellChime(audioCtxRef);
    setAudioBlocked(status === 'blocked');
  };

  const handleRequestNotifPermission = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const result = await window.Notification.requestPermission();
      setNotifPermission(result);
    } catch {
      // Ignore permission errors
    }
  };

  const handleMarkNotificationRead = (id) => {
    setOrderNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  };

  const handleMarkAllNotificationsRead = () => {
    setOrderNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  const handleConfirmDeleteOrder = async () => {
    if (!orderToDelete) return;
    const target = orderToDelete;
    setOwnerError('');

    if (backendLive) {
      setDeletingOrder(true);
      try {
        const res = await fetch(`${API_BASE}/api/owner/orders/${target._id}`, {
          method: 'DELETE',
          credentials: 'include',
        });
        if (res.status === 401) {
          handleOwnerUnauthorized();
          return;
        }
        const data = await safeJson(res);
        if (!res.ok) {
          setOwnerError(data.error || 'Failed to delete order.');
          return;
        }
        setOrders((prev) => {
          const next = prev.filter((o) => o._id !== target._id);
          prevOrderCountRef.current = next.length;
          return next;
        });
        setHistoryOrders((prev) => prev.filter((o) => o._id !== target._id));
        setOrderNotifications((prev) => prev.filter((n) => n.id !== String(target._id)));
        setOrderToDelete(null);
        setHistoryRefreshKey((k) => k + 1);
        flashOwnerSuccess(data.message || `Deleted order ${target.orderNumber}.`);
      } catch {
        setOwnerError('Network error while deleting order.');
      } finally {
        setDeletingOrder(false);
      }
      return;
    }

    setOrders((prev) => {
      const next = prev.filter((o) => o._id !== target._id);
      prevOrderCountRef.current = next.filter((o) => !o.hiddenFromKitchen).length;
      return next;
    });
    setOrderNotifications((prev) => prev.filter((n) => n.id !== String(target._id)));
    setOrderToDelete(null);
    flashOwnerSuccess(`Deleted order ${target.orderNumber} (preview mode).`);
  };

  const handleConfirmBulkDeleteOrders = async () => {
    if (historyDateFilter === 'all' && bulkDeleteConfirmText.trim() !== 'DELETE ALL') {
      setOwnerError('Please type "DELETE ALL" to confirm deleting all orders.');
      return;
    }

    setOwnerError('');
    const scopeLabel = getHistoryScopeLabel(historyDateFilter, historyCustomDate);

    if (backendLive) {
      setBulkDeletingOrders(true);
      try {
        const res = await fetch(`${API_BASE}/api/owner/orders`, {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            dateFilter: historyDateFilter,
            date: historyDateFilter === 'custom' ? historyCustomDate : undefined,
            tzOffset: new Date().getTimezoneOffset(),
            confirmAllDates: historyDateFilter === 'all' ? bulkDeleteConfirmText.trim() : undefined,
          }),
        });
        if (res.status === 401) {
          handleOwnerUnauthorized();
          return;
        }
        const data = await safeJson(res);
        if (!res.ok) {
          setOwnerError(data.error || 'Failed to delete orders.');
          return;
        }
        const deletedIds = new Set(historyOrders.map((o) => String(o._id)));
        setOrders((prev) => {
          const next =
            historyDateFilter === 'all'
              ? []
              : prev.filter((o) => !deletedIds.has(String(o._id)));
          prevOrderCountRef.current = next.length;
          return next;
        });
        setHistoryOrders([]);
        setHistorySummary({
          totalOrders: 0,
          totalRevenue: 0,
          paidOrders: 0,
          pendingOrders: 0,
          cancelledOrders: 0,
        });
        if (historyDateFilter === 'all') {
          setOrderNotifications([]);
        } else {
          setOrderNotifications((prev) => prev.filter((n) => !deletedIds.has(String(n.id))));
        }
        setBulkDeleteOpen(false);
        setBulkDeleteConfirmText('');
        setHistoryRefreshKey((k) => k + 1);
        flashOwnerSuccess(
          data.message || `Deleted orders for ${scopeLabel}.`
        );
      } catch {
        setOwnerError('Network error while deleting orders.');
      } finally {
        setBulkDeletingOrders(false);
      }
      return;
    }

    const targetKey =
      historyDateFilter === 'today'
        ? getLocalDateKey()
        : historyDateFilter === 'yesterday'
        ? getYesterdayDateKey()
        : historyDateFilter === 'all'
        ? ''
        : historyCustomDate;
    const deletedCount =
      historyDateFilter === 'all'
        ? orders.length
        : orders.filter((o) => getLocalDateKey(o.createdAt) === targetKey).length;
    setOrders((prev) => {
      const next =
        historyDateFilter === 'all'
          ? []
          : prev.filter((o) => getLocalDateKey(o.createdAt) !== targetKey);
      prevOrderCountRef.current = next.filter((o) => !o.hiddenFromKitchen).length;
      return next;
    });
    setBulkDeleteOpen(false);
    setBulkDeleteConfirmText('');
    flashOwnerSuccess(`Deleted ${deletedCount} orders for ${scopeLabel} (preview mode).`);
  };

  const handleClearCompletedOrders = async () => {
    setOwnerError('');
    setConfirmClearCompleted(false);

    if (backendLive) {
      setClearingCompleted(true);
      try {
        const res = await fetch(`${API_BASE}/api/owner/orders/clear-completed`, {
          method: 'POST',
          credentials: 'include',
        });
        if (res.status === 401) {
          handleOwnerUnauthorized();
          return;
        }
        const data = await safeJson(res);
        if (!res.ok) {
          setOwnerError(data.error || 'Failed to clear completed orders.');
          return;
        }
        setOrders((prev) => {
          const next = prev.filter((o) => !isOrderCompletedForClear(o));
          prevOrderCountRef.current = next.length;
          return next;
        });
        setHistoryRefreshKey((k) => k + 1);
        flashOwnerSuccess(
          data.message ||
            'Completed orders cleared from Kitchen and kept safely in Order History.'
        );
      } catch {
        setOwnerError('Network error while clearing completed orders.');
      } finally {
        setClearingCompleted(false);
      }
      return;
    }

    const count = orders.filter(isOrderCompletedForClear).length;
    setOrders((prev) => {
      const updated = prev.map((o) =>
        isOrderCompletedForClear(o)
          ? { ...o, hiddenFromKitchen: true, clearedFromKitchenAt: new Date().toISOString() }
          : o
      );
      prevOrderCountRef.current = updated.filter((o) => !o.hiddenFromKitchen).length;
      return updated;
    });
    flashOwnerSuccess(
      count > 0
        ? `Cleared ${count} completed ${count === 1 ? 'order' : 'orders'} from Kitchen (preview mode). Kept in Order History.`
        : 'No completed (served & paid) orders to clear.'
    );
  };

  const updateOrderStatus = async (orderId, patch) => {
    setOwnerError('');
    const previousOrders = orders;
    setOrders((prev) =>
      prev.map((o) => {
        if (o._id !== orderId) return o;
        const next = { ...o };
        if (patch.kitchenStatus) next.kitchenStatus = patch.kitchenStatus;
        if (patch.paymentStatus) next.payment = { ...next.payment, status: patch.paymentStatus };
        if (typeof patch.tableCleared === 'boolean') next.tableCleared = patch.tableCleared;
        if (patch.resolveAlerts) {
          next.serviceAlerts = (next.serviceAlerts || []).map((a) => ({ ...a, resolved: true }));
        }
        return next;
      })
    );

    if (backendLive) {
      try {
        const res = await fetch(`${API_BASE}/api/owner/orders/${orderId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify(patch),
        });
        if (res.status === 401) {
          handleOwnerUnauthorized();
          return;
        }
        const data = await safeJson(res);
        if (!res.ok) {
          setOrders(previousOrders);
          setOwnerError(data.error || 'Failed to update order.');
          return;
        }
        setOrders((prev) => prev.map((o) => (o._id === orderId ? data : o)));
      } catch {
        setOrders(previousOrders);
        setOwnerError('Network error while updating order.');
      }
    }
  };

  const toggleItemStock = async (itemId) => {
    const target = menuItems.find((m) => m._id === itemId);
    if (!target) return;
    setOwnerError('');
    const previousStock = target.inStock;
    const nextStock = !previousStock;

    setMenuItems((prev) =>
      prev.map((m) => (m._id === itemId ? { ...m, inStock: nextStock, available: nextStock } : m))
    );

    if (backendLive) {
      try {
        const res = await fetch(`${API_BASE}/api/menu/${itemId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ available: nextStock }),
        });
        if (res.status === 401) {
          handleOwnerUnauthorized();
          return;
        }
        const data = await safeJson(res);
        if (!res.ok) {
          setMenuItems((prev) =>
            prev.map((m) =>
              m._id === itemId ? { ...m, inStock: previousStock, available: previousStock } : m
            )
          );
          setOwnerError(data.error || 'Failed to update menu stock.');
        }
      } catch {
        setMenuItems((prev) =>
          prev.map((m) =>
            m._id === itemId ? { ...m, inStock: previousStock, available: previousStock } : m
          )
        );
        setOwnerError('Network error while updating stock.');
      }
    }
  };

  const handleSaveItemPrice = async (item) => {
    const raw = (priceDrafts[item._id] ?? String(item.price)).trim();
    const parsedPrice = Number(raw);
    if (raw === '' || !Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setOwnerError(`Enter a valid non-negative price for ${item.name}.`);
      return;
    }

    setOwnerError('');
    setSavingItemId(item._id);
    const prevPrice = item.price;

    if (backendLive) {
      try {
        const res = await fetch(`${API_BASE}/api/menu/${item._id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ price: parsedPrice }),
        });
        if (res.status === 401) {
          handleOwnerUnauthorized();
          return;
        }
        const data = await safeJson(res);
        if (!res.ok) {
          setOwnerError(data.error || 'Failed to save price.');
          return;
        }
        setMenuItems((prev) => prev.map((m) => (m._id === item._id ? data : m)));
        setPriceDrafts((prev) => ({ ...prev, [item._id]: String(data.price) }));
        flashOwnerSuccess(`Updated price for ${item.name} to ₹${data.price}.`);
      } catch {
        setOwnerError('Network error while saving price.');
      } finally {
        setSavingItemId(null);
      }
      return;
    }

    setMenuItems((prev) =>
      prev.map((m) => (m._id === item._id ? { ...m, price: parsedPrice } : m))
    );
    setPriceDrafts((prev) => ({ ...prev, [item._id]: String(parsedPrice) }));
    setSavingItemId(null);
    if (parsedPrice !== prevPrice) {
      flashOwnerSuccess(`Updated price for ${item.name} to ₹${parsedPrice} (preview mode).`);
    } else {
      flashOwnerSuccess(`Price saved for ${item.name} (preview mode).`);
    }
  };

  const handleAddMenuItem = async (e) => {
    e.preventDefault();
    setOwnerError('');
    const name = newItemName.trim();
    const price = Number(newItemPrice);

    if (!name) {
      setOwnerError('Please enter a menu item name.');
      return;
    }
    if (!Number.isFinite(price) || price < 0) {
      setOwnerError('Please enter a valid non-negative price.');
      return;
    }

    setCreatingMenuItem(true);
    const payload = { name, category: newItemCategory, price, available: newItemAvailable };

    if (backendLive) {
      try {
        const res = await fetch(`${API_BASE}/api/menu`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify(payload),
        });
        if (res.status === 401) {
          handleOwnerUnauthorized();
          return;
        }
        const data = await safeJson(res);
        if (!res.ok) {
          setOwnerError(data.error || 'Failed to add menu item.');
          return;
        }
        setMenuItems((prev) => [...prev, data]);
        setNewItemName('');
        setNewItemPrice('');
        setNewItemAvailable(true);
        flashOwnerSuccess(`Added "${data.name}" (₹${data.price}) to menu.`);
      } catch {
        setOwnerError('Network error while adding menu item.');
      } finally {
        setCreatingMenuItem(false);
      }
      return;
    }

    const localItem = {
      _id: `local-menu-${Date.now()}`,
      name,
      category: newItemCategory,
      price,
      inStock: newItemAvailable,
      available: newItemAvailable,
    };
    setMenuItems((prev) => [...prev, localItem]);
    setNewItemName('');
    setNewItemPrice('');
    setNewItemAvailable(true);
    setCreatingMenuItem(false);
    flashOwnerSuccess(`Added "${name}" (₹${price}) (preview mode).`);
  };

  const handleDeleteMenuItem = async (item) => {
    setOwnerError('');
    setConfirmDeleteMenuItemId(null);
    const prevMenu = menuItems;
    const prevCart = cart;
    setDeletingMenuItemId(item._id);
    setMenuItems((prev) => prev.filter((m) => m._id !== item._id));
    setCart((prev) => prev.filter((c) => c.menuItemId !== item._id));

    if (backendLive) {
      try {
        const res = await fetch(`${API_BASE}/api/menu/${item._id}`, {
          method: 'DELETE',
          credentials: 'include',
        });
        if (res.status === 401) {
          handleOwnerUnauthorized();
          return;
        }
        const data = await safeJson(res);
        if (!res.ok) {
          setMenuItems(prevMenu);
          setCart(prevCart);
          setOwnerError(data.error || 'Failed to delete menu item.');
          return;
        }
        setPriceDrafts((prev) => {
          const next = { ...prev };
          delete next[item._id];
          return next;
        });
        flashOwnerSuccess(`Deleted "${item.name}" from menu.`);
      } catch {
        setMenuItems(prevMenu);
        setCart(prevCart);
        setOwnerError('Network error while deleting menu item.');
      } finally {
        setDeletingMenuItemId(null);
      }
      return;
    }

    setPriceDrafts((prev) => {
      const next = { ...prev };
      delete next[item._id];
      return next;
    });
    setDeletingMenuItemId(null);
    flashOwnerSuccess(`Deleted "${item.name}" from menu (preview mode).`);
  };

  const syncOffersState = (nextList) => {
    setOwnerOffers(nextList);
    setActiveOffers(nextList.filter((o) => o.isActive));
  };

  const handleCreateOffer = async (e) => {
    e.preventDefault();
    setOwnerError('');
    const code = newOfferCode.trim().toUpperCase();
    const title = newOfferTitle.trim();
    const discountValue = Number(newOfferValue);
    const minOrder = newOfferMinOrder === '' ? 0 : Number(newOfferMinOrder);

    if (!/^[A-Z0-9_-]{2,32}$/.test(code)) {
      setOwnerError('Code must be 2–32 characters (letters, numbers, - or _).');
      return;
    }
    if (!title) {
      setOwnerError('Please enter an offer title.');
      return;
    }
    if (!Number.isFinite(discountValue) || discountValue <= 0) {
      setOwnerError('Discount value must be greater than 0.');
      return;
    }
    if (newOfferType === 'percent' && discountValue > 100) {
      setOwnerError('Percent discount cannot exceed 100%.');
      return;
    }
    if (!Number.isFinite(minOrder) || minOrder < 0) {
      setOwnerError('Minimum order must be 0 or greater.');
      return;
    }

    setCreatingOffer(true);
    const payload = {
      code,
      title,
      discountType: newOfferType,
      discountValue,
      minOrder,
      isActive: true,
    };

    if (backendLive) {
      try {
        const res = await fetch(`${API_BASE}/api/offers`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify(payload),
        });
        if (res.status === 401) {
          handleOwnerUnauthorized();
          return;
        }
        const data = await safeJson(res);
        if (!res.ok) {
          setOwnerError(data.error || 'Failed to create offer.');
          return;
        }
        syncOffersState([data, ...ownerOffers]);
        setNewOfferCode('');
        setNewOfferTitle('');
        setNewOfferValue('');
        setNewOfferMinOrder('0');
        flashOwnerSuccess(`Offer "${data.code}" created and activated.`);
      } catch {
        setOwnerError('Network error while creating offer.');
      } finally {
        setCreatingOffer(false);
      }
      return;
    }

    if (ownerOffers.some((o) => o.code === code)) {
      setOwnerError('An offer with this code already exists.');
      setCreatingOffer(false);
      return;
    }
    const localOffer = { _id: `local-offer-${Date.now()}`, ...payload };
    syncOffersState([localOffer, ...ownerOffers]);
    setNewOfferCode('');
    setNewOfferTitle('');
    setNewOfferValue('');
    setNewOfferMinOrder('0');
    setCreatingOffer(false);
    flashOwnerSuccess(`Offer "${code}" created (preview mode).`);
  };

  const handleToggleOfferActive = async (offer) => {
    setOwnerError('');
    const nextActive = !offer.isActive;
    const prevList = ownerOffers;
    syncOffersState(ownerOffers.map((o) => (o._id === offer._id ? { ...o, isActive: nextActive } : o)));

    if (backendLive) {
      try {
        const res = await fetch(`${API_BASE}/api/offers/${offer._id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ isActive: nextActive }),
        });
        if (res.status === 401) {
          handleOwnerUnauthorized();
          return;
        }
        const data = await safeJson(res);
        if (!res.ok) {
          syncOffersState(prevList);
          setOwnerError(data.error || 'Failed to update offer.');
          return;
        }
        syncOffersState(ownerOffers.map((o) => (o._id === offer._id ? data : o)));
        flashOwnerSuccess(`Offer "${offer.code}" ${nextActive ? 'activated' : 'paused'}.`);
      } catch {
        syncOffersState(prevList);
        setOwnerError('Network error while updating offer.');
      }
      return;
    }

    flashOwnerSuccess(`Offer "${offer.code}" ${nextActive ? 'activated' : 'paused'} (preview mode).`);
  };

  const handleDeleteOffer = async (offer) => {
    setOwnerError('');
    const prevList = ownerOffers;
    syncOffersState(ownerOffers.filter((o) => o._id !== offer._id));
    setConfirmDeleteOfferId(null);

    if (backendLive) {
      try {
        const res = await fetch(`${API_BASE}/api/offers/${offer._id}`, {
          method: 'DELETE',
          credentials: 'include',
        });
        if (res.status === 401) {
          handleOwnerUnauthorized();
          return;
        }
        const data = await safeJson(res);
        if (!res.ok) {
          syncOffersState(prevList);
          setOwnerError(data.error || 'Failed to delete offer.');
          return;
        }
        flashOwnerSuccess(`Deleted offer "${offer.code}".`);
      } catch {
        syncOffersState(prevList);
        setOwnerError('Network error while deleting offer.');
      }
      return;
    }

    flashOwnerSuccess(`Deleted offer "${offer.code}" (preview mode).`);
  };

  if (ownerViewActive && ownerLoggedIn) {
    const activeKitchenOrders = orders.filter((o) => !o.hiddenFromKitchen);
    const completedReadyToClearCount = activeKitchenOrders.filter(isOrderCompletedForClear).length;
    const isCustomDateInvalid =
      historyDateFilter === 'custom' && !/^\d{4}-\d{2}-\d{2}$/.test(historyCustomDate);
    const displayedHistoryOrders = isCustomDateInvalid
      ? []
      : backendLive
      ? historyOrders
      : offlineHistory.orders;
    const displayedHistorySummary = isCustomDateInvalid
      ? { totalOrders: 0, totalRevenue: 0, paidOrders: 0, pendingOrders: 0, cancelledOrders: 0 }
      : backendLive
      ? historySummary
      : offlineHistory.summary;
    const displayedHistoryError = isCustomDateInvalid
      ? 'Please select a valid date.'
      : backendLive
      ? historyError
      : '';
    const activeTableMap = Array.from({ length: TOTAL_TABLES }, (_, idx) => idx + 1).map((tNo) => {
      const tableOrders = activeKitchenOrders.filter(
        (o) => o.tableNumber === tNo && !o.tableCleared && o.kitchenStatus !== 'CANCELLED'
      );
      const dueAmount = tableOrders
        .filter((o) => o.payment?.status !== 'PAID')
        .reduce((sum, o) => sum + (o.bill?.grandTotal || 0), 0);
      const openAlerts = tableOrders.flatMap((o) =>
        (o.serviceAlerts || []).filter((a) => !a.resolved).map((a) => a.type)
      );
      return { tableNumber: tNo, tableOrders, dueAmount, openAlerts };
    });

    return (
      <div className="min-h-screen w-full overflow-x-hidden bg-[#14110F] text-[#F5EFEA]">
        <header className="sticky top-0 z-30 w-full border-b-2 border-[#D95B00] bg-[#14110F] px-4 sm:px-8 lg:px-12 py-3">
          <div className="flex w-full items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <BrandLogo size={38} />
              <div className="min-w-0">
                <p className="truncate font-serif text-sm sm:text-base font-bold tracking-wide text-[#E87A24]">
                  SP Waffles &amp; Cafe — Owner Desk
                </p>
                <p className="truncate text-[11px] sm:text-xs text-[#C9B9AC]">
                  {OWNER_CONTACT.name}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <div className="relative" ref={notifPanelRef}>
                <button
                  type="button"
                  onClick={() => setNotifPanelOpen((v) => !v)}
                  aria-label="Order notifications"
                  className="relative flex h-9 w-9 items-center justify-center rounded-full border border-[#D95B00]/60 bg-[#181310] text-[#F5EFEA] hover:border-[#D95B00] hover:text-[#E87A24] transition"
                >
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
                    <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                  </svg>
                  {orderNotifications.filter((n) => !n.read).length > 0 && (
                    <span className="absolute -top-1 -right-1 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#D95B00] px-1 text-[10px] font-extrabold text-white ring-2 ring-[#14110F]">
                      {orderNotifications.filter((n) => !n.read).length > 99
                        ? '99+'
                        : orderNotifications.filter((n) => !n.read).length}
                    </span>
                  )}
                </button>

                {notifPanelOpen && (
                  <div className="absolute right-0 mt-2 w-80 sm:w-96 max-w-[calc(100vw-2rem)] rounded-2xl border border-[#D95B00]/50 bg-[#181310] shadow-2xl z-50 overflow-hidden">
                    <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
                      <div className="min-w-0">
                        <p className="font-serif text-sm font-bold text-[#E87A24]">
                          Order Notifications
                        </p>
                        <p className="text-[11px] text-[#9E8F82]">
                          {orderNotifications.filter((n) => !n.read).length} unread
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleToggleSoundMute}
                          className={`rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
                            soundMuted
                              ? 'border-rose-400/40 bg-rose-500/15 text-rose-200'
                              : 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                          }`}
                        >
                          {soundMuted ? 'Muted' : 'Sound On'}
                        </button>
                        {orderNotifications.some((n) => !n.read) && (
                          <button
                            type="button"
                            onClick={handleMarkAllNotificationsRead}
                            className="rounded-full border border-white/15 bg-[#14110F] px-2.5 py-1 text-[11px] font-semibold text-[#F5EFEA] hover:border-[#D95B00]"
                          >
                            Mark all read
                          </button>
                        )}
                      </div>
                    </div>

                    {(audioBlocked && !soundMuted) && (
                      <div className="flex items-center justify-between gap-2 border-b border-amber-400/25 bg-amber-500/10 px-4 py-2 text-[11px] text-amber-200">
                        <span>Browser blocked autoplay sound.</span>
                        <button
                          type="button"
                          onClick={handleEnableSoundClick}
                          className="shrink-0 rounded-full bg-amber-400 px-2.5 py-0.5 font-bold text-stone-950"
                        >
                          Enable Sound
                        </button>
                      </div>
                    )}

                    {notifPermission === 'default' && (
                      <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-[#14110F] px-4 py-2 text-[11px] text-[#C9B9AC]">
                        <span>Enable desktop alerts when tab is hidden?</span>
                        <button
                          type="button"
                          onClick={handleRequestNotifPermission}
                          className="shrink-0 rounded-full border border-[#D95B00]/60 px-2.5 py-0.5 font-bold text-[#E87A24] hover:bg-[#D95B00] hover:text-white transition"
                        >
                          Allow
                        </button>
                      </div>
                    )}

                    {notifPermission === 'denied' && (
                      <div className="border-b border-white/10 bg-[#14110F] px-4 py-1.5 text-[10px] text-[#9E8F82]">
                        Browser notifications are blocked — in-app alerts still appear here.
                      </div>
                    )}

                    <div className="max-h-72 overflow-y-auto divide-y divide-white/10">
                      {orderNotifications.length === 0 ? (
                        <p className="px-4 py-8 text-center text-xs text-[#9E8F82]">
                          No new order notifications yet.
                        </p>
                      ) : (
                        orderNotifications.map((n) => (
                          <div
                            key={n.id}
                            className={`px-4 py-3 text-xs transition ${
                              n.read ? 'bg-[#181310]' : 'bg-[#D95B00]/10'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  {!n.read && (
                                    <span className="h-2 w-2 shrink-0 rounded-full bg-[#E87A24]" />
                                  )}
                                  <span className="font-bold text-white">{n.orderNumber}</span>
                                  <span className="rounded-full bg-[#D95B00]/25 px-2 py-0.5 text-[10px] font-bold text-[#E87A24]">
                                    Table {n.tableNumber}
                                  </span>
                                </div>
                                <p className="mt-1 text-[11px] text-[#C9B9AC]">
                                  {n.customerName} • ₹{n.grandTotal}
                                </p>
                                <p className="mt-0.5 text-[10px] text-[#9E8F82]">
                                  {formatOrderDateTime(n.createdAt)}
                                </p>
                              </div>
                              {!n.read && (
                                <button
                                  type="button"
                                  onClick={() => handleMarkNotificationRead(n.id)}
                                  className="shrink-0 text-[10px] font-semibold text-[#E87A24] hover:underline"
                                >
                                  Mark read
                                </button>
                              )}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              <button
                onClick={() => setOwnerViewActive(false)}
                className="rounded-full bg-[#D95B00] px-3.5 sm:px-4 py-2 text-xs font-bold text-white hover:bg-[#E87A24] transition"
              >
                Customer Menu
              </button>
              <button
                onClick={() => {
                  if (backendLive) {
                    fetch(`${API_BASE}/api/owner/logout`, {
                      method: 'POST',
                      credentials: 'include',
                    }).catch(() => {});
                  }
                  setOwnerLoggedIn(false);
                  setOwnerViewActive(false);
                  setOwnerTab('orders');
                  setOwnerError('');
                  setOwnerSuccess('');
                  setConfirmDeleteOfferId(null);
                  setConfirmDeleteMenuItemId(null);
                  setConfirmClearCompleted(false);
                  setOrderToDelete(null);
                  setBulkDeleteOpen(false);
                  setBulkDeleteConfirmText('');
                  setNotifPanelOpen(false);
                  setLiveNotifToast(null);
                  ordersInitializedRef.current = false;
                  setHistoryOrders([]);
                  setHistoryError('');
                  setHistoryDateFilter('today');
                  setHistoryCustomDate(getLocalDateKey());
                  setPriceDrafts({});
                  setSettingsEmail('');
                  setSettingsEmailPassword('');
                  setSettingsEmailMsg({ text: '', isError: false });
                  setCurrentPassword('');
                  setNewPassword('');
                  setConfirmNewPassword('');
                  setSettingsPwdMsg({ text: '', isError: false });
                  setOwnerProfile({
                    username: '',
                    email: '',
                    hasEmail: false,
                    ownerName: OWNER_CONTACT.name,
                  });
                  setOrders([]);
                  prevOrderCountRef.current = 0;
                }}
                className="rounded-full border border-[#D95B00]/60 px-3 sm:px-3.5 py-2 text-xs font-semibold text-[#F5EFEA] hover:bg-white/10 transition"
              >
                Lock
              </button>
            </div>
          </div>
        </header>

        <div className="w-full px-4 sm:px-8 lg:px-12 py-5 sm:py-7">
          {liveNotifToast && (
            <div className="mb-4 rounded-2xl border border-[#D95B00] bg-[#D95B00]/20 px-4 py-3 text-xs text-[#F5EFEA] shadow-lg flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-[#D95B00] px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-white">
                  New Order
                </span>
                <span className="font-bold text-white">
                  {liveNotifToast.orderNumber} — Table {liveNotifToast.tableNumber}
                </span>
                <span className="text-[#D8C7B8]">
                  • {liveNotifToast.customerName} (₹{liveNotifToast.grandTotal})
                </span>
                {liveNotifToast.extraCount > 0 && (
                  <span className="text-[#E87A24] font-semibold">
                    +{liveNotifToast.extraCount} more
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setOwnerTab('orders');
                    handleMarkNotificationRead(liveNotifToast.id);
                    setLiveNotifToast(null);
                  }}
                  className="rounded-full bg-[#D95B00] px-3 py-1 text-[11px] font-bold text-white hover:bg-[#E87A24]"
                >
                  View Kitchen
                </button>
                <button
                  type="button"
                  onClick={() => setLiveNotifToast(null)}
                  className="text-[11px] font-semibold text-[#C9B9AC] hover:text-white"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {ownerError && (
            <div className="mb-4 rounded-xl border border-rose-400/40 bg-rose-500/20 px-4 py-2.5 text-xs font-semibold text-rose-200 flex items-center justify-between gap-2">
              <span>{ownerError}</span>
              <button
                type="button"
                onClick={() => setOwnerError('')}
                className="text-rose-100 underline shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {ownerSuccess && (
            <div className="mb-4 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-4 py-2.5 text-xs font-semibold text-emerald-200">
              {ownerSuccess}
            </div>
          )}

          <div className="mb-5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5 sm:gap-2 rounded-2xl lg:rounded-full border border-[#D95B00]/50 bg-[#181310] p-1.5">
            <button
              onClick={() => setOwnerTab('orders')}
              className={`rounded-full py-2.5 px-2 text-xs sm:text-sm font-bold transition ${
                ownerTab === 'orders' ? 'bg-[#D95B00] text-white' : 'text-[#D8C7B8] hover:text-white'
              }`}
            >
              Kitchen ({activeKitchenOrders.filter((o) => o.kitchenStatus !== 'SERVED' && o.kitchenStatus !== 'CANCELLED').length})
            </button>
            <button
              onClick={() => setOwnerTab('tables')}
              className={`rounded-full py-2.5 px-2 text-xs sm:text-sm font-bold transition ${
                ownerTab === 'tables' ? 'bg-[#D95B00] text-white' : 'text-[#D8C7B8] hover:text-white'
              }`}
            >
              Tables (1–{TOTAL_TABLES})
            </button>
            <button
              onClick={() => setOwnerTab('history')}
              className={`rounded-full py-2.5 px-2 text-xs sm:text-sm font-bold transition ${
                ownerTab === 'history' ? 'bg-[#D95B00] text-white' : 'text-[#D8C7B8] hover:text-white'
              }`}
            >
              History
            </button>
            <button
              onClick={() => setOwnerTab('menu')}
              className={`rounded-full py-2.5 px-2 text-xs sm:text-sm font-bold transition ${
                ownerTab === 'menu' ? 'bg-[#D95B00] text-white' : 'text-[#D8C7B8] hover:text-white'
              }`}
            >
              Menu Stock
            </button>
            <button
              onClick={() => setOwnerTab('offers')}
              className={`rounded-full py-2.5 px-2 text-xs sm:text-sm font-bold transition ${
                ownerTab === 'offers' ? 'bg-[#D95B00] text-white' : 'text-[#D8C7B8] hover:text-white'
              }`}
            >
              Offers ({ownerOffers.filter((o) => o.isActive).length})
            </button>
            <button
              onClick={() => setOwnerTab('settings')}
              className={`rounded-full py-2.5 px-2 text-xs sm:text-sm font-bold transition ${
                ownerTab === 'settings' ? 'bg-[#D95B00] text-white' : 'text-[#D8C7B8] hover:text-white'
              }`}
            >
              Settings
            </button>
          </div>

          {ownerTab === 'orders' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-[#D95B00]/30 bg-[#181310] px-4 py-3">
                <div className="text-xs text-[#C9B9AC]">
                  <span className="font-bold text-white">Active Kitchen Orders:</span>{' '}
                  {activeKitchenOrders.length}
                  <span className="mx-2 text-white/25">•</span>
                  <span className="text-emerald-300 font-semibold">
                    {completedReadyToClearCount} completed (served &amp; paid)
                  </span>
                  <p className="mt-0.5 text-[11px] text-[#9E8F82]">
                    Clearing removes only served &amp; paid orders from Kitchen — all records stay saved in Order History.
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {confirmClearCompleted ? (
                    <>
                      <button
                        type="button"
                        disabled={clearingCompleted}
                        onClick={handleClearCompletedOrders}
                        className="rounded-full bg-[#D95B00] px-4 py-2 text-xs font-bold text-white hover:bg-[#E87A24] disabled:opacity-40 transition"
                      >
                        {clearingCompleted
                          ? 'Clearing...'
                          : `Confirm Clear (${completedReadyToClearCount})`}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClearCompleted(false)}
                        className="rounded-full border border-white/20 px-3.5 py-2 text-xs font-semibold text-[#C9B9AC] hover:text-white transition"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={completedReadyToClearCount === 0 || clearingCompleted}
                      onClick={() => setConfirmClearCompleted(true)}
                      className="rounded-full border border-[#D95B00]/60 bg-[#14110F] px-4 py-2 text-xs font-bold text-[#E87A24] hover:bg-[#D95B00] hover:text-white disabled:opacity-40 disabled:hover:bg-[#14110F] disabled:hover:text-[#E87A24] transition"
                    >
                      Clear Completed Orders
                      {completedReadyToClearCount > 0 ? ` (${completedReadyToClearCount})` : ''}
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {activeKitchenOrders.length === 0 ? (
                <div className="md:col-span-2 xl:col-span-3 rounded-2xl border border-[#D95B00]/30 bg-[#181310] p-10 text-center text-sm text-[#C9B9AC]">
                  No active orders on Kitchen. New dine-in orders will appear here, and past orders remain in the History tab.
                </div>
              ) : (
                activeKitchenOrders.map((ord) => {
                  const unresolvedAlerts = (ord.serviceAlerts || []).filter((a) => !a.resolved);
                  return (
                    <div
                      key={ord._id}
                      className="rounded-2xl border border-[#D95B00]/30 bg-[#181310] p-4 shadow"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                        <div className="flex items-center gap-2.5">
                          <span className="rounded-full bg-[#D95B00] px-3 py-1 text-xs font-extrabold text-white">
                            TABLE {ord.tableNumber}
                          </span>
                          <div>
                            <span className="font-bold text-white">{ord.orderNumber}</span>
                            <span className="ml-2 text-xs text-[#C9B9AC]">• {ord.customerName}</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 text-xs font-semibold">
                          <span
                            className={`rounded-full px-2.5 py-1 ${
                              ord.payment?.status === 'PAID'
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-[#D95B00]/20 text-[#E87A24]'
                            }`}
                          >
                            {ord.payment?.method === 'ONLINE_UPI' ? 'UPI' : 'CASH'} •{' '}
                            {ord.payment?.status}
                          </span>
                          <span
                            className={`rounded-full border px-2.5 py-1 ${
                              ord.kitchenStatus === 'CANCELLED'
                                ? 'border-rose-400/50 text-rose-300'
                                : 'border-[#D95B00]/50 text-[#F5EFEA]'
                            }`}
                          >
                            {ord.kitchenStatus}
                          </span>
                        </div>
                      </div>

                      {ord.payment?.method === 'ONLINE_UPI' && ord.payment?.transactionRef && (
                        <div className="mt-2.5 rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-200 break-all">
                          UPI UTR: <strong className="font-mono">{ord.payment.transactionRef}</strong>
                        </div>
                      )}

                      {unresolvedAlerts.length > 0 && (
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-400/40 bg-rose-500/20 px-3 py-2 text-xs text-rose-200">
                          <span>
                            Table {ord.tableNumber} Bell:{' '}
                            {unresolvedAlerts.map((a) => a.type.replace('_', ' ')).join(', ')}
                          </span>
                          <button
                            onClick={() => updateOrderStatus(ord._id, { resolveAlerts: true })}
                            className="rounded-full bg-rose-400 px-3 py-1 font-semibold text-stone-950"
                          >
                            Done
                          </button>
                        </div>
                      )}

                      <ul className="mt-3 space-y-1.5 text-sm">
                        {ord.items.map((item, i) => (
                          <li key={i} className="flex justify-between text-[#F5EFEA]">
                            <span>
                              <strong>{item.qty}x</strong> {item.name}{' '}
                              <span className="text-xs text-[#C9B9AC]">({item.variant})</span>
                            </span>
                            <span>₹{item.lineTotal}</span>
                          </li>
                        ))}
                      </ul>

                      <div className="mt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-t border-white/10 pt-3 text-xs">
                        <div className="text-[#D8C7B8] space-y-0.5">
                          {ord.bill?.discountAmount > 0 && (
                            <p className="text-[11px] text-emerald-300">
                              Subtotal ₹{ord.bill.subtotal} • Offer {ord.bill.offerCode || ''} -₹{ord.bill.discountAmount}
                            </p>
                          )}
                          <p>
                            Total Bill:{' '}
                            <strong className="text-sm text-[#E87A24]">₹{ord.bill?.grandTotal}</strong>
                          </p>
                        </div>

                        <div className="flex flex-wrap gap-2">
                          {ord.payment?.status !== 'PAID' && ord.kitchenStatus !== 'CANCELLED' && (
                            <button
                              onClick={() => updateOrderStatus(ord._id, { paymentStatus: 'PAID' })}
                              className="flex-1 sm:flex-none rounded-full bg-emerald-600 px-4 py-2 font-bold text-white hover:bg-emerald-500"
                            >
                              Mark Paid
                            </button>
                          )}
                          {ord.kitchenStatus === 'NEW' && (
                            <button
                              onClick={() =>
                                updateOrderStatus(ord._id, { kitchenStatus: 'PREPARING' })
                              }
                              className="flex-1 sm:flex-none rounded-full bg-[#D95B00] px-4 py-2 font-bold text-white hover:bg-[#E87A24]"
                            >
                              Start Cooking
                            </button>
                          )}
                          {ord.kitchenStatus === 'PREPARING' && (
                            <button
                              onClick={() => updateOrderStatus(ord._id, { kitchenStatus: 'READY' })}
                              className="flex-1 sm:flex-none rounded-full border border-[#D95B00] bg-[#241914] px-4 py-2 font-bold text-[#E87A24] hover:bg-[#D95B00] hover:text-white"
                            >
                              Mark Ready
                            </button>
                          )}
                          {ord.kitchenStatus === 'READY' && (
                            <button
                              onClick={() => updateOrderStatus(ord._id, { kitchenStatus: 'SERVED' })}
                              className="flex-1 sm:flex-none rounded-full bg-emerald-600 px-4 py-2 font-bold text-white hover:bg-emerald-500"
                            >
                              Served
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setOrderToDelete(ord)}
                            className="rounded-full border border-rose-400/40 bg-rose-500/10 px-3.5 py-2 font-bold text-rose-300 hover:bg-rose-500/20 transition"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
              </div>
            </div>
          )}

          {ownerTab === 'history' && (
            <div className="space-y-5">
              <div className="rounded-2xl border border-[#D95B00]/40 bg-[#181310] p-4 sm:p-5 space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div>
                    <h3 className="font-serif text-lg sm:text-xl font-bold text-[#E87A24]">
                      Order History
                    </h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {[
                      { id: 'today', label: 'Today' },
                      { id: 'custom', label: 'Custom Date' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setHistoryDateFilter(opt.id)}
                        className={`rounded-full px-4 py-2 text-xs font-bold border transition ${
                          historyDateFilter === opt.id
                            ? 'border-[#D95B00] bg-[#D95B00] text-white'
                            : 'border-[#D95B00]/40 bg-[#14110F] text-[#D8C7B8] hover:border-[#D95B00] hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}

                    {historyDateFilter === 'custom' && (
                      <input
                        type="date"
                        value={historyCustomDate}
                        onChange={(e) => setHistoryCustomDate(e.target.value)}
                        aria-label="Select custom order history date"
                        className="rounded-full border border-[#D95B00]/50 bg-[#14110F] px-3.5 py-1.5 text-xs font-semibold text-white focus:border-[#D95B00] focus:outline-none [color-scheme:dark]"
                      />
                    )}

                    <button
                      type="button"
                      onClick={() => setHistoryRefreshKey((k) => k + 1)}
                      disabled={historyLoading}
                      className="rounded-full border border-white/15 bg-[#14110F] px-3.5 py-2 text-xs font-semibold text-[#F5EFEA] hover:border-[#D95B00] disabled:opacity-40 transition"
                    >
                      {historyLoading ? 'Loading...' : 'Refresh'}
                    </button>

                    <button
                      type="button"
                      disabled={
                        isCustomDateInvalid ||
                        historyLoading ||
                        displayedHistorySummary.totalOrders === 0
                      }
                      onClick={() => {
                        setBulkDeleteConfirmText('');
                        setBulkDeleteOpen(true);
                      }}
                      className="rounded-full border border-rose-400/50 bg-rose-500/15 px-3.5 py-2 text-xs font-bold text-rose-300 hover:bg-rose-500/25 disabled:opacity-40 transition"
                    >
                      Delete All ({displayedHistorySummary.totalOrders})
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                  <div className="rounded-xl border border-white/10 bg-[#14110F] p-3.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-[#9E8F82]">
                      Total Orders
                    </p>
                    <p className="mt-1 text-xl font-extrabold text-white">
                      {displayedHistorySummary.totalOrders}
                    </p>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-[#14110F] p-3.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-[#9E8F82]">
                      Paid Revenue
                    </p>
                    <p className="mt-1 text-xl font-extrabold text-[#E87A24]">
                      ₹{displayedHistorySummary.totalRevenue}
                    </p>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-[#14110F] p-3.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-[#9E8F82]">
                      Paid Orders
                    </p>
                    <p className="mt-1 text-xl font-extrabold text-emerald-300">
                      {displayedHistorySummary.paidOrders}
                    </p>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-[#14110F] p-3.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-[#9E8F82]">
                      Pending / Unpaid
                    </p>
                    <p className="mt-1 text-xl font-extrabold text-amber-300">
                      {displayedHistorySummary.pendingOrders}
                    </p>
                  </div>
                </div>
              </div>

              {displayedHistoryError && (
                <div className="rounded-xl border border-rose-400/40 bg-rose-500/20 px-4 py-2.5 text-xs font-semibold text-rose-200">
                  {displayedHistoryError}
                </div>
              )}

              {historyLoading && backendLive ? (
                <div className="rounded-2xl border border-[#D95B00]/30 bg-[#181310] p-10 text-center text-sm text-[#C9B9AC]">
                  Loading order history...
                </div>
              ) : displayedHistoryOrders.length === 0 ? (
                <div className="rounded-2xl border border-[#D95B00]/30 bg-[#181310] p-10 text-center text-sm text-[#C9B9AC]">
                  No orders found for{' '}
                  {historyDateFilter === 'today'
                    ? 'today'
                    : historyCustomDate || 'the selected date'}
                  .
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {displayedHistoryOrders.map((ord) => (
                    <div
                      key={ord._id}
                      className="rounded-2xl border border-[#D95B00]/30 bg-[#181310] p-4 shadow flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-white/10 pb-3">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded-full bg-[#D95B00] px-2.5 py-0.5 text-[11px] font-extrabold text-white">
                                TABLE {ord.tableNumber}
                              </span>
                              <span className="font-bold text-sm text-white">
                                {ord.orderNumber}
                              </span>
                            </div>
                            <p className="text-xs text-[#F5EFEA]">
                              Customer:{' '}
                              <span className="font-semibold text-white">
                                {ord.customerName || 'Guest'}
                              </span>
                            </p>
                            <p className="text-[11px] text-[#9E8F82]">
                              {formatOrderDateTime(ord.createdAt)}
                            </p>
                          </div>

                          <div className="flex flex-col items-end gap-1.5 text-[11px] font-semibold">
                            <span
                              className={`rounded-full px-2.5 py-0.5 ${
                                ord.payment?.status === 'PAID'
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : 'bg-[#D95B00]/20 text-[#E87A24]'
                              }`}
                            >
                              {ord.payment?.method === 'ONLINE_UPI' ? 'UPI' : 'CASH'} •{' '}
                              {ord.payment?.status || 'PENDING'}
                            </span>
                            <span
                              className={`rounded-full border px-2.5 py-0.5 ${
                                ord.kitchenStatus === 'CANCELLED'
                                  ? 'border-rose-400/50 text-rose-300'
                                  : ord.kitchenStatus === 'SERVED'
                                  ? 'border-emerald-400/40 text-emerald-300'
                                  : 'border-[#D95B00]/50 text-[#F5EFEA]'
                              }`}
                            >
                              {ord.kitchenStatus}
                            </span>
                          </div>
                        </div>

                        <ul className="mt-3 space-y-1.5 text-sm">
                          {(ord.items || []).map((item, i) => (
                            <li key={i} className="flex justify-between gap-2 text-[#F5EFEA]">
                              <span className="min-w-0">
                                <strong>{item.qty}x</strong> {item.name}{' '}
                                <span className="text-xs text-[#C9B9AC]">({item.variant})</span>
                              </span>
                              <span className="shrink-0">₹{item.lineTotal}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3 text-xs">
                        <div className="text-[#D8C7B8] space-y-0.5">
                          {ord.bill?.discountAmount > 0 && (
                            <p className="text-[11px] text-emerald-300">
                              Subtotal ₹{ord.bill.subtotal} • Offer {ord.bill.offerCode || ''} -₹
                              {ord.bill.discountAmount}
                            </p>
                          )}
                          <p>
                            Total:{' '}
                            <strong className="text-sm text-[#E87A24]">
                              ₹{ord.bill?.grandTotal ?? 0}
                            </strong>
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          {ord.hiddenFromKitchen && (
                            <span className="rounded-full border border-white/15 bg-[#14110F] px-2.5 py-1 text-[10px] font-semibold text-[#C9B9AC]">
                              Cleared from Kitchen
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => setOrderToDelete(ord)}
                            className="rounded-full border border-rose-400/40 bg-rose-500/10 px-3 py-1 text-[11px] font-bold text-rose-300 hover:bg-rose-500/20 transition"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {ownerTab === 'tables' && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
              {activeTableMap.map((t) => {
                const occupied = t.tableOrders.length > 0;
                return (
                  <div
                    key={t.tableNumber}
                    className={`rounded-2xl border p-3.5 ${
                      occupied
                        ? 'border-[#D95B00] bg-[#181310]'
                        : 'border-white/15 bg-[#181310]/60'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-base font-extrabold text-white">
                        Table {t.tableNumber}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          occupied
                            ? 'bg-[#D95B00] text-white'
                            : 'bg-emerald-500/20 text-emerald-300'
                        }`}
                      >
                        {occupied ? 'ACTIVE' : 'FREE'}
                      </span>
                    </div>
                    <p className="mt-2 text-xs text-[#C9B9AC]">Orders: {t.tableOrders.length}</p>
                    <p className="text-xs font-semibold text-[#E87A24]">Due: ₹{t.dueAmount}</p>
                    {occupied && (
                      <button
                        onClick={() =>
                          t.tableOrders.forEach((o) =>
                            updateOrderStatus(o._id, {
                              tableCleared: true,
                              paymentStatus: 'PAID',
                              kitchenStatus: 'SERVED',
                            })
                          )
                        }
                        className="mt-3 w-full rounded-full bg-[#D95B00] py-2 text-xs font-bold text-white hover:bg-[#E87A24]"
                      >
                        Settle &amp; Clear
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {ownerTab === 'menu' && (
            <div className="space-y-6">
              <form
                onSubmit={handleAddMenuItem}
                className="rounded-2xl border border-[#D95B00]/40 bg-[#181310] p-4 sm:p-5 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-serif text-base sm:text-lg font-bold text-[#E87A24]">
                    Add New Menu Item
                  </h3>
                  <span className="text-[11px] text-[#C9B9AC]">
                    {menuItems.length} items on menu
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
                  <div className="lg:col-span-4">
                    <label className="block text-[11px] font-semibold text-[#C9B9AC] mb-1">
                      Item Name
                    </label>
                    <input
                      type="text"
                      value={newItemName}
                      onChange={(e) => setNewItemName(e.target.value)}
                      placeholder="e.g., Belgian Dark Waffle"
                      required
                      className="w-full rounded-xl border border-white/15 bg-[#14110F] px-3 py-2 text-sm text-white placeholder-stone-500 focus:border-[#D95B00] focus:outline-none"
                    />
                  </div>
                  <div className="lg:col-span-3">
                    <label className="block text-[11px] font-semibold text-[#C9B9AC] mb-1">
                      Category
                    </label>
                    <select
                      value={newItemCategory}
                      onChange={(e) => setNewItemCategory(e.target.value)}
                      className="w-full rounded-xl border border-white/15 bg-[#14110F] px-3 py-2 text-sm text-white focus:border-[#D95B00] focus:outline-none"
                    >
                      {MENU_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="lg:col-span-2">
                    <label className="block text-[11px] font-semibold text-[#C9B9AC] mb-1">
                      Price (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={newItemPrice}
                      onChange={(e) => setNewItemPrice(e.target.value)}
                      placeholder="120"
                      required
                      className="w-full rounded-xl border border-white/15 bg-[#14110F] px-3 py-2 text-sm text-white placeholder-stone-500 focus:border-[#D95B00] focus:outline-none"
                    />
                  </div>
                  <div className="lg:col-span-3 flex items-center gap-3">
                    <label className="flex items-center gap-2 text-xs font-semibold text-[#F5EFEA] cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        checked={newItemAvailable}
                        onChange={(e) => setNewItemAvailable(e.target.checked)}
                        className="h-4 w-4 accent-[#D95B00]"
                      />
                      Available
                    </label>
                    <button
                      type="submit"
                      disabled={creatingMenuItem}
                      className="flex-1 rounded-full bg-[#D95B00] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#E87A24] disabled:opacity-40 transition"
                    >
                      {creatingMenuItem ? 'Adding...' : 'Add Item'}
                    </button>
                  </div>
                </div>
              </form>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {menuItems.map((item) => {
                  const draftValue = priceDrafts[item._id] ?? String(item.price);
                  const isDirty = Number(draftValue) !== Number(item.price);
                  return (
                    <div
                      key={item._id}
                      className="rounded-xl border border-[#D95B00]/25 bg-[#181310] p-3.5 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-white">{item.name}</p>
                          <p className="text-xs text-[#C9B9AC]">
                            {item.category}
                            {item.variants && item.variants.length > 0 ? ' • Base price' : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => toggleItemStock(item._id)}
                          className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-bold border transition ${
                            item.inStock
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/40'
                              : 'bg-[#D95B00]/20 text-[#E87A24] border-[#D95B00]'
                          }`}
                        >
                          {item.inStock ? 'In Stock' : 'Sold Out'}
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-2.5">
                        <label className="text-[11px] font-semibold text-[#C9B9AC] shrink-0">
                          Price ₹
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={draftValue}
                          onChange={(e) =>
                            setPriceDrafts((prev) => ({ ...prev, [item._id]: e.target.value }))
                          }
                          aria-label={`Price for ${item.name}`}
                          className="w-20 rounded-lg border border-white/15 bg-[#14110F] px-2.5 py-1.5 text-xs font-bold text-white focus:border-[#D95B00] focus:outline-none"
                        />
                        <div className="ml-auto flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={
                              savingItemId === item._id ||
                              draftValue.trim() === '' ||
                              !isDirty
                            }
                            onClick={() => handleSaveItemPrice(item)}
                            className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                              isDirty
                                ? 'bg-[#D95B00] text-white hover:bg-[#E87A24]'
                                : 'border border-white/15 bg-[#14110F] text-[#C9B9AC] opacity-60'
                            }`}
                          >
                            {savingItemId === item._id ? 'Saving...' : 'Save'}
                          </button>

                          {confirmDeleteMenuItemId === item._id ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={deletingMenuItemId === item._id}
                                onClick={() => handleDeleteMenuItem(item)}
                                className="rounded-full bg-rose-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-rose-500 disabled:opacity-50"
                              >
                                {deletingMenuItemId === item._id ? '...' : 'Confirm'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteMenuItemId(null)}
                                className="rounded-full border border-white/20 px-2.5 py-1.5 text-[11px] font-semibold text-[#C9B9AC] hover:text-white"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteMenuItemId(item._id)}
                              aria-label={`Delete ${item.name}`}
                              className="rounded-full border border-rose-400/40 bg-rose-500/10 px-3 py-1.5 text-[11px] font-bold text-rose-300 hover:bg-rose-500/20 transition"
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {ownerTab === 'offers' && (
            <div className="space-y-6">
              <form
                onSubmit={handleCreateOffer}
                className="rounded-2xl border border-[#D95B00]/40 bg-[#181310] p-4 sm:p-5 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-serif text-base sm:text-lg font-bold text-[#E87A24]">
                    Create Discount / Offer Code
                  </h3>
                  <span className="text-[11px] text-[#C9B9AC]">
                    Applied on subtotal before payment (No GST)
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
                  <div className="lg:col-span-2">
                    <label className="block text-[11px] font-semibold text-[#C9B9AC] mb-1">
                      Offer Code
                    </label>
                    <input
                      type="text"
                      value={newOfferCode}
                      onChange={(e) => setNewOfferCode(e.target.value.toUpperCase())}
                      placeholder="WAFFLE15"
                      required
                      maxLength={32}
                      className="w-full rounded-xl border border-white/15 bg-[#14110F] px-3 py-2 text-sm font-mono uppercase text-white placeholder-stone-500 focus:border-[#D95B00] focus:outline-none"
                    />
                  </div>
                  <div className="lg:col-span-3">
                    <label className="block text-[11px] font-semibold text-[#C9B9AC] mb-1">
                      Offer Title
                    </label>
                    <input
                      type="text"
                      value={newOfferTitle}
                      onChange={(e) => setNewOfferTitle(e.target.value)}
                      placeholder="15% Off Weekend Treat"
                      required
                      maxLength={100}
                      className="w-full rounded-xl border border-white/15 bg-[#14110F] px-3 py-2 text-sm text-white placeholder-stone-500 focus:border-[#D95B00] focus:outline-none"
                    />
                  </div>
                  <div className="lg:col-span-2">
                    <label className="block text-[11px] font-semibold text-[#C9B9AC] mb-1">
                      Type
                    </label>
                    <select
                      value={newOfferType}
                      onChange={(e) => setNewOfferType(e.target.value)}
                      className="w-full rounded-xl border border-white/15 bg-[#14110F] px-3 py-2 text-sm text-white focus:border-[#D95B00] focus:outline-none"
                    >
                      <option value="percent">Percent (%)</option>
                      <option value="flat">Flat (₹)</option>
                    </select>
                  </div>
                  <div className="lg:col-span-1">
                    <label className="block text-[11px] font-semibold text-[#C9B9AC] mb-1">
                      Value
                    </label>
                    <input
                      type="number"
                      min="1"
                      max={newOfferType === 'percent' ? '100' : undefined}
                      step="1"
                      value={newOfferValue}
                      onChange={(e) => setNewOfferValue(e.target.value)}
                      placeholder={newOfferType === 'percent' ? '10' : '30'}
                      required
                      className="w-full rounded-xl border border-white/15 bg-[#14110F] px-3 py-2 text-sm text-white placeholder-stone-500 focus:border-[#D95B00] focus:outline-none"
                    />
                  </div>
                  <div className="lg:col-span-2">
                    <label className="block text-[11px] font-semibold text-[#C9B9AC] mb-1">
                      Min Order (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={newOfferMinOrder}
                      onChange={(e) => setNewOfferMinOrder(e.target.value)}
                      placeholder="0"
                      className="w-full rounded-xl border border-white/15 bg-[#14110F] px-3 py-2 text-sm text-white placeholder-stone-500 focus:border-[#D95B00] focus:outline-none"
                    />
                  </div>
                  <div className="lg:col-span-2">
                    <button
                      type="submit"
                      disabled={creatingOffer}
                      className="w-full rounded-full bg-[#D95B00] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#E87A24] disabled:opacity-40 transition"
                    >
                      {creatingOffer ? 'Creating...' : 'Create Offer'}
                    </button>
                  </div>
                </div>
              </form>

              {ownerOffers.length === 0 ? (
                <div className="rounded-2xl border border-[#D95B00]/30 bg-[#181310] p-10 text-center text-sm text-[#C9B9AC]">
                  No offers created yet. Use the form above to add a discount code.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {ownerOffers.map((offer) => (
                    <div
                      key={offer._id}
                      className={`rounded-2xl border p-4 space-y-3 ${
                        offer.isActive
                          ? 'border-[#D95B00]/60 bg-[#181310]'
                          : 'border-white/15 bg-[#181310]/60'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-sm font-extrabold tracking-wide text-[#E87A24]">
                              {offer.code}
                            </span>
                            <span className="rounded-full bg-[#D95B00]/20 px-2 py-0.5 text-[10px] font-bold text-[#F5EFEA]">
                              {formatOfferTag(offer)}
                            </span>
                          </div>
                          <p className="mt-1 text-sm font-semibold text-white">{offer.title}</p>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                            offer.isActive
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-stone-500/20 text-stone-300'
                          }`}
                        >
                          {offer.isActive ? 'ACTIVE' : 'PAUSED'}
                        </span>
                      </div>

                      <p className="text-xs text-[#C9B9AC]">
                        Minimum Order:{' '}
                        <strong className="text-[#F5EFEA]">
                          {Number(offer.minOrder) > 0 ? `₹${offer.minOrder}` : 'No minimum'}
                        </strong>
                      </p>

                      <div className="flex items-center gap-2 border-t border-white/10 pt-3">
                        <button
                          type="button"
                          onClick={() => handleToggleOfferActive(offer)}
                          className={`flex-1 rounded-full py-2 text-xs font-bold border transition ${
                            offer.isActive
                              ? 'border-amber-400/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                              : 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                          }`}
                        >
                          {offer.isActive ? 'Pause' : 'Activate'}
                        </button>
                        {confirmDeleteOfferId === offer._id ? (
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleDeleteOffer(offer)}
                              className="rounded-full bg-rose-600 px-3 py-2 text-xs font-bold text-white hover:bg-rose-500"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteOfferId(null)}
                              className="rounded-full border border-white/20 px-3 py-2 text-xs font-semibold text-[#C9B9AC]"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteOfferId(offer._id)}
                            className="rounded-full border border-rose-400/40 bg-rose-500/10 px-4 py-2 text-xs font-bold text-rose-300 hover:bg-rose-500/20 transition"
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {ownerTab === 'settings' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Account Profile & Recovery Email Card */}
              <div className="rounded-2xl border border-[#D95B00]/40 bg-[#181310] p-5 sm:p-6 space-y-5">
                <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-4">
                  <div>
                    <h3 className="font-serif text-lg font-bold text-[#E87A24]">
                      Account &amp; Recovery Email
                    </h3>
                    <p className="mt-1 text-xs text-[#C9B9AC]">
                      Register your email to enable login by email and OTP recovery for forgotten
                      passwords or usernames.
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold border ${
                      ownerProfile.hasEmail
                        ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300'
                        : 'border-amber-400/40 bg-amber-500/15 text-amber-300'
                    }`}
                  >
                    {ownerProfile.hasEmail ? 'EMAIL SET' : 'NOT SET'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-white/10 bg-[#14110F] p-3.5 text-xs">
                  <div>
                    <p className="text-[#9E8F82] uppercase tracking-wide text-[10px] font-semibold">
                      Owner Name
                    </p>
                    <p className="mt-0.5 font-semibold text-white">
                      {ownerProfile.ownerName || OWNER_CONTACT.name}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#9E8F82] uppercase tracking-wide text-[10px] font-semibold">
                      Username
                    </p>
                    <p className="mt-0.5 font-mono font-bold text-[#E87A24]">
                      {ownerProfile.username || 'owner'}
                    </p>
                  </div>
                  <div className="sm:col-span-2">
                    <p className="text-[#9E8F82] uppercase tracking-wide text-[10px] font-semibold">
                      Current Registered Email
                    </p>
                    <p className="mt-0.5 font-medium text-[#F5EFEA] break-all">
                      {ownerProfile.email || 'No recovery email registered yet.'}
                    </p>
                  </div>
                </div>

                <form onSubmit={handleRegisterEmail} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-[#F5EFEA] mb-1">
                      {ownerProfile.hasEmail ? 'Update Recovery Email' : 'Register Recovery Email'}
                    </label>
                    <input
                      type="email"
                      value={settingsEmail}
                      onChange={(e) => setSettingsEmail(e.target.value)}
                      placeholder="owner@example.com"
                      required
                      className="w-full rounded-xl border border-white/15 bg-[#14110F] px-3 py-2.5 text-sm text-white placeholder-stone-500 focus:border-[#D95B00] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#F5EFEA] mb-1">
                      Confirm with Current Password
                    </label>
                    <div className="relative">
                      <input
                        type={showEmailConfirmPwd ? 'text' : 'password'}
                        autoComplete="current-password"
                        value={settingsEmailPassword}
                        onChange={(e) => setSettingsEmailPassword(e.target.value)}
                        placeholder="Enter current password"
                        required
                        className="w-full rounded-xl border border-white/15 bg-[#14110F] px-3 py-2.5 pr-10 text-sm text-white placeholder-stone-500 focus:border-[#D95B00] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowEmailConfirmPwd((v) => !v)}
                        aria-label="Toggle password visibility"
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#C9B9AC] hover:text-white"
                      >
                        <PasswordToggleIcon visible={showEmailConfirmPwd} />
                      </button>
                    </div>
                  </div>

                  {settingsEmailMsg.text && (
                    <p
                      className={`rounded-lg px-3 py-2 text-xs font-semibold border ${
                        settingsEmailMsg.isError
                          ? 'border-rose-400/40 bg-rose-500/20 text-rose-200'
                          : 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                      }`}
                    >
                      {settingsEmailMsg.text}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={savingEmail}
                    className="w-full sm:w-auto rounded-full bg-[#D95B00] px-6 py-2.5 text-xs font-bold text-white hover:bg-[#E87A24] disabled:opacity-40 transition"
                  >
                    {savingEmail ? 'Saving Email...' : 'Save Recovery Email'}
                  </button>
                </form>
              </div>

              {/* Change Password Card */}
              <div className="rounded-2xl border border-[#D95B00]/40 bg-[#181310] p-5 sm:p-6 space-y-5">
                <div className="border-b border-white/10 pb-4">
                  <h3 className="font-serif text-lg font-bold text-[#E87A24]">Change Password</h3>
                  <p className="mt-1 text-xs text-[#C9B9AC]">
                    Update your admin password securely. Changing your password automatically signs
                    out any other active devices.
                  </p>
                </div>

                <form onSubmit={handleChangePassword} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-[#F5EFEA] mb-1">
                      Current Password
                    </label>
                    <div className="relative">
                      <input
                        type={showChangeCurrentPwd ? 'text' : 'password'}
                        autoComplete="current-password"
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        placeholder="Enter current password"
                        required
                        className="w-full rounded-xl border border-white/15 bg-[#14110F] px-3 py-2.5 pr-10 text-sm text-white placeholder-stone-500 focus:border-[#D95B00] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowChangeCurrentPwd((v) => !v)}
                        aria-label="Toggle current password visibility"
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#C9B9AC] hover:text-white"
                      >
                        <PasswordToggleIcon visible={showChangeCurrentPwd} />
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#F5EFEA] mb-1">
                      New Password
                    </label>
                    <div className="relative">
                      <input
                        type={showChangeNewPwd ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="At least 8 characters"
                        required
                        className="w-full rounded-xl border border-white/15 bg-[#14110F] px-3 py-2.5 pr-10 text-sm text-white placeholder-stone-500 focus:border-[#D95B00] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowChangeNewPwd((v) => !v)}
                        aria-label="Toggle new password visibility"
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#C9B9AC] hover:text-white"
                      >
                        <PasswordToggleIcon visible={showChangeNewPwd} />
                      </button>
                    </div>
                    <p className="mt-1 text-[11px] text-[#9E8F82]">
                      Minimum 8 characters with at least one letter and one number.
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#F5EFEA] mb-1">
                      Confirm New Password
                    </label>
                    <div className="relative">
                      <input
                        type={showChangeConfirmPwd ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={confirmNewPassword}
                        onChange={(e) => setConfirmNewPassword(e.target.value)}
                        placeholder="Re-enter new password"
                        required
                        className="w-full rounded-xl border border-white/15 bg-[#14110F] px-3 py-2.5 pr-10 text-sm text-white placeholder-stone-500 focus:border-[#D95B00] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowChangeConfirmPwd((v) => !v)}
                        aria-label="Toggle confirm password visibility"
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#C9B9AC] hover:text-white"
                      >
                        <PasswordToggleIcon visible={showChangeConfirmPwd} />
                      </button>
                    </div>
                  </div>

                  {settingsPwdMsg.text && (
                    <p
                      className={`rounded-lg px-3 py-2 text-xs font-semibold border ${
                        settingsPwdMsg.isError
                          ? 'border-rose-400/40 bg-rose-500/20 text-rose-200'
                          : 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                      }`}
                    >
                      {settingsPwdMsg.text}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={changingPassword}
                    className="w-full sm:w-auto rounded-full bg-[#D95B00] px-6 py-2.5 text-xs font-bold text-white hover:bg-[#E87A24] disabled:opacity-40 transition"
                  >
                    {changingPassword ? 'Updating Password...' : 'Update Password'}
                  </button>
                </form>
              </div>
            </div>
          )}
        </div>

        {orderToDelete && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
            <div className="w-full max-w-sm rounded-2xl border border-rose-400/50 bg-[#181310] p-6 text-[#F5EFEA] shadow-2xl space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-serif text-lg font-bold text-rose-300">
                  Delete Order Permanently?
                </h3>
                <button
                  type="button"
                  onClick={() => setOrderToDelete(null)}
                  disabled={deletingOrder}
                  className="text-xs text-[#C9B9AC] hover:text-white"
                >
                  Cancel
                </button>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#14110F] p-3.5 text-xs space-y-1">
                <p>
                  Order: <strong className="text-white">{orderToDelete.orderNumber}</strong>
                </p>
                <p>
                  Table: <strong className="text-[#E87A24]">Table {orderToDelete.tableNumber}</strong>
                </p>
                <p>
                  Customer:{' '}
                  <strong className="text-white">{orderToDelete.customerName || 'Guest'}</strong>
                </p>
                <p>
                  Total:{' '}
                  <strong className="text-[#E87A24]">
                    ₹{orderToDelete.bill?.grandTotal ?? 0}
                  </strong>
                </p>
              </div>

              <p className="text-xs text-rose-200 leading-relaxed">
                This will permanently delete this order from MongoDB and cannot be undone. To only
                hide served &amp; paid orders from Kitchen, use{' '}
                <strong className="text-white">Clear Completed Orders</strong> instead.
              </p>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={deletingOrder}
                  onClick={() => setOrderToDelete(null)}
                  className="rounded-full border border-white/20 px-4 py-2 text-xs font-semibold text-[#C9B9AC] hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deletingOrder}
                  onClick={handleConfirmDeleteOrder}
                  className="rounded-full bg-rose-600 px-5 py-2 text-xs font-bold text-white hover:bg-rose-500 disabled:opacity-50 transition"
                >
                  {deletingOrder ? 'Deleting...' : 'Permanently Delete'}
                </button>
              </div>
            </div>
          </div>
        )}

        {bulkDeleteOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
            <div className="w-full max-w-md rounded-2xl border border-rose-400/50 bg-[#181310] p-6 text-[#F5EFEA] shadow-2xl space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-serif text-lg font-bold text-rose-300">
                  Delete Orders — {getHistoryScopeLabel(historyDateFilter, historyCustomDate)}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setBulkDeleteOpen(false);
                    setBulkDeleteConfirmText('');
                  }}
                  disabled={bulkDeletingOrders}
                  className="text-xs text-[#C9B9AC] hover:text-white"
                >
                  Cancel
                </button>
              </div>

              <div className="rounded-xl border border-rose-400/30 bg-rose-500/10 p-3.5 text-xs space-y-1.5 text-rose-100">
                <p>
                  You are about to permanently delete{' '}
                  <strong className="text-white">
                    {displayedHistorySummary.totalOrders}{' '}
                    {displayedHistorySummary.totalOrders === 1 ? 'order' : 'orders'}
                  </strong>{' '}
                  matching{' '}
                  <strong className="text-white">
                    {getHistoryScopeLabel(historyDateFilter, historyCustomDate)}
                  </strong>
                  .
                </p>
                <p className="text-[11px] text-rose-200">
                  This action permanently removes these records from MongoDB and cannot be undone.
                  Orders outside this date range will not be affected.
                </p>
              </div>

              {historyDateFilter === 'all' && (
                <div>
                  <label className="block text-xs font-semibold text-[#F5EFEA] mb-1.5">
                    Extra confirmation: type{' '}
                    <span className="font-mono text-rose-300">DELETE ALL</span> to continue
                  </label>
                  <input
                    type="text"
                    value={bulkDeleteConfirmText}
                    onChange={(e) => setBulkDeleteConfirmText(e.target.value.toUpperCase())}
                    placeholder="DELETE ALL"
                    className="w-full rounded-xl border border-rose-400/40 bg-[#14110F] px-3 py-2.5 text-sm font-mono uppercase text-white placeholder-stone-500 focus:border-rose-400 focus:outline-none"
                  />
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={bulkDeletingOrders}
                  onClick={() => {
                    setBulkDeleteOpen(false);
                    setBulkDeleteConfirmText('');
                  }}
                  className="rounded-full border border-white/20 px-4 py-2 text-xs font-semibold text-[#C9B9AC] hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={
                    bulkDeletingOrders ||
                    displayedHistorySummary.totalOrders === 0 ||
                    (historyDateFilter === 'all' &&
                      bulkDeleteConfirmText.trim() !== 'DELETE ALL')
                  }
                  onClick={handleConfirmBulkDeleteOrders}
                  className="rounded-full bg-rose-600 px-5 py-2 text-xs font-bold text-white hover:bg-rose-500 disabled:opacity-40 transition"
                >
                  {bulkDeletingOrders
                    ? 'Deleting...'
                    : `Delete ${displayedHistorySummary.totalOrders} ${
                        displayedHistorySummary.totalOrders === 1 ? 'Order' : 'Orders'
                      }`}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div id="home" className="min-h-screen w-full overflow-x-hidden bg-[#14110F] pb-20 sm:pb-0 text-[#F5EFEA]">
      <header className="sticky top-0 z-30 w-full border-b-2 border-[#D95B00] bg-[#14110F]/95 backdrop-blur-sm text-[#F5EFEA]">
        <div className="flex w-full items-center justify-between px-4 sm:px-8 lg:px-12 py-3">
          <a href="#home" className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <BrandLogo size={38} />
            <span className="truncate font-serif text-base sm:text-xl font-bold tracking-tight text-[#E87A24]">
              SP Waffles &amp; Cafe
            </span>
          </a>

          <div className="flex items-center gap-2 sm:gap-6">
            <nav className="hidden md:flex items-center gap-7 text-sm font-semibold text-white">
              <a href="#home" className="hover:text-[#E87A24] transition">
                Home
              </a>
              <a href="#menu" className="hover:text-[#E87A24] transition">
                Menu
              </a>
              <a href="#about" className="hover:text-[#E87A24] transition">
                About
              </a>
            </nav>

            <button
              type="button"
              onClick={() => setCheckoutOpen(true)}
              aria-label="Open Cart"
              className="relative flex items-center gap-2 rounded-full border border-[#D95B00]/50 bg-[#181310] px-3 py-2 text-white hover:border-[#D95B00] hover:text-[#E87A24] transition cursor-pointer"
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="9" cy="21" r="1" />
                <circle cx="20" cy="21" r="1" />
                <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
              </svg>
              <span className="hidden sm:inline text-xs font-bold">
                {totalCartCount > 0 ? `₹${grandTotal}` : 'Cart'}
              </span>
              <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#D95B00] px-1 text-[11px] font-extrabold text-white">
                {totalCartCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              aria-label="Toggle Menu"
              className="flex md:hidden items-center justify-center rounded-full border border-white/15 bg-[#181310] p-2.5 text-white hover:border-[#D95B00] transition"
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                {mobileNavOpen ? (
                  <path d="M18 6 6 18M6 6l12 12" />
                ) : (
                  <>
                    <line x1="3" y1="6" x2="21" y2="6" />
                    <line x1="3" y1="12" x2="21" y2="12" />
                    <line x1="3" y1="18" x2="21" y2="18" />
                  </>
                )}
              </svg>
            </button>
          </div>
        </div>

        {mobileNavOpen && (
          <nav className="md:hidden w-full border-t border-white/10 bg-[#181310] px-4 py-3 flex flex-col gap-1 text-sm font-semibold">
            <a
              href="#home"
              onClick={() => setMobileNavOpen(false)}
              className="rounded-xl px-3 py-2.5 text-white hover:bg-[#241914] hover:text-[#E87A24]"
            >
              Home
            </a>
            <a
              href="#menu"
              onClick={() => setMobileNavOpen(false)}
              className="rounded-xl px-3 py-2.5 text-white hover:bg-[#241914] hover:text-[#E87A24]"
            >
              Menu
            </a>
            <a
              href="#about"
              onClick={() => setMobileNavOpen(false)}
              className="rounded-xl px-3 py-2.5 text-white hover:bg-[#241914] hover:text-[#E87A24]"
            >
              About Us &amp; Contact
            </a>
          </nav>
        )}
      </header>

      <section className="relative w-full overflow-hidden border-b border-white/10">
        <CafeHeroBackdrop />
        <div className="relative flex min-h-[calc(100dvh-64px)] w-full flex-col items-center justify-center px-4 sm:px-8 lg:px-12 py-12 text-center">
          <h1 className="max-w-4xl font-serif text-3xl sm:text-5xl lg:text-6xl font-bold leading-tight tracking-tight text-white drop-shadow-md">
            Premium Waffles &amp; Extraordinary Coffee
          </h1>
          <p className="mt-4 max-w-2xl text-sm sm:text-base lg:text-lg text-[#F3EAE0] leading-relaxed drop-shadow">
            Treat yourself to the rich, decadent flavors of our freshly baked waffles and expertly
            crafted beverages.
          </p>
          <div className="mt-7 sm:mt-8 flex w-full sm:w-auto flex-col sm:flex-row items-center justify-center gap-3">
            <a
              href="#menu"
              className="w-full sm:w-auto rounded-full bg-[#D95B00] px-9 py-3.5 text-sm sm:text-base font-bold text-white shadow-lg hover:bg-[#E87A24] transition"
            >
              Order Now
            </a>
            {confirmedOrder && (
              <button
                onClick={() => setCheckoutOpen(true)}
                className="w-full sm:w-auto rounded-full border border-[#D95B00] bg-[#14110F]/90 px-6 py-3.5 text-xs sm:text-sm font-semibold text-[#E87A24] hover:bg-[#241914] transition"
              >
                Order #{confirmedOrder.orderNumber} • Table {confirmedOrder.tableNumber}
              </button>
            )}
          </div>
        </div>
      </section>

      <section id="menu" className="w-full bg-[#14110F] px-4 sm:px-8 lg:px-12 py-10 sm:py-14">
        <div className="w-full">
          <div className="mb-5 sm:mb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <h2 className="font-serif text-2xl sm:text-3xl font-bold text-[#E87A24]">Our Menu</h2>
              <p className="mt-1 text-xs sm:text-sm text-[#C9B9AC]">
                Select your favorite treats and add them to cart.
              </p>
            </div>
            <span className="text-xs font-semibold text-[#C9B9AC]">
              Dine-In Only • Table 1–{TOTAL_TABLES}
            </span>
          </div>

          {activeOffers.length > 0 && (
            <div className="mb-5 sm:mb-6 rounded-2xl border border-[#D95B00]/35 bg-[#181310] p-3.5">
              <p className="text-[11px] font-extrabold uppercase tracking-wide text-[#E87A24] mb-2">
                Available Offers — Tap to Apply in Cart
              </p>
              <div className="flex flex-nowrap sm:flex-wrap gap-2 overflow-x-auto pb-1">
                {activeOffers.map((offer) => {
                  const selected = appliedOfferCode === offer.code;
                  return (
                    <button
                      key={offer._id || offer.code}
                      type="button"
                      onClick={() =>
                        selected ? removeAppliedOffer() : applyOfferByCode(offer.code)
                      }
                      className={`shrink-0 flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs transition cursor-pointer ${
                        selected
                          ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-200'
                          : 'border-[#D95B00]/40 bg-[#14110F] text-[#F5EFEA] hover:border-[#D95B00]'
                      }`}
                    >
                      <span className="font-mono font-extrabold text-[#E87A24]">{offer.code}</span>
                      <span className="text-[#D8C7B8]">• {offer.title}</span>
                      <span className="rounded-full bg-[#D95B00]/25 px-2 py-0.5 text-[10px] font-bold text-white">
                        {selected ? 'Applied ✓' : formatOfferTag(offer)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="mb-6 sm:mb-8 flex flex-nowrap md:flex-wrap gap-2 overflow-x-auto pb-2">
            {CATEGORIES.map((cat) => {
              const active = activeCategory === cat;
              return (
                <button
                  key={cat}
                  onClick={() => setActiveCategory(cat)}
                  className={`shrink-0 rounded-full border px-4 py-2 text-xs sm:text-sm font-semibold transition cursor-pointer ${
                    active
                      ? 'border-[#D95B00] bg-[#D95B00] text-white shadow'
                      : 'border-[#D95B00]/80 bg-[#181310] text-[#F5EFEA] hover:bg-[#241914]'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5">
            {filteredMenu.map((item) => {
              const activeVariant = getActiveVariant(item);
              return (
                <div
                  key={item._id}
                  className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#181310] p-4 shadow-sm hover:border-[#D95B00]/60 transition"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <span className="inline-block rounded-full border border-[#D95B00]/50 bg-[#241914] px-2.5 py-0.5 text-[11px] font-semibold text-[#E87A24]">
                        {item.category}
                      </span>
                      <span
                        className={`text-[11px] font-bold ${
                          item.inStock ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {item.inStock ? 'Available' : 'Sold Out'}
                      </span>
                    </div>

                    <h3 className="mt-2.5 text-base font-bold text-white">{item.name}</h3>

                    {item.variants && item.variants.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {item.variants.map((v) => (
                          <button
                            key={v.label}
                            type="button"
                            onClick={() =>
                              setSelectedVariants((prev) => ({ ...prev, [item._id]: v.label }))
                            }
                            className={`rounded-full px-3 py-1 text-xs font-semibold border transition cursor-pointer ${
                              activeVariant.label === v.label
                                ? 'border-[#D95B00] bg-[#D95B00] text-white'
                                : 'border-[#D95B00]/40 bg-[#14110F] text-[#D8C7B8]'
                            }`}
                          >
                            {v.label} — ₹{v.price}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3">
                    <span className="text-lg font-extrabold text-[#E87A24]">
                      ₹{activeVariant.price}
                    </span>
                    <button
                      disabled={!item.inStock}
                      onClick={() => addToCart(item)}
                      className="rounded-full bg-[#D95B00] px-5 py-2 text-xs font-bold text-white hover:bg-[#E87A24] disabled:opacity-40 transition cursor-pointer"
                    >
                      Add to Cart
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section id="about" className="w-full border-t border-white/10 bg-[#181310] px-4 sm:px-8 lg:px-12 py-14 sm:py-16">
        <div className="mx-auto w-full max-w-7xl">
          <div className="mb-8 sm:mb-10 text-center">
            <h2 className="font-serif text-3xl sm:text-4xl font-bold text-[#E87A24]">
              About Us
            </h2>
            <p className="mt-1.5 text-xs sm:text-sm text-[#C9B9AC]">
              Know more about our story and contact us.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 items-center gap-6 sm:gap-8">
            <div className="md:col-span-3 flex justify-center">
              <BrandLogo size={140} ringOrange={true} />
            </div>

            <div className="md:col-span-5 text-center md:text-left">
              <h3 className="font-serif text-xl sm:text-2xl font-bold text-white">Our Story</h3>
              <p className="mt-3 text-sm leading-relaxed text-[#D8C7B8]">
                Welcome to SP Waffles &amp; Cafe, where every bite is a celebration of flavor and
                every cup of coffee is crafted with passion. We bring you the finest waffles,
                pancakes, and beverages in town.
              </p>
            </div>

            <div className="md:col-span-4 rounded-xl border border-white/25 bg-[#1C1613] p-5">
              <h3 className="font-serif text-lg font-bold text-[#E87A24]">Contact Owner</h3>
              <ul className="mt-4 space-y-3 text-sm text-[#F5EFEA]">
                <li className="flex items-center gap-2.5">
                  <span className="text-[#E87A24]">●</span>
                  <span className="font-medium">{OWNER_CONTACT.name}</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <span className="text-[#E87A24]">●</span>
                  <a
                    href={`tel:${OWNER_CONTACT.phone.replace(/\s+/g, '')}`}
                    className="font-medium hover:text-[#E87A24] transition"
                  >
                    {OWNER_CONTACT.phone}
                  </a>
                </li>
                <li className="flex items-center gap-2.5">
                  <span className="text-[#E87A24]">●</span>
                  <a
                    href={`mailto:${OWNER_CONTACT.email}`}
                    className="font-medium break-all hover:text-[#E87A24] transition"
                  >
                    {OWNER_CONTACT.email}
                  </a>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      <footer className="w-full border-t border-white/10 bg-[#14110F] px-4 py-6 text-center text-xs text-[#C9B9AC]">
        <p
          onClick={handleSecretFooterTap}
          className="cursor-pointer select-none inline-block hover:text-[#E87A24]"
          title="SP Waffles & Cafe"
        >
          © 2026 SP Waffles &amp; Cafe. All rights reserved.
        </p>
      </footer>

      {totalCartCount > 0 && !checkoutOpen && (
        <div className="fixed bottom-3 left-3 right-3 z-30 sm:hidden">
          <button
            type="button"
            onClick={() => setCheckoutOpen(true)}
            className="flex w-full items-center justify-between rounded-full bg-[#D95B00] px-5 py-3.5 text-white shadow-2xl border border-amber-300/30"
          >
            <span className="text-xs font-extrabold">
              {totalCartCount} {totalCartCount === 1 ? 'Item' : 'Items'} • ₹{grandTotal}
            </span>
            <span className="text-xs font-extrabold uppercase tracking-wide">
              Select Table &amp; Order →
            </span>
          </button>
        </div>
      )}

      {checkoutOpen && (
        <div className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4">
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-[#D95B00]/40 bg-[#181310] p-4 sm:p-6 text-[#F5EFEA] shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="font-serif text-lg font-bold text-[#E87A24]">
                Your Order — Let&apos;s Go!
              </h3>
              <button
                onClick={() => {
                  setErrorMsg('');
                  setCheckoutOpen(false);
                }}
                className="rounded-full border border-[#D95B00]/50 bg-[#14110F] px-3.5 py-1.5 text-xs font-bold text-[#F5EFEA] hover:bg-[#241914]"
              >
                Close
              </button>
            </div>

            {cart.length > 0 ? (
              <form onSubmit={handlePlaceOrder} className="mt-4 space-y-4">
                <div className="space-y-2.5 rounded-xl border border-white/10 bg-[#14110F] p-3.5">
                  {cart.map((item) => (
                    <div key={item.key} className="flex items-center justify-between gap-2 text-sm">
                      <div className="min-w-0">
                        <p className="truncate font-bold text-white">{item.name}</p>
                        <p className="text-xs text-[#C9B9AC]">
                          {item.variant} • ₹{item.unitPrice} each
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          onClick={() => updateCartQty(item.key, -1)}
                          className="h-8 w-8 rounded-full border border-[#D95B00]/50 font-bold text-white hover:bg-[#D95B00]"
                        >
                          -
                        </button>
                        <span className="w-5 text-center font-bold">{item.qty}</span>
                        <button
                          type="button"
                          onClick={() => updateCartQty(item.key, 1)}
                          className="h-8 w-8 rounded-full border border-[#D95B00]/50 font-bold text-white hover:bg-[#D95B00]"
                        >
                          +
                        </button>
                        <span className="ml-1 w-14 text-right font-bold text-[#E87A24]">
                          ₹{item.unitPrice * item.qty}
                        </span>
                      </div>
                    </div>
                  ))}

                  <div className="border-t border-white/10 pt-2.5 space-y-1.5 text-sm">
                    <div className="flex justify-between text-xs text-[#D8C7B8]">
                      <span>Subtotal</span>
                      <span>₹{subtotal}</span>
                    </div>
                    {discountAmount > 0 && appliedOffer && (
                      <div className="flex justify-between text-xs font-semibold text-emerald-300">
                        <span>Discount ({appliedOffer.code})</span>
                        <span>-₹{discountAmount}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-base font-extrabold text-[#E87A24] pt-1">
                      <span>Total Bill (No GST)</span>
                      <span>₹{grandTotal}</span>
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-[#D95B00]/30 bg-[#14110F] p-3.5 space-y-2.5">
                  <label className="block text-xs font-extrabold uppercase tracking-wide text-[#E87A24]">
                    Discount / Offer Code (Optional)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={offerCodeInput}
                      onChange={(e) => setOfferCodeInput(e.target.value.toUpperCase())}
                      placeholder="Enter code (e.g. WAFFLE10)"
                      className="flex-1 min-w-0 rounded-xl border border-white/15 bg-[#181310] px-3 py-2 text-xs font-mono uppercase text-white placeholder-stone-500 focus:border-[#D95B00] focus:outline-none"
                    />
                    {appliedOfferCode ? (
                      <button
                        type="button"
                        onClick={removeAppliedOffer}
                        className="shrink-0 rounded-full border border-rose-400/50 bg-rose-500/15 px-4 py-2 text-xs font-bold text-rose-200 hover:bg-rose-500/25"
                      >
                        Remove
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => applyOfferByCode(offerCodeInput)}
                        className="shrink-0 rounded-full bg-[#D95B00] px-4 py-2 text-xs font-bold text-white hover:bg-[#E87A24]"
                      >
                        Apply
                      </button>
                    )}
                  </div>

                  {activeOffers.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {activeOffers.map((offer) => {
                        const selected = appliedOfferCode === offer.code;
                        const unlocked = subtotal >= (Number(offer.minOrder) || 0);
                        return (
                          <button
                            key={offer._id || offer.code}
                            type="button"
                            onClick={() =>
                              selected ? removeAppliedOffer() : applyOfferByCode(offer.code)
                            }
                            className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                              selected
                                ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                                : unlocked
                                ? 'border-[#D95B00]/50 bg-[#181310] text-[#F5EFEA] hover:border-[#D95B00]'
                                : 'border-white/15 bg-[#181310] text-[#9E8F82]'
                            }`}
                          >
                            {offer.code} ({formatOfferTag(offer)}
                            {Number(offer.minOrder) > 0 ? ` • Min ₹${offer.minOrder}` : ''})
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {appliedOffer && !appliedOfferEligible && (
                    <p className="text-[11px] text-amber-300">
                      Add ₹{Math.max(0, (Number(appliedOffer.minOrder) || 0) - subtotal)} more to
                      unlock {appliedOffer.code} ({formatOfferTag(appliedOffer)}).
                    </p>
                  )}

                  {offerMsg.text && !(appliedOffer && !appliedOfferEligible) && (
                    <p
                      className={`text-[11px] font-semibold ${
                        offerMsg.isError ? 'text-rose-300' : 'text-emerald-300'
                      }`}
                    >
                      {offerMsg.text}
                    </p>
                  )}
                </div>

                <div className="rounded-xl border border-[#D95B00]/40 bg-[#14110F] p-3.5">
                  <label className="block text-xs font-extrabold uppercase tracking-wide text-[#E87A24]">
                    Step 1: Choose Your Table Number (1–{TOTAL_TABLES})
                  </label>
                  <div className="mt-2.5 grid grid-cols-4 gap-2">
                    {Array.from({ length: TOTAL_TABLES }, (_, idx) => idx + 1).map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => setSelectedTable(num)}
                        className={`rounded-full py-2.5 text-sm font-extrabold border transition ${
                          selectedTable === num
                            ? 'border-[#D95B00] bg-[#D95B00] text-white'
                            : 'border-[#D95B00]/40 bg-[#181310] text-[#F5EFEA] hover:border-[#D95B00]'
                        }`}
                      >
                        Table {num}
                      </button>
                    ))}
                  </div>

                  <div className="mt-3">
                    <label className="block text-xs font-semibold text-[#C9B9AC]">
                      Your Name (Optional)
                    </label>
                    <input
                      type="text"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="e.g., Rohan"
                      className="mt-1 w-full rounded-xl border border-white/15 bg-[#181310] px-3 py-2 text-sm text-white focus:border-[#D95B00] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="rounded-xl border border-white/10 bg-[#14110F] p-3.5 space-y-3">
                  <label className="block text-xs font-extrabold uppercase tracking-wide text-[#E87A24]">
                    Step 2: Payment Option
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('ONLINE_UPI')}
                      className={`rounded-full py-2.5 text-xs sm:text-sm font-bold border transition ${
                        paymentMethod === 'ONLINE_UPI'
                          ? 'border-[#D95B00] bg-[#D95B00] text-white'
                          : 'border-[#D95B00]/40 bg-[#181310] text-[#F5EFEA]'
                      }`}
                    >
                      Online UPI
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('CASH_COUNTER')}
                      className={`rounded-full py-2.5 text-xs sm:text-sm font-bold border transition ${
                        paymentMethod === 'CASH_COUNTER'
                          ? 'border-[#D95B00] bg-[#D95B00] text-white'
                          : 'border-[#D95B00]/40 bg-[#181310] text-[#F5EFEA]'
                      }`}
                    >
                      Cash at Counter
                    </button>
                  </div>

                  {paymentMethod === 'ONLINE_UPI' && (
                    <div className="rounded-2xl border border-[#D95B00]/30 bg-[#181310] p-4 text-xs">
                      {/* Direct UPI Deep Link Button */}
                      <a
                        href={`upi://pay?pa=${encodeURIComponent(UPI_ID)}&pn=${encodeURIComponent('SP Waffles & Cafe')}&am=${grandTotal.toFixed(2)}&cu=INR`}
                        className="flex items-center justify-center w-full rounded-xl bg-gradient-to-r from-[#D95B00] to-[#E87A24] py-3 text-sm font-bold text-white shadow-lg hover:brightness-110 active:scale-[0.98] transition"
                      >
                        <span>Pay ₹{grandTotal}</span>
                      </a>
                    </div>
                  )}
                </div>

                {errorMsg && (
                  <p className="rounded-lg bg-rose-500/20 border border-rose-400/40 px-3 py-2 text-xs font-semibold text-rose-200">
                    {errorMsg}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting || !selectedTable}
                  className="w-full rounded-full bg-[#D95B00] py-3.5 text-sm font-extrabold text-white shadow hover:bg-[#E87A24] disabled:opacity-40 transition"
                >
                  {submitting
                    ? 'Placing Order...'
                    : selectedTable
                    ? `Place Order for Table ${selectedTable} • ₹${grandTotal}`
                    : 'Select a Table Number to Place Order'}
                </button>
              </form>
            ) : confirmedOrder ? (
              <div className="mt-4 space-y-4">
                <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/15 p-4 text-center">
                  <p className="font-serif text-lg font-extrabold text-emerald-300">
                    Order Confirmed!
                  </p>
                  <p className="mt-1 text-xs text-[#F5EFEA]">
                    Order <strong>#{confirmedOrder.orderNumber}</strong> for{' '}
                    <strong>Table {confirmedOrder.tableNumber}</strong> • Status:{' '}
                    <strong className="text-[#E87A24]">{confirmedOrder.kitchenStatus}</strong>
                  </p>
                  <p className="mt-1 text-[11px] text-[#D8C7B8]">
                    Payment: {confirmedOrder.payment?.method === 'ONLINE_UPI' ? 'Online UPI' : 'Cash at Counter'} •{' '}
                    <strong
                      className={
                        confirmedOrder.payment?.status === 'PAID'
                          ? 'text-emerald-300'
                          : 'text-amber-300'
                      }
                    >
                      {confirmedOrder.payment?.status || 'PENDING'}
                    </strong>
                  </p>
                </div>

                <div className="rounded-xl border border-white/10 bg-[#14110F] p-3.5 text-sm space-y-1.5">
                  <p className="font-bold text-[#E87A24]">
                    Bill Summary (Table {confirmedOrder.tableNumber})
                  </p>
                  {confirmedOrder.items.map((it, idx) => (
                    <div key={idx} className="flex justify-between text-xs text-[#F5EFEA]">
                      <span>
                        {it.qty}x {it.name} ({it.variant})
                      </span>
                      <span>₹{it.lineTotal}</span>
                    </div>
                  ))}
                  <div className="border-t border-white/10 pt-1.5 space-y-1 text-xs">
                    <div className="flex justify-between text-[#D8C7B8]">
                      <span>Subtotal</span>
                      <span>₹{confirmedOrder.bill?.subtotal ?? confirmedOrder.bill?.grandTotal}</span>
                    </div>
                    {confirmedOrder.bill?.discountAmount > 0 && (
                      <div className="flex justify-between font-semibold text-emerald-300">
                        <span>Discount ({confirmedOrder.bill.offerCode || 'OFFER'})</span>
                        <span>-₹{confirmedOrder.bill.discountAmount}</span>
                      </div>
                    )}
                    <div className="flex justify-between font-extrabold text-sm text-[#E87A24] pt-1">
                      <span>Total Bill (No GST)</span>
                      <span>₹{confirmedOrder.bill?.grandTotal}</span>
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-white/10 bg-[#14110F] p-3.5">
                  <p className="text-xs font-bold uppercase text-[#E87A24]">Table Service Bell</p>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => sendServiceAlert('WATER')}
                      className="rounded-full border border-[#D95B00]/60 bg-[#181310] py-2 text-xs font-bold text-white hover:bg-[#D95B00]"
                    >
                      Need Water
                    </button>
                    <button
                      type="button"
                      onClick={() => sendServiceAlert('CUTLERY_TISSUES')}
                      className="rounded-full border border-[#D95B00]/60 bg-[#181310] py-2 text-xs font-bold text-white hover:bg-[#D95B00]"
                    >
                      Cutlery/Tissues
                    </button>
                    <button
                      type="button"
                      onClick={() => sendServiceAlert('BRING_BILL')}
                      className="rounded-full border border-[#D95B00]/60 bg-[#181310] py-2 text-xs font-bold text-white hover:bg-[#D95B00]"
                    >
                      Bring Bill
                    </button>
                  </div>
                  {serviceAlertMsg.text && (
                    <p
                      className={`mt-2.5 rounded-lg px-3 py-1.5 text-[11px] font-semibold ${
                        serviceAlertMsg.isError
                          ? 'bg-rose-500/20 text-rose-200 border border-rose-400/40'
                          : 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/30'
                      }`}
                    >
                      {serviceAlertMsg.text}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setCheckoutOpen(false)}
                  className="w-full rounded-full border border-[#D95B00]/60 bg-[#14110F] py-2.5 text-xs font-bold text-[#F5EFEA] hover:bg-[#241914] transition"
                >
                  Back to Menu
                </button>
              </div>
            ) : (
              <p className="py-10 text-center text-sm text-[#C9B9AC]">
                Your cart is empty. Add waffles, shakes, or combos from the menu!
              </p>
            )}
          </div>
        </div>
      )}

      {showLoginModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="max-h-[92vh] w-full max-w-sm overflow-y-auto rounded-2xl border border-[#D95B00]/50 bg-[#181310] p-6 text-[#F5EFEA] shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-xl font-bold text-[#E87A24]">
                {authModalMode === 'login' && 'Owner Access'}
                {authModalMode === 'forgot-password' && 'Forgot Password'}
                {authModalMode === 'verify-reset-otp' && 'Verify Reset OTP'}
                {authModalMode === 'reset-password' && 'Create New Password'}
                {authModalMode === 'forgot-username' && 'Forgot Username'}
                {authModalMode === 'verify-username-otp' && 'Verify Recovery OTP'}
                {authModalMode === 'username-recovered' && 'Username Recovered'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowLoginModal(false);
                  resetAuthModalState('login');
                }}
                className="text-xs text-[#C9B9AC] hover:text-white"
              >
                Cancel
              </button>
            </div>

            {loginSuccess && (
              <p className="rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3 py-2 text-xs text-emerald-200">
                {loginSuccess}
              </p>
            )}

            {loginError && (
              <p className="rounded-lg border border-rose-400/40 bg-rose-500/20 px-3 py-2 text-xs text-rose-200">
                {loginError}
              </p>
            )}

            {authModalMode === 'login' && (
              <form onSubmit={handleOwnerLogin} className="space-y-4">
                <p className="text-xs text-[#C9B9AC]">
                  Sign in using your username or registered email and password.
                </p>

                <div>
                  <label className="block text-xs font-semibold text-[#F5EFEA]">
                    Username or Email
                  </label>
                  <input
                    type="text"
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="owner or owner@example.com"
                    className="mt-1 w-full rounded-xl border border-white/15 bg-[#14110F] px-3 py-2.5 text-sm text-white placeholder-stone-500 focus:border-[#D95B00] focus:outline-none"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#F5EFEA]">Password</label>
                  <div className="relative mt-1">
                    <input
                      type={showLoginPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full rounded-xl border border-white/15 bg-[#14110F] px-3 py-2.5 pr-10 text-sm text-white focus:border-[#D95B00] focus:outline-none"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowLoginPassword((v) => !v)}
                      aria-label="Toggle password visibility"
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#C9B9AC] hover:text-white"
                    >
                      <PasswordToggleIcon visible={showLoginPassword} />
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={authSubmitting}
                  className="w-full rounded-full bg-[#D95B00] py-3 text-sm font-extrabold text-white hover:bg-[#E87A24] disabled:opacity-40 transition"
                >
                  {authSubmitting ? 'Signing In...' : 'Open Owner Desk'}
                </button>

                <div className="flex items-center justify-between pt-1 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      resetAuthModalState('forgot-password');
                      setRecoveryEmail((curr) => curr || (username.includes('@') ? username.trim() : ''));
                    }}
                    className="font-semibold text-[#E87A24] hover:underline"
                  >
                    Forgot Password?
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      resetAuthModalState('forgot-username');
                      setRecoveryEmail((curr) => curr || (username.includes('@') ? username.trim() : ''));
                    }}
                    className="font-semibold text-[#C9B9AC] hover:text-[#E87A24] hover:underline"
                  >
                    Forgot Username?
                  </button>
                </div>
              </form>
            )}

            {authModalMode === 'forgot-password' && (
              <form onSubmit={(e) => handleSendRecoveryOtp('RESET_PASSWORD', e)} className="space-y-4">
                <p className="text-xs text-[#C9B9AC]">
                  Enter your registered owner email. We&apos;ll send a 6-digit OTP valid for 5
                  minutes.
                </p>

                <div>
                  <label className="block text-xs font-semibold text-[#F5EFEA]">
                    Registered Email
                  </label>
                  <input
                    type="email"
                    autoComplete="email"
                    value={recoveryEmail}
                    onChange={(e) => setRecoveryEmail(e.target.value)}
                    placeholder="owner@example.com"
                    className="mt-1 w-full rounded-xl border border-white/15 bg-[#14110F] px-3 py-2.5 text-sm text-white placeholder-stone-500 focus:border-[#D95B00] focus:outline-none"
                    required
                  />
                </div>

                <button
                  type="submit"
                  disabled={authSubmitting}
                  className="w-full rounded-full bg-[#D95B00] py-3 text-sm font-extrabold text-white hover:bg-[#E87A24] disabled:opacity-40 transition"
                >
                  {authSubmitting ? 'Sending OTP...' : 'Send 6-Digit OTP'}
                </button>

                <button
                  type="button"
                  onClick={() => resetAuthModalState('login')}
                  className="w-full text-center text-xs font-semibold text-[#C9B9AC] hover:text-white"
                >
                  ← Back to Sign In
                </button>
              </form>
            )}

            {authModalMode === 'verify-reset-otp' && (
              <form onSubmit={handleVerifyResetOtp} className="space-y-4">
                <p className="text-xs text-[#C9B9AC]">
                  Enter the 6-digit OTP sent to{' '}
                  <strong className="text-[#F5EFEA] break-all">{recoveryEmail}</strong>.
                </p>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-[#F5EFEA]">6-Digit OTP</label>
                    <span
                      className={`text-[11px] font-mono font-bold ${
                        otpSecondsLeft > 60
                          ? 'text-emerald-300'
                          : otpSecondsLeft > 0
                          ? 'text-amber-300'
                          : 'text-rose-300'
                      }`}
                    >
                      {otpSecondsLeft > 0
                        ? `Expires in ${formatCountdown(otpSecondsLeft)}`
                        : 'OTP expired'}
                    </span>
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    value={recoveryOtp}
                    onChange={(e) => setRecoveryOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="••••••"
                    className="w-full rounded-xl border border-white/15 bg-[#14110F] px-3 py-3 text-center font-mono text-xl font-bold tracking-[0.5em] text-[#E87A24] placeholder-stone-600 focus:border-[#D95B00] focus:outline-none"
                    required
                  />
                </div>

                <button
                  type="submit"
                  disabled={authSubmitting || recoveryOtp.length !== 6}
                  className="w-full rounded-full bg-[#D95B00] py-3 text-sm font-extrabold text-white hover:bg-[#E87A24] disabled:opacity-40 transition"
                >
                  {authSubmitting ? 'Verifying...' : 'Verify OTP'}
                </button>

                <div className="flex items-center justify-between text-xs">
                  <button
                    type="button"
                    disabled={authSubmitting || resendSecondsLeft > 0}
                    onClick={() => handleSendRecoveryOtp('RESET_PASSWORD')}
                    className="font-semibold text-[#E87A24] hover:underline disabled:opacity-40 disabled:no-underline"
                  >
                    {resendSecondsLeft > 0
                      ? `Resend in ${resendSecondsLeft}s`
                      : 'Resend OTP'}
                  </button>
                  <button
                    type="button"
                    onClick={() => resetAuthModalState('login')}
                    className="font-semibold text-[#C9B9AC] hover:text-white"
                  >
                    ← Back to Sign In
                  </button>
                </div>
              </form>
            )}

            {authModalMode === 'reset-password' && (
              <form onSubmit={handleResetPasswordSubmit} className="space-y-4">
                <p className="text-xs text-[#C9B9AC]">
                  Choose a strong new password for your Owner Desk account.
                </p>

                <div>
                  <label className="block text-xs font-semibold text-[#F5EFEA]">New Password</label>
                  <div className="relative mt-1">
                    <input
                      type={showResetPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={resetNewPassword}
                      onChange={(e) => setResetNewPassword(e.target.value)}
                      placeholder="At least 8 characters"
                      className="w-full rounded-xl border border-white/15 bg-[#14110F] px-3 py-2.5 pr-10 text-sm text-white placeholder-stone-500 focus:border-[#D95B00] focus:outline-none"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowResetPassword((v) => !v)}
                      aria-label="Toggle password visibility"
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#C9B9AC] hover:text-white"
                    >
                      <PasswordToggleIcon visible={showResetPassword} />
                    </button>
                  </div>
                  <p className="mt-1 text-[11px] text-[#9E8F82]">
                    Minimum 8 characters with letters and numbers.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#F5EFEA]">
                    Confirm New Password
                  </label>
                  <input
                    type={showResetPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={resetConfirmPassword}
                    onChange={(e) => setResetConfirmPassword(e.target.value)}
                    placeholder="Re-enter new password"
                    className="mt-1 w-full rounded-xl border border-white/15 bg-[#14110F] px-3 py-2.5 text-sm text-white placeholder-stone-500 focus:border-[#D95B00] focus:outline-none"
                    required
                  />
                </div>

                <button
                  type="submit"
                  disabled={authSubmitting}
                  className="w-full rounded-full bg-[#D95B00] py-3 text-sm font-extrabold text-white hover:bg-[#E87A24] disabled:opacity-40 transition"
                >
                  {authSubmitting ? 'Saving Password...' : 'Reset Password'}
                </button>
              </form>
            )}

            {authModalMode === 'forgot-username' && (
              <form
                onSubmit={(e) => handleSendRecoveryOtp('RECOVER_USERNAME', e)}
                className="space-y-4"
              >
                <p className="text-xs text-[#C9B9AC]">
                  Enter your registered owner email to receive a 6-digit OTP and recover your admin
                  username.
                </p>

                <div>
                  <label className="block text-xs font-semibold text-[#F5EFEA]">
                    Registered Email
                  </label>
                  <input
                    type="email"
                    autoComplete="email"
                    value={recoveryEmail}
                    onChange={(e) => setRecoveryEmail(e.target.value)}
                    placeholder="owner@example.com"
                    className="mt-1 w-full rounded-xl border border-white/15 bg-[#14110F] px-3 py-2.5 text-sm text-white placeholder-stone-500 focus:border-[#D95B00] focus:outline-none"
                    required
                  />
                </div>

                <button
                  type="submit"
                  disabled={authSubmitting}
                  className="w-full rounded-full bg-[#D95B00] py-3 text-sm font-extrabold text-white hover:bg-[#E87A24] disabled:opacity-40 transition"
                >
                  {authSubmitting ? 'Sending OTP...' : 'Send 6-Digit OTP'}
                </button>

                <button
                  type="button"
                  onClick={() => resetAuthModalState('login')}
                  className="w-full text-center text-xs font-semibold text-[#C9B9AC] hover:text-white"
                >
                  ← Back to Sign In
                </button>
              </form>
            )}

            {authModalMode === 'verify-username-otp' && (
              <form onSubmit={handleVerifyUsernameOtp} className="space-y-4">
                <p className="text-xs text-[#C9B9AC]">
                  Enter the 6-digit OTP sent to{' '}
                  <strong className="text-[#F5EFEA] break-all">{recoveryEmail}</strong>.
                </p>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-[#F5EFEA]">6-Digit OTP</label>
                    <span
                      className={`text-[11px] font-mono font-bold ${
                        otpSecondsLeft > 60
                          ? 'text-emerald-300'
                          : otpSecondsLeft > 0
                          ? 'text-amber-300'
                          : 'text-rose-300'
                      }`}
                    >
                      {otpSecondsLeft > 0
                        ? `Expires in ${formatCountdown(otpSecondsLeft)}`
                        : 'OTP expired'}
                    </span>
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    value={recoveryOtp}
                    onChange={(e) => setRecoveryOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="••••••"
                    className="w-full rounded-xl border border-white/15 bg-[#14110F] px-3 py-3 text-center font-mono text-xl font-bold tracking-[0.5em] text-[#E87A24] placeholder-stone-600 focus:border-[#D95B00] focus:outline-none"
                    required
                  />
                </div>

                <button
                  type="submit"
                  disabled={authSubmitting || recoveryOtp.length !== 6}
                  className="w-full rounded-full bg-[#D95B00] py-3 text-sm font-extrabold text-white hover:bg-[#E87A24] disabled:opacity-40 transition"
                >
                  {authSubmitting ? 'Verifying...' : 'Verify & Reveal Username'}
                </button>

                <div className="flex items-center justify-between text-xs">
                  <button
                    type="button"
                    disabled={authSubmitting || resendSecondsLeft > 0}
                    onClick={() => handleSendRecoveryOtp('RECOVER_USERNAME')}
                    className="font-semibold text-[#E87A24] hover:underline disabled:opacity-40 disabled:no-underline"
                  >
                    {resendSecondsLeft > 0
                      ? `Resend in ${resendSecondsLeft}s`
                      : 'Resend OTP'}
                  </button>
                  <button
                    type="button"
                    onClick={() => resetAuthModalState('login')}
                    className="font-semibold text-[#C9B9AC] hover:text-white"
                  >
                    ← Back to Sign In
                  </button>
                </div>
              </form>
            )}

            {authModalMode === 'username-recovered' && (
              <div className="space-y-4">
                <div className="rounded-xl border border-[#D95B00]/40 bg-[#14110F] p-4 text-center space-y-2">
                  <p className="text-[11px] uppercase tracking-wider text-[#C9B9AC]">
                    Your Admin Username
                  </p>
                  <p className="font-mono text-2xl font-extrabold text-[#E87A24] break-all">
                    {recoveredUsername}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      if (navigator?.clipboard?.writeText) {
                        navigator.clipboard
                          .writeText(recoveredUsername)
                          .then(() => {
                            setCopiedUsername(true);
                            setTimeout(() => setCopiedUsername(false), 2000);
                          })
                          .catch(() => {});
                      }
                    }}
                    className="rounded-full border border-white/15 bg-[#181310] px-4 py-1.5 text-[11px] font-semibold text-[#F5EFEA] hover:border-[#D95B00]"
                  >
                    {copiedUsername ? '✓ Copied Username' : 'Copy Username'}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setUsername(recoveredUsername);
                    setPassword('');
                    resetAuthModalState('login');
                  }}
                  className="w-full rounded-full bg-[#D95B00] py-3 text-sm font-extrabold text-white hover:bg-[#E87A24] transition"
                >
                  Sign In with This Username
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
