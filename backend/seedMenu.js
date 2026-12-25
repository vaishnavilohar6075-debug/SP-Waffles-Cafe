import 'dotenv/config';
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import MenuItem from './models/MenuItem.js';
import Admin from './models/Admin.js';
import Offer from './models/Offer.js';

const initialMenu = [
  // Mini Pancakes (8 PC / 12 PC)
  {
    name: 'Triple Choclolate Mini Pancakes',
    category: 'Mini Pancakes',
    price: 60,
    variants: [
      { label: '8 PC', price: 60 },
      { label: '12 PC', price: 80 },
    ],
  },
  {
    name: 'Marvel Hazulnut Mini Pancakes',
    category: 'Mini Pancakes',
    price: 60,
    variants: [
      { label: '8 PC', price: 60 },
      { label: '12 PC', price: 80 },
    ],
  },
  {
    name: 'Dark Temptation Mini Pancakes',
    category: 'Mini Pancakes',
    price: 60,
    variants: [
      { label: '8 PC', price: 60 },
      { label: '12 PC', price: 80 },
    ],
  },
  {
    name: 'Rose Choclolate Mini Pancakes',
    category: 'Mini Pancakes',
    price: 60,
    variants: [
      { label: '8 PC', price: 60 },
      { label: '12 PC', price: 70 },
    ],
  },
  {
    name: 'Milk Temptation Mini Pancakes',
    category: 'Mini Pancakes',
    price: 60,
    variants: [
      { label: '8 PC', price: 60 },
      { label: '12 PC', price: 70 },
    ],
  },
  {
    name: 'Dark & Milky Beast Mini Pancakes',
    category: 'Mini Pancakes',
    price: 70,
    variants: [
      { label: '8 PC', price: 70 },
      { label: '12 PC', price: 80 },
    ],
  },

  // Pocket Waffles
  { name: 'Choclolate Overloaded Pocket Waffle', category: 'Pocket Waffles', price: 90 },
  { name: 'Kitkat Nutella Waffle', category: 'Pocket Waffles', price: 110 },
  { name: 'Kiki & Oreo Waffle', category: 'Pocket Waffles', price: 130 },
  { name: 'Caramel Choclolate Waffle', category: 'Pocket Waffles', price: 130 },
  { name: 'Dark & White Fantasy', category: 'Pocket Waffles', price: 100 },
  { name: 'Rocky Road Fantasy', category: 'Pocket Waffles', price: 120 },
  { name: 'Biscoff Choclolate Waffle', category: 'Pocket Waffles', price: 140 },
  { name: 'Marvel Hazulnut Waffle', category: 'Pocket Waffles', price: 120 },
  { name: 'Pista Kunafa Waffle', category: 'Pocket Waffles', price: 140 },
  { name: 'Tripple Choclolate Waffle', category: 'Pocket Waffles', price: 100 },
  { name: 'Blueberry Fantasy', category: 'Pocket Waffles', price: 120 },
  { name: 'Butterscotch Waffle', category: 'Pocket Waffles', price: 130 },

  // Mini Waffles
  { name: 'Dark Choclolate Mini Waffle', category: 'Mini Waffles', price: 60 },
  { name: 'Milk Choclolate Mini Waffle', category: 'Mini Waffles', price: 60 },
  { name: 'Tripple Classic Mini Waffle', category: 'Mini Waffles', price: 70 },
  { name: 'Kiki & Oreo Mini Waffle', category: 'Mini Waffles', price: 70 },
  { name: 'Nutella Waffle Mini', category: 'Mini Waffles', price: 70 },
  { name: 'Red Velvet Fantasy Mini', category: 'Mini Waffles', price: 80 },

  // Bubble Waffles
  { name: 'Cream & Choco Bubble Waffle', category: 'Bubble Waffles', price: 130 },
  { name: 'Nutella & Berry Bubble Waffle', category: 'Bubble Waffles', price: 140 },
  { name: 'Nutella Pistachio Bubble Waffle', category: 'Bubble Waffles', price: 130 },
  { name: 'Mix Berry Waffle', category: 'Bubble Waffles', price: 140 },
  { name: 'Oreo Dinosaur Bubble Waffle', category: 'Bubble Waffles', price: 130 },
  { name: 'Biscoff Dinosaur Bubble Waffle', category: 'Bubble Waffles', price: 140 },

  // Sandwitches
  { name: 'Tandori Sandwitch', category: 'Sandwitches', price: 100 },
  { name: 'Chili Cheese Sandwitch', category: 'Sandwitches', price: 120 },
  { name: 'Bombay Sandwitch', category: 'Sandwitches', price: 110 },
  { name: 'Jumbo Mixed Sandwitch', category: 'Sandwitches', price: 130 },
  { name: 'Volcane Sandwitch', category: 'Sandwitches', price: 120 },
  { name: 'Choclolate Sandwitch', category: 'Sandwitches', price: 100 },

  // French Fries
  { name: 'Classic Salted Fries', category: 'French Fries', price: 50 },
  { name: 'Classic Chili Lime Fries', category: 'French Fries', price: 60 },

  // Desert Bowls
  { name: 'Milky & Dark Choclolate Bowl', category: 'Desert Bowls', price: 70 },
  { name: 'Dark Choclolate Bowl', category: 'Desert Bowls', price: 60 },
  { name: 'Almond Bowl', category: 'Desert Bowls', price: 80 },
  { name: 'Nutella Choclolate Bowl', category: 'Desert Bowls', price: 90 },
  { name: 'Kitkat & Oreo Bowl', category: 'Desert Bowls', price: 80 },
  { name: 'Blueberry Bowl', category: 'Desert Bowls', price: 90 },
  { name: 'Orange Bowl', category: 'Desert Bowls', price: 80 },
  { name: 'Strawberry Bowl (Seasonable)', category: 'Desert Bowls', price: 90 },
  { name: 'Lotti Choco Pie Bowl', category: 'Desert Bowls', price: 90 },
  { name: 'Rosy Cream Bowl', category: 'Desert Bowls', price: 70 },
  { name: 'SP Special Bowl', category: 'Desert Bowls', price: 90 },

  // Icecream
  { name: 'Butter Scotch Ice-Cream', category: 'Icecream', price: 35 },
  { name: 'Vanilla Ice-Cream', category: 'Icecream', price: 30 },
  { name: 'Kiki & Oreo Ice-Cream', category: 'Icecream', price: 40 },
  { name: 'Choclolate Ice-Cream', category: 'Icecream', price: 35 },

  // Cake Jars
  { name: 'Vanilla Oreo Jar', category: 'Cake Jars', price: 90 },
  { name: 'Black Forest Jar', category: 'Cake Jars', price: 90 },
  { name: 'Lotus Biscoff Jar', category: 'Cake Jars', price: 100 },
  { name: 'Double Choclolate Jar', category: 'Cake Jars', price: 90 },

  // Thick Shakes
  { name: 'Kitkat Mixed Shake', category: 'Thick Shakes', price: 100 },
  { name: 'Oreo & Kiki Shake', category: 'Thick Shakes', price: 110 },
  { name: 'Strawberry Milk Shake (Seasonable)', category: 'Thick Shakes', price: 100 },
  { name: 'Dark Fantasy Milk Shake', category: 'Thick Shakes', price: 120 },
  { name: 'Dry Fruit Milk Shake', category: 'Thick Shakes', price: 120 },

  // Smooties
  { name: 'Berry Smoothlie', category: 'Smooties', price: 90 },
  { name: 'Choclolate Banana Smoothie', category: 'Smooties', price: 80 },
  { name: 'Strawberry Smoothie', category: 'Smooties', price: 100 },

  // Cold Coffe
  { name: 'Hot Coffee', category: 'Cold Coffe', price: 50 },
  { name: 'Cold Coffee', category: 'Cold Coffe', price: 80 },
  { name: 'Cold Coffee with Ice-cream', category: 'Cold Coffe', price: 100 },

  // Combo
  { name: 'Sandwitch + Cold Coffee + French Fries', category: 'Combo', price: 200 },
  { name: 'Pocket Waffle + Cold Coffee + French Fries', category: 'Combo', price: 170 },
];

