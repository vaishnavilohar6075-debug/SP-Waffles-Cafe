import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import rateLimit from 'express-rate-limit';

import MenuItem, { MENU_CATEGORIES } from './models/MenuItem.js';
import Order from './models/Order.js';
import OrderCounter from './models/OrderCounter.js';
import Admin from './models/Admin.js';
import Offer from './models/Offer.js';
import { verifyAdmin } from './middleware/auth.js';
import { isMailerConfigured, sendOtpEmail } from './utils/mailer.js';

const app = express();
const PORT = Number(process.env.PORT) || 5000;
const TOTAL_TABLES = 8;
const UPI_ID = process.env.UPI_ID || 'shubhamp.ehs-1@okicici';
const IS_PROD = process.env.NODE_ENV === 'production';

const VALID_KITCHEN_STATUSES = ['NEW', 'PREPARING', 'READY', 'SERVED', 'CANCELLED'];
const VALID_PAYMENT_STATUSES = ['PENDING', 'PAID'];
const VALID_PAYMENT_METHODS = ['CASH_COUNTER', 'ONLINE_UPI'];
const VALID_SERVICE_ALERTS = ['WATER', 'CUTLERY_TISSUES', 'BRING_BILL'];
const VALID_DISCOUNT_TYPES = ['percent', 'flat'];

const ownerCookieOptions = {
  httpOnly: true,
  secure: IS_PROD,
  sameSite: IS_PROD ? 'none' : 'lax',
  path: '/',
};

// Cafe local timezone offset matching JS Date#getTimezoneOffset() (IST UTC+05:30 = -330)
const CAFE_TZ_OFFSET_MINUTES = Number.isFinite(Number(process.env.CAFE_TZ_OFFSET_MINUTES))
  ? Math.trunc(Number(process.env.CAFE_TZ_OFFSET_MINUTES))
  : -330;

function getCafeDateParts(nowMs = Date.now(), tzOffsetMinutes = CAFE_TZ_OFFSET_MINUTES) {
  const shifted = new Date(nowMs - tzOffsetMinutes * 60 * 1000);
  const year = String(shifted.getUTCFullYear()).padStart(4, '0');
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  return { dateKey: `${year}-${month}-${day}`, day, month, year };
}

async function generateNextOrderNumber() {
  const { dateKey, day, month } = getCafeDateParts();
  const counter = await OrderCounter.findOneAndUpdate(
    { _id: dateKey },
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );
  const seqStr = String(counter.seq).padStart(2, '0');
  return `SP-${day}${month}${seqStr}`;
}

function normalizeCode(raw) {
  return String(raw || '').trim().toUpperCase();
}

function computeOfferDiscount(offer, subtotal) {
  if (!offer || !offer.isActive) return 0;
  const minOrder = Math.max(0, Number(offer.minOrder) || 0);
  if (subtotal < minOrder) return 0;

  const value = Math.max(0, Number(offer.discountValue) || 0);
  if (offer.discountType === 'percent') {
    const pct = Math.min(100, value);
    return Math.min(subtotal, Math.round((subtotal * pct) / 100));
  }
  if (offer.discountType === 'flat') {
    return Math.min(subtotal, Math.round(value));
  }
  return 0;
}

function sanitizeVariants(rawVariants) {
  if (!Array.isArray(rawVariants)) return [];
  const cleaned = [];
  for (const v of rawVariants) {
    const label = String(v?.label || '').trim();
    const price = Number(v?.price);
    if (!label || !Number.isFinite(price) || price < 0) continue;
    cleaned.push({ label, price });
  }
  return cleaned;
}

app.set('trust proxy', 1);

const allowedOrigins = (process.env.CLIENT_ORIGIN || 'http://localhost:5173')
  .split(',')
  .map((o) => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);

const LOCAL_DEV_ORIGIN_REGEX = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

app.use(
  cors({
    origin(origin, callback) {
      const normalized = origin ? origin.replace(/\/+$/, '') : '';
      if (
        !origin ||
        allowedOrigins.includes(normalized) ||
        (!IS_PROD && LOCAL_DEV_ORIGIN_REGEX.test(normalized))
      ) {
        return callback(null, true);
      }
      return callback(new Error('Not allowed by CORS'));
    },
    credentials: true,
  })
);

app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OTP_REGEX = /^\d{6}$/;
const RESET_TOKEN_REGEX = /^[a-f0-9]{64}$/;
const OTP_EXPIRY_MS = 5 * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 45 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const RESET_TOKEN_EXPIRY_MS = 10 * 60 * 1000;
const BCRYPT_SALT_ROUNDS = 12;
const OTP_SALT_ROUNDS = 10;

function normalizeEmail(raw) {
  return String(raw || '').toLowerCase().trim();
}

function hashResetToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function safeEqualHex(hexA, hexB) {
  if (!hexA || !hexB || hexA.length !== hexB.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(hexA, 'hex'), Buffer.from(hexB, 'hex'));
  } catch {
    return false;
  }
}

function validateNewPassword(password) {
  const pwd = String(password || '');
  if (pwd.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (pwd.length > 128) {
    return 'Password cannot exceed 128 characters.';
  }
  if (!/[A-Za-z]/.test(pwd) || !/\d/.test(pwd)) {
    return 'Password must contain at least one letter and one number.';
  }
  return null;
}

function issueOwnerCookie(res, admin) {
  const token = jwt.sign(
    {
      id: admin._id,
      username: admin.username,
      ownerName: admin.ownerName,
      role: admin.role,
      tokenVersion: Number(admin.tokenVersion) || 0,
    },
    process.env.JWT_SECRET,
    { expiresIn: '14h' }
  );

  res.cookie('sp_waffles_owner', token, {
    ...ownerCookieOptions,
    maxAge: 14 * 60 * 60 * 1000,
  });
}

function generateNumericOtp() {
  return crypto.randomInt(100000, 1000000).toString();
}

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 6,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Try again in 15 minutes.' },
});

const otpRequestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many OTP requests. Please wait 15 minutes and try again.' },
});

const otpVerifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many OTP verification attempts. Try again in 15 minutes.' },
});

const passwordResetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 6,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many password reset attempts. Try again in 15 minutes.' },
});

const accountUpdateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many account update attempts. Try again in 15 minutes.' },
});

// 1. Health Check
app.get('/api/health', (req, res) => {
  res.json({ ok: true, cafe: 'SP Waffles & Cafe', tables: TOTAL_TABLES });
});

// 2. Public Menu & Active Offers Endpoints
app.get('/api/menu', async (req, res) => {
  try {
    const items = await MenuItem.find({}).sort({ category: 1, name: 1 });
    res.json(items);
  } catch (err) {
    console.error('Load menu error:', err);
    res.status(500).json({ error: 'Failed to load menu' });
  }
});

app.get('/api/offers', async (req, res) => {
  try {
    const offers = await Offer.find({ isActive: true }).sort({ createdAt: -1 });
    res.json(offers);
  } catch (err) {
    console.error('Load active offers error:', err);
    res.status(500).json({ error: 'Failed to load offers' });
  }
});

// 3. Protected Owner Menu Management Routes
app.post('/api/menu', verifyAdmin, async (req, res) => {
  try {
    const { name, category, price, available, inStock, variants } = req.body || {};
    const cleanName = String(name || '').trim();
    const cleanCategory = String(category || '').trim();
    const numPrice = Number(price);

    if (!cleanName) {
      return res.status(400).json({ error: 'Item name is required.' });
    }
    if (!MENU_CATEGORIES.includes(cleanCategory)) {
      return res.status(400).json({ error: 'Please select a valid menu category.' });
    }
    if (!Number.isFinite(numPrice) || numPrice < 0) {
      return res.status(400).json({ error: 'Price must be a valid non-negative number.' });
    }

    const stockFlag =
      typeof available === 'boolean'
        ? available
        : typeof inStock === 'boolean'
        ? inStock
        : true;

    const item = await MenuItem.create({
      name: cleanName,
      category: cleanCategory,
      price: numPrice,
      inStock: stockFlag,
      variants: sanitizeVariants(variants),
    });

    return res.status(201).json(item);
  } catch (err) {
    console.error('Create menu item error:', err);
    return res.status(500).json({ error: 'Failed to create menu item.' });
  }
});

app.patch('/api/menu/:id', verifyAdmin, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid menu item ID.' });
    }

    const item = await MenuItem.findById(req.params.id);
    if (!item) return res.status(404).json({ error: 'Menu item not found.' });

    const { name, category, price, available, inStock, variants } = req.body || {};

    if (name !== undefined) {
      const cleanName = String(name).trim();
      if (!cleanName) {
        return res.status(400).json({ error: 'Item name cannot be empty.' });
      }
      item.name = cleanName;
    }

    if (category !== undefined) {
      const cleanCategory = String(category).trim();
      if (!MENU_CATEGORIES.includes(cleanCategory)) {
        return res.status(400).json({ error: 'Invalid menu category.' });
      }
      item.category = cleanCategory;
    }

    if (price !== undefined) {
      const numPrice = Number(price);
      if (!Number.isFinite(numPrice) || numPrice < 0) {
        return res.status(400).json({ error: 'Price must be a valid non-negative number.' });
      }
      item.price = numPrice;
    }

    if (typeof available === 'boolean') {
      item.inStock = available;
    } else if (typeof inStock === 'boolean') {
      item.inStock = inStock;
    }

    if (variants !== undefined) {
      item.variants = sanitizeVariants(variants);
    }

    await item.save();
    return res.json(item);
  } catch (err) {
    console.error('Update menu item error:', err);
    return res.status(500).json({ error: 'Failed to update menu item.' });
  }
});

app.delete('/api/menu/:id', verifyAdmin, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid menu item ID.' });
    }

    const deleted = await MenuItem.findByIdAndDelete(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: 'Menu item not found.' });
    }

    return res.json({ ok: true, deletedId: deleted._id, name: deleted.name });
  } catch (err) {
    console.error('Delete menu item error:', err);
    return res.status(500).json({ error: 'Failed to delete menu item.' });
  }
});

// 4. Protected Owner Offers Routes
app.get('/api/owner/offers', verifyAdmin, async (req, res) => {
  try {
    const offers = await Offer.find({}).sort({ createdAt: -1 });
    return res.json(offers);
  } catch (err) {
    console.error('Load owner offers error:', err);
    return res.status(500).json({ error: 'Failed to load offers.' });
  }
});

app.post('/api/offers', verifyAdmin, async (req, res) => {
  try {
    const { code, title, discountType, discountValue, minOrder, isActive } = req.body || {};
    const cleanCode = normalizeCode(code);
    const cleanTitle = String(title || '').trim();
    const numValue = Number(discountValue);
    const numMinOrder = minOrder === undefined || minOrder === '' ? 0 : Number(minOrder);

    if (!/^[A-Z0-9_-]{2,32}$/.test(cleanCode)) {
      return res.status(400).json({
        error: 'Offer code must be 2–32 characters (letters, numbers, - or _).',
      });
    }
    if (!cleanTitle) {
      return res.status(400).json({ error: 'Offer title is required.' });
    }
    if (!VALID_DISCOUNT_TYPES.includes(discountType)) {
      return res.status(400).json({ error: 'Discount type must be "percent" or "flat".' });
    }
    if (!Number.isFinite(numValue) || numValue <= 0) {
      return res.status(400).json({ error: 'Discount value must be greater than 0.' });
    }
    if (discountType === 'percent' && numValue > 100) {
      return res.status(400).json({ error: 'Percent discount cannot exceed 100%.' });
    }
    if (!Number.isFinite(numMinOrder) || numMinOrder < 0) {
      return res.status(400).json({ error: 'Minimum order must be 0 or greater.' });
    }

    const offer = await Offer.create({
      code: cleanCode,
      title: cleanTitle,
      discountType,
      discountValue: numValue,
      minOrder: numMinOrder,
      isActive: typeof isActive === 'boolean' ? isActive : true,
    });

    return res.status(201).json(offer);
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({ error: 'An offer with this code already exists.' });
    }
    console.error('Create offer error:', err);
    return res.status(500).json({ error: 'Failed to create offer.' });
  }
});

