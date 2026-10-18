import { SymbolView, type AndroidSymbol, type SFSymbol } from 'expo-symbols';

/** SF Symbols on iOS, Material Symbols on Android and web. */
export function Icon({ ios, material, size = 20, color }: { ios: SFSymbol; material: AndroidSymbol; size?: number; color: string }) {
  return <SymbolView name={{ ios, android: material, web: material }} size={size} tintColor={color} weight="semibold" />;
}
