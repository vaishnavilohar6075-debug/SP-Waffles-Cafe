import mongoose from 'mongoose';

export const MENU_CATEGORIES = [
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

const menuItemSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    category: {
      type: String,
      required: true,
      enum: MENU_CATEGORIES,
    },
    price: { type: Number, required: true, min: 0 },
    variants: [
      {
        label: { type: String, required: true },
        price: { type: Number, required: true, min: 0 },
      },
    ],
    inStock: { type: Boolean, default: true },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

menuItemSchema
  .virtual('available')
  .get(function () {
    return this.inStock;
  })
  .set(function (value) {
    if (typeof value === 'boolean') {
      this.inStock = value;
    }
  });

export default mongoose.model('MenuItem', menuItemSchema);
