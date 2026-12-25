import mongoose from 'mongoose';

const orderItemSchema = new mongoose.Schema(
  {
    menuItemId: { type: mongoose.Schema.Types.ObjectId, ref: 'MenuItem' },
    name: { type: String, required: true },
    variant: { type: String, default: 'Standard' },
    unitPrice: { type: Number, required: true, min: 0 },
    qty: { type: Number, required: true, min: 1 },
    lineTotal: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    orderNumber: { type: String, required: true, unique: true },
    tableNumber: { type: Number, required: true, min: 1, max: 8 },
    customerName: { type: String, trim: true, default: 'Guest' },
    items: {
      type: [orderItemSchema],
      required: true,
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'Order must contain at least one item.',
      },
    },
    bill: {
      subtotal: { type: Number, required: true, min: 0 },
      discountAmount: { type: Number, default: 0, min: 0 },
      offerCode: { type: String, default: '', trim: true, uppercase: true },
      offerTitle: { type: String, default: '', trim: true },
      grandTotal: { type: Number, required: true, min: 0 },
    },
    payment: {
      method: {
        type: String,
        enum: ['CASH_COUNTER', 'ONLINE_UPI'],
        required: true,
      },
      status: {
        type: String,
        enum: ['PENDING', 'PAID'],
        default: 'PENDING',
      },
      upiId: { type: String, default: 'shubhamp.ehs-1@okicici' },
      transactionRef: { type: String, default: '', trim: true },
    },
    kitchenStatus: {
      type: String,
      enum: ['NEW', 'PREPARING', 'READY', 'SERVED', 'CANCELLED'],
      default: 'NEW',
    },
    tableCleared: { type: Boolean, default: false },
    hiddenFromKitchen: { type: Boolean, default: false },
    clearedFromKitchenAt: { type: Date, default: null },
    serviceAlerts: [
      {
        type: {
          type: String,
          enum: ['WATER', 'CUTLERY_TISSUES', 'BRING_BILL'],
          required: true,
        },
        requestedAt: { type: Date, default: Date.now },
        resolved: { type: Boolean, default: false },
      },
    ],
  },
  { timestamps: true }
);

orderSchema.index({ kitchenStatus: 1, createdAt: -1 });
orderSchema.index({ tableNumber: 1, tableCleared: 1 });
orderSchema.index({ hiddenFromKitchen: 1, createdAt: -1 });
orderSchema.index({ createdAt: -1 });

export default mongoose.model('Order', orderSchema);