app.patch('/api/offers/:id', verifyAdmin, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid offer ID.' });
    }

    const offer = await Offer.findById(req.params.id);
    if (!offer) return res.status(404).json({ error: 'Offer not found.' });

    const { code, title, discountType, discountValue, minOrder, isActive } = req.body || {};

    if (code !== undefined) {
      const cleanCode = normalizeCode(code);
      if (!/^[A-Z0-9_-]{2,32}$/.test(cleanCode)) {
        return res.status(400).json({
          error: 'Offer code must be 2–32 characters (letters, numbers, - or _).',
        });
      }
      offer.code = cleanCode;
    }

    if (title !== undefined) {
      const cleanTitle = String(title).trim();
      if (!cleanTitle) return res.status(400).json({ error: 'Offer title cannot be empty.' });
      offer.title = cleanTitle;
    }

    if (discountType !== undefined) {
      if (!VALID_DISCOUNT_TYPES.includes(discountType)) {
        return res.status(400).json({ error: 'Discount type must be "percent" or "flat".' });
      }
      offer.discountType = discountType;
    }

    if (discountValue !== undefined) {
      const numValue = Number(discountValue);
      if (!Number.isFinite(numValue) || numValue <= 0) {
        return res.status(400).json({ error: 'Discount value must be greater than 0.' });
      }
      offer.discountValue = numValue;
    }

    if (offer.discountType === 'percent' && offer.discountValue > 100) {
      return res.status(400).json({ error: 'Percent discount cannot exceed 100%.' });
    }

    if (minOrder !== undefined) {
      const numMin = Number(minOrder);
      if (!Number.isFinite(numMin) || numMin < 0) {
        return res.status(400).json({ error: 'Minimum order must be 0 or greater.' });
      }
      offer.minOrder = numMin;
    }

    if (typeof isActive === 'boolean') {
      offer.isActive = isActive;
    }

    await offer.save();
    return res.json(offer);
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({ error: 'An offer with this code already exists.' });
    }
    console.error('Update offer error:', err);
    return res.status(500).json({ error: 'Failed to update offer.' });
  }
});

app.delete('/api/offers/:id', verifyAdmin, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid offer ID.' });
    }

    const deleted = await Offer.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'Offer not found.' });

    return res.json({ ok: true, deletedId: deleted._id });
  } catch (err) {
    console.error('Delete offer error:', err);
    return res.status(500).json({ error: 'Failed to delete offer.' });
  }
});

// 5. Place Dine-In Order (Tables 1-8, No GST, Optional Discount Code)
app.post('/api/orders', async (req, res) => {
  try {
    const { tableNumber, customerName, items, paymentMethod, transactionRef, offerCode } =
      req.body || {};

    const tableNum = Number(tableNumber);
    if (!Number.isInteger(tableNum) || tableNum < 1 || tableNum > TOTAL_TABLES) {
      return res
        .status(400)
        .json({ error: `Please select a valid Table Number (1–${TOTAL_TABLES}).` });
    }

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Cart cannot be empty.' });
    }

    if (!VALID_PAYMENT_METHODS.includes(paymentMethod)) {
      return res.status(400).json({ error: 'Invalid payment method.' });
    }

    const validIds = items
      .map((i) => i?.menuItemId)
      .filter((id) => mongoose.Types.ObjectId.isValid(id));
    const dbMenuMap = new Map(
      (await MenuItem.find({ _id: { $in: validIds } })).map((m) => [String(m._id), m])
    );

    const verifiedItems = [];
    for (const raw of items) {
      if (!raw || typeof raw !== 'object') continue;
      const qty = Math.max(1, Math.min(50, Math.floor(Number(raw.qty)) || 1));
      const menuDoc = raw.menuItemId ? dbMenuMap.get(String(raw.menuItemId)) : null;

      if (!menuDoc) {
        return res.status(400).json({
          error: `One or more items (${String(raw.name || 'unknown').trim()}) are no longer on the menu. Please refresh and try again.`,
        });
      }

      if (!menuDoc.inStock) {
        return res.status(400).json({ error: `${menuDoc.name} is currently out of stock.` });
      }

      let unitPrice = menuDoc.price;
      let variantLabel = 'Standard';
      if (Array.isArray(menuDoc.variants) && menuDoc.variants.length > 0) {
        const requestedVariant = String(raw.variant || '').trim();
        const matchedVariant =
          menuDoc.variants.find((v) => v.label === requestedVariant) || menuDoc.variants[0];
        variantLabel = matchedVariant.label;
        unitPrice = matchedVariant.price;
      }

      verifiedItems.push({
        menuItemId: menuDoc._id,
        name: menuDoc.name,
        variant: variantLabel,
        unitPrice,
        qty,
        lineTotal: unitPrice * qty,
      });
    }

    if (verifiedItems.length === 0) {
      return res.status(400).json({ error: 'No valid items in order.' });
    }

    const subtotal = verifiedItems.reduce((sum, item) => sum + item.lineTotal, 0);

    // Optional server-verified discount code
    let appliedOffer = null;
    let discountAmount = 0;
    const requestedCode = normalizeCode(offerCode);
    if (requestedCode) {
      const offer = await Offer.findOne({ code: requestedCode, isActive: true });
      if (!offer) {
        return res.status(400).json({ error: `Offer code "${requestedCode}" is invalid or inactive.` });
      }
      if (subtotal < (offer.minOrder || 0)) {
        return res.status(400).json({
          error: `Offer "${requestedCode}" requires a minimum order of ₹${offer.minOrder}.`,
        });
      }
      appliedOffer = offer;
      discountAmount = computeOfferDiscount(offer, subtotal);
    }

    const grandTotal = Math.max(0, subtotal - discountAmount); // No GST added
    const cleanRef =
      paymentMethod === 'ONLINE_UPI' ? String(transactionRef || '').trim().slice(0, 60) : '';

    let order = null;
    for (let attempt = 0; attempt < 5; attempt++) {
      const orderNumber = await generateNextOrderNumber();
      try {
        order = await Order.create({
          orderNumber,
          tableNumber: tableNum,
          customerName: String(customerName || 'Guest').trim().slice(0, 40) || 'Guest',
          items: verifiedItems,
          bill: {
            subtotal,
            discountAmount,
            offerCode: appliedOffer ? appliedOffer.code : '',
            offerTitle: appliedOffer ? appliedOffer.title : '',
            grandTotal,
          },
          payment: {
            method: paymentMethod,
            // Always start as PENDING until the owner verifies cash or UPI payment
            status: 'PENDING',
            upiId: UPI_ID,
            transactionRef: cleanRef,
          },
          kitchenStatus: 'NEW',
          tableCleared: false,
        });
        break;
      } catch (createErr) {
        if (createErr?.code === 11000 && attempt < 4) continue;
        throw createErr;
      }
    }

    return res.status(201).json(order);
  } catch (err) {
    console.error('Create order error:', err);
    return res.status(500).json({ error: 'Unable to place order right now.' });
  }
});

