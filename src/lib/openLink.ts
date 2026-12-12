import { Linking } from 'react-native';
import * as WebBrowser from 'expo-web-browser';

/**
 * Opens a link in the app that handles it (Spotify, Apple Music…), falling back to an in-app browser when the system
 * refuses (`Unable to open URL`, e.g. on a simulator, or with no handler installed). Never rejects.
 */
export async function openLink(url: string): Promise<void> {
  try {
    await Linking.openURL(url);
  } catch {
    try {
      await WebBrowser.openBrowserAsync(url);
    } catch (e) {
      console.warn('Could not open link', e);
    }
  }
}
