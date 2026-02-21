// ============================================
// config/seed.js – Seed Admin User
// Run: node config/seed.js
// ============================================
require('dotenv').config({ path: '../.env' });
const mongoose = require('mongoose');
const bcrypt   = require('bcryptjs');
const User     = require('../models/User');

async function seed() {
  try {
    await mongoose.connect(process.env.MONGO_URI || 'mongodb://localhost:27017/narada_services');
    console.log('📦 Connected to MongoDB');

    // Check if admin already exists
    const existing = await User.findOne({ role: 'admin' });
    if (existing) {
      console.log('✅ Admin already exists:', existing.email);
      process.exit(0);
    }

    const hashed = await bcrypt.hash(process.env.ADMIN_PASSWORD || 'Admin@1234', 12);
    await User.create({
      name:     process.env.ADMIN_NAME     || 'Admin User',
      email:    process.env.ADMIN_EMAIL    || 'admin@naradaservices.in',
      password: hashed,
      phone:    '9000000000',
      role:     'admin',
    });

    console.log('🌱 Admin user seeded successfully!');
    console.log(`   Email:    ${process.env.ADMIN_EMAIL || 'admin@naradaservices.in'}`);
    console.log(`   Password: ${process.env.ADMIN_PASSWORD || 'Admin@1234'}`);
    process.exit(0);
  } catch (err) {
    console.error('❌ Seed failed:', err.message);
    process.exit(1);
  }
}

seed();
