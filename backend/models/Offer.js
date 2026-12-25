import mongoose from 'mongoose';

const offerSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      maxlength: 32,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    discountType: {
      type: String,
      required: true,
      enum: ['percent', 'flat'],
    },
    discountValue: {
      type: Number,
      required: true,
      min: 0,
    },
    minOrder: {
      type: Number,
      default: 0,
      min: 0,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true }
);

offerSchema.index({ isActive: 1, createdAt: -1 });

export default mongoose.model('Offer', offerSchema);
