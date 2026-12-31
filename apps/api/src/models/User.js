import mongoose from 'mongoose';

const webauthnCredentialSchema = new mongoose.Schema(
  {
    credentialId: { type: String, required: true }, // base64url
    publicKey: { type: String, required: true }, // base64url
    counter: { type: Number, default: 0 },
    transports: [String],
    deviceName: String,
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const scannerLinkSchema = new mongoose.Schema(
  {
    device: { type: mongoose.Schema.Types.ObjectId, ref: 'Device', required: true },
    scannerUserId: { type: String, required: true }, // ID the scanner reports after matching on-device
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    organization: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    staffId: { type: String, required: true, trim: true },
    phone: String,
    department: String,
    role: { type: String, enum: ['owner', 'admin', 'manager', 'employee', 'student'], default: 'employee' },
    passwordHash: { type: String, required: true, select: false },
    active: { type: Boolean, default: true },
    emailUnverified: { type: Boolean, default: false }, // true until the person opens the emailed link; accounts made before this existed are not affected
    passwordChangedAt: Date, // sign-in tokens issued before this moment stop working
    webauthnCredentials: [webauthnCredentialSchema],
    scannerLinks: [scannerLinkSchema],
    currentChallenge: { type: String, select: false },
    // The phone set up in the ClockAm app. Its private key stays on the phone, behind the fingerprint or face check.
    phoneApp: {
      publicKey: { type: String, select: false },
      addedAt: Date,
      challenge: { type: String, select: false },
      challengeAction: { type: String, select: false },
      challengeExpires: { type: Date, select: false },
    },
    loginAttempts: { type: Number, select: false },
    loginWindowEnds: { type: Date, select: false },
    enrolCodeHash: { type: String, select: false }, // students: one-time code to set up their phone
    enrolCodeExpires: { type: Date, select: false },
    enrolFailures: { type: Number, default: 0, select: false },
  },
  { timestamps: true }
);

userSchema.index({ organization: 1, email: 1 }, { unique: true });
userSchema.index({ organization: 1, staffId: 1 }, { unique: true });

export const User = mongoose.model('User', userSchema);
