import mongoose from 'mongoose';

const otpSubSchema = new mongoose.Schema(
  {
    codeHash: { type: String, default: null },
    purpose: {
      type: String,
      enum: ['RESET_PASSWORD', 'RECOVER_USERNAME', null],
      default: null,
    },
    expiresAt: { type: Date, default: null },
    attempts: { type: Number, default: 0, min: 0 },
    used: { type: Boolean, default: false },
    lastSentAt: { type: Date, default: null },
  },
  { _id: false }
);

const passwordResetSubSchema = new mongoose.Schema(
  {
    tokenHash: { type: String, default: null },
    expiresAt: { type: Date, default: null },
    used: { type: Boolean, default: false },
  },
  { _id: false }
);

const adminSchema = new mongoose.Schema(
  {
    username: { type: String, required: true, unique: true, lowercase: true, trim: true },
    email: {
      type: String,
      lowercase: true,
      trim: true,
      unique: true,
      sparse: true,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Please provide a valid email address.'],
    },
    passwordHash: { type: String, required: true },
    ownerName: { type: String, default: 'Shubham Patil' },
    role: { type: String, default: 'OWNER' },
    tokenVersion: { type: Number, default: 0 },
    passwordChangedAt: { type: Date, default: null },
    authOtp: {
      type: otpSubSchema,
      default: () => ({}),
      select: false,
    },
    passwordReset: {
      type: passwordResetSubSchema,
      default: () => ({}),
      select: false,
    },
  },
  { timestamps: true }
);

export default mongoose.model('Admin', adminSchema);
