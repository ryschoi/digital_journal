import { SymbolView, type AndroidSymbol, type SFSymbol, type SymbolWeight } from 'expo-symbols';
import type { ColorValue } from 'react-native';

/** SF Symbols on iOS, Material Symbols on Android and web. */
export function Icon({
  ios,
  material,
  size = 20,
  color,
  weight = 'semibold',
}: {
  ios: SFSymbol;
  material: AndroidSymbol;
  size?: number;
  color: ColorValue;
  weight?: SymbolWeight;
}) {
  return <SymbolView name={{ ios, android: material, web: material }} size={size} tintColor={color} weight={weight} />;
}