async function seed() {
  if (!process.env.MONGODB_URI) {
    throw new Error('MONGODB_URI is missing. Create backend/.env before running seed.');
  }

  await mongoose.connect(process.env.MONGODB_URI);

  const ops = initialMenu.map((item) => ({
    updateOne: {
      filter: { name: item.name },
      update: {
        $set: {
          category: item.category,
          price: item.price,
          variants: item.variants || [],
        },
        $setOnInsert: { inStock: true },
      },
      upsert: true,
    },
  }));
  await MenuItem.bulkWrite(ops);

  const existingAdmin = await Admin.findOne({ username: 'owner' });
  let adminStatus = 'owner account already exists';
  if (!existingAdmin) {
    const ownerPassword = process.env.OWNER_PASSWORD || 'spwaffles2026';
    const passwordHash = await bcrypt.hash(ownerPassword, 12);
    const ownerEmail = String(process.env.OWNER_EMAIL || '').toLowerCase().trim();
    const adminDoc = {
      username: 'owner',
      passwordHash,
      ownerName: 'Shubham Patil',
      role: 'OWNER',
    };
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail)) {
      adminDoc.email = ownerEmail;
    }
    await Admin.create(adminDoc);
    adminStatus = 'created owner account (username: owner)';
  }

  const starterOffers = [
    {
      code: 'WAFFLE10',
      title: '10% Off on Orders ₹150+',
      discountType: 'percent',
      discountValue: 10,
      minOrder: 150,
      isActive: true,
    },
    {
      code: 'SWEET30',
      title: 'Flat ₹30 Off on Orders ₹200+',
      discountType: 'flat',
      discountValue: 30,
      minOrder: 200,
      isActive: true,
    },
  ];
  await Offer.bulkWrite(
    starterOffers.map((offer) => ({
      updateOne: {
        filter: { code: offer.code },
        update: { $setOnInsert: offer },
        upsert: true,
      },
    }))
  );

  console.log(`Seeded ${initialMenu.length} menu items, ${starterOffers.length} starter offers, and ${adminStatus}.`);
  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error('Seed error:', err);
  process.exit(1);
});