// 6. Customer Polls Own Order Status
app.get('/api/orders/:orderNumber', async (req, res) => {
  try {
    const orderNumber = normalizeCode(req.params.orderNumber);
    const order = await Order.findOne({ orderNumber }).select(
      'orderNumber tableNumber customerName items bill payment kitchenStatus tableCleared serviceAlerts createdAt'
    );
    if (!order) return res.status(404).json({ error: 'Order not found' });
    return res.json(order);
  } catch (err) {
    console.error('Fetch order error:', err);
    return res.status(500).json({ error: 'Failed to fetch order status' });
  }
});

// 7. Customer Table Service Bell
app.post('/api/orders/:orderNumber/service-alert', async (req, res) => {
  try {
    const { type } = req.body || {};
    if (!VALID_SERVICE_ALERTS.includes(type)) {
      return res.status(400).json({ error: 'Invalid service request type' });
    }

    const orderNumber = normalizeCode(req.params.orderNumber);
    const existing = await Order.findOne({ orderNumber }).select('tableCleared kitchenStatus');
    if (!existing) return res.status(404).json({ error: 'Order not found' });
    if (existing.tableCleared || existing.kitchenStatus === 'CANCELLED') {
      return res.status(400).json({ error: 'This order is already closed.' });
    }

    const order = await Order.findOneAndUpdate(
      { orderNumber },
      { $push: { serviceAlerts: { type, requestedAt: new Date(), resolved: false } } },
      { new: true }
    );

    return res.json({ ok: true, serviceAlerts: order.serviceAlerts });
  } catch (err) {
    console.error('Service alert error:', err);
    return res.status(500).json({ error: 'Failed to send table request' });
  }
});

// 8. Owner Authentication, Recovery & Account Security
app.post('/api/owner/login', loginLimiter, async (req, res) => {
  try {
    const { identifier, username, email, password } = req.body || {};
    const rawIdentifier = String(identifier || username || email || '').toLowerCase().trim();
    const rawPassword = String(password || '');

    if (!rawIdentifier || !rawPassword) {
      return res.status(400).json({ error: 'Username/email and password are required.' });
    }

    const admin = await Admin.findOne({
      $or: [{ username: rawIdentifier }, { email: rawIdentifier }],
    });

    if (!admin || !(await bcrypt.compare(rawPassword, admin.passwordHash))) {
      return res.status(401).json({ error: 'Invalid owner credentials' });
    }

    issueOwnerCookie(res, admin);

    return res.json({
      authenticated: true,
      ownerName: admin.ownerName,
      username: admin.username,
      email: admin.email || '',
      hasEmail: Boolean(admin.email),
    });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ error: 'Login failed' });
  }
});

app.get('/api/owner/session', verifyAdmin, (req, res) => {
  res.json({ authenticated: true, owner: req.owner });
});

app.post('/api/owner/logout', (req, res) => {
  res.clearCookie('sp_waffles_owner', ownerCookieOptions);
  res.json({ ok: true });
});

