// Installs a `localStorage` global on iOS/Android (backed by SQLite) so the
// Supabase session survives restarts and works offline.
import 'expo-sqlite/localStorage/install';
