// ============================================
// routes/applications.js – Loan Application Routes
// POST /api/applications        → Submit new application
// GET  /api/applications/my     → Get user's own applications
// GET  /api/applications/:id    → Get single application
// ============================================
const express = require('express');
const multer  = require('multer');
const path    = require('path');
const fs      = require('fs');
const { body, validationResult } = require('express-validator');

const LoanApplication = require('../models/LoanApplication');
const { protect, optionalAuth } = require('../middleware/auth');

const router = express.Router();

// ---- Multer configuration for file uploads ----
const uploadDir = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename:    (req, file, cb) => {
    const ext      = path.extname(file.originalname);
    const safeName = file.fieldname + '-' + Date.now() + ext;
    cb(null, safeName);
  },
});

const fileFilter = (req, file, cb) => {
  const allowed = ['image/jpeg', 'image/png', 'image/jpg', 'application/pdf'];
  if (allowed.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error('Only JPG, PNG and PDF files are allowed'), false);
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: (parseInt(process.env.MAX_FILE_SIZE_MB) || 5) * 1024 * 1024 },
});

// Document fields expected
const docFields = upload.fields([
  { name: 'panCard',      maxCount: 1 },
  { name: 'aadhaarCard',  maxCount: 1 },
  { name: 'incomeProof',  maxCount: 3 },
  { name: 'bankStatement',maxCount: 1 },
  { name: 'other',        maxCount: 5 },
]);

// ---- Validation rules ----
const applicationValidation = [
  body('fullName').trim().notEmpty().withMessage('Full name is required').isLength({ max: 100 }),
  body('email').trim().isEmail().withMessage('Valid email is required').normalizeEmail(),
  body('phone').matches(/^[6-9]\d{9}$/).withMessage('Valid 10-digit phone number required'),
  body('pan').matches(/^[A-Z]{5}[0-9]{4}[A-Z]$/i).withMessage('Valid PAN required (e.g., ABCDE1234F)'),
  body('loanType').isIn(['personal','home','car','education','business']).withMessage('Invalid loan type'),
  body('amount').isFloat({ min: 10000, max: 100000000 }).withMessage('Loan amount must be between ₹10,000 and ₹10Cr'),
  body('income').isFloat({ min: 0 }).withMessage('Monthly income must be a positive number'),
];

// ============================================
// @route   POST /api/applications
// @desc    Submit a new loan application
// @access  Public (with optional auth)
// ============================================
router.post('/', optionalAuth, docFields, applicationValidation, async (req, res, next) => {
  try {
    // Validate input
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      // Cleanup uploaded files on validation failure
      Object.values(req.files || {}).flat().forEach(f => fs.unlink(f.path, () => {}));
      return res.status(400).json({
        success: false,
        message: errors.array()[0].msg,
        errors:  errors.array(),
      });
    }

    const {
      fullName, email, phone, pan, aadhaar, dob, address,
      loanType, amount, tenure, purpose,
      income, employment, employer,
    } = req.body;

    // Build documents array from uploaded files
    const documents = [];
    if (req.files) {
      Object.entries(req.files).forEach(([fieldName, files]) => {
        files.forEach(file => {
          documents.push({
            fieldName,
            originalName: file.originalname,
            filename:     file.filename,
            path:         file.path,
            size:         file.size,
            mimetype:     file.mimetype,
          });
        });
      });
    }

    // Create application
    const application = await LoanApplication.create({
      userId:     req.user?._id || null,
      fullName,
      email,
      phone,
      pan:        pan.toUpperCase(),
      aadhaar:    aadhaar || '',
      dob:        dob || null,
      address:    address || '',
      loanType,
      amount:     parseFloat(amount),
      tenure:     parseInt(tenure) || 60,
      purpose:    purpose || '',
      income:     parseFloat(income),
      employment: employment || '',
      employer:   employer || '',
      documents,
      ipAddress:  req.ip,
      userAgent:  req.headers['user-agent'],
      statusHistory: [{
        status:    'pending',
        note:      'Application submitted',
        changedAt: new Date(),
      }],
    });

    res.status(201).json({
      success: true,
      message: 'Application submitted successfully! Our team will contact you within 24 hours.',
      referenceNumber: application.referenceNumber,
      applicationId:   application._id,
    });
  } catch (err) {
    next(err);
  }
});

// ============================================
// @route   GET /api/applications/my
// @desc    Get authenticated user's applications
// @access  Private
// ============================================
router.get('/my', protect, async (req, res, next) => {
  try {
    const applications = await LoanApplication.find({ userId: req.user._id })
      .select('-documents -ipAddress -userAgent')
      .sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      count: applications.length,
      applications,
    });
  } catch (err) {
    next(err);
  }
});

// ============================================
// @route   GET /api/applications/:id
// @desc    Get a single application (owner or admin)
// @access  Private
// ============================================
router.get('/:id', protect, async (req, res, next) => {
  try {
    const app = await LoanApplication.findById(req.params.id);
    if (!app) {
      return res.status(404).json({ success: false, message: 'Application not found' });
    }

    // Only owner or admin can view
    if (app.userId?.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Access denied' });
    }

    res.status(200).json({ success: true, application: app });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
