// ============================================
// models/LoanApplication.js – Loan Application Schema
// ============================================
const mongoose = require('mongoose');

const loanApplicationSchema = new mongoose.Schema({
  // ---- Applicant Reference ----
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null, // Allow guest applications
  },

  // ---- Personal Details ----
  fullName: {
    type: String,
    required: [true, 'Full name is required'],
    trim: true,
  },
  email: {
    type: String,
    required: [true, 'Email is required'],
    lowercase: true,
    trim: true,
  },
  phone: {
    type: String,
    required: [true, 'Phone number is required'],
    trim: true,
  },
  pan: {
    type: String,
    required: [true, 'PAN number is required'],
    uppercase: true,
    trim: true,
    match: [/^[A-Z]{5}[0-9]{4}[A-Z]$/, 'Invalid PAN format'],
  },
  aadhaar: {
    type: String,
    trim: true,
  },
  dob: {
    type: Date,
  },
  address: {
    type: String,
    trim: true,
  },

  // ---- Loan Details ----
  loanType: {
    type: String,
    required: [true, 'Loan type is required'],
    enum: {
      values: ['personal', 'home', 'car', 'education', 'business'],
      message: '{VALUE} is not a valid loan type',
    },
  },
  amount: {
    type: Number,
    required: [true, 'Loan amount is required'],
    min: [10000, 'Minimum loan amount is ₹10,000'],
    max: [100000000, 'Maximum loan amount is ₹10 Crore'],
  },
  tenure: {
    type: Number, // in months
    default: 60,
    min: [1, 'Minimum tenure is 1 month'],
    max: [360, 'Maximum tenure is 360 months'],
  },
  purpose: {
    type: String,
    trim: true,
  },

  // ---- Financial Details ----
  income: {
    type: Number,
    required: [true, 'Monthly income is required'],
    min: [0, 'Income cannot be negative'],
  },
  employment: {
    type: String,
    enum: ['salaried', 'self-employed', 'business', 'student', ''],
    default: '',
  },
  employer: {
    type: String,
    trim: true,
  },

  // ---- Application Status ----
  status: {
    type: String,
    enum: {
      values: ['pending', 'under-review', 'approved', 'rejected'],
      message: '{VALUE} is not a valid status',
    },
    default: 'pending',
  },
  statusHistory: [{
    status:    { type: String },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    note:      { type: String },
    changedAt: { type: Date, default: Date.now },
  }],
  adminNote: {
    type: String,
    trim: true,
  },

  // ---- Documents ----
  documents: [{
    fieldName:    { type: String },
    originalName: { type: String },
    filename:     { type: String },
    path:         { type: String },
    size:         { type: Number },
    mimetype:     { type: String },
    uploadedAt:   { type: Date, default: Date.now },
  }],

  // ---- Reference Number ----
  referenceNumber: {
    type: String,
    unique: true,
  },

  // ---- Metadata ----
  ipAddress: String,
  userAgent: String,
}, {
  timestamps: true,
});

// ---- Indexes ----
loanApplicationSchema.index({ status: 1 });
loanApplicationSchema.index({ loanType: 1 });
loanApplicationSchema.index({ email: 1 });
loanApplicationSchema.index({ referenceNumber: 1 });
loanApplicationSchema.index({ createdAt: -1 });

// ---- Auto-generate reference number ----
loanApplicationSchema.pre('save', async function (next) {
  if (!this.referenceNumber) {
    const prefix = 'NS';
    const timestamp = Date.now().toString().slice(-6);
    const random = Math.floor(Math.random() * 1000).toString().padStart(3, '0');
    this.referenceNumber = `${prefix}${timestamp}${random}`;
  }
  next();
});

module.exports = mongoose.model('LoanApplication', loanApplicationSchema);
