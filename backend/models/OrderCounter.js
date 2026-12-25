import mongoose from 'mongoose';

const orderCounterSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true }, // Cafe local date key: YYYY-MM-DD
    seq: { type: Number, required: true, default: 0, min: 0 },
  },
  { versionKey: false }
);

export default mongoose.model('OrderCounter', orderCounterSchema);
