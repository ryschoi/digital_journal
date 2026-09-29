import { Platform, useColorScheme } from 'react-native';

import { darkRoles, lightRoles, radius, roles, shadows, space, type Role } from './tokens.generated';
import { type } from './typography';

const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

// Web: every role points at its CSS variable, so styles/tokens.css handles
// light/dark (and data-theme overrides) with no JS involved.
const webColors = Object.fromEntries(roles.map((r) => [r, `var(--${kebab(r)})`])) as Record<Role, string>;
const webShadows = { low: 'var(--shadow-low)', high: 'var(--shadow-high)' };

/**
 * Colors by role name (bg, surface, text, primary…), never raw hex. On web
 * they're CSS variables; on iOS/Android they're the matching values from
 * tokens.css for the current color scheme.
 */
export function useTheme() {
  const dark = useColorScheme() === 'dark';
  const isWeb = Platform.OS === 'web';
  return {
    colors: isWeb ? webColors : dark ? darkRoles : lightRoles,
    shadow: isWeb ? webShadows : dark ? shadows.dark : shadows.light,
    space,
    radius,
    type,
  };
}

export type Theme = ReturnType<typeof useTheme>;
