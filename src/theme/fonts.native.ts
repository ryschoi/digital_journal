import { font42dotSans_400Regular } from '@expo-google-fonts/42dot-sans/400Regular';
import { font42dotSans_600SemiBold } from '@expo-google-fonts/42dot-sans/600SemiBold';
import { FragmentMono_400Regular } from '@expo-google-fonts/fragment-mono/400Regular';
import { HankenGrotesk_400Regular } from '@expo-google-fonts/hanken-grotesk/400Regular';
import { HankenGrotesk_500Medium } from '@expo-google-fonts/hanken-grotesk/500Medium';
import { HankenGrotesk_600SemiBold } from '@expo-google-fonts/hanken-grotesk/600SemiBold';
import { Newsreader_300Light } from '@expo-google-fonts/newsreader/300Light';
import { Newsreader_400Regular } from '@expo-google-fonts/newsreader/400Regular';
import { Newsreader_500Medium } from '@expo-google-fonts/newsreader/500Medium';
import { useFonts } from 'expo-font';

// Bundled with the app so type renders correctly offline. Only the weights
// used in typography.ts are included.
export function useAppFonts(): boolean {
  const [loaded, error] = useFonts({
    Newsreader_300Light,
    Newsreader_400Regular,
    Newsreader_500Medium,
    HankenGrotesk_400Regular,
    HankenGrotesk_500Medium,
    HankenGrotesk_600SemiBold,
    font42dotSans_400Regular,
    font42dotSans_600SemiBold,
    FragmentMono_400Regular,
  });
  // If loading fails, carry on with system fonts rather than blocking the app.
  return loaded || !!error;
}