// Shared helper to issue & send a 6-digit single-use OTP (5-min expiry, bcrypt-hashed)
async function handleSendRecoveryOtp(req, res, purpose) {
  const genericMessage = 'If this email is registered, a 6-digit OTP has been sent.';
  try {
    if (!isMailerConfigured()) {
      return res.status(503).json({
        error: 'Email service is not configured on the server. Please set SMTP environment variables.',
      });
    }

    const cleanEmail = normalizeEmail(req.body?.email);
    if (!EMAIL_REGEX.test(cleanEmail)) {
      return res.status(400).json({ error: 'Please enter a valid registered email address.' });
    }

    const admin = await Admin.findOne({ email: cleanEmail }).select('+authOtp +passwordReset');
    if (!admin) {
      // Do not reveal whether the email exists in the database
      return res.json({ ok: true, expiresInSeconds: OTP_EXPIRY_MS / 1000, message: genericMessage });
    }

    const now = Date.now();
    const lastSentMs = admin.authOtp?.lastSentAt ? new Date(admin.authOtp.lastSentAt).getTime() : 0;
    if (lastSentMs && now - lastSentMs < OTP_RESEND_COOLDOWN_MS) {
      const waitSeconds = Math.ceil((OTP_RESEND_COOLDOWN_MS - (now - lastSentMs)) / 1000);
      return res.status(429).json({
        error: `Please wait ${waitSeconds} seconds before requesting another OTP.`,
      });
    }

    const otp = generateNumericOtp();
    const codeHash = await bcrypt.hash(otp, OTP_SALT_ROUNDS);
    const expiresAt = new Date(now + OTP_EXPIRY_MS);

    const updateSet = {
      'authOtp.codeHash': codeHash,
      'authOtp.purpose': purpose,
      'authOtp.expiresAt': expiresAt,
      'authOtp.attempts': 0,
      'authOtp.used': false,
      'authOtp.lastSentAt': new Date(now),
    };

    if (purpose === 'RESET_PASSWORD') {
      updateSet['passwordReset.tokenHash'] = null;
      updateSet['passwordReset.expiresAt'] = null;
      updateSet['passwordReset.used'] = true;
    }

    await Admin.updateOne({ _id: admin._id }, { $set: updateSet });

    try {
      await sendOtpEmail({
        to: admin.email,
        otp,
        purpose,
        ownerName: admin.ownerName || 'Owner',
      });
    } catch (mailErr) {
      // Roll back unsent OTP so no unused code remains active
      await Admin.updateOne(
        { _id: admin._id },
        {
          $set: {
            'authOtp.codeHash': null,
            'authOtp.purpose': null,
            'authOtp.expiresAt': null,
            'authOtp.attempts': 0,
            'authOtp.used': true,
            'authOtp.lastSentAt': null,
          },
        }
      );
      console.error('OTP email send error:', mailErr?.message || mailErr);
      return res.status(500).json({ error: 'Unable to send OTP email right now. Please check email settings.' });
    }

    return res.json({
      ok: true,
      expiresInSeconds: OTP_EXPIRY_MS / 1000,
      resendCooldownSeconds: OTP_RESEND_COOLDOWN_MS / 1000,
      message: genericMessage,
    });
  } catch (err) {
    console.error('Forgot OTP request error:', err);
    return res.status(500).json({ error: 'Unable to process OTP request right now.' });
  }
}

// Shared helper to verify and atomically consume a single-use OTP
async function verifyAndConsumeOtp(email, otp, expectedPurpose) {
  const admin = await Admin.findOne({ email }).select('+authOtp +passwordReset');
  if (!admin || !admin.authOtp) {
    return { ok: false, error: 'Invalid or expired OTP.' };
  }

  const stored = admin.authOtp;
  const now = Date.now();
  const isExpired = !stored.expiresAt || new Date(stored.expiresAt).getTime() <= now;

  if (
    stored.used ||
    stored.purpose !== expectedPurpose ||
    !stored.codeHash ||
    isExpired ||
    stored.attempts >= OTP_MAX_ATTEMPTS
  ) {
    return { ok: false, error: 'Invalid or expired OTP. Please request a new one.' };
  }

  const isMatch = await bcrypt.compare(otp, stored.codeHash);
  if (!isMatch) {
    const nextAttempts = (stored.attempts || 0) + 1;
    const failUpdate =
      nextAttempts >= OTP_MAX_ATTEMPTS
        ? {
            $set: {
              'authOtp.attempts': nextAttempts,
              'authOtp.used': true,
              'authOtp.codeHash': null,
              'authOtp.expiresAt': null,
            },
          }
        : { $inc: { 'authOtp.attempts': 1 } };

    await Admin.updateOne({ _id: admin._id }, failUpdate);

    if (nextAttempts >= OTP_MAX_ATTEMPTS) {
      return {
        ok: false,
        error: 'Too many invalid OTP attempts. Please request a new OTP.',
      };
    }

    const remaining = OTP_MAX_ATTEMPTS - nextAttempts;
    return {
      ok: false,
      error: `Incorrect OTP. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`,
    };
  }

  const consumeSet = {
    'authOtp.used': true,
    'authOtp.codeHash': null,
    'authOtp.purpose': null,
    'authOtp.expiresAt': null,
    'authOtp.attempts': 0,
  };

  let resetToken = null;
  if (expectedPurpose === 'RESET_PASSWORD') {
    resetToken = crypto.randomBytes(32).toString('hex');
    consumeSet['passwordReset.tokenHash'] = hashResetToken(resetToken);
    consumeSet['passwordReset.expiresAt'] = new Date(now + RESET_TOKEN_EXPIRY_MS);
    consumeSet['passwordReset.used'] = false;
  }

  const consumed = await Admin.findOneAndUpdate(
    {
      _id: admin._id,
      'authOtp.codeHash': stored.codeHash,
      'authOtp.purpose': expectedPurpose,
      'authOtp.used': false,
    },
    { $set: consumeSet },
    { new: true }
  );

  if (!consumed) {
    return { ok: false, error: 'OTP has already been used or expired. Please request a new one.' };
  }

  return { ok: true, admin: consumed, resetToken };
}

app.post('/api/owner/forgot-password', otpRequestLimiter, (req, res) =>
  handleSendRecoveryOtp(req, res, 'RESET_PASSWORD')
);

app.post('/api/owner/verify-reset-otp', otpVerifyLimiter, async (req, res) => {
  try {
    const cleanEmail = normalizeEmail(req.body?.email);
    const cleanOtp = String(req.body?.otp || '').trim();

    if (!EMAIL_REGEX.test(cleanEmail)) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }
    if (!OTP_REGEX.test(cleanOtp)) {
      return res.status(400).json({ error: 'OTP must be a 6-digit number.' });
    }

    const result = await verifyAndConsumeOtp(cleanEmail, cleanOtp, 'RESET_PASSWORD');
    if (!result.ok) {
      return res.status(400).json({ error: result.error });
    }

    return res.json({
      ok: true,
      resetToken: result.resetToken,
      expiresInSeconds: RESET_TOKEN_EXPIRY_MS / 1000,
      message: 'OTP verified. You can now create a new password.',
    });
  } catch (err) {
    console.error('Verify reset OTP error:', err);
    return res.status(500).json({ error: 'Failed to verify OTP.' });
  }
});

