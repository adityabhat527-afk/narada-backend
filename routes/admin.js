// ============================================
// routes/admin.js – Admin-only Routes
// GET   /api/admin/applications         → List all applications
// PATCH /api/admin/applications/:id/status → Update status
// GET   /api/admin/users                → List all users
// DELETE /api/admin/users/:id           → Delete user
// GET   /api/admin/stats                → Dashboard stats
// ============================================
const express  = require('express');
const { protect, adminOnly } = require('../middleware/auth');
const LoanApplication = require('../models/LoanApplication');
const User = require('../models/User');

const router = express.Router();

// All admin routes require authentication + admin role
router.use(protect, adminOnly);

// ============================================
// @route   GET /api/admin/stats
// @desc    Dashboard summary statistics
// @access  Admin
// ============================================
router.get('/stats', async (req, res, next) => {
  try {
    const [total, pending, approved, rejected, totalUsers] = await Promise.all([
      LoanApplication.countDocuments(),
      LoanApplication.countDocuments({ status: 'pending' }),
      LoanApplication.countDocuments({ status: 'approved' }),
      LoanApplication.countDocuments({ status: 'rejected' }),
      User.countDocuments({ role: 'user' }),
    ]);

    // Loan type breakdown
    const breakdown = await LoanApplication.aggregate([
      { $group: {
          _id: '$loanType',
          count:    { $sum: 1 },
          totalAmt: { $sum: '$amount' },
          approved: { $sum: { $cond: [{ $eq: ['$status','approved'] }, 1, 0] } },
          rejected: { $sum: { $cond: [{ $eq: ['$status','rejected'] }, 1, 0] } },
      }},
      { $sort: { count: -1 } },
    ]);

    // Volume stats
    const volumeAgg = await LoanApplication.aggregate([
      { $group: {
          _id: null,
          totalVolume: { $sum: '$amount' },
          avgAmount:   { $avg: '$amount' },
      }},
    ]);

    res.status(200).json({
      success: true,
      stats: {
        total, pending, approved, rejected, totalUsers,
        breakdown,
        totalVolume: volumeAgg[0]?.totalVolume || 0,
        avgAmount:   Math.round(volumeAgg[0]?.avgAmount || 0),
      },
    });
  } catch (err) {
    next(err);
  }
});

// ============================================
// @route   GET /api/admin/applications
// @desc    Get all applications with filters & pagination
// @access  Admin
// ============================================
router.get('/applications', async (req, res, next) => {
  try {
    const {
      page     = 1,
      limit    = 20,
      status,
      loanType,
      search,
      sortBy   = 'createdAt',
      order    = 'desc',
    } = req.query;

    // Build query
    const query = {};
    if (status)   query.status   = status;
    if (loanType) query.loanType = loanType;
    if (search) {
      query.$or = [
        { fullName: { $regex: search, $options: 'i' } },
        { email:    { $regex: search, $options: 'i' } },
        { pan:      { $regex: search, $options: 'i' } },
        { phone:    { $regex: search, $options: 'i' } },
        { referenceNumber: { $regex: search, $options: 'i' } },
      ];
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const sortOrder = order === 'asc' ? 1 : -1;

    const [applications, total] = await Promise.all([
      LoanApplication.find(query)
        .select('-documents -ipAddress -userAgent')
        .sort({ [sortBy]: sortOrder })
        .skip(skip)
        .limit(parseInt(limit))
        .populate('userId', 'name email'),
      LoanApplication.countDocuments(query),
    ]);

    res.status(200).json({
      success: true,
      total,
      page:    parseInt(page),
      pages:   Math.ceil(total / parseInt(limit)),
      applications,
    });
  } catch (err) {
    next(err);
  }
});

// ============================================
// @route   GET /api/admin/applications/:id
// @desc    Get single application details (with documents)
// @access  Admin
// ============================================
router.get('/applications/:id', async (req, res, next) => {
  try {
    const app = await LoanApplication.findById(req.params.id)
      .populate('userId', 'name email phone');

    if (!app) {
      return res.status(404).json({ success: false, message: 'Application not found' });
    }

    res.status(200).json({ success: true, application: app });
  } catch (err) {
    next(err);
  }
});

// ============================================
// @route   PATCH /api/admin/applications/:id/status
// @desc    Update application status
// @access  Admin
// ============================================
router.patch('/applications/:id/status', async (req, res, next) => {
  try {
    const { status, note } = req.body;

    const validStatuses = ['pending', 'under-review', 'approved', 'rejected'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        message: `Invalid status. Must be one of: ${validStatuses.join(', ')}`,
      });
    }

    const app = await LoanApplication.findByIdAndUpdate(
      req.params.id,
      {
        status,
        adminNote: note || '',
        $push: {
          statusHistory: {
            status,
            changedBy: req.user._id,
            note:      note || `Status changed to ${status}`,
            changedAt: new Date(),
          },
        },
      },
      { new: true, runValidators: true }
    );

    if (!app) {
      return res.status(404).json({ success: false, message: 'Application not found' });
    }

    res.status(200).json({
      success: true,
      message: `Application status updated to "${status}"`,
      application: app,
    });
  } catch (err) {
    next(err);
  }
});

// ============================================
// @route   DELETE /api/admin/applications/:id
// @desc    Delete an application
// @access  Admin
// ============================================
router.delete('/applications/:id', async (req, res, next) => {
  try {
    const app = await LoanApplication.findByIdAndDelete(req.params.id);
    if (!app) {
      return res.status(404).json({ success: false, message: 'Application not found' });
    }
    res.status(200).json({ success: true, message: 'Application deleted successfully' });
  } catch (err) {
    next(err);
  }
});

// ============================================
// @route   GET /api/admin/users
// @desc    Get all registered users
// @access  Admin
// ============================================
router.get('/users', async (req, res, next) => {
  try {
    const { page = 1, limit = 20, search, role } = req.query;
    const query = {};
    if (role)   query.role = role;
    if (search) {
      query.$or = [
        { name:  { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
        { phone: { $regex: search, $options: 'i' } },
      ];
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const [users, total] = await Promise.all([
      User.find(query).sort({ createdAt: -1 }).skip(skip).limit(parseInt(limit)),
      User.countDocuments(query),
    ]);

    res.status(200).json({
      success: true,
      total,
      page: parseInt(page),
      pages: Math.ceil(total / parseInt(limit)),
      users,
    });
  } catch (err) {
    next(err);
  }
});

// ============================================
// @route   PATCH /api/admin/users/:id/status
// @desc    Toggle user active/inactive
// @access  Admin
// ============================================
router.patch('/users/:id/status', async (req, res, next) => {
  try {
    const { isActive } = req.body;
    const user = await User.findByIdAndUpdate(
      req.params.id,
      { isActive },
      { new: true }
    );
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    res.status(200).json({ success: true, message: `User ${isActive ? 'activated' : 'deactivated'}`, user });
  } catch (err) {
    next(err);
  }
});

// ============================================
// @route   DELETE /api/admin/users/:id
// @desc    Delete a user
// @access  Admin
// ============================================
router.delete('/users/:id', async (req, res, next) => {
  try {
    if (req.params.id === req.user._id.toString()) {
      return res.status(400).json({ success: false, message: 'Cannot delete your own account' });
    }
    const user = await User.findByIdAndDelete(req.params.id);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    res.status(200).json({ success: true, message: 'User deleted successfully' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
