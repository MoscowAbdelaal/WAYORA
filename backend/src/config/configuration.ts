export default () => ({
  port: parseInt(process.env.PORT || '4000', 10),
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:3000',
  database: {
    uri: process.env.MONGODB_URI || '',
  },
  jwt: {
    secret: process.env.JWT_SECRET || '',
    expiresIn: process.env.JWT_EXPIRES_IN || '15m',
    refreshSecret: process.env.JWT_REFRESH_SECRET || '',
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  },
  stripe: {
    secretKey: process.env.STRIPE_SECRET_KEY || '',
    webhookSecret: process.env.STRIPE_WEBHOOK_SECRET || '',
  },
  fxrates: {
    apiKey: process.env.FXRATES_API_KEY || '',
    apiUrl: process.env.FXRATES_API_URL || 'https://api.fxratesapi.com/latest',
    baseCurrency: process.env.FXRATES_BASE_CURRENCY || 'USD',
  },
  platformCurrency: process.env.PLATFORM_CURRENCY || '',
  media: {
    storageDir: process.env.MEDIA_STORAGE_DIR || 'uploads',
    publicBaseUrl: process.env.MEDIA_PUBLIC_BASE_URL || `http://localhost:${process.env.PORT || '4000'}`,
  },
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: parseInt(process.env.SMTP_PORT || '587', 10),
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER || '',
    from: process.env.SMTP_FROM || '',
    testInbox: process.env.SMTP_TEST_INBOX || '',
  },
});