app.post('/api/owner/reset-password', passwordResetLimiter, async (req, res) => {
  try {
    const cleanEmail = normalizeEmail(req.body?.email);
    const resetToken = String(req.body?.resetToken || '').trim();
    const newPassword = String(req.body?.newPassword || '');
    const confirmPassword = req.body?.confirmPassword;

    if (!EMAIL_REGEX.test(cleanEmail) || !RESET_TOKEN_REGEX.test(resetToken)) {
      return res.status(400).json({ error: 'Invalid or expired reset authorization.' });
    }

    const pwdError = validateNewPassword(newPassword);
    if (pwdError) {
      return res.status(400).json({ error: pwdError });
    }
    if (confirmPassword !== undefined && String(confirmPassword) !== newPassword) {
      return res.status(400).json({ error: 'New password and confirm password do not match.' });
    }

    const admin = await Admin.findOne({ email: cleanEmail }).select('+passwordReset +authOtp');
    if (!admin || !admin.passwordReset) {
      return res.status(400).json({ error: 'Invalid or expired reset authorization.' });
    }

    const pr = admin.passwordReset;
    const isExpired = !pr.expiresAt || new Date(pr.expiresAt).getTime() <= Date.now();
    const incomingHash = hashResetToken(resetToken);

    if (pr.used || !pr.tokenHash || isExpired || !safeEqualHex(incomingHash, pr.tokenHash)) {
      return res.status(400).json({
        error: 'Reset session expired or invalid. Please request a new OTP.',
      });
    }

    const newPasswordHash = await bcrypt.hash(newPassword, BCRYPT_SALT_ROUNDS);

    const updated = await Admin.findOneAndUpdate(
      {
        _id: admin._id,
        'passwordReset.tokenHash': pr.tokenHash,
        'passwordReset.used': false,
      },
      {
        $set: {
          passwordHash: newPasswordHash,
          passwordChangedAt: new Date(),
          'passwordReset.used': true,
          'passwordReset.tokenHash': null,
          'passwordReset.expiresAt': null,
          'authOtp.used': true,
          'authOtp.codeHash': null,
          'authOtp.purpose': null,
          'authOtp.expiresAt': null,
          'authOtp.attempts': 0,
        },
        $inc: { tokenVersion: 1 },
      },
      { new: true }
    );

    if (!updated) {
      return res.status(400).json({
        error: 'Reset link has already been used. Please request a new OTP.',
      });
    }

    res.clearCookie('sp_waffles_owner', ownerCookieOptions);
    return res.json({
      ok: true,
      message: 'Password reset successful. Please sign in with your new password.',
    });
  } catch (err) {
    console.error('Reset password error:', err);
    return res.status(500).json({ error: 'Failed to reset password.' });
  }
});

app.post('/api/owner/forgot-username', otpRequestLimiter, (req, res) =>
  handleSendRecoveryOtp(req, res, 'RECOVER_USERNAME')
);

app.post('/api/owner/verify-username-otp', otpVerifyLimiter, async (req, res) => {
  try {
    const cleanEmail = normalizeEmail(req.body?.email);
    const cleanOtp = String(req.body?.otp || '').trim();

    if (!EMAIL_REGEX.test(cleanEmail)) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }
    if (!OTP_REGEX.test(cleanOtp)) {
      return res.status(400).json({ error: 'OTP must be a 6-digit number.' });
    }

    const result = await verifyAndConsumeOtp(cleanEmail, cleanOtp, 'RECOVER_USERNAME');
    if (!result.ok) {
      return res.status(400).json({ error: result.error });
    }

    return res.json({
      ok: true,
      username: result.admin.username,
      message: 'OTP verified. Your username has been recovered.',
    });
  } catch (err) {
    console.error('Verify username OTP error:', err);
    return res.status(500).json({ error: 'Failed to verify OTP.' });
  }
});

app.post('/api/owner/change-password', verifyAdmin, accountUpdateLimiter, async (req, res) => {
  try {
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');
    const confirmPassword = req.body?.confirmPassword;

    if (!currentPassword) {
      return res.status(400).json({ error: 'Current password is required.' });
    }

    const pwdError = validateNewPassword(newPassword);
    if (pwdError) {
      return res.status(400).json({ error: pwdError });
    }
    if (confirmPassword !== undefined && String(confirmPassword) !== newPassword) {
      return res.status(400).json({ error: 'New password and confirm password do not match.' });
    }
    if (currentPassword === newPassword) {
      return res.status(400).json({ error: 'New password must be different from your current password.' });
    }

    const admin = await Admin.findById(req.owner.id);
    if (!admin) {
      return res.status(404).json({ error: 'Admin account not found.' });
    }

    const isCurrentValid = await bcrypt.compare(currentPassword, admin.passwordHash);
    if (!isCurrentValid) {
      return res.status(401).json({ error: 'Current password is incorrect.' });
    }

    admin.passwordHash = await bcrypt.hash(newPassword, BCRYPT_SALT_ROUNDS);
    admin.passwordChangedAt = new Date();
    admin.tokenVersion = (Number(admin.tokenVersion) || 0) + 1;
    await admin.save();

    // Refresh cookie for the current device while revoking older sessions
    issueOwnerCookie(res, admin);

    return res.json({
      ok: true,
      message: 'Password changed successfully. Other sessions have been signed out.',
    });
  } catch (err) {
    console.error('Change password error:', err);
    return res.status(500).json({ error: 'Failed to change password.' });
  }
});

