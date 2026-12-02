import type { NextConfig } from 'next';

const config: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ['firebase-admin', 'mongodb', 'nodemailer'],
};

export default config;
