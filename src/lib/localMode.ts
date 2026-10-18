/**
 * Local-only mode, for development. Set EXPO_PUBLIC_LOCAL_ONLY=true in .env.local.
 * The app skips sign-in and opens straight to the journal with a device-only key.
 * Nothing is sent to Supabase. Entries are still encrypted on the device.
 */
export const LOCAL_ONLY = process.env.EXPO_PUBLIC_LOCAL_ONLY === 'true';