app.post('/api/owner/register-email', verifyAdmin, accountUpdateLimiter, async (req, res) => {
  try {
    const cleanEmail = normalizeEmail(req.body?.email);
    const currentPassword = String(req.body?.currentPassword || '');

    if (!EMAIL_REGEX.test(cleanEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (!currentPassword) {
      return res.status(400).json({ error: 'Please enter your current password to confirm.' });
    }

    const admin = await Admin.findById(req.owner.id);
    if (!admin) {
      return res.status(404).json({ error: 'Admin account not found.' });
    }

    const isPasswordValid = await bcrypt.compare(currentPassword, admin.passwordHash);
    if (!isPasswordValid) {
      return res.status(401).json({ error: 'Current password is incorrect.' });
    }

    const conflict = await Admin.findOne({ email: cleanEmail, _id: { $ne: admin._id } });
    if (conflict) {
      return res.status(409).json({ error: 'This email is already registered to another admin account.' });
    }

    admin.email = cleanEmail;
    await admin.save();

    return res.json({
      ok: true,
      email: admin.email,
      hasEmail: true,
      message: 'Recovery email saved successfully.',
    });
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({ error: 'This email is already registered to another admin account.' });
    }
    console.error('Register email error:', err);
    return res.status(500).json({ error: 'Failed to save recovery email.' });
  }
});

const DATE_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

function parseTimezoneOffsetMinutes(raw) {
  const num = Number(raw);
  if (!Number.isFinite(num)) return 0;
  return Math.max(-840, Math.min(840, Math.trunc(num)));
}

function getLocalDayRangeUtc(year, monthOneBased, day, tzOffsetMinutes) {
  const probe = new Date(Date.UTC(year, monthOneBased - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== monthOneBased - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  const startMs = Date.UTC(year, monthOneBased - 1, day, 0, 0, 0, 0) + tzOffsetMinutes * 60 * 1000;
  return {
    start: new Date(startMs),
    end: new Date(startMs + DAY_MS),
    dateKey: `${String(year).padStart(4, '0')}-${String(monthOneBased).padStart(2, '0')}-${String(
      day
    ).padStart(2, '0')}`,
  };
}

function resolveHistoryDateRange(dateFilterRaw, customDateRaw, tzOffsetRaw) {
  const filter = String(dateFilterRaw || 'today').trim().toLowerCase();
  const tzOffsetMinutes = parseTimezoneOffsetMinutes(tzOffsetRaw);

  if (filter === 'all') {
    return { ok: true, filter: 'all', dateKey: 'all', query: {} };
  }

  if (filter === 'today' || filter === 'yesterday') {
    const shiftedNow = new Date(Date.now() - tzOffsetMinutes * 60 * 1000);
    if (filter === 'yesterday') {
      shiftedNow.setUTCDate(shiftedNow.getUTCDate() - 1);
    }
    const range = getLocalDayRangeUtc(
      shiftedNow.getUTCFullYear(),
      shiftedNow.getUTCMonth() + 1,
      shiftedNow.getUTCDate(),
      tzOffsetMinutes
    );
    return {
      ok: true,
      filter,
      dateKey: range.dateKey,
      query: { createdAt: { $gte: range.start, $lt: range.end } },
    };
  }

  if (filter === 'custom') {
    const dateStr = String(customDateRaw || '').trim();
    if (!DATE_KEY_REGEX.test(dateStr)) {
      return { ok: false, error: 'Please select a valid date (YYYY-MM-DD).' };
    }
    const [y, m, d] = dateStr.split('-').map(Number);
    const range = getLocalDayRangeUtc(y, m, d, tzOffsetMinutes);
    if (!range) {
      return { ok: false, error: 'Invalid calendar date selected.' };
    }
    return {
      ok: true,
      filter: 'custom',
      dateKey: range.dateKey,
      query: { createdAt: { $gte: range.start, $lt: range.end } },
    };
  }

  return { ok: false, error: 'Invalid date filter. Use today, yesterday, custom, or all.' };
}

// 9. Protected Owner Orders, History & Tables
app.get('/api/owner/orders', verifyAdmin, async (req, res) => {
  try {
    const includeCleared = String(req.query?.includeCleared || '').toLowerCase() === 'true';
    const filter = includeCleared ? {} : { hiddenFromKitchen: { $ne: true } };
    const orders = await Order.find(filter).sort({ createdAt: -1 }).limit(100);
    res.json(orders);
  } catch (err) {
    console.error('Load orders error:', err);
    res.status(500).json({ error: 'Failed to load orders' });
  }
});

app.get('/api/owner/orders/history', verifyAdmin, async (req, res) => {
  try {
    const { dateFilter, date, tzOffset } = req.query || {};
    const resolved = resolveHistoryDateRange(dateFilter, date, tzOffset);
    if (!resolved.ok) {
      return res.status(400).json({ error: resolved.error });
    }

    const orders = await Order.find(resolved.query).sort({ createdAt: -1 }).limit(500);

    const summary = orders.reduce(
      (acc, ord) => {
        acc.totalOrders += 1;
        const isCancelled = ord.kitchenStatus === 'CANCELLED';
        const isPaid = ord.payment?.status === 'PAID';
        const grandTotal = Number(ord.bill?.grandTotal) || 0;

        if (isCancelled) {
          acc.cancelledOrders += 1;
        } else if (isPaid) {
          acc.paidOrders += 1;
          acc.totalRevenue += grandTotal;
        } else {
          acc.pendingOrders += 1;
        }
        return acc;
      },
      { totalOrders: 0, totalRevenue: 0, paidOrders: 0, pendingOrders: 0, cancelledOrders: 0 }
    );

    return res.json({
      filter: resolved.filter,
      date: resolved.dateKey,
      summary,
      orders,
    });
  } catch (err) {
    console.error('Load order history error:', err);
    return res.status(500).json({ error: 'Failed to load order history.' });
  }
});

app.post('/api/owner/orders/clear-completed', verifyAdmin, async (req, res) => {
  try {
    // Only archive orders that are BOTH served AND paid.
    // Never delete from MongoDB and never clear pending, preparing, ready, unpaid, or cancelled orders.
    const result = await Order.updateMany(
      {
        kitchenStatus: 'SERVED',
        'payment.status': 'PAID',
        hiddenFromKitchen: { $ne: true },
      },
      {
        $set: {
          hiddenFromKitchen: true,
          clearedFromKitchenAt: new Date(),
        },
      }
    );

    const clearedCount = Number(result?.modifiedCount) || 0;
    return res.json({
      ok: true,
      clearedCount,
      message:
        clearedCount > 0
          ? `Cleared ${clearedCount} completed ${clearedCount === 1 ? 'order' : 'orders'} from Kitchen. Kept safely in Order History.`
          : 'No completed (served & paid) orders to clear.',
    });
  } catch (err) {
    console.error('Clear completed orders error:', err);
    return res.status(500).json({ error: 'Failed to clear completed orders.' });
  }
});

app.delete('/api/owner/orders', verifyAdmin, async (req, res) => {
  try {
    const source = { ...(req.query || {}), ...(req.body || {}) };
    const { dateFilter, date, tzOffset, confirmAllDates } = source;

    const normalizedFilter = String(dateFilter || '').trim().toLowerCase();
    if (!['today', 'yesterday', 'custom', 'all'].includes(normalizedFilter)) {
      return res.status(400).json({
        error: 'Please specify a valid dateFilter (today, yesterday, custom, or all).',
      });
    }

    if (normalizedFilter === 'all' && String(confirmAllDates || '').trim() !== 'DELETE ALL') {
      return res.status(400).json({
        error: 'Extra confirmation required. Please type "DELETE ALL" to delete all orders.',
      });
    }

    const resolved = resolveHistoryDateRange(normalizedFilter, date, tzOffset);
    if (!resolved.ok) {
      return res.status(400).json({ error: resolved.error });
    }

    const result = await Order.deleteMany(resolved.query);
    const deletedCount = Number(result?.deletedCount) || 0;

    return res.json({
      ok: true,
      filter: resolved.filter,
      date: resolved.dateKey,
      deletedCount,
      message:
        deletedCount > 0
          ? `Permanently deleted ${deletedCount} ${deletedCount === 1 ? 'order' : 'orders'}.`
          : 'No matching orders found to delete.',
    });
  } catch (err) {
    console.error('Delete orders by date error:', err);
    return res.status(500).json({ error: 'Failed to delete orders.' });
  }
});

app.patch('/api/owner/orders/:id', verifyAdmin, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid order ID' });
    }

    const { kitchenStatus, paymentStatus, tableCleared, resolveAlerts } = req.body || {};
    if (kitchenStatus !== undefined && !VALID_KITCHEN_STATUSES.includes(kitchenStatus)) {
      return res.status(400).json({ error: 'Invalid kitchen status' });
    }
    if (paymentStatus !== undefined && !VALID_PAYMENT_STATUSES.includes(paymentStatus)) {
      return res.status(400).json({ error: 'Invalid payment status' });
    }

    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found' });

    if (kitchenStatus !== undefined) order.kitchenStatus = kitchenStatus;
    if (paymentStatus !== undefined) order.payment.status = paymentStatus;
    if (typeof tableCleared === 'boolean') order.tableCleared = tableCleared;
    if (resolveAlerts) {
      order.serviceAlerts.forEach((a) => {
        a.resolved = true;
      });
    }

    await order.save();
    return res.json(order);
  } catch (err) {
    console.error('Update order error:', err);
    return res.status(500).json({ error: 'Failed to update order' });
  }
});

app.delete('/api/owner/orders/:id', verifyAdmin, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid order ID' });
    }

    const deleted = await Order.findByIdAndDelete(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: 'Order not found' });
    }

    return res.json({
      ok: true,
      deletedId: deleted._id,
      orderNumber: deleted.orderNumber,
      message: `Permanently deleted order ${deleted.orderNumber}.`,
    });
  } catch (err) {
    console.error('Delete order error:', err);
    return res.status(500).json({ error: 'Failed to delete order.' });
  }
});

// 10. Protected Owner Menu Stock Toggle (backward-compatible)
app.patch('/api/owner/menu/:id/stock', verifyAdmin, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid menu item ID' });
    }

    const item = await MenuItem.findById(req.params.id);
    if (!item) return res.status(404).json({ error: 'Menu item not found' });

    item.inStock =
      typeof req.body?.available === 'boolean'
        ? req.body.available
        : typeof req.body?.inStock === 'boolean'
        ? req.body.inStock
        : !item.inStock;
    await item.save();
    return res.json(item);
  } catch (err) {
    console.error('Update stock error:', err);
    return res.status(500).json({ error: 'Failed to update stock' });
  }
});

// 404 handler for unknown API routes
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

// Global JSON error handler (CORS, invalid JSON body, unexpected errors)
app.use((err, req, res, next) => {
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON request body.' });
  }
  if (err?.message === 'Not allowed by CORS') {
    return res.status(403).json({ error: 'Origin not allowed by CORS policy.' });
  }
  console.error('Unhandled server error:', err);
  return res.status(500).json({ error: 'Internal server error.' });
});

if (!process.env.MONGODB_URI) {
  console.error('Startup error: MONGODB_URI is missing in environment / backend/.env');
  process.exit(1);
}
if (!process.env.JWT_SECRET) {
  console.error('Startup error: JWT_SECRET is missing in environment / backend/.env');
  process.exit(1);
}

mongoose
  .connect(process.env.MONGODB_URI)
  .then(() => {
    app.listen(PORT, () => {
      console.log(`SP Waffles & Cafe API running on port ${PORT}`);
    });
  })
  .catch((err) => {
    console.error('MongoDB Atlas connection error:', err);
    process.exit(1);
  });
